import { resolve } from "node:path";

export interface AppConfig {
  databasePath: string;
  origin: string;
  port: number;
  rpcUrl: string;
  networkId: number;
  minimumConfirmations: number;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(): AppConfig {
  return {
    databasePath:
      process.env.LOOPBACK_DATABASE_PATH ??
      resolve(".loopback/loopback.sqlite"),
    origin: process.env.LOOPBACK_ORIGIN ?? "http://localhost:5173",
    port: positiveInteger(process.env.PORT, 8787),
    rpcUrl: process.env.NIMIQ_RPC_URL ?? "https://rpc.nimiqwatch.com",
    networkId: positiveInteger(process.env.NIMIQ_NETWORK_ID, 24),
    minimumConfirmations: positiveInteger(
      process.env.NIMIQ_MIN_CONFIRMATIONS,
      1,
    ),
  };
}
