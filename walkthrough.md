# Security Summary

## Reviewed Files
- `server.ts`
- `server/pg-store.ts`
- `src/middleware/auth.ts`
- `src/db/index.ts`
- `src/db/schema.ts`
- `src/db/users.ts`
- `src/db/drizzle.config.ts`
- `src/lib/firebase.ts`
- `src/lib/firebase-admin.ts`
- `src/lib/api.ts`
- `src/components/AuthGate.tsx`
- `src/App.tsx`
- `src/components/Sidebar.tsx`
- `src/components/TopBar.tsx`
- `supabase/migrations/0001_voicedesk_schema.sql`
- `supabase/migrations/0002_rls_and_atomic_rpcs.sql`
- `.env.example`

## Security Safeguards & Issues Addressed
- **Server-Side Authentication Enforcement**: Replaced unauthenticated access to `/api/*` endpoints with `requireAuth` (`src/middleware/auth.ts`), which verifies Firebase ID tokens via `firebase-admin/auth` (`adminAuth.verifyIdToken`) and synchronizes the verified user record in PostgreSQL before any business logic executes.
- **Multi-Tenant Business Isolation & Role Authorization**: Every database query and mutation in `server/pg-store.ts` resolves membership via `business_memberships` (`userUid` + `status = 'active'`) and scopes every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` by `businessId`. Cross-tenant `X-Business-Id` headers are rejected with HTTP `403`. Privileged operations (transaction reversals, shop settings updates, and demo data cleanup) enforce `owner` or `manager` roles (`assertRole`), rejecting `staff` callers with HTTP `403`.
- **Atomic Financial Calculations & Concurrency Integrity**: Client-supplied credit balances or status values are ignored. `server/pg-store.ts` calculates `udhaarAmount = totalAmount - paidAmount`, receipt numbers (`nextReceiptSeq`), transaction status, and running customer balances server-side inside `db.transaction(...)` blocks, rejecting negative payments, over-payments, or settlements exceeding outstanding udhaar. Initial demo seeding and idempotent transaction commits use PostgreSQL transaction advisory locks (`pg_advisory_xact_lock`) to prevent race-condition duplicates.
- **Idempotency & Immutable Audit Trail**: Duplicate transaction submissions sharing an `idempotencyKey` and SHA-256 request payload hash return the persisted transaction (`duplicatePrevented: true`) rather than creating duplicate ledger rows; key reuse with altered payloads returns HTTP `409`. Financial records cannot be silently deleted; corrections create explicit `REV-` contra-entries and append to `transaction_audit_records`.
- **Parameterized Queries, Input Validation & Secret Management**: All PostgreSQL queries use Drizzle ORM parameterized builders with zero raw string interpolation. `GEMINI_API_KEY` and `SQL_*` credentials remain exclusively on the server, Gemini structured JSON responses (`parseSalesCommand` and `generateBusinessBrief`) are validated before use, tokens are kept in memory rather than `localStorage`, error responses are sanitized via `StoreError`, `x-powered-by` is disabled, and `X-Content-Type-Options: nosniff` plus `Referrer-Policy: strict-origin-when-cross-origin` headers are attached.
- **Dependency Audit (`bun audit`)**: Audited `bun.lock` packages. Three transitive advisories were reported in upstream dependencies (`@grpc/grpc-js` via `firebase` / `firebase-admin` Firestore SDKs, which are unused at runtime since VoiceDesk uses Cloud SQL PostgreSQL + Firebase Auth only, and `esbuild` via `vite`/`tsx`/`drizzle-kit` dev tooling).

## PoC Verification
1. **Unauthenticated Endpoint Access Blocked**:
   - Requests without a Bearer token to `GET /api/state`, `POST /api/commands/parse`, `POST /api/transactions`, `POST /api/customers`, `POST /api/inventory`, `PATCH /api/settings`, `POST /api/insights/brief`, and `POST /api/businesses` on `http://localhost:3000` all returned HTTP `401`.
2. **Forged Bearer Token Rejected**:
   - A `GET /api/state` request carrying `Authorization: Bearer forged.invalid.token` failed server-side Firebase Admin verification and returned HTTP `401` with `{"error":"Session expired or invalid. Please sign in again."}`.
3. **Cross-Tenant Workspace Spoofing & Staff RBAC Blocked**:
   - Verified directly against Cloud SQL PostgreSQL: passing another owner's `businessId` returns `StoreError(403)`, and `staff` members calling `reverseTransactionForUser` or `updateShopProfileForUser` are blocked with `StoreError(403)`.
4. **Server-Side Financial Equation, Idempotency & Concurrency**:
   - Verified directly against Cloud SQL PostgreSQL: ₹1,200 sale with ₹700 paid computes `udhaarAmount = 500` (`partial`), rejects `totalAmount <= 0`, `paidAmount > totalAmount`, and settlements exceeding outstanding udhaar with `StoreError(400)`, serializes concurrent identical-key submits (`duplicatePrevented: true`), rejects mismatched-payload key reuse with `StoreError(409)`, and safely restores balances via `REV-` contra-entry reversals.
5. **Security Headers & Public Health Check**:
   - `GET /api/health` returned HTTP `200 {"ok":true}` with `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Powered-By` stripped.
6. **Build & Type Safety**:
   - `vite build` (`compile_applet`) and `tsc --noEmit` (`lint_applet`) passed with zero errors.

