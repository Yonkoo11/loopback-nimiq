# Nimiq Pay Acceptance Runbook

Record the app version, Nimiq Pay build, device/OS, network, UTC time, receipt ID, and transaction hashes for every run. Use only a deliberately small amount that the tester approves in the native wallet dialog.

## Required happy path

1. Open the hosted HTTPS app inside Nimiq Pay.
2. Confirm the provider reports consensus and an account only after consent.
3. Sign in as merchant; confirm a second use of the same challenge fails.
4. Configure the merchant’s receiving wallet, item, deposit, and return policy.
5. Issue a receipt and open it as the customer.
6. Approve the exact NIM deposit. Confirm the UI remains pending until RPC inclusion is observed, then becomes active.
7. Record the physical return as the receiving merchant.
8. Approve the exact refund to the original paying wallet. Confirm the UI remains pending until independent verification, then becomes refunded.
9. Retry the return and refund commands. Confirm no second refund can be created.

## Required negative cases

- Browser-only mode clearly blocks real wallet actions.
- No-consensus mode disables deposit, authentication, and refund submission.
- Wrong wallet cannot administer another merchant’s receipt.
- Wrong network, recipient, amount, memo, sender, and insufficient confirmation never produce success.
- Expired, wrong-origin, wrong-address, and reused challenges fail.
- Refreshing during a pending transaction recovers from the server record.

This runbook is not marked complete until transaction hashes and device evidence are captured from an approved real-wallet run.
