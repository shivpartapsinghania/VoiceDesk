# Phase 41–60 Bulk Upgrade — Network Operations Backend

## Included in this batch
- **41 Branch management API:** business-membership-scoped branch directory; first branch auto-created as main branch.
- **42 Branch inventory API:** branch-specific stock read endpoint; initial main-branch stock seeded from existing product quantities.
- **43–44 Transfer workflow:** request → approve → dispatch → receive/cancel. Dispatch deducts source branch stock; receive increments destination stock. Stock rows lock during dispatch and transfer records lock during transitions.
- **45 Role checks:** branch creation and sensitive transfer transitions require owner/manager membership.
- **46 Audit events:** server-side event records for branch creation and transfer lifecycle.
- **47 Notifications:** user-scoped read endpoint and mark-read endpoint (notification generation is not yet wired to business events).
- **48–50 Offline/idempotency:** sync-journal endpoint records idempotent operation IDs; it is not a transaction replay/sync engine and does not resolve conflicts.
- **51–54 Customer credit, supplier integration, purchasing, imports:** not implemented in this batch.
- **55 Backup/restore:** business-scoped operational JSON export for branches/transfers/audit only; not a full backup and no restore path.
- **56 Analytics:** no branch analytics yet.
- **57–58 Reliability/security:** input checks, membership scope, role checks, row locking, duplicate operation protection and security headers. More production hardening still required.
- **59 UI:** existing Network & Continuity UI remains local-only and has not been migrated to these APIs yet.
- **60 Testing:** static integrity tests added; runtime integration tests require configured PostgreSQL and Firebase credentials.

## API routes
Authenticated endpoints (business selected by `X-Business-Id`):
- `GET/POST /api/network/branches`
- `GET /api/network/inventory/:branchId`
- `GET/POST /api/network/transfers`
- `POST /api/network/transfers/:id/:action` where action is approve, dispatch, receive or cancel
- `GET /api/network/audit`
- `GET /api/network/notifications`
- `POST /api/network/notifications/:id/read`
- `POST /api/network/sync-journal`
- `GET /api/network/export`

## Setup
Apply migration `0003_network_operations.sql` after `0001` and `0002`. The server must connect with a database role permitted to execute these scoped API operations. Do not expose database credentials. Migration tables have RLS enabled; no client-facing policies are added.

## Known limitations
This is a backend foundation, not a completed production multi-branch retail platform. Branch inventory is isolated from legacy global product stock; receiving a transfer updates branch inventory only. The existing frontend still uses local browser records. Notifications are not automatically generated. Sync journal stores accepted operation payloads but does not execute them. The export is not a full backup. No test has exercised a live database in this environment.
