import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('environment template exists and is secret-free', () => {
  const env = read('.env.example');
  for (const key of ['GEMINI_API_KEY', 'SQL_HOST', 'SQL_DB_NAME', 'SQL_USER', 'SQL_PASSWORD', 'PORT']) {
    assert.ok(env.includes(`${key}=`), `missing template variable ${key}`);
  }
  assert.ok(!env.includes('AIzaSy'), 'template must not contain an API key');
  assert.ok(!env.includes('-----BEGIN PRIVATE KEY-----'), 'template must not contain a private key');
});

test('Express 4 production SPA fallback is compatible with wildcard route syntax', () => {
  const server = read('server.ts');
  assert.ok(server.includes("app.get('*', (_req, res) =>"));
  assert.ok(!server.includes("app.get('/{*splat}'"));
});

test('health endpoints separate liveness and readiness', () => {
  const server = read('server.ts');
  assert.ok(server.includes("app.get('/api/health'"));
  assert.ok(server.includes("app.get('/api/health/ready'"));
  assert.ok(server.includes('database: \'connected\''));
});

test('project scripts include test and build checks', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts.test, 'node --experimental-strip-types --test tests/*.test.mjs');
  assert.ok(pkg.scripts.build);
  assert.ok(pkg.scripts.lint);
});

test('security-definer SQL functions pin their search path', () => {
  const migration = read('supabase/migrations/0002_rls_and_atomic_rpcs.sql');
  const blocks = migration.split('SECURITY DEFINER').slice(1);
  assert.ok(blocks.length >= 3, 'expected helper and financial RPC functions');
  for (const block of blocks) assert.ok(block.trimStart().startsWith('SET search_path = public'), 'SECURITY DEFINER must set a fixed search_path');
});

test('server includes API 404 and safe middleware error responses', () => {
  const server = read('server.ts');
  assert.ok(server.includes("app.use('/api', (_req, res) =>"));
  assert.ok(server.includes("Request body must contain valid JSON."));
  assert.ok(server.includes("Request payload is too large."));
});

test('Indian currency and invalid date helpers have safe output', async () => {
  const formatter = await import('../src/lib/format.ts');
  assert.equal(formatter.formatINR(123456.5), '₹1,23,456.5');
  assert.equal(formatter.formatINR(Number.NaN), '₹0');
  assert.equal(formatter.formatDateTime('not-a-date'), '—');
  assert.equal(formatter.formatShortDate('not-a-date'), '—');
});

test('Retail Operations module is routed and exposes the added workflows', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const operations = read('src/components/RetailOperationsView.tsx');
  assert.ok(app.includes("activeTab === 'operations'"));
  assert.ok(sidebar.includes("id: 'operations', label: 'Retail Operations'"));
  assert.ok(palette.includes("onNavigateTab('operations')"));
  for (const feature of ['Supplier directory', 'Create purchase order', 'Return intake & processing', 'End-of-day cash reconciliation', 'Business Data Assistant', 'Reorder & stock risk radar']) {
    assert.ok(operations.includes(feature), `missing operations feature: ${feature}`);
  }
});

test('Operations module distinguishes local drafts from persisted inventory receipts', () => {
  const operations = read('src/components/RetailOperationsView.tsx');
  assert.ok(operations.includes("apiFetch(`/api/inventory/${encodeURIComponent(order.productId)}/adjust`"));
  assert.ok(operations.includes('Stock restock is API-backed and idempotent'));
  assert.ok(operations.includes('stored locally in this browser under the selected business'));
  assert.ok(operations.includes('No demand-forecasting data model is claimed here') || operations.includes('Not demand forecasting'));
});

test('Growth & Intelligence suite is integrated into routes, sidebar and command palette', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const growth = read('src/components/GrowthSuiteView.tsx');
  assert.ok(app.includes("'growth'"));
  assert.ok(app.includes("activeTab === 'growth'"));
  assert.ok(app.includes('GrowthSuiteView'));
  assert.ok(sidebar.includes("id: 'growth', label: 'Growth & Intelligence'"));
  assert.ok(palette.includes("onNavigateTab('growth')"));
  for (const feature of ['Customer Loyalty', 'Staff & Access', 'What-if Simulator', 'Business Search', 'Export CSV', 'Discount scenario calculator']) {
    assert.ok(growth.includes(feature), `missing growth feature: ${feature}`);
  }
});

test('Growth suite labels local staff profiles and loyalty points as estimates', () => {
  const growth = read('src/components/GrowthSuiteView.tsx');
  assert.ok(growth.includes('do not grant or enforce application permissions'));
  assert.ok(growth.includes('No rewards have been issued or redeemed'));
  assert.ok(growth.includes('1 point per ₹100'));
  assert.ok(growth.includes('No pricing or inventory changes are saved'));
});

test('Finance Studio is integrated into app navigation and offers financial tools', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const finance = read('src/components/FinanceStudioView.tsx');
  assert.ok(app.includes("activeTab === 'finance'"));
  assert.ok(app.includes('FinanceStudioView'));
  assert.ok(sidebar.includes("id: 'finance', label: 'Finance & Vault'"));
  assert.ok(palette.includes("onNavigateTab('finance')"));
  for (const feature of ['Financial overview', 'GST estimator', 'Demand outlook', 'Business vault', 'Export loaded workspace JSON', 'Inventory CSV']) {
    assert.ok(finance.includes(feature), `missing Finance Studio feature: ${feature}`);
  }
});

test('Finance Studio labels estimates and backup limitations honestly', () => {
  const finance = read('src/components/FinanceStudioView.tsx');
  assert.ok(finance.includes('does not calculate profit'));
  assert.ok(finance.includes('Not a tax filing or classification tool'));
  assert.ok(finance.includes('not a server backup or a validated restore package'));
  assert.ok(finance.includes('Not a machine-learning forecast'));
});


test('Phase 4 operations includes local supplier payable and manual return review safeguards', () => {
  const ops = read('src/components/RetailOperationsView.tsx');
  const docs = read('docs/PHASE4_SUPPLIER_LEDGER_AND_RETURN_REVIEW.md');
  for (const feature of ['Supplier payable estimate', 'recordSupplierPayment', 'paymentEntries', 'processReturn', 'approved-for-manual-processing', 'cannot exceed the outstanding purchase balance']) assert.ok(ops.includes(feature), `missing phase 4 feature ${feature}`);
  assert.ok(docs.includes('not server accounting records'));
  assert.ok(docs.includes('does not issue a refund'));
});


test('Phase 5 Return Processor links sales, tracks refund limits and safely restocks inventory', () => {
  const ops = read('src/components/RetailOperationsView.tsx');
  for (const marker of ['processReturn', 'refundCeiling', 'original.paidAmount - priorRefunds', 'return-restock-${entry.id}', 'movementType:\'restock\'', 'status:\'processed\'', 'Cash refund (tracking)', 'UPI refund (tracking)', 'no payment provider, customer ledger credit, or sale reversal is executed']) assert.ok(ops.includes(marker), `missing return processor safeguard/feature: ${marker}`);
});


test('Phase 6 Business Copilot is integrated, read-only and bounded', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const view = read('src/components/BusinessCopilotView.tsx');
  const server = read('server.ts');
  const docs = read('docs/PHASE6_BUSINESS_COPILOT.md');
  assert.ok(app.includes("activeTab === 'copilot'"));
  assert.ok(sidebar.includes("id: 'copilot', label: 'Business Copilot'"));
  assert.ok(palette.includes("onNavigateTab('copilot')"));
  assert.ok(view.includes('read-only mode'));
  assert.ok(view.includes('does not execute purchases, refunds, payments or inventory changes'));
  assert.ok(server.includes("'/api/copilot/chat'"));
  assert.ok(server.includes(`rateLimitUser(12, 60_000, 'copilot-chat')`));
  assert.ok(server.includes('slice(0, 1200)'));
  assert.ok(server.includes('slice(-40)'));
  assert.ok(server.includes('slice(0, 60)'));
  assert.ok(docs.includes('read-only'));
  assert.ok(docs.includes('sent to Gemini'));
});


test('Network & Continuity Studio is integrated across route, sidebar and command palette', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const view = read('src/components/NetworkContinuityView.tsx');
  assert.ok(app.includes("activeTab === 'network'"));
  assert.ok(app.includes('NetworkContinuityView'));
  assert.ok(sidebar.includes("id: 'network', label: 'Network & Continuity'"));
  assert.ok(palette.includes("onNavigateTab('network')"));
  for (const marker of ['Branch directory', 'Create transfer request', 'Transfer workflow', 'Local team directory', 'Suggested role matrix', 'Offline journal', 'Export workspace']) assert.ok(view.includes(marker), `missing network continuity feature ${marker}`);
});

test('Network & Continuity Studio clearly labels local-only records and does not fake inventory sync', () => {
  const viewRaw = read('src/components/NetworkContinuityView.tsx');
  const view = viewRaw.toLowerCase();
  for (const caveat of ['stored locally in this browser', 'no inventory is changed or reserved', 'does not deduct source stock', 'sync across devices', 'no automatic server sync']) assert.ok(view.includes(caveat), `missing limitation: ${caveat}`);
  assert.ok(view.includes("status: 'requested'"));
  assert.ok(viewRaw.includes("transitionTransfer(t.id,'approved')"));
  assert.ok(viewRaw.includes("transitionTransfer(t.id,'dispatched')"));
  assert.ok(viewRaw.includes("transitionTransfer(t.id,'received')"));
});

test('Reports & Export Studio is integrated in routes, sidebar and command palette', () => {
  const app = read('src/App.tsx'); const sidebar = read('src/components/Sidebar.tsx'); const palette = read('src/components/CommandPalette.tsx'); const view = read('src/components/ReportsStudioView.tsx');
  assert.ok(app.includes("activeTab === 'reports'")); assert.ok(app.includes('ReportsStudioView'));
  assert.ok(sidebar.includes("id: 'reports', label: 'Reports & Export Studio'"));
  assert.ok(palette.includes("onNavigateTab('reports')"));
  for (const feature of ['Sales & transactions', 'Inventory catalog', 'Customer khata', 'Expense report', 'Export JSON snapshot', 'Print view']) assert.ok(view.includes(feature), `missing report feature ${feature}`);
});

test('Report exports use quoted CSV cells and disclose loaded-data and valuation limitations', () => {
  const view = read('src/components/ReportsStudioView.tsx');
  assert.ok(view.includes('replace(/"/g, \'""\')'));
  assert.ok(view.includes('currently loaded into this workspace'));
  assert.ok(view.includes('Stock value uses selling price—not purchase cost'));
  assert.ok(view.includes('not a verified backup/restore file'));
});


test('Retail Toolkit is routed, navigable and includes barcode, campaign and continuity workflows', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const toolkit = read('src/components/RetailToolkitView.tsx');
  assert.ok(app.includes("activeTab === 'toolkit'"));
  assert.ok(app.includes('RetailToolkitView'));
  assert.ok(sidebar.includes("id: 'toolkit', label: 'Retail Toolkit'"));
  assert.ok(palette.includes("onNavigateTab('toolkit')"));
  for (const feature of ['Scan or search product', 'Map a barcode / product code', 'Campaign draft builder', 'Saved campaign drafts', 'Toolkit activity trail', 'Local continuity snapshot', 'Export JSON snapshot', 'Export CSV']) assert.ok(toolkit.includes(feature), `missing toolkit feature ${feature}`);
});

test('Retail Toolkit discloses local-only data and campaign delivery limitations', () => {
  const toolkit = read('src/components/RetailToolkitView.tsx');
  for (const disclaimer of ['Local browser storage', 'Sending, scheduling and consent checks are not connected', 'not a server audit log', 'Sync queue', 'Conflict resolution', 'tamper-proof']) assert.ok(toolkit.toLowerCase().includes(disclaimer.toLowerCase()), `missing disclosure: ${disclaimer}`);
});

test('Business Control Center is integrated and labels local review-only workflows', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const control = read('src/components/ControlCenterView.tsx');
  assert.ok(app.includes("activeTab === 'control'"));
  assert.ok(sidebar.includes("id: 'control', label: 'Business Control Center'"));
  assert.ok(palette.includes("onNavigateTab('control')"));
  for (const feature of ['Duplicate SKUs', 'Negative stock quantities', 'Follow-up', 'Alert thresholds', 'CSV import preview', 'Price note history']) {
    assert.ok(control.includes(feature), `missing Control Center feature: ${feature}`);
  }
  assert.ok(control.includes('No records imported or changed'));
  assert.ok(control.includes('Product price itself was not changed'));
  assert.ok(control.includes('browser-local'));
});

test('Business Productivity Suite Phase 25–40 is integrated and covers 16 operational modules', () => {
  const app = read('src/App.tsx');
  const sidebar = read('src/components/Sidebar.tsx');
  const palette = read('src/components/CommandPalette.tsx');
  const suite = read('src/components/BusinessSuiteView.tsx');
  assert.ok(app.includes("activeTab === 'suite'"));
  assert.ok(app.includes('BusinessSuiteView'));
  assert.ok(sidebar.includes("id: 'suite', label: 'Productivity Suite'"));
  assert.ok(palette.includes("onNavigateTab('suite')"));
  for (const feature of ['Business Calendar','Quotes & Estimates','Order Fulfillment','Service & Repair Jobs','Shift Closing','Expense Budgets','Product Bundles','Loyalty Tracker','Customer Notes','Warranty Register','Delivery Tracker','Store Checklists','Business Goals','Business Contacts','Cashbook Notes','Vendor Bill Drafts']) {
    assert.ok(suite.includes(feature), `missing module: ${feature}`);
  }
  for (const guard of ['Local planning and tracking tools','do not create official invoices','alter stock','synchronize across devices','not a full business backup']) assert.ok(suite.toLowerCase().includes(guard.toLowerCase()), `missing disclosure ${guard}`);
});

test('Phase 41-60 network API migration includes scoped branch operations and safety checks', () => {
  const api = read('server/branch-api.ts');
  const migration = read('supabase/migrations/0003_network_operations.sql');
  const server = read('server.ts');
  for (const endpoint of ['/api/network/branches','/api/network/transfers','/api/network/audit','/api/network/notifications','/api/network/sync-journal','/api/network/export']) assert.ok(api.includes(endpoint), `missing endpoint ${endpoint}`);
  for (const safeguard of ['business_memberships','idempotencyKey','Insufficient branch stock','for update','Owner or manager role required','duplicate']) assert.ok(api.toLowerCase().includes(safeguard.toLowerCase()), `missing safeguard ${safeguard}`);
  for (const table of ['vd_branches','vd_branch_inventory','vd_stock_transfers','vd_audit_events','vd_notifications','vd_sync_operations']) assert.ok(migration.includes(table), `missing table ${table}`);
  assert.ok(migration.includes('enable row level security'));
  assert.ok(server.includes('registerBranchApi(app)'));
});

test('Phase 41–60 bulk operations includes branch inventory adjustment, analytics, preview import and operational export APIs', () => {
  const api = read('server/branch-api.ts');
  const advanced = read('src/components/NetworkOperationsAdvanced.tsx');
  const network = read('src/components/NetworkContinuityView.tsx');
  for (const endpoint of ['/api/network/inventory/:branchId/adjust', '/api/network/analytics', '/api/network/import/preview', '/api/network/backup/export', '/api/network/sync-operations', '/api/network/import/apply']) {
    assert.ok(api.includes(endpoint), `missing endpoint: ${endpoint}`);
  }
  for (const feature of ['Branch Stock', 'Analytics', 'Notifications', 'Audit Trail', 'Import Preview', 'Sync Journal', 'Negative stock is rejected', 'preview-only', 'Apply valid rows (add to branch stock)']) {
    assert.ok(advanced.includes(feature), `missing advanced UI feature text: ${feature}`);
  }
  assert.ok(network.includes('NetworkOperationsAdvanced'));
  assert.ok(network.includes("id: 'advanced' as const"));
});

test('Branch inventory adjustment is role-restricted, transactional and audited', () => {
  const api = read('server/branch-api.ts');
  const endpoint = api.slice(api.indexOf("app.post('/api/network/inventory/:branchId/adjust'"), api.indexOf("app.get('/api/network/analytics'"));
  assert.ok(endpoint.includes("['owner','manager'].includes(biz.role)"));
  assert.ok(endpoint.includes('begin'));
  assert.ok(endpoint.includes('for update'));
  assert.ok(endpoint.includes('next<0'));
  assert.ok(endpoint.includes("'inventory.adjusted'"));
});

test('Phase 71-100 finance/procurement endpoints are registered and guarded by business scope', () => {
  const server = read('server.ts');
  const financeApi = read('server/finance-api.ts');
  const migration = read('supabase/migrations/0005_supplier_purchase_sync.sql');
  const financeView = read('src/components/FinanceStudioView.tsx');
  assert.ok(server.includes('registerFinanceApi(app)'));
  for (const path of ['/api/finance/suppliers', '/api/finance/purchases', '/api/finance/credit-reminders', '/api/finance/offline-operations', '/api/finance/full-backup/export', '/api/finance/backup/validate']) assert.ok(financeApi.includes(path), `missing API ${path}`);
  for (const guard of ['review_required', 'idempotency_key', 'for update', 'Owner or manager role required', 'restoreAvailable:false']) assert.ok(financeApi.includes(guard), `missing safety behavior ${guard}`);
  for (const table of ['vd_suppliers', 'vd_supplier_ledger', 'vd_purchase_orders', 'vd_purchase_order_items', 'vd_credit_reminders', 'vd_offline_ops']) assert.ok(migration.includes(table), `missing schema table ${table}`);
  assert.ok(financeView.includes("label:'Supplier & Purchasing'"));
  assert.ok(financeView.includes('Create purchase order'));
  assert.ok(financeView.includes('Receive & update stock') || financeView.includes('Receive remaining stock'));
  assert.ok(financeView.includes('Credit follow-up reminders'));
});

test('backup validation is preview-only and offline operation records do not execute transactions', () => {
  const financeApi = read('server/finance-api.ts');
  assert.ok(financeApi.includes('restoreAvailable:false'));
  assert.ok(financeApi.includes('No restore endpoint is provided'));
  assert.ok(financeApi.includes('not executed; review required for financial or inventory actions'));
});

test('Phase 101-120 supports partial receiving with idempotency and state validation', () => {
  const api = read('server/finance-api.ts');
  const migration = read('supabase/migrations/0006_partial_receiving_review_queue.sql');
  const ui = read('src/components/FinanceStudioView.tsx');
  assert.ok(api.includes("['ordered','partially_received'].includes(p.rows[0].status)"));
  assert.ok(api.includes('receivedQuantities'));
  assert.ok(api.includes('Purchase partial receiving'));
  assert.ok(api.includes('receiveRef'));
  assert.ok(api.includes('inc>remaining'));
  assert.ok(api.includes("'/api/finance/purchasing-summary'") || api.includes("'/api/finance/purchasing-summary"));
  assert.ok(migration.includes("'partially_received'"));
  assert.ok(ui.includes('Receive remaining stock'));
});

test('Offline review decisions are explicit and never execute queued actions', () => {
  const api = read('server/finance-api.ts');
  const ui = read('src/components/FinanceStudioView.tsx');
  const migration = read('supabase/migrations/0006_partial_receiving_review_queue.sql');
  assert.ok(api.includes("decision==='approve'?'reviewed_approved':'reviewed_rejected'"));
  assert.ok(api.includes('approval only records a human decision'));
  assert.ok(api.includes('NOT EXECUTED'));
  assert.ok(api.includes('Owner or manager role required'));
  assert.ok(migration.includes('reviewed_by_uid'));
  assert.ok(ui.includes('Approve for manual re-entry'));
  assert.ok(ui.includes('Review decision recorded; operation was NOT executed.'));
});

test('Purchasing summary and cancel route are business-scoped and audited', () => {
  const api = read('server/finance-api.ts');
  assert.ok(api.includes("'/api/finance/purchases/:id/cancel'"));
  assert.ok(api.includes("'/api/finance/purchasing-summary'"));
  assert.ok(api.includes("'purchase.cancelled'"));
  assert.ok(api.includes('Partially received purchase cannot be cancelled'));
  assert.ok(api.includes('sum(case when entry_type=\'payment\' then -amount else amount end)'));
});

test('Phase 121-140 backup manifest integrity validation and read-only reconciliation are present', () => {
  const financeApi = read('server/finance-api.ts');
  const financeUi = read('src/components/FinanceStudioView.tsx');
  const migration = read('supabase/migrations/0007_backup_validation_and_recovery_checks.sql');
  const docs = read('docs/PHASE121_140_RECOVERY_AND_RECONCILIATION.md');
  assert.ok(financeApi.includes("'/api/finance/backup/validate'"));
  assert.ok(financeApi.includes("'/api/finance/reconciliation'"));
  assert.ok(financeApi.includes('createHash(\'sha256\')'));
  assert.ok(financeApi.includes('checksumMatches:checksumOk'));
  assert.ok(financeApi.includes('backup.validation.completed'));
  assert.ok(financeApi.includes('vd_backup_validation_runs'));
  assert.ok(financeApi.includes('No data was imported, overwritten, or restored'));
  assert.ok(financeUi.includes('Validate a server backup'));
  assert.ok(financeUi.includes('Business reconciliation report'));
  assert.ok(financeUi.includes('No records changed'));
  assert.ok(migration.includes('vd_backup_validation_runs'));
  assert.ok(docs.includes('Restore is not implemented'));
});


test('Network continuity local notes persist in server mode and have idempotent retry transport', () => {
  const view = read('src/components/NetworkContinuityView.tsx');
  assert.ok(view.includes("localStorage.setItem(keyFor(businessId), JSON.stringify({ branches, transfers, journal, staff }))"), 'journal persistence must not be disabled in server-connected mode');
  assert.ok(view.includes('const sendJournalNote = async (item: JournalItem)'), 'note sync transport exists');
  assert.ok(view.includes('clientOperationId: item.id'), 'stable note id is reused as idempotency key');
  assert.ok(view.includes("window.addEventListener('online', retry)"), 'connectivity recovery retries pending notes');
  assert.ok(view.includes('Retry local notes'), 'manual retry action is available');
  assert.ok(view.includes("syncStatus: 'failed'"), 'failed send stays local and is retryable');
  assert.ok(view.includes("syncStatus: 'sent'"), 'successful send is tracked locally');
  assert.ok(view.includes('not automatic financial or stock transaction replay'), 'safety boundary is disclosed');
});

test('Finance backup validation route is registered only once and supports checksum validation', () => {
  const api = read('server/finance-api.ts');
  const routeCount = (api.match(/app\.post\('\/api\/finance\/backup\/validate'/g) || []).length;
  assert.equal(routeCount, 1, 'remove obsolete duplicate backup validation route');
  assert.ok(api.includes('checksumOk') && api.includes('checksumMatches'));
  assert.ok(api.includes('Number(payload.schemaVersion)>=2&&Number(payload.schemaVersion)<=3'));
});
