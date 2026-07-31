import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { getCookie, setCookie } from "hono/cookie";
import { logger } from "hono/logger";
import { z, ZodError } from "zod";
import { encodeMemo } from "../src/lib/protocol/loopback";
import { AuthService } from "./auth/service";
import type { AppConfig } from "./config";
import { DepositStore } from "./deposits/store";
import { inspectSerializedTransaction } from "./nimiq/candidate";
import { NimiqRpcClient } from "./nimiq/rpc";

const address = z
  .string()
  .min(30)
  .max(64)
  .refine((value) => /^NQ[0-9A-Z ]+$/.test(value.toUpperCase()), {
    message: "Enter a valid Nimiq address.",
  });
const requestId = z.string().uuid();
const merchantSetup = z.object({
  displayName: z.string().trim().min(2).max(60),
  locationName: z.string().trim().min(2).max(80),
  itemName: z.string().trim().min(2).max(80),
  depositLuna: z.number().int().positive().max(10_000_000_000),
  returnPolicy: z.string().trim().min(10).max(500),
});

type AppEnv = { Variables: { requestId: string } };

export function createApp(db: DatabaseSync, config: AppConfig) {
  const app = new Hono<AppEnv>();
  const rpc = new NimiqRpcClient(config.rpcUrl);
  const auth = new AuthService(db, rpc, config.origin);
  const deposits = new DepositStore(db);

  app.use("*", logger());
  app.use("*", async (c, next) => {
    c.header("x-content-type-options", "nosniff");
    c.header("referrer-policy", "no-referrer");
    c.header(
      "permissions-policy",
      "camera=(self), geolocation=(), microphone=()",
    );
    c.header(
      "content-security-policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' https://*.nimiq.com; base-uri 'self'; form-action 'self'",
    );
    if (config.origin.startsWith("https://"))
      c.header(
        "strict-transport-security",
        "max-age=63072000; includeSubDomains",
      );
    await next();
  });
  app.use(
    "/api/*",
    cors({
      origin: config.origin,
      allowHeaders: ["content-type", "idempotency-key"],
      allowMethods: ["GET", "POST", "OPTIONS"],
      credentials: true,
      maxAge: 600,
    }),
  );
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 16 * 1024,
      onError: (c) => c.json({ error: "Request body is too large." }, 413),
    }),
  );
  app.onError((error, c) => {
    const clientError = error instanceof ZodError || isSafeClientError(error);
    if (!clientError)
      console.error("Unhandled Loopback API error", {
        requestId: c.get("requestId"),
        error: error.name,
      });
    return c.json(
      {
        error: clientError
          ? error.message
          : "The request could not be completed. Try again shortly.",
        requestId: c.get("requestId"),
      },
      clientError ? 400 : 500,
    );
  });
  app.use("/api/*", async (c, next) => {
    c.set("requestId", c.req.header("idempotency-key") ?? randomUUID());
    c.header("cache-control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("origin");
      const fetchSite = c.req.header("sec-fetch-site");
      if (origin && origin !== config.origin)
        throw new Error("Cross-origin state changes are not allowed.");
      if (fetchSite === "cross-site")
        throw new Error("Cross-site state changes are not allowed.");
    }
    await next();
  });

  app.get("/api/health", async (c) => {
    let chain = false;
    try {
      chain = Number(await rpc.call<number>("getBlockNumber")) > 0;
    } catch {
      chain = false;
    }
    return c.json({
      api: true,
      database: true,
      chain,
      networkId: config.networkId,
    });
  });

  app.post("/api/auth/challenges", async (c) => {
    const body = z
      .object({
        address,
        action: z.enum(["merchant-session"]),
        blockHeight: z.number().int().positive(),
      })
      .parse(await c.req.json());
    const authoritativeHeight = Number(
      await rpc.call<number>("getBlockNumber"),
    );
    if (Math.abs(authoritativeHeight - body.blockHeight) > 10)
      throw new Error(
        "Wallet block height is stale. Wait for consensus and try again.",
      );
    return c.json(
      auth.createChallenge(body.address, body.action, authoritativeHeight),
      201,
    );
  });

  app.post("/api/auth/sessions", async (c) => {
    const body = z
      .object({
        challengeId: z.string().uuid(),
        publicKey: z.string().regex(/^[0-9a-f]+$/i),
        signature: z.string().regex(/^[0-9a-f]+$/i),
      })
      .parse(await c.req.json());
    const session = await auth.createSession(
      body.challengeId,
      body.publicKey,
      body.signature,
    );
    setCookie(c, "loopback_session", session.token, {
      httpOnly: true,
      secure: config.origin.startsWith("https://"),
      sameSite: "Lax",
      path: "/",
      expires: new Date(session.expiresAt),
    });
    return c.json(
      { address: session.address, expiresAt: session.expiresAt },
      201,
    );
  });

  function requireMerchant(c: Context<AppEnv>): string {
    const wallet = auth.authenticate(getCookie(c, "loopback_session"));
    if (!wallet)
      throw new Error("A current merchant wallet session is required.");
    return wallet;
  }

  app.get("/api/merchant", (c) =>
    c.json(deposits.getMerchantByAddress(requireMerchant(c)) ?? null),
  );
  app.post("/api/merchant", async (c) =>
    c.json(
      deposits.createMerchant(
        requireMerchant(c),
        merchantSetup.parse(await c.req.json()),
      ),
      201,
    ),
  );
  app.get("/api/merchant/deposits", (c) =>
    c.json(deposits.listForMerchant(requireMerchant(c))),
  );

  app.post("/api/deposits", (c) =>
    c.json(deposits.createDeposit(requireMerchant(c), c.get("requestId")), 201),
  );
  app.get("/api/deposits/:id", (c) => {
    const deposit = deposits.get(c.req.param("id").toUpperCase());
    return deposit
      ? c.json(deposit)
      : c.json({ error: "Receipt not found." }, 404);
  });

  app.post("/api/deposits/:id/payment-candidate", async (c) => {
    const body = z
      .object({
        serializedTransaction: z.string().min(20).max(4096),
        expectedVersion: z.number().int().nonnegative(),
      })
      .parse(await c.req.json());
    const current = deposits.get(c.req.param("id").toUpperCase());
    if (!current) return c.json({ error: "Receipt not found." }, 404);
    const candidate = inspectSerializedTransaction(body.serializedTransaction);
    assertCandidate(candidate, {
      sender: undefined,
      recipient: current.merchantAddress,
      value: current.depositLuna,
      memo: encodeMemo({
        version: "LB1",
        kind: "D",
        depositId: current.shortId,
      }),
      networkId: config.networkId,
    });
    await rebroadcastSafely(rpc, body.serializedTransaction);
    return c.json(
      deposits.recordCandidate(
        current.shortId,
        "deposit",
        candidate.from,
        body.expectedVersion,
        candidate.hash,
        candidate.from,
        c.get("requestId"),
      ),
      202,
    );
  });

  app.post("/api/deposits/:id/verify-deposit", async (c) =>
    c.json(
      await deposits.verify(
        c.req.param("id").toUpperCase(),
        "deposit",
        rpc,
        config.networkId,
        config.minimumConfirmations,
        c.get("requestId"),
      ),
    ),
  );

  app.post("/api/deposits/:id/returns", async (c) => {
    const merchant = requireMerchant(c);
    const body = z
      .object({
        expectedVersion: z.number().int().nonnegative(),
        condition: z.enum(["GOOD", "DAMAGED", "REVIEW_REQUIRED"]),
      })
      .parse(await c.req.json());
    return c.json(
      deposits.startReturn(
        c.req.param("id").toUpperCase(),
        merchant,
        body.expectedVersion,
        body.condition,
        c.get("requestId"),
      ),
    );
  });

  app.post("/api/deposits/:id/refund-candidate", async (c) => {
    const merchant = requireMerchant(c);
    const body = z
      .object({
        serializedTransaction: z.string().min(20).max(4096),
        expectedVersion: z.number().int().nonnegative(),
      })
      .parse(await c.req.json());
    const current = deposits.get(c.req.param("id").toUpperCase());
    if (!current || !current.customerAddress)
      return c.json(
        { error: "Receipt or original paying wallet not found." },
        404,
      );
    if (
      normalizeAddress(merchant) !== normalizeAddress(current.merchantAddress)
    )
      throw new Error("Only the receiving merchant can approve this refund.");
    const candidate = inspectSerializedTransaction(body.serializedTransaction);
    assertCandidate(candidate, {
      sender: current.merchantAddress,
      recipient: current.customerAddress,
      value: current.depositLuna,
      memo: encodeMemo({
        version: "LB1",
        kind: "R",
        depositId: current.shortId,
      }),
      networkId: config.networkId,
    });
    await rebroadcastSafely(rpc, body.serializedTransaction);
    return c.json(
      deposits.recordCandidate(
        current.shortId,
        "refund",
        merchant,
        body.expectedVersion,
        candidate.hash,
        current.customerAddress,
        c.get("requestId"),
      ),
      202,
    );
  });

  app.post("/api/deposits/:id/verify-refund", async (c) => {
    const merchant = requireMerchant(c);
    const current = deposits.get(c.req.param("id").toUpperCase());
    if (
      !current ||
      normalizeAddress(merchant) !== normalizeAddress(current.merchantAddress)
    )
      throw new Error("Only the receiving merchant can verify this refund.");
    return c.json(
      await deposits.verify(
        current.shortId,
        "refund",
        rpc,
        config.networkId,
        config.minimumConfirmations,
        c.get("requestId"),
      ),
    );
  });

  return app;
}

function isSafeClientError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /^(A current merchant|A valid|Cannot|Challenge|Complete merchant|Cross-|Deposit|Enter a valid|No |Only |Receipt|Refund|Signature|The |Too many|Transaction|Wallet)/.test(
    error.message,
  );
}

function normalizeAddress(value: string): string {
  return value.replace(/\s/g, "").toUpperCase();
}

type CandidateExpectation = {
  sender?: string;
  recipient: string;
  value: number;
  memo: string;
  networkId: number;
};
function assertCandidate(
  candidate: ReturnType<typeof inspectSerializedTransaction>,
  expected: CandidateExpectation,
) {
  const normalize = (value: string) => value.replace(/\s/g, "").toUpperCase();
  if (
    expected.sender &&
    normalize(candidate.from) !== normalize(expected.sender)
  )
    throw new Error("Wallet transaction uses the wrong sender.");
  if (normalize(candidate.to) !== normalize(expected.recipient))
    throw new Error("Wallet transaction uses the wrong recipient.");
  if (candidate.value !== expected.value)
    throw new Error("Wallet transaction uses the wrong amount.");
  if (candidate.recipientData !== expected.memo)
    throw new Error("Wallet transaction uses the wrong Loopback memo.");
  if (candidate.networkId !== expected.networkId)
    throw new Error("Wallet transaction uses the wrong Nimiq network.");
}

async function rebroadcastSafely(rpc: NimiqRpcClient, serialized: string) {
  try {
    await rpc.broadcast(serialized);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !/known|already|included|mempool/i.test(error.message)
    )
      throw error;
  }
}
