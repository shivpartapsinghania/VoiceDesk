# VoiceDesk Bulk Upgrade 221–240 — Backup Validation Hardening

## Implemented
- Extracted scoped backup structure validation into reusable server-side module `server/backup-validation.mjs`.
- Validator now checks supported/required table names, array types, supported schema versions, active business scope, duplicate row IDs, row-object shape, oversized row payloads, purchase-item parent references, checksum, manifest table list and row counts.
- Finance API backup validation uses the shared validator, stores full check results and validation issues in validation-run records, and emits audit events with summary checks.
- Backup export now fails closed: a failed table query aborts the export instead of silently replacing that table with an empty array.
- Validation remains strictly read-only: no backup data is imported or restored.
- Added focused tests for valid backup, business mismatch, duplicate IDs, cross-business rows, orphan purchase items, wrong manifest counts, unsupported tables, malformed rows, oversized rows and tampered checksum.

## Verification
- `npm test`: 70 passed, 0 failed.
- TS/TSX syntax transpilation: checked separately (see package report).
- Production Vite build: not available in this environment because project dependencies are not installed (`vite: not found`).
- Live database/API integration was not run.

## Limitations
- This is validation hardening, not disaster recovery. No server restore/import endpoint is implemented.
- Purchase item scope is checked through exported purchase-order references, not a database restore operation.
