import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
test('server has graceful signal shutdown and bounded timeout', () => {
  const server = read('server.ts');
  assert.ok(server.includes("process.once('SIGTERM'"));
  assert.ok(server.includes("process.once('SIGINT'"));
  assert.ok(server.includes('httpServer.close'));
  assert.ok(server.includes('createPool().end()'));
  assert.ok(server.includes('15_000'));
});
test('smoke checks readiness, liveness, 404, and security header', () => {
  const smoke = read('scripts/smoke.mjs');
  for (const token of ['/api/health', '/api/health/ready', '/api/not-a-real-route', 'x-content-type-options', 'AbortSignal.timeout']) assert.ok(smoke.includes(token));
});
test('environment validation covers numeric ports and production TLS safety', () => {
  const env = read('scripts/check-env.mjs');
  assert.ok(env.includes('must be an integer between ${min} and ${max}'));
  assert.ok(env.includes('SQL_SSL_REJECT_UNAUTHORIZED=false is not allowed in production'));
  assert.ok(env.includes('SQL_SSL must be true or false'));
  assert.ok(env.includes('APP_URL must be a valid absolute URL'));
  assert.ok(env.includes('APP_URL must use https in production'));
});
test('runtime hardening documentation exists', () => {
  assert.ok(read('README_SETUP.md').includes('Runtime checks and graceful shutdown'));
});
