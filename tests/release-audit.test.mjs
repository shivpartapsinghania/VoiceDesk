import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
test('release audit script exists and is wired to package scripts', () => {
  assert.ok(fs.existsSync(path.join(root, 'scripts/release-audit.mjs')));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['release:audit'], 'node scripts/release-audit.mjs');
});
test('CI includes static release audit step', () => {
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /bun run release:audit/);
});
test('release audit report clearly limits its scope', () => {
  const report = fs.readFileSync(path.join(root, 'RELEASE_AUDIT_REPORT.md'), 'utf8');
  assert.match(report, /does not prove/);
});
