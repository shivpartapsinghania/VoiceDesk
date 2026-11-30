# Phase 10–12: Reports & Export Studio

## Added
- Dedicated Reports & Export Studio navigation route, sidebar entry and command palette action.
- 7, 30 and 90 day reporting window for loaded sales/expenses.
- Sales, collected, credit and expense summary metrics.
- Daily recorded sales bars for available transaction dates.
- Inventory estimated selling-price value and low-stock snapshot.
- CSV export: sales/transactions, inventory, customer khata, expenses.
- JSON workspace snapshot export and print-view action.

## Safety / limitations
Reports derive from the data currently loaded in the client. They can be incomplete if data is paginated, omitted, demo, reversed, or not refreshed. The inventory value uses selling price, not cost basis. CSV and JSON files are exports only; JSON is not a verified backup/restore artifact. The page does not modify financial or inventory records.
