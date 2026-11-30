#!/usr/bin/env node
import fs from 'node:fs';
import process from 'node:process';
const required = ['SQL_HOST','SQL_PORT','SQL_DB_NAME','SQL_USER','SQL_PASSWORD','PORT'];
const missing = required.filter((k) => !process.env[k] || String(process.env[k]).trim() === '');
const errors = [];
const warnings = [];
const numericChecks = { SQL_PORT: [1, 65535], PORT: [1, 65535] };
for (const [key, [min, max]] of Object.entries(numericChecks)) {
  const value = Number(process.env[key]);
  if (!Number.isInteger(value) || value < min || value > max) errors.push(`${key} must be an integer between ${min} and ${max}`);
}
if (process.env.SQL_SSL && !['true', 'false'].includes(process.env.SQL_SSL.toLowerCase())) errors.push('SQL_SSL must be true or false');
if (process.env.SQL_SSL_REJECT_UNAUTHORIZED && !['true', 'false'].includes(process.env.SQL_SSL_REJECT_UNAUTHORIZED.toLowerCase())) errors.push('SQL_SSL_REJECT_UNAUTHORIZED must be true or false');
if (process.env.NODE_ENV === 'production' && process.env.SQL_SSL !== 'true') errors.push('SQL_SSL=true is required in production');
if (process.env.NODE_ENV === 'production' && process.env.SQL_SSL_REJECT_UNAUTHORIZED === 'false') errors.push('SQL_SSL_REJECT_UNAUTHORIZED=false is not allowed in production');
if (process.env.SQL_PASSWORD === 'password' || process.env.SQL_PASSWORD === 'postgres') errors.push('SQL_PASSWORD is weak; choose a strong unique password');
if (process.env.APP_URL) {
  try {
    const url = new URL(process.env.APP_URL);
    if (!['http:', 'https:'].includes(url.protocol)) errors.push('APP_URL must use http or https');
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') errors.push('APP_URL must use https in production');
  } catch { errors.push('APP_URL must be a valid absolute URL'); }
}
if (!process.env.GEMINI_API_KEY) warnings.push('GEMINI_API_KEY missing: AI features will be unavailable.');
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) warnings.push('Firebase Admin credentials path not set; authenticated server routes may fail.');
else if (!fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) warnings.push(`Firebase Admin credential file not found at ${process.env.GOOGLE_APPLICATION_CREDENTIALS}; protected routes will not authenticate until mounted.`);
if (missing.length) errors.push(`Missing required variables: ${missing.join(', ')}`);
if (errors.length) {
  for (const message of errors) console.error(`ERROR: ${message}`);
  process.exit(1);
}
console.log('Required database/server environment variables present and valid.');
for (const message of warnings) console.warn(`WARNING: ${message}`);
