import { encodeMemo, type LoopbackMemo } from "../../src/lib/protocol/loopback";

export interface ChainTransaction {
  hash: string;
  state: "new" | "pending" | "included" | "confirmed" | "invalid";
  from: string;
  to: string;
  value: number;
  recipientData: string;
  networkId: number;
  confirmations: number;
  executionResult?: boolean;
}

export interface VerificationExpectation {
  hash: string;
  recipient: string;
  valueLunas: number;
  memo: LoopbackMemo;
  networkId: number;
  minimumConfirmations: number;
}

export type VerificationResult =
  | { ok: true; transaction: ChainTransaction }
  | {
      ok: false;
      code:
        | "NOT_FOUND"
        | "NOT_INCLUDED"
        | "WRONG_NETWORK"
        | "WRONG_RECIPIENT"
        | "WRONG_AMOUNT"
        | "WRONG_MEMO"
        | "EXECUTION_FAILED";
      detail: string;
    };

export interface NimiqChainReader {
  getTransactionByHash(hash: string): Promise<ChainTransaction | null>;
}

export async function verifyTransaction(
  reader: NimiqChainReader,
  expected: VerificationExpectation,
): Promise<VerificationResult> {
  const tx = await reader.getTransactionByHash(expected.hash);
  if (!tx)
    return {
      ok: false,
      code: "NOT_FOUND",
      detail: "The transaction is not available from the independent node.",
    };
  if (
    !["included", "confirmed"].includes(tx.state) ||
    tx.confirmations < expected.minimumConfirmations
  ) {
    return {
      ok: false,
      code: "NOT_INCLUDED",
      detail: `Transaction has ${tx.confirmations} confirmations.`,
    };
  }
  if (tx.networkId !== expected.networkId)
    return {
      ok: false,
      code: "WRONG_NETWORK",
      detail: "Network ID does not match the deposit policy.",
    };
  if (normalizeAddress(tx.to) !== normalizeAddress(expected.recipient))
    return {
      ok: false,
      code: "WRONG_RECIPIENT",
      detail: "Recipient does not match the expected wallet.",
    };
  if (tx.value !== expected.valueLunas)
    return {
      ok: false,
      code: "WRONG_AMOUNT",
      detail: "Value does not match the immutable deposit amount.",
    };
  if (tx.recipientData !== encodeMemo(expected.memo))
    return {
      ok: false,
      code: "WRONG_MEMO",
      detail: "The LB1 memo does not bind this transaction to the deposit.",
    };
  if (tx.executionResult === false)
    return {
      ok: false,
      code: "EXECUTION_FAILED",
      detail: "The included transaction did not execute successfully.",
    };
  return { ok: true, transaction: tx };
}

function normalizeAddress(address: string): string {
  return address.replace(/\s/g, "").toUpperCase();
}
