# Operations and Release Runbook

## Release gate

1. Run `npm ci` and `npm run quality` on Node 22.22.2 or newer.
2. Run `npm audit --omit=dev` and block high or critical findings.
3. Review the staged diff and secret scan output.
4. Back up the persistent SQLite volume and record the previous deploy commit.
5. Deploy with HTTPS, the exact public `LOOPBACK_ORIGIN`, persistent storage, and the reviewed RPC URL.
6. Confirm `/api/health`, security headers, browser fallback, and the full Nimiq Pay acceptance runbook.

## Monitoring

- Probe `/api/health` every minute and alert on API/database failure or sustained chain failure.
- Alert on repeated auth rate-limit events, elevated 5xx responses, or a growing number of receipts stuck in `VERIFYING`/`REFUND_PENDING`.
- Reconcile active liability totals against independently observed deposit and refund transactions daily during the competition.
- Never log session cookies, signatures, serialized transactions, raw device identifiers, or private keys.

## Incident response

If financial state may be wrong, stop issuing new receipts and refunds, preserve the database and logs, record the affected commit/time range, and compare each candidate and verified hash with an independent node. Notify affected merchants with confirmed facts. Restore service only after reconciliation and a tested fix.

## Rollback

Rollback the application to the previously recorded commit without replacing the persistent database. If a schema change is ever introduced, ship a separately tested backward migration first. After rollback, rerun health and read-only receipt checks before re-enabling financial actions.
