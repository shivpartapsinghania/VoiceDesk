# VoiceDesk Submission Hardening Batch 130–150

## Implemented
- Expanded environment validation: APP_URL absolute URL parsing, HTTPS requirement for production, port bounds, TLS flag validation, weak database password rejection, optional AI/Firebase credential warnings.
- Added subprocess regression tests for valid local setup, invalid port, production HTTPS/TLS safety, and weak database password.
- Updated the existing runtime-hardening test to match the strengthened environment validator.
- Expanded static release audit to check env-validation regression tests, pre-deploy validation documentation, and Docker build-context secret exclusions.
- Added `.dockerignore` exclusions for service-account JSON, Firebase Admin credential JSON, PEM files, and private keys.
- Updated deployment guide with pre-deploy checks, quick local startup checklist, and Render Firebase Secret File reminders.

## Verification
- Automated tests: 129 passed, 0 failed.
- TS/TSX transpile syntax check: 68 files, 0 syntax diagnostics.
- Static release audit: 15/15 passed.
- ZIP integrity: checked after packaging.
- Production build: not completed; Vite is not installed in the execution environment.
- Docker, live database, Firebase auth, Gemini, and public deployment: not tested.
