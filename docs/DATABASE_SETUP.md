# VoiceDesk Database, Security & Migration Guide

## Architecture Overview

VoiceDesk runs on a production-minded multi-tenant PostgreSQL architecture:

- **Primary Database (Cloud SQL PostgreSQL + Drizzle ORM)**: Configured in `src/db/schema.ts`, `src/db/index.ts`, and `server/pg-store.ts`.
- **Authentication**: Firebase Authentication (Google Sign-In) on the client (`src/lib/firebase.ts`), verified server-side on every protected `/api/*` endpoint via `firebase-admin` in `src/middleware/auth.ts`.
- **Supabase Migration & RLS Pack**: Standalone PostgreSQL DDL, Row Level Security (`RLS`) policies, atomic PL/pgSQL RPCs, and SQL seed templates live in `supabase/migrations/` and `supabase/seed.sql` for environments deploying directly on Supabase PostgreSQL.

## Required Environment Variables

Configure runtime variables in your deployment environment (see `.env.example`):

- `GEMINI_API_KEY`: Server-side Gemini API key (never exposed to browser code).
- `APP_URL`: Hosted application URL.
- `SQL_HOST`: Cloud SQL / PostgreSQL host.
- `SQL_PORT`: PostgreSQL port (defaults to `5432`).
- `SQL_SSL`: set `true` to enable PostgreSQL TLS; production deployments should use TLS where supported.
- `SQL_DB_NAME`: Database name.
- `SQL_USER`: Application database user.
- `SQL_PASSWORD`: Application database password.
- `SQL_ADMIN_USER`: Schema migration admin username.
- `SQL_ADMIN_PASSWORD`: Schema migration admin password.

## Relational Data Model

13 relational tables enforce strict multi-tenant scoping via `business_id`:

- `users`: Verified Firebase user directory (`uid`, `email`, `display_name`).
- `businesses`: Store metadata, sequential receipt counter (`next_receipt_seq`), and `is_demo_seeded` flag.
- `business_memberships`: Role-based access mapping (`owner`, `manager`, `staff`) with `active` / `revoked` status.
- `customers`: Customer Khata accounts with cumulative `total_purchased`, `total_paid`, and `outstanding_udhaar`.
- `products`: Catalog items with per-business unique `sku`, `unit_price`, `stock_qty`, and `low_stock_threshold`.
- `sales`: Atomic sale, settlement, and reversal contra-entry ledger rows (`Sale = paid + udhaar`).
- `sale_items`: Line-item breakdown linked to `sales` and optionally `products`.
- `payments`: Cash, UPI, Bank, or reversal payment records.
- `ledger_entries`: Running khata debit/credit balance entries (`balance_after`).
- `expenses`: Store operational expense ledger.
- `stock_movements`: Auditable inventory delta log (`opening`, `restock`, `adjustment`, `damage`, `edit`).
- `transaction_audit_records`: Immutable audit trail with `actor_uid`, `before_snapshot`, and `after_snapshot`.
- `idempotency_records`: Duplicate-prevention store keyed by `(business_id, idempotency_key, operation)` and SHA-256 `request_hash`.

## Financial Integrity & Reversals

- All monetary values (`udhaarAmount = totalAmount - paidAmount`, status, receipt numbers, and customer running balances) are computed server-side inside serializable PostgreSQL transactions (`db.transaction(...)`).
- Sales and payments are never silently deleted. Corrections post an explicit contra-entry (`type = 'reversal'`, `REV-VD-...`) and mark the original row `status = 'reversed'` with `owner` or `manager` role verification.
- Repeated requests carrying the same `idempotencyKey` and matching payload hash safely return the existing transaction without double-charging or duplicating ledger entries; mismatched payload reuse returns HTTP `409`.

## Demo vs. Live Data Separation

- On a user's first sign-in, VoiceDesk initializes a clearly labeled sample store (`is_demo_seeded = true`, `is_demo_record = true`).
- Recording a live transaction automatically clears the demo-dataset banner state (`is_demo_seeded = false`), or owners/managers can clear demo sample records via the Profile menu (`POST /api/businesses/clear-demo`), or create a clean live store (`POST /api/businesses`).

## Applying Migrations

### Cloud SQL (Drizzle Kit)
Schema pushes run through `src/db/drizzle.config.ts` targeting `src/db/schema.ts`.

### Supabase / Standalone PostgreSQL
Run the ordered SQL migrations against your PostgreSQL database:
1. `supabase/migrations/0001_voicedesk_schema.sql`
2. `supabase/migrations/0002_rls_and_atomic_rpcs.sql`
3. Optional demo seed: `supabase/seed.sql`

## Latest bulk upgrade migrations
For Phase 41–100 Network Operations, Procurement and Supplier Finance, apply migrations in numerical order: `0001_voicedesk_schema.sql`, `0002_rls_and_atomic_rpcs.sql`, `0003_network_operations.sql`, `0004_inventory_import_batches.sql`, and `0005_supplier_purchase_sync.sql`. The latest migration adds supplier payable ledger, purchase orders/receiving, credit reminders, and offline operation journal.

## Phase 141–160 sync queue migration

Apply `supabase/migrations/0008_offline_sync_queue_foundation.sql` after `0007_backup_validation_and_recovery_checks.sql`. It creates the authenticated review-only sync queue and revision metadata. Approval records review; it does not replay transactions.
