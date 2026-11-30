# VoiceDesk Phase 121–140 Large Bulk Upgrade

- Backup export manifest with SHA-256 checksum and per-table row counts.
- Validation endpoint: supported schema, business scope, required table presence, array shape, and checksum.
- Validation history stored in `vd_backup_validation_runs` and audit log.
- UI backup file validation preview; explicitly no restore/import.
- Read-only reconciliation API and UI: branch inventory totals, main branch catalog discrepancies, supplier balances, and purchase receiving summaries.
- Migration 0007; tests/docs updated.

## Verification limitations
- This is source-level validation only until dependencies and a configured database are available.
- Automatic restore and full offline replay/conflict resolution remain out of scope for this batch.
