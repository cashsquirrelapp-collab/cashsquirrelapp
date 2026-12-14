import type { getSupabaseAdmin } from '../config/supabase.js';
import { lineKeyOf } from './lineActivity.js';
import { parseLineActivityKey, LINE_ACTIVITY_PREFIX } from '../../../shared/lineActivity.js';
import { isProblemKind, PROBLEM_LIST_MAX, PROBLEM_WORDS_DAYS, summarizeProblems, type ProblemItem, type ProblemKind, type ProblemRecord, type ProblemReport } from '../../../shared/assistantProblems.js';

// ปัญหาเลขา, read for the owner (owner, 2026-12-14; shared/assistantProblems.ts). Three places, nothing new written:
//   1. the answers with a problem: routing.problem on their usage row (ai/problems.ts);
//   2. requests that never finished: a usage row still "reserved" ten minutes on (the work stopped before it could
//      settle or release it: a crash, the time limit, Workers' 50 outside calls);
//   3. LINE messages that never finished: their event still "processing" after its 90-second claim, matched to the
//      LINE activity row of the same event (services/lineActivity.ts) for who sent it and what kind it was.
// One incident can show in 2 and 3, or in 1 and 3: it is counted once. The words on old rows are removed by
// pruneProblemWords (the daily run), and never shown past PROBLEM_WORDS_DAYS even before that.

type Db = ReturnType<typeof getSupabaseAdmin>;
const MINUTE = 60_000;
const DAY = 86_400_000;
/** A request still reserved this long after it began never finished (an answer takes a few minutes at most). */
export const UNFINISHED_AFTER_MS = 10 * MINUTE;
/** A LINE event's claim lasts 90 seconds; still processing three minutes on, it was left. */
const EVENT_LEFT_MS = 3 * MINUTE;
const CLAIM_MS = 90_000;
/** One incident seen twice (a LINE event and its request) is at most this far apart. */
const SAME_INCIDENT_MS = 3 * MINUTE;
/** LINE's webhook event ids are ULIDs; other claims in the same table (picture sets, rich menus) are not. */
const LINE_EVENT_ID = /^[0-9A-Z]{26}$/;
const MAX_EVENTS = 40;

interface ProblemRow {
  request_id: string; user_id: string; created_at: string; prompt_version: string | null;
  problem: unknown; channel: string | null; intent: string | null; outcome: string | null;
}

const text = (value: unknown, max: number): string | null => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);

/** One stored record, read defensively (the column is free-form JSON). */
export function readProblem(raw: unknown): ProblemRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (!isProblemKind(value.kind)) return null;
  const before = value.before && typeof value.before === 'object' ? value.before as Record<string, unknown> : null;
  return {
    kind: value.kind,
    ...(Array.isArray(value.also) ? { also: value.also.filter(isProblemKind).slice(0, 3) } : {}),
    ...(typeof value.said === 'string' ? { said: value.said.slice(0, 220) } : {}),
    ...(typeof value.reply === 'string' ? { reply: value.reply.slice(0, 260) } : {}),
    ...(before ? { before: { ...(typeof before.said === 'string' ? { said: before.said.slice(0, 180) } : {}), ...(typeof before.reply === 'string' ? { reply: before.reply.slice(0, 180) } : {}) } } : {}),
    ...(typeof value.cards === 'string' ? { cards: value.cards.slice(0, 140) } : {}),
    ...(typeof value.files === 'number' && value.files > 0 ? { files: Math.min(99, Math.floor(value.files)) } : {}),
    ...(typeof value.code === 'string' ? { code: value.code.slice(0, 40) } : {}),
    ...(value.cleared === true ? { cleared: true as const } : {}),
  };
}

export interface ProblemSources {
  answers: ProblemRow[];
  reserved: { request_id: string; user_id: string; created_at: string }[];
  events: { key: string; lease_until: string }[];
  /** The LINE activity rows of the unfinished events: la:<day>:<kind>:<line key>:<event id>. */
  activity: { key: string }[];
  /** LINE user → account, as keyed hashes (lineKeyOf). */
  lineAccounts: Map<string, string>;
  people: Map<string, { name: string; publicId: string }>;
  answered: number | null;
}

/** The items from what was read: words hidden past their days, one incident counted once. */
export function buildProblemItems(sources: ProblemSources, now: Date): ProblemItem[] {
  const wordsFrom = now.getTime() - PROBLEM_WORDS_DAYS * DAY;
  const person = (userId: string | null) => (userId ? sources.people.get(userId) ?? null : null);
  const items: ProblemItem[] = [];
  for (const row of sources.answers) {
    const problem = readProblem(row.problem);
    if (!problem) continue;
    const words = Date.parse(row.created_at) >= wordsFrom && !problem.cleared;
    items.push({
      id: row.request_id, at: row.created_at, kind: problem.kind, also: problem.also ?? [],
      channel: row.channel === 'line' ? 'line' : row.channel === 'app' ? 'app' : null, source: 'answer',
      userId: row.user_id, person: person(row.user_id),
      said: words ? text(problem.said, 220) : null, reply: words ? text(problem.reply, 260) : null,
      before: words && problem.before ? { said: text(problem.before.said, 180), reply: text(problem.before.reply, 180) } : null,
      cards: problem.cards ?? null, files: problem.files ?? 0, code: problem.code ?? null,
      intent: text(row.intent, 20), outcome: text(row.outcome, 20), version: text(row.prompt_version, 40), sent: null,
    });
  }
  // LINE events left unfinished, with who sent them when their activity row says.
  const byEvent = new Map<string, { kind: string; lineKey: string }>();
  for (const row of sources.activity) {
    const parsed = parseLineActivityKey(row.key);
    const eventId = row.key.slice(row.key.lastIndexOf(':') + 1);
    if (parsed && eventId) byEvent.set(eventId, { kind: parsed.kind, lineKey: parsed.lineKey });
  }
  const near = (userId: string | null, at: number, channel: 'line' | null, kinds: ProblemItem['source'][]) => items.some(item =>
    item.userId === userId && userId !== null && item.kind === 'stuck' && kinds.includes(item.source) && (channel === null || item.channel === channel || item.channel === null)
    && Math.abs(Date.parse(item.at) - at) <= SAME_INCIDENT_MS);
  for (const event of sources.events) {
    if (!LINE_EVENT_ID.test(event.key)) continue;
    const activity = byEvent.get(event.key);
    const userId = activity ? sources.lineAccounts.get(activity.lineKey) ?? null : null;
    const at = Date.parse(event.lease_until) - CLAIM_MS;
    if (!Number.isFinite(at)) continue;
    // The answer's own record already tells it (the catch ran; the reply did not get out).
    if (near(userId, at, 'line', ['answer'])) continue;
    items.push({
      id: event.key, at: new Date(at).toISOString(), kind: 'stuck', also: [], channel: 'line', source: 'unfinished',
      userId, person: person(userId), said: null, reply: null, before: null, cards: null, files: 0, code: 'line_unfinished',
      intent: null, outcome: null, version: null, sent: activity?.kind ?? null,
    });
  }
  for (const row of sources.reserved) {
    const at = Date.parse(row.created_at);
    // The same message's LINE event is already on the list.
    if (near(row.user_id, at, null, ['unfinished'])) continue;
    items.push({
      id: row.request_id, at: row.created_at, kind: 'stuck', also: [], channel: null, source: 'unfinished',
      userId: row.user_id, person: person(row.user_id), said: null, reply: null, before: null, cards: null, files: 0, code: 'not_finished',
      intent: null, outcome: null, version: null, sent: null,
    });
  }
  return items;
}

async function readSources(db: Db, since: Date, now: Date, withNames: boolean): Promise<ProblemSources> {
  const sinceIso = since.toISOString();
  const [answers, reserved, events, count] = await Promise.all([
    db.from('cashflow_ai_usage')
      .select('request_id,user_id,created_at,prompt_version,problem:routing->problem,channel:routing->>channel,intent:routing->>intent,outcome:routing->>outcome')
      .gte('created_at', sinceIso).not('routing->problem', 'is', null).order('created_at', { ascending: false }).limit(PROBLEM_LIST_MAX),
    db.from('cashflow_ai_usage').select('request_id,user_id,created_at').eq('status', 'reserved')
      .gte('created_at', sinceIso).lt('created_at', new Date(now.getTime() - UNFINISHED_AFTER_MS).toISOString()).order('created_at', { ascending: false }).limit(100),
    db.from('cashflow_webhook_events').select('key,lease_until').eq('status', 'processing')
      .gte('lease_until', sinceIso).lt('lease_until', new Date(now.getTime() - EVENT_LEFT_MS).toISOString()).limit(200),
    // เลขา's answers in the same time (only the count comes back), to read the problems against.
    db.from('cashflow_ai_usage').select('request_id', { count: 'exact', head: true }).gte('created_at', sinceIso).in('status', ['settled', 'released']),
  ]);
  if (answers.error) throw answers.error;
  if (reserved.error) throw reserved.error;
  if (events.error) throw events.error;
  const left = ((events.data ?? []) as { key: string; lease_until: string }[]).filter(row => LINE_EVENT_ID.test(row.key)).slice(0, MAX_EVENTS);
  const answerRows = (answers.data ?? []) as ProblemRow[];
  const reservedRows = (reserved.data ?? []) as ProblemSources['reserved'];

  // Who sent the unfinished LINE messages: their activity rows (by event id) and the LINE links, as keyed hashes.
  let activity: { key: string }[] = [];
  const lineAccounts = new Map<string, string>();
  if (left.length) {
    const [rows, links] = await Promise.all([
      // la:<day>:<kind>:<line key>:<event id>, one pattern per event (quoted: ':' is reserved in PostgREST's or=).
      db.from('cashflow_delivery_claims').select('key').or(left.map(row => `key.like."${LINE_ACTIVITY_PREFIX}*:${row.key}"`).join(',')).limit(left.length * 2),
      db.from('cashflow_line_links').select('user_id,line_user_id').limit(5000),
    ]);
    if (rows.error) console.warn('assistant-problems: LINE activity rows not read', rows.error.message?.slice(0, 80));
    else activity = (rows.data ?? []) as { key: string }[];
    if (!links.error) for (const link of (links.data ?? []) as { user_id: string; line_user_id: string }[]) lineAccounts.set(lineKeyOf(link.line_user_id), link.user_id);
  }

  const people = new Map<string, { name: string; publicId: string }>();
  if (withNames) {
    const ids = [...new Set([...answerRows.map(row => row.user_id), ...reservedRows.map(row => row.user_id), ...lineAccounts.values()])].slice(0, 400);
    if (ids.length) {
      const profiles = await db.from('cashflow_profiles').select('user_id,public_id,display_name').in('user_id', ids);
      if (!profiles.error) for (const row of (profiles.data ?? []) as { user_id: string; public_id: string; display_name: string }[]) {
        people.set(row.user_id, { name: (row.display_name || '').trim() || row.public_id, publicId: row.public_id });
      }
    }
  }
  return { answers: answerRows, reserved: reservedRows, events: left, activity, lineAccounts, people, answered: count.error ? null : count.count ?? null };
}

/** The report for the last `days` days (the admin page), or the last 24 hours (the owner's daily LINE message). */
export async function loadProblemReport(db: Db, options: { days: number; now?: Date; withNames?: boolean }): Promise<ProblemReport> {
  const now = options.now ?? new Date();
  const since = new Date(now.getTime() - options.days * DAY);
  const sources = await readSources(db, since, now, options.withNames ?? false);
  return summarizeProblems(buildProblemItems(sources, now), { days: options.days, from: since.toISOString(), to: now.toISOString(), answers: sources.answered });
}

/** The words of records past PROBLEM_WORDS_DAYS removed, a few rows a run (each is one write); the kind stays. */
export async function pruneProblemWords(db: Db, now = new Date(), limit = 25): Promise<{ cleared: number; more: boolean }> {
  const before = new Date(now.getTime() - PROBLEM_WORDS_DAYS * DAY).toISOString();
  const { data, error } = await db.from('cashflow_ai_usage').select('request_id,user_id,routing')
    // Every record not cleared yet, words or not (a file-only message keeps only เลขา's reply).
    .lt('created_at', before).not('routing->problem', 'is', null).is('routing->problem->>cleared', null).order('created_at').limit(limit + 1);
  if (error) throw error;
  const rows = (data ?? []) as { request_id: string; user_id: string; routing: Record<string, unknown> | null }[];
  let cleared = 0;
  for (const row of rows.slice(0, limit)) {
    const problem = readProblem(row.routing?.problem);
    if (!row.routing || !problem) continue;
    const kept: ProblemRecord = { kind: problem.kind as ProblemKind, ...(problem.also ? { also: problem.also } : {}), ...(problem.code ? { code: problem.code } : {}), cleared: true };
    const result = await db.from('cashflow_ai_usage').update({ routing: { ...row.routing, problem: kept } }).eq('request_id', row.request_id).eq('user_id', row.user_id);
    if (result.error) break;
    cleared += 1;
  }
  return { cleared, more: rows.length > limit };
}
