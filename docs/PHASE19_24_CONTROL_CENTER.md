# Phase 19–24: Business Control Center

Integrated as a dedicated route/tab with sidebar and Command Palette navigation.

## Included
- Data-quality review of loaded records: duplicate SKUs, invalid/negative prices, negative quantities, missing SKU, low stock, missing customer phone, aged credit, and invalid expense amounts.
- Business-scoped browser-local follow-up task list with due date, priority, completion, search and deletion.
- Local alert threshold preferences for stock multiplier, high-credit threshold, and aged-credit days.
- CSV preview reads selected file in-browser and displays a limited preview; no import or server upload.
- Proposed price-change notes tied to loaded product data; does not mutate the actual price.
- JSON export for Control Center local records only.

## Scope / limitations
- Quality scans use currently loaded workspace data and are review-only; no automatic repair.
- Tasks, alert preferences and price notes are stored in browser local storage, scoped by business id.
- Alert thresholds are not push notifications or a server alert service.
- CSV preview is not an import function.
- Price notes are not an actual product-price update/history service.
- Export is not a complete server backup.
