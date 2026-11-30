# Phase 7–9 — Network & Continuity Studio

A new dedicated workspace page integrates branch planning, stock-transfer lifecycle planning, staff roster and role guidance, and an offline journal.

## Features
- Business-scoped browser-local branch directory, with a main branch and additional branch records.
- Transfer request lifecycle: requested → approved → dispatched → received; cancellation from requested/approved.
- Transfer item/product/quantity and notes.
- Local staff directory with Owner, Manager, Staff and Accountant role labels.
- Role/access guidance matrix (not enforced permissions).
- Offline journal notes, review marker, deletion.
- JSON export of this local workspace.
- Workspace-level sales and low-stock snapshot.

## Data and safety boundaries
- Branch, transfer, roster and journal records use localStorage scoped by selected business ID. They are not server-persisted or synced across devices.
- Transfers are planning records only; no source stock deduction, destination stock receipt, inventory reservation, movement API call or cross-branch transaction is executed.
- Branch KPIs are workspace-level loaded data, not branch-isolated ledgers.
- Role labels are informational. Firebase/API authorization is not changed by roster entries.
- Offline journal is a note queue, not an offline transaction queue or sync/conflict engine.
- Export is not a server backup or verified restore file.

## Future backend work required
Implement branch schema and membership, permission enforcement, branch-level ledger/inventory, transfer atomic RPCs, event/audit logs, server-side exports/backups, and robust offline sync with idempotency/conflict resolution.
