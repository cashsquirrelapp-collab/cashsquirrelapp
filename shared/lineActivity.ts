import type { AccountPlanStatus, AnalyticsRange } from './adminAnalytics.js';

// Who uses กระรอก in LINE, and how much (owner, 2026-12-08: "ผู้ใช้ LINE กูอยากรู้ว่ามันมีคนมาแอคทีฟไหม ... กูอยากระบุได้เลย
// แต่ละคนเลยว่าแต่ละคนเขาไม่แอคทีฟอะไรยังไงเท่าไหร่ พิมพ์ไหม"). Each LINE event leaves one row in cashflow_delivery_claims
// (no SQL needed): its key holds the Bangkok day, what kind of event it was, a keyed hash of the LINE user and the event's
// id, and the row's created_at is when it came. Never the words, the picture or the file. Kept LINE_ACTIVITY_KEEP_DAYS days.
// Before counting began, the once-a-day "line-seen" mark (services/lineReengage.ts) still tells which days someone wrote.

export type LineKind = 'text' | 'image' | 'file' | 'audio' | 'video' | 'sticker' | 'location' | 'tap' | 'follow' | 'unfollow';
export const LINE_KINDS: readonly LineKind[] = ['text', 'image', 'file', 'audio', 'video', 'sticker', 'location', 'tap', 'follow', 'unfollow'];
export const LINE_ACTIVITY_PREFIX = 'la:';
// Rows are read by prefix (LIKE 'la:%'), never up to an end marker such as 'la;': the database orders text by language
// rules, where ';' comes before ':' (owner, 2026-12-14: the admin's LINE view read no rows at all).
export const LINE_SEEN_PREFIX = 'line-seen:';
export const LINE_ACTIVITY_KEEP_DAYS = 120;
/** The days each person's small chart shows. */
export const LINE_SPARK_DAYS = 14;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HASH = /^[0-9a-f]{16,64}$/;

export function lineActivityKey(day: string, kind: LineKind, lineKey: string, eventId: string): string {
  return `${LINE_ACTIVITY_PREFIX}${day}:${kind}:${lineKey}:${eventId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64)}`;
}

export function parseLineActivityKey(key: string): { day: string; kind: LineKind; lineKey: string } | null {
  if (!key.startsWith(LINE_ACTIVITY_PREFIX)) return null;
  const [day, kind, lineKey] = key.slice(LINE_ACTIVITY_PREFIX.length).split(':');
  if (!DAY.test(day ?? '') || !LINE_KINDS.includes(kind as LineKind) || !HASH.test(lineKey ?? '')) return null;
  return { day, kind: kind as LineKind, lineKey };
}

/** line-seen:<LINE user id>:<Bangkok day>, written once a day by the first message or tap. */
export function parseLineSeenKey(key: string): { lineUserId: string; day: string } | null {
  if (!key.startsWith(LINE_SEEN_PREFIX)) return null;
  const rest = key.slice(LINE_SEEN_PREFIX.length);
  const cut = rest.lastIndexOf(':');
  if (cut <= 0) return null;
  const day = rest.slice(cut + 1);
  return DAY.test(day) ? { lineUserId: rest.slice(0, cut), day } : null;
}

// ── The admin's view ──────────────────────────────────────────────────────────────────────────────

/** today / week (1–7 days) / month (8–30) / quiet (30+) since the last message; silent = linked, never wrote;
 *  blocked = the latest event was an unfollow (they blocked or removed the OA). */
export type LineStatus = 'today' | 'week' | 'month' | 'quiet' | 'silent' | 'blocked';
export const LINE_STATUSES: readonly LineStatus[] = ['today', 'week', 'month', 'quiet', 'silent', 'blocked'];

/** What a person sent or tapped in the range. pictures = images and videos; voice = voice messages. */
export interface LineCounts { typed: number; pictures: number; files: number; voice: number; stickers: number; taps: number }
export const emptyCounts = (): LineCounts => ({ typed: 0, pictures: 0, files: 0, voice: 0, stickers: 0, taps: 0 });
/** Everything the person sent themselves (not taps). */
export const sentOf = (counts: LineCounts) => counts.typed + counts.pictures + counts.files + counts.voice + counts.stickers;

export interface LineUser {
  userId: string;
  publicId: string;
  displayName: string;
  avatarUrl: string | null;
  /** The sign-in address, for the owner only (null for team admins). */
  email: string | null;
  plan: AccountPlanStatus;
  status: LineStatus;
  /** The latest message or tap (or, before counting began, the day's first one). */
  lastAt: string | null;
  /** Whole Bangkok days since lastAt (0 = today). */
  daysAway: number | null;
  /** Bangkok days in the range with at least one message or tap. */
  activeDays: number;
  counts: LineCounts;
  /** Answers เลขา worked out with the model in LINE, and the tokens they used, in the range. */
  ai: { answers: number; tokens: number };
  /** Messages and taps per day, the last LINE_SPARK_DAYS days, oldest first. */
  spark: number[];
}

export interface LineActivitySummary {
  generatedAt: string;
  range: AnalyticsRange;
  /** The first Bangkok day with a counted event; days before it show active days only, without counts. */
  countingSince: string | null;
  totals: {
    linked: number; activeToday: number; active7: number; activeRange: number;
    sent: number; typed: number; pictures: number; taps: number; aiAnswers: number;
    silent: number; blocked: number;
    /** LINE friends who wrote in the range without a linked account: how many, and how many messages. */
    unlinked: { people: number; sent: number };
  };
  /** Each Bangkok day of the range, oldest first: people who wrote or tapped, and what they sent. */
  daily: { date: string; people: number; sent: number }[];
  users: LineUser[];
}

export interface LineActivityInput {
  links: { user_id: string; line_user_id: string }[];
  /** The keyed hash each LINE user's rows carry (backend/src/services/lineActivity.ts lineKeyOf). */
  lineKeyOf: (lineUserId: string) => string;
  events: { key: string; created_at: string }[];
  seen: { key: string; created_at?: string | null }[];
  /** The private state's lineSeenAt (the last LINE visit, at most once a day). */
  lineSeenAt: Map<string, string>;
  ai: { user_id: string; tokens: number | string | null; created_at: string }[];
  profiles: { user_id: string; public_id: string; display_name: string; created_at: string }[];
  plans: Map<string, AccountPlanStatus>;
  people?: Map<string, { avatarUrl: string | null; email?: string | null }>;
  range: AnalyticsRange;
  now: Date;
}

export const bangkokDay = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayGap = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

function bump(counts: LineCounts, kind: LineKind): void {
  if (kind === 'text' || kind === 'location') counts.typed++;
  else if (kind === 'image' || kind === 'video') counts.pictures++;
  else if (kind === 'file') counts.files++;
  else if (kind === 'audio') counts.voice++;
  else if (kind === 'sticker') counts.stickers++;
  else if (kind === 'tap') counts.taps++;
}

/** The whole view, worked out from the rows: one entry per linked account, most active first. */
export function summarizeLineActivity(input: LineActivityInput): LineActivitySummary {
  const nowMs = input.now.getTime();
  const today = bangkokDay(nowMs);
  const from = addDays(today, -(input.range - 1));
  const sparkFrom = addDays(today, -(LINE_SPARK_DAYS - 1));
  const rangeDays = Array.from({ length: input.range }, (_, index) => addDays(from, index));

  const userByKey = new Map<string, string>();
  const userByLineId = new Map<string, string>();
  for (const link of input.links) { userByKey.set(input.lineKeyOf(link.line_user_id), link.user_id); userByLineId.set(link.line_user_id, link.user_id); }

  interface Acc { counts: LineCounts; days: Set<string>; lastAt: number; lastKind: LineKind | null; lastKindAt: number; spark: Map<string, number> }
  const acc = new Map<string, Acc>();
  const of = (id: string) => { let item = acc.get(id); if (!item) { item = { counts: emptyCounts(), days: new Set(), lastAt: 0, lastKind: null, lastKindAt: 0, spark: new Map() }; acc.set(id, item); } return item; };
  const dailyPeople = new Map<string, Set<string>>();
  const dailySent = new Map<string, number>();
  const unlinkedPeople = new Set<string>();
  let unlinkedSent = 0;
  let countingSince: string | null = null;

  for (const row of input.events) {
    const parsed = parseLineActivityKey(row.key);
    if (!parsed) continue;
    const at = Date.parse(row.created_at);
    if (!countingSince || parsed.day < countingSince) countingSince = parsed.day;
    const userId = userByKey.get(parsed.lineKey);
    const message = parsed.kind !== 'follow' && parsed.kind !== 'unfollow';
    const sent = message && parsed.kind !== 'tap';
    if (!userId) {
      if (sent && parsed.day >= from) { unlinkedPeople.add(parsed.lineKey); unlinkedSent++; }
      continue;
    }
    const item = of(userId);
    if (Number.isFinite(at) && at >= item.lastKindAt) { item.lastKind = parsed.kind; item.lastKindAt = at; }
    if (!message) continue;
    if (Number.isFinite(at)) item.lastAt = Math.max(item.lastAt, at);
    if (parsed.day >= sparkFrom) item.spark.set(parsed.day, (item.spark.get(parsed.day) ?? 0) + 1);
    if (parsed.day < from) continue;
    item.days.add(parsed.day);
    bump(item.counts, parsed.kind);
    if (!dailyPeople.has(parsed.day)) dailyPeople.set(parsed.day, new Set());
    dailyPeople.get(parsed.day)!.add(userId);
    if (sent) dailySent.set(parsed.day, (dailySent.get(parsed.day) ?? 0) + 1);
  }

  // Days written before counting began (and on days a row was missed): the once-a-day mark.
  for (const row of input.seen) {
    const parsed = parseLineSeenKey(row.key);
    const userId = parsed ? userByLineId.get(parsed.lineUserId) : undefined;
    if (!parsed || !userId) continue;
    const item = of(userId);
    const at = row.created_at ? Date.parse(row.created_at) : Date.parse(`${parsed.day}T05:00:00Z`);
    if (Number.isFinite(at)) item.lastAt = Math.max(item.lastAt, at);
    if (parsed.day < from || parsed.day > today) continue;
    item.days.add(parsed.day);
    if (!dailyPeople.has(parsed.day)) dailyPeople.set(parsed.day, new Set());
    dailyPeople.get(parsed.day)!.add(userId);
  }
  const linkedUsers = new Set(userByLineId.values());
  for (const [userId, at] of input.lineSeenAt) {
    if (!linkedUsers.has(userId)) continue;
    const ms = Date.parse(at);
    if (Number.isFinite(ms)) of(userId).lastAt = Math.max(of(userId).lastAt, ms);
  }

  const aiBy = new Map<string, { answers: number; tokens: number }>();
  for (const row of input.ai) {
    if (bangkokDay(Date.parse(row.created_at)) < from) continue;
    const item = aiBy.get(row.user_id) ?? { answers: 0, tokens: 0 };
    item.answers++; item.tokens += Math.max(0, Number(row.tokens) || 0);
    aiBy.set(row.user_id, item);
  }

  const profileBy = new Map(input.profiles.map(profile => [profile.user_id, profile] as const));
  const users: LineUser[] = [];
  for (const link of input.links) {
    const profile = profileBy.get(link.user_id);
    if (!profile) continue;
    const item = acc.get(link.user_id);
    const lastAt = item && item.lastAt > 0 ? item.lastAt : null;
    const daysAway = lastAt === null ? null : Math.max(0, dayGap(bangkokDay(lastAt), today));
    const blocked = item?.lastKind === 'unfollow' && item.lastKindAt >= (item.lastAt || 0);
    const status: LineStatus = blocked ? 'blocked' : daysAway === null ? 'silent' : daysAway === 0 ? 'today' : daysAway <= 7 ? 'week' : daysAway <= 30 ? 'month' : 'quiet';
    users.push({
      userId: link.user_id, publicId: profile.public_id, displayName: profile.display_name,
      avatarUrl: input.people?.get(link.user_id)?.avatarUrl ?? null,
      email: input.people?.get(link.user_id)?.email ?? null,
      plan: input.plans.get(link.user_id) ?? 'free', status,
      lastAt: lastAt === null ? null : new Date(lastAt).toISOString(), daysAway,
      activeDays: item?.days.size ?? 0, counts: item?.counts ?? emptyCounts(),
      ai: aiBy.get(link.user_id) ?? { answers: 0, tokens: 0 },
      spark: Array.from({ length: LINE_SPARK_DAYS }, (_, index) => item?.spark.get(addDays(sparkFrom, index)) ?? 0),
    });
  }
  const weight = (user: LineUser) => sentOf(user.counts) + user.counts.taps;
  users.sort((a, b) => weight(b) - weight(a) || b.activeDays - a.activeDays || (Date.parse(b.lastAt ?? '') || 0) - (Date.parse(a.lastAt ?? '') || 0));

  const sum = (pick: (user: LineUser) => number) => users.reduce((total, user) => total + pick(user), 0);
  return {
    generatedAt: input.now.toISOString(), range: input.range, countingSince,
    totals: {
      linked: users.length,
      activeToday: users.filter(user => user.status === 'today').length,
      active7: users.filter(user => user.daysAway !== null && user.daysAway <= 7 && user.status !== 'blocked').length,
      activeRange: users.filter(user => user.activeDays > 0).length,
      sent: sum(user => sentOf(user.counts)), typed: sum(user => user.counts.typed), pictures: sum(user => user.counts.pictures),
      taps: sum(user => user.counts.taps), aiAnswers: sum(user => user.ai.answers),
      silent: users.filter(user => user.status === 'silent').length, blocked: users.filter(user => user.status === 'blocked').length,
      unlinked: { people: unlinkedPeople.size, sent: unlinkedSent },
    },
    daily: rangeDays.map(date => ({ date, people: dailyPeople.get(date)?.size ?? 0, sent: dailySent.get(date) ?? 0 })),
    users,
  };
}
