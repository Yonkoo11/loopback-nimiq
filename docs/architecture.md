# Loopback Architecture

## Boundaries

The Nimiq Pay WebView is untrusted application input. It may request wallet actions, but it cannot declare that money moved. The Hono API owns authorization and state transitions. SQLite owns durable receipt, version, uniqueness, and audit records. An independent Nimiq JSON-RPC endpoint owns chain-observation evidence.

```text
Nimiq Pay WebView
  Svelte UI -> Mini App SDK -> native wallet approval
      |
      v
Hono API -> authorization -> deposit state machine -> SQLite audit log
      |
      v
Independent Nimiq JSON-RPC verification
```

## Financial invariants

- A wallet-returned serialized transaction is only a candidate.
- A deposit becomes `ACTIVE` only after the server observes the exact network, recipient, Luna amount, `LB1:D:<receipt>` memo, inclusion, and confirmation threshold.
- A refund becomes `REFUNDED` only after the same independent checks plus the registered merchant sender and original paying-wallet recipient.
- Every mutating command is versioned and idempotent.
- Transaction hashes are unique and state transitions commit with an audit event.
- A merchant cannot act on a receipt owned by another merchant address.

## Module responsibilities

- `src/lib/nimiq/`: provider discovery and native wallet requests; no authoritative financial state.
- `src/lib/api/`: typed HTTP transport; no business rules.
- `src/lib/protocol/`: compact memo encoding and parsing shared by client and server.
- `server/auth/`: signed challenge and session lifecycle.
- `server/deposits/`: receipt persistence and state transitions.
- `server/nimiq/`: transaction parsing, RPC transport, and semantic verification.
- `server/app.ts`: validation, authorization, and HTTP routing.

Dependencies point from transport toward domain modules. Database and chain checks never depend on UI state.
