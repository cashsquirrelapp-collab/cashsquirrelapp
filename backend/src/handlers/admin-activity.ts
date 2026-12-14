import { createHmac } from 'node:crypto';
import { z } from 'zod';
import type { AnalyticsRange } from '../../../shared/adminAnalytics.js';
import { readActivity, summarizeActivity, bangkokDate, type StoredActivity } from '../../../shared/userActivity.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sessionSecret } from '../config/env.js';
import { HttpError, withGuard } from '../http/guard.js';
import { systemRole } from '../repositories/roles.js';
import { rateLimit } from '../security/rateLimit.js';
import { requireUser } from '../security/session.js';
import { adminLevel } from '../security/adminAnalyticsAccess.js';
import { planStatusOf } from './admin-analytics.js';
import { personOf, signupFeed } from '../services/signupFeed.js';
import { fillLinePictures, lineCensus, type PictureUser } from '../services/linePictures.js';
import { lineKeyOf } from '../services/lineActivity.js';
import { loadProblemReport } from '../services/assistantProblems.js';
import { signupFunnel } from '../services/signupFunnel.js';
import { FUNNEL_SPANS, type FunnelSpan } from '../../../shared/signupFunnel.js';
import { PROBLEM_DAYS } from '../../../shared/assistantProblems.js';
import { LINE_ACTIVITY_KEEP_DAYS, LINE_ACTIVITY_PREFIX, LINE_SEEN_PREFIX, LINE_SPARK_DAYS, summarizeLineActivity } from '../../../shared/lineActivity.js';

// The admin page's ผู้ใช้งาน view (owner, 2026-11-03): for every account, when it was last active, how long it has been
// away, how often and at what time of day it uses the app. The owner and team admins (2026-11-04). Read from
// what is already kept: the presence heartbeat, pages opened (cashflow_usage_daily), the visits the heartbeat keeps
// (shared/userActivity.ts) and the last sign-in.

const querySchema = z.object({ range: z.coerce.number().pipe(z.union([z.literal(7), z.literal(30), z.literal(90)])).default(30) });
type Db = ReturnType<typeof getSupabaseAdmin>;

async function loadAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 30_000; from += 1000) {
    const result = await fetchPage(from, from + 999);
    if (result.error) throw result.error;
    const page = result.data || [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
  throw new Error('Activity data exceeds the complete-report limit');
}

/** The last sign-in, and who each account is: the picture (Google's, else LINE's: linePictures.ts), and the sign-in
 *  address for the owner only. */
async function lastSignIns(db: Db, withEmail: boolean): Promise<{ signIns: Map<string, string>; people: Map<string, { avatarUrl: string | null; email: string | null }> }> {
  const signIns = new Map<string, string>();
  const people = new Map<string, { avatarUrl: string | null; email: string | null }>();
  const users: (PictureUser & { last_sign_in_at?: string | null })[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...(data.users as (PictureUser & { last_sign_in_at?: string | null })[]));
    if (data.users.length < 1000) break;
  }
  // Accounts opened or linked through LINE get their LINE picture, asked once a week at most (best effort).
  const links = await loadAll<{ user_id: string; line_user_id: string }>((a, b) => db.from('cashflow_line_links').select('user_id,line_user_id').order('user_id').range(a, b) as never).catch(() => []);
  const lineOf = new Map(links.map(row => [row.user_id, row.line_user_id] as const));
  if (links.length) {
    await fillLinePictures(users, lineOf).catch(error => console.error('line-pictures: fill stopped', String((error as { message?: unknown })?.message ?? '').slice(0, 80)));
    console.log(lineCensus(users, lineOf, Date.now()));
  } else console.log('line-pictures census: no linked accounts read');
  for (const user of users) {
    if (user.last_sign_in_at) signIns.set(user.id, user.last_sign_in_at);
    const person = personOf(user as Parameters<typeof personOf>[0], withEmail);
    if (person.avatarUrl || person.email) people.set(user.id, person);
  }
  return { signIns, people };
}

/** The LINE view (shared/lineActivity.ts): the linked accounts, every counted event of the range (and the last 14 days for
 *  each person's chart), the once-a-day marks from before counting began, and เลขา's model answers in LINE. */
async function lineActivity(db: Db, range: AnalyticsRange, withEmail: boolean) {
  const now = new Date();
  const today = bangkokDate(now.getTime());
  const back = (days: number) => { const day = new Date(`${today}T00:00:00Z`); day.setUTCDate(day.getUTCDate() - days); return day.toISOString().slice(0, 10); };
  const fromDate = back(Math.max(range, LINE_SPARK_DAYS) - 1);
  // Older rows go (best effort): LINE_ACTIVITY_KEEP_DAYS days are kept.
  // Rows are picked by their prefix with LIKE, never by a range ending in ';' (owner, 2026-12-14: the LINE view showed 0
  // messages for everyone): the database sorts text by its language rules, which skip ':' and ';', so 'la:2026-…' never
  // came before 'la;' and every read came back empty.
  void Promise.resolve(db.from('cashflow_delivery_claims').delete().like('key', `${LINE_ACTIVITY_PREFIX}%`).lt('key', `${LINE_ACTIVITY_PREFIX}${back(LINE_ACTIVITY_KEEP_DAYS)}`)).catch(() => undefined);
  const fromIso = new Date(Date.parse(`${fromDate}T00:00:00Z`) - 7 * 3600_000).toISOString();
  type Profile = { user_id: string; public_id: string; display_name: string; created_at: string };
  type Subscription = { user_id: string; status: string; plan: string | null; current_period_end: string | null };
  const [links, events, seen, ai, profiles, subscriptions, states, auth] = await Promise.all([
    loadAll<{ user_id: string; line_user_id: string }>((a, b) => db.from('cashflow_line_links').select('user_id,line_user_id').order('user_id').range(a, b) as never),
    loadAll<{ key: string; created_at: string }>((a, b) => db.from('cashflow_delivery_claims').select('key,created_at').like('key', `${LINE_ACTIVITY_PREFIX}%`).gte('key', `${LINE_ACTIVITY_PREFIX}${fromDate}`).order('key').range(a, b) as never),
    loadAll<{ key: string; created_at: string }>((a, b) => db.from('cashflow_delivery_claims').select('key,created_at').like('key', `${LINE_SEEN_PREFIX}%`).order('key').range(a, b) as never),
    loadAll<{ user_id: string; tokens: number | null; created_at: string }>((a, b) => db.from('cashflow_ai_usage').select('user_id,tokens,created_at').eq('status', 'settled').eq('routing->>channel', 'line').gte('created_at', fromIso).order('created_at').range(a, b) as never)
      .catch(() => [] as { user_id: string; tokens: number | null; created_at: string }[]),
    loadAll<Profile>((a, b) => db.from('cashflow_profiles').select('user_id,public_id,display_name,created_at').order('created_at', { ascending: false }).range(a, b) as never),
    loadAll<Subscription>((a, b) => db.from('subscriptions').select('user_id,status,plan,current_period_end').order('updated_at', { ascending: false }).range(a, b) as never),
    loadAll<{ user_id: string; lineSeenAt: unknown }>((a, b) => db.from('cashflow_private_state').select('user_id,lineSeenAt:data->lineSeenAt').order('user_id').range(a, b) as never),
    lastSignIns(db, withEmail).catch(() => ({ signIns: new Map<string, string>(), people: new Map<string, { avatarUrl: string | null; email: string | null }>() })),
  ]);
  const subscriptionBy = new Map<string, Subscription>();
  for (const row of subscriptions) if (!subscriptionBy.has(row.user_id)) subscriptionBy.set(row.user_id, row);
  const lineSeenAt = new Map<string, string>();
  for (const row of states) if (typeof row.lineSeenAt === 'string' && Number.isFinite(Date.parse(row.lineSeenAt))) lineSeenAt.set(row.user_id, row.lineSeenAt);
  const keys = new Map<string, string>();
  return summarizeLineActivity({
    links, events, seen, ai, profiles, lineSeenAt, people: auth.people, range, now,
    lineKeyOf: id => { let key = keys.get(id); if (!key) { key = lineKeyOf(id); keys.set(id, key); } return key; },
    plans: new Map(profiles.map(profile => [profile.user_id, planStatusOf(profile, subscriptionBy.get(profile.user_id), now.getTime())] as const)),
  });
}

export default withGuard(async (req, res) => {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
  const user = await requireUser(req, res);
  if (req.headers['x-account-id'] !== user.id) throw new HttpError(401, 'บัญชีเปลี่ยน กรุณาโหลดหน้าใหม่');
  // The owner and team admins (owner, 2026-11-04: "แอดมินจะสามารถเห็นผู้ใช้งานได้ว่าใครแอคทีฟอยู่ใครออนไลน์อยู่"). No money here.
  const level = adminLevel(user, await systemRole(user.id));
  if (!level) throw new HttpError(403, 'หน้านี้เข้าถึงได้เฉพาะแอดมินเท่านั้น');
  // Sign-in addresses for the owner only, as on ผู้ใช้ประจำ (owner, 2026-11-28: "โปรไฟล์ Gmail ... ดูง่ายกว่าว่าเป็นใคร").
  const withEmail = level === 'owner';
  // GET ?signups=1: the live sign-ups card, asked every 15 seconds while the page is open (owner, 2026-11-28).
  if (req.query.signups !== undefined) {
    await rateLimit('admin-signups', user.id, 20, 60);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await signupFeed(undefined, undefined, withEmail));
    return;
  }
  // GET ?problems=1&days=1|7|30: ปัญหาเลขา (owner, 2026-12-14; services/assistantProblems.ts): what went wrong in people's
  // messages to เลขา, words masked. The owner only, like ผู้ใช้ประจำ.
  if (req.query.problems !== undefined) {
    if (level !== 'owner') throw new HttpError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น');
    await rateLimit('admin-problems', user.id, 20, 60);
    const days = Number(req.query.days ?? 7);
    if (!(PROBLEM_DAYS as readonly number[]).includes(days)) throw new HttpError(400, 'ช่วงเวลาไม่ถูกต้อง');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await loadProblemReport(getSupabaseAdmin(), { days, withNames: true }));
    return;
  }
  // GET ?funnel=1&span=all|30|7: ผู้ใช้ใหม่ไปถึงขั้นไหน (owner, 2026-12-15; services/signupFunnel.ts). Counts only, the owner
  // only (it counts who pays).
  if (req.query.funnel !== undefined) {
    if (level !== 'owner') throw new HttpError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น');
    await rateLimit('admin-funnel', user.id, 20, 60);
    const span = String(req.query.span ?? 'all');
    if (!(FUNNEL_SPANS as readonly string[]).includes(span)) throw new HttpError(400, 'ช่วงเวลาไม่ถูกต้อง');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await signupFunnel(span as FunnelSpan));
    return;
  }
  // GET ?line=1: who uses กระรอก in LINE, and how much (owner, 2026-12-08). No money here either.
  if (req.query.line !== undefined) {
    await rateLimit('admin-line-activity', user.id, 30, 60);
    const parsedLine = querySchema.safeParse(req.query);
    if (!parsedLine.success) throw new HttpError(400, 'ช่วงเวลาสถิติไม่ถูกต้อง');
    res.setHeader('Cache-Control', 'private, no-store');
    res.json(await lineActivity(getSupabaseAdmin(), parsedLine.data.range as AnalyticsRange, withEmail));
    return;
  }
  await rateLimit('admin-activity', user.id, 30, 60);
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, 'ช่วงเวลาสถิติไม่ถูกต้อง');
  const range = parsed.data.range as AnalyticsRange;
  const now = new Date();
  const today = bangkokDate(now.getTime());
  const from = new Date(`${today}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - (range - 1));
  const fromDate = from.toISOString().slice(0, 10);
  const db = getSupabaseAdmin();

  type Profile = { user_id: string; public_id: string; display_name: string; created_at: string };
  type Subscription = { user_id: string; status: string; plan: string | null; current_period_end: string | null };
  const [profiles, subscriptions, presence, usage, states, auth] = await Promise.all([
    loadAll<Profile>((a, b) => db.from('cashflow_profiles').select('user_id,public_id,display_name,created_at').order('created_at', { ascending: false }).range(a, b) as never),
    loadAll<Subscription>((a, b) => db.from('subscriptions').select('user_id,status,plan,current_period_end').order('updated_at', { ascending: false }).range(a, b) as never),
    loadAll<{ user_id: string; last_seen_at: string }>((a, b) => db.from('cashflow_user_presence').select('user_id,last_seen_at').order('user_id').range(a, b) as never),
    loadAll<{ usage_date: string; user_key: string; last_seen_at: string }>((a, b) => db.from('cashflow_usage_daily').select('usage_date,user_key,last_seen_at').gte('usage_date', fromDate).lte('usage_date', today).order('usage_date').range(a, b) as never),
    loadAll<{ user_id: string; activity: unknown; statsOff: unknown; statsOffAt: unknown }>((a, b) => db.from('cashflow_private_state').select('user_id,activity:data->activity,statsOff:data->statsOff,statsOffAt:data->statsOffAt').order('user_id').range(a, b) as never),
    // The last sign-in is context only: the view still loads without it.
    lastSignIns(db, withEmail).catch(() => ({ signIns: new Map<string, string>(), people: new Map<string, { avatarUrl: string | null; email: string | null }>() })),
  ]);

  const subscriptionBy = new Map<string, Subscription>();
  for (const row of subscriptions) if (!subscriptionBy.has(row.user_id)) subscriptionBy.set(row.user_id, row);
  const userIdByKey = new Map(profiles.map(profile => [createHmac('sha256', sessionSecret()).update(`usage:${profile.user_id}`).digest('hex'), profile.user_id] as const));
  const activity = new Map<string, StoredActivity>();
  const statsOff = new Set<string>();
  const statsOffAt = new Map<string, string>();
  for (const row of states) {
    if (row.activity) activity.set(row.user_id, readActivity(row.activity));
    if (row.statsOff === true) statsOff.add(row.user_id);
    if (typeof row.statsOffAt === 'string' && Number.isFinite(Date.parse(row.statsOffAt))) statsOffAt.set(row.user_id, row.statsOffAt);
  }
  const summary = summarizeActivity({
    profiles,
    plans: new Map(profiles.map(profile => [profile.user_id, planStatusOf(profile, subscriptionBy.get(profile.user_id), now.getTime())] as const)),
    presence: new Map(presence.map(row => [row.user_id, row.last_seen_at] as const)),
    usage: usage.flatMap(row => { const id = userIdByKey.get(row.user_key); return id ? [{ user_id: id, usage_date: row.usage_date, last_seen_at: row.last_seen_at }] : []; }),
    activity, statsOff, statsOffAt, signIns: auth.signIns, people: auth.people, range, now,
  });
  res.json(summary);
});
