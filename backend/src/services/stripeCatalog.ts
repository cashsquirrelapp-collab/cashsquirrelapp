// The Stripe prices checkout sells, planned against what the Stripe catalog holds (owner, 2026-10-25): until 30 Nov 2569
// ฿177 / ฿895 / ฿1,562 (the customer pays the card fee), and from 1 Dec 2569 ฿188 a month (฿169 + the fee; ฿271 was planned
// before 2026-11-15) under its own lookup key, so checkout switches by itself at midnight. Plus (owner, 2026-11-15) is
// ฿115 a month (฿99 + the fee) on its own product (prepaidPlans.PLUS_PRODUCT_ID), which the create button makes first. Checkout only sells a price that matches the screen to the
// satang (validPrepaidPrice / validRecurringPrice). Used by scripts/stripe-reprice.ts (the owner's terminal) and by the
// admin page's payment check (services/paymentReadiness.ts). Planning reads only; creating is the caller's choice.
import type Stripe from 'stripe';
import { PLUS_PERIODS_PRICED, PRO_MONTH_REGULAR_FROM, PRO_PERIODS, type ProPeriod } from '../../../shared/proPricing.js';
import type { PaidTier } from '../../../shared/plans.js';
import { LICENCE_MONTHS, LICENCE_PERIOD, LICENCE_TIER, LOCK_FROM, licencePriceAt } from '../../../shared/salesSystem.js';
import { PREPAID_OFFER, licenceProductId, planPriceAt, plusProductId, prepaidLookup, validPrepaidPrice, type OrderPeriod, type OrderTier } from './prepaidPlans.js';
import { recurringLookup, recurringProductId, validRecurringPrice } from './cardPlans.js';

export type PriceKind = 'one_time' | 'recurring';
export interface PlannedPrice { kind: PriceKind; tier: OrderTier; period: OrderPeriod; lookupKey: string; from: string; at: number; currentAmount: number | null; newAmount: number; action: 'create' | 'ok' | 'missing'; params?: Stripe.PriceCreateParams }

export type PriceReader = { prices: { list(params: Stripe.PriceListParams): Promise<{ data: Stripe.Price[] }> } };
/** The moments whose prices Stripe must hold: the last moment of the promotion and the first of the regular price. */
export const PRICE_MOMENTS = [PRO_MONTH_REGULAR_FROM - 1, PRO_MONTH_REGULAR_FROM] as const;
/** The moments that still matter at `now`: both before 1 Dec 2569, only the regular price from then on. */
export const priceMomentsFrom = (now: number): readonly number[] => (now < PRO_MONTH_REGULAR_FROM ? PRICE_MOMENTS : [now]);
const lookupOf = (kind: PriceKind, period: ProPeriod, at: number, tier: PaidTier = 'pro', flat = false) => (kind === 'one_time' ? prepaidLookup(period, at, tier, flat) : recurringLookup(period, at, tier, flat));
/** The Bangkok date of a moment, "2026-12-01". */
const bangkokDay = (at: number) => new Date(at + 7 * 3600_000).toISOString().slice(0, 10);

function createParams(kind: PriceKind, period: ProPeriod, at: number, base: Stripe.Price, lookupKey: string, flat = false): Stripe.PriceCreateParams {
  const { months, total } = planPriceAt('pro', period, at, flat)!;
  const product = typeof base.product === 'string' ? base.product : base.product.id;
  return {
    product: kind === 'recurring' ? recurringProductId() : product,
    currency: 'thb', unit_amount: total * 100, lookup_key: lookupKey, transfer_lookup_key: true,
    nickname: `Krarok Pro ${period} ฿${total.toLocaleString('en-US')} (${flat ? 'no fee added' : 'card fee included'}, from ${bangkokDay(at)})`,
    metadata: kind === 'one_time' ? { ...base.metadata, offer_version: PREPAID_OFFER, period, months: String(months) } : { ...base.metadata },
    ...(base.tax_behavior && base.tax_behavior !== 'unspecified' ? { tax_behavior: base.tax_behavior } : {}),
    ...(kind === 'recurring' ? { recurring: months === 12 ? { interval: 'year', interval_count: 1, usage_type: 'licensed' } : { interval: 'month', interval_count: months, usage_type: 'licensed' } } : {}),
  };
}

/** Plus's price of a kind and period, made from nothing (no earlier Plus price to copy): on Plus's own product. */
function plusParams(kind: PriceKind, period: ProPeriod, lookupKey: string): Stripe.PriceCreateParams {
  const { months, total } = planPriceAt('plus', period)!;
  return {
    product: plusProductId(), currency: 'thb', unit_amount: total * 100, lookup_key: lookupKey, transfer_lookup_key: true,
    nickname: `Krarok Plus ${period} ฿${total.toLocaleString('en-US')} (card fee included)`,
    metadata: kind === 'one_time' ? { offer_version: PREPAID_OFFER, period, months: String(months), tier: 'plus' } : { tier: 'plus', period },
    ...(kind === 'recurring' ? { recurring: months === 12 ? { interval: 'year', interval_count: 1, usage_type: 'licensed' } : { interval: 'month', interval_count: months, usage_type: 'licensed' } } : {}),
  };
}

/** Plus's prices (one-time and auto-renewal) for every period it is sold for (a month, 3 months, a year since
 *  2026-12-04), checked and planned like Pro's. Changes nothing by itself. */
export async function planPlusPrices(stripe: PriceReader, livemode: boolean, now: number = Date.now(), periods: readonly ProPeriod[] = PLUS_PERIODS_PRICED): Promise<PlannedPrice[]> {
  const plan: PlannedPrice[] = [];
  for (const period of periods) for (const kind of ['one_time', 'recurring'] as const) {
    const lookupKey = lookupOf(kind, period, now, 'plus');
    const found = (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 2 })).data;
    const current = found[0];
    const row: PlannedPrice = { kind, tier: 'plus', period, lookupKey, from: bangkokDay(now), at: now,
      currentAmount: current ? (current.unit_amount ?? 0) / 100 : null, newAmount: planPriceAt('plus', period)!.total, action: 'create', params: plusParams(kind, period, lookupKey) };
    const valid = current && (kind === 'one_time' ? validPrepaidPrice(current, period, livemode, now, 'plus') : validRecurringPrice(current, period, livemode, now, 'plus'));
    plan.push(valid && found.length === 1 ? { ...row, action: 'ok', params: undefined } : row);
  }
  return plan;
}

/** The moments of ซื้อขาด's prices that still matter: the sale's and the regular one before 11 Jan 2570, then the regular one. */
export const licenceMomentsFrom = (now: number): readonly number[] => (now < LOCK_FROM ? [now, LOCK_FROM] : [now]);

/** ซื้อขาด's prices (owner, 2027-01-02: shared/salesSystem.ts): one-time only, on its own product. Changes nothing by itself. */
export async function planLicencePrices(stripe: PriceReader, livemode: boolean, now: number = Date.now()): Promise<PlannedPrice[]> {
  const plan: PlannedPrice[] = [];
  for (const at of licenceMomentsFrom(now)) {
    const { price, total } = licencePriceAt(at);
    const lookupKey = prepaidLookup(LICENCE_PERIOD, at, LICENCE_TIER);
    const found = (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 2 })).data;
    const current = found[0];
    const row: PlannedPrice = { kind: 'one_time', tier: LICENCE_TIER, period: LICENCE_PERIOD, lookupKey, from: bangkokDay(at), at,
      currentAmount: current ? (current.unit_amount ?? 0) / 100 : null, newAmount: total, action: 'create', params: {
        product: licenceProductId(), currency: 'thb', unit_amount: total * 100, lookup_key: lookupKey, transfer_lookup_key: true,
        nickname: `Krarok website licence ฿${price} (฿${total} with the card fee, from ${bangkokDay(at)})`,
        metadata: { offer_version: PREPAID_OFFER, period: LICENCE_PERIOD, months: String(LICENCE_MONTHS), tier: LICENCE_TIER },
      } };
    const valid = current && validPrepaidPrice(current, LICENCE_PERIOD, livemode, at, LICENCE_TIER);
    plan.push(valid && found.length === 1 ? { ...row, action: 'ok', params: undefined } : row);
  }
  return plan;
}

/** A month of Pro at ฿169 flat (shared/proPricing.ts PRO_MONTH_FLAT), one-time and renewing, made from the ฿188 price of the same
 *  kind (its product, metadata and tax setting), which stays for the renewals that agreed to it. Changes nothing by itself. */
export async function planFlatMonth(stripe: PriceReader, livemode: boolean, now: number = Date.now()): Promise<PlannedPrice[]> {
  const read = async (lookupKey: string) => (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 2 })).data;
  const plan: PlannedPrice[] = [];
  for (const kind of ['one_time', 'recurring'] as const) {
    const lookupKey = lookupOf(kind, 'month', now, 'pro', true);
    const found = await read(lookupKey);
    const current = found[0];
    const row: PlannedPrice = { kind, tier: 'pro', period: 'month', lookupKey, from: bangkokDay(now), at: now,
      currentAmount: current ? (current.unit_amount ?? 0) / 100 : null, newAmount: planPriceAt('pro', 'month', now, true)!.total, action: 'missing' };
    const valid = current && (kind === 'one_time' ? validPrepaidPrice(current, 'month', livemode, now, 'pro', true) : validRecurringPrice(current, 'month', livemode, now, 'pro', true));
    if (valid && found.length === 1) { plan.push({ ...row, action: 'ok' }); continue; }
    const base = current ?? (await read(lookupOf(kind, 'month', now)))[0];
    plan.push(base ? { ...row, action: 'create', params: createParams(kind, 'month', now, base, lookupKey, true) } : row);
  }
  return plan;
}

/** What to create so every price sold on these dates exists at the price on screen. Changes nothing by itself. */
export async function planReprice(stripe: PriceReader, livemode: boolean, moments: readonly number[] = PRICE_MOMENTS, periods: readonly ProPeriod[] = PRO_PERIODS): Promise<PlannedPrice[]> {
  const plan: PlannedPrice[] = [];
  const seen = new Set<string>();
  const read = async (lookupKey: string) => (await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 2 })).data;
  for (const at of moments) for (const period of periods) {
    const { total } = planPriceAt('pro', period, at)!;
    for (const kind of ['one_time', 'recurring'] as const) {
      const lookupKey = lookupOf(kind, period, at);
      if (seen.has(lookupKey)) continue;
      seen.add(lookupKey);
      const found = await read(lookupKey);
      const current = found[0];
      const row: PlannedPrice = { kind, tier: 'pro', period, lookupKey, from: bangkokDay(at), at,
        currentAmount: current ? (current.unit_amount ?? 0) / 100 : null, newAmount: total, action: 'missing' };
      if (!current) {
        // A lookup key new on this date: made from the same kind of price sold on the first date, if that one exists; a
        // period new to Stripe (3 months, 2026-12-04) is made from the monthly price of the same kind (its product,
        // metadata and tax setting), with its own amount, months and renewal interval.
        const earlier = lookupOf(kind, period, moments[0]);
        const base = (earlier !== lookupKey ? (await read(earlier))[0] : undefined)
          ?? (period === 'quarter' || period === 'year' ? (await read(lookupOf(kind, 'month', at)))[0] : undefined);
        plan.push(base ? { ...row, action: 'create', params: createParams(kind, period, at, base, lookupKey) } : row);
        continue;
      }
      const valid = kind === 'one_time' ? validPrepaidPrice(current, period, livemode, at) : validRecurringPrice(current, period, livemode, at);
      if (valid && found.length === 1) { plan.push({ ...row, action: 'ok' }); continue; }
      plan.push({ ...row, action: 'create', params: createParams(kind, period, at, current, lookupKey) });
    }
  }
  return plan;
}
