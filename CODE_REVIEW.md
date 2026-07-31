# Code Review — 31 July 2026

Reviewed commit: `1e8853c` plus the hardening amendments recorded below.

## Scope

Manual review covered wallet/provider boundaries, API authorization, challenge/session handling, transaction parsing and RPC verification, database transitions, public receipt data, error behavior, frontend recovery, deployment configuration, tests, and dependency risk.

CodeRabbit CLI was attempted but could not run because it requires an authenticated interactive session. No automated CodeRabbit result is claimed.

## Blocking findings fixed

1. Unknown backend/RPC errors could be returned verbatim. The global handler now exposes only validation and known safe product errors, attaches a request ID, and returns a generic 500 for unknown failures.
2. State-changing requests had exact CORS but no explicit request-origin check. Requests with a mismatched `Origin` or `Sec-Fetch-Site: cross-site` now fail before the route handler.
3. Transaction candidate payloads and general API bodies were not tightly bounded. Serialized transactions are capped at 4 KiB and API request bodies at 16 KiB.
4. Security headers originally covered API responses only. Static app responses now receive CSP, content-type, referrer, and permissions policies; HTTPS deployments also receive HSTS.
5. Merchant ownership checks were required on refund candidate and verification paths. Both compare the authenticated wallet to the receipt merchant.

## Verification evidence

- `npm run quality`: formatting, Svelte/TypeScript diagnostics, 20 tests across 7 files, frontend build, and Node server build pass.
- `npm audit --omit=dev`: zero production vulnerabilities.
- Full audit: one low-severity Windows-only esbuild development-server advisory nested under `tsup`; no high/critical finding.
- Local production smoke: `/api/health` reported API, database, chain, and network 24 ready.
- Cross-origin smoke: a foreign-origin POST was rejected with HTTP 400 before input parsing.
- Public Nimiq RPC probe: a recent `getTransactionByHash` response included `blockNumber`, `confirmations`, `networkId`, `from`, `to`, `value`, hex `recipientData`, and `executionResult`, matching the verifier adapter.
- Desktop and mobile production screenshots were inspected; the mobile merchant CTA/nav overlap found during review was fixed.

## Residual risks

- Node's built-in SQLite API is still marked experimental in Node 22, though the database integration tests pass. Deployment is pinned to Node 22.22.2+ and persistent backups are required.
- The default public RPC is suitable for testing but is an external availability dependency. Production monitoring and an operator-reviewed fallback are required.
- Real Nimiq Pay wallet dialogs, app allowlisting, and live deposit/refund hashes remain an acceptance gate, not a code-review result.
- CodeRabbit and GitHub-hosted CI cannot be proven until the repository is published and authenticated.
