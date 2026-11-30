# VoiceDesk — Hackathon Submission

**Voice-first retail operations copilot for Indian small businesses.**

Submission and launch docs: [submission packet](SUBMISSION_PACKET.md) · [2-minute demo runbook](DEMO_RUNBOOK.md) · [deployment guide](DEPLOYMENT_SUBMISSION_GUIDE.md)

> Release status: automated tests pass; production build, deployed database/auth, and browser E2E remain unverified in this environment.

---

# VoiceDesk

**Voice-first business management for Indian retail.** VoiceDesk combines Hindi, Hinglish, and English command entry with editable previews, sales/credit workflows, customer Khata, inventory, business insights, and an activity trail.

## Product modules

- Command Center — store overview and data-backed summaries
- Voice AI Studio — speech/manual command entry, editable recognition, AI interpretation, clarification, and confirmation
- Transactions — sales, payment collection, transaction history, and receipts
- Customers & Khata — customer directory, balances, ledger and collections
- Inventory — products, stock movements, adjustments and attention signals
- Business Insights — period reports, exports and AI brief
- Activity Center — store activity history
- Settings — business profile and receipt/voice preferences

## Stack

- React 19 + TypeScript + Vite + Tailwind CSS
- Express + TypeScript (`tsx` runtime)
- PostgreSQL + Drizzle ORM
- Firebase Authentication (Google sign-in)
- Gemini API, used server-side

## Local setup

### Prerequisites

- Node.js 22 or newer
- A PostgreSQL database
- Firebase project with Google sign-in enabled
- Gemini API key

### 1. Install

```bash
npm install
```

### 2. Configure environment

Copy `.env.example` to `.env` and set real values locally. Never commit `.env` or share real credentials in a ZIP.

Required server values:

- `GEMINI_API_KEY`
- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` (only for setup/admin tasks that require them)
- `APP_URL` (deployment URL)

Firebase client configuration is supplied in `firebase-applet-config.json`. Firebase web API keys are client identifiers, not server secrets; restrict the key in Google Cloud Console to the project's authorized web origins and Firebase APIs.

### 3. Database

Apply the SQL migrations in order to your PostgreSQL instance:

1. `supabase/migrations/0001_voicedesk_schema.sql`
2. `supabase/migrations/0002_rls_and_atomic_rpcs.sql`

Review `docs/DATABASE_SETUP.md` before setting up a new environment. `supabase/seed.sql` is for sample/demo data only.

### 4. Run locally

```bash
npm run dev
```

Open the URL printed by the server (default `http://localhost:3000`). Check `/api/health` for liveness and `/api/health/ready` for database readiness. Unknown `/api/*` paths return JSON 404 responses instead of the SPA shell.

### 5. Build and type-check

```bash
npm run build
npm run lint
npm test
```

`test` runs the included rate-limit and project-integrity tests. `build` builds the client with Vite. `lint` runs TypeScript's no-emit check.

## Deployment notes

- Configure the server environment variables in the deployment environment, not in source files.
- Use HTTPS, configure Firebase authorized domains, and enable PostgreSQL TLS with `SQL_SSL=true` for production where supported.
- The server-side AI rate limiter added in this project is process-local. Use a shared Redis-backed limiter before running multiple server instances.
- Confirm database migrations and Firebase Admin credentials are configured for the target deployment.
- Run `npm run build` and `npm run lint` in CI before release.
- Review `docs/PRODUCTION_READINESS.md` for known verification limits and pre-release checks.

## Honest demo/live labeling

Sample data is labeled as demo data in the interface. Financial actions should only be treated as committed after the backend confirms the operation. AI interpretation is a preview; the user must review and confirm before financial persistence.

## Retail Operations add-on (new)

The sidebar now includes **Retail Operations**, with five work areas:

- **Purchases & Suppliers:** browser-local supplier directory and purchase drafts. Receiving a purchase draft calls the existing authenticated inventory adjustment API and uses an idempotency key to update stock. Supplier payable accounting and purchase-cost persistence are not implemented in this add-on.
- **Returns Review:** return intake linked to a recorded sale, with quantity, reason and amount. This is a review queue only; it does not issue refunds, reverse ledger transactions or restock items.
- **Cash Closing:** calculates an estimate from today's cash-mode sales/collections and cash expenses, lets the operator enter counted cash, and saves a browser-local close report. Mixed payments/opening float/other cash movements need manual reconciliation.
- **Business Data Assistant:** deterministic, rule-based answers from the loaded workspace data (not an LLM endpoint).
- **Stock Radar:** threshold-based low-stock alert list and retail-value snapshot. It is not sales-velocity forecasting.

Supplier, purchase draft, return review and closing-report records are saved in localStorage under the selected business ID. They are not yet backed by server-side tables and do not sync across devices. Use this module as an early workflow implementation, not as production accounting or refund functionality.


## Phase 2 — Growth & Intelligence Suite

This upgrade adds a routed Growth & Intelligence page available from the sidebar and Command Palette:

- Customer Loyalty: estimated points (1 point per ₹100 of recorded lifetime purchases) and CSV export. Points are estimates; no rewards redemption is implemented.
- Staff & Access: browser-local staff directory and active/inactive status. This is not authorization or server-enforced role management.
- What-if Simulator: discount/revenue calculator using loaded product price and user-entered quantity. It does not alter inventory/prices and is not a profit/tax calculation.
- Business Search: lookup across currently loaded customers, products and transactions.

Staff records are stored locally per selected business/browser. Loyalty values derive from the loaded customer records. Search is limited to data currently loaded by the application.


## Finance & Business Continuity Studio (Phase 3)

The Finance & Vault page includes loaded-data cash-flow snapshots, a user-input GST estimator, a simple seven-day sales signal, reorder-threshold review, and JSON/CSV exports. These are estimates/exports—not server backups, restore workflows, accounting or tax compliance. See `docs/PHASE3_FINANCE_UPGRADE.md`.


## Phase 5 — Return Processor

A linked return-processing workflow is now available in Retail Operations. It supports disposition choices, API-backed idempotent inventory restocking, and local refund tracking with an available-paid-amount check. It does **not** issue payment refunds, adjust the customer ledger, reverse sales, or validate returned quantity against modeled sale line items. See `docs/PHASE5_RETURN_PROCESSOR.md`.

## Phase 6 — Business Copilot

A new authenticated, rate-limited, read-only AI Copilot screen answers business questions from a bounded live workspace snapshot. See `docs/PHASE6_BUSINESS_COPILOT.md` for data boundaries and limitations.


## Network & Continuity Studio (Phase 7–9)
Branch directory, transfer workflow planner, local staff role directory, offline journal, and JSON workspace export. These are browser-local planning records; branch-separated server accounting, transfer stock mutations, offline sync and permission enforcement remain future backend work. See `docs/PHASE7_9_NETWORK_CONTINUITY.md`.

## Reports & Export Studio (Batch 10–12)
A dedicated Reports page provides a selectable 7/30/90-day view of loaded sales and expenses, a daily sales visualization, inventory valuation estimate and low-stock snapshot. CSV exports are available for transactions, inventory, customer khata and expenses, plus a JSON snapshot. Reports are based on currently loaded workspace data; they are not accounting statements, complete server backups, or validated restore packages. Inventory value uses selling price as an estimate.


## Phase 13–18 Retail Toolkit

The Retail Toolkit adds barcode-assisted product lookup, locally saved barcode mappings, customer campaign drafts and audience previews, CSV campaign export, a local activity trail, a toolkit JSON snapshot, and browser connectivity status. This is a local workflow module; campaign delivery, transactional offline sync, server audit logging and multi-branch inventory are not implemented. See `docs/PHASE13_18_RETAIL_TOOLKIT.md`.


## Phase 25–40: Business Productivity Suite

A dedicated local workspace provides 16 record-tracking areas: calendar, quotes, order fulfillment, service/repair jobs, shift closing, expense budgets, bundles, loyalty notes, customer notes, warranty register, delivery tracker, checklists, goals, contacts, cashbook notes, and vendor bill drafts. Records are business-scoped in browser storage and can be exported as CSV per module or JSON snapshot. This suite is a planning/tracking layer only: it does not create official invoices, send messages, perform payments/refunds, change inventory, enforce warranty terms, or sync between devices.

## Phase 41–60 Network Operations Backend (bulk batch)
A server-side foundation is added for branches, branch inventory reads, stock transfer request/approval/dispatch/receive, role checks, audit events, notification reads, idempotent sync-journal records and scoped operational export. Apply `supabase/migrations/0003_network_operations.sql` after the earlier migrations. See `docs/PHASE41_60_NETWORK_BACKEND_BULK_UPGRADE.md` for endpoint and limitations. The Network & Continuity screen still stores its branch and transfer workflow in browser storage; this batch does **not** claim frontend-to-backend integration, full offline replay, notification delivery, full backup/restore, or production readiness.

### Network Operations bulk upgrade (Phases 61–70)
Apply migration `supabase/migrations/0004_inventory_import_batches.sql` after migrations 0001–0003. Network Operations now includes branch stock adjustments, branch analytics, notification inbox, audit trail, import validation/apply, sync journal and a scoped operational export. Inventory import applies additive stock changes only after preview and is protected by an idempotency batch key. Operational export is not full backup/restore. See `BULK_UPGRADE_REPORT_61_70.md` for test and verification status.

## Integrated latest bulk upgrade

The current source includes historical upgrade reports through Phases 1–70 plus the latest large Phase 71–100 batch. For supplier/procurement/credit/offline-operation APIs, apply database migrations in order through `0005_supplier_purchase_sync.sql`. See `BULK_UPGRADE_REPORT_71_100.md` for scope, safeguards and limitations. This ZIP is a continuation of the uploaded Phase 61–70 project; earlier feature folders, routes, reports and migrations were retained.


### Phases 101–120: partial purchasing & offline review

Apply migration `supabase/migrations/0006_partial_receiving_review_queue.sql` after `0005`. Purchase receiving supports partial quantities with a receipt idempotency key; supplier payable is recorded only for received quantities. Offline queue decisions are review records only and do not execute financial/inventory operations. Finance Studio displays purchase status summary. See `BULK_UPGRADE_REPORT_101_120.md`.


## Phase 121–140 Recovery Readiness

Apply `supabase/migrations/0007_backup_validation_and_recovery_checks.sql` after `0006`. Server-scoped backup exports now include SHA-256 integrity manifests and row counts. Finance & Vault provides a read-only backup validation preview and business reconciliation report (branch stock mismatches, supplier balances and purchase receiving totals). Validation does not restore data; restore remains unimplemented. See `BULK_UPGRADE_REPORT_121_140.md`.
