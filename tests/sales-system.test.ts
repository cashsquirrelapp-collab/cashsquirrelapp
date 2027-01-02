import test from 'node:test';
import assert from 'node:assert/strict';
import { netAfterCardFee, proPriceParts, PRO_PERIODS_ON_SALE } from '../shared/proPricing';
import { LICENCE_PRICES, LOCK_DAY, LOCK_FROM, SALES_NOTICE_FROM, LICENCE_SALE_LAST_DAY, addsRecords, licencePriceAt, lockStarted, salesAccess } from '../shared/salesSystem';
import { WEEK_TRIAL_FROM, inFreeTrial, trialEndsAt } from '../shared/trial';
import { entityTables } from '../shared/validation';

// The sales system (owner, 2027-01-02: shared/salesSystem.ts).
const bangkok = (ms: number) => new Date(ms + 7 * 3600_000).toISOString();

test('the days: a week of notice from Monday 4 January, the lock on Monday 11 January 2027 at midnight, Bangkok', () => {
  assert.equal(bangkok(SALES_NOTICE_FROM).slice(0, 16), '2027-01-04T00:00');
  assert.equal(bangkok(LOCK_FROM).slice(0, 16), `${LOCK_DAY}T00:00`);
  assert.equal(new Date(LOCK_FROM + 7 * 3600_000).getUTCDay(), 1);
  assert.equal(LOCK_FROM - SALES_NOTICE_FROM, 7 * 86_400_000);
  assert.equal(bangkok(LOCK_FROM - 1).slice(0, 10), LICENCE_SALE_LAST_DAY);
  assert.deepEqual([lockStarted(LOCK_FROM - 1), lockStarted(LOCK_FROM)], [false, true]);
});

test('the prices: ฿69 until 10 January, ฿99 after, each the lowest whole baht that leaves it after the card fee; Pro ฿169 a month only', () => {
  assert.deepEqual([licencePriceAt(LOCK_FROM - 1).price, licencePriceAt(LOCK_FROM).price], [69, 99]);
  for (const { price, fee, total } of Object.values(LICENCE_PRICES)) {
    assert.equal(price + fee, total);
    assert.ok(netAfterCardFee(total) >= price, `฿${total} leaves ฿${price}`);
    assert.ok(netAfterCardFee(total - 1) < price, `฿${total - 1} would not`);
  }
  assert.deepEqual(proPriceParts('month', LOCK_FROM), { price: 169, fee: 19, total: 188 });
  assert.deepEqual([...PRO_PERIODS_ON_SALE], ['month']);
});

test('who may do what: nobody is stopped before the lock; after it, ซื้อขาด adds, Pro adds and has LINE and เลขา, the rest only read and change', () => {
  const before = LOCK_FROM - 1, after = LOCK_FROM;
  assert.deepEqual(salesAccess({ tier: 'free', licence: false, now: before }), { licence: false, add: true, assistant: true });
  assert.deepEqual(salesAccess({ tier: 'free', licence: false, now: after }), { licence: false, add: false, assistant: false });
  assert.deepEqual(salesAccess({ tier: 'free', licence: true, now: after }), { licence: true, add: true, assistant: false });
  for (const tier of ['pro', 'plus'] as const) assert.deepEqual(salesAccess({ tier, licence: true, now: after }), { licence: true, add: true, assistant: true });
  // The trial counts as Pro; the server can switch the lock off.
  assert.deepEqual(salesAccess({ tier: 'pro', licence: false, now: after }), { licence: false, add: true, assistant: true });
  assert.deepEqual(salesAccess({ tier: 'free', licence: false, now: after, lock: false }), { licence: false, add: true, assistant: true });
});

test('what the lock refuses: a new job, expense, goal or document; never an edit, a deletion or a setting', () => {
  for (const table of ['cashflow_jobs', 'cashflow_expenses', 'cashflow_goals', 'cashflow_invoices']) {
    assert.equal(addsRecords([{ table, op: 'set', version: null }]), true, table);
    assert.equal(addsRecords([{ table, op: 'set', version: 3 }, { table, op: 'delete', version: 1 }]), false, table);
  }
  assert.equal(addsRecords([{ table: 'cashflow_documents', op: 'set', version: null }]), false);
  assert.ok(['cashflow_jobs', 'cashflow_expenses', 'cashflow_goals', 'cashflow_invoices'].every(table => (entityTables as readonly string[]).includes(table)));
});

test('a new account has a week of Pro, whichever way it came', () => {
  const made = new Date(WEEK_TRIAL_FROM + 3600_000).toISOString();
  assert.equal(trialEndsAt(made)!.getTime() - Date.parse(made), 7 * 86_400_000);
  assert.deepEqual([inFreeTrial(made, Date.parse(made) + 6 * 86_400_000), inFreeTrial(made, Date.parse(made) + 8 * 86_400_000)], [true, false]);
});
