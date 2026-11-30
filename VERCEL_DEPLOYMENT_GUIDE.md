# VoiceDesk — Vercel Deployment Guide

## Deployment architecture

VoiceDesk uses its existing Express API as the Vercel Node.js serverless app. Vite builds the React frontend into `dist/`; the Express entrypoint serves that build for non-API routes. Vercel bundles `dist/**` into the function using the `includeFiles` setting.

## Before deploying

- Push this project to a Git repository you control.
- Create/provision a PostgreSQL database with a provider that supports serverless connections. Prefer its pooled connection URL for `DATABASE_URL`.
- Configure Firebase project/authentication and set the Firebase client environment values used by the frontend.
- Obtain a Gemini API key if AI features are to be enabled.

## Vercel project settings

Import the repository into Vercel. Keep the project root at the repository root.

- Framework preset: Express (the configuration file also specifies this)
- Build command: `npm run vercel-build`
- Output directory: leave unset/blank (Express app serves the Vite build)
- Node version: use Node 22.x or newer, matching the package engine requirement

## Environment variables

Add the variables from `.env.example` in Vercel Project → Settings → Environment Variables. Add them separately for Preview and Production as appropriate. Never commit real secret values.

At minimum, configure the database connection and server-side AI/auth variables required by this project. Firebase client config variables are public client configuration, but must still match the Firebase project and allowed domains. Confirm exact names in `.env.example` and `scripts/check-env.mjs`.

## Deploy

1. Import the repository and add environment variables.
2. Deploy a Preview first.
3. Test `/api/health` (liveness) and `/api/health/ready` (database readiness).
4. Sign in and verify state loading, a safe demo transaction flow, and AI features if credentials are configured.
5. If all checks pass, promote/deploy to Production.

## Limitations and notes

- Vercel deployment is not completed by this repository configuration alone; account authorization, environment variables, database provisioning, and deployment actions are user-controlled.
- The database readiness endpoint returns 503 if the database is unavailable or not configured.
- Serverless instances are ephemeral. This project’s in-memory rate limiter is per-instance; for production-wide rate limiting, use a shared service.
- Run migrations through a controlled migration process before using the production database; do not rely on serverless startup to migrate.
- This configuration has not been verified against a live Vercel account or live production services in this workspace.
