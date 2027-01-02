import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { LICENCE_PRICES, LOCK_FROM } from '../shared/salesSystem';

// ซื้อขาด in the database (owner, 2027-01-02): database/web_licence_2027_01.sql, run by the owner, on top of the functions the
// live database has (tests/fixtures/paid-orders-live.sql).
const uid = '11111111-1111-4111-8111-111111111111';
const SQL = 'database/web_licence_2027_01.sql';
async function database(run = 1) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${uid}');
    create table subscriptions(user_id uuid primary key,stripe_customer_id text,stripe_subscription_id text,
      status text,plan text,current_period_end timestamptz,updated_at timestamptz default now());
    create table cashflow_account_pauses(user_id uuid primary key);
    create table cashflow_account_snapshot_rows(id int);
    create table cashflow_payment_events(event_id text primary key,created_at timestamptz);
    create table cashflow_payments(payment_id text primary key,user_id uuid,amount bigint,currency text,paid_at timestamptz,refunded boolean);`);
  for (const name of ['020_stripe_subscriptions.sql', '021_secure_stripe_billing_upgrade.sql', '022_fix_stripe_checkout_null_legacy.sql', '023_preserve_manual_subscription_entitlements.sql', '024_promptpay_qr_billing.sql'])
    await db.exec(await readFile(`database/migrations/${name}`, 'utf8'));
  for (const name of ['20261020144448_krarok_prepaid_plans.sql', '20261020165518_direct_promptpay.sql']) await db.exec(await readFile(`supabase/migrations/${name}`, 'utf8'));
  await db.exec(`alter table subscriptions add column if not exists pro_access_reset_at timestamptz; alter table subscriptions add column if not exists card_subscription_id text;
    create table cashflow_card_cycles(invoice_id text primary key,user_id uuid,order_id text,period_end timestamptz,refunded boolean default false);`);
  await db.exec(await readFile('tests/fixtures/paid-orders-live.sql', 'utf8'));
  for (let i = 0; i < run; i++) await db.exec(await readFile(SQL, 'utf8'));
  return db;
}
const one = async (db: PGlite, text: string, values: unknown[] = []) => (await db.query<any>(text, values)).rows[0];
const reserve = async (db: PGlite, id: string, tier: string, period: string, method = 'card') =>
  (await one(db, 'select cashflow_reserve_prepaid_checkout($1,$2,$3,$4,$5,false,$6) r', [uid, id, period, method, `price_${tier}`, tier])).r;
async function buy(db: PGlite, id: string, tier: 'web' | 'pro', period: string) {
  assert.equal((await reserve(db, id, tier, period)).result, 'reserved');
  await db.query(`select cashflow_bind_stripe_customer($1,$2,'cus1',false)`, [uid, id]);
  const order = await one(db, 'select * from cashflow_prepaid_orders where id=$1', [id]);
  await db.query(`select cashflow_prepare_prepaid_checkout($1,$2,'cus1',$3)`, [id, uid, JSON.stringify({ mode: 'payment', customer: 'cus1', client_reference_id: uid,
    metadata: { period, months: String(order.months), checkout_reservation_id: id, ...(tier === 'web' ? { tier } : {}) }, line_items: [{ price: `price_${tier}`, quantity: 1 }] })]);
  const pay = (refunded = false) => one(db, `select cashflow_fulfill_prepaid($1,$2,$3,'cus1',$4,false,$5,'thb',$6,$7,$8,$9) r`,
    [id, uid, `cs_${id}`, `pi_${id}`, Number(order.amount), period, order.months, order.paid, refunded]);
  order.paid = new Date().toISOString();
  return { order, pay };
}

test('the database charges the amounts on screen, and changes them at the same moment', async () => {
  const db = await database(2); // safe to run twice
  try {
    const at = async (ms: number) => Number((await one(db, 'select cashflow_web_licence_amount($1) a', [new Date(ms).toISOString()])).a);
    assert.equal(await at(LOCK_FROM - 1), LICENCE_PRICES.sale.total * 100);
    assert.equal(await at(LOCK_FROM), LICENCE_PRICES.regular.total * 100);
    // Nobody in a browser may call it.
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query('select cashflow_web_licence_amount(now())'), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});

test('ซื้อขาด: paid once, never a plan, and Pro can still be bought after it', async () => {
  const db = await database();
  try {
    const web = await buy(db, 'web1', 'web', 'once');
    assert.equal(web.order.months, 1200);
    assert.ok([8300, 11500].includes(Number(web.order.amount)));
    assert.equal((await web.pay()).r, 'paid');
    assert.equal((await web.pay()).r, 'duplicate');
    const after = await one(db, 'select status, plan, current_period_end, prepaid_entitled_until from subscriptions');
    assert.notEqual(after.status, 'active', 'ซื้อขาด is not a plan');
    assert.equal(after.current_period_end, null);
    assert.equal(after.prepaid_entitled_until, null);
    assert.equal((await reserve(db, 'web2', 'web', 'once')).result, 'licence_active');
    const pro = await buy(db, 'pro1', 'pro', 'month');
    assert.equal((await pro.pay()).r, 'paid');
    const member = await one(db, 'select status, plan, prepaid_entitled_until from subscriptions');
    assert.equal(member.status, 'active'); assert.equal(member.plan, 'pro_prepaid');
    assert.ok(Date.parse(member.prepaid_entitled_until) < Date.now() + 40 * 86400_000, 'a month, not a hundred years');
  } finally { await db.close(); }
});

test('a refunded ซื้อขาด is not a purchase, and can be bought again', async () => {
  const db = await database();
  try {
    const web = await buy(db, 'web1', 'web', 'once');
    await web.pay();
    assert.equal((await web.pay(true)).r, 'refunded');
    assert.equal((await reserve(db, 'web2', 'web', 'once')).result, 'reserved');
  } finally { await db.close(); }
});

test('no order of another amount, length or plan is accepted; plans already sold still are', async () => {
  const db = await database();
  try {
    for (const [tier, period] of [['web', 'month'], ['web', 'year'], ['pro', 'once'], ['plus', 'once'], ['other', 'once']]) await assert.rejects(reserve(db, 'x', tier, period), /invalid_plan/);
    const insert = (id: string, tier: string, period: string, months: number, amount: number) => db.query(
      `insert into cashflow_prepaid_orders(id,user_id,tier,period,months,amount,method,price_id,livemode,expires_at) values($1,$2,$3,$4,$5,$6,'card','p',false,now())`, [id, uid, tier, period, months, amount]);
    for (const [tier, period, months, amount] of [['web', 'once', 1200, 9900], ['web', 'once', 1, 8300], ['pro', 'once', 1200, 8300], ['web', 'month', 1, 8300]] as const)
      await assert.rejects(insert('bad', tier, period, months, amount), /amount_check/);
    for (const [index, [tier, period, months, amount]] of ([['pro', 'quarter', 3, 48900], ['pro', 'year', 12, 156200], ['plus', 'month', 1, 11500], ['plus', 'year', 12, 93800]] as const).entries())
      await insert(`old${index}`, tier, period, months, amount);
  } finally { await db.close(); }
});

// ฿169 with nothing added (owner, 2027-01-03): database/pro_month_169_2027_01.sql, run by the owner after the release.
test('a month of Pro is ฿188 until the owner runs the SQL, ฿169 from then, and an order made before is still paid at its own amount', async () => {
  const db = await database(0);
  try {
    const at = async () => Number((await one(db, 'select cashflow_pro_month_amount(now()) a')).a);
    assert.equal(await at(), 18800);
    const before = await buy(db, 'old', 'pro', 'month');
    const sql = await readFile('database/pro_month_169_2027_01.sql', 'utf8');
    await db.exec(sql); await db.exec(sql); // safe to run twice
    assert.equal(await at(), 16900);
    assert.equal((await before.pay()).r, 'paid');
    await db.exec(`update subscriptions set prepaid_entitled_until=now()-interval '1 day'`);
    const after = await buy(db, 'new', 'pro', 'month');
    assert.equal(Number(after.order.amount), 16900);
    assert.equal((await after.pay()).r, 'paid');
    await db.exec('set role anon');
    await assert.rejects(db.query('select cashflow_pro_month_amount(now())'), /permission denied/);
  } finally { await db.close(); }
});
