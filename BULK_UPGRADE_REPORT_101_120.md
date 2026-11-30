# VoiceDesk Large Bulk Upgrade — Phases 101–120

This batch continues from the Phase 71–100 ZIP and retains prior modules/files.

## Added / improved
- **101–105 Purchase receiving:** partial receipt by PO item, cumulative received quantities, receipt idempotency reference, remaining-quantity checks, stock updates only for received quantities, and supplier payable entries based on received cost rather than full ordered amount.
- **106–108 Purchasing state management:** partially-received status, purchase cancel route (only when nothing has been received), and purchasing summary by state.
- **109–112 Offline review:** manager/owner review decision endpoints/UI for queued operations. Approve is explicitly a review decision and does not execute the transaction; the user must re-enter it online.
- **113–116 Supplier ledger concurrency:** lock supplier while payment/receiving balance is calculated; payable balances use ledger aggregation instead of relying solely on the latest balance-after snapshot.
- **117–120 UI, migration, tests, docs:** Finance Studio can receive remaining quantities and review offline operations; migration 0006 adds status fields/checks/indexes; source-level regression tests added.

## Migration
Apply migrations `0001` through `0006` in order. Migration `0006_partial_receiving_review_queue.sql` is additive and updates purchase/offline status constraints.

## Limitations
- No automatic offline execution/replay; approve/reject records a review outcome only.
- Restore is not implemented.
- PostgreSQL migration/API flows and browser end-to-end testing require a configured database and installed project dependencies.
