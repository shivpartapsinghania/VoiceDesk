# VoiceDesk ZIP audit (2026-11-29)

## Scope inspected

Reviewed the uploaded project tree, React page routing and module components, Express routes, Firebase authentication middleware, PostgreSQL store and migrations, environment example, package scripts, README, and walkthrough.

## Present in the codebase

- Hash-based page navigation with separate active views and back/forward support.
- Command Center, Voice AI Studio, Transactions, Customer Khata, Inventory, Business Insights, Activity Center, Settings.
- Global command palette/search, notifications, profile menu, mobile drawer, business switching.
- Firebase Google sign-in and server token verification.
- PostgreSQL + Drizzle data store and migrations for businesses/memberships, customer/sales/payment/ledger, inventory, expenses, activity/audit and idempotency.
- AI command parse and stream endpoints, audio transcription, business brief generation.
- Demo workspace seed, demo labeling, and demo cleanup endpoint.

## Verified from source inspection (not runtime verification)

- API routes are guarded by Firebase authentication.
- Business context is resolved from authenticated membership; role checks are implemented in the store layer.
- Financial values and balances are calculated server-side in the store layer.
- Command parsing endpoints reject missing/oversized command text and return structured errors.
- Client navigation renders the selected module rather than a long vertically stacked page.
- Dashboard, customer, inventory, analytics, and activity modules contain data-dependent UI and interaction handlers.

## Changes made during this audit

1. `npm start` now uses `tsx server.ts`, consistent with the development runtime, instead of relying on Node's direct TypeScript execution behavior.
2. Added process-local per-user throttles to expensive AI endpoints:
   - command parse / parse-stream: 12 requests per minute combined
   - audio transcription: 5 requests per minute
   - AI business brief: 3 requests per minute
3. Replaced the generated AI Studio README with project setup, environment, migrations, build, and deployment guidance.
4. Added `docs/PRODUCTION_READINESS.md` and this audit report.

## Remaining development priorities

### P1 — Environment + verification
- Reinstall dependencies in a network-enabled environment.
- Run build and type-check; fix any errors found.
- Verify database migration and Firebase auth against a configured environment.
- Test all financial flows end-to-end with real DB test records, including idempotency and reversal.

### P2 — Product UX completion
- Add a guided first-run onboarding path for clean business setup, with an explicit demo-vs-clean choice.
- Review responsive layouts at narrow mobile, tablet, and desktop widths.
- Add consistent empty/loading/error states where missing.
- Add search/export and audit filters where they improve Activity Center usability.
- Review settings for business profile completeness and safe destructive actions.

### P3 — Hardening
- Move AI rate-limit counters to Redis/shared storage before multi-instance deployment.
- Add automated unit/integration tests; the ZIP currently has no dedicated test script or test suite.
- Add monitoring, operational logs, backup/restore validation, and HTTPS deployment checks.
- Review Firebase web API key restrictions and authorized domains in the cloud console.

## Verification status

- Source audit: completed for the files listed above.
- Build: **not verified**. Dependency installation timed out; an offline install also failed because packages are not present in the npm cache.
- Type-check: **not verified**. `tsc --noEmit` stopped because `vite/client` type definitions are not installed.
- Runtime/database/auth/AI tests: **not verified**. No credentials or configured runtime services were included in the ZIP.


## Second upgrade pass (2026-11-29)

Additional fixes and upgrades are documented in `docs/UPGRADE_REPORT.md`:

- Express 4 wildcard compatibility and JSON API fallback handling.
- Safe JSON errors for malformed / oversized request bodies.
- Database readiness endpoint, connection pool / port / TLS configuration.
- Secure headers with Firebase popup-compatible COOP policy.
- Error boundary and stale state-request protection.
- Fixed-window rate limiter extracted and unit tested.
- Supabase SECURITY DEFINER functions now pin `search_path`.
- Environment template, unit/project tests, setup and deployment docs.

## Second-pass verification

- `npm test`: 10 passed.
- TypeScript/TSX syntax transpilation: 52 files, no syntax diagnostics.
- Build and full type-check remain blocked by dependency-install timeout (`vite` and `vite/client` unavailable). See `docs/UPGRADE_REPORT.md` for exact limitations.
