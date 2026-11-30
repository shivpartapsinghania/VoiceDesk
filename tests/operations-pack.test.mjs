import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
test('deployment pack includes compose, Docker and CI workflow',()=>{
 for (const p of ['Dockerfile','.dockerignore','compose.yaml','.github/workflows/ci.yml','README_SETUP.md','scripts/check-env.mjs','scripts/smoke.mjs']) assert.ok(fs.existsSync(path.join(root,p)),`missing ${p}`);
});
test('compose requires non-empty SQL password and database health before app',()=>{
 const compose=read('compose.yaml'); assert.ok(compose.includes('${SQL_PASSWORD:?Set SQL_PASSWORD in .env}')); assert.ok(compose.includes('condition: service_healthy')); assert.ok(compose.includes('voicedesk_pg'));
});
test('environment check fails on missing required vars and rejects weak passwords',()=>{
 const checker=read('scripts/check-env.mjs'); assert.ok(checker.includes('missing.length')); assert.ok(checker.includes("SQL_PASSWORD === 'password'")); assert.ok(checker.includes('GEMINI_API_KEY'));
});
test('smoke check covers liveness and JSON API 404',()=>{
 const smoke=read('scripts/smoke.mjs'); assert.ok(smoke.includes('/api/health')); assert.ok(smoke.includes('/api/not-a-real-route')); assert.ok(smoke.includes('AbortSignal.timeout'));
});
test('CI workflow runs tests and production build using frozen Bun lock',()=>{
 const ci=read('.github/workflows/ci.yml'); assert.ok(ci.includes('bun install --frozen-lockfile')); assert.ok(ci.includes('bun run test')); assert.ok(ci.includes('bun run build'));
});
