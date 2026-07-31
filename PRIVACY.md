# Loopback Privacy Notice

Last updated: 31 July 2026

Loopback operates reusable-item deposits without asking customers to create a conventional account. Wallet interactions occur inside Nimiq Pay; Loopback never receives a seed phrase or private key.

## Data processed

For operation and fraud prevention, Loopback stores merchant and customer public Nimiq addresses, merchant program details, receipt identifiers, deposit and refund transaction hashes, amounts, return condition assertions, state-change audit events, request identifiers and timestamps.

If a user explicitly accepts Nimiq Pay’s device-identifier prompt, Loopback may use a one-way, origin-scoped identifier as one rate-limit signal. Denial does not block legitimate deposits or refunds. Raw device identifiers are not shown to merchants and must not be written to application logs.

Loopback does not require customer names, email addresses or phone numbers for the core flow. It does not include undisclosed advertising trackers or sell personal data.

## Public blockchain data

Nimiq transfers are public. Wallet addresses, values, transaction data and transaction hashes may remain visible on the blockchain independently of Loopback and cannot be deleted by this service.

## Retention

Operational receipt and audit records are retained for 12 months after a loop reaches a terminal state, unless a merchant must retain them longer to meet a documented legal or accounting requirement. Expired authentication challenges and sessions may be deleted earlier. Backups follow the same retention window.

## Access and deletion

A merchant can request export or deletion of off-chain merchant configuration and expired operational records by opening an issue in the public project repository. Records required to demonstrate a completed payment/refund or resolve an active dispute may be retained until that purpose ends. Public blockchain data cannot be removed by Loopback.

## Security

Wallet approvals stay inside Nimiq Pay. Merchant sessions use signed, expiring, single-use challenges and HTTP-only cookies. Financial success is displayed only after independent transaction verification.

Privacy requests may be submitted through the public repository's issue tracker. Do not include seed phrases, private keys, signatures, or other secrets in an issue.
