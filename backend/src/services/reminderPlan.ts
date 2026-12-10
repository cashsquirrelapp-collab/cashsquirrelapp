import { inFreeTrial } from '../../../shared/trial.js';

export interface ReminderSubscription { status: string; plan: string | null; current_period_end: string | null }

/** A paid plan, an owner's grant or the trial: the daily reminders are Plus's as well as Pro's (shared/plans.ts
 *  PLAN_LIMITS.dailyReminders). The 08:00 reminder and เตือนส่งงาน at the person's own time ask the same question. */
export function remindersAllowed(sub: ReminderSubscription | undefined, createdAt: string | undefined, now = Date.now()): boolean {
  if (['admin_revoked', 'admin_removed'].includes(sub?.plan || '')) return false;
  const isAdminGrant = sub?.status === 'active' && sub.plan === 'admin_grant';
  const isPaidActive = sub?.status === 'active' && !!sub.current_period_end && new Date(sub.current_period_end).getTime() > now;
  return inFreeTrial(createdAt, now) || isAdminGrant || isPaidActive;
}
