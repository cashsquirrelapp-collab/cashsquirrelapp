import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { HttpError } from '../http/guard.js';
import type { PlanTier } from '../../../shared/plans.js';
import { LOCK_FROM, LOCKED_CODE, LOCKED_TEXT, lockStarted, salesAccess, type SalesAccess } from '../../../shared/salesSystem.js';
import { trialEndsAt } from '../../../shared/trial.js';
import { licenceSold } from './prepaidPlans.js';
import { licenceReady } from './proMonthPrice.js';
import { accountOf, reminderTier } from './reminderPlan.js';
import { planTierForUser } from './vault.js';

// Who may do what since January 2570 (owner, 2027-01-03: shared/salesSystem.ts). The server decides; the app only shows it.

/** The lock on new records, from 11 Jan 2570; KRAROK_SALES_LOCK=off switches it off without a release. */
export const salesLockOn = (env: Record<string, unknown> = process.env): boolean => env.KRAROK_SALES_LOCK !== 'off';
/** Whether the lock's day has come. Before it nothing asks the database anything more than it did. */
export const salesLocked = (now: Date | number = Date.now()): boolean => salesLockOn() && lockStarted(now);
/** Whether the lock holds: its day has come and ซื้อขาด can really be bought (services/proMonthPrice.ts), so nobody is ever
 *  stopped for not paying what they have no way to pay. */
export const lockHolds = async (now: Date | number = Date.now()): Promise<boolean> => salesLocked(now) && await licenceReady(+now);

/**
 * Whether the account has paid once: ซื้อขาด, or a plan at any time (owner: "คนที่ซื้อ Pro ได้สิทธิ์ซื้อขาดไปด้วย ...
 * เลิก Pro แล้วยังใช้เว็บต่อได้"). A refunded payment does not count; a plan the owner gave by hand is not a purchase.
 * Members of Plus, sold until 2 Jan 2570, count as well (they paid more than ซื้อขาด costs).
 */
export async function hasWebLicence(userId: string): Promise<boolean> {
  const db = getSupabaseAdmin();
  const [orders, cycles, older] = await Promise.all([
    db.from('cashflow_prepaid_orders').select('id').eq('user_id', userId).eq('status', 'paid').limit(1),
    db.from('cashflow_card_cycles').select('invoice_id').eq('user_id', userId).eq('refunded', false).limit(1),
    // Payments from before the one-time orders (20 Oct 2569).
    db.from('subscriptions').select('stripe_entitled_until,promptpay_entitled_until,legacy_current_period_end').eq('user_id', userId).maybeSingle(),
  ]);
  const failed = orders.error || cycles.error || older.error;
  if (failed) throw failed;
  const row = older.data as Record<string, string | null> | null;
  return Boolean(orders.data?.length || cycles.data?.length
    || row?.stripe_entitled_until || row?.promptpay_entitled_until || row?.legacy_current_period_end);
}

export interface AccountAccess extends SalesAccess { tier: PlanTier }

/** What the account may do now. A licence that cannot be read counts as one: nobody who paid is ever locked out by a failure. */
export async function accessOf(user: Pick<User, 'id' | 'created_at'>, now = Date.now(),
  deps: { tier?: typeof planTierForUser; licence?: typeof hasWebLicence } = {}): Promise<AccountAccess> {
  const lock = await lockHolds(now);
  const [tier, licence] = await Promise.all([
    (deps.tier ?? planTierForUser)(user),
    !lock && !deps.licence ? true : (deps.licence ?? hasWebLicence)(user.id).catch(error => {
      console.error('licence: could not be read', { code: (error as { code?: string })?.code });
      return true;
    }),
  ]);
  return { tier, ...salesAccess({ tier, licence, createdAt: user.created_at, now, lock }) };
}

/** The same for an account known by its id alone (LINE, the scheduled jobs). */
export async function accessOfId(userId: string, now = Date.now()): Promise<AccountAccess> {
  const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(userId);
  if (error || !data?.user) throw error ?? new Error('auth user missing');
  return accessOf(data.user, now);
}

/** Refuses a new record of an account that has paid nothing, while the lock holds. Otherwise no reads at all. */
export async function requireAdding(user: Pick<User, 'id' | 'created_at'>, now = Date.now()): Promise<void> {
  if (!salesLocked(now)) return;
  if (!(await accessOf(user, now)).add) throw new HttpError(402, LOCKED_TEXT, LOCKED_CODE);
}
export async function requireAddingId(userId: string, now = Date.now()): Promise<void> {
  if (!salesLocked(now)) return;
  if (!(await accessOfId(userId, now)).add) throw new HttpError(402, LOCKED_TEXT, LOCKED_CODE);
}
// Every LINE message asks, so an answer that is yes is remembered in this Worker until it could change: until the lock for an account
// that keeps LINE, to the end of its week for a new one, ten minutes for a paid plan. A no is never remembered.
const openUntil = new Map<string, number>();
const PAID_REMEMBERED_MS = 10 * 60_000;
export const forgetAssistantOpen = () => openUntil.clear();
/** Whether LINE and เลขา answer this account: Pro's, a new account's week, and until the lock every account made before it. */
export async function assistantOpenFor(userId: string, now = Date.now(), read: typeof accountOf = accountOf): Promise<boolean> {
  if ((openUntil.get(userId) ?? 0) > now) return true;
  const { sub, createdAt } = await read(userId);
  const tier = reminderTier(sub, createdAt, now);
  const { assistant } = salesAccess({ tier, createdAt, now, lock: await lockHolds(now) });
  if (assistant) {
    if (openUntil.size > 5000) openUntil.clear();
    openUntil.set(userId, tier === 'free' ? Math.max(LOCK_FROM, now + 60_000) : Math.max(trialEndsAt(createdAt)?.getTime() ?? 0, now + PAID_REMEMBERED_MS));
  }
  return assistant;
}

/**
 * Whose limits the website uses (documents a month, space for files, the brand on documents). Where ซื้อขาด is sold, an account
 * with it and no plan has Plus's (shared/plans.ts). Never what LINE or เลขา may do.
 */
export async function limitTierForUser(user: Pick<User, 'id' | 'created_at'>): Promise<PlanTier> {
  const tier = await planTierForUser(user);
  if (tier !== 'free' || !licenceSold()) return tier;
  return (await hasWebLicence(user.id).catch(() => false)) ? 'plus' : 'free';
}
