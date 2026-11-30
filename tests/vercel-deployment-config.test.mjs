import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
test('Vercel deployment config selects Express and bundles built frontend assets', () => {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  assert.equal(config.framework, 'express');
  assert.equal(config.buildCommand, 'npm run vercel-build');
  assert.equal(config.functions['server.ts'].includeFiles, 'dist/**');
});
test('server exports Express app and avoids listener startup in Vercel environment', () => {
  const server = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
  assert.match(server, /export default app/);
  assert.match(server, /if \(!isVercel\)\s*\{\s*startServer\(/);
  assert.match(server, /if \(isVercel\)\s*\{\s*mountProductionFrontend\(/);
});
test('package defines Vercel build script', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['vercel-build'], 'vite build');
});
test('deployment guide documents pre-production checks and environment setup', () => {
  const guide = fs.readFileSync(path.join(root, 'VERCEL_DEPLOYMENT_GUIDE.md'), 'utf8');
  assert.match(guide, /Environment variables/i);
  assert.match(guide, /Preview first/i);
  assert.match(guide, /live Vercel account/i);
});
