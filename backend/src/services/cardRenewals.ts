import type Stripe from 'stripe';
import { stripe, configuredStripeLivemode } from '../config/stripe.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError } from '../http/guard.js';
import { assertPrepaidSession, prepaidMetadata, stripeId, type PrepaidOrder } from './prepaidPlans.js';
import { isAutoOrder, renewalStepOf, reservedPriceProblems, validReservedRecurringPrice } from './cardPlans.js';
import { orderById, rpc } from './prepaidBilling.js';
import { ACCEPTED_CARD_CONSENT_VERSIONS } from '../../../shared/cardConsent.js';
import { leftBehindSubscription } from '../../../shared/leftBehindSubscription.js';

/**
 * `price: false` is for recording a subscription's state (renews, stopping, stopped), which never grants anything: the
 * price is checked where a payment is recorded (applyAutoInvoice) and before the app moves a renewal's price.
 */
export function assertAutoSubscription(sub: Stripe.Subscription, order: PrepaidOrder, check: { price?: boolean } = {}) {
  const item = sub.items.data[0];
  const consent = order.request?.metadata ?? {};
  // Each check by name, so the log says which one refused (owner, 2026-12-08: a stop on Stripe's page never reached
  // the app, and the old single message could not say why). Names only: no amounts, ids or a person's details.
  const failed = Object.entries({
    order: !isAutoOrder(order) || order.method !== 'card',
    consent_version: !ACCEPTED_CARD_CONSENT_VERSIONS.includes(String(consent.consent_version ?? '')),
    livemode: sub.livemode !== order.livemode || sub.livemode !== configuredStripeLivemode(),
    customer: stripeId(sub.customer) !== order.customer_id,
    collection: sub.collection_method !== 'charge_automatically',
    items: sub.items.has_more || sub.items.data.length !== 1 || !item || item.quantity !== 1,
    price: check.price !== false && (!item || !validReservedRecurringPrice(item.price, order)),
    discounts: Boolean(sub.discounts.length),
    trial: Boolean(sub.trial_start || sub.trial_end),
    ...Object.fromEntries(Object.entries(prepaidMetadata(order)).map(([key, value]) => [`metadata_${key}`, sub.metadata[key] !== value])),
    auto_renew: sub.metadata.auto_renew !== 'true',
    sub_consent_version: sub.metadata.consent_version !== consent.consent_version,
    consent_at: sub.metadata.consent_at !== consent.consent_at,
  }).filter(([, bad]) => bad).map(([name]) => (name === 'price' && item ? `price:${reservedPriceProblems(item.price, order).join('+') || 'unknown'}` : name));
  if (failed.length) throw new Error(`Recurring subscription does not match explicit consent and reserved price (${failed.join(',')})`);
}
async function autoOrder(sub: Stripe.Subscription, check: { price?: boolean } = {}) {
  if (sub.metadata?.payment_flow !== 'custom_card' || sub.metadata.auto_renew !== 'true') return null;
  const order = await orderById(sub.metadata.checkout_reservation_id || '');
  assertAutoSubscription(sub, order, check);
  const sessions = order.session_id ? null : await stripe.checkout.sessions.list({ subscription: sub.id, limit: 2 });
  const session = order.session_id ? await stripe.checkout.sessions.retrieve(order.session_id) : sessions?.data[0];
  if (!session || sessions?.has_more || (sessions && sessions.data.length !== 1)
    || stripeId(session.subscription) !== sub.id || session.status !== 'complete')
    throw new Error('Subscription is not bound to a completed app Checkout');
  assertPrepaidSession(session, order);
  if (!order.session_id) {
    await rpc('cashflow_attach_prepaid_checkout', { p_order_id: order.id, p_user_id: order.user_id,
      p_session_id: session.id, p_url: null, p_expires_at: new Date(session.expires_at * 1000).toISOString() });
  }
  return order;
}
async function recordState(sub: Stripe.Subscription, order: PrepaidOrder) {
  await rpc('cashflow_sync_card_subscription', { p_order_id: order.id, p_user_id: order.user_id,
    p_subscription_id: sub.id, p_customer_id: order.customer_id, p_livemode: sub.livemode,
    p_status: sub.status, p_created: sub.created, p_cancel: sub.cancel_at_period_end,
    p_period_end: new Date(sub.items.data[0].current_period_end * 1000).toISOString() });
}
/**
 * Why a sync failed, for the log: our own check's words, the database's exception name or Stripe's error. Never a
 * person's details (the shared error handler keeps only the error's type, which could not tell these apart).
 */
export function syncFailureReason(error: unknown): string {
  const value = error as { code?: unknown; message?: unknown } | null;
  const message = typeof value?.message === 'string' ? value.message.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]') : 'unknown';
  return `${typeof value?.code === 'string' ? `${value.code} ` : ''}${message}`.slice(0, 160);
}
/** Never grants access from a subscription's `active` status alone. */
export async function syncAutoSubscription(subscriptionId: string): Promise<boolean> {
  try {
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    // Owner, 2026-12-08: a renewal stopped on Stripe's page never reached the app because its price was refused here.
    const order = await autoOrder(sub, { price: false });
    if (!order) return false;
    const item = sub.items.data[0];
    if (item && !validReservedRecurringPrice(item.price, order))
      console.warn('card_subscription_price_refused', { problems: reservedPriceProblems(item.price, order).join('+') || 'unknown' });
    await recordState(sub, order);
    return true;
  } catch (error) {
    console.warn('card_subscription_sync_failed', { reason: syncFailureReason(error) });
    throw error;
  }
}
export async function applyAutoSession(session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.metadata?.payment_flow !== 'custom_card' || session.metadata.auto_renew !== 'true') return false;
  const order = await orderById(session.metadata.checkout_reservation_id || '');
  assertPrepaidSession(session, order);
  if (!isAutoOrder(order)) throw new Error('Missing recurring consent');
  if (session.status === 'expired') {
    await rpc('cashflow_finish_prepaid_checkout', { p_order_id: order.id, p_user_id: order.user_id,
      p_session_id: session.id, p_state: 'expired' });
  } else if (session.status === 'complete') {
    const subId = stripeId(session.subscription);
    if (!subId) throw new Error('Missing recurring subscription');
    await syncAutoSubscription(subId);
    const invoiceId = stripeId(session.invoice);
    if (invoiceId) await applyAutoInvoice(invoiceId);
  }
  return true;
}
/**
 * What a renewal invoice may charge: the order's own price and amount; and, for a promotion-month renewal that agreed
 * to the step, the regular monthly price for a period from 1 Dec 2569 on (once the app moved the subscription to it).
 * If the move did not happen in time, the old amount is still accepted: the customer is never refused for paying less.
 */
function allowedCharges(order: PrepaidOrder, sub: Stripe.Subscription, periodStart: number, linePrice?: Stripe.Price): { amount: number; price: string }[] {
  const charges = [{ amount: order.amount, price: order.price_id }];
  const step = renewalStepOf(order);
  if (!step || periodStart * 1000 < step.from) return charges;
  // The price the subscription runs on now, and the one the invoice was made with (a December renewal charged at the
  // old ฿271 before the job moved its subscription to ฿188: cardPlans.legacyStepPrice). Each at its own amount.
  for (const price of [sub.items.data[0]?.price, linePrice]) {
    if (price && price.id !== order.price_id && price.unit_amount != null && validReservedRecurringPrice(price, order)
      && !charges.some(charge => charge.price === price.id)) charges.push({ amount: price.unit_amount, price: price.id });
  }
  return charges;
}
/** The invoice's period and the amount it rightly charges, or an error when it is not this order's renewal. */
export function validateAutoInvoiceCharge(invoice: Stripe.Invoice, sub: Stripe.Subscription, order: PrepaidOrder, now: number = Date.now(), linePrice?: Stripe.Price): { period: { start: number; end: number }; amount: number } {
  const line = invoice.lines.data[0];
  const charge = line && Number.isSafeInteger(line.period?.start)
    ? allowedCharges(order, sub, line.period.start, linePrice).find(item => item.price === stripeId(line.pricing?.price_details?.price)
      && item.amount === line.amount && item.amount === invoice.total && item.amount === invoice.amount_due) : undefined;
  if (invoice.livemode !== order.livemode || stripeId(invoice.customer) !== order.customer_id
    || stripeId(invoice.parent?.subscription_details?.subscription) !== sub.id
    || invoice.parent?.subscription_details?.metadata?.checkout_reservation_id !== order.id
    || invoice.currency !== 'thb' || !['subscription_create','subscription_cycle'].includes(invoice.billing_reason || '')
    || invoice.collection_method !== 'charge_automatically'
    || invoice.lines.has_more || invoice.lines.data.length !== 1 || !line
    || line.quantity !== 1 || !charge || line.currency !== 'thb'
    || line.parent?.subscription_item_details?.subscription !== sub.id
    || line.parent.subscription_item_details.proration
    || invoice.discounts.length || invoice.total_discount_amounts?.some(d => d.amount !== 0)
    || invoice.total_taxes?.some(t => t.amount !== 0)
    || !Number.isSafeInteger(line.period.start) || !Number.isSafeInteger(line.period.end)
    || line.period.start > now/1000 + 300
    || line.period.end - line.period.start < order.months * 28 * 86400
    || line.period.end - line.period.start > order.months * 31 * 86400)
    throw new Error('Recurring invoice does not match the paid package');
  return { period: line.period, amount: charge.amount };
}
export function validateAutoInvoice(invoice: Stripe.Invoice, sub: Stripe.Subscription, order: PrepaidOrder) {
  return validateAutoInvoiceCharge(invoice, sub, order).period;
}
/** Records a paid renewal; a refusal is logged with its reason (the shared error handler keeps only the error's type). */
export async function applyAutoInvoice(invoiceId: string): Promise<boolean> {
  try {
    return await recordAutoInvoice(invoiceId);
  } catch (error) {
    console.warn('card_invoice_record_failed', { reason: syncFailureReason(error) });
    throw error;
  }
}
async function recordAutoInvoice(invoiceId: string): Promise<boolean> {
  const invoice = await stripe.invoices.retrieve(invoiceId, { expand: ['amount_paid_off_stripe'] });
  const subId = stripeId(invoice.parent?.subscription_details?.subscription);
  if (!subId) return false;
  const sub = await stripe.subscriptions.retrieve(subId);
  const order = await autoOrder(sub);
  if (!order) return false;
  await recordState(sub, order);
  // The invoice's own price when the subscription has since moved off it (a ฿271 December renewal, then moved to ฿188).
  const linePriceId = stripeId(invoice.lines.data[0]?.pricing?.price_details?.price);
  const linePrice = linePriceId && linePriceId !== order.price_id && linePriceId !== sub.items.data[0]?.price.id
    ? await stripe.prices.retrieve(linePriceId) : undefined;
  const { period, amount } = validateAutoInvoiceCharge(invoice, sub, order, Date.now(), linePrice);
  if (invoice.status !== 'paid') return true; // Failed/SCA-required renewal never extends paid access.
  if (invoice.amount_paid !== amount || invoice.amount_remaining !== 0 || invoice.amount_paid_off_stripe !== 0)
    throw new Error('Invoice has not been fully paid through Stripe');
  const payments = await stripe.invoicePayments.list({ invoice: invoice.id, status: 'paid', limit: 2 });
  const payment = payments.data[0];
  if (payments.has_more || payments.data.length !== 1 || !payment
    || payment.livemode !== order.livemode || payment.currency !== 'thb' || payment.amount_paid !== amount
    || stripeId(payment.invoice) !== invoice.id || payment.payment.type !== 'payment_intent')
    throw new Error('Invalid recurring invoice payment');
  const piId = stripeId(payment.payment.payment_intent);
  if (!piId) throw new Error('Missing invoice PaymentIntent');
  const pi = await stripe.paymentIntents.retrieve(piId, { expand: ['latest_charge','payment_method'] });
  const charge = pi.latest_charge;
  if (pi.status !== 'succeeded' || pi.livemode !== order.livemode || pi.amount !== amount
    || pi.amount_received !== amount || pi.amount_capturable !== 0 || pi.currency !== 'thb' || stripeId(pi.customer) !== order.customer_id
    || !pi.payment_method || typeof pi.payment_method === 'string' || pi.payment_method.type !== 'card'
    || !charge || typeof charge === 'string' || !charge.paid || charge.status !== 'succeeded'
    || charge.livemode !== order.livemode || charge.amount !== amount || charge.currency !== 'thb'
    || stripeId(charge.customer) !== order.customer_id || stripeId(charge.payment_intent) !== pi.id
    || charge.payment_method_details?.type !== 'card')
    throw new Error('Recurring card payment is not confirmed');
  await rpc('cashflow_record_card_cycle', { p_order_id: order.id, p_user_id: order.user_id,
    p_subscription_id: sub.id, p_invoice_id: invoice.id, p_payment_id: pi.id,
    p_amount: amount, p_currency: 'thb', p_livemode: order.livemode,
    p_start: new Date(period.start * 1000).toISOString(), p_end: new Date(period.end * 1000).toISOString(),
    p_refunded: charge.refunded || charge.amount_refunded > 0 || charge.disputed });
  return true;
}
/** InvoicePayment lookup also handles refund-before-invoice-webhook races. */
export async function applyAutoPayment(paymentIntentId: string): Promise<boolean> {
  const payments = await stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntentId }, limit: 2,
  });
  if (payments.has_more) throw new Error('Unexpected multiple invoices for card payment');
  for (const payment of payments.data) {
    const invoiceId = stripeId(payment.invoice);
    if (invoiceId && await applyAutoInvoice(invoiceId)) return true;
  }
  return false;
}
const TERMINAL = ['canceled', 'incomplete_expired'];
/**
 * ปิดการต่ออายุอัตโนมัติ. Owner, 2026-12-08: "จะยกเลิกก็ไม่ได้ ... กดแล้วก็ปิดไม่ได้". Every renewal the account has is
 * stopped, not only one database row (two open rows used to make this refuse). Stopping gives nothing, so whose
 * subscription it is comes from Stripe's own record (the app_user_id our checkout wrote, live or test mode as this
 * server), not the full consent and price check a paid round needs. The app's copy is then refreshed from Stripe; if
 * that refresh is refused, the stop still stands in Stripe and the reason is logged.
 */
export async function stopAutoRenewal(userId: string) {
  const admin = getSupabaseAdmin();
  const [rows, account] = await Promise.all([
    admin.from('cashflow_card_subscriptions').select('subscription_id').eq('user_id', userId).not('status', 'in', '(canceled,incomplete_expired)'),
    admin.from('subscriptions').select('card_subscription_id,stripe_subscription_status').eq('user_id', userId).maybeSingle(),
  ]);
  if (rows.error) throw rows.error;
  if (account.error) throw account.error;
  const ids = new Set<string>((rows.data ?? []).map(row => String(row.subscription_id)));
  if (account.data?.card_subscription_id && !TERMINAL.includes(account.data.stripe_subscription_status ?? '')) ids.add(account.data.card_subscription_id);
  if (!ids.size) throw new HttpError(409, 'ไม่มีการต่ออายุอัตโนมัติที่เปิดอยู่');
  const subs = await Promise.all([...ids].map(id => stripe.subscriptions.retrieve(id)));
  if (subs.some(sub => sub.metadata?.app_user_id !== userId || sub.livemode !== configuredStripeLivemode()))
    throw new Error('Subscription ownership mismatch');
  for (const sub of subs) {
    if (TERMINAL.includes(sub.status)) continue;
    if (['past_due','unpaid','incomplete','paused'].includes(sub.status)) {
      // Stop retries of an unpaid renewal too. Paid invoice periods remain in our ledger.
      await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
    } else if (!sub.cancel_at_period_end) {
      // Setting a boolean is naturally idempotent. Do not reuse a 24h key across
      // cancel -> customer Portal resume -> cancel, which could return an old response.
      await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
    }
  }
  const synced = await Promise.all(subs.map(sub => syncAutoSubscription(sub.id).catch(() => false)));
  return { canceled: true, synced: synced.every(Boolean) };
}
/**
 * เปิดการต่ออายุอีกครั้ง. Owner, 2026-12-08: "ถ้าเขาอยากจะสมัครใหม่ทันทีก็ให้เขาสามารถสมัครใหม่ได้ทันที". Someone who turned
 * renewal off while paid time still runs turns it back on: nothing is charged now, the subscription renews at the end
 * of the paid period as before. Only their own subscription whose turn-off is still pending (active, period not over).
 * An account with no paid time buys again instead (shared/leftBehindSubscription.ts).
 */
export async function resumeAutoRenewal(userId: string) {
  const admin = getSupabaseAdmin();
  const account = await admin.from('subscriptions').select('card_subscription_id,stripe_subscription_status').eq('user_id', userId).maybeSingle();
  if (account.error) throw account.error;
  const id = account.data?.card_subscription_id;
  if (!id || TERMINAL.includes(account.data?.stripe_subscription_status ?? '')) throw new HttpError(409, 'ไม่มีการสมัครที่เปิดต่ออายุได้');
  const sub = await stripe.subscriptions.retrieve(id);
  if (sub.metadata?.app_user_id !== userId || sub.livemode !== configuredStripeLivemode()) throw new Error('Subscription ownership mismatch');
  const periodEnd = (sub.items.data[0]?.current_period_end ?? 0) * 1000;
  if (!['active', 'trialing'].includes(sub.status) || periodEnd <= Date.now()) throw new HttpError(409, 'ไม่มีการสมัครที่เปิดต่ออายุได้');
  if (sub.cancel_at_period_end) await stripe.subscriptions.update(sub.id, { cancel_at_period_end: false });
  const synced = await syncAutoSubscription(sub.id).catch(() => false);
  return { resumed: true, synced };
}
/**
 * When the plans page opens for an account with no paid time whose copy of its card renewal still looks open: the copy
 * is compared with Stripe and refreshed if they differ (a cancel made on Stripe's own page whose notice did not land).
 * One Stripe read, only in that state; nothing is charged or changed in Stripe.
 */
export async function refreshCardRenewalCopy(subscriptionId: string, copy: { status: string | null; cancelAtPeriodEnd: boolean | null }): Promise<boolean> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  if (sub.status === copy.status && sub.cancel_at_period_end === copy.cancelAtPeriodEnd) return false;
  return syncAutoSubscription(sub.id).catch(() => false);
}
/**
 * Before a new checkout for an account with no paid time (handlers/billing.ts): its subscriptions left behind
 * (shared/leftBehindSubscription.ts: renewal turned off, or the renewal payment failed) are closed at once, as
 * stopAutoRenewal closes a failed renewal: nothing charged, nothing refunded, and Stripe stops collecting their open
 * invoices, so the old card is never charged beside the new payment. Read from Stripe itself, never from the request;
 * one that still renews is left alone and the checkout refuses as before.
 */
export async function closeLeftBehindSubscriptions(userId: string, customerId: string): Promise<void> {
  const listed = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
  let waitForWebhook: string | null = null;
  for (const sub of listed.data) {
    if (TERMINAL.includes(sub.status)) continue;
    if (stripeId(sub.customer) !== customerId || sub.metadata?.app_user_id !== userId || sub.livemode !== configuredStripeLivemode()) continue;
    if (!leftBehindSubscription({ paid: false, stripeStatus: sub.status, cancelAtPeriodEnd: sub.cancel_at_period_end })) continue;
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
    // Card plans record the cancellation here; the first monthly plans (before 21 Oct 2569) through their webhook.
    const synced = await syncAutoSubscription(sub.id).catch(error => {
      console.warn('left_behind_sync_failed', error instanceof Error ? error.message : 'unknown');
      return false;
    });
    if (!synced) waitForWebhook = sub.id;
  }
  if (!waitForWebhook) return;
  for (let tries = 0; tries < 4; tries++) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    const row = await getSupabaseAdmin().from('subscriptions').select('stripe_subscription_id,stripe_subscription_status').eq('user_id', userId).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data || row.data.stripe_subscription_id !== waitForWebhook
      || ['canceled', 'incomplete_expired'].includes(row.data.stripe_subscription_status ?? '')) return;
  }
  throw new HttpError(409, 'กำลังปิดการต่ออายุเดิม กรุณากดชำระอีกครั้งในอีกสักครู่');
}
