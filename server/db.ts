import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;",
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS challenges (
      id TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      action TEXT NOT NULL,
      origin TEXT NOT NULL,
      block_height INTEGER NOT NULL,
      message TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rate_limits (
      bucket TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS merchants (
      id TEXT PRIMARY KEY,
      nimiq_address TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      location_name TEXT NOT NULL,
      item_name TEXT NOT NULL,
      deposit_luna INTEGER NOT NULL CHECK (deposit_luna > 0),
      return_policy TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deposits (
      id TEXT PRIMARY KEY,
      short_id TEXT NOT NULL UNIQUE,
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      customer_address TEXT,
      deposit_luna INTEGER NOT NULL CHECK (deposit_luna > 0),
      policy_snapshot TEXT NOT NULL,
      state TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 0,
      deposit_tx_hash TEXT UNIQUE,
      refund_tx_hash TEXT UNIQUE,
      candidate_deposit_tx TEXT,
      candidate_refund_tx TEXT,
      condition TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      deposit_id TEXT NOT NULL REFERENCES deposits(id),
      actor_address TEXT,
      action TEXT NOT NULL,
      previous_state TEXT,
      next_state TEXT NOT NULL,
      request_id TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS deposits_merchant_state ON deposits(merchant_id, state);
    CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges(expires_at);
  `);
  return db;
}
