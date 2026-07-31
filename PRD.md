# Loopback Product Requirements Document

## Product thesis

Loopback turns refundable physical-item deposits into a fast NIM payment flow inside Nimiq Pay.

A participating merchant attaches a reusable item—such as a cup, food container, charger, locker key, or event token—to a deposit. The customer pays that deposit in NIM. When the item returns, staff verify the original deposit, record its condition, and send the refund. The ledger rejects duplicate returns and preserves an auditable history for both sides.

This is a product for operating a return loop, not a generic point-of-sale app, loyalty system, marketplace, or recycling tracker.

## Problem

Reusable-item programs fail when returning the item is less convenient than discarding it. Existing systems commonly introduce one or more barriers:

- a proprietary consumer account or separate app;
- merchant-specific credits instead of money;
- opaque return eligibility;
- manual staff reconciliation;
- no portable proof that a deposit was paid;
- no reliable protection against refunding one deposit twice.

Nimiq Pay can collapse payment, proof, and refund into the wallet already holding the customer's funds.

## Audience

### Primary user

An independent café, food stall, festival operator, campus vendor, or equipment-rental desk that handles reusable items and cannot justify custom payment hardware.

### Secondary user

A customer who wants the deposit returned as money, without opening another consumer account or accepting store credit.

### Initial wedge

Reusable cups and food containers. They have an obvious handoff, simple condition states, frequent repeat use, and a return event that staff can inspect in seconds.

## Product promise

"Pay a deposit. Return anywhere in the loop. Get NIM back."

The promise is only valid within a named merchant network. Loopback will never imply that every merchant accepts every item.

## Core user journeys

### 1. Merchant setup

1. Merchant opens Loopback inside Nimiq Pay.
2. Merchant grants account access through the native wallet confirmation.
3. Merchant signs a domain-separated registration challenge.
4. Merchant creates a location, return policy, and reusable-item type.
5. Loopback produces a merchant QR/deeplink for issuing deposits.

### 2. Issue item and collect deposit

1. Staff selects an item type and deposit amount.
2. Loopback creates a unique deposit ID and canonical transaction memo.
3. Customer scans the QR or opens a Nimiq Pay deeplink.
4. Customer reviews the merchant, item, amount, and policy.
5. Customer approves a `sendBasicTransactionWithData` payment.
6. The backend independently verifies sender, recipient, amount, memo, network, and confirmation.
7. The deposit becomes `ACTIVE`; the customer receives a portable receipt.

### 3. Return and refund

1. Return staff scans the customer's receipt.
2. Loopback shows the deposit status and permitted return locations.
3. Staff records `GOOD`, `DAMAGED`, or `REVIEW_REQUIRED`.
4. For `GOOD`, the merchant approves a NIM refund containing the deposit ID in its memo.
5. The backend verifies the refund and atomically changes the deposit to `REFUNDED`.
6. The receipt becomes visibly closed and cannot be reused.

### 4. Exception handling

- Rejected wallet request: preserve the pending record without claiming payment.
- Transaction not confirmed: show `VERIFYING`, never `PAID`.
- Wrong amount, recipient, or memo: reject the transaction as unrelated.
- Duplicate return: show the original refund reference and block another refund.
- Damaged item: require the published merchant policy and an explicit customer-visible outcome.
- Network unavailable: keep the action queued locally but do not mutate authoritative state.
- Merchant cannot refund: mark `REFUND_DUE`; never silently convert it into store credit.

## Functional requirements

### Customer

- Open directly inside Nimiq Pay through a `nimiqpay://miniapp` link.
- See merchant identity, item, amount, refund policy, and supported return locations before approving payment.
- Pay a NIM deposit using the native provider.
- Receive a QR and human-readable receipt after independent verification.
- View `PENDING`, `VERIFYING`, `ACTIVE`, `RETURN_STARTED`, `REFUNDED`, `REFUND_DUE`, or `DISPUTED` status.
- See the original payment and refund transaction references.
- Export a plain-text or image receipt without exposing unrelated wallet history.

### Merchant

- Authenticate by signing a domain-separated challenge with the Nimiq account.
- Create locations, item types, deposit amounts, and policies.
- Issue a deposit request without manually entering addresses.
- Scan and verify a receipt.
- Record condition and approve refund.
- View outstanding deposit liability by item and location.
- Export a reconciliation report containing deposits, refunds, and exceptions.

### Platform

- Derive identity from verified wallet signatures, not a client-supplied address.
- Generate globally unique, unguessable deposit IDs.
- Use idempotency keys for issue, verify, return, and refund commands.
- Verify all on-chain facts server-side.
- Make state transitions atomic and append-only in the audit log.
- Store no private key or seed phrase.
- Require explicit consent before requesting the Nimiq Pay device identifier.
- Match the language selected in Nimiq Pay, with English fallback.

## State machine

```text
DRAFT
  -> PAYMENT_PENDING
  -> VERIFYING
  -> ACTIVE
  -> RETURN_STARTED
  -> REFUND_PENDING
  -> REFUNDED

Exception branches:
PAYMENT_PENDING -> CANCELLED
VERIFYING -> PAYMENT_REJECTED
ACTIVE -> REVIEW_REQUIRED
RETURN_STARTED -> REVIEW_REQUIRED
REFUND_PENDING -> REFUND_DUE
REVIEW_REQUIRED -> REFUND_PENDING | DISPUTED | ACTIVE
```

Terminal states are `REFUNDED`, `CANCELLED`, `PAYMENT_REJECTED`, and `DISPUTED`. No transition may move a terminal record back to an active state.

## Nimiq integration requirements

The product targets sponsor depth 5/5. Each committed surface is visible in the live journey and has a binary acceptance test.

1. `@nimiq/mini-app-sdk` `init()` initializes the injected provider.
2. `listAccounts()` selects the wallet account through native consent.
3. `sign()` authenticates merchants and signs domain-separated operational receipts.
4. `isConsensusEstablished()` blocks financial actions when the wallet cannot confirm network readiness.
5. `getBlockNumber()` anchors signed challenges and transaction-validity context.
6. `sendBasicTransactionWithData()` performs deposits and refunds with canonical memos.
7. `requestDeviceIdentifier()` provides a consented, origin-scoped anti-abuse signal; it never substitutes for wallet identity.
8. `window.nimiqPay.language` localizes the experience to the wallet setting.
9. `nimiqpay://miniapp?url=...` enables customer and merchant acquisition directly into the full provider environment.
10. Nimiq chain verification independently confirms transaction inclusion and exact transfer semantics.

If the Nimiq provider is removed, registration, deposit, verification, return proof, and refund cease to work. That is the definition of load-bearing integration.

## Transaction memo protocol

Nimiq transaction data is limited, so the memo must be compact, versioned, and deterministic.

Proposed text form:

```text
LB1:D:<deposit-id-short>:<checksum>
LB1:R:<deposit-id-short>:<checksum>
```

- `LB1` is the protocol version.
- `D` and `R` distinguish deposit from refund.
- The short ID maps to the server's full random identifier.
- The checksum detects transcription or tampering mistakes.
- No name, email, location history, or condition note goes on-chain.

The exact encoding must be proven to fit the provider's current transaction-data limit before implementation is accepted.

## Data model

### Merchant

- `id`
- `nimiq_address`
- `display_name`
- `signature_public_key`
- `status`
- `created_at`

### Location

- `id`
- `merchant_id`
- `name`
- `return_policy_id`
- `active`

### ItemType

- `id`
- `merchant_id`
- `name`
- `deposit_luna`
- `condition_policy`
- `active`

### Deposit

- `id`
- `short_id`
- `merchant_id`
- `issue_location_id`
- `item_type_id`
- `customer_address`
- `deposit_luna`
- `deposit_tx_hash`
- `refund_tx_hash`
- `state`
- `version`
- `created_at`
- `updated_at`

### AuditEvent

- `id`
- `deposit_id`
- `actor_address`
- `action`
- `previous_state`
- `next_state`
- `request_id`
- `signed_payload_hash`
- `created_at`

## Trust boundaries

- Nimiq Pay owns wallet keys and user confirmations.
- The chain is authoritative for payment and refund inclusion.
- The backend is authoritative for the return state machine and replay protection.
- Staff are authoritative only for physical inspection; a signature proves who asserted a condition, not that the condition was objectively true.
- The client is never authoritative for amounts, payment success, refund success, or deposit state.

## Security and abuse requirements

- Domain-separated signatures include app origin, action, merchant ID, challenge nonce, block height, and expiration.
- Challenges are single-use and expire.
- Deposit and refund verification requires exact sender, recipient, amount, memo, and network match.
- Refund transition uses a database uniqueness constraint on `deposit_id` and `refund_tx_hash`.
- QR receipts contain opaque IDs, not wallet secrets or reusable authorization tokens.
- Device identifiers are optional, consented, hashed again server-side, and used only as one risk signal.
- Rate limits exist per origin-scoped device signal, wallet, merchant, location, and IP, with documented false-positive handling.
- Admin corrections append compensating events; history is never overwritten.
- Logging excludes signatures, complete device identifiers, and unnecessary personal data.
- Financial actions fail closed when consensus or verification is unavailable.

## Privacy requirements

- No account creation beyond wallet authentication.
- No undisclosed analytics.
- No location tracking outside a merchant-selected return location.
- No customer name, email, or phone required for the core flow.
- Publish retention periods and deletion behavior for operational records.
- Explain that public blockchain transfers remain visible.

## Accessibility and mobile requirements

- Entire core flow works at narrow mobile width and within Nimiq Pay's WebView.
- Touch targets are at least 44px.
- Status is never communicated by color alone.
- Scanner screens have manual-code fallback.
- Critical amount, recipient, and refund policy remain visible before wallet approval.
- English, Spanish, German, French, and Portuguese are structurally supported using Nimiq Pay language detection.

## Success measures

### Product

- Completed deposit-to-refund loops.
- Median time from receipt scan to confirmed refund.
- Return completion rate.
- Duplicate-refund attempts blocked.
- Refunds entering `REFUND_DUE` or `DISPUTED`.
- Repeat customers and repeat merchants.

### Competition alignment

- A new user completes the customer flow without instructions.
- Every financial state shown in the UI is independently verified.
- NIM is used for both deposit and refund.
- Real merchants or event operators test the product.
- Public progress tells one consistent product story.

## Phase 1 Gate

Core Action: In Nimiq Pay, a merchant issues a reusable-item deposit, a customer pays real NIM, return staff verify the deposit, and the merchant sends a real NIM refund.

Success Test: The complete deposit-to-refund flow is independently verified on-chain, ends in `REFUNDED`, displays both transaction references, and rejects a second return attempt for the same deposit.

Minimum Technology: Svelte + TypeScript, `@nimiq/mini-app-sdk`, Nimiq provider, Nimiq transaction verifier, small typed API, relational database, QR encoding/scanning.

Not Phase 1: USDT, EVM contracts, loyalty points, marketplace discovery, multi-merchant net settlement, automated arbitration, inventory procurement, carbon-credit claims, or hardware integration.

## Product phases

### Phase 1 — Proven return loop

- Provider initialization and readiness.
- Merchant signature authentication.
- Merchant/item/policy setup.
- NIM deposit with canonical memo.
- Independent transaction verification.
- Portable receipt and QR.
- Return inspection.
- NIM refund with canonical memo.
- Atomic state transition and replay rejection.
- Cold mobile test inside Nimiq Pay.

### Phase 2 — Operational integrity

- Multiple locations and return-anywhere rules.
- Refund-liability dashboard.
- Reconciliation exports.
- Refund-due and dispute workflow.
- Consent-based device risk signal.
- Localization and accessibility completion.
- Structured observability and recovery runbooks.

### Phase 3 — Product completeness

- Merchant onboarding and policy templates.
- Customer receipt library.
- Cross-merchant network rules.
- Merchant settlement accounting where justified.
- Real pilot operations and feedback loop.
- Public documentation, contribution guide, and integration examples.

### Phase 4 — Presentation and distribution

- Final visual system and motion behavior.
- Landing page and direct Nimiq Pay deeplinks.
- Public merchant pilot results.
- Short product walkthrough showing one real loop.
- Submission narrative mapped directly to the scoring rubric.

## Explicit non-goals

- Holding merchant or customer private keys.
- Claiming legal escrow without the required custody structure.
- Guaranteeing the physical condition of returned items.
- Becoming a generic POS or wallet.
- Issuing a token.
- Using blockchain for item metadata that belongs in a private operational database.

## Open decisions requiring evidence

- Exact public RPC or web-client method used to verify NIM transaction inclusion.
- Whether refunds are always initiated from the same merchant address that received the deposit.
- Maximum reliable transaction-data payload through the current Mini App provider.
- Merchant policy for partial refunds and damaged items.
- Whether cross-merchant returns require prefunding, periodic settlement, or a shared operator.

These are engineering investigations, not assumptions to hide in implementation.
