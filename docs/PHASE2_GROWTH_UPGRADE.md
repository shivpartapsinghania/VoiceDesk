# Phase 2 — Growth & Intelligence Upgrade

## Added
- Growth & Intelligence route, sidebar entry, page title, and Command Palette navigation.
- Customer Loyalty estimate (1 point per ₹100 lifetime purchase) and CSV export.
- Local Staff directory with role labels and active/inactive state; explicitly not access control.
- Discount scenario calculator (revenue estimate only; does not persist price/stock changes).
- Search across currently loaded customers, products and transactions.

## Boundaries
- Staff directory persists in browser local storage, not database; no server permissions are enforced.
- Points are estimates; no points ledger, issuance, redemption, or reward liability.
- Search does not fetch server-side records beyond current app state.
- Simulator excludes product costs, taxes, and elasticity; it calculates gross revenue after a discount only.

## Verification
- Added project-integrity tests for navigation and feature presence.
- Existing automated tests run under Node 22.16.0. Full Vite build/type-check is not verified because project dependencies are not installed in this environment.
