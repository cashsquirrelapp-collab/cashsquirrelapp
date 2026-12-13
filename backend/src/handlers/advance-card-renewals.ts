import type Stripe from 'stripe';
import type { VercelRequest, VercelResponse } from '../http/types.js';
import { HttpError } from '../http/guard.js';
import { required } from '../config/env.js';
import { assertCronAuthorized } from '../security/cronAuth.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { configuredStripeLivemode, stripe } from '../config/stripe.js';
import { isStaging } from '../security/staging.js';
import { legacyStepPrice, LEGACY_STEP_AMOUNT, recurringLookup, renewalStepOf, validRecurringPrice } from '../services/cardPlans.js';
import { applyAutoInvoice, assertAutoSubscription } from '../services/cardRenewals.js';
import type { PrepaidOrder } from '../services/prepaidPlans.js';

// Owner, 2026-10-25: a monthly card renewal agreed to during the promotion "ขึ้นเป็น ฿271 เองตั้งแต่ ธ.ค.". Its consent
// (v4) says ฿177 a month until 30 Nov 2569, then ฿271 (฿249 + the payment fee). Every day at 09:00 Bangkok this moves
// such a subscription to the regular monthly price once its next renewal falls on or after 1 Dec 2569, with no
// proration: nothing is charged now, the next invoice is ฿271. Cancelled, ended or already moved ones are left alone.

// Owner, 2026-12-08: subscriptions moved to ฿271 before the regular month became ฿188 (16 Nov) stayed on ฿271 and were
// charged ฿271 in December while the app refused the payment. This job now also moves those to ฿188, and records their
// December renewals already paid at ฿271 (a few a run: Stripe stops resending its notices after three days), so a
// customer who paid has Pro. A renewal the customer turned off is never moved or turned back on: nothing more is charged.
const LIVE_STATES = ['active', 'trialing', 'past_due'];
const RECORD_PER_RUN = 3;
type Row = { subscription_id: string; status: string; cashflow_prepaid_orders: PrepaidOrder };
export interface AdvanceDeps {
  rows: () => Promise<Row[]>;
  stripe: Pick<Stripe, 'subscriptions' | 'prices' | 'invoices'>;
  livemode: boolean;
  dryRun: boolean;
  recordInvoice?: (invoiceId: string) => Promise<boolean>;
}

export async function advanceCardRenewals(deps: AdvanceDeps) {
  const due = (await deps.rows()).filter(row => LIVE_STATES.includes(row.status) && renewalStepOf(row.cashflow_prepaid_orders));
  const result = { processed: due.length, sent: 0, skipped: 0, failed: 0, recorded: 0, reason: undefined as string | undefined };
  if (!due.length) return result;
  const step = renewalStepOf(due[0].cashflow_prepaid_orders)!;
  const prices = await deps.stripe.prices.list({ lookup_keys: [recurringLookup('month', step.from)], active: true, limit: 2 });
  const regular = prices.data[0];
  if (prices.data.length !== 1 || !validRecurringPrice(regular, 'month', deps.livemode, step.from) || regular.unit_amount !== step.total * 100) {
    // The ฿271 price is not in Stripe yet (scripts/stripe-reprice.ts): nothing is moved; the job shows as failed.
    return { ...result, failed: due.length, reason: 'regular_price_missing' };
  }
  for (const row of due) {
    const order = row.cashflow_prepaid_orders;
    try {
      const sub = await deps.stripe.subscriptions.retrieve(row.subscription_id);
      assertAutoSubscription(sub, order);
      const item = sub.items.data[0];
      const legacy = legacyStepPrice(item.price, order);
      // A December renewal already charged at ฿271: recorded so the customer has Pro for what was paid (idempotent).
      // Moved only once its paid invoices are checked (a full run checks the rest the next day), so none is left unrecorded.
      if (legacy && !deps.dryRun && deps.recordInvoice) {
        if (result.recorded >= RECORD_PER_RUN) { result.skipped += 1; continue; }
        const paid = await deps.stripe.invoices.list({ subscription: sub.id, status: 'paid', created: { gte: Math.floor(step.from / 1000) }, limit: 3 });
        const owed = paid.data.filter(invoice => invoice.total === LEGACY_STEP_AMOUNT);
        if (result.recorded + owed.length > RECORD_PER_RUN && result.recorded > 0) { result.skipped += 1; continue; }
        for (const invoice of owed) if (await deps.recordInvoice(invoice.id)) result.recorded += 1;
      }
      if (item.price.id === regular.id || (item.price.id !== order.price_id && !legacy) || !LIVE_STATES.includes(sub.status)
        || sub.cancel_at_period_end || item.current_period_end * 1000 < step.from) { result.skipped += 1; continue; }
      if (!deps.dryRun) {
        await deps.stripe.subscriptions.update(sub.id, { items: [{ id: item.id, price: regular.id }], proration_behavior: 'none' },
          { idempotencyKey: `krarok-month-step-${legacy ? '188-from-271' : '20261201'}:${sub.id}` });
      }
      result.sent += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  assertCronAuthorized(req, required('CRON_SECRET'));
  res.setHeader('Cache-Control', 'no-store');
  const admin = getSupabaseAdmin();
  const result = await advanceCardRenewals({
    stripe, livemode: configuredStripeLivemode(), dryRun: isStaging(), recordInvoice: applyAutoInvoice,
    rows: async () => {
      const read = await admin.from('cashflow_card_subscriptions').select('subscription_id,status,cashflow_prepaid_orders!inner(*)')
        .in('status', LIVE_STATES).eq('cashflow_prepaid_orders.period', 'month').limit(500);
      if (read.error) throw read.error;
      return (read.data ?? []) as unknown as Row[];
    },
  });
  res.json(result);
}
