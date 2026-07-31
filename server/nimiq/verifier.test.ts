import { describe, expect, it } from "vitest";
import {
  verifyTransaction,
  type ChainTransaction,
  type NimiqChainReader,
} from "./verifier";

const base: ChainTransaction = {
  hash: "abc",
  state: "included",
  from: "CUSTOMER",
  to: "MERCHANT",
  value: 800_000,
  recipientData: "LB1:D:7K4M",
  networkId: 24,
  confirmations: 2,
  executionResult: true,
};
const reader = (transaction: ChainTransaction | null): NimiqChainReader => ({
  getTransactionByHash: async () => transaction,
});
const expected = {
  hash: "abc",
  recipient: "MERCHANT",
  valueLunas: 800_000,
  memo: { version: "LB1" as const, kind: "D" as const, depositId: "7K4M" },
  networkId: 24,
  minimumConfirmations: 1,
};

describe("independent Nimiq transaction semantics", () => {
  it("accepts exact included semantics", async () =>
    expect(await verifyTransaction(reader(base), expected)).toMatchObject({
      ok: true,
    }));
  it.each([
    ["WRONG_RECIPIENT", { to: "ATTACKER" }],
    ["WRONG_AMOUNT", { value: 799_999 }],
    ["WRONG_MEMO", { recipientData: "LB1:D:OTHER" }],
    ["WRONG_NETWORK", { networkId: 5 }],
    ["NOT_INCLUDED", { state: "pending" as const, confirmations: 0 }],
  ])("rejects %s", async (code, change) => {
    expect(
      await verifyTransaction(reader({ ...base, ...change }), expected),
    ).toMatchObject({ ok: false, code });
  });
});
