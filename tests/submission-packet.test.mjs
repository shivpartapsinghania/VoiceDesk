import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('submission packet includes product pitch, differentiators and honest readiness notes', () => {
  const packet = read('SUBMISSION_PACKET.md');
  for (const phrase of ['One-line pitch', 'Differentiators to highlight in judging', 'Honest current implementation status', 'Suggested judging pitch']) assert.ok(packet.includes(phrase), phrase);
  assert.match(packet, /do not automatically replay queued sales, payments, or stock changes/i);
});

test('demo runbook gives a short, reproducible flow and demo-data safety notes', () => {
  const runbook = read('DEMO_RUNBOOK.md');
  assert.match(runbook, /2-minute live demo/i);
  assert.match(runbook, /fictional shop\/customer\/product data/i);
  assert.match(runbook, /do not fake a successful API action/i);
});

test('deployment guide discloses manual secrets and migrations', () => {
  const guide = read('DEPLOYMENT_SUBMISSION_GUIDE.md');
  assert.match(guide, /cannot be created from this repository alone/i);
  assert.match(guide, /does not automatically apply migrations/i);
  assert.match(guide, /Firebase Admin service-account JSON/i);
  assert.match(guide, /GET \/api\/health\/ready/i);
});

test('Render blueprint includes Docker web service, DB and health check', () => {
  const blueprint = read('render.yaml');
  assert.match(blueprint, /runtime: docker/);
  assert.match(blueprint, /healthCheckPath: \/api\/health/);
  assert.match(blueprint, /key: SQL_PASSWORD[\s\S]*sync: false/);
  assert.match(blueprint, /key: SQL_SSL[\s\S]*value: \"true\"/);
  assert.doesNotMatch(blueprint, /databases:/);
});

test('git ignore excludes local secrets and Firebase service account credentials', () => {
  const gitignore = read('.gitignore');
  assert.match(gitignore, /^\.env$/m);
  assert.match(gitignore, /firebase-admin\.json/);
  assert.match(gitignore, /service-account/);
  assert.ok(existsSync('SUBMISSION_PACKET.md'));
});
