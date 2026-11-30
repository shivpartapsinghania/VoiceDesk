# Phase 5 — Return Processor

## Added
- Link return intake to an original sale and optional inventory item.
- Return dispositions: restock, damaged, or no stock change.
- Processing action calls the existing inventory-adjust API for restock.
- Restock idempotency key is derived from return ID to prevent duplicate restock requests.
- Local audit fields track processed time, refund mode, reference and outcome note.
- Refund tracking ceiling is calculated from the original sale's recorded paid amount minus already processed returns for that sale.
- Cash / UPI modes are tracking labels only.

## Financial and operational limitations
- Refunds are not sent to a payment provider.
- Customer credit ledger is not adjusted.
- Sale transaction is not reversed or changed.
- Partial return item/quantity validation against original sale line items is unavailable because sale line-item details are not modeled in this workflow; operator must verify the item/quantity against the original receipt before processing.
- Refund ceiling validation uses locally stored processed return records, which are not server-persisted and do not provide cross-device guarantees.
- Inventory restock is server API-backed. A failure keeps the return unprocessed; duplicate restock is prevented by the API idempotency key.

Use this as a controlled prototype workflow only. Production returns require server-side return records, sale line items, atomic inventory + ledger adjustment, authorization checks, payment integration and audit persistence.
