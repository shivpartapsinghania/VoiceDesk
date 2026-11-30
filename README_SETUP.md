# VoiceDesk local setup and deployment

## Requirements
- Bun 1.2.5 (matches the checked-in `bun.lock`)
- Docker Compose (recommended for local PostgreSQL)
- Firebase Admin credentials (ADC or `GOOGLE_APPLICATION_CREDENTIALS`) for authenticated server routes
- Gemini API key for AI/voice features

## Quick start
1. Copy `.env.example` to `.env` and set a strong `SQL_PASSWORD`; add `GEMINI_API_KEY` if AI features are required.
2. Start database: `docker compose up -d postgres`.
3. Install dependencies: `bun install --frozen-lockfile`.
4. Run environment check: `bun run check:env`.
5. Apply SQL migrations in `supabase/migrations/` in numeric order using your database migration workflow (Supabase CLI or `psql`). This project currently does not auto-run migrations on application startup.
6. Start dev server: `bun run dev`.
7. Verify liveness: `curl http://localhost:3000/api/health`; verify DB readiness: `curl -i http://localhost:3000/api/health/ready`.

## Production container
Set all values in `.env`, including a strong SQL password, Gemini key if used, Firebase Admin credentials securely (mount credentials, do not bake them into the image), and suitable TLS settings for managed PostgreSQL. `docker compose up --build` builds and starts the app and database. The compose file is intended for a single-machine demo/deployment; it is not a hardened multi-tenant production topology.

## Commands
- `bun run test` — automated tests
- `bun run build` — frontend production build
- `bun run check:env` — required environment sanity check
- `bun run smoke` — HTTP liveness and API-404 smoke checks against the running server; set `SMOKE_URL` to override

## Known readiness limits
- Financial and stock sync/review flows still need integration testing against a real migrated database.
- Auth needs Firebase Admin credentials and client Firebase configuration.
- This repo does not auto-apply migrations, and deployment security (secrets, backups, TLS, domain, monitoring) must be configured for the chosen environment.

## Runtime checks and graceful shutdown

- `GET /api/health` reports process liveness and does not depend on the database.
- `GET /api/health/ready` reports database readiness and returns 503 when the database is unavailable.
- `npm run smoke` checks liveness, readiness, API 404 JSON, and a security response header. Set `SMOKE_URL` to check a deployed instance.
- SIGTERM/SIGINT stop accepting new HTTP requests, wait for active requests to close, then close the PostgreSQL pool. Shutdown has a 15-second safety timeout.
- Run `npm run check:env` before startup to catch missing variables, invalid ports, and insecure TLS settings.
