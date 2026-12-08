import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminCostGetter, anthropicSpendReader, cachedProviderSpend, centsToMicro, clearProviderSpendCache, loadProviderSpend, spendBetween, spendByBangkokDay, type CostGet } from '../backend/src/services/anthropicCost.js';
import { balanceAfterTopUp, blendProviderSpend, reportEnd, topUpNote, topUpsOf } from '../backend/src/services/aiCredit.js';
import { loadRealAi } from '../backend/src/handlers/admin-profit-live.js';

// The real AI cost (owner, 2026-12-08: "ไปดึงข้อมูลที่เราต้องจ่ายค่า AI มาเอามาเลย ... ไม่ต้องมาให้กูกรอกเอง"): Anthropic's own
// cost report, the hours after it from the app's count, and top-ups that count down from the amount added. No network.

const H = 3_600_000;
const row = (iso: string, cents: string) => ({ starting_at: iso, ending_at: new Date(Date.parse(iso) + H).toISOString(), cost: { amount: cents, currency: 'USD' } });

test('cents with six decimals become millionths of a dollar', () => {
  assert.equal(centsToMicro('41280.000000'), 412_800_000);
  assert.equal(centsToMicro('0.123456'), 1235);
  assert.equal(centsToMicro(null), 0);
  assert.equal(centsToMicro('not a number'), 0);
});

test('the report is read by the hour, 31 days a request, following next_page', async () => {
  const asked: Record<string, string | number>[] = [];
  const get: CostGet = async query => {
    asked.push({ ...query });
    if (!query.page && String(query.starting_at).startsWith('2026-10-01')) {
      return { data: [row('2026-10-01T00:00:00.000Z', '100.000000'), row('2026-10-01T00:00:00.000Z', '50.000000')], has_more: true, next_page: 'p2', data_refreshed_at: '2026-11-20T06:00:00Z' };
    }
    if (query.page === 'p2') return { data: [row('2026-10-02T05:00:00.000Z', '25.000000'), { ...row('2026-10-02T06:00:00.000Z', '999'), cost: { amount: '999', currency: 'EUR' } }], has_more: false, next_page: null, data_refreshed_at: '2026-11-20T08:00:00Z' };
    return { data: [row('2026-11-05T10:00:00.000Z', '10.000000')], has_more: false, next_page: null, data_refreshed_at: '2026-11-20T04:00:00Z' };
  };
  const spend = await loadProviderSpend(get, new Date('2026-10-01T00:20:00Z'), new Date('2026-11-20T09:30:00Z'));
  assert.deepEqual(asked.map(query => [query.starting_at, query.ending_at, query.page ?? null]), [
    ['2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', null],
    ['2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', 'p2'],
    ['2026-11-01T00:00:00.000Z', '2026-11-20T09:00:00.000Z', null],
  ]);
  assert.equal(asked[0].time_bucket_width, '1h');
  assert.equal(asked[0].limit, 1000);
  assert.equal(spend.hours.get(Date.parse('2026-10-01T00:00:00Z')), 1_500_000, 'two rows in one hour add up');
  assert.equal(spend.hours.size, 3, 'a row in another currency is left out');
  assert.equal(spend.refreshedAt, '2026-11-20T04:00:00Z', 'the earliest refresh time: complete everywhere up to it');
  assert.equal(spendBetween(spend, new Date('2026-10-02T05:30:00Z'), new Date('2026-11-06T00:00:00Z')), 250_000 + 100_000);
  assert.deepEqual([...spendByBangkokDay(spend)], [['2026-10-01', 1_500_000], ['2026-10-02', 250_000], ['2026-11-05', 100_000]]);
});

test('the admin key stays on the server: none means no reader, and the request carries the beta header', async () => {
  assert.equal(anthropicSpendReader({}), null);
  assert.equal(anthropicSpendReader({ ANTHROPIC_ADMIN_KEY: '   ' }), null);
  assert.equal(typeof anthropicSpendReader({ ANTHROPIC_ADMIN_KEY: 'test-admin-key' }), 'function');
  const seen: { url: string; headers: Headers }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input instanceof Request ? input.url : input), headers: new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)) });
    return new Response(JSON.stringify({ data: [], has_more: false, next_page: null, data_refreshed_at: null }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  await adminCostGetter('test-admin-key', fetchImpl)({ starting_at: '2026-12-01T00:00:00.000Z', ending_at: '2026-12-02T00:00:00.000Z', time_bucket_width: '1h' });
  assert.equal(seen.length, 1);
  const url = new URL(seen[0].url);
  assert.equal(url.pathname, '/v1/organizations/analytics/cost');
  assert.equal(url.searchParams.get('time_bucket_width'), '1h');
  assert.equal(seen[0].headers.get('anthropic-beta'), 'analytics-usage-cost-2026-08-24');
  assert.equal(seen[0].headers.get('x-api-key'), 'test-admin-key');
});

test('the same window is read once in ten minutes; a failed read is not kept', async () => {
  clearProviderSpendCache();
  let calls = 0;
  const get: CostGet = async () => { calls++; return { data: [], has_more: false, next_page: null, data_refreshed_at: '2026-12-08T00:00:00Z' }; };
  const from = new Date('2026-12-01T00:00:00Z');
  const to = new Date('2026-12-08T05:00:00Z');
  await cachedProviderSpend('k', from, to, 1_000, get);
  await cachedProviderSpend('k', from, to, 1_000 + 9 * 60_000, get);
  assert.equal(calls, 1);
  await cachedProviderSpend('k', from, to, 1_000 + 11 * 60_000, get);
  assert.equal(calls, 2);
  clearProviderSpendCache();
  const failing: CostGet = async () => { calls++; throw new Error('down'); };
  await assert.rejects(cachedProviderSpend('k', from, to, 5_000, failing));
  await new Promise(resolve => setImmediate(resolve));
  await cachedProviderSpend('k', from, to, 5_000, get);
  assert.equal(calls, 4, 'the failure was dropped and the next read asked again');
  clearProviderSpendCache();
});

test('a top-up adds to what is left now; the rounds are listed newest first', () => {
  assert.equal(balanceAfterTopUp(899_000_000, 100), 999);
  assert.equal(balanceAfterTopUp(-3_000_000, 50), 50, 'an overdrawn estimate never lowers the new balance');
  assert.equal(balanceAfterTopUp(null, 900), 900, 'the first top-up is the balance');
  assert.equal(topUpNote(900), 'topup:900.0000');
  const rows = [
    { provider: 'anthropic' as const, balance_usd: '999.0000', recorded_at: '2026-12-08T03:00:00Z', note: 'topup:100.0000' },
    { provider: 'anthropic' as const, balance_usd: '950.0000', recorded_at: '2026-12-01T03:00:00Z', note: 'แก้ยอดตามหน้า console' },
    { provider: 'anthropic' as const, balance_usd: '900.0000', recorded_at: '2026-11-20T03:00:00Z', note: 'topup:900.0000' },
    { provider: 'google' as const, balance_usd: '20.0000', recorded_at: '2026-12-02T03:00:00Z', note: 'topup:20.0000' },
  ];
  assert.deepEqual(topUpsOf(rows, 'anthropic'), [
    { at: '2026-12-08T03:00:00Z', addedMicro: 100_000_000, balanceMicro: 999_000_000 },
    { at: '2026-11-20T03:00:00Z', addedMicro: 900_000_000, balanceMicro: 900_000_000 },
  ]);
});

test('Anthropic’s figure up to where its data ends, the app’s count after it; reported days replace measured days', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const hours = new Map<number, number>([
    [Date.parse('2026-12-06T02:00:00Z'), 4_000_000], // before the top-up: not counted
    [Date.parse('2026-12-07T01:00:00Z'), 3_000_000],
    [Date.parse('2026-12-07T20:00:00Z'), 2_000_000], // 03:00 on 8 Dec in Bangkok
  ]);
  const provider = { hours, refreshedAt: '2026-12-08T00:00:00Z' };
  const blended = blendProviderSpend({
    provider, now, since: new Date('2026-12-07T00:30:00Z'), gapMicro: 1_500_000, appSameWindowMicro: 4_200_000,
    measuredDays: [{ day: '2026-12-07', usdMicro: 1_000_000, requests: 9 }, { day: '2026-12-08', usdMicro: 1_500_000, requests: 4 }],
  });
  assert.equal(blended.spentSinceMicro, 3_000_000 + 2_000_000 + 1_500_000);
  assert.deepEqual(blended.source, { kind: 'provider', through: '2026-12-08T00:00:00.000Z', gapMicro: 1_500_000, appSameWindowMicro: 4_200_000 });
  const days = Object.fromEntries(blended.days.map(day => [day.day, day]));
  assert.deepEqual(days['2026-12-07'], { day: '2026-12-07', usdMicro: 3_000_000, requests: 9 }, 'a whole reported day replaces the app’s');
  assert.deepEqual(days['2026-12-06'], { day: '2026-12-06', usdMicro: 4_000_000, requests: 0 });
  assert.equal(days['2026-12-08'].usdMicro, 1_500_000, 'the day the report reaches into stays measured');
  assert.equal(reportEnd({ hours: new Map(), refreshedAt: '2027-01-01T00:00:00Z' }, now)?.toISOString(), now.toISOString(), 'never later than now');
  assert.equal(reportEnd({ hours: new Map(), refreshedAt: null }, now), null);
  const none = blendProviderSpend({ provider, now, since: null, gapMicro: 9, appSameWindowMicro: null, measuredDays: [] });
  assert.equal(none.spentSinceMicro, null, 'no balance recorded yet: nothing to count down from');
});

test('the profit page’s real AI cost: the month’s report against the app’s count over the same hours', async () => {
  const db = {
    rpc: async (name: string, args: { p_from: string; p_to: string }) => {
      assert.equal(name, 'cashflow_admin_ai_provider_spend');
      assert.equal(args.p_from, '2026-11-30T17:00:00.000Z');
      assert.equal(args.p_to, '2026-12-07T00:00:00.000Z');
      return { data: [{ provider: 'anthropic', day: '2026-12-01', usd: '10.000000', requests: 5 }, { provider: 'google', day: '2026-12-01', usd: '3.000000', requests: 9 }], error: null };
    },
  } as never;
  const now = new Date('2026-12-08T10:00:00Z');
  const read = async (from: Date, to: Date) => {
    assert.equal(from.toISOString(), '2026-11-30T17:00:00.000Z');
    assert.equal(to.toISOString(), now.toISOString());
    return { hours: new Map([[Date.parse('2026-12-01T03:00:00Z'), 12_500_000], [Date.parse('2026-12-07T05:00:00Z'), 9_000_000]]), refreshedAt: '2026-12-07T00:00:00Z' };
  };
  assert.deepEqual(await loadRealAi(db, '2026-12', now, read), { kind: 'provider', through: '2026-12-07T00:00:00.000Z', reportedMicro: 12_500_000, appMicro: 10_000_000, differenceMicro: 2_500_000 });
  assert.deepEqual(await loadRealAi(db, '2026-12', now, null), { kind: 'app', reason: 'no_key' });
  assert.deepEqual(await loadRealAi(db, '2026-12', now, async () => { throw new Error('down'); }), { kind: 'app', reason: 'failed' });
  assert.deepEqual(await loadRealAi(db, '2026-12', now, async () => ({ hours: new Map(), refreshedAt: null })), { kind: 'provider', through: null, reportedMicro: 0, appMicro: 0, differenceMicro: 0 });
});
