#!/usr/bin/env node
import process from 'node:process';
const base = process.env.SMOKE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
const checks = [
  { label: 'liveness', route: '/api/health', expected: 200, bodyIncludes: 'alive' },
  { label: 'database readiness', route: '/api/health/ready', expected: 200, bodyIncludes: 'ready' },
  { label: 'API not-found JSON', route: '/api/not-a-real-route', expected: 404, bodyIncludes: 'API route not found' },
];
let failed = false;
for (const check of checks) {
  try {
    const response = await fetch(`${base}${check.route}`, { signal: AbortSignal.timeout(5000) });
    const body = await response.text();
    if (response.status !== check.expected || !body.includes(check.bodyIncludes)) {
      throw new Error(`expected ${check.expected} and body containing ${JSON.stringify(check.bodyIncludes)}, got ${response.status}: ${body.slice(0, 160)}`);
    }
    if (check.route === '/api/health' && response.headers.get('x-content-type-options') !== 'nosniff') {
      throw new Error('security response header X-Content-Type-Options missing');
    }
    console.log(`PASS ${check.label}: ${response.status}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL ${check.label}: ${error.message}`);
  }
}
if (failed) process.exit(1);
