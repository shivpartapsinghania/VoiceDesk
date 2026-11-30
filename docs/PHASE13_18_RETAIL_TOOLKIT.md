# Phase 13–18: Retail Toolkit & Continuity

This combined batch adds a dedicated Retail Toolkit page, integrated into the app route, sidebar and Command Palette.

## Included workflows
- **Barcode/product lookup:** accepts scanner-style keyboard input and searches local barcode mappings, exact SKU, or exact product name against the loaded inventory. Mapping records are stored locally per selected business in browser storage.
- **Campaign Studio:** customer segment previews (all, credit outstanding, recent within 90 days, inactive 90+ days), channel-labelled message drafts with customer/store placeholders, draft management and CSV export. Campaign delivery/scheduling and consent validation are not connected.
- **Local toolkit activity trail:** logs mappings, draft creation/deletion and exports, with a bounded recent event list. This is not a server-side or tamper-proof audit trail.
- **Continuity snapshot:** exports the local toolkit records to JSON; it is not a full business backup or restore package.
- **Connectivity indicator:** shows browser online/offline state only. No transactional sync queue or conflict resolution is implemented.

## Data and limitations
All toolkit mappings, campaign drafts and local events are scoped by selected business ID in localStorage. They are not server persisted and do not synchronize across devices. Product lookup reads the loaded inventory; it does not alter stock or initiate sales. Campaign recipients are estimated from loaded customer records, and sending messages requires a separate provider integration and compliance/consent checks.

## Verification
Automated integrity tests verify routing/navigation and the feature/disclosure markers. Full Vite build and typecheck require dependencies and have not been confirmed in the current environment.
