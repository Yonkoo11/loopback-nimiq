# Loopback Security Policy

## Reporting a vulnerability

Please do not open a public issue for an unpatched vulnerability. Until a dedicated security contact is published, use GitHub's private vulnerability reporting feature on the public repository. The repository owner will acknowledge a report within three business days.

Include the affected commit, reproduction steps, impact, and any suggested mitigation. Do not include private keys, seed phrases, or live user data.

## Supported version

Only the latest deployment from `main` is supported during the competition.

## Security model

- The browser and wallet-returned transaction candidate are untrusted.
- Merchant access uses a signed, expiring, single-use Nimiq challenge and an expiring HTTP-only session cookie.
- Deposit and refund success requires independent RPC verification of network, sender where applicable, recipient, exact amount, memo, inclusion, and confirmations.
- State changes use optimistic versions and idempotency keys; SQLite transactions and uniqueness constraints limit replay and race conditions.
- Authentication challenges are rate-limited and sensitive actions are merchant-authorized.
- The service stores public wallet and transaction data, never private keys or seed phrases.

See [PRIVACY.md](PRIVACY.md) for stored data and retention details and `ai/threat-model.md` in the private working tree for the development threat model.

## Deployment requirements

Production must use HTTPS, an exact `LOOPBACK_ORIGIN`, a persistent database volume with backups, and a reviewed Nimiq RPC endpoint. High or critical dependency findings block release. Any incident involving incorrect financial state should put issuance and refunds into maintenance mode until chain state and the audit log are reconciled.
