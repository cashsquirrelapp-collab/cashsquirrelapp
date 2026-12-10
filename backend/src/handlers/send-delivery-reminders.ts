import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { withGuard, HttpError } from '../http/guard.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { patchPrivate } from '../repositories/accounts.js';
import { stagingRecipientAllowed } from '../security/staging.js';
import { sendLineMessagesToEmailOutcome, type LineMessage } from '../services/line.js';
import { attemptDelivery, type DeliveryOutcome } from '../services/notificationOutcome.js';
import { buildMorningMessages } from '../services/lineReminders.js';
import { remindersAllowed, type ReminderSubscription } from '../services/reminderPlan.js';
import { findDeliveriesDue, todayInBangkok, type DeliveryDue, type JobRow } from '../../../shared/dueJobs.js';
import { deliveryReminderOn } from '../../../shared/notifDefaults.js';
import { deliveryAtMorning, deliveryTime, dueWindow, inWindow } from '../../../shared/deliveryTime.js';
import { sendDigestEmail } from './send-overdue-digest.js';
import { jobReminderDatabase, sendJobReminders } from './send-job-reminders.js';

// เตือนส่งงาน at the time the person chose (owner, 2026-12-11: "ไม่จำเป็นต้องแจ้ง 8 โมงเช้า ... ก่อนส่งงาน ... สามารถปรับได้
// เป็นอิสระ"; set in ตั้งค่า › การแจ้งเตือน or by telling เลขา in LINE, shared/deliveryTime.ts). The same messages as the
// 08:00 reminder's first part, one per job with ส่งแล้ว / ยังไม่ส่ง, in LINE (by email for an account without LINE); the
// 08:00 reminder keeps money due and เลขา's notes (send-overdue-digest.ts). Run on every quarter hour (cloudflare/
// schedule.ts), once per account and day. One invocation may make 50 outgoing requests: each run keeps to a budget, and
// the times of the three quarter hours before are sent by the next runs when a run had no room for them.

export const DELIVERY_SEND_BUDGET = 45;
/** The person lookup, the claim, a LINE push and its retry without buttons, and the day's mark. */
const PER_ACCOUNT = 5;

interface NotifRow {
  enabled?: boolean;
  dailyDigestEnabled?: boolean;
  deliveryReminderEnabled?: boolean;
  deliveryReminderTime?: string;
  userName?: string;
  alertEmail?: string;
  lineUserId?: string | null;
  /** The day เตือนส่งงาน went out at the person's own time (private state). */
  lastDeliveryReminderDate?: string;
}
export interface DeliveryAccount { userId: string; email: string | null; jobs: JobRow[]; notif: NotifRow }
export interface DeliveryDependencies {
  now(): Date;
  cronSecret(): string | undefined;
  /** Accounts whose chosen time is between `from` and `to`, with their jobs and settings (two requests). */
  accountsAt(from: string, to: string): Promise<DeliveryAccount[]>;
  /** Their subscriptions (one request). */
  plans(userIds: string[]): Promise<Map<string, ReminderSubscription>>;
  /** When the account was made, and whether it is paused (one request). */
  person(userId: string): Promise<{ createdAt?: string; paused: boolean }>;
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  sendLine(email: string, messages: LineMessage[], lineUserId: string): Promise<DeliveryOutcome>;
  sendEmail(to: string, deliveries: DeliveryDue[]): Promise<DeliveryOutcome>;
  mark(userId: string, day: string): Promise<void>;
}

export async function sendDeliveryReminders(deps: DeliveryDependencies, budget = DELIVERY_SEND_BUDGET) {
  const now = deps.now();
  const day = todayInBangkok(now);
  const window = dueWindow(now);
  const result = { processed: 0, sent: 0, failed: 0, uncertain: 0, markerFailed: 0, skipped: 0, left: 0 };
  const due: { account: DeliveryAccount; deliveries: DeliveryDue[] }[] = [];
  for (const account of await deps.accountsAt(window.from, window.to)) {
    // 08:00 is the morning reminder's (send-overdue-digest.ts); what is saved must still be in this run's window.
    if (deliveryAtMorning(account.notif) || !inWindow(deliveryTime(account.notif), window)) continue;
    result.processed += 1;
    if (!deliveryReminderOn(account.notif) || account.notif.lastDeliveryReminderDate === day) { result.skipped += 1; continue; }
    const deliveries = findDeliveriesDue(account.jobs, now);
    if (!deliveries.length) { result.skipped += 1; continue; }
    due.push({ account, deliveries });
  }
  if (!due.length) return result;
  // The earliest time first: whoever a busy run had no room for goes first in the next.
  due.sort((a, b) => deliveryTime(a.account.notif).localeCompare(deliveryTime(b.account.notif)));
  const plans = await deps.plans(due.map(item => item.account.userId));
  let used = 3;
  for (const { account, deliveries } of due) {
    if (used + PER_ACCOUNT > budget) { result.left += 1; continue; }
    const key = `delivery:${account.userId}:${day}`;
    let claimed = false, sent = false;
    try {
      used += 1;
      const person = await deps.person(account.userId);
      if (person.paused || !remindersAllowed(plans.get(account.userId), person.createdAt, now.getTime())) { result.skipped += 1; continue; }
      used += 1;
      claimed = await deps.claim(key);
      if (!claimed) { result.skipped += 1; continue; }
      let outcome: DeliveryOutcome = 'skipped';
      const lineUserId = account.notif.lineUserId;
      if (lineUserId) {
        used += 1;
        outcome = await deps.sendLine(account.email ?? '', buildMorningMessages({ deliveries, name: account.notif.userName }).messages, lineUserId);
        // LINE refusing the buttons still lets the reminder through, as the same words without them.
        if (outcome === 'rejected') {
          used += 1;
          outcome = await deps.sendLine(account.email ?? '', buildMorningMessages({ deliveries, name: account.notif.userName, buttons: false }).messages, lineUserId);
        }
      } else {
        const to = account.notif.alertEmail || account.email;
        if (to) { used += 1; outcome = await deps.sendEmail(to, deliveries); }
      }
      if (outcome === 'accepted') {
        sent = true;
        result.sent += 1;
        used += 1;
        await deps.mark(account.userId, day);
      } else if (outcome === 'unknown') {
        // It may have arrived: the claim stays, so nobody gets it twice.
        result.uncertain += 1;
      } else {
        if (outcome === 'rejected') result.failed += 1; else result.skipped += 1;
        used += 1;
        await deps.release(key);
      }
    } catch {
      // After a send the claim stays: the reminder arrived and only the day's mark is missing.
      if (sent) result.markerFailed += 1;
      else {
        result.failed += 1;
        if (claimed) { try { await deps.release(key); } catch { console.error('Delivery reminder claim release failed'); } }
      }
      console.error('Delivery reminder account failed', { sent });
    }
  }
  return result;
}

const database: DeliveryDependencies = {
  now: () => new Date(),
  cronSecret: () => process.env.CRON_SECRET,
  async accountsAt(from, to) {
    const db = getSupabaseAdmin();
    // The chosen time is a public preference (the notif_settings document); only those accounts are read in full.
    const chosen = await db.from('cashflow_documents').select('user_id').eq('id', 'notif_settings')
      .gte('data->>deliveryReminderTime', from).lte('data->>deliveryReminderTime', to).limit(1000);
    if (chosen.error) throw chosen.error;
    const ids = (chosen.data || []).map(row => String((row as { user_id: string }).user_id));
    if (!ids.length) return [];
    const found = await db.from('cashflow_account_snapshot').select('user_id,email,jobs,notif_settings').in('user_id', ids.slice(0, 200));
    if (found.error) throw found.error;
    return ((found.data || []) as { user_id: string; email: string | null; jobs: JobRow[] | null; notif_settings: NotifRow | null }[])
      .filter(row => stagingRecipientAllowed(row.notif_settings?.alertEmail || row.email || '', row.notif_settings?.lineUserId))
      .map(row => ({ userId: row.user_id, email: row.email, jobs: row.jobs || [], notif: row.notif_settings || {} }));
  },
  async plans(userIds) {
    const found = await getSupabaseAdmin().from('subscriptions').select('user_id,status,plan,current_period_end').in('user_id', userIds);
    if (found.error) throw found.error;
    return new Map((found.data || []).map(row => [String(row.user_id), { status: row.status, plan: row.plan, current_period_end: row.current_period_end }] as const));
  },
  async person(userId) {
    const account = await getSupabaseAdmin().auth.admin.getUserById(userId);
    if (account.error) throw account.error;
    return { createdAt: account.data.user?.created_at, paused: account.data.user?.app_metadata?.account_paused === true };
  },
  claim: claimDelivery,
  release: releaseDelivery,
  sendLine: (email, messages, lineUserId) => attemptDelivery(() => sendLineMessagesToEmailOutcome(email, messages, lineUserId, randomUUID())),
  sendEmail: (to, deliveries) => attemptDelivery(() => sendDigestEmail(to, [], deliveries)),
  mark: (userId, day) => patchPrivate(userId, { lastDeliveryReminderDate: day }),
};

export default withGuard(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  const secret = database.cronSecret();
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  // เตือนงานตามวันและเวลา first (send-job-reminders.ts): what it leaves of the budget is the delivery reminders'. A failure in
  // one never stops the other.
  let jobs: Awaited<ReturnType<typeof sendJobReminders>> | null = null;
  try { jobs = await sendJobReminders(jobReminderDatabase); } catch { console.error('Job reminders failed'); }
  const deliveries = await sendDeliveryReminders(database, DELIVERY_SEND_BUDGET - (jobs ? jobs.requests : 1));
  // The scheduled log reads the top-level counts (both together); each part is beside them.
  const sum = (key: 'processed' | 'sent' | 'failed' | 'uncertain' | 'skipped') => deliveries[key] + (jobs ? jobs[key] : 0);
  res.json({ processed: sum('processed'), sent: sum('sent'), failed: sum('failed') + (jobs ? 0 : 1), uncertain: sum('uncertain'),
    skipped: sum('skipped'), markerFailed: deliveries.markerFailed, deliveries, jobs });
});
