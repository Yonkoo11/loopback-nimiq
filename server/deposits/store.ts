import { randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { LoopbackMemo } from "../../src/lib/protocol/loopback";
import { verifyTransaction, type NimiqChainReader } from "../nimiq/verifier";

export type DepositState =
  | "PAYMENT_PENDING"
  | "VERIFYING"
  | "ACTIVE"
  | "RETURN_STARTED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "REVIEW_REQUIRED"
  | "REFUND_DUE";

export interface DepositDetails {
  id: string;
  shortId: string;
  merchantId: string;
  merchantAddress: string;
  merchantName: string;
  locationName: string;
  itemName: string;
  customerAddress?: string;
  depositLuna: number;
  policy: string;
  state: DepositState;
  version: number;
  depositTxHash?: string;
  refundTxHash?: string;
  condition?: string;
  createdAt: string;
  updatedAt: string;
}

export class DepositStore {
  constructor(private db: DatabaseSync) {}

  createMerchant(
    address: string,
    input: {
      displayName: string;
      locationName: string;
      itemName: string;
      depositLuna: number;
      returnPolicy: string;
    },
  ) {
    const existing = this.db
      .prepare("SELECT id FROM merchants WHERE nimiq_address = ?")
      .get(address) as { id: string } | undefined;
    const id = existing?.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO merchants (id,nimiq_address,display_name,location_name,item_name,deposit_luna,return_policy,created_at)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(nimiq_address) DO UPDATE SET display_name=excluded.display_name,location_name=excluded.location_name,item_name=excluded.item_name,deposit_luna=excluded.deposit_luna,return_policy=excluded.return_policy`,
      )
      .run(
        id,
        address,
        input.displayName,
        input.locationName,
        input.itemName,
        input.depositLuna,
        input.returnPolicy,
        new Date().toISOString(),
      );
    return this.getMerchantByAddress(address);
  }

  getMerchantByAddress(address: string) {
    return this.db
      .prepare(
        "SELECT id,nimiq_address AS address,display_name AS displayName,location_name AS locationName,item_name AS itemName,deposit_luna AS depositLuna,return_policy AS returnPolicy FROM merchants WHERE nimiq_address = ?",
      )
      .get(address) as Record<string, unknown> | undefined;
  }

  createDeposit(merchantAddress: string, requestId: string): DepositDetails {
    const merchant = this.getMerchantByAddress(merchantAddress) as
      { id: string; depositLuna: number; returnPolicy: string } | undefined;
    if (!merchant)
      throw new Error("Complete merchant setup before issuing a deposit.");
    const previous = this.byRequestId(requestId);
    if (previous) return previous;
    const id = randomUUID();
    const shortId = this.uniqueShortId();
    const now = new Date().toISOString();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "INSERT INTO deposits (id,short_id,merchant_id,deposit_luna,policy_snapshot,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)",
        )
        .run(
          id,
          shortId,
          merchant.id,
          merchant.depositLuna,
          merchant.returnPolicy,
          "PAYMENT_PENDING",
          now,
          now,
        );
      this.audit(
        id,
        merchantAddress,
        "DEPOSIT_ISSUED",
        null,
        "PAYMENT_PENDING",
        requestId,
        now,
      );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      const raced = this.byRequestId(requestId);
      if (raced) return raced;
      throw error;
    }
    return this.get(shortId)!;
  }

  get(idOrShortId: string): DepositDetails | undefined {
    const row = this.db
      .prepare(
        `SELECT d.*,m.nimiq_address,m.display_name,m.location_name,m.item_name FROM deposits d JOIN merchants m ON m.id=d.merchant_id WHERE d.id=? OR d.short_id=?`,
      )
      .get(idOrShortId, idOrShortId) as Record<string, unknown> | undefined;
    return row ? mapDeposit(row) : undefined;
  }

  listForMerchant(address: string): DepositDetails[] {
    return (
      this.db
        .prepare(
          `SELECT d.*,m.nimiq_address,m.display_name,m.location_name,m.item_name FROM deposits d JOIN merchants m ON m.id=d.merchant_id WHERE m.nimiq_address=? ORDER BY d.created_at DESC`,
        )
        .all(address) as Record<string, unknown>[]
    ).map(mapDeposit);
  }

  recordCandidate(
    shortId: string,
    kind: "deposit" | "refund",
    actor: string,
    expectedVersion: number,
    hash: string,
    customerAddress: string,
    requestId: string,
  ): DepositDetails {
    const existing = this.byRequestId(requestId);
    if (existing) return existing;
    const current = this.get(shortId);
    if (!current) throw new Error("Deposit was not found.");
    if (current.version !== expectedVersion)
      throw new Error("Deposit changed. Refresh before trying again.");
    const allowed =
      kind === "deposit"
        ? current.state === "PAYMENT_PENDING"
        : current.state === "RETURN_STARTED";
    if (!allowed)
      throw new Error(
        `Cannot record a ${kind} transaction while deposit is ${current.state}.`,
      );
    const nextState = kind === "deposit" ? "VERIFYING" : "REFUND_PENDING";
    const column =
      kind === "deposit" ? "candidate_deposit_tx" : "candidate_refund_tx";
    const now = new Date().toISOString();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const update = this.db
        .prepare(
          `UPDATE deposits SET ${column}=?,customer_address=COALESCE(customer_address,?),state=?,version=version+1,updated_at=? WHERE id=? AND version=?`,
        )
        .run(
          hash,
          customerAddress,
          nextState,
          now,
          current.id,
          expectedVersion,
        );
      if (update.changes !== 1)
        throw new Error("Deposit changed. Refresh before trying again.");
      this.audit(
        current.id,
        actor,
        kind === "deposit" ? "DEPOSIT_CANDIDATE" : "REFUND_CANDIDATE",
        current.state,
        nextState,
        requestId,
        now,
      );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return this.get(shortId)!;
  }

  startReturn(
    shortId: string,
    actor: string,
    expectedVersion: number,
    condition: "GOOD" | "DAMAGED" | "REVIEW_REQUIRED",
    requestId: string,
  ): DepositDetails {
    const previous = this.byRequestId(requestId);
    if (previous) return previous;
    const current = this.get(shortId);
    if (!current) throw new Error("Deposit was not found.");
    if (
      current.state === "RETURN_STARTED" ||
      current.state === "REFUND_PENDING" ||
      current.state === "REFUNDED"
    )
      return current;
    if (current.state !== "ACTIVE" || current.version !== expectedVersion)
      throw new Error("Only the current active receipt can be returned.");
    if (actor !== current.merchantAddress.replace(/\s/g, "").toUpperCase())
      throw new Error("Only the receiving merchant can record this return.");
    const nextState =
      condition === "GOOD" ? "RETURN_STARTED" : "REVIEW_REQUIRED";
    const now = new Date().toISOString();
    this.transactionalTransition(
      current,
      actor,
      "RETURN_RECORDED",
      nextState,
      requestId,
      now,
      "condition=?",
      [condition],
    );
    return this.get(shortId)!;
  }

  async verify(
    shortId: string,
    kind: "deposit" | "refund",
    reader: NimiqChainReader,
    networkId: number,
    minimumConfirmations: number,
    requestId: string,
  ): Promise<DepositDetails> {
    const previous = this.byRequestId(requestId);
    if (previous) return previous;
    const current = this.get(shortId);
    if (!current) throw new Error("Deposit was not found.");
    const hash = this.candidateHash(current.id, kind);
    if (!hash)
      throw new Error(`No ${kind} transaction is awaiting verification.`);
    const memo: LoopbackMemo = {
      version: "LB1",
      kind: kind === "deposit" ? "D" : "R",
      depositId: current.shortId,
    };
    const recipient =
      kind === "deposit" ? current.merchantAddress : current.customerAddress;
    if (!recipient) throw new Error("The original paying wallet is missing.");
    const result = await verifyTransaction(reader, {
      hash,
      recipient,
      valueLunas: current.depositLuna,
      memo,
      networkId,
      minimumConfirmations,
    });
    if (!result.ok) throw new Error(`${result.code}: ${result.detail}`);
    if (
      kind === "deposit" &&
      normalize(result.transaction.from) !==
        normalize(current.customerAddress ?? result.transaction.from)
    )
      throw new Error("Deposit sender differs from the paying wallet.");
    if (
      kind === "refund" &&
      normalize(result.transaction.from) !== normalize(current.merchantAddress)
    )
      throw new Error(
        "Refund sender differs from the registered merchant wallet.",
      );
    const expectedState = kind === "deposit" ? "VERIFYING" : "REFUND_PENDING";
    const nextState = kind === "deposit" ? "ACTIVE" : "REFUNDED";
    if (current.state !== expectedState) {
      if (current.state === nextState) return current;
      throw new Error(
        `Cannot verify ${kind} while deposit is ${current.state}.`,
      );
    }
    const hashColumn =
      kind === "deposit" ? "deposit_tx_hash" : "refund_tx_hash";
    const now = new Date().toISOString();
    this.transactionalTransition(
      current,
      null,
      kind === "deposit" ? "DEPOSIT_VERIFIED" : "REFUND_VERIFIED",
      nextState,
      requestId,
      now,
      `${hashColumn}=?`,
      [hash],
    );
    return this.get(shortId)!;
  }

  private candidateHash(
    depositId: string,
    kind: "deposit" | "refund",
  ): string | undefined {
    const column =
      kind === "deposit" ? "candidate_deposit_tx" : "candidate_refund_tx";
    const row = this.db
      .prepare(`SELECT ${column} AS hash FROM deposits WHERE id=?`)
      .get(depositId) as { hash?: string } | undefined;
    return row?.hash;
  }

  private transactionalTransition(
    current: DepositDetails,
    actor: string | null,
    action: string,
    nextState: DepositState,
    requestId: string,
    now: string,
    assignment: string,
    values: Array<string | number | null>,
  ) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const update = this.db
        .prepare(
          `UPDATE deposits SET ${assignment},state=?,version=version+1,updated_at=? WHERE id=? AND version=?`,
        )
        .run(...values, nextState, now, current.id, current.version);
      if (update.changes !== 1)
        throw new Error("Deposit changed. Refresh before trying again.");
      this.audit(
        current.id,
        actor,
        action,
        current.state,
        nextState,
        requestId,
        now,
      );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private audit(
    depositId: string,
    actor: string | null,
    action: string,
    previous: string | null,
    next: string,
    requestId: string,
    now: string,
  ) {
    this.db
      .prepare(
        "INSERT INTO audit_events (id,deposit_id,actor_address,action,previous_state,next_state,request_id,created_at) VALUES (?,?,?,?,?,?,?,?)",
      )
      .run(
        randomUUID(),
        depositId,
        actor,
        action,
        previous,
        next,
        requestId,
        now,
      );
  }

  private byRequestId(requestId: string): DepositDetails | undefined {
    const row = this.db
      .prepare("SELECT deposit_id FROM audit_events WHERE request_id=?")
      .get(requestId) as { deposit_id: string } | undefined;
    return row ? this.get(row.deposit_id) : undefined;
  }

  private uniqueShortId(): string {
    for (let attempt = 0; attempt < 10; attempt++) {
      const id = randomBytes(5)
        .toString("base64url")
        .replace(/[-_]/g, "A")
        .slice(0, 7)
        .toUpperCase();
      if (!this.get(id)) return id;
    }
    throw new Error("Could not allocate a receipt code.");
  }
}

function normalize(address: string): string {
  return address.replace(/\s/g, "").toUpperCase();
}

function mapDeposit(row: Record<string, unknown>): DepositDetails {
  return {
    id: String(row.id),
    shortId: String(row.short_id),
    merchantId: String(row.merchant_id),
    merchantAddress: String(row.nimiq_address),
    merchantName: String(row.display_name),
    locationName: String(row.location_name),
    itemName: String(row.item_name),
    customerAddress: row.customer_address
      ? String(row.customer_address)
      : undefined,
    depositLuna: Number(row.deposit_luna),
    policy: String(row.policy_snapshot),
    state: String(row.state) as DepositState,
    version: Number(row.version),
    depositTxHash: row.deposit_tx_hash
      ? String(row.deposit_tx_hash)
      : undefined,
    refundTxHash: row.refund_tx_hash ? String(row.refund_tx_hash) : undefined,
    condition: row.condition ? String(row.condition) : undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
