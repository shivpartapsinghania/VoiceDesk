import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const api=fs.readFileSync('server/reconciliation-api.ts','utf8');
const app=fs.readFileSync('server.ts','utf8');
const ui=fs.readFileSync('src/components/ReconciliationStudioView.tsx','utf8');
const finance=fs.readFileSync('src/components/FinanceStudioView.tsx','utf8');
const migration=fs.readFileSync('supabase/migrations/0009_reconciliation_center.sql','utf8');
test('reconciliation endpoints are registered and authenticated with tenant scoping',()=>{
 assert.match(app,/registerReconciliationApi\(app\)/);
 assert.match(api,/app\.use\('\/api\/reconciliation',requireAuth\)/);
 assert.match(api,/business_memberships/);
 assert.match(api,/Owner or manager role required/);
});
test('reconciliation storage migration creates run, exception and settlement tables',()=>{
 assert.match(migration,/vd_reconciliation_runs/);
 assert.match(migration,/vd_reconciliation_cases/);
 assert.match(migration,/vd_external_settlement_records/);
 assert.match(migration,/unique \(business_id,external_reference,payment_mode,settlement_date\)/);
});
test('Finance Studio exposes reconciliation checks, case tracking and settlement import',()=>{
 assert.match(finance,/ReconciliationStudioView/);
 assert.match(ui,/Run checks/);
 assert.match(ui,/Save run history/);
 assert.match(ui,/Create case/);
 assert.match(ui,/Import comparison records/);
 assert.match(ui,/no auto-adjustments/);
});
test('reconciliation API does not expose automatic correction or posting routes',()=>{
 assert.doesNotMatch(api,/app\.post\('\/api\/reconciliation\/adjust/);
 assert.match(api,/Read-only analysis/);
 assert.match(api,/comparison data only/);
});
