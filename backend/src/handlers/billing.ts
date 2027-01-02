import { CARD_CONSENT_VERSION } from '../../../shared/cardConsent.js';
import { isPaidTier, type PaidTier } from '../../../shared/plans.js';
import { LICENCE_TIER } from '../../../shared/salesSystem.js';
import { type OrderTier } from '../services/prepaidPlans.js';
import { hasWebLicence, salesLockOn } from '../services/licence.js';
import { licenceReady, proMonthFlatShown } from '../services/proMonthPrice.js';
import { licenceSold } from '../services/prepaidPlans.js';
import { PRO_MONTH_FLAT, proPricing } from '../../../shared/proPricing.js';
import { freeMonthlyTokens } from '../services/lineFirst.js';
import { closeLeftBehindSubscriptions, refreshCardRenewalCopy, resumeAutoRenewal, stopAutoRenewal, syncFailureReason } from '../services/cardRenewals.js';
import { directQrImage, directQrStatus } from '../services/directPromptPay.js';
import { originFor } from '../config/env.js';
import { configuredStripeLivemode, stripe } from '../config/stripe.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError, withGuard } from '../http/guard.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { getStripeBillingPortalConfiguration, isStripeCustomerOwnedByUser } from '../services/stripeSubscriptions.js';
import { memberNumber } from '../services/memberNumber.js';
import { loadMemberPayments } from '../services/memberPayments.js';
import { loadMemberRound } from '../repositories/memberRound.js';
import { activeRound, isRenewal, roundNumber } from '../../../shared/memberRound.js';
import { billingTimings, cancelPrepaidCheckout, prepaidEnabled, startPrepaidCheckout } from '../services/prepaidBilling.js';

export default withGuard(async (req, res) => {
  const timing = billingTimings();
  try {
    const user = await timing.measure('auth', () => requireUser(req, res));
    // Status polling must not exhaust the separate mutation budget.
    const limit = () => timing.measure('rate_limit', () => rateLimit(req.method === 'POST' ? 'billing-write' : 'billing-read', user.id, req.method === 'POST' ? 12 : 60, 60));
    if (req.method === 'GET' && req.query.order_id !== undefined) {
      await limit();
      if (typeof req.query.order_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.query.order_id)) throw new HttpError(400, 'Invalid order');
      res.json(await directQrStatus(user.id, req.query.order_id)); return;
    }
    // บันทึกรูป QR (owner, 2026-11-28): the picture of the person's own open QR, to save into their photos.
    if (req.method === 'GET' && req.query.qr_image !== undefined) {
      await limit();
      if (typeof req.query.qr_image !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.query.qr_image)) throw new HttpError(400, 'Invalid order');
      const bytes = await directQrImage(user.id, req.query.qr_image);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', 'inline; filename="krarok-promptpay-qr.png"');
      res.send(Buffer.from(bytes)); return;
    }
    // The member card after paying: this account's place among everyone who paid for the plan (services/memberNumber.ts),
    // whether this payment renews an earlier one, and its number in the owner's event round if one runs
    // (shared/memberRound.ts). One read of the plan payments, nothing written.
    if (req.method === 'GET' && req.query.member !== undefined) {
      await limit();
      const tier = req.query.member;
      if (tier !== 'pro' && tier !== 'plus') throw new HttpError(400, 'Invalid plan');
      const [payments, setting] = await Promise.all([loadMemberPayments(), loadMemberRound().catch(() => null)]);
      const round = activeRound(setting?.round);
      const roundNo = round ? roundNumber(payments, user.id, tier, round) : null;
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({
        member_no: memberNumber(payments, user.id, tier as PaidTier),
        renewal: isRenewal(payments, user.id, tier),
        round: round && roundNo ? { id: round.id, name: round.name, no: roundNo, lucky: round.lucky } : null,
      }); return;
    }
    const admin = getSupabaseAdmin();
    const [, result] = await Promise.all([limit(), timing.measure('eligibility', () =>
      admin.from('subscriptions').select('*').eq('user_id', user.id).maybeSingle())]);
    if (result.error) throw result.error;
    let row = result.data;
    // Paid time now, and whether the app's copy of a Stripe subscription still looks open (not canceled or expired).
    const paidNow = Boolean(row && ['active', 'trialing'].includes(row.status)
      && (row.plan === 'admin_grant' || Date.parse(row.current_period_end ?? '') > Date.now()));
    const copyOpen = Boolean(row?.stripe_subscription_id && !['canceled', 'incomplete_expired'].includes(row.stripe_subscription_status ?? ''));
    if (req.method === 'GET') {
      // Owner, 2026-12-08: a renewal stopped on Stripe's own page still showed จัดการการสมัครสมาชิก and
      // ปิดการต่ออายุอัตโนมัติ here. With no paid time and an open-looking card renewal, its copy is checked with Stripe.
      if (row?.card_subscription_id && !paidNow && copyOpen) {
        const copy = { status: row.stripe_subscription_status ?? null, cancelAtPeriodEnd: row.cancel_at_period_end ?? null };
        const refreshed = await timing.measure('renewal_copy', () => refreshCardRenewalCopy(row.card_subscription_id, copy))
          .catch(error => { console.warn('renewal_copy_check_failed', { reason: syncFailureReason(error) }); return false; });
        if (refreshed) {
          const again = await admin.from('subscriptions').select('*').eq('user_id', user.id).maybeSingle();
          if (!again.error && again.data) row = again.data;
        }
      }
      // Read only authoritative database state; a success query string never grants access.
      // free_monthly_tokens: what an account without a paid plan gets from เลขา each month (services/lineFirst.ts; 0 = off),
      // so the plans page and Settings can say so.
      // pro_month: what a month of Pro is charged now (services/proMonthPrice.ts), so the page shows it before paying.
      // licence: paid once already (ซื้อขาด, or any plan); what the app waits for after ซื้อขาด is paid. null: could not be read
      // now, and the app keeps what it knew. licence_ready: whether it can be bought yet.
      const [licence, flat, ready] = await Promise.all([salesLockOn() || licenceSold() ? hasWebLicence(user.id).catch(() => null) : undefined, proMonthFlatShown(), licenceReady()]);
      res.json({ ...(licence === undefined ? {} : { licence, sales_lock: salesLockOn() && ready, licence_ready: ready }), pro_month: flat ? PRO_MONTH_FLAT.total : proPricing().month.total, checkout_ready: prepaidEnabled() && row?.plan !== 'admin_revoked', free_monthly_tokens: freeMonthlyTokens(), subscription: row ? {
        status: row.status, plan: row.plan, current_period_end: row.current_period_end,
        cancel_at_period_end: row.cancel_at_period_end, stripe_status: row.stripe_subscription_status,
        has_subscription: Boolean(row.stripe_subscription_id), managed: Boolean(row.stripe_customer_id),
        intro_eligible: false, intro_paid_cycles: row.stripe_intro_paid_cycles || 0,
        promptpay_checkout: null,
        custom_card_subscription: row.card_subscription_id != null,
      } : null });
      return;
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    if (req.body?.action === 'cancel_checkout') {
      if (typeof req.body.order_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(req.body.order_id)
        || Object.keys(req.body).some(key => !['action','order_id'].includes(key))) {
        throw new HttpError(400, 'Invalid cancellation fields');
      }
      res.json(await cancelPrepaidCheckout(user.id, req.body.order_id));
      return;
    }
    if (req.body?.action === 'stop_auto_renewal') {
      if (Object.keys(req.body).some(key => key !== 'action')) throw new HttpError(400, 'Invalid fields');
      res.json(await stopAutoRenewal(user.id)); return;
    }
    if (req.body?.action === 'resume_auto_renewal') {
      if (Object.keys(req.body).some(key => key !== 'action')) throw new HttpError(400, 'Invalid fields');
      res.json(await resumeAutoRenewal(user.id)); return;
    }
    if (req.body?.action === 'portal') {
      if (!row?.stripe_customer_id) throw new HttpError(409, 'ยังไม่มีบัญชีลูกค้า Stripe');
      const [customer, configuration] = await Promise.all([
        stripe.customers.retrieve(row.stripe_customer_id), getStripeBillingPortalConfiguration(),
      ]);
      if (!isStripeCustomerOwnedByUser(customer, user.id, configuredStripeLivemode())) throw new Error('Invalid Stripe Customer');
      const portal = await stripe.billingPortal.sessions.create({ customer: customer.id, configuration: configuration.id,
        return_url: `${originFor(req)}/app` });
      res.json({ url: portal.url, destination: 'portal' });
      return;
    }
    if (!['checkout','promptpay_checkout'].includes(req.body?.action)) throw new HttpError(400, 'Invalid billing action');
    // No client-supplied amount, duration, Stripe Price, account or URL is trusted.
    const allowed = new Set(['action','period','autoRenew','saveCard','consentVersion','tier']);
    if (Object.keys(req.body).some(key => !allowed.has(key))) throw new HttpError(400, 'Invalid checkout fields');
    // Which plan (owner, 2026-11-15: Free / Plus / Pro); none means Pro, as every page before Plus sends.
    // 'web' is ซื้อขาด (owner, 2027-01-02: shared/salesSystem.ts).
    if ('tier' in req.body && !isPaidTier(req.body.tier) && req.body.tier !== LICENCE_TIER) throw new HttpError(400, 'Invalid plan');
    const tier: OrderTier = req.body.tier === 'plus' || req.body.tier === LICENCE_TIER ? req.body.tier : 'pro';
    if (row?.plan === 'admin_revoked') throw new HttpError(403, 'บัญชีนี้ถูกแบน Pro กรุณาติดต่อแอดมินเพื่อปลดแบน', 'PRO_BANNED');
    const customCard = req.body.action === 'checkout' && process.env.KRAROK_CUSTOM_CARD_ENABLED === 'true';
    if (req.body.action === 'promptpay_checkout' && ['autoRenew','saveCard','consentVersion'].some(key => key in req.body)) throw new HttpError(400, 'Invalid QR options');
    if (customCard && (typeof req.body.autoRenew !== 'boolean' || typeof req.body.saveCard !== 'boolean'
      || req.body.consentVersion !== CARD_CONSENT_VERSION || (req.body.autoRenew && !req.body.saveCard))) throw new HttpError(400, 'กรุณายืนยันตัวเลือกบัตรอีกครั้ง');
    // Someone whose card plan was not renewed pays again like anyone else (owner, 2026-12-08): a subscription left behind
    // is closed first, never charged beside the new payment (shared/leftBehindSubscription.ts). Which ones are left
    // behind is read from Stripe, not the app's copy, which can lag (a cancel on Stripe's own page); one that still
    // renews is left alone and the checkout refuses as before.
    const customerId: string | null = row?.stripe_customer_id ?? null;
    const closeLeftBehind = customerId && !paidNow && copyOpen
      ? () => closeLeftBehindSubscriptions(user.id, customerId) : undefined;
    res.json(await startPrepaidCheckout(user, req.body.period, req.body.action === 'promptpay_checkout' ? 'promptpay' : 'card', customCard ? { autoRenew: req.body.autoRenew, saveCard: req.body.saveCard, consentVersion: req.body.consentVersion } : undefined, timing, originFor(req), tier, closeLeftBehind));
  } finally {
    if (req.method === 'POST' && ['checkout', 'promptpay_checkout'].includes(req.body?.action)) timing.finish();
  }
}, { csrf: true });
