import { getSupabaseAdmin } from '../config/supabase.js';
import { withGuard, HttpError } from '../http/guard.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { saveDevices } from '../repositories/push.js';
import { stagingRecipientAllowed } from '../security/staging.js';
import { sendPush, type PushOutcome } from '../services/webPush.js';
import { findDeliveriesDue, findJobsNeedingAttention, paymentsToRemind, todayInBangkok, type JobRow } from '../../../shared/dueJobs.js';
import { messagesFor, readDevices, type PushDevice, type PushMessage } from '../../../shared/webPush.js';

// The morning web notification (owner, 2026-12-02: free accounts too): money due and work to deliver, to every device that
// turned notifications on, one message per thing due. Run every quarter hour from 09:00 (cloudflare/schedule.ts); once
// per account and day (delivery claims). One invocation may only make so many outgoing requests (50, of which a few read
// the accounts), so each run keeps to a budget and the next run takes the rest.

export const PUSH_SEND_BUDGET = 40;

export interface PushAccount { userId: string; devices: PushDevice[] }
export interface PushDependencies {
  now(): Date;
  cronSecret(): string | undefined;
  /** Accounts with a device on, without paused ones. */
  listAccounts(): Promise<PushAccount[]>;
  /** The jobs of these accounts, and keys already claimed today (so a told account costs nothing again). */
  jobsOf(userIds: string[]): Promise<Map<string, JobRow[]>>;
  told(day: string): Promise<Set<string>>;
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  send(device: PushDevice, message: PushMessage): Promise<PushOutcome>;
  drop(userId: string, devices: PushDevice[]): Promise<void>;
}

export async function sendPushReminders(deps: PushDependencies, budget = PUSH_SEND_BUDGET) {
  const day = todayInBangkok(deps.now());
  const result = { processed: 0, sent: 0, failed: 0, skipped: 0, left: 0 };
  const [accounts, told] = await Promise.all([deps.listAccounts(), deps.told(day)]);
  const waiting = accounts.filter(account => account.devices.length && !told.has(`push:${account.userId}:${day}`));
  if (!waiting.length) return result;
  const jobs = await deps.jobsOf(waiting.map(account => account.userId));
  let used = 0;
  for (const account of waiting) {
    // A job added or changed today after 08:00 is news to nobody: the person just typed it.
    const since = Date.parse(`${day}T08:00:00+07:00`);
    const own = (jobs.get(account.userId) || []).filter(job => !(Date.parse((job as { lastActivityAt?: string }).lastActivityAt || '') >= since));
    const money = paymentsToRemind(findJobsNeedingAttention(own, deps.now())), work = findDeliveriesDue(own, deps.now());
    const plan = account.devices.map(device => ({ device, messages: messagesFor(device, money, work, day) }));
    result.processed += 1;
    const sends = plan.reduce((sum, item) => sum + item.messages.length, 0);
    if (!sends) { result.skipped += 1; continue; }
    // the claim, every message, and room to forget a dead device or give the claim back
    const cost = sends + 2;
    // An account too big for any run still goes, alone, in a fresh one (at most 5 devices of 4 messages).
    if (used + cost > budget && used > 0) { result.left += 1; continue; }
    const key = `push:${account.userId}:${day}`;
    used += 1;
    if (!(await deps.claim(key))) { result.skipped += 1; continue; }
    const kept: PushDevice[] = [];
    let delivered = 0, gone = 0;
    for (const { device, messages } of plan) {
      let dead = false;
      for (const message of messages) {
        used += 1;
        const outcome = await deps.send(device, message);
        if (outcome === 'gone') { dead = true; break; }
        if (outcome === 'sent') delivered += 1;
      }
      if (dead) gone += 1; else kept.push(device);
    }
    if (gone) { used += 1; await deps.drop(account.userId, kept); }
    // Something arrived: the day is told, and nothing is sent twice. Nothing arrived: a later run tries again.
    if (delivered) result.sent += 1;
    else if (kept.length) { result.failed += 1; used += 1; await deps.release(key); }
    else result.skipped += 1;
  }
  return result;
}

const database: PushDependencies = {
  now: () => new Date(),
  cronSecret: () => process.env.CRON_SECRET,
  async listAccounts() {
    const db = getSupabaseAdmin();
    const [rows, paused] = await Promise.all([
      db.from('cashflow_private_state').select('user_id,push:data->push').not('data->push', 'is', null).limit(1000),
      db.from('cashflow_account_pauses').select('user_id').eq('state', 'paused'),
    ]);
    if (rows.error) throw rows.error;
    if (paused.error) throw paused.error;
    const off = new Set((paused.data || []).map(row => String((row as { user_id: string }).user_id)));
    return ((rows.data || []) as { user_id: string; push: unknown }[]).filter(row => !off.has(row.user_id)).map(row => ({ userId: row.user_id, devices: readDevices(row.push) }));
  },
  async jobsOf(userIds) {
    const out = new Map<string, JobRow[]>();
    // In batches of 200 (one request each), so the address stays a sensible length.
    for (let start = 0; start < userIds.length; start += 200) {
      const found = await getSupabaseAdmin().from('cashflow_account_snapshot').select('user_id,email,jobs,notif_settings').in('user_id', userIds.slice(start, start + 200));
      if (found.error) throw found.error;
      for (const row of (found.data || []) as { user_id: string; email: string | null; jobs: JobRow[] | null; notif_settings: { alertEmail?: string; lineUserId?: string } | null }[]) {
        if (stagingRecipientAllowed(row.notif_settings?.alertEmail || row.email || '', row.notif_settings?.lineUserId)) out.set(row.user_id, row.jobs || []);
      }
    }
    return out;
  },
  async told(day) {
    const found = await getSupabaseAdmin().from('cashflow_delivery_claims').select('key').like('key', `push:%:${day}`).limit(1000);
    if (found.error) throw found.error;
    return new Set((found.data || []).map(row => String((row as { key: string }).key)));
  },
  claim: claimDelivery,
  release: releaseDelivery,
  send: (device, message) => sendPush(device, message),
  drop: saveDevices,
};

export default withGuard(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  const secret = database.cronSecret();
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  res.json(await sendPushReminders(database));
});
