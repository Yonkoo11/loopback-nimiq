import type { ChainTransaction, NimiqChainReader } from "./verifier";

interface RpcEnvelope<T> {
  result?: { data?: T; metadata?: { blockNumber?: number } } | T;
  error?: { code: number; message: string };
}

export class NimiqRpcClient implements NimiqChainReader {
  #requestId = 0;

  constructor(readonly url: string) {}

  async call<T>(method: string, params: unknown[] = []): Promise<T> {
    const response = await fetch(this.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++this.#requestId,
        method,
        params,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`Nimiq RPC returned HTTP ${response.status}`);
    const envelope = (await response.json()) as RpcEnvelope<T>;
    if (envelope.error)
      throw new Error(
        `Nimiq RPC ${envelope.error.code}: ${envelope.error.message}`,
      );
    const wrapped = envelope.result;
    if (wrapped && typeof wrapped === "object" && "data" in wrapped)
      return (wrapped as { data: T }).data;
    return wrapped as T;
  }

  async broadcast(serializedTransaction: string): Promise<string> {
    return this.call<string>("sendRawTransaction", [serializedTransaction]);
  }

  async verifySignature(
    message: string,
    publicKey: string,
    signature: string,
  ): Promise<boolean> {
    return this.call<boolean>("verifySignature", [
      message,
      publicKey,
      signature,
      false,
    ]);
  }

  async getTransactionByHash(hash: string): Promise<ChainTransaction | null> {
    try {
      const raw = await this.call<Record<string, unknown>>(
        "getTransactionByHash",
        [hash],
      );
      if (!raw) return null;
      const confirmations = Number(raw.confirmations ?? 0);
      return {
        hash: String(raw.hash ?? hash),
        state:
          confirmations > 0 || Number(raw.blockNumber ?? 0) > 0
            ? "included"
            : "pending",
        from: String(raw.from ?? raw.sender ?? ""),
        to: String(raw.to ?? raw.recipient ?? ""),
        value: Number(raw.value ?? 0),
        recipientData: decodeRpcData(
          raw.recipientData ?? raw.recipient_data ?? "",
        ),
        networkId: Number(raw.networkId ?? raw.network_id ?? 0),
        confirmations,
        executionResult:
          raw.executionResult === undefined
            ? true
            : Boolean(raw.executionResult),
      };
    } catch (error) {
      if (
        error instanceof Error &&
        /not found|unknown transaction/i.test(error.message)
      )
        return null;
      throw error;
    }
  }
}

export function decodeRpcData(value: unknown): string {
  if (typeof value !== "string") return "";
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return value;
  try {
    return Buffer.from(value, "hex").toString("utf8");
  } catch {
    return "";
  }
}
