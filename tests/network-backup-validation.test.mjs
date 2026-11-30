import test from 'node:test';
import assert from 'node:assert/strict';
import { validateNetworkWorkspaceBackup } from '../src/lib/network-backup.ts';

const sample = { schemaVersion: 1, businessId: 'biz-1', branches: [{ id: 'main', name: 'Main' }], transfers: [], staff: [], offlineJournal: [] };

test('network backup accepts version 1 backup for same business', () => {
  const result = validateNetworkWorkspaceBackup(sample, 'biz-1');
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.payload.branches.length, 1);
});

test('network backup rejects cross-business restore', () => {
  const result = validateNetworkWorkspaceBackup(sample, 'biz-2');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('different business')));
});

test('network backup rejects missing arrays and empty branch list', () => {
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, staff: null }, 'biz-1').valid, false);
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, branches: [] }, 'biz-1').valid, false);
});

test('network backup rejects unsupported schema and excessive rows', () => {
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, schemaVersion: 8 }, 'biz-1').valid, false);
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, staff: Array(5001).fill({}) }, 'biz-1').valid, false);
});

test('network backup accepts legacy export without schemaVersion when its structure is valid', () => {
  const { schemaVersion, ...legacy } = sample;
  assert.equal(validateNetworkWorkspaceBackup(legacy, 'biz-1').valid, true);
});

test('network backup rejects malformed transfer and branch records', () => {
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, branches: [{ id: 1, name: 'Main' }] }, 'biz-1').valid, false);
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, transfers: [{ id: 'x' }] }, 'biz-1').valid, false);
});

test('network backup rejects duplicate record IDs and dangling branch references', () => {
  const duplicateBranches = { ...sample, branches: [{ id: 'main', name: 'Main' }, { id: 'main', name: 'Duplicate' }] };
  assert.equal(validateNetworkWorkspaceBackup(duplicateBranches, 'biz-1').valid, false);
  const transfer = { id: 't1', fromId: 'missing', toId: 'main', productId: 'p1', productName: 'Item', qty: 2, status: 'requested' };
  const dangling = { ...sample, transfers: [transfer] };
  const result = validateNetworkWorkspaceBackup(dangling, 'biz-1');
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('reference branches')));
});

test('network backup validates transfer fields and quantity', () => {
  const goodTransfer = { id: 't1', fromId: 'main', toId: 'main', productId: 'p1', productName: 'Item', qty: 1, status: 'requested' };
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, transfers: [goodTransfer] }, 'biz-1').valid, true);
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, transfers: [{ ...goodTransfer, qty: 0 }] }, 'biz-1').valid, false);
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, transfers: [{ ...goodTransfer, status: 'unknown' }] }, 'biz-1').valid, false);
});

test('network backup rejects duplicate IDs across staff and offline journal and invalid branch links', () => {
  const staff = [{ id: 's1', name: 'A', role: 'Staff', branchId: 'main', contact: '' }, { id: 's1', name: 'B', role: 'Staff', branchId: 'main', contact: '' }];
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, staff }, 'biz-1').valid, false);
  const badStaff = [{ id: 's1', name: 'A', role: 'Staff', branchId: 'unknown', contact: '' }];
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, staff: badStaff }, 'biz-1').valid, false);
  const journal = [{ id: 'j1', title: 'Note', note: '', status: 'queued' }, { id: 'j1', title: 'Duplicate', note: '', status: 'reviewed' }];
  assert.equal(validateNetworkWorkspaceBackup({ ...sample, offlineJournal: journal }, 'biz-1').valid, false);
});
