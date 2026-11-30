# Phase 4 — Supplier Payable Tracker & Return Review Workflow

## What changed
- Received purchase orders now support local payment entries (cash/UPI/bank label, amount, optional reference note, timestamp).
- Supplier payable estimate is calculated from received purchase order totals minus recorded local payments.
- Payments are validated against remaining purchase balance; partial and full payment entries are supported.
- Purchase cards show received status, paid amount, outstanding due, and payment-entry count.
- Return reviews can be marked approved for manual handling or rejected, with a resolution timestamp and note.

## Honest limitations
- Supplier records, purchase orders, payment entries, and return decisions remain browser-local for this module; they are not server accounting records.
- Payment mode is a tracking label only. VoiceDesk does not move money or verify cash/UPI/bank transactions.
- Approving a return does not issue a refund, reverse a transaction, restock inventory, or adjust customer/supplier ledgers.
- This is an operational tracker, not audited accounting software. Export/backup the workspace and use proper accounting reconciliation.
