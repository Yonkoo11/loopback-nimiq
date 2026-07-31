export type ServerDepositState =
  | "PAYMENT_PENDING"
  | "VERIFYING"
  | "ACTIVE"
  | "RETURN_STARTED"
  | "REFUND_PENDING"
  | "REFUNDED";

export interface DepositRecord {
  id: string;
  state: ServerDepositState;
  version: number;
  depositHash?: string;
  refundHash?: string;
}

export type MutationResult =
  | { ok: true; deposit: DepositRecord }
  | {
      ok: false;
      code:
        | "NOT_FOUND"
        | "VERSION_CONFLICT"
        | "ALREADY_PROCESSED"
        | "INVALID_STATE";
      deposit?: DepositRecord;
    };

export class InMemoryDepositRepository {
  #deposits = new Map<string, DepositRecord>();
  #depositHashes = new Set<string>();
  #refundHashes = new Set<string>();

  create(id: string): DepositRecord {
    const record = { id, state: "PAYMENT_PENDING" as const, version: 0 };
    this.#deposits.set(id, record);
    return { ...record };
  }

  get(id: string): DepositRecord | undefined {
    const value = this.#deposits.get(id);
    return value ? { ...value } : undefined;
  }

  activate(id: string, expectedVersion: number, hash: string): MutationResult {
    const current = this.#deposits.get(id);
    if (!current) return { ok: false, code: "NOT_FOUND" };
    if (current.version !== expectedVersion)
      return { ok: false, code: "VERSION_CONFLICT", deposit: { ...current } };
    if (this.#depositHashes.has(hash))
      return { ok: false, code: "ALREADY_PROCESSED", deposit: { ...current } };
    if (!["PAYMENT_PENDING", "VERIFYING"].includes(current.state))
      return { ok: false, code: "INVALID_STATE", deposit: { ...current } };
    const next: DepositRecord = {
      ...current,
      state: "ACTIVE",
      depositHash: hash,
      version: current.version + 1,
    };
    this.#depositHashes.add(hash);
    this.#deposits.set(id, next);
    return { ok: true, deposit: { ...next } };
  }

  startReturn(id: string, expectedVersion: number): MutationResult {
    const current = this.#deposits.get(id);
    if (!current) return { ok: false, code: "NOT_FOUND" };
    if (current.state !== "ACTIVE")
      return { ok: false, code: "ALREADY_PROCESSED", deposit: { ...current } };
    if (current.version !== expectedVersion)
      return { ok: false, code: "VERSION_CONFLICT", deposit: { ...current } };
    const next: DepositRecord = {
      ...current,
      state: "RETURN_STARTED",
      version: current.version + 1,
    };
    this.#deposits.set(id, next);
    return { ok: true, deposit: { ...next } };
  }

  confirmRefund(
    id: string,
    expectedVersion: number,
    hash: string,
  ): MutationResult {
    const current = this.#deposits.get(id);
    if (!current) return { ok: false, code: "NOT_FOUND" };
    if (current.state === "REFUNDED" || this.#refundHashes.has(hash))
      return { ok: false, code: "ALREADY_PROCESSED", deposit: { ...current } };
    if (current.version !== expectedVersion)
      return { ok: false, code: "VERSION_CONFLICT", deposit: { ...current } };
    if (!["RETURN_STARTED", "REFUND_PENDING"].includes(current.state))
      return { ok: false, code: "INVALID_STATE", deposit: { ...current } };
    const next: DepositRecord = {
      ...current,
      state: "REFUNDED",
      refundHash: hash,
      version: current.version + 1,
    };
    this.#refundHashes.add(hash);
    this.#deposits.set(id, next);
    return { ok: true, deposit: { ...next } };
  }
}
