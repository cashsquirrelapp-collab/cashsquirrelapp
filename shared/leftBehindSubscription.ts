// Owner, 2026-12-08: someone whose card plan was not renewed buys again with the same card and QR buttons as anyone
// else ("ใครที่ไม่ได้ต่อ ... ขึ้น QR code แล้วก็ขึ้นสมัครด้วยบัตรเครดิตอีกรอบนึง"), not a "จัดการการสมัครสมาชิก" button that
// opened Stripe's page with Reactivate plan and Change payment method.

/**
 * A card subscription the account has left behind: it no longer renews (renewal turned off, or the renewal payment
 * failed) and the account has no paid time. The plans page sells to such an account like any other, and the server
 * closes the subscription before the new payment (services/cardRenewals.ts closeLeftBehindSubscriptions). One that
 * still renews is never left behind, nor any while the account has paid time.
 */
export function leftBehindSubscription(state: {
  paid: boolean;
  stripeStatus: string | null | undefined;
  cancelAtPeriodEnd: boolean | null | undefined;
}): boolean {
  if (state.paid) return false;
  const status = state.stripeStatus ?? '';
  if (['past_due', 'unpaid', 'incomplete', 'paused'].includes(status)) return true;
  return ['active', 'trialing'].includes(status) && state.cancelAtPeriodEnd === true;
}
