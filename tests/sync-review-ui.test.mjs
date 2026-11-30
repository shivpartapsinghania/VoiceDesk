import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../src/components/NetworkContinuityView.tsx',import.meta.url),'utf8');
test('sync queue UI integrates conflict summary and bulk review controls',()=>{
  assert.match(source,/\/api\/sync-queue\/conflicts\/summary/);
  assert.match(source,/Select all pending/);
  assert.match(source,/Bulk approve review/);
  assert.match(source,/bulk-review/);
  assert.match(source,/No transactions were executed/);
  assert.match(source,/selectedSyncIds/);
});
