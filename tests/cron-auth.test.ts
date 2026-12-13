import test from 'node:test';
import assert from 'node:assert/strict';
import { assertCronAuthorized, isValidCronHeader } from '../backend/src/security/cronAuth.js';
import { HttpError } from '../backend/src/http/guard.js';

test('cronAuth validates exact Bearer CRON_SECRET in constant time', () => {
  const secret = '0123456789abcdef0123456789abcdef';
  assert.equal(isValidCronHeader(`Bearer ${secret}`, secret), true);
  assert.equal(isValidCronHeader(`Bearer ${secret}x`, secret), false);
  assert.equal(isValidCronHeader(`Bearer ${secret.slice(0, -1)}x`, secret), false);
  assert.equal(isValidCronHeader('Basic abc', secret), false);
  assert.equal(isValidCronHeader(undefined, secret), false);
  assert.equal(isValidCronHeader(`Bearer ${secret}`, ''), false);
  assert.equal(isValidCronHeader(`Bearer ${secret}`, undefined), false);

  assert.doesNotThrow(() => assertCronAuthorized({ headers: { authorization: `Bearer ${secret}` } } as any, secret));
  assert.throws(
    () => assertCronAuthorized({ headers: { authorization: 'Bearer wrong' } } as any, secret),
    (err: unknown) => err instanceof HttpError && err.status === 401,
  );
});
