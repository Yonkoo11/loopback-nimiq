export type DepositState =
  | "PAYMENT_PENDING"
  | "VERIFYING"
  | "ACTIVE"
  | "RETURN_STARTED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "REVIEW_REQUIRED"
  | "REFUND_DUE";

export interface ApiDeposit {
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

export interface MerchantProgram {
  id: string;
  address: string;
  displayName: string;
  locationName: string;
  itemName: string;
  depositLuna: number;
  returnPolicy: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: { "content-type": "application/json", ...options.headers },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok)
    throw new Error(
      body.error ?? `Request failed with HTTP ${response.status}.`,
    );
  return body as T;
}

function mutation<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
}

export const api = {
  health: () =>
    request<{
      api: boolean;
      database: boolean;
      chain: boolean;
      networkId: number;
    }>("/api/health"),
  challenge: (address: string, blockHeight: number) =>
    mutation<{ id: string; message: string; expiresAt: string }>(
      "/api/auth/challenges",
      { address, action: "merchant-session", blockHeight },
    ),
  session: (challengeId: string, publicKey: string, signature: string) =>
    mutation<{ address: string; expiresAt: string }>("/api/auth/sessions", {
      challengeId,
      publicKey,
      signature,
    }),
  merchant: () => request<MerchantProgram | null>("/api/merchant"),
  setupMerchant: (input: Omit<MerchantProgram, "id" | "address">) =>
    mutation<MerchantProgram>("/api/merchant", input),
  issueDeposit: () => mutation<ApiDeposit>("/api/deposits", {}),
  merchantDeposits: () => request<ApiDeposit[]>("/api/merchant/deposits"),
  deposit: (id: string) =>
    request<ApiDeposit>(`/api/deposits/${encodeURIComponent(id)}`),
  paymentCandidate: (
    id: string,
    serializedTransaction: string,
    expectedVersion: number,
  ) =>
    mutation<ApiDeposit>(
      `/api/deposits/${encodeURIComponent(id)}/payment-candidate`,
      { serializedTransaction, expectedVersion },
    ),
  verifyDeposit: (id: string) =>
    mutation<ApiDeposit>(
      `/api/deposits/${encodeURIComponent(id)}/verify-deposit`,
      {},
    ),
  recordReturn: (
    id: string,
    expectedVersion: number,
    condition: "GOOD" | "DAMAGED" | "REVIEW_REQUIRED",
  ) =>
    mutation<ApiDeposit>(`/api/deposits/${encodeURIComponent(id)}/returns`, {
      expectedVersion,
      condition,
    }),
  refundCandidate: (
    id: string,
    serializedTransaction: string,
    expectedVersion: number,
  ) =>
    mutation<ApiDeposit>(
      `/api/deposits/${encodeURIComponent(id)}/refund-candidate`,
      { serializedTransaction, expectedVersion },
    ),
  verifyRefund: (id: string) =>
    mutation<ApiDeposit>(
      `/api/deposits/${encodeURIComponent(id)}/verify-refund`,
      {},
    ),
};
