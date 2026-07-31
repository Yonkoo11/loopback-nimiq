# Contributing to Loopback

Loopback handles financial state, so small, testable changes are preferred over broad rewrites.

## Development workflow

1. Create a focused branch.
2. Install exact dependencies with `npm ci`.
3. Keep wallet calls behind `src/lib/nimiq/provider.ts` and API calls behind `src/lib/api/client.ts`.
4. Never treat a browser callback as confirmed payment.
5. Add tests for every state transition and failure path.
6. Run `npm test`, `npm run check`, `npm run build`, and `npm run format:check`.
7. Explain user-visible behavior and evidence in the pull request.

Do not commit environment files, private keys, RPC credentials, wallet exports, device identifiers, or production database files. See `SECURITY.md` before touching authentication, transactions or deployment.

## Invariants

- `ACTIVE` requires an independently verified deposit transaction.
- `REFUNDED` requires an independently verified refund transaction.
- A receipt accepts at most one deposit hash and one refund hash.
- Financial mutations are versioned, idempotent, atomic and audited.
- Refund recipient and value come from the verified original payment and immutable policy snapshot.
- Physical condition is a signed staff assertion, not an on-chain fact.
