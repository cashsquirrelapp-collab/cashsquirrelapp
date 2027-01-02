import test from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import { createMissingPrices, paymentReadiness } from '../backend/src/services/paymentReadiness';
import { PREPAID_OFFER, licenceProductId, plusProductId, prepaidLookup, validPrepaidPrice } from '../backend/src/services/prepaidPlans';
import { recurringLookup, recurringProductId, validRecurringPrice } from '../backend/src/services/cardPlans';
import { PRO_MONTH_REGULAR_FROM } from '../shared/proPricing';
import { LOCK_FROM } from '../shared/salesSystem';

// The admin page's payment check (owner, 2026-10-27: card and PromptPay QR, at the new price). It must say "ready" only
// when checkout itself would sell: the same price checks, the same payment method rule, and the webhook that turns a
// card payment into Pro. A fake Stripe: no network, no key.

process.env.APP_URL = 'https://kraroktunngern.cashsquirrelapp.workers.dev';
process.env.KRAROK_PREPAID_ENABLED = 'true';
process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_fake_publishable';
delete process.env.KRAROK_PAYMENT_CONFIGURATION;
// Plus is not sold since 2 Jan 2570; what its members still renew is checked below, where it is switched on.
process.env.KRAROK_PLUS_ENABLED = 'false';
// ซื้อขาด is kept for later (owner, 2027-01-03): its prices are checked where it is switched on, as here; the last test has it off, as live.
process.env.KRAROK_LICENCE_ENABLED = 'on';

const NOW = Date.parse('2026-10-27T05:00:00Z');
const DEC = PRO_MONTH_REGULAR_FROM;
const APP_HOOK = 'https://kraroktunngern.cashsquirrelapp.workers.dev/api/stripe-webhook';

const oneTime = (amount: number, lookup = prepaidLookup('month', NOW)): Stripe.Price => ({
  id: `price_${lookup}_${amount}`, object: 'price', active: true, livemode: false, type: 'one_time', recurring: null, currency: 'thb', unit_amount: amount * 100,
  billing_scheme: 'per_unit', lookup_key: lookup, product: 'prod_prepaid', custom_unit_amount: null, transform_quantity: null, tax_behavior: 'unspecified',
  metadata: { offer_version: PREPAID_OFFER, period: 'month', months: '1' },
} as unknown as Stripe.Price);
const recurring = (amount: number, lookup = recurringLookup('month', NOW)): Stripe.Price => ({
  id: `price_${lookup}_${amount}`, object: 'price', active: true, livemode: false, type: 'recurring', currency: 'thb', unit_amount: amount * 100,
  billing_scheme: 'per_unit', lookup_key: lookup, product: recurringProductId(), custom_unit_amount: null, transform_quantity: null, tax_behavior: 'unspecified',
  recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed', trial_period_days: null }, metadata: { offer: 'card' },
} as unknown as Stripe.Price);
// ซื้อขาด (owner, 2027-01-02): the sale's price, and the regular one sold from 11 Jan 2570.
const web = (amount: number, at: number): Stripe.Price => ({ ...oneTime(amount, prepaidLookup('once', at, 'web')), product: licenceProductId(),
  metadata: { offer_version: PREPAID_OFFER, period: 'once', months: '1200', tier: 'web' } } as unknown as Stripe.Price);
const webs = () => [web(83, NOW), web(115, LOCK_FROM)];
const todays = () => [oneTime(177), recurring(177), ...webs()];
const decembers = () => [oneTime(188, prepaidLookup('month', DEC)), recurring(188, recurringLookup('month', DEC))];

// Pro's month at ฿169 with nothing added (owner, 2027-01-03), under its own keys.
const JAN = Date.parse('2027-01-03T05:00:00Z');
const flats = () => [oneTime(169, prepaidLookup('month', JAN, 'pro', true)), recurring(169, recurringLookup('month', JAN, 'pro', true))];

const on = { available: true, display_preference: { overridable: true, preference: 'on', value: 'on' } };
const off = { available: true, display_preference: { overridable: true, preference: 'off', value: 'off' } };
const methods = (over: Record<string, unknown> = {}) => ({ id: 'pmc_default', object: 'payment_method_configuration', active: true, is_default: true, livemode: false,
  card: on, promptpay: on, apple_pay: on, google_pay: on, link: off, alipay: off, ...over } as unknown as Stripe.PaymentMethodConfiguration);
const hook = (url = APP_HOOK, events: string[] = ['*'], status = 'enabled') => ({ id: `we_${url.length}`, object: 'webhook_endpoint', url, enabled_events: events, status, livemode: false } as unknown as Stripe.WebhookEndpoint);

const at0 = (catalog: Stripe.Price[], lookup: string) => catalog.find(price => price.lookup_key === lookup)!;
type Part = 'prices' | 'create' | 'methods' | 'webhooks';
function fakeStripe({ catalog = [] as Stripe.Price[], configs = [methods()], endpoints = [hook()], deny = [] as Part[] } = {}) {
  const created: Stripe.PriceCreateParams[] = [];
  const keys: string[] = [];
  const refuse = (part: Part) => {
    if (deny.includes(part)) throw Object.assign(new Error('The provided key rk_test_abc… does not have the required permissions'), { statusCode: 403, type: 'StripePermissionError' });
  };
  const stripe = {
    prices: {
      list: async (params: Stripe.PriceListParams) => { refuse('prices'); return { data: catalog.filter(price => price.active && params.lookup_keys?.includes(price.lookup_key!)) }; },
      create: async (params: Stripe.PriceCreateParams, options: Stripe.RequestOptions) => {
        refuse('create');
        created.push(params); keys.push(options.idempotencyKey!);
        // transfer_lookup_key: the key moves to the new price.
        for (const price of catalog) if (price.lookup_key === params.lookup_key) (price as { lookup_key: string | null }).lookup_key = null;
        const price = { id: `price_new_${created.length}`, object: 'price', active: true, livemode: false, type: params.recurring ? 'recurring' : 'one_time',
          recurring: params.recurring ? { ...params.recurring, trial_period_days: null } : null, currency: params.currency, unit_amount: params.unit_amount,
          billing_scheme: 'per_unit', lookup_key: params.lookup_key, product: params.product, custom_unit_amount: null, transform_quantity: null,
          tax_behavior: 'unspecified', metadata: params.metadata } as unknown as Stripe.Price;
        catalog.push(price);
        return price;
      },
    },
    paymentMethodConfigurations: { list: async () => { refuse('methods'); return { data: configs }; } },
    webhookEndpoints: { list: async () => { refuse('webhooks'); return { data: endpoints }; } },
  } as unknown as Stripe;
  return { stripe, created, keys, catalog };
}

test('ready: today\'s ฿177 prices, card and PromptPay on, the webhook reaching this app; 1 Dec\'s ฿188 prices too', async () => {
  const { stripe } = fakeStripe({ catalog: [...todays(), ...decembers()] });
  const result = await paymentReadiness(stripe, false, NOW);
  assert.equal(result.status, 'ready');
  assert.equal(result.nextPriceReady, true);
  assert.equal(result.creatable, 0);
  assert.deepEqual([result.server.state, result.methods.state, result.prices.state, result.webhook.state], ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(result.prices.items.map(item => [item.kind, item.from, item.later, item.expected, item.current, item.state]), [
    ['one_time', '2026-11-16', false, 177, 177, 'ok'], ['recurring', '2026-11-16', false, 177, 177, 'ok'],
    ['one_time', '2026-11-16', true, 188, 188, 'ok'], ['recurring', '2026-11-16', true, 188, 188, 'ok'],
    ['one_time', '2026-10-27', false, 83, 83, 'ok'], ['one_time', '2027-01-11', true, 115, 115, 'ok'],
  ]);
  assert.deepEqual(result.webhook.missingEvents, []);
  // Only what is on sale is checked: no Plus.
  assert.ok(result.prices.items.every(item => (item.tier === 'pro' ? item.period === 'month' : item.tier === 'web' && item.period === 'once')));
  // Nothing secret in the answer.
  assert.doesNotMatch(JSON.stringify(result), /(sk|rk|pk)_(test|live)_/);
});

test('ready today without 1 Dec\'s prices: it says so, and they can be made now', async () => {
  const { stripe } = fakeStripe({ catalog: todays() });
  const result = await paymentReadiness(stripe, false, NOW);
  assert.equal(result.status, 'ready');
  assert.equal(result.nextPriceReady, false);
  assert.equal(result.creatable, 2);
  assert.deepEqual(result.prices.items.filter(item => item.later).map(item => [item.tier, item.state, item.current, item.creatable]), [['pro', 'missing', null, true], ['pro', 'missing', null, true], ['web', 'ok', 115, false]]);
});

test('the old ฿159 prices stop payment; the owner\'s button makes exactly the prices checkout sells, once', async () => {
  const fake = fakeStripe({ catalog: [oneTime(159), recurring(159)] });
  const before = await paymentReadiness(fake.stripe, false, NOW);
  assert.equal(before.status, 'blocked');
  assert.equal(before.prices.state, 'problem');
  assert.deepEqual(before.prices.items.map(item => [item.state, item.current, item.expected, item.creatable]), [
    ['wrong', 159, 177, true], ['wrong', 159, 177, true], ['missing', null, 188, true], ['missing', null, 188, true],
    ['missing', null, 83, true], ['missing', null, 115, true],
  ]);
  assert.equal(before.creatable, 6);

  assert.equal(await createMissingPrices(fake.stripe, false, NOW), 6);
  assert.deepEqual(fake.created.map(params => [params.lookup_key, params.unit_amount, params.transfer_lookup_key]), [
    [prepaidLookup('month', NOW), 17700, true], [recurringLookup('month', NOW), 17700, true],
    [prepaidLookup('month', DEC), 18800, true], [recurringLookup('month', DEC), 18800, true],
    [prepaidLookup('once', NOW, 'web'), 8300, true], [prepaidLookup('once', LOCK_FROM, 'web'), 11500, true],
  ]);
  assert.ok(fake.keys.every(key => key.startsWith('krarok-price:test:')) && new Set(fake.keys).size === 6);
  // ซื้อขาด never renews; each of its two prices is taken on its own days only, and never as Pro's.
  assert.deepEqual(fake.created.filter(params => params.recurring).map(params => [params.recurring!.interval, params.recurring!.interval_count]), [['month', 1], ['month', 1]]);
  const [sale, regular] = [at0(fake.catalog, prepaidLookup('once', NOW, 'web')), at0(fake.catalog, prepaidLookup('once', LOCK_FROM, 'web'))];
  assert.deepEqual([NOW, LOCK_FROM - 1, LOCK_FROM].map(at => [validPrepaidPrice(sale, 'once', false, at, 'web'), validPrepaidPrice(regular, 'once', false, at, 'web')]),
    [[true, false], [true, false], [false, true]]);
  assert.equal(validPrepaidPrice(sale, 'month', false, NOW), false);
  // Each new price passes checkout's own check for its day.
  const at = (lookup: string) => fake.catalog.find(price => price.lookup_key === lookup)!;
  assert.equal(validPrepaidPrice(at(prepaidLookup('month', NOW)), 'month', false, NOW), true);
  assert.equal(validRecurringPrice(at(recurringLookup('month', NOW)), 'month', false, NOW), true);
  assert.equal(validPrepaidPrice(at(prepaidLookup('month', DEC)), 'month', false, DEC), true);
  assert.equal(validRecurringPrice(at(recurringLookup('month', DEC)), 'month', false, DEC), true);

  const after = await paymentReadiness(fake.stripe, false, NOW);
  assert.equal(after.status, 'ready');
  assert.equal(after.nextPriceReady, true);
  assert.equal(await createMissingPrices(fake.stripe, false, NOW), 0, 'pressed again: nothing new');
  assert.equal(fake.created.length, 6);
});

test('PromptPay off, or another payment type on, stops payment as checkout would', async () => {
  const promptpayOff = await paymentReadiness(fakeStripe({ catalog: todays(), configs: [methods({ promptpay: off })] }).stripe, false, NOW);
  assert.equal(promptpayOff.status, 'blocked');
  assert.deepEqual([promptpayOff.methods.state, promptpayOff.methods.card, promptpayOff.methods.promptpay], ['problem', true, false]);
  const extra = await paymentReadiness(fakeStripe({ catalog: todays(), configs: [methods({ link: on })] }).stripe, false, NOW);
  assert.equal(extra.status, 'blocked');
  assert.deepEqual(extra.methods.extra, ['link']);
  const none = await paymentReadiness(fakeStripe({ catalog: todays(), configs: [] }).stripe, false, NOW);
  assert.equal(none.methods.state, 'problem');
});

test('a webhook only at the old address: a card payment would never turn into Pro', async () => {
  const old = await paymentReadiness(fakeStripe({ catalog: todays(), endpoints: [hook('https://cash-squirrel.vercel.app/api/stripe-webhook')] }).stripe, false, NOW);
  assert.equal(old.status, 'blocked');
  assert.equal(old.webhook.state, 'problem');
  assert.deepEqual(old.webhook.otherHosts, ['cash-squirrel.vercel.app']);
  const few = await paymentReadiness(fakeStripe({ catalog: todays(), endpoints: [hook(APP_HOOK, ['payment_intent.succeeded'])] }).stripe, false, NOW);
  assert.equal(few.webhook.state, 'problem');
  assert.ok(few.webhook.missingEvents.includes('checkout.session.completed'));
  const disabled = await paymentReadiness(fakeStripe({ catalog: todays(), endpoints: [hook(APP_HOOK, ['*'], 'disabled')] }).stripe, false, NOW);
  assert.equal(disabled.webhook.state, 'problem');
  // Every payment event sent, a refund event not: payment works, the missing event is still listed.
  const noRefunds = await paymentReadiness(fakeStripe({ catalog: todays(), endpoints: [hook(APP_HOOK, ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'payment_intent.succeeded', 'invoice.paid'])] }).stripe, false, NOW);
  assert.equal(noRefunds.webhook.state, 'ok');
  assert.ok(noRefunds.webhook.missingEvents.includes('charge.refunded'));
});

test('a key that may not read a part: that part is unknown, with the permission to add, never a guess', async () => {
  const hooks = await paymentReadiness(fakeStripe({ catalog: todays(), deny: ['webhooks'] }).stripe, false, NOW);
  assert.equal(hooks.status, 'unknown');
  assert.deepEqual([hooks.webhook.state, hooks.webhook.permission], ['unknown', 'Webhook Endpoints: Read']);
  const prices = await paymentReadiness(fakeStripe({ deny: ['prices'] }).stripe, false, NOW);
  assert.deepEqual([prices.prices.state, prices.prices.permission, prices.nextPriceReady], ['unknown', 'Prices: Read', false]);
  const configs = await paymentReadiness(fakeStripe({ catalog: todays(), deny: ['methods'] }).stripe, false, NOW);
  assert.deepEqual([configs.methods.state, configs.methods.permission], ['unknown', 'Payment Method Configurations: Read']);
  // A known problem outweighs an unknown part.
  const both = await paymentReadiness(fakeStripe({ catalog: [oneTime(159)], deny: ['webhooks'] }).stripe, false, NOW);
  assert.equal(both.status, 'blocked');
  // The button without Prices: Write says so instead of failing silently.
  await assert.rejects(createMissingPrices(fakeStripe({ catalog: [oneTime(159), recurring(159)], deny: ['create'] }).stripe, false, NOW),
    (error: { status?: number; code?: string }) => error.status === 403 && error.code === 'stripe_permission');
});

test('the server switch and the publishable key are part of it', async () => {
  try {
    process.env.KRAROK_PREPAID_ENABLED = 'false';
    const off = await paymentReadiness(fakeStripe({ catalog: todays() }).stripe, false, NOW);
    assert.deepEqual([off.status, off.server.state, off.server.prepaid], ['blocked', 'problem', false]);
    process.env.KRAROK_PREPAID_ENABLED = 'true';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_live_wrong_mode';
    const mode = await paymentReadiness(fakeStripe({ catalog: todays() }).stripe, false, NOW);
    assert.deepEqual([mode.status, mode.server.publishableKey], ['blocked', false]);
  } finally {
    process.env.KRAROK_PREPAID_ENABLED = 'true';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_fake_publishable';
  }
});

test('from 11 Jan 2570 only the regular prices matter', async () => {
  const later = LOCK_FROM + 3600_000;
  const result = await paymentReadiness(fakeStripe({ catalog: [...flats(), web(115, later)] }).stripe, false, later, true);
  assert.equal(result.status, 'ready');
  assert.equal(result.nextPriceReady, null);
  assert.deepEqual(result.prices.items.map(item => [item.from, item.later, item.expected]), [['2027-01-11', false, 169], ['2027-01-11', false, 169], ['2027-01-11', false, 115]]);
  const missing = await paymentReadiness(fakeStripe({ catalog: todays() }).stripe, false, later);
  assert.equal(missing.status, 'blocked');
});

test('Plus: its prices for a month, 3 months and a year are checked too; the button makes Plus\'s product, then the prices, once', async () => {
  process.env.KRAROK_PLUS_ENABLED = 'on';
  try {
    const fake = fakeStripe({ catalog: [...todays(), ...decembers()] });
    const products: string[] = [];
    let made = 0;
    (fake.stripe as unknown as { products: unknown }).products = {
      retrieve: async (id: string) => { if (!products.includes(id)) throw Object.assign(new Error('No such product'), { statusCode: 404 }); return { id }; },
      create: async (params: { id: string }, options?: { idempotencyKey?: string }) => {
        // No idempotency key: a press after a refused one must really try again (the fixed id stops duplicates).
        assert.equal(options?.idempotencyKey, undefined);
        made += 1; products.push(params.id); return params;
      },
    };
    const before = await paymentReadiness(fake.stripe, false, NOW);
    assert.equal(before.status, 'blocked', 'Plus is on sale, so its missing prices stop it');
    assert.deepEqual(before.prices.items.filter(item => item.tier === 'plus').map(item => [item.kind, item.expected, item.state, item.creatable]),
      [['one_time', 115, 'missing', true], ['recurring', 115, 'missing', true], ['one_time', 292, 'missing', true], ['recurring', 292, 'missing', true],
        ['one_time', 938, 'missing', true], ['recurring', 938, 'missing', true]]);
    assert.equal(await createMissingPrices(fake.stripe, false, NOW), 6);
    assert.deepEqual([made, products], [1, [plusProductId()]]);
    const plusPrices = fake.created.filter(params => params.product === plusProductId());
    assert.deepEqual(plusPrices.map(params => [params.lookup_key, params.unit_amount, params.metadata?.tier]),
      [[prepaidLookup('month', NOW, 'plus'), 11500, 'plus'], [recurringLookup('month', NOW, 'plus'), 11500, 'plus'],
        [prepaidLookup('quarter', NOW, 'plus'), 29200, 'plus'], [recurringLookup('quarter', NOW, 'plus'), 29200, 'plus'],
        [prepaidLookup('year', NOW, 'plus'), 93800, 'plus'], [recurringLookup('year', NOW, 'plus'), 93800, 'plus']]);
    assert.equal(validPrepaidPrice(at0(fake.catalog, prepaidLookup('year', NOW, 'plus')), 'year', false, NOW, 'plus'), true);
    assert.equal(validRecurringPrice(at0(fake.catalog, recurringLookup('quarter', NOW, 'plus')), 'quarter', false, NOW, 'plus'), true);
    const at = (lookup: string) => fake.catalog.find(price => price.lookup_key === lookup)!;
    assert.equal(validPrepaidPrice(at(prepaidLookup('month', NOW, 'plus')), 'month', false, NOW, 'plus'), true);
    assert.equal(validRecurringPrice(at(recurringLookup('month', NOW, 'plus')), 'month', false, NOW, 'plus'), true);
    // A Plus price never passes as Pro's.
    assert.equal(validPrepaidPrice(at(prepaidLookup('month', NOW, 'plus')), 'month', false, NOW), false);
    const after = await paymentReadiness(fake.stripe, false, NOW);
    assert.equal(after.status, 'ready');
    assert.equal(await createMissingPrices(fake.stripe, false, NOW), 0, 'pressed again: nothing new');
    assert.equal(made, 1);
  } finally { process.env.KRAROK_PLUS_ENABLED = 'false'; }
});

test('Plus\'s product made by an earlier press: the button goes on to the prices', async () => {
  process.env.KRAROK_PLUS_ENABLED = 'on';
  try {
    const fake = fakeStripe({ catalog: [...todays(), ...decembers()] });
    (fake.stripe as unknown as { products: unknown }).products = {
      retrieve: async () => { throw Object.assign(new Error('No such product'), { statusCode: 404 }); },
      create: async () => { throw Object.assign(new Error('Product already exists'), { statusCode: 400, code: 'resource_already_exists' }); },
    };
    assert.equal(await createMissingPrices(fake.stripe, false, NOW), 6);
    // Still refused: the owner is told which permission, never Stripe's own message.
    const denied = fakeStripe({ catalog: [...todays(), ...decembers()] });
    (denied.stripe as unknown as { products: unknown }).products = {
      retrieve: async () => { throw Object.assign(new Error('No such product'), { statusCode: 404 }); },
      create: async () => { throw Object.assign(new Error('The provided key rk_live_abc does not have the required permissions'), { statusCode: 403, type: 'StripePermissionError' }); },
    };
    await assert.rejects(createMissingPrices(denied.stripe, false, NOW), (error: { status?: number; code?: string; message?: string }) =>
      error.status === 403 && error.code === 'stripe_permission' && !/rk_live/.test(error.message || ''));
    assert.equal(denied.created.length, 0, 'no Plus price is made before Plus\'s product exists');
    // Pro's 1 Dec prices are still made when Plus's product is refused.
    const proFirst = fakeStripe({ catalog: todays() });
    (proFirst.stripe as unknown as { products: unknown }).products = (denied.stripe as unknown as { products: unknown }).products;
    await assert.rejects(createMissingPrices(proFirst.stripe, false, NOW), (error: { code?: string }) => error.code === 'stripe_permission');
    assert.deepEqual(proFirst.created.map(params => [params.lookup_key, params.unit_amount]),
      [[prepaidLookup('month', DEC), 18800], [recurringLookup('month', DEC), 18800]]);
  } finally { process.env.KRAROK_PLUS_ENABLED = 'false'; }
});

test('Pro at ฿169: made by the button while ฿188 is still charged, and the only price that matters once the database charges it', async () => {
  delete process.env.KRAROK_LICENCE_ENABLED;
  try {
    const fake = fakeStripe({ catalog: decembers() });
    const before = await paymentReadiness(fake.stripe, false, JAN);
    assert.equal(before.status, 'ready', 'payment goes on at the older amount meanwhile');
    assert.equal(before.nextPriceReady, false);
    assert.deepEqual(before.prices.items.map(item => [item.kind, item.expected, item.later, item.state]), [
      ['one_time', 188, false, 'ok'], ['recurring', 188, false, 'ok'], ['one_time', 169, true, 'missing'], ['recurring', 169, true, 'missing']]);
    // The database changed first: nothing can be sold until the button is pressed, and the page says so.
    assert.equal((await paymentReadiness(fake.stripe, false, JAN, true)).status, 'blocked');
    assert.equal(await createMissingPrices(fake.stripe, false, JAN), 2);
    assert.deepEqual(fake.created.map(params => [params.lookup_key, params.unit_amount]), flats().map(price => [price.lookup_key, 16900]));
    assert.equal((await paymentReadiness(fake.stripe, false, JAN)).nextPriceReady, true);
    const after = await paymentReadiness(fake.stripe, false, JAN, true);
    assert.deepEqual([after.status, after.nextPriceReady, after.creatable], ['ready', null, 0]);
    assert.deepEqual(after.prices.items.map(item => [item.expected, item.later]), [[169, false], [169, false]]);
    // Neither price passes for the other.
    const [flat] = flats(), [fee] = decembers();
    assert.deepEqual([validPrepaidPrice(flat, 'month', false, JAN, 'pro', true), validPrepaidPrice(fee, 'month', false, JAN, 'pro', true), validPrepaidPrice(flat, 'month', false, JAN)], [true, false, false]);
    assert.equal(await createMissingPrices(fake.stripe, false, JAN, true), 0, 'pressed again: nothing new');
  } finally { process.env.KRAROK_LICENCE_ENABLED = 'on'; }
});
