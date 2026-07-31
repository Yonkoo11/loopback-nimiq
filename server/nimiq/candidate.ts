import { Transaction } from "@nimiq/core";
import type { ChainTransaction } from "./verifier";

export function inspectSerializedTransaction(
  serialized: string,
): ChainTransaction {
  if (!/^(?:[0-9a-f]{2})+$/i.test(serialized))
    throw new Error("Wallet returned a malformed serialized transaction.");
  const tx = Transaction.deserialize(Buffer.from(serialized, "hex"));
  return {
    hash: tx.hash(),
    state: "new",
    from: tx.sender.toUserFriendlyAddress(),
    to: tx.recipient.toUserFriendlyAddress(),
    value: Number(tx.value),
    recipientData: Buffer.from(tx.data).toString("utf8"),
    networkId: tx.networkId,
    confirmations: 0,
    executionResult: true,
  };
}
