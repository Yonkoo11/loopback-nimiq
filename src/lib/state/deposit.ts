export type DepositStatus =
  | "payment-review"
  | "payment-pending"
  | "verifying"
  | "active"
  | "return-started"
  | "refund-pending"
  | "refunded"
  | "needs-review";

export interface DepositView {
  id: string;
  merchant: string;
  location: string;
  item: string;
  amountNim: number;
  policy: string;
  status: DepositStatus;
  depositTx?: string;
  refundTx?: string;
  version?: number;
  merchantAddress?: string;
  customerAddress?: string;
}

export const sampleDeposit: DepositView = {
  id: "7K4M",
  merchant: "Juniper Coffee",
  location: "Market counter",
  item: "12 oz return cup",
  amountNim: 8,
  policy: "Return clean or rinsed at any Juniper return counter.",
  status: "active",
  depositTx: "84F…1A2",
};
