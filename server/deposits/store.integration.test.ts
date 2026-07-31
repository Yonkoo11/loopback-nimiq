// @vitest-environment node
import { describe, expect, it } from "vitest";
import { openDatabase } from "../db";
import type { ChainTransaction, NimiqChainReader } from "../nimiq/verifier";
import { DepositStore } from "./store";

const merchant = "NQMERCHANT";
const customer = "NQCUSTOMER";

function reader(transaction: ChainTransaction): NimiqChainReader {
  return {
    getTransactionByHash: async (hash) =>
      hash === transaction.hash ? transaction : null,
  };
}

describe("persistent deposit lifecycle", () => {
  it("persists a verified loop and returns the existing result for duplicate commands", async () => {
    const db = openDatabase(":memory:");
    const store = new DepositStore(db);
    store.createMerchant(merchant, {
      displayName: "Juniper",
      locationName: "Market",
      itemName: "Cup",
      depositLuna: 800_000,
      returnPolicy: "Return clean to the market counter.",
    });
    const issued = store.createDeposit(
      merchant,
      "10000000-0000-4000-8000-000000000001",
    );
    const pending = store.recordCandidate(
      issued.shortId,
      "deposit",
      customer,
      0,
      "deposit-hash",
      customer,
      "10000000-0000-4000-8000-000000000002",
    );
    const depositTx: ChainTransaction = {
      hash: "deposit-hash",
      state: "included",
      from: customer,
      to: merchant,
      value: 800_000,
      recipientData: `LB1:D:${issued.shortId}`,
      networkId: 24,
      confirmations: 2,
      executionResult: true,
    };
    const active = await store.verify(
      issued.shortId,
      "deposit",
      reader(depositTx),
      24,
      1,
      "10000000-0000-4000-8000-000000000003",
    );
    expect(pending.state).toBe("VERIFYING");
    expect(active.state).toBe("ACTIVE");
    const returned = store.startReturn(
      issued.shortId,
      merchant,
      active.version,
      "GOOD",
      "10000000-0000-4000-8000-000000000004",
    );
    const duplicate = store.startReturn(
      issued.shortId,
      merchant,
      returned.version,
      "GOOD",
      "10000000-0000-4000-8000-000000000005",
    );
    expect(duplicate.version).toBe(returned.version);
    const refundPending = store.recordCandidate(
      issued.shortId,
      "refund",
      merchant,
      returned.version,
      "refund-hash",
      customer,
      "10000000-0000-4000-8000-000000000006",
    );
    const refundTx: ChainTransaction = {
      hash: "refund-hash",
      state: "included",
      from: merchant,
      to: customer,
      value: 800_000,
      recipientData: `LB1:R:${issued.shortId}`,
      networkId: 24,
      confirmations: 2,
      executionResult: true,
    };
    const refunded = await store.verify(
      issued.shortId,
      "refund",
      reader(refundTx),
      24,
      1,
      "10000000-0000-4000-8000-000000000007",
    );
    expect(refundPending.state).toBe("REFUND_PENDING");
    expect(refunded).toMatchObject({
      state: "REFUNDED",
      depositTxHash: "deposit-hash",
      refundTxHash: "refund-hash",
    });
  });

  it("rejects stale versions without mutating state", () => {
    const store = new DepositStore(openDatabase(":memory:"));
    store.createMerchant(merchant, {
      displayName: "Juniper",
      locationName: "Market",
      itemName: "Cup",
      depositLuna: 1,
      returnPolicy: "Return clean to the market counter.",
    });
    const issued = store.createDeposit(
      merchant,
      "20000000-0000-4000-8000-000000000001",
    );
    expect(() =>
      store.recordCandidate(
        issued.shortId,
        "deposit",
        customer,
        4,
        "hash",
        customer,
        "20000000-0000-4000-8000-000000000002",
      ),
    ).toThrow(/changed/i);
    expect(store.get(issued.shortId)?.state).toBe("PAYMENT_PENDING");
  });
});
