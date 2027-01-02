import type Stripe from 'stripe';
import { PLUS_SOLD_AT, PRO_MONTH_REGULAR_FROM, PRO_MONTH_RENEWAL_STEP, PRO_SOLD_AT, proMonthPromoRunning, type ProPeriod } from '../../../shared/proPricing.js';
import { CARD_CONSENT_VERSION, CARD_SAVE_DISCLOSURE, CARD_SAVE_DISCLOSURE_VERSION, renewalConsentText, type CardOptions } from '../../../shared/cardConsent.js';
import type { PaidTier } from '../../../shared/plans.js';
import { LICENCE_PERIOD, LICENCE_TIER } from '../../../shared/salesSystem.js';
import { orderTier, planPriceAt, plusProductId, prepaidMetadata, type PrepaidOrder } from './prepaidPlans.js';

/** Each plan's Stripe product: Pro's (as ever) and Plus's own (prepaidPlans.PLUS_PRODUCT_ID). */
export const recurringProductId = (tier: PaidTier = 'pro') => (tier === 'plus' ? plusProductId() : process.env.KRAROK_PRO_PRODUCT_ID || 'prod_VTbexQEI6jrH8r');
export const RECURRING_OFFER = 'krarok_card_20261021';
/** The lookup key of the recurring price sold at that time: the regular monthly price (from 1 Dec 2569) has its own, the ฿169 flat month too, and Plus its own. */
export const recurringLookup = (period: ProPeriod, now: Date | number = Date.now(), tier: PaidTier = 'pro', flat = false) =>
  (tier === 'plus' ? `${RECURRING_OFFER}_plus_${period}`
    : flat && period === 'month' ? `${RECURRING_OFFER}_${period}_flat169`
    : period === 'month' && +now >= PRO_MONTH_REGULAR_FROM ? `${RECURRING_OFFER}_${period}_20261201` : `${RECURRING_OFFER}_${period}`);
export const isAutoOrder = (order: PrepaidOrder) => order.request?.metadata?.auto_renew === 'true';
/** The plan and period of an order that can renew. ซื้อขาด is paid once and has neither. */
function renewablePlan(order: PrepaidOrder): { tier: PaidTier; period: ProPeriod } | null {
  const tier = orderTier(order);
  return tier === LICENCE_TIER || order.period === LICENCE_PERIOD ? null : { tier, period: order.period };
}
export function validRecurringPrice(price: Stripe.Price, period: ProPeriod, livemode: boolean, now: Date | number = Date.now(), tier: PaidTier = 'pro', flat = false): boolean {
  const plan = planPriceAt(tier, period, now, flat);
  if (!plan) return false;
  return price.active && price.livemode === livemode && price.currency === 'thb'
    && price.unit_amount === plan.total * 100 && price.type === 'recurring'
    && price.billing_scheme === 'per_unit' && !price.transform_quantity && !price.custom_unit_amount
    && ((price.recurring?.interval === 'month' && price.recurring.interval_count === plan.months)
      || (plan.months === 12 && price.recurring?.interval === 'year' && price.recurring.interval_count === 1))
    && price.recurring.usage_type === 'licensed' && price.recurring.trial_period_days == null
    && price.lookup_key === recurringLookup(period, now, tier, flat)
    && (typeof price.product === 'string' ? price.product : price.product.id) === recurringProductId(tier);
}
/**
 * A Pro monthly auto-renewal bought during the promotion that agreed to the regular price from 1 Dec 2569 (consent v4 and
 * v5 record the step on the order: ฿271 under v4, ฿188 under v5). Either moves to today's regular price, ฿188 (less than
 * v4 agreed). Others keep the amount on their order.
 */
export function renewalStepOf(order: PrepaidOrder): typeof PRO_MONTH_RENEWAL_STEP | null {
  const metadata = order.request?.metadata as Record<string, string | undefined> | undefined;
  return orderTier(order) === 'pro' && order.period === 'month' && order.amount === PRO_MONTH_RENEWAL_STEP.fromTotal * 100
    && metadata?.renewal_step_from === PRO_MONTH_RENEWAL_STEP.fromDay
    && PRO_MONTH_RENEWAL_STEP.agreed.some(baht => metadata?.renewal_step_amount === String(baht * 100))
    ? PRO_MONTH_RENEWAL_STEP : null;
}
/**
 * The price an existing auto-renewal runs on: the one reserved on its order, at the amount the customer agreed to, or,
 * for one that agreed to the step, the regular monthly price the app moved it to. New checkouts must sell today's price
 * (validRecurringPrice); a subscription bought at ฿159 before the prices with the payment fee keeps renewing at ฿159.
 */
export function validReservedRecurringPrice(price: Stripe.Price, order: PrepaidOrder): boolean {
  const step = renewalStepOf(order);
  if (step && price.id !== order.price_id) {
    return (price.unit_amount === step.total * 100 && validRecurringPrice({ ...price, active: true }, 'month', order.livemode, step.from))
      || legacyStepPrice(price, order);
  }
  const renewable = renewablePlan(order);
  if (!renewable) return false;
  const { tier, period } = renewable;
  const plan = planPriceAt(tier, period);
  const soldAt = (tier === 'plus' ? PLUS_SOLD_AT[period] : PRO_SOLD_AT[period]) ?? [];
  return Boolean(plan) && !!plan && price.id === order.price_id && price.livemode === order.livemode && price.currency === 'thb'
    && price.unit_amount === order.amount && soldAt.some(baht => baht * 100 === order.amount)
    && price.type === 'recurring' && price.billing_scheme === 'per_unit' && !price.transform_quantity && !price.custom_unit_amount
    && ((price.recurring?.interval === 'month' && price.recurring.interval_count === plan.months)
      || (plan.months === 12 && price.recurring?.interval === 'year' && price.recurring.interval_count === 1))
    && price.recurring.usage_type === 'licensed' && price.recurring.trial_period_days == null
    && (typeof price.product === 'string' ? price.product : price.product.id) === recurringProductId(tier);
}
/**
 * The ฿271 regular month of consent v4 (2026-10-25). The daily job moved promotion months to it from late October once
 * their next renewal fell on or after 1 Dec; on 16 Nov the regular month became ฿188 and its lookup key moved to the ฿188
 * price, so those subscriptions stayed on ฿271, were charged ฿271 in December and the app refused the payment
 * (owner, 2026-12-08, ตัวทดลอง A). Only an order that agreed to ฿271 owns such a price: its renewals are recorded and the
 * job moves it to ฿188 (handlers/advance-card-renewals.ts). Its lookup key is gone, so the price is known by the rest.
 */
export const LEGACY_STEP_AMOUNT = 27100;
export function legacyStepPrice(price: Stripe.Price, order: PrepaidOrder): boolean {
  const step = renewalStepOf(order);
  const metadata = order.request?.metadata as Record<string, string | undefined> | undefined;
  return Boolean(step) && price.id !== order.price_id && metadata?.renewal_step_amount === String(LEGACY_STEP_AMOUNT)
    && price.unit_amount === LEGACY_STEP_AMOUNT && price.livemode === order.livemode && price.currency === 'thb'
    && price.type === 'recurring' && price.billing_scheme === 'per_unit' && !price.transform_quantity && !price.custom_unit_amount
    && price.recurring?.interval === 'month' && price.recurring.interval_count === 1
    && price.recurring.usage_type === 'licensed' && price.recurring.trial_period_days == null
    && (typeof price.product === 'string' ? price.product : price.product?.id) === recurringProductId('pro');
}
/**
 * Which parts of validReservedRecurringPrice a price fails, by name only, for the log (owner, 2026-12-08: a renewal's
 * price was refused and the log could not say why). Mirrors it; validReservedRecurringPrice still decides.
 */
export function reservedPriceProblems(price: Stripe.Price, order: PrepaidOrder): string[] {
  const product = typeof price.product === 'string' ? price.product : price.product?.id;
  const recurring = (p: Stripe.Price, period: ProPeriod, now: number, tier: PaidTier, months: number | undefined, total: number | undefined) => ({
    plan: months == null || total == null, livemode: p.livemode !== order.livemode, currency: p.currency !== 'thb',
    amount: total != null && p.unit_amount !== total * 100, type: p.type !== 'recurring',
    scheme: p.billing_scheme !== 'per_unit' || !!p.transform_quantity || !!p.custom_unit_amount,
    interval: !((p.recurring?.interval === 'month' && p.recurring.interval_count === months)
      || (months === 12 && p.recurring?.interval === 'year' && p.recurring.interval_count === 1)),
    usage: p.recurring?.usage_type !== 'licensed' || p.recurring?.trial_period_days != null,
    lookup: p.lookup_key !== recurringLookup(period, now, tier), product: product !== recurringProductId(tier),
  });
  const names = (checks: Record<string, boolean>, prefix: string) => Object.entries(checks).filter(([, bad]) => bad).map(([name]) => prefix + name);
  const step = renewalStepOf(order);
  if (step && price.id !== order.price_id) {
    const plan = planPriceAt('pro', 'month', step.from);
    return names({ moved_step_amount: price.unit_amount !== step.total * 100 }, '')
      .concat(names(recurring(price, 'month', step.from, 'pro', plan?.months, plan?.total), 'moved_'));
  }
  const renewable = renewablePlan(order);
  if (!renewable) return ['not_renewable'];
  const { tier, period } = renewable;
  const plan = planPriceAt(tier, period);
  const soldAt = (tier === 'plus' ? PLUS_SOLD_AT[period] : PRO_SOLD_AT[period]) ?? [];
  const checks = recurring(price, period, Date.now(), tier, plan?.months, order.amount / 100);
  delete (checks as Partial<typeof checks>).lookup; // the order's own price keeps the lookup key it was sold with
  return names({ ...checks, id: price.id !== order.price_id, sold: !soldAt.some(baht => baht * 100 === order.amount), step_kept: Boolean(step) }, 'kept_');
}
export function customCardCheckout(order: PrepaidOrder, base: Stripe.Checkout.SessionCreateParams, options: CardOptions, now: Date | number = Date.now()) {
  const renewable = renewablePlan(order);
  if (options.consentVersion !== CARD_CONSENT_VERSION || (options.autoRenew && (!options.saveCard || !renewable)))
    throw new Error('Invalid card consent');
  const metadata = { ...prepaidMetadata(order), payment_flow: 'custom_card',
    auto_renew: String(options.autoRenew), save_card: String(options.saveCard),
    consent_version: CARD_CONSENT_VERSION, consent_at: new Date().toISOString(),
    ...(options.saveCard ? { save_disclosure_version: CARD_SAVE_DISCLOSURE_VERSION, save_disclosure_text: CARD_SAVE_DISCLOSURE } : {}),
    ...(options.autoRenew && renewable ? { consent_text: renewalConsentText(renewable.period, now, renewable.tier, order.amount / 100) } : {}),
    // The promotion's monthly renewal steps up to the regular price on 1 Dec 2569; the order keeps what was agreed.
    ...(options.autoRenew && orderTier(order) === 'pro' && order.period === 'month' && order.amount === PRO_MONTH_RENEWAL_STEP.fromTotal * 100 && proMonthPromoRunning(now)
      ? { renewal_step_from: PRO_MONTH_RENEWAL_STEP.fromDay, renewal_step_amount: String(PRO_MONTH_RENEWAL_STEP.total * 100) } : {}) };
  const request: Stripe.Checkout.SessionCreateParams = {
    ...base, ui_mode: 'elements', mode: options.autoRenew ? 'subscription' : 'payment',
    metadata, adaptive_pricing: { enabled: false }, saved_payment_method_options: { payment_method_save: 'enabled' },
  };
  delete request.custom_text;
  delete request.redirect_on_completion;
  if (options.autoRenew) {
    delete request.payment_intent_data;
    request.subscription_data = { metadata };
  } else {
    request.payment_intent_data = { metadata };
  }
  return request;
}
