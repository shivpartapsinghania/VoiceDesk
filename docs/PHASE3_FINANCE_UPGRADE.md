# Phase 3 — Finance & Business Continuity Studio

## Added
- New Finance & Vault page in sidebar, hash navigation and command palette.
- Financial snapshot from loaded sale, collection, credit and expense records.
- GST arithmetic estimator (user-entered taxable amount and rate) with CSV export. It is not a tax classification, filing or compliance tool.
- Seven-day sales signal using recent loaded transaction history; next-week estimate is a simple average, not machine learning.
- Replenishment review based on product reorder thresholds.
- Workspace JSON export and inventory CSV export.

## Limitations
- The JSON export contains only data currently loaded by the app and is not a server backup or restore package.
- Profit is not calculated because complete COGS/tax/expense liability data may be absent.
- GST estimate is only arithmetic and must not be treated as tax advice or compliance.
- Demand estimate is simple descriptive extrapolation and can be inaccurate.
- Build/type-check require project dependencies; automated tests and TSX syntax checks are separately recorded in the upgrade report.
