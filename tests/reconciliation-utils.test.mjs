import test from 'node:test';
import assert from 'node:assert/strict';
import { validISODate, validDateRange, reconciliationDifference, importDedupKey } from '../server/reconciliation-utils.mjs';

test('reconciliation date validation accepts optional valid endpoints',()=>{
 assert.equal(validDateRange('', ''),true);
 assert.equal(validDateRange('2026-02-01','2026-02-28'),true);
 assert.equal(validDateRange('2026-02-29',''),false);
 assert.equal(validDateRange('2026-02-30','2026-03-01'),false);
 assert.equal(validDateRange('2026-03-02','2026-03-01'),false);
});
test('ISO date validator rejects malformed dates',()=>{
 assert.equal(validISODate('2026-11-29'),true);
 assert.equal(validISODate('2026-13-01'),false);
 assert.equal(validISODate('11/29/2026'),false);
});
test('difference rounds to cents and rejects invalid values',()=>{
 assert.equal(reconciliationDifference(100,105.126),5.13);
 assert.equal(reconciliationDifference('abc',1),null);
});
test('settlement dedup key normalizes mode and trims reference',()=>{
 assert.equal(importDedupKey(' ref-1 ','2026-11-29','UPI'),'2026-11-29|upi|ref-1');
});
