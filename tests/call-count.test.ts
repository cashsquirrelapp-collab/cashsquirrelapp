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

test('who the account is and its plan are read once for one piece of work; writes and other reads are never kept', async () => {
  const { createServer } = await import('node:http');
  let hits = 0;
  const server = createServer((req, res) => { hits += 1; res.setHeader('content-type', 'application/json'); res.statusCode = req.url?.includes('missing') ? 404 : 200; res.end(JSON.stringify({ n: hits, url: req.url })); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const user = `${base}/auth/v1/admin/users/11111111-2222-4333-8444-555555555555`;
  const info = console.info; const logged: string[] = []; console.info = (...args: unknown[]) => { logged.push(args.join(' ')); };
  try {
    await countCalls('memo', async () => {
      const [a, b] = await Promise.all([fetch(user), fetch(user)]);
      assert.deepEqual(await a.json(), await b.json(), 'two askers, one read, each with its own body');
      assert.equal((await (await fetch(user)).json()).n, 1);
      await fetch(`${base}/rest/v1/subscriptions?user_id=eq.1`); await fetch(`${base}/rest/v1/subscriptions?user_id=eq.1`);
      await fetch(user, { method: 'PUT' }); await fetch(`${base}/rest/v1/cashflow_jobs`); await fetch(`${base}/rest/v1/cashflow_jobs`);
      assert.equal((await fetch(`${base}/auth/v1/admin/users/11111111-2222-4333-8444-missing00000`)).status, 404);
    });
    assert.equal((await (await fetch(user)).json()).n > 1, true, 'outside the work nothing is kept');
  } finally { console.info = info; server.close(); }
  assert.match(logged[0], /"total":6/);
});
