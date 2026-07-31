import { describe, expect, it } from "vitest";
import { InMemoryDepositRepository } from "./service";

describe("deposit state invariants", () => {
  it("allows exactly one return and one refund", () => {
    const repository = new InMemoryDepositRepository();
    repository.create("7K4M");
    expect(repository.activate("7K4M", 0, "deposit-tx")).toMatchObject({
      ok: true,
      deposit: { state: "ACTIVE", version: 1 },
    });
    expect(repository.startReturn("7K4M", 1)).toMatchObject({
      ok: true,
      deposit: { state: "RETURN_STARTED", version: 2 },
    });
    expect(repository.startReturn("7K4M", 2)).toMatchObject({
      ok: false,
      code: "ALREADY_PROCESSED",
    });
    expect(repository.confirmRefund("7K4M", 2, "refund-tx")).toMatchObject({
      ok: true,
      deposit: { state: "REFUNDED", version: 3 },
    });
    expect(repository.confirmRefund("7K4M", 3, "refund-tx-2")).toMatchObject({
      ok: false,
      code: "ALREADY_PROCESSED",
    });
  });

  it("rejects stale concurrent versions", () => {
    const repository = new InMemoryDepositRepository();
    repository.create("7K4M");
    repository.activate("7K4M", 0, "deposit-tx");
    expect(repository.startReturn("7K4M", 0)).toMatchObject({
      ok: false,
      code: "VERSION_CONFLICT",
    });
  });
});
