import test from 'node:test';
import assert from 'node:assert/strict';
import { FixedWindowRateLimiter } from '../server/rate-limit.ts';

test('fixed-window limiter allows up to limit and reports remaining requests', () => {
  const limiter = new FixedWindowRateLimiter();
  assert.deepEqual(limiter.consume('user-a', 2, 60_000, 1000), {
    allowed: true, retryAfterSeconds: 0, remaining: 1,
  });
  assert.deepEqual(limiter.consume('user-a', 2, 60_000, 1000), {
    allowed: true, retryAfterSeconds: 0, remaining: 0,
  });
  assert.deepEqual(limiter.consume('user-a', 2, 60_000, 1000), {
    allowed: false, retryAfterSeconds: 60, remaining: 0,
  });
});

test('fixed-window limiter resets after expiry and isolates keys', () => {
  const limiter = new FixedWindowRateLimiter();
  limiter.consume('user-a', 1, 10_000, 1000);
  assert.equal(limiter.consume('user-b', 1, 10_000, 1000).allowed, true);
  assert.equal(limiter.consume('user-a', 1, 10_000, 11_000).allowed, true);
});

test('limiter validates configuration and bounds retained buckets', () => {
  const limiter = new FixedWindowRateLimiter(2);
  assert.throws(() => limiter.consume('', 1, 1000), TypeError);
  limiter.consume('one', 1, 1000, 100);
  limiter.consume('two', 1, 1000, 100);
  limiter.consume('three', 1, 1000, 100);
  assert.ok(limiter.size <= 2);
});
