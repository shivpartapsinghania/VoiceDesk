# VoiceDesk Upgrade Report

Updated from the previously audited ZIP on 2026-11-29. This report describes source changes only; it is not a claim that production credentials, deployment, or live database flows were verified.

## Fixes and upgrades

- Fixed Express 4 production SPA fallback from Express 5-style wildcard syntax to Express 4-compatible `*` routing.
- Added an API 404 handler so unknown `/api/*` requests return JSON rather than the SPA HTML.
- Added safe JSON handling for malformed JSON and oversized request bodies.
- Added separate liveness (`/api/health`) and PostgreSQL readiness (`/api/health/ready`) endpoints.
- Expanded security headers while retaining `Cross-Origin-Opener-Policy: same-origin-allow-popups` for Firebase Google popup sign-in compatibility.
- Extracted the per-user AI rate limiter into a bounded, testable fixed-window utility. It now validates parameters, cleans expired buckets, and bounds memory by evicting oldest buckets when necessary.
- Added PostgreSQL port, TLS, and connection-pool configuration; Drizzle migration config now honors the same port/TLS settings.
- Added a safe `.env.example` template, with no actual secret values.
- Added a React error boundary that displays a recovery screen instead of leaving the app blank after a render exception.
- Added request-generation guards to ignore stale `/api/state` responses that arrive after a newer user/business request.
- Removed the hard-coded dashboard greeting surname fallback.
- Pinned `search_path` for all `SECURITY DEFINER` functions in the Supabase migration to reduce search-path injection risk.
- Added Node test scripts and tests for rate limiting, config/project integrity, route compatibility, API error handling, SQL security-definer configuration, and currency/date helpers.
- Updated project package name, version, setup instructions, health-check docs, and production checklist.

## Tests performed

- `npm test`: **10 tests passed**.
- TypeScript/TSX syntax transpilation: **52 source files checked, no syntax diagnostics** (using the globally available TypeScript 5.8.3 transpiler).
- ZIP integrity: verified after packaging.

## Not verified in this environment

- `npm install`: timed out while trying to retrieve dependencies.
- `npm run build`: not run successfully because dependencies are unavailable.
- `npm run lint` / full type-check: blocked because `vite/client` type definitions are not installed.
- Live Firebase sign-in, Google popup behavior, Gemini API, PostgreSQL connectivity, migrations, RLS policies, financial end-to-end workflows, and production deployment.

## Required before deployment

1. Copy `.env.example` to `.env` and fill local/deployment values; never share real credentials.
2. Install dependencies in a network-enabled environment.
3. Run `npm test`, `npm run lint`, and `npm run build`.
4. Apply/verify database schema and migrations in the chosen database environment.
5. Test authenticated users, multiple businesses, role permissions, sale/settlement/reversal, stock adjustments, expenses, and duplicate request protection against a test database.
6. Enable TLS for PostgreSQL where supported, HTTPS, Firebase authorized domains, key restrictions, monitoring, and backups.
7. Move AI rate-limit storage to a shared Redis or equivalent before horizontally scaling the server.

## Additional feature implementation — Retail Operations

Added a new standalone Retail Operations page with sidebar and command-palette navigation. Includes:

- Supplier directory and purchase-order drafts (browser-local per business)
- Receive-purchase action wired to authenticated inventory stock adjustment endpoint, with per-order idempotency key
- Returns intake/review queue; explicitly review-only (no refund, reversal, inventory, or ledger mutation)
- Cash closing estimate and local report storage; limitations for opening float, mixed payment modes, and cash movements shown
- Rule-based Business Data Assistant using loaded metrics/customer outstanding/inventory/purchase drafts; no LLM claim
- Threshold-based Stock Radar and inventory retail value; no predictive forecast claim

Validation in this environment: existing automated tests plus 2 feature integrity checks pass (12 total). TypeScript/TSX syntax transpilation checks pass for App, Sidebar, CommandPalette and RetailOperationsView. Full type-check/build remains unavailable because dependencies (including `vite/client`) are not installed in this runtime.


## Phase 3 — Finance & Business Continuity Studio

Added a separate Finance & Vault route and Command Palette item with recorded financial overview, GST arithmetic estimate, recent seven-day sales signal, threshold-based replenishment review, JSON workspace export and inventory CSV. Limitations are shown in UI and documented. Automated tests added for route integration and estimate/export disclaimers.

## Phase 4 — Supplier payable tracker & return review workflow
- Added partial/full supplier payment entries for received purchase orders, validation against outstanding amount, local supplier payable summary, and purchase card paid/due breakdown.
- Added return review resolution actions (approve for manual handling or reject), resolution notes/timestamps, while retaining explicit no-refund/no-restock/no-ledger-change boundaries.
- See `docs/PHASE4_SUPPLIER_LEDGER_AND_RETURN_REVIEW.md` for limitations and operating notes.

## Phase 5 — Return Processor
- Added sale-linked return processing, refund tracking (manual/cash/UPI tracking only), restock/damaged/no-stock handling, and refund-ceiling safeguards.
- No external payment provider or customer ledger reversal is claimed; see Phase 5 documentation.

## Phase 6 — Business Copilot
- Added a dedicated chat-style Copilot route, sidebar and Command Palette navigation, Hindi/Hinglish/English question entry, starter prompts, suggestion chips, and loaded-data overview.
- Added authenticated `/api/copilot/chat`, bounded data payload, 12/min per-user in-process throttle, timeout/retry handling, and safe missing-key/quota errors.
- Copilot is read-only and does not execute transactions. Chat history is session-only. Data snapshot is sent to Gemini; see Phase 6 privacy/limitations documentation.
- Verification: 19 automated tests passed; TSX/server syntax transpile checks passed. Full dependency-based build/typecheck not available because node_modules is missing.

## Phase 19–24: Business Control Center
- Added integrated Control Center page with data-quality checks, local follow-up tasks, alert threshold preferences, browser-only CSV preview, price-change notes, and local JSON export.
- Added route, sidebar, Command Palette and project integrity tests.
- Scope is clearly labeled: review-only checks, local task/preferences/notes, preview-only CSV, and no automatic data repairs or price mutation.
