#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const checks = [];
function check(label, ok, detail = '') { checks.push({ label, ok, detail }); }
function exists(p) { return fs.existsSync(path.join(root, p)); }

check('package manifest and build script', exists('package.json') && JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts?.build === 'vite build');
check('Dockerfile present', exists('Dockerfile'));
check('Docker Compose present', exists('compose.yaml'));
check('Render blueprint present', exists('render.yaml'));
check('CI workflow present', exists('.github/workflows/ci.yml'));
check('environment template present', exists('.env.example'));
check('deployment guide present', exists('DEPLOYMENT_SUBMISSION_GUIDE.md'));
check('smoke test script present', exists('scripts/smoke.mjs'));
check('environment validation script present', exists('scripts/check-env.mjs'));
check('environment validation regression tests present', exists('tests/env-check-script.test.mjs'));
check('deployment guide documents pre-deploy validation', fs.existsSync(path.join(root, 'DEPLOYMENT_SUBMISSION_GUIDE.md')) && fs.readFileSync(path.join(root, 'DEPLOYMENT_SUBMISSION_GUIDE.md'), 'utf8').includes('Pre-deploy validation'));
check('docker build excludes env and credential files', exists('.dockerignore') && ['.env', '*service-account*.json', 'firebase-admin.json', '*.pem', '*.key'].every((needle) => fs.readFileSync(path.join(root, '.dockerignore'), 'utf8').includes(needle)));
const migrationDir = path.join(root, 'supabase', 'migrations');
const migrations = fs.existsSync(migrationDir) ? fs.readdirSync(migrationDir).filter(f => f.endsWith('.sql')).sort() : [];
check('database migrations present', migrations.length > 0, `${migrations.length} migration files`);
const envFiles = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isFile() && /^\.env($|\.)/.test(d.name) && d.name !== '.env.example');
check('no root env secrets file', envFiles.length === 0, envFiles.map(d => d.name).join(', '));
const forbiddenCredentialFiles = [];
for (const name of ['firebase-admin.json', 'service-account.json', 'google-credentials.json']) if (exists(name)) forbiddenCredentialFiles.push(name);
check('no root credential JSON files', forbiddenCredentialFiles.length === 0, forbiddenCredentialFiles.join(', '));
let failed = 0;
for (const item of checks) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.label}${item.detail ? ` — ${item.detail}` : ''}`);
  if (!item.ok) failed++;
}
console.log(`\nRelease audit: ${checks.length - failed}/${checks.length} passed`);
console.log('Note: this is a static packaging audit, not a live deployment, production build, database, or auth test.');
if (failed) process.exit(1);
