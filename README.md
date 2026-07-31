# Loopback

> Refundable reusable-item deposits in NIM, with independent transaction verification.

Loopback is a mobile-first Nimiq Pay Mini App for cafés, events, campuses, and rental counters. A merchant issues a reusable-item receipt, the customer pays a native NIM deposit, staff record the physical return, and the merchant refunds the exact paying wallet. The receipt closes only after an independent Nimiq RPC confirms both transfers.

![Loopback customer and merchant experience](docs/screenshots/loopback-overview.png)

## Why Nimiq is load-bearing

- `@nimiq/mini-app-sdk` initializes the provider injected by Nimiq Pay.
- `listAccounts()` requests native account consent.
- `sign()` authenticates merchants with a single-use, domain-separated challenge.
- `isConsensusEstablished()` and `getBlockNumber()` gate financial actions and challenge freshness.
- `sendBasicTransactionWithData()` carries real deposits and refunds with `LB1:D:<receipt>` and `LB1:R:<receipt>` memos.
- A separate server calls Nimiq RPC to verify inclusion, sender, recipient, value, network and memo before authoritative state changes.

Removing Nimiq Pay breaks merchant identity, deposit approval, transaction binding and refund approval—the chain integration is the product, not a decorative wallet button.

## Current evidence

Implemented and locally tested:

- Responsive customer receipt, merchant setup, issue, return, refund and liability flows
- Official Mini App SDK adapter with explicit browser fallback
- HTTP-only merchant sessions and single-use signature challenges
- SQLite relational persistence, optimistic versions, uniqueness constraints and append-only audit events
- Serialized-transaction inspection plus independent Nimiq RPC verification
- Idempotent issue, candidate, return and verification commands
- QR receipt generation, camera-file decoding and manual-code fallback
- Production Node server, health endpoint, security headers and Docker deployment

Live Nimiq Pay and real-value evidence follows [docs/acceptance.md](docs/acceptance.md). Do not interpret local tests or browser preview data as proof that an on-chain transfer occurred.

## Architecture

```text
Nimiq Pay WebView
  Svelte UI ── @nimiq/mini-app-sdk ── native wallet confirmations
      │
      ▼
Typed HTTP API
  wallet challenge auth ── deposit state machine ── audit log
      │                                      │
      ▼                                      ▼
SQLite relational database          independent Nimiq RPC
```

The browser callback is a candidate transaction, never payment proof. The server parses the signed transaction, independently observes it through RPC, checks its exact semantics, and only then commits `ACTIVE` or `REFUNDED` in the same database transaction as its audit event.

## Run locally

Prerequisites: Node.js 22.22.2 or newer and npm.

```bash
npm ci
npm run build
npm start
```

Open `http://localhost:8787`. The production server serves both the built frontend and `/api`.

For frontend development, run these in separate terminals:

```bash
npm run start:dev
npm run dev
```

Vite proxies `/api` to `http://127.0.0.1:8787`. Copy `.env.example` values into your deployment environment; never commit runtime secrets.

## Test inside Nimiq Pay

1. Get allowlisted testing access if the current Nimiq Pay build requires it.
2. Start the API with `LOOPBACK_ORIGIN` set to the exact frontend origin.
3. Run Vite with network access using `npm run dev`.
4. Open the displayed LAN URL from Nimiq Pay’s Mini Apps screen.
5. Verify account consent, consensus, merchant signature, a low-value deposit, return, refund, both transaction references, and rejection of a second return.

The canonical acceptance script is in [docs/acceptance.md](docs/acceptance.md).

## Quality commands

```bash
npm test
npm run check
npm run build
npm run format:check
npm audit --omit=dev
```

## Configuration

| Variable                  | Purpose                                                                     | Default                      |
| ------------------------- | --------------------------------------------------------------------------- | ---------------------------- |
| `LOOPBACK_ORIGIN`         | Exact public frontend origin allowed by CORS and bound into auth challenges | `http://localhost:5173`      |
| `LOOPBACK_DATABASE_PATH`  | Persistent SQLite database path                                             | `.loopback/loopback.sqlite`  |
| `NIMIQ_RPC_URL`           | Independent Nimiq JSON-RPC endpoint                                         | `https://rpc.nimiqwatch.com` |
| `NIMIQ_NETWORK_ID`        | Required transaction network                                                | `24`                         |
| `NIMIQ_MIN_CONFIRMATIONS` | Inclusion threshold before financial success                                | `1`                          |
| `PORT`                    | API and production web server port                                          | `8787`                       |

## Security and privacy

Loopback never receives wallet private keys or seed phrases. Wallet-sensitive actions are approved inside Nimiq Pay. Public-chain transfers remain visible. Operational records contain wallet addresses, receipt state and transaction hashes; retention and user expectations are documented in [PRIVACY.md](PRIVACY.md). Vulnerability reporting is documented in [SECURITY.md](SECURITY.md).

## Project documentation

- [PRD.md](PRD.md) — requirements and user journeys
- [docs/brand.md](docs/brand.md) — production logo assets and usage rules
- [docs/architecture.md](docs/architecture.md) — trust boundaries and invariants
- [docs/acceptance.md](docs/acceptance.md) — real-wallet acceptance runbook
- [docs/operations.md](docs/operations.md) — monitoring, incident, and rollback runbook
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution workflow

## License

MIT — see [LICENSE](LICENSE).
