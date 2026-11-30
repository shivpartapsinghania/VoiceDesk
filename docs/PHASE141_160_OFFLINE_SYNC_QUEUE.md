# Phase 141–160: Durable sync queue foundation

## Implemented in this batch
- Migration `0008_offline_sync_queue_foundation.sql` adds a scoped durable queue and per-business queue revision table.
- Authenticated server API: queue status, list, submit, and owner/manager review endpoints.
- Client operation ID uniqueness protects duplicate submissions for a user/business.
- Operation types are allow-listed and payload size is capped at 16 KB.
- Revision mismatch (stale client base revision) is marked for manual conflict review.
- Queue events write audit records.
- Network & Continuity Studio includes a server Sync Review Queue tab for note submissions, listing and review decisions.

## Safety boundary / not yet implemented
- Review approval is a human review marker only; it does not execute or replay sale, payment, expense, or stock changes.
- No service worker background sync, durable client-side transaction queue, automatic retry/backoff, cross-device transaction replay, or full merge engine in this batch.
- Queue revision is a queue metadata revision, not a business-data revision. Conflict marking is a conservative review signal, not proof of a conflicting underlying business transaction.
- Install migration `0008` after migrations `0001` through `0007`; authenticated server/database access is required.
