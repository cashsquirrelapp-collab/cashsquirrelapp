import test from 'node:test';
import assert from 'node:assert/strict';
import { PRO_MONTH_FLAT, proPricePartsForCharge, proPriceParts, PRO_PERIODS_ON_SALE } from '../shared/proPricing';
import { LICENCE_PRICES, LOCK_DAY, LOCK_FROM, SALES_NOTICE_FROM, LICENCE_SALE_LAST_DAY, addsRecords, keepsLine, licencePriceAt, lockStarted, salesAccess } from '../shared/salesSystem';
import { WEEK_TRIAL_FROM, inFreeTrial, trialEndsAt } from '../shared/trial';
import { entityTables } from '../shared/validation';

// The sales system (owner, 2027-01-03: shared/salesSystem.ts): ซื้อขาด for the website, Pro for LINE and เลขา, those who were here
// first keep LINE until the lock.
const bangkok = (ms: number) => new Date(ms + 7 * 3600_000).toISOString();

const NEW = new Date(WEEK_TRIAL_FROM).toISOString(), OLD = new Date(WEEK_TRIAL_FROM - 1).toISOString();
const LATER = WEEK_TRIAL_FROM + 400 * 86_400_000;

test('LINE and เลขา by the day the account was made: before 3 January 2027 until the lock, from then with a plan only', () => {
  assert.equal(bangkok(WEEK_TRIAL_FROM).slice(0, 16), '2027-01-03T00:00');
  assert.deepEqual([keepsLine(OLD), keepsLine(NEW), keepsLine(null), keepsLine(undefined), keepsLine('?')], [true, false, true, true, true]);
  const before = { licence: false, now: LOCK_FROM - 1, lock: true }, after = { ...before, now: LOCK_FROM };
  assert.deepEqual(salesAccess({ tier: 'free', createdAt: OLD, ...before }), { licence: false, add: true, assistant: true });
  assert.deepEqual(salesAccess({ tier: 'free', createdAt: OLD, ...after }), { licence: false, add: false, assistant: false });
  assert.deepEqual(salesAccess({ tier: 'free', createdAt: OLD, ...after, licence: true }), { licence: true, add: true, assistant: false });
  assert.deepEqual(salesAccess({ tier: 'free', createdAt: NEW, ...before }), { licence: false, add: true, assistant: false });
  // The server can switch the lock off.
  assert.deepEqual(salesAccess({ tier: 'free', createdAt: OLD, ...after, lock: false }), { licence: false, add: true, assistant: true });
  for (const tier of ['pro', 'plus'] as const) assert.equal(salesAccess({ tier, createdAt: NEW, now: LATER }).assistant, true, tier);
});

test('Pro is ฿169 a month with nothing added, and its amount is told apart from the older one with the fee', () => {
  assert.deepEqual({ ...PRO_MONTH_FLAT }, { price: 169, fee: 0, total: 169, months: 1 });
  assert.deepEqual(proPricePartsForCharge(1, 169), { price: 169, fee: 0, total: 169 });
  assert.deepEqual(proPricePartsForCharge(1, 188), { price: 169, fee: 19, total: 188 });
});

test('the days: the notice from 3 January, the lock on Monday 11 January 2027 at midnight, Bangkok', () => {
  assert.equal(bangkok(SALES_NOTICE_FROM).slice(0, 16), '2027-01-03T00:00');
  assert.equal(bangkok(LOCK_FROM).slice(0, 16), `${LOCK_DAY}T00:00`);
  assert.equal(new Date(LOCK_FROM + 7 * 3600_000).getUTCDay(), 1);
  assert.equal(bangkok(LOCK_FROM - 1).slice(0, 10), LICENCE_SALE_LAST_DAY);
  assert.deepEqual([lockStarted(LOCK_FROM - 1), lockStarted(LOCK_FROM)], [false, true]);
});

test('the prices of ซื้อขาด: ฿69 until 10 January, ฿99 after, nothing added; Pro ฿169 a month only', () => {
  assert.deepEqual([licencePriceAt(LOCK_FROM - 1).price, licencePriceAt(LOCK_FROM).price], [69, 99]);
  for (const { price, fee, total } of Object.values(LICENCE_PRICES)) assert.deepEqual([fee, total], [0, price]);
  assert.equal(proPriceParts('month', LOCK_FROM).price, 169);
  assert.deepEqual([...PRO_PERIODS_ON_SALE], ['month']);
});

test('from the lock an account that has paid nothing only reads and changes', () => {
  const at = (tier: 'free' | 'plus' | 'pro', licence: boolean, now: number) => salesAccess({ tier, createdAt: OLD, licence, now, lock: true });
  assert.equal(at('free', false, LOCK_FROM - 1).add, true);
  assert.equal(at('free', false, LOCK_FROM).add, false);
  assert.equal(at('free', true, LOCK_FROM).add, true);
  for (const tier of ['pro', 'plus'] as const) assert.equal(at(tier, false, LOCK_FROM).add, true, tier);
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
