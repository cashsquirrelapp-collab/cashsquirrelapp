import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { isSignupFunnel, summarizeFunnel, type FunnelAccount } from '../shared/signupFunnel';

// ผู้ใช้ใหม่ไปถึงขั้นไหน (owner, 2026-12-15: "สมัครมา 90 กว่าคน ... แทบไม่ใช้เลย กูไม่รู้มันเกิดปัญหาอะไรตรงไหน"): of the
// sign-ups, how many reached each step, counted one by one, and where the most people stopped. Counts only.

process.env.SESSION_SECRET = 'funnel-test-only-secret-'.repeat(4);

const now = new Date('2026-12-15T05:00:00Z'); // 12:00 in Bangkok
const accounts: FunnelAccount[] = [
  { id: 'a', createdAt: '2026-12-14T03:00:00Z', viaLine: true },
  { id: 'b', createdAt: '2026-12-10T03:00:00Z', viaLine: false },
  { id: 'c', createdAt: '2026-11-20T03:00:00Z', viaLine: true },
  { id: 'd', createdAt: '2026-10-01T03:00:00Z', viaLine: false },
  { id: 'e', createdAt: '2026-12-08T18:00:00Z', viaLine: false }, // 9 Dec 01:00 in Bangkok
];
const days = (...list: string[]) => new Set(list);

test('every step counted on its own, with the largest fall between two steps', () => {
  const funnel = summarizeFunnel({
    accounts,
    linked: new Set(['b']),
    recorded: new Set(['a', 'b', 'd']),
    activeDays: new Map([
      ['a', days('2026-12-14')],
      ['b', days('2026-12-10', '2026-12-11')],
      ['d', days('2026-10-01', '2026-10-02', '2026-10-05', '2026-11-01', '2026-12-15')],
    ]),
    paying: new Set(['d']),
    blocked: new Set(['c']),
    lineSince: '2026-12-08',
    span: 'all',
    now,
  });
  assert.equal(funnel.total, 5);
  assert.deepEqual(funnel.steps.map(step => [step.key, step.count]), [
    ['signedUp', 5], ['lineLinked', 3], ['firstRecord', 3], ['twoDays', 2], ['fiveDays', 1], ['paying', 1],
  ], 'LINE: a and c signed up there, b linked later; d recorded on the website without LINE and still counts');
  assert.deepEqual(funnel.biggestDrop, { from: 'signedUp', to: 'lineLinked', lost: 2 }, 'the first of the equal falls');
  assert.equal(funnel.viaLine, 2);
  assert.equal(funnel.viaWeb, 3);
  assert.equal(funnel.oneDayOnly, 3, 'a used it on one day, c and e never');
  assert.equal(funnel.activeWeek, 3, 'a, b and d used it in the last 7 days (9–15 Dec); c and e never');
  assert.equal(funnel.blockedLine, 1);
  assert.equal(funnel.lineSince, '2026-12-08');
});

test('a span keeps the sign-ups of its last days in Bangkok, today included', () => {
  const base = { linked: new Set<string>(), recorded: new Set<string>(), activeDays: new Map(), paying: new Set<string>(), blocked: new Set<string>(), lineSince: null, now };
  assert.equal(summarizeFunnel({ ...base, accounts, span: '7' }).total, 3, 'a, b and e (9 Dec in Bangkok); 9–15 Dec');
  assert.equal(summarizeFunnel({ ...base, accounts, span: '30' }).total, 4, 'all but d');
  const empty = summarizeFunnel({ ...base, accounts: [], span: 'all' });
  assert.equal(empty.total, 0);
  assert.equal(empty.biggestDrop, null);
});

// The server side reads what is already kept: no SQL, nothing written, only counts returned.
type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>, users: Row[]) {
  const query = (rows: Row[]) => {
    let list = rows;
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => { list = list.filter(row => row[column] === undefined || row[column] === value); return builder; },
      like: (column: string, pattern: string) => { const start = pattern.replace(/%$/, ''); list = list.filter(row => String(row[column]).startsWith(start)); return builder; },
      not: (column: string, operator: string, value: string) => {
        assert.equal(operator, 'in');
        const out = new Set(value.slice(1, -1).split(','));
        list = list.filter(row => !out.has(String(row[column])));
        return builder;
      },
      order: () => builder,
      range: (from: number, to: number) => { list = list.slice(from, to + 1); return builder; },
      then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: list, error: null }),
    };
    return builder;
  };
  return {
    from: (table: string) => query(tables[table] ?? []),
    auth: { admin: { listUsers: async () => ({ data: { users }, error: null }) } },
  };
}

test('the server counts from accounts, LINE links, records, visits, เลขา and LINE events', async () => {
  const { signupFunnel } = await import('../backend/src/services/signupFunnel');
  const { lineKeyOf } = await import('../backend/src/services/lineActivity');
  const usageKey = (id: string) => createHmac('sha256', process.env.SESSION_SECRET!).update(`usage:${id}`).digest('hex');
  const users = [
    { id: 'L1', email: 'u1@line.krarok.invalid', created_at: '2026-12-12T03:00:00Z', email_confirmed_at: 'x', app_metadata: { signup_channel: 'line' } },
    { id: 'W1', email: 'w1@mail.krarok-fake.th', created_at: '2026-12-01T03:00:00Z', email_confirmed_at: 'x', app_metadata: { provider: 'google' } },
    { id: 'W2', email: 'w2@mail.krarok-fake.th', created_at: '2026-12-02T03:00:00Z', email_confirmed_at: 'x', app_metadata: { provider: 'email' } },
    { id: '0000000a-0000-4000-8000-00000000000a', email: 'team@mail.krarok-fake.th', created_at: '2026-10-01T03:00:00Z', email_confirmed_at: 'x' },
    { id: 'T', email: 'tester@example.com', created_at: '2026-12-01T03:00:00Z', email_confirmed_at: 'x' },
  ];
  const db = fakeDb({
    cashflow_user_roles: [{ user_id: '0000000A-0000-4000-8000-00000000000A', role: 'admin' }],
    cashflow_account_pauses: [],
    cashflow_line_links: [{ user_id: 'l1', line_user_id: 'Uline1' }, { user_id: 'w1', line_user_id: 'Uline2' }],
    cashflow_jobs: [{ user_id: 'l1', at: '2026-12-12T04:00:00Z' }, { user_id: '0000000a-0000-4000-8000-00000000000a', at: '2026-12-14T04:00:00Z' }],
    cashflow_expenses: [{ user_id: 'w2' }],
    cashflow_invoices: [],
    cashflow_usage_daily: [{ usage_date: '2026-12-02', user_key: usageKey('w2') }, { usage_date: '2026-12-03', user_key: usageKey('w2') }],
    cashflow_ai_usage: [{ user_id: 'l1', created_at: '2026-12-13T04:00:00Z', status: 'settled' }, { user_id: '0000000a-0000-4000-8000-00000000000a', created_at: '2026-12-13T04:00:00Z', status: 'settled' }],
    cashflow_delivery_claims: [
      { key: `la:2026-12-14:text:${lineKeyOf('Uline1')}:e1`, created_at: '2026-12-14T04:00:00Z' },
      { key: `la:2026-12-09:follow:${lineKeyOf('Uline2')}:e2`, created_at: '2026-12-09T04:00:00Z' },
      { key: `la:2026-12-10:unfollow:${lineKeyOf('Uline2')}:e3`, created_at: '2026-12-10T04:00:00Z' },
      { key: 'line-seen:Uline1:2026-12-15', created_at: '2026-12-15T04:00:00Z' },
    ],
    subscriptions: [{ user_id: 'w2', status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' }],
  }, users);
  const funnel = await signupFunnel('all', db as never, now);
  assert.equal(funnel.total, 3, 'the owner (admin) and the test address are left out');
  assert.deepEqual(funnel.steps.map(step => step.count), [3, 2, 2, 2, 0, 1], "l1 used it on 4 days, short of 5");
  // l1: 12 (job), 13 (เลขา), 14 (LINE text), 15 (LINE seen) = 4 days; w2: 2 and 3 Dec on the website; w1: none.
  assert.equal(funnel.oneDayOnly, 1);
  assert.equal(funnel.activeWeek, 1);
  assert.equal(funnel.blockedLine, 1, 'w1 followed, then blocked');
  assert.equal(funnel.lineSince, '2026-12-09');
  assert.equal(funnel.viaLine, 1);
  assert.ok(!JSON.stringify(funnel).match(/krarok-fake|Uline|l1|w1|w2/), 'no address, LINE id or account id leaves the server');
});

test('the card draws only a real answer: an older server\'s summary or an empty reply does not break the page', () => {
  const real = summarizeFunnel({ accounts, linked: new Set(), recorded: new Set(), activeDays: new Map(), paying: new Set(), blocked: new Set(), lineSince: null, span: 'all', now });
  assert.equal(isSignupFunnel(real), true);
  assert.equal(isSignupFunnel({}), false);
  assert.equal(isSignupFunnel(null), false);
  assert.equal(isSignupFunnel({ total: 3, accounts: [], heatmap: [] }), false);
  assert.equal(isSignupFunnel({ ...real, steps: real.steps.slice(1) }), false);
});
