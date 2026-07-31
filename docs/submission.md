# Nimiq Mini Apps Competition Submission

## Project name

Loopback

## One-line description

Refundable reusable-item deposits in NIM, independently verified from payment through refund.

## Description

Loopback helps cafés, events, campuses and rental counters run reusable-item deposits without proprietary credits or another customer account. A merchant issues a portable Loop Receipt, a customer approves the exact NIM deposit in Nimiq Pay, and staff scan the receipt when the physical item comes back. The merchant then refunds the same wallet in NIM.

Nimiq is load-bearing throughout the journey. Loopback uses the Mini Apps SDK for account consent, merchant signatures, consensus and block checks, plus native transactions with compact `LB1` receipt memos. Browser transaction results remain candidates: a separate server independently checks chain inclusion, sender, recipient, amount, network and memo before the receipt becomes active or refunded.

The product’s core safety property is simple: no false financial success and no duplicate refund. A relational state machine snapshots the merchant’s return policy, applies optimistic versioning and idempotency keys, and commits each transition with an append-only audit event. Customers get money back rather than store credit; merchants get a live liability ledger and deterministic handling of repeated returns.

## Stack

Svelte 5, TypeScript, Vite, Nimiq Mini App SDK, Nimiq Core, Nimiq JSON-RPC, Hono, Node.js 22, SQLite, Zod and Vitest.

## Submission links

- Live Mini App: pending approved deployment
- Source repository: https://github.com/Yonkoo11/loopback-nimiq
- Demo video: pending real Nimiq Pay acceptance recording
