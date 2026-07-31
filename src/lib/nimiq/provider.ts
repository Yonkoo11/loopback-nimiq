import {
  getHostLanguage,
  init,
  requestDeviceIdentifier,
  type ErrorResponse,
  type NimiqProvider,
} from "@nimiq/mini-app-sdk";
import type {
  LoopbackWallet,
  ProviderSnapshot,
  TransactionRequest,
  WalletResult,
} from "./types";

function isError(value: unknown): value is ErrorResponse {
  return typeof value === "object" && value !== null && "error" in value;
}

function browserLanguage(): string {
  return getHostLanguage() ?? navigator.language.split("-")[0] ?? "en";
}

export class NimiqPayWallet implements LoopbackWallet {
  #provider?: NimiqProvider;

  async connect(): Promise<ProviderSnapshot> {
    try {
      this.#provider = await init({ timeout: 1_500 });
      const [accounts, consensus, blockNumber] = await Promise.all([
        this.#provider.listAccounts(),
        this.#provider.isConsensusEstablished(),
        this.#provider.getBlockNumber(),
      ]);
      if (isError(accounts)) {
        return {
          phase: "permission-denied",
          language: browserLanguage(),
          detail: accounts.error.message,
        };
      }
      if (!consensus) {
        return {
          phase: "consensus-unavailable",
          account: accounts[0],
          blockNumber,
          language: browserLanguage(),
          detail:
            "Nimiq Pay is connected, but network consensus is not established.",
        };
      }
      return {
        phase: "ready",
        account: accounts[0],
        blockNumber,
        language: browserLanguage(),
        detail: "Nimiq Pay provider and consensus are ready.",
      };
    } catch {
      return {
        phase: "browser-preview",
        language: browserLanguage(),
        detail:
          "Open Loopback inside Nimiq Pay to approve real deposits and refunds.",
      };
    }
  }

  async sign(message: string) {
    if (!this.#provider) throw new Error("Nimiq Pay provider is not ready");
    const result = await this.#provider.sign({ message });
    if (isError(result)) throw new Error(result.error.message);
    return result;
  }

  async sendWithData(request: TransactionRequest): Promise<WalletResult> {
    if (!this.#provider)
      return {
        ok: false,
        type: "PROVIDER_UNAVAILABLE",
        message: "Open in Nimiq Pay first.",
      };
    const result = await this.#provider.sendBasicTransactionWithData({
      recipient: request.recipient,
      value: request.valueLunas,
      data: request.memo,
    });
    if (isError(result))
      return {
        ok: false,
        type: result.error.type,
        message: result.error.message,
      };
    return { ok: true, serializedTransaction: result };
  }

  async requestRiskSignal(): Promise<string | null> {
    try {
      return await requestDeviceIdentifier({
        reason:
          "Help Loopback limit repeated fraudulent return attempts on this device.",
      });
    } catch {
      return null;
    }
  }
}
