# VoiceDesk — pre-release readiness checklist

This checklist separates implemented safeguards from environment-dependent checks. It is not a claim that production deployment has been verified.

## Application safeguards in source

- Firebase ID token verification is enforced by the API authentication middleware.
- Business membership and role checks are handled in the PostgreSQL store.
- Financial calculations and idempotency are server-side.
- AI interpretation and voice transcription are authenticated endpoints.
- AI endpoints now have process-local per-user throttles: command parsing (12/min), voice transcription (5/min), and AI business brief (3/min).
- Response headers include `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and a restrictive `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (chosen to preserve Firebase popup sign-in); Express `x-powered-by` is disabled.
- Liveness (`/api/health`) and DB readiness (`/api/health/ready`) are separate. Unknown API routes return JSON 404.
- Express JSON parser errors and oversized request bodies are returned as safe JSON responses.
- Fixed-window rate limiter is unit-tested; the test suite can be run with `npm test` on Node 22.14+.
- The client Firebase config is public configuration. Restrict the API key by authorized domains and API usage in the Google Cloud console.

## Must verify in the actual deployment environment

- [ ] Firebase Google sign-in, authorized domains, and Admin SDK credential setup.
- [ ] PostgreSQL connection, migrations, seed policy, backups, and restore procedure.
- [ ] `npm run build` and `npm run lint` pass on the deployment/CI machine.
- [x] `npm test` passes the included source-integrity and rate-limit tests (10 tests in this audit environment).
- [ ] Multi-business membership and role restrictions tested with separate accounts.
- [ ] Financial sale, partial payment, credit settlement, reversal, and idempotency tested against the configured database.
- [ ] Gemini API quota, timeout handling, and configured rate-limit behavior verified.
- [ ] Rate limiting moved to shared storage if multiple server instances are used.
- [ ] HTTPS, secure hosting, monitoring, alerting, and operational logging configured.
- [ ] Mobile viewport, accessibility keyboard flow, and browser speech recognition availability tested on supported devices.

## Local audit limitations

The submission ZIP does not include a `.env` file or real database credentials. In the latest packaging audit, 129 automated tests passed and 67 TS/TSX files had zero syntax-transpilation diagnostics. Dependency installation did not complete before timeout, so the production build and full TypeScript semantic check were not executed. Database integration, authentication, AI service, and browser end-to-end behavior still require real credentials and runtime verification; source-level checks are not a substitute.
