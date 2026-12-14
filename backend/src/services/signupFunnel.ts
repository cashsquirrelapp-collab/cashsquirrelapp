import { createHmac } from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sessionSecret } from '../config/env.js';
import { countsAsSignup, listedExclusions } from './signupCount.js';
import { signupVia } from './signupFeed.js';
import { lineKeyOf } from './lineActivity.js';
import { planStatusOf } from '../handlers/admin-analytics.js';
import { isLineOnlyEmail } from '../../../shared/lineAccount.js';
import { LINE_ACTIVITY_PREFIX, LINE_SEEN_PREFIX, parseLineActivityKey, parseLineSeenKey } from '../../../shared/lineActivity.js';
import { bangkokDayOf, summarizeFunnel, type FunnelAccount, type FunnelSpan, type SignupFunnel } from '../../../shared/signupFunnel.js';

// ผู้ใช้ใหม่ไปถึงขั้นไหน (owner, 2026-12-15; shared/signupFunnel.ts): read from what is already kept. Nothing is written
// and no SQL is added. Only the counts leave the server.

type Db = ReturnType<typeof getSupabaseAdmin>;
type AuthUser = Parameters<typeof signupVia>[0] & { email_confirmed_at?: string | null; confirmed_at?: string | null };

// Every page is read in a full order (the last sort key is unique), so no row is skipped or read twice between pages.
async function loadAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 30_000; from += 1000) {
    const result = await fetchPage(from, from + 999);
    if (result.error) throw result.error;
    const page = result.data || [];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
  throw new Error('Funnel data exceeds the complete-report limit');
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function signupFunnel(span: FunnelSpan, db: Db = getSupabaseAdmin(), now = new Date()): Promise<SignupFunnel> {
  const [admins, leaving] = await Promise.all([
    db.from('cashflow_user_roles').select('user_id').eq('role', 'admin'),
    db.from('cashflow_account_pauses').select('user_id').eq('closure_kind', 'deletion').eq('state', 'paused'),
  ]);
  if (admins.error) throw admins.error;
  if (leaving.error) throw leaving.error;
  const excluded = new Set<string>([
    ...listedExclusions(),
    ...(admins.data || []).map(row => String((row as { user_id: string }).user_id).toLowerCase()),
    ...(leaving.data || []).map(row => String((row as { user_id: string }).user_id).toLowerCase()),
  ]);
  const users: AuthUser[] = [];
  for (let page = 1; page <= 200; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const batch = (data?.users || []) as AuthUser[];
    users.push(...batch);
    if (batch.length < 1000) break;
  }
  const accounts: FunnelAccount[] = [];
  for (const raw of users) {
    const user = { ...raw, id: String(raw.id).toLowerCase() };
    if (!countsAsSignup(user, excluded) || !user.created_at) continue;
    accounts.push({ id: user.id, createdAt: user.created_at, viaLine: signupVia(user) === 'line' || isLineOnlyEmail(user.email) });
  }
  const ids = new Set(accounts.map(account => account.id));
  // The team's own rows (the owner uses เลขา most) are not read: fewer pages, so fewer outside calls (Workers Free: 50 a run).
  const team = [...excluded].filter(id => /^[0-9a-f-]{36}$/.test(id));
  const others = <Q extends { not: (column: string, operator: string, value: string) => Q }>(query: Q): Q =>
    (team.length ? query.not('user_id', 'in', `(${team.join(',')})`) : query);

  type Subscription = { user_id: string; status: string; plan: string | null; current_period_end: string | null };
  const [links, jobs, expenses, invoices, usage, ai, events, seen, subscriptions] = await Promise.all([
    loadAll<{ user_id: string; line_user_id: string }>((a, b) => db.from('cashflow_line_links').select('user_id,line_user_id').order('user_id').range(a, b) as never),
    loadAll<{ user_id: string; at: string | null }>((a, b) => others(db.from('cashflow_jobs').select('user_id,at:data->>lastActivityAt')).order('user_id').order('id').range(a, b) as never),
    loadAll<{ user_id: string }>((a, b) => others(db.from('cashflow_expenses').select('user_id')).order('user_id').order('id').range(a, b) as never),
    loadAll<{ user_id: string; day: string | null }>((a, b) => others(db.from('cashflow_invoices').select('user_id,day:data->>createdDate')).order('user_id').order('id').range(a, b) as never),
    loadAll<{ usage_date: string; user_key: string }>((a, b) => db.from('cashflow_usage_daily').select('usage_date,user_key').order('usage_date').order('user_key').order('feature_key').range(a, b) as never),
    loadAll<{ user_id: string; created_at: string }>((a, b) => others(db.from('cashflow_ai_usage').select('user_id,created_at').eq('status', 'settled')).order('created_at').order('request_id').range(a, b) as never),
    loadAll<{ key: string; created_at: string }>((a, b) => db.from('cashflow_delivery_claims').select('key,created_at').like('key', `${LINE_ACTIVITY_PREFIX}%`).order('key').range(a, b) as never),
    loadAll<{ key: string }>((a, b) => db.from('cashflow_delivery_claims').select('key').like('key', `${LINE_SEEN_PREFIX}%`).order('key').range(a, b) as never),
    loadAll<Subscription>((a, b) => db.from('subscriptions').select('user_id,status,plan,current_period_end').order('updated_at', { ascending: false }).order('user_id').range(a, b) as never),
  ]);

  const activeDays = new Map<string, Set<string>>();
  const used = (id: string, day: string | null | undefined) => {
    const key = String(id).toLowerCase();
    if (!ids.has(key) || !day || !DAY.test(day)) return;
    let set = activeDays.get(key);
    if (!set) { set = new Set(); activeDays.set(key, set); }
    set.add(day);
  };
  const dayOfIso = (iso: string | null | undefined) => { const ms = Date.parse(iso || ''); return Number.isFinite(ms) ? bangkokDayOf(ms) : null; };

  const linked = new Set<string>();
  const userOfLine = new Map<string, string>();
  const userOfLineKey = new Map<string, string>();
  for (const row of links) {
    const id = String(row.user_id).toLowerCase();
    linked.add(id);
    userOfLine.set(row.line_user_id, id);
    userOfLineKey.set(lineKeyOf(row.line_user_id), id);
  }
  const recorded = new Set<string>();
  for (const row of jobs) { recorded.add(String(row.user_id).toLowerCase()); used(row.user_id, dayOfIso(row.at)); }
  for (const row of expenses) recorded.add(String(row.user_id).toLowerCase());
  for (const row of invoices) { recorded.add(String(row.user_id).toLowerCase()); used(row.user_id, row.day); }
  const userOfUsageKey = new Map([...ids].map(id => [createHmac('sha256', sessionSecret()).update(`usage:${id}`).digest('hex'), id] as const));
  for (const row of usage) { const id = userOfUsageKey.get(row.user_key); if (id) used(id, row.usage_date); }
  for (const row of ai) used(row.user_id, dayOfIso(row.created_at));
  // LINE: every message or tap is a day of use; the latest follow or unfollow says whether the account is still followed.
  let lineSince: string | null = null;
  const lastFollow = new Map<string, { at: string; blocked: boolean }>();
  for (const row of events) {
    const parsed = parseLineActivityKey(row.key);
    if (!parsed) continue;
    if (!lineSince || parsed.day < lineSince) lineSince = parsed.day;
    const id = userOfLineKey.get(parsed.lineKey);
    if (!id) continue;
    if (parsed.kind === 'follow' || parsed.kind === 'unfollow') {
      const at = row.created_at || parsed.day;
      const kept = lastFollow.get(id);
      if (!kept || at >= kept.at) lastFollow.set(id, { at, blocked: parsed.kind === 'unfollow' });
    } else used(id, parsed.day);
  }
  for (const row of seen) {
    const parsed = parseLineSeenKey(row.key);
    const id = parsed && userOfLine.get(parsed.lineUserId);
    if (id && parsed) used(id, parsed.day);
  }
  const blocked = new Set([...lastFollow].filter(([, value]) => value.blocked).map(([id]) => id));

  const subscriptionBy = new Map<string, Subscription>();
  for (const row of subscriptions) { const id = String(row.user_id).toLowerCase(); if (!subscriptionBy.has(id)) subscriptionBy.set(id, row); }
  const paying = new Set(accounts.filter(account => {
    const status = planStatusOf({ created_at: account.createdAt }, subscriptionBy.get(account.id), now.getTime());
    return status === 'plus' || status === 'pro';
  }).map(account => account.id));

  return summarizeFunnel({ accounts, linked, recorded, activeDays, paying, blocked, lineSince, span, now });
}
