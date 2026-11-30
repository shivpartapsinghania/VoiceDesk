# Phase 161–200 Double Bulk: Reconciliation & Exception Management

## Delivered in this source batch
- Reconciliation snapshot endpoint with scoped, read-only checks: sale balance equation; sale paid amount vs payment rows; customer outstanding vs ledger; main-branch catalog stock vs branch inventory; purchase ordered vs received value; pending stock transfers.
- Date filtering for sale/payment checks and cash payment/expense/settlement totals.
- Persisted run history with JSON snapshot/summary.
- Owner/Manager-only exception cases with investigating/resolved/dismissed states and resolution notes.
- External settlement CSV paste/import as comparison-only records, deduplicated by business/reference/mode/date, with mode-level internal-vs-external amount comparison and supplier purchase-ledger vs received-value check.
- Finance Studio Reconciliation tab, summary cards, mismatch lists, create-case actions, history, JSON export, and settlement CSV paste.
- Migration 0009 and audit events for run/case/import actions.

## Phases
- 161–166: Sales balance, payment-to-sale and ledger checks.
- 167–172: Branch stock and purchase receiving checks.
- 173–176: Transfer exception monitoring and report snapshots.
- 177–182: Run history and scoped case records.
- 183–188: Case investigation, resolution notes and audit events.
- 189–194: External settlement comparison-data import and duplicate checks.
- 195–200: Finance Studio UI, JSON export, tests, docs and integration.

## Safety/limitations
- Reports are read-only; no automatic corrections or posting actions are triggered.
- External settlement import is manual comparison data. It is not bank/UPI-provider integration, nor transaction-level automatic matching.
- Customer balances and supplier balances are lifetime ledger snapshots; the date filter applies to dated sales/payment/expense/settlement summaries, not retroactive balance reconstruction.
- Branch stock check compares catalog stock against the main branch only.
- Apply migrations 0001–0009 in sequence. Database, provider and browser integration tests require a configured live DB/auth environment and are not performed by this local package validation.
