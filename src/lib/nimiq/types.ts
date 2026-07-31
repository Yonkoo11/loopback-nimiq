export type ProviderPhase =
  | "initializing"
  | "ready"
  | "browser-preview"
  | "permission-denied"
  | "consensus-unavailable"
  | "error";

export interface ProviderSnapshot {
  phase: ProviderPhase;
  account?: string;
  blockNumber?: number;
  language: string;
  detail: string;
}

export interface TransactionRequest {
  recipient: string;
  valueLunas: number;
  memo: string;
}

export type WalletResult =
  | { ok: true; serializedTransaction: string }
  | { ok: false; type: string; message: string };

export interface LoopbackWallet {
  connect(): Promise<ProviderSnapshot>;
  sign(message: string): Promise<{ publicKey: string; signature: string }>;
  sendWithData(request: TransactionRequest): Promise<WalletResult>;
  requestRiskSignal(): Promise<string | null>;
}
