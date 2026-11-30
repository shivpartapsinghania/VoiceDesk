# Phase 121–140 — Backup Integrity & Recovery Readiness

## Implemented in this batch
- Server scoped JSON backup export now includes a SHA-256 integrity manifest and row counts (schema version 3).
- Backup validation endpoint checks schema version, business scope, required tables, table value types, and manifest checksum.
- Validation results are recorded in `vd_backup_validation_runs` and a business audit event.
- Finance & Vault UI supports selecting a backup JSON file and displays validation outcome.
- Read-only reconciliation report shows branch inventory totals, main-branch-vs-catalog stock differences, supplier ledger balances and purchase receiving totals.
- Reconciliation report can be downloaded as JSON.
- Migration `0007_backup_validation_and_recovery_checks.sql` adds validation-run history.

## Safety/limitations
- Validation does not import, overwrite or restore data.
- Export is a scoped snapshot, not a database-native backup; Restore is not implemented. Restore is still not implemented.
- Export may include private business/customer data. Protect it and avoid sharing.
- Schema/table availability is not proven by a live database test in this environment.
- Reconciliation is a read-only discrepancy report, not an automatic correction tool.

## Setup
Apply migrations 0001–0007 in order. Backup validation endpoint requires authenticated business membership.
