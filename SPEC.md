# Loopback Build Specification

## 1. Problem Statement

Reusable-item programs commonly require proprietary consumer accounts, merchant credits, manual reconciliation, or opaque refund rules. Customers need portable proof that they paid a refundable deposit, while merchants need to prevent duplicate refunds and track outstanding liability without installing new payment hardware.

Loopback solves the deposit-return loop for small merchants and events inside Nimiq Pay. The initial product serves reusable cups and food containers.

## 2. Solution Overview

Loopback is a mobile-first Nimiq Pay Mini App. A merchant defines an item and deposit policy, then issues a QR or deeplink. The customer approves a NIM payment containing a compact Loopback memo. The backend independently verifies that payment before issuing an active receipt. Return staff scan the receipt, record condition, and the merchant approves a NIM refund. Independent verification closes the receipt, while atomic state transitions prevent reuse.

Product promise: **Pay a deposit. Return anywhere in the loop. Get NIM back.**

The application must not describe itself as legal escrow, claim that blockchain proves physical condition, or imply environmental impact without evidence.

## 3. Technical Decisions

- Frontend: Svelte 5, TypeScript, Vite, mobile-first responsive CSS.
- Wallet integration: `@nimiq/mini-app-sdk` behind a narrow typed adapter.
- API: TypeScript HTTP service with runtime request validation.
- Persistence: PostgreSQL-compatible relational model; local development may use an embedded adapter only if behavioral contracts remain identical.
- Transaction verification: official Nimiq client or documented RPC selected after an executable evidence probe.
- Protocol: versioned `LB1` memo grammar for deposits and refunds.
- Authentication: server-issued, single-use, domain-separated wallet-signature challenges.
- State: server-authoritative deposit state machine with optimistic versioning, idempotency keys, uniqueness constraints, and append-only audit events.
- Critical truth rule: a browser wallet callback is a candidate transaction reference, never confirmation.
- Secret rule: no wallet private key, seed phrase, API credential, or secret-bearing file enters source control or logs.
- Design: light-only operational interface, optimized for outdoor merchant use and diverse non-technical users.

## 4. Data & Logic

### Core entities

- Merchant: verified Nimiq address, public signing identity, display name, status.
- Location: merchant ownership, name, return policy, active state.
- ItemType: name, deposit amount in Luna, condition policy, active state.
- Deposit: random full ID, short protocol ID, merchant, location, item type, customer address, amounts, transaction hashes, state, version, timestamps.
- AuditEvent: actor, action, prior and next state, request ID, signed-payload hash, timestamp.

### State machine

`DRAFT → PAYMENT_PENDING → VERIFYING → ACTIVE → RETURN_STARTED → REFUND_PENDING → REFUNDED`

Exception paths cover cancellation, rejected payment, review, refund due, and dispute. Terminal states cannot return to active states.

### Invariants

1. One deposit has at most one accepted deposit transaction.
2. One transaction hash can activate at most one deposit.
3. One deposit has at most one accepted refund transaction.
4. `ACTIVE` requires verified deposit inclusion and exact semantics.
5. `REFUNDED` requires verified refund inclusion and exact semantics.
6. Every mutation and audit event commit atomically.
7. Client input cannot set authoritative financial state.
8. Policy changes cannot alter previously accepted deposit terms.

### Nimiq integration

- `init()` for provider readiness.
- `listAccounts()` for consented wallet selection.
- `sign()` for merchant authentication and operational assertions.
- `isConsensusEstablished()` and `getBlockNumber()` for financial readiness and freshness.
- `sendBasicTransactionWithData()` for real NIM deposits and refunds.
- Independent chain lookup for inclusion and semantic verification.
- `requestDeviceIdentifier()` as an optional, consented abuse signal only.
- `window.nimiqPay.language` for host-language localization.
- `nimiqpay://miniapp` deeplinks for provider-enabled acquisition.

## 5. UI/UX Design

### Design character

Trustworthy, circular, tangible, and quick. The signature visual object is the **Loop Receipt**: a vertical timeline connecting deposit and refund as two verified monetary events around a physical return. It must look like a useful receipt, not a crypto dashboard.

### Color mode

Light-only. Merchants may use the app outdoors, the audience is non-technical, and the product should resemble dependable operational software rather than a trading interface.

### Essential screens

1. Role-aware home: open customer receipt or merchant workspace.
2. Merchant onboarding: wallet authentication and basic program setup.
3. Issue deposit: item, amount, policy, customer QR/deeplink.
4. Customer review and pay: merchant, item, amount, policy, native wallet action.
5. Loop Receipt: verifying, active, return started, refund due, refunded, or disputed.
6. Return scan: scan/manual entry, condition, refund approval.
7. Merchant liabilities: active deposits, refunds due, completed loops, reconciliation.

### Interaction rules

- One primary action per view.
- Financial amount, recipient role, and refund policy remain visible before approval.
- Empty, loading, populated, and error states exist for every screen.
- Touch targets are at least 44px and input text at least 16px.
- Status never relies on color alone.
- Inline progress and recovery replace generic toast-only feedback.
- Mobile bottom navigation contains no more than four destinations.
- Reduced-motion preference disables non-essential motion.

## 6. File Structure

```text
src/
  app.css
  lib/
    api/
    auth/
    i18n/
    nimiq/
    protocol/
    state/
    ui/
  routes/
    customer/
    merchant/
server/
  audit/
  auth/
  deposits/
  merchants/
  nimiq/
  reports/
  risk/
tests/
  unit/
  integration/
  browser/
ai/
  integration-evidence.md
  phase1-evidence.md
```

## 7. Features & Behavior

### Phase 1 required features

1. Provider initializes inside Nimiq Pay and shows an explicit browser fallback outside it.
2. Merchant authenticates through a verified, single-use Nimiq signature challenge.
3. Merchant creates one location, item type, deposit amount, and immutable policy snapshot.
4. Customer reviews and broadcasts a real NIM deposit containing an `LB1:D` memo.
5. Independent verification alone moves the deposit to `ACTIVE`.
6. Customer receives a portable QR Loop Receipt.
7. Staff scans or manually enters the receipt and records condition.
8. Merchant broadcasts a real NIM refund containing an `LB1:R` memo.
9. Independent verification moves the deposit to `REFUNDED`.
10. Concurrent or repeated return attempts cannot create another valid refund.
11. Permission rejection, chain unavailability, verifier delay, malformed memo, wrong amount, and wrong recipient have recoverable UI states.

### Explicit exclusions from Phase 1

USDT, EVM contracts, loyalty points, generic POS features, marketplace discovery, automated arbitration, carbon accounting, multi-merchant settlement, and hardware integrations.

## 8. Acceptance Criteria

### Functional

- A fresh merchant can authenticate and configure one deposit program.
- A fresh customer can pay the exact real NIM deposit inside Nimiq Pay.
- The browser callback cannot activate a deposit without independent verification.
- Wrong amount, recipient, memo, network, or transaction state does not activate a deposit.
- A verified receipt can initiate one return.
- A real verified refund moves the receipt to `REFUNDED` and displays both transaction references.
- A second or concurrent return attempt yields a deterministic already-processed result.
- Wallet rejection and network failure preserve safe retry state without duplicate mutation.

### Sponsor depth

- Removing the Nimiq provider breaks merchant identity, deposit, return proof, and refund.
- Every committed provider surface has a named test and evidence reference.
- NIM is used for both the deposit and refund.
- Nimiq Pay deeplinks open the correct contextual flow.
- Host language is respected.

### Quality

- Mobile layout works at 375px without horizontal scrolling.
- Every interactive control has default, hover where applicable, active, disabled, and focus-visible states.
- Text and UI contrast meet WCAG AA.
- No financial success is displayed before verification.
- No secret-shaped file or key-shaped source string is tracked.
- Unit, integration, and browser checks pass.
- A cold acceptance run inside Nimiq Pay is recorded in `ai/phase1-evidence.md`.
