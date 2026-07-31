import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { PublicKey } from "@nimiq/core";
import type { NimiqRpcClient } from "../nimiq/rpc";

const CHALLENGE_TTL_MS = 5 * 60_000;
const SESSION_TTL_MS = 12 * 60 * 60_000;

function nowIso(offset = 0): string {
  return new Date(Date.now() + offset).toISOString();
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeAddress(address: string): string {
  return address.replace(/\s/g, "").toUpperCase();
}

export class AuthService {
  constructor(
    private db: DatabaseSync,
    private rpc: NimiqRpcClient,
    private origin: string,
  ) {}

  createChallenge(address: string, action: string, blockHeight: number) {
    this.enforceChallengeRate(address);
    const id = randomUUID();
    const expiresAt = nowIso(CHALLENGE_TTL_MS);
    const nonce = randomBytes(24).toString("base64url");
    const message = [
      "Loopback authentication",
      `Origin: ${this.origin}`,
      `Action: ${action}`,
      `Address: ${address}`,
      `Block: ${blockHeight}`,
      `Nonce: ${nonce}`,
      `Expires: ${expiresAt}`,
    ].join("\n");
    this.db
      .prepare(
        "INSERT INTO challenges (id,address,action,origin,block_height,message,expires_at) VALUES (?,?,?,?,?,?,?)",
      )
      .run(
        id,
        normalizeAddress(address),
        action,
        this.origin,
        blockHeight,
        message,
        expiresAt,
      );
    return { id, message, expiresAt };
  }

  private enforceChallengeRate(address: string) {
    const bucket = `challenge:${normalizeAddress(address)}:${new Date().toISOString().slice(0, 13)}`;
    const expiresAt = nowIso(60 * 60_000);
    this.db
      .prepare("DELETE FROM rate_limits WHERE expires_at <= ?")
      .run(nowIso());
    this.db
      .prepare(
        "INSERT INTO rate_limits (bucket,count,expires_at) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1",
      )
      .run(bucket, expiresAt);
    const row = this.db
      .prepare("SELECT count FROM rate_limits WHERE bucket=?")
      .get(bucket) as { count: number };
    if (row.count > 10)
      throw new Error("Too many wallet challenges. Try again later.");
  }

  async createSession(
    challengeId: string,
    publicKeyHex: string,
    signatureHex: string,
  ) {
    const row = this.db
      .prepare("SELECT * FROM challenges WHERE id = ?")
      .get(challengeId) as Record<string, unknown> | undefined;
    if (!row || row.used_at || String(row.expires_at) <= nowIso())
      throw new Error("Challenge is invalid, expired, or already used.");
    const publicKey = PublicKey.fromHex(publicKeyHex);
    const derivedAddress = normalizeAddress(
      publicKey.toAddress().toUserFriendlyAddress(),
    );
    if (derivedAddress !== row.address)
      throw new Error(
        "Signature public key does not match the selected wallet.",
      );
    if (
      !(await this.rpc.verifySignature(
        String(row.message),
        publicKeyHex,
        signatureHex,
      ))
    )
      throw new Error("Wallet signature could not be verified.");
    const token = randomBytes(32).toString("base64url");
    const createdAt = nowIso();
    const expiresAt = nowIso(SESSION_TTL_MS);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const used = this.db
        .prepare(
          "UPDATE challenges SET used_at = ? WHERE id = ? AND used_at IS NULL",
        )
        .run(createdAt, challengeId);
      if (used.changes !== 1)
        throw new Error("Challenge has already been used.");
      this.db
        .prepare(
          "INSERT INTO sessions (token_hash,address,expires_at,created_at) VALUES (?,?,?,?)",
        )
        .run(tokenHash(token), derivedAddress, expiresAt, createdAt);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return {
      token,
      address: publicKey.toAddress().toUserFriendlyAddress(),
      expiresAt,
    };
  }

  authenticate(token: string | undefined): string | null {
    if (!token) return null;
    const row = this.db
      .prepare("SELECT address,expires_at FROM sessions WHERE token_hash = ?")
      .get(tokenHash(token)) as
      { address: string; expires_at: string } | undefined;
    return row && row.expires_at > nowIso() ? row.address : null;
  }
}
