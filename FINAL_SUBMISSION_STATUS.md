# VoiceDesk — Final Submission Status

This package is prepared as a hackathon source-code submission. It is **not certified as a fully running production deployment** because the required external services and build dependencies were not available in the packaging environment.

## Verified in this packaging environment

- `npm test`: 129 passed, 0 failed.
- TypeScript/TSX syntax transpilation: 67 files checked, 0 syntax diagnostics.
- `npm run release:audit`: 15/15 static checks passed.
- `npm run check:env` with non-secret test-only production-shaped values: required values validated; Firebase Admin credentials correctly reported as a warning because no service-account file was supplied.
- ZIP integrity: checked after packaging.
- No `.env`, Firebase Admin service-account JSON, or PEM private-key files are included.

## Not verified / requires owner accounts and credentials

- Full dependency installation and `npm run build` / `npm run lint` (package installation timed out in this environment).
- PostgreSQL/Supabase connectivity and all nine migrations against a real project.
- Firebase sign-in, Firebase Admin token verification and business membership in a real browser session.
- Gemini API requests with a real API key.
- Live Render deployment, public URL, browser end-to-end tests, mobile/microphone permissions.
- Production restore and automatic offline replay are not implemented; see `README.md` and `docs/PRODUCTION_READINESS.md` for feature boundaries.

## Before submitting a live demo

1. Push the extracted `VoiceDesk` folder to a private/public Git repository (as appropriate for the event); do not commit `.env` or credentials.
2. Create/configure Supabase PostgreSQL and review/apply migrations `0001` through `0009` in order after taking a backup.
3. Configure Firebase Auth provider and authorized domains; provide Firebase Admin service-account JSON as a hosting secret file, never in the ZIP or Git.
4. Configure `GEMINI_API_KEY`, SQL connection values, `APP_URL`, production HTTPS and PostgreSQL TLS in the hosting dashboard.
5. Install dependencies using the included lockfile's supported package manager, then run `npm test`, `npm run lint`, `npm run build`, and `npm run release:audit` (or the equivalent Bun commands used by Docker).
6. Deploy and verify `/api/health`, `/api/health/ready`, sign-in, voice/text command preview, explicit confirmation, inventory, customer ledger and report flows using synthetic demo data.
7. Test a fresh browser session and mobile viewport. Capture a short demo video and submit the public URL only after these checks pass.

## Submission claim guidance

Describe VoiceDesk as a voice-first retail operations prototype with implemented workflows and clearly disclosed limitations. Do not claim production-grade accounting, full disaster recovery, automatic offline transaction replay, or fully verified live operation until those are separately implemented and tested.

## Vercel deployment preparation (2026-11-30)
- Added Vercel Express configuration (`vercel.json`) and `vercel-build` script.
- Express app now exports as a serverless entrypoint and avoids starting a long-lived listener when `VERCEL=1`; it mounts the built frontend for Vercel requests.
- Added `VERCEL_DEPLOYMENT_GUIDE.md` with environment variable, preview testing, and production promotion steps.
- Added 4 deployment configuration regression tests. Latest suite: 133/133 passed.
- Environment validation passed using dummy production-safe values. Gemini/Firebase credential warnings remain expected without real credentials.
- `npm install` timed out in this environment, so Vite production build and live Vercel deployment remain unverified.
