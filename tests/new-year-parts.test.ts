import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The New Year greeting through the real minute run against a made-up database and a made-up LINE (owner, 2026-12-31: "ทำให้ระบบสามารถ
// ส่งได้เท่าที่มี ... มีโควตา 15 ครั้งก็ส่ง 15 ครั้ง"): as many as LINE allows, nobody twice, the others when the allowance is back.
process.env.SUPABASE_URL = 'https://parts-tests.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'test-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';
process.env.LINE_CHANNEL_ACCESS_TOKEN = 'test-line-token';
process.env.WORKERS_CALL_LIMIT = '1000';

const OWNER = '11111111-1111-4111-8111-111111111111';
const ownerEmail = readFileSync(new URL('../backend/src/security/adminAnalyticsAccess.ts', import.meta.url), 'utf8').match(/OWNER_EMAIL = '([^']+@[^']+)'/)![1];
const U = (n: number) => `U${String(n).padStart(32, '0')}`;
const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;

test('15 left: 15 go out, LINE refusing one is no loss, the rest go when it opens again, each person once', async () => {
  const claims = new Set<string>(), state: Record<string, unknown> = {}, got = new Map<string, string[]>();
  let said = 15, really = 14, down = false;
  const json = (value: unknown, status = 200) => new Response(value === null ? null : JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  const before = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : null, url = new URL(request ? request.url : String(input));
    const method = init?.method || request?.method || 'GET', body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.host === 'api.line.me') {
      if (url.pathname.endsWith('/quota')) return json({ type: 'limited', value: 300 });
      if (url.pathname.endsWith('/quota/consumption')) return json({ totalUsage: 300 - said });
      assert.ok(url.pathname.endsWith('/multicast'), url.pathname);
      if (body.to.length > really) return json({ message: 'You have reached your monthly limit.' }, 429);
      really -= body.to.length;
      for (const to of body.to) got.set(to, [...(got.get(to) ?? []), body.messages[0].text]);
      return json({});
    }
    const table = url.pathname.split('/').at(-1)!, single = (new Headers(init?.headers ?? request?.headers).get('accept') || '').includes('vnd.pgrst.object');
    const rows = (list: Record<string, unknown>[]) => (single ? (list.length ? json(list[0]) : json({ code: 'PGRST116', message: 'none' }, 406)) : json(list));
    if (url.pathname.startsWith('/auth/v1/admin/users/')) return json({ id: OWNER, email: ownerEmail, email_confirmed_at: '2026-01-01T00:00:00Z' });
    if (table === 'cashflow_patch_private') { Object.assign(state, body.p_patch); return json(null, 204); }
    if (table === 'cashflow_user_roles') return rows([{ user_id: OWNER, role: 'admin' }]);
    if (table === 'cashflow_account_pauses') return rows([]);
    if (table === 'cashflow_private_state') {
      const wanted = /data->(\w+)/.exec(url.searchParams.get('select') || '')?.[1] ?? '';
      return url.searchParams.has('user_id') ? rows([{ value: state[wanted] ?? null }]) : rows([]);
    }
    if (table === 'cashflow_account_snapshot') return rows(Array.from({ length: 38 }, (_, n) => ({ user_id: id(n), notif_settings: { lineUserId: U(n) } })));
    if (table === 'cashflow_profiles') return rows(Array.from({ length: 38 }, (_, n) => ({ user_id: id(n), display_name: n % 6 ? `ฝน${'กขคงจฉชซญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ'[n]}` : null })));
    if (table === 'cashflow_delivery_claims') {
      if (down && method === 'GET') return json({ message: 'down' }, 500);
      const keys = (Array.isArray(body) ? body : [body]).map((row: { key?: string }) => row.key!);
      if (method === 'POST') {
        const lenient = /ignore-duplicates/.test(new Headers(init?.headers).get('prefer') || '');
        if (!lenient && keys.some(key => claims.has(key))) return json({ code: '23505', message: 'duplicate key' }, 409);
        for (const key of keys) claims.add(key);
        return json(null, 201);
      }
      const filter = url.searchParams.get('key') || '';
      if (method === 'DELETE') {
        for (const key of [...claims]) if (filter.startsWith('eq.') ? key === filter.slice(3) : filter.slice(4, -1).split(',').some(part => part.replace(/^"|"$/g, '') === key)) claims.delete(key);
        return json(null, 204);
      }
      assert.match(filter, /^like\./);
      const start = filter.slice(5).replace(/[%*]$/, '');
      return rows([...claims].filter(key => key.startsWith(start)).sort().map(key => ({ key })));
    }
    throw new Error(`unexpected ${method} ${url.pathname}`);
  };
  try {
    const { sendDueLineBroadcasts } = await import('../backend/src/handlers/line-broadcast.ts');
    const run = (time: string) => sendDueLineBroadcasts(new Date(`${time}+07:00`));
    const kept = () => (state.lineBroadcasts as { id: string; recipients: number; delivered: number }[]).map(({ id: which, recipients, delivered }) => [which, recipients, delivered]);
    const people = () => [...claims].filter(key => key.startsWith('greeting-newyear-2027:')).length;

    const first = await run('2026-12-31T20:10:20');
    assert.ok(first.sent === 1 && first.delivered >= 8 && first.delivered <= 14, JSON.stringify(first));
    assert.equal(got.size, first.delivered);
    assert.equal(people(), first.delivered, 'the refused are free to get theirs later');
    assert.deepEqual(kept(), [['greeting-newyear-2027', 38, first.delivered]]);
    // LINE is empty: nothing happens, nothing is kept, nobody is told each minute.
    said = 0; really = 0;
    assert.deepEqual(await run('2026-12-31T20:11:20'), { due: 0, sent: 0, delivered: 0 });
    assert.equal(kept().length, 1);
    // The new month's allowance: a failed read first (tried again), then everyone else.
    said = 300; really = 300; down = true;
    await assert.rejects(run('2026-12-31T22:00:20'));
    down = false;
    assert.equal((await run('2026-12-31T22:01:20')).delivered, 38 - first.delivered);
    assert.deepEqual(kept(), [['greeting-newyear-2027', 38, 38]], 'one line on the admin page');
    assert.deepEqual([(await run('2026-12-31T22:02:20')).sent, (await run('2027-01-01T07:50:20')).sent], [0, 0]);
    assert.equal(got.size, 38);
    assert.ok([...got.values()].every(messages => messages.length === 1 && messages[0]!.startsWith('สวัสดีปีใหม่ 2027 ล่วงหน้าครับ')));
  } finally { globalThis.fetch = before; }
});
