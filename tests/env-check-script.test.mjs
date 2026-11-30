import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const script = new URL('../scripts/check-env.mjs', import.meta.url);
const base = {
  SQL_HOST: 'localhost', SQL_PORT: '5432', SQL_DB_NAME: 'voicedesk',
  SQL_USER: 'vd_user', SQL_PASSWORD: 'test-strong-pass-123', PORT: '3000',
  APP_URL: 'http://localhost:3000', NODE_ENV: 'development', SQL_SSL: 'false'
};
function run(extra = {}) {
  return spawnSync(process.execPath, [script.pathname], { encoding: 'utf8', env: { ...process.env, ...base, ...extra } });
}
test('environment checker accepts valid local config and warns for absent optional credentials', () => {
  const result = run({ GEMINI_API_KEY: '', GOOGLE_APPLICATION_CREDENTIALS: '' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /present and valid/);
  assert.match(result.stderr, /GEMINI_API_KEY missing/);
});
test('environment checker rejects invalid port', () => {
  const result = run({ PORT: '70000' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PORT must be an integer/);
});
test('environment checker requires HTTPS and TLS in production', () => {
  const result = run({ NODE_ENV: 'production', APP_URL: 'http://example.com', SQL_SSL: 'false' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /APP_URL must use https/);
  assert.match(result.stderr, /SQL_SSL=true is required/);
});
test('environment checker rejects weak database passwords', () => {
  const result = run({ SQL_PASSWORD: 'postgres' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /weak/);
});
