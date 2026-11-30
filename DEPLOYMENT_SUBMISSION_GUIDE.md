# Deploy VoiceDesk for a hackathon submission

A Render Blueprint is included as `render.yaml` for the Docker web service. Use **Supabase PostgreSQL** for the database: the SQL migrations use Supabase's `auth.uid()` and are written for Supabase PostgreSQL. Do not use a vanilla Render PostgreSQL instance for this migration set without adapting and testing the auth-dependent SQL first.

The application does not automatically apply migrations on startup.

A live URL cannot be created from this repository alone: it requires the user's hosting account, provider authorization, secrets, database setup, and migrations.

## Recommended demo deployment: Supabase DB + Render web service
1. Push this project to a GitHub repository. Keep `.env`, Firebase service-account JSON, and any secrets out of Git.
2. Create a Supabase project and enable/configure the Firebase-auth integration or the auth setup required by the project. Review the SQL migrations for your chosen auth integration.
3. In Supabase SQL Editor (or via the CLI using the project's DB credentials), apply `supabase/migrations/` sequentially in numeric order. Review them first and keep a database backup. Do not run migrations out of order.
4. Create a Render Blueprint from this repo and review the `render.yaml` service settings.
5. In Render service environment, set `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` from your Supabase connection details. Use the connection host and port recommended by Supabase (pooler vs direct depends on migration/runtime needs). Keep `SQL_SSL=true` and certificate verification enabled.
6. Set `GEMINI_API_KEY` if AI commands are required.
7. Add Firebase Admin service-account JSON as a Render Secret File named `firebase-admin.json`; verify `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-admin.json`. Never commit the service-account file.
8. Update `APP_URL` to the real Render URL after the first deploy.
9. Redeploy/restart after the secrets are configured. Check `GET /api/health` returns 200. Check `GET /api/health/ready` returns 200 only after DB connectivity and migrations.
10. Run the smoke script against the deployment: set `SMOKE_URL` to the public base URL and run `npm run smoke` (or `bun run smoke`).
11. In a browser, verify sign-in, AI command flow, inventory, ledger, and report modules using synthetic demo data. Test mobile viewport and microphone permission if voice capture is in the demo.

## Firebase setup
The frontend Firebase config is a client configuration and is not a service-account secret. Firebase Admin credentials are server-only: mount them as a secret file. Enable the required Firebase Auth sign-in provider in the Firebase Console and configure authorized domains for the deployed host. Confirm the app's Firebase/Supabase integration and membership mapping works in a real session before showing protected server routes.

## Environment variables
Copy `.env.example` and set all required server variables. Use a strong database password. For managed DBs, use TLS settings recommended by the provider. Firebase Admin credentials are mounted as a secret file and must never be built into the Docker image or checked into Git.

## Database migrations
Apply the SQL migration files sequentially, preserving numeric order. These migrations depend on Supabase PostgreSQL auth objects such as `auth.uid()`. Take a backup before running migrations on an existing database. Review migration compatibility and auth configuration before execution.

## Submission checklist
- [ ] Public demo URL works on a fresh browser session
- [ ] Health endpoint passes
- [ ] Readiness endpoint passes after migrations
- [ ] Firebase sign-in works with configured provider(s)
- [ ] AI key is configured, if AI is part of the live demo
- [ ] Main command preview/review flow tested
- [ ] At least one inventory/ledger workflow tested with synthetic data
- [ ] Reports/insights tested and data boundaries explained
- [ ] Mobile layout and mic permission tested
- [ ] Screenshots/video captured
- [ ] Repository contains no `.env`, service-account keys, or user data
- [ ] Submission claims reflect only verified features

## Pre-deploy validation (new)

Run `npm run check:env` (or `bun run check:env`) after setting `.env`. It validates required values, port ranges, URL syntax, production HTTPS, TLS flags, and weak database passwords. Missing Firebase secret-file mounts are reported as warnings so local setup can be checked before credentials are available. Do not treat a warning as successful authentication.

### Quick launch locally
1. Copy `.env.example` to `.env` and fill in database values.
2. Install dependencies with `bun install --frozen-lockfile` (Bun 1.2.5 is used by the Dockerfile) or `npm install` if using npm.
3. Apply Supabase migrations in order.
4. Run `bun run check:env`, then `bun run dev`.
5. In another terminal, run `SMOKE_URL=http://localhost:3000 bun run smoke`.
6. Before submission, run `bun run test`, `bun run release:audit`, and `bun run build`. Save the terminal output with the demo evidence.

## Render secret-file reminder
The Blueprint declares the Firebase Admin credentials path, but it does **not** contain credentials. In Render, add the Firebase service-account JSON as a Secret File at `/etc/secrets/firebase-admin.json`; ensure authorized Firebase domains/providers are configured separately. Never include the secret in Git, the ZIP submission, or a screenshot.
