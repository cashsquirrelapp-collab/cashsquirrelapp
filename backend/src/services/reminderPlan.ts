import { inFreeTrial } from '../../../shared/trial.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { planTierOf, type PlanTier } from '../../../shared/plans.js';

export interface ReminderSubscription { status: string; plan: string | null; current_period_end: string | null }

/** A paid plan, an owner's grant or the trial: the daily reminders are Plus's as well as Pro's (shared/plans.ts
 *  PLAN_LIMITS.dailyReminders). The 08:00 reminder and เตือนส่งงาน at the person's own time ask the same question. */
export function remindersAllowed(sub: ReminderSubscription | undefined, createdAt: string | undefined, now = Date.now()): boolean {
  if (['admin_revoked', 'admin_removed'].includes(sub?.plan || '')) return false;
  const isAdminGrant = sub?.status === 'active' && sub.plan === 'admin_grant';
  const isPaidActive = sub?.status === 'active' && !!sub.current_period_end && new Date(sub.current_period_end).getTime() > now;
  return inFreeTrial(createdAt, now) || isAdminGrant || isPaidActive;
}

export async function accountOf(userId: string): Promise<{ sub: ReminderSubscription | undefined; createdAt: string | undefined }> {
  const db = getSupabaseAdmin();
  const [sub, account] = await Promise.all([
    db.from('subscriptions').select('status,plan,current_period_end').eq('user_id', userId).maybeSingle(),
    db.auth.admin.getUserById(userId),
  ]);
  if (sub.error) throw sub.error;
  if (account.error) throw account.error;
  return { sub: (sub.data ?? undefined) as ReminderSubscription | undefined, createdAt: account.data.user?.created_at };
}

/** The same question for one account, read from its subscription and when it was made (two requests). */
export async function remindersAllowedFor(userId: string): Promise<boolean> {
  const { sub, createdAt } = await accountOf(userId);
  return remindersAllowed(sub, createdAt);
}

/** The account's plan for the timed job reminders' monthly count (shared/jobReminders.ts): the trial counts as Pro. */
export function reminderTier(sub: ReminderSubscription | undefined, createdAt: string | undefined, now = Date.now()): PlanTier {
  return planTierOf({ sub, trial: inFreeTrial(createdAt, now), now });
}

export async function reminderTierFor(userId: string): Promise<PlanTier> {
  const { sub, createdAt } = await accountOf(userId);
  return reminderTier(sub, createdAt);
}
