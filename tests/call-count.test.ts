import test from 'node:test';
import assert from 'node:assert/strict';
import { callKey, countCalls } from '../backend/src/security/callCount.js';

test('a call is named by host and path only: no ids, no query, no project name', () => {
  assert.equal(callKey('https://abcdefghijklmnop.supabase.co/rest/v1/cashflow_jobs?user_id=eq.123'), 'supabase/rest/v1/cashflow_jobs');
  assert.equal(callKey('https://api-data.line.me/v2/bot/message/584739201847/content'), 'api-data.line.me/v2/bot/message/…');
  assert.equal(callKey(new URL('https://api.anthropic.com/v1/messages?beta=true')), 'api.anthropic.com/v1/messages');
  assert.equal(callKey('https://x.supabase.co/storage/v1/object/vault/11111111-2222-4333-8444-555555555555'), 'x.supabase.co/storage/v1/object/vault');
  assert.equal(callKey({}), 'unknown');
});

test('calls made inside the work are counted, others are not, and a failure still reports', async () => {
  const logged: string[] = [];
  const info = console.info; console.info = (...args: unknown[]) => { logged.push(args.join(' ')); };
  const real = globalThis.fetch;
  try {
    await assert.rejects(countCalls('trial', async () => {
      await Promise.allSettled([fetch('http://127.0.0.1:9/a/b'), fetch('http://127.0.0.1:9/a/b'), fetch('http://127.0.0.1:9/c')]);
      throw new Error('stop');
    }));
  } finally { console.info = info; }
  assert.equal(globalThis.fetch, real, 'installed once');
  assert.match(logged[0], /^calls: trial \{"total":3,"by":\{"127\.0\.0\.1\/a\/b":2,"127\.0\.0\.1\/c":1\}\}/);
});
