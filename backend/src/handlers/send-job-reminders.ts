import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { withGuard, HttpError } from '../http/guard.js';
import { claimDelivery, releaseDelivery } from '../repositories/deliveries.js';
import { stagingRecipientAllowed } from '../security/staging.js';
import { sendLineMessagesOutcome, type LineMessage } from '../services/line.js';
import { attemptDelivery, type DeliveryOutcome } from '../services/notificationOutcome.js';
import { jobReminderBubble } from '../services/lineReminders.js';
import { writeReminderLines, type WrittenReminders } from '../services/jobReminderWriter.js';
import { sendDueLineBroadcasts } from './line-broadcast.js';
import { reminderTier, type ReminderSubscription } from '../services/reminderPlan.js';
import { lockHolds } from '../services/licence.js';
import { salesAccess } from '../../../shared/salesSystem.js';
import { sendPush, type PushOutcome } from '../services/webPush.js';
import { loadDevices, saveDevices } from '../repositories/push.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { inWindow } from '../../../shared/deliveryTime.js';
import { minuteWindow, sendableReminders, TIMED_REMINDER_LIMITS, type TimedReminderJob } from '../../../shared/jobReminders.js';
import { plainReminderLine } from '../../../shared/jobReminderWords.js';
import { appointmentReminderLine, appointmentsOf, remindersInMonth, remindersOnDay, type Appointment } from '../../../shared/appointments.js';
import { timedReminderPush, type PushDevice, type PushMessage } from '../../../shared/webPush.js';
import { buildLineUpgradeCard } from '../services/lineUpgrade.js';

// เตือนงานตามวันและเวลา (owner, 2026-12-11: a LINE card for "แจ้งเตือนกูประมาณ 15:30" showed only the date, "ในการ์ดไม่มี
// เวลาบอก"; shared/jobReminders.ts). At the time set on a job's reminder date, one LINE message per job from เลขา.
// In LINE where LINE is the account's (shared/salesSystem.ts: Pro, the week of Pro, and until 11 Jan 2570 accounts made before it), with the month's count of its plan. Where it
// is not, or no LINE is linked, to the devices that turned web notifications on (owner, 2027-01-02: "แบบซื้อขาดไม่มีแจ้งเตือนผ่าน
// LINE แต่ถ้าเพิ่มเว็บไว้หน้าจอโฮมและเปิดแจ้งเตือน ให้แจ้งเตือนผ่านเว็บได้"): no count, no model call, the plain words. Any minute ("แจ้งเตือน 2:10"): run every minute (cloudflare/
// schedule.ts), alone, or first in the quarter hours' delivery reminders run (send-delivery-reminders.ts), which keeps what
// this leaves of the invocation's outgoing requests; a quiet run costs one request. A minute whose run has other jobs, or
// a busy run, leaves its reminders to the next minutes (the 45 before each run are still sent). Once per job, day and time.
// The words are spoken, with a joke that fits the job (owner, 2026-12-11: "ต้องตอบเป็นธรรมชาติสิ ... 6 โมงแล้วนะครับ อย่าลืม
// ส่งงานโปรเจกต์ A นะครับ"): services/jobReminderWriter.ts, one cheap model call per account; shared/jobReminderWords.ts
// without it.
// นัดหมาย (owner, 2026-12-12; shared/appointments.ts): an appointment's reminder rides the same run, claim and monthly count
// as a job's (one quota for both); its words are the plain spoken line, no model call and no taps.

/** Beside the delivery reminders; alone, a run has DELIVERY_SEND_BUDGET's 45. */
export const JOB_REMINDER_BUDGET = 22;
export const JOB_REMINDER_ALONE_BUDGET = 45;
/** One LINE push holds five messages. */
const PER_PUSH = 5;

export interface ReminderJob extends TimedReminderJob { name?: string; client?: string; type?: string; note?: string; postDate?: string | null; isPosted?: boolean;
  pending?: number; remindKind?: string | null; remindNote?: string | null; installments?: { id: string; status?: string; dueDate?: string | null }[];
  /** Set when this is an appointment's reminder, not a job's. */
  appointment?: Appointment }
export interface ReminderAccount { email: string | null; lineUserId?: string | null; userName?: string; alertEmail?: string }
export interface JobReminderDependencies {
  now(): Date;
  cronSecret(): string | undefined;
  /** Jobs whose reminder is on `day` at a time between `from` and `to` (one request). */
  jobsAt(day: string, from: string, to: string): Promise<{ userId: string; job: ReminderJob }[]>;
  /** Appointments whose reminder is on `day` (one request); the run keeps those inside the minute window. */
  appointmentsAt?(day: string): Promise<{ userId: string; appointment: Appointment }[]>;
  /** The accounts' LINE and name (one request). */
  accounts(userIds: string[]): Promise<Map<string, ReminderAccount>>;
  /** Their subscriptions (one request). */
  plans(userIds: string[]): Promise<Map<string, ReminderSubscription>>;
  /** Every timed reminder of theirs in the month, for the plans with a count (one request). */
  monthReminders(userIds: string[], month: string): Promise<Map<string, TimedReminderJob[]>>;
  /** When the account was made, and whether it is paused (one request). */
  person(userId: string): Promise<{ createdAt?: string; paused: boolean }>;
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  sendLine(lineUserId: string, messages: LineMessage[]): Promise<DeliveryOutcome>;
  /** The account's devices with web notifications on (one request), a message to one, and those still alive kept. */
  devices?(userId: string): Promise<PushDevice[]>;
  push?(device: PushDevice, message: PushMessage): Promise<PushOutcome>;
  keepDevices?(userId: string, devices: PushDevice[]): Promise<void>;
  /** เลขา's words for the jobs (at most two requests); none: the plain words. */
  write?(jobs: ReminderJob[]): Promise<WrittenReminders | null>;
}

/** เลขา's words, spoken (shared/jobReminderWords.ts; lines[i] from the writer when it gave one), with the taps of what the
 *  reminder is about (lineReminders.ts jobReminderBubble). The first calls the person by the name they gave
 *  เลขา. More jobs than one push holds: the last message counts the rest. */
export function jobReminderMessages(jobs: ReminderJob[], name?: string, buttons = true, lines: readonly (string | null)[] = []): LineMessage[] {
  const call = name?.trim() ? `คุณ${name.trim().slice(0, 40)} ` : '';
  const one = (job: ReminderJob, index: number): LineMessage => (job.appointment
    ? { type: 'text', text: `${index === 0 ? call : ''}${appointmentReminderLine(job.appointment)}` }
    : jobReminderBubble(`${index === 0 ? call : ''}${lines[index] ?? plainReminderLine(job)}`, job, buttons));
  if (jobs.length <= PER_PUSH) return jobs.map(one);
  return [...jobs.slice(0, PER_PUSH - 1).map(one), { type: 'text', text: `และอีก ${jobs.length - (PER_PUSH - 1)} งานที่ให้เตือนตอนนี้ครับ ดูได้ในแอป` }];
}

export async function sendJobReminders(deps: JobReminderDependencies, budget = JOB_REMINDER_BUDGET) {
  const now = deps.now();
  const day = todayInBangkok(now);
  const window = minuteWindow(now);
  const result = { processed: 0, sent: 0, failed: 0, uncertain: 0, skipped: 0, left: 0, written: 0, aiCostUsd: 0, requests: 1, limitNotes: 0, pushed: 0 };
  // Appointments never hold up the job reminders: a failed read sends the jobs alone and is logged.
  const [jobsDue, appointmentsDue] = await Promise.all([deps.jobsAt(day, window.from, window.to),
    deps.appointmentsAt ? deps.appointmentsAt(day).catch(() => { console.error('job-reminders: appointments could not be read'); return []; }) : []]);
  if (deps.appointmentsAt) result.requests += 2;
  // An appointment that repeats sends each of its times (`apt-…@day`); one read twice (both queries) is sent once.
  const seen = new Set<string>();
  const appointmentTimes = appointmentsDue.flatMap(({ userId, appointment }) => remindersOnDay(appointment, day)
    .filter(time => { const key = `${userId}:${time.id}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .map(time => ({ userId, job: appointmentAsReminder(time) })));
  const due = [...jobsDue, ...appointmentTimes]
    .filter(item => item.job.remindAt?.slice(0, 10) === day && typeof item.job.remindTime === 'string' && inWindow(item.job.remindTime, window))
    // A reminder to deliver work already delivered says nothing new (the automatic 09:00 one, owner 2026-12-13).
    .filter(item => !((item.job as { remindKind?: string | null }).remindKind === 'deliver' && item.job.isPosted === true));
  if (!due.length) return result;
  const byUser = new Map<string, ReminderJob[]>();
  for (const { userId, job } of due) byUser.set(userId, [...(byUser.get(userId) ?? []), job]);
  const userIds = [...byUser.keys()];
  const [accounts, plans, month, lock] = await Promise.all([deps.accounts(userIds), deps.plans(userIds), deps.monthReminders(userIds, day.slice(0, 7)), lockHolds(now)]);
  let used = 4 + (deps.appointmentsAt ? 2 : 0);
  // The earliest time first: whoever a busy run had no room for goes first in the next.
  const order = userIds.sort((a, b) => Math.min(...byUser.get(a)!.map(job => Number(job.remindTime!.replace(':', ''))))
    - Math.min(...byUser.get(b)!.map(job => Number(job.remindTime!.replace(':', '')))));
  for (const userId of order) {
    const jobs = byUser.get(userId)!.sort((a, b) => String(a.remindTime).localeCompare(String(b.remindTime)));
    result.processed += jobs.length;
    const account = accounts.get(userId);
    if (!account || (!account.lineUserId && !deps.devices)) { result.skipped += jobs.length; continue; }
    const cost = 3 + 2 * jobs.length + (deps.write ? 2 : 0);
    if (used + cost > budget && used > 4) { result.left += jobs.length; continue; }
    const claimed: string[] = [];
    try {
      used += 1;
      const person = await deps.person(userId);
      if (person.paused) { result.skipped += jobs.length; continue; }
      const tier = reminderTier(plans.get(userId), person.createdAt, now.getTime());
      const lineUserId = account.lineUserId && salesAccess({ tier, createdAt: person.createdAt, now, lock }).assistant ? account.lineUserId : null;
      if (!lineUserId) {
        const done = await pushReminders(deps, userId, jobs, day);
        used += done.requests; result.pushed += done.pushed; result.skipped += jobs.length - done.pushed;
        continue;
      }
      const limit = TIMED_REMINDER_LIMITS[tier];
      const allowed = limit === null ? null : sendableReminders(month.get(userId) ?? jobs, day.slice(0, 7), limit);
      const sendable: ReminderJob[] = [];
      const capped: ReminderJob[] = [];
      for (const job of jobs) {
        if (allowed && !allowed.has(job.id)) { result.skipped += 1; capped.push(job); continue; }
        // Once per job, day and time: a reminder moved to another minute the same day ("ตั้ง 26 นาทีให้หน่อย" after 03:21 went)
        // is a new one (owner, 2026-12-11: "มันแจ้งแค่รอบเดียว แล้วที่เหลือมันไม่แจ้ง").
        const key = `jobremind:${userId}:${job.id}:${day}:${job.remindTime}`;
        used += 1;
        if (await deps.claim(key)) { claimed.push(key); sendable.push(job); } else result.skipped += 1;
      }
      // Past the month's count (owner, 2026-12-15: "ได้ห้าครั้งก็คือจะตัด แล้วก็จะแนะนำการ์ดเติมโปร"): what was not reminded is
      // said once a month, with the plans.
      let limitNote: LineMessage[] = [];
      if (capped.length && limit !== null) {
        const key = `remindcap:${userId}:${day.slice(0, 7)}`;
        used += 1;
        if (await deps.claim(key)) { claimed.push(key); limitNote = reminderLimitMessages(capped, limit, now); }
      }
      if (!sendable.length && limitNote.length) {
        used += 1;
        const outcome = await deps.sendLine(lineUserId, limitNote);
        if (outcome === 'accepted') result.limitNotes += 1;
        else if (outcome !== 'unknown') for (const key of claimed) { used += 1; await deps.release(key); }
        continue;
      }
      if (!sendable.length) continue;
      let lines: readonly (string | null)[] = [];
      const shown = sendable.length <= PER_PUSH ? sendable : sendable.slice(0, PER_PUSH - 1);
      const forWriter = shown.filter(job => !job.appointment);
      if (deps.write && forWriter.length) {
        used += 2;
        const written = await deps.write(forWriter).catch(() => null);
        if (written) {
          result.aiCostUsd += written.costUsd; result.written += written.lines.filter(Boolean).length;
          // The writer's lines follow the jobs it was given; appointments keep their own words.
          let next = 0;
          lines = shown.map(job => (job.appointment ? null : written.lines[next++] ?? null));
        }
      }
      used += 1;
      // LINE takes five messages a push: the note and its plans card ride along when there is room.
      const withNote = (messages: LineMessage[]) => (limitNote.length && messages.length + limitNote.length <= 5 ? [...messages, ...limitNote] : messages);
      let outcome = await deps.sendLine(lineUserId, withNote(jobReminderMessages(sendable, account.userName, true, lines)));
      // LINE refused the message with buttons: the words alone, once.
      if (outcome === 'rejected') { used += 1; outcome = await deps.sendLine(lineUserId, jobReminderMessages(sendable, account.userName, false, lines)); }
      if (outcome === 'accepted') { result.sent += sendable.length; if (limitNote.length) result.limitNotes += 1; }
      // It may have arrived: the claims stay, so nothing comes twice.
      else if (outcome === 'unknown') result.uncertain += sendable.length;
      else {
        if (outcome === 'rejected') result.failed += sendable.length; else result.skipped += sendable.length;
        for (const key of claimed) { used += 1; await deps.release(key); }
      }
    } catch {
      result.failed += 1;
      for (const key of claimed) { used += 1; try { await deps.release(key); } catch { console.error('Job reminder claim release failed'); } }
      console.error('Job reminder account failed');
    }
  }
  result.requests = used;
  result.aiCostUsd = Math.round(result.aiCostUsd * 1e6) / 1e6;
  return result;
}

/** The reminders of one account to its own devices, each once (the same claim as in LINE). Nothing arrived: a later run tries again. */
async function pushReminders(deps: JobReminderDependencies, userId: string, jobs: ReminderJob[], day: string): Promise<{ pushed: number; requests: number }> {
  if (!deps.devices || !deps.push) return { pushed: 0, requests: 0 };
  let devices = await deps.devices(userId), requests = 1, pushed = 0;
  const found = devices.length;
  for (const job of jobs) {
    if (!devices.length) break;
    const key = `jobremind:${userId}:${job.id}:${day}:${job.remindTime}`;
    requests += 1;
    if (!await deps.claim(key)) continue;
    const words = job.appointment ? appointmentReminderLine(job.appointment) : plainReminderLine(job);
    const sent = await Promise.all(devices.map(device => deps.push!(device, timedReminderPush(device, { id: job.id, words, appointment: Boolean(job.appointment) }, `${day}-${job.remindTime}`))));
    requests += devices.length;
    devices = devices.filter((_, index) => sent[index] !== 'gone');
    if (sent.includes('sent')) pushed += 1;
    else { requests += 1; await deps.release(key); }
  }
  if (devices.length < found && deps.keepDevices) { requests += 1; await deps.keepDevices(userId, devices).catch(() => console.error('job-reminders: devices could not be kept')); }
  return { pushed, requests };
}

interface JobRowData { data: ReminderJob; user_id: string }

/** The month's reminders are used up: which were not sent, once, and the plans card. */
export function reminderLimitMessages(capped: ReminderJob[], limit: number, now: Date): LineMessage[] {
  const names = [...new Set(capped.map(job => job.name || 'งาน'))].slice(0, 3).join(' ');
  return [
    { type: 'text', text: `เดือนนี้เลขาเตือนใน LINE ครบ ${limit} ครั้งแล้วครับ ${names} เลยยังไม่ได้เตือน ถ้าอยากให้เตือนทุกครั้ง สมัคร Pro ได้จากการ์ดด้านล่างครับ` },
    buildLineUpgradeCard('reminders', now),
  ];
}

/** An appointment in the shape the run sends and counts (its id never matches a job's). */
export function appointmentAsReminder(appointment: Appointment): ReminderJob {
  return { id: appointment.id, name: appointment.title, remindAt: appointment.remindAt ?? null, remindTime: appointment.remindTime ?? null, appointment };
}

/** Accounts' appointments with a reminder on `day`, or in `month` (YYYY-MM), read from their settings documents. */
async function settingsAppointments(filter: { day?: string; userIds?: string[]; repeating?: boolean }): Promise<{ userId: string; appointment: Appointment }[]> {
  let query = getSupabaseAdmin().from('cashflow_documents').select('user_id,appointments:data->appointments').eq('id', 'settings')
    .not('data->appointments', 'is', null);
  if (filter.userIds) query = query.in('user_id', filter.userIds.slice(0, 200));
  if (filter.day) query = query.contains('data->appointments', JSON.stringify([{ remindAt: filter.day }]));
  if (filter.repeating) query = query.contains('data->appointments', JSON.stringify([{ repeat: {} }]));
  const found = await query.limit(500);
  if (found.error) throw found.error;
  return ((found.data || []) as { user_id: string; appointments: unknown }[])
    .flatMap(row => appointmentsOf({ appointments: row.appointments }).map(appointment => ({ userId: String(row.user_id), appointment })));
}

export const jobReminderDatabase: JobReminderDependencies = {
  now: () => new Date(),
  cronSecret: () => process.env.CRON_SECRET,
  async jobsAt(day, from, to) {
    const found = await getSupabaseAdmin().from('cashflow_jobs').select('user_id,data')
      .eq('data->>remindAt', day).gte('data->>remindTime', from).lte('data->>remindTime', to).limit(300);
    if (found.error) throw found.error;
    return ((found.data || []) as JobRowData[]).map(row => ({ userId: String(row.user_id), job: row.data }));
  },
  // The day's reminders, and every account with one that repeats (its times are worked out in the run).
  appointmentsAt: async day => (await Promise.all([settingsAppointments({ day }), settingsAppointments({ repeating: true })])).flat(),
  async accounts(userIds) {
    const found = await getSupabaseAdmin().from('cashflow_account_snapshot').select('user_id,email,notif_settings').in('user_id', userIds.slice(0, 200));
    if (found.error) throw found.error;
    const out = new Map<string, ReminderAccount>();
    for (const row of (found.data || []) as { user_id: string; email: string | null; notif_settings: ReminderAccount | null }[]) {
      const notif = row.notif_settings ?? { email: null };
      if (!stagingRecipientAllowed(notif.alertEmail || row.email || '', notif.lineUserId)) continue;
      out.set(row.user_id, { email: row.email, lineUserId: notif.lineUserId, userName: notif.userName });
    }
    return out;
  },
  async plans(userIds) {
    const found = await getSupabaseAdmin().from('subscriptions').select('user_id,status,plan,current_period_end').in('user_id', userIds);
    if (found.error) throw found.error;
    return new Map((found.data || []).map(row => [String(row.user_id), { status: row.status, plan: row.plan, current_period_end: row.current_period_end }] as const));
  },
  async monthReminders(userIds, month) {
    const found = await getSupabaseAdmin().from('cashflow_jobs').select('user_id,data').in('user_id', userIds)
      .like('data->>remindAt', `${month}-%`).not('data->>remindTime', 'is', null).limit(2000);
    if (found.error) throw found.error;
    const out = new Map<string, TimedReminderJob[]>();
    for (const row of (found.data || []) as JobRowData[]) out.set(String(row.user_id), [...(out.get(String(row.user_id)) ?? []), row.data]);
    // Appointments share the count (owner, 2026-12-12).
    const appointments = await settingsAppointments({ userIds }).catch(() => { console.error('job-reminders: appointments could not be counted'); return []; });
    const byUser = new Map<string, Appointment[]>();
    for (const { userId, appointment } of appointments) byUser.set(userId, [...(byUser.get(userId) ?? []), appointment]);
    // Each time of one that repeats counts (owner, 2026-12-15).
    for (const [userId, list] of byUser) for (const time of remindersInMonth(list, month)) out.set(userId, [...(out.get(userId) ?? []), appointmentAsReminder(time)]);
    return out;
  },
  async person(userId) {
    const account = await getSupabaseAdmin().auth.admin.getUserById(userId);
    if (account.error) throw account.error;
    return { createdAt: account.data.user?.created_at, paused: account.data.user?.app_metadata?.account_paused === true };
  },
  claim: claimDelivery,
  release: releaseDelivery,
  sendLine: (lineUserId, messages) => attemptDelivery(() => sendLineMessagesOutcome(lineUserId, messages, randomUUID())),
  devices: loadDevices,
  push: (device, message) => sendPush(device, message),
  keepDevices: saveDevices,
  write: jobs => writeReminderLines(jobs, { apiKey: process.env.GEMINI_API_KEY?.trim() }),
};

export default withGuard(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  const secret = jobReminderDatabase.cronSecret();
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  // A LINE post set for a time (handlers/line-broadcast.ts) goes first, one request when none waits. A minute that sends
  // one leaves the job reminders to the next minute, which still sends the 45 before it.
  const broadcast = await sendDueLineBroadcasts().catch(() => { console.error('Timed LINE post check failed'); return { due: 0, sent: 0, delivered: 0 }; });
  // Receipts sent together whose one card did not come (a picture's run died): sent from what was saved (lineSlipSet.ts).
  // One request when none waits.
  const slipSets = await (await import('../services/lineSlipSet.js')).sendOverdueSlipSets().catch(() => { console.error('Overdue slip set check failed'); return 0; });
  if (broadcast.sent) { res.json({ broadcast, slipSets }); return; }
  res.json({ ...(await sendJobReminders(jobReminderDatabase, JOB_REMINDER_ALONE_BUDGET - 1 - (slipSets ? 4 : 1))), broadcast, slipSets });
});
