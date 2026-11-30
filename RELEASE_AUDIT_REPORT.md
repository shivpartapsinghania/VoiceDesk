# Release Audit Pack — Hackathon Submission

Added a repeatable static release audit command:

```bash
npm run release:audit
```

It checks the presence of deployment assets, build/test scripts, migration files, and scans the project root for accidental `.env` files or common Firebase service-account credential filenames.

**Important boundary:** This audit is static packaging hygiene. It does not prove that the app builds, that database migrations apply, that authentication works, or that a public deployment is reachable. Those require installed dependencies, configured secrets, and live services.
