import { getSupabaseAdmin } from '../config/supabase.js';
import { countsAsSignup, countSignups, isTestEmail, listedExclusions } from './signupCount.js';
import { type SignupFeed, type SignupFeedItem, type SignupVia } from '../../../shared/signupFeed.js';
import { LINE_ONLY_DOMAIN } from '../../../shared/lineAccount.js';
import { fillLinePictures, pictureOf } from './linePictures.js';
import { cleanSignupSource } from '../../../shared/signupSource.js';

// The admin page's live sign-ups (owner, 2026-11-28: "เห็นผู้สมัครเข้ามาแบบ real time เหมือนด้านหน้า landing page"). The
// total is the landing's own (services/signupCount.ts), so the two numbers agree; today's count leaves the team and tests out. The list shows
// the newest accounts, including ones that have not confirmed their email yet (marked as such), and never the team,
// test addresses or accounts on their way to deletion. Name and Public ID only: no email leaves the server.


type AuthUser = {
  id: string; email?: string | null; created_at?: string; is_anonymous?: boolean | null;
  email_confirmed_at?: string | null; confirmed_at?: string | null;
  app_metadata?: { provider?: string; signup_channel?: string; [key: string]: unknown } | null;
  user_metadata?: { avatar_url?: unknown; picture?: unknown } | null;
};

/** The picture (Google's, else the LINE one kept by linePictures.ts) and the sign-in address of an auth user (the address
 *  only when asked for, never a LINE inner one). */
export function personOf(user: AuthUser, withEmail: boolean): { avatarUrl: string | null; email: string | null } {
  const email = (user.email || '').trim().toLowerCase();
  return {
    avatarUrl: pictureOf(user),
    email: withEmail && email && !email.endsWith(`@${LINE_ONLY_DOMAIN}`) ? email : null,
  };
}

const bangkokDay = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

/** The campaign an account came with (handlers/signup-source.ts), or null. */
export const signupSourceOf = (user: AuthUser): string | null => cleanSignupSource(user.app_metadata?.signup_source)?.source ?? null;

export function signupVia(user: AuthUser): SignupVia {
  if (user.app_metadata?.signup_channel === 'line') return 'line';
  const provider = user.app_metadata?.provider;
  return provider === 'google' ? 'google' : provider === 'email' ? 'email' : 'other';
}

/** Pure part: counts and the newest accounts from the auth users, given who is left out. */
export function summarizeSignups(users: AuthUser[], excluded: ReadonlySet<string>, now: Date, limit = 8, withEmail = false): Omit<SignupFeed, 'latest'> & { latest: Omit<SignupFeedItem, 'publicId' | 'displayName'>[] } {
  const today = bangkokDay(now.getTime());
  let total = 0; let todayCount = 0;
  const shown: AuthUser[] = [];
  const sources = new Map<string, { total: number; today: number }>();
  for (const raw of users) {
    const user = { ...raw, id: String(raw.id).toLowerCase() };
    if (user.is_anonymous || isTestEmail(user.email) || excluded.has(user.id) || excluded.has((user.email || '').trim().toLowerCase())) continue;
    const created = Date.parse(user.created_at || '');
    if (!Number.isFinite(created)) continue;
    shown.push(user);
    if (countsAsSignup(user, excluded)) {
      const isToday = bangkokDay(created) === today;
      total += 1; if (isToday) todayCount += 1;
      const source = signupSourceOf(user);
      if (source) { const count = sources.get(source) ?? { total: 0, today: 0 }; count.total += 1; if (isToday) count.today += 1; sources.set(source, count); }
    }
  }
  shown.sort((a, b) => Date.parse(b.created_at!) - Date.parse(a.created_at!));
  return {
    total, today: todayCount, at: now.toISOString(),
    bySource: [...sources].map(([source, count]) => ({ source, ...count })).sort((a, b) => b.total - a.total || a.source.localeCompare(b.source)),
    latest: shown.slice(0, limit).map(user => ({
      userId: user.id, createdAt: new Date(Date.parse(user.created_at!)).toISOString(), via: signupVia(user),
      confirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
      source: signupSourceOf(user),
      ...personOf(user, withEmail),
    })),
  };
}

export async function signupFeed(db = getSupabaseAdmin(), now = new Date(), withEmail = false): Promise<SignupFeed> {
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
  const summary = summarizeSignups(users, excluded, now, 8, withEmail);
  summary.total = await countSignups(db).catch(() => summary.total);
  const ids = summary.latest.map(item => item.userId);
  // The newest LINE sign-ups get their LINE picture (linePictures.ts); asked once a week at most, best effort.
  const links = ids.length ? await db.from('cashflow_line_links').select('user_id,line_user_id').in('user_id', ids) : { data: [], error: null };
  if (!links.error && links.data?.length) {
    const lineOf = new Map((links.data as { user_id: string; line_user_id: string }[]).map(row => [String(row.user_id).toLowerCase(), row.line_user_id] as const));
    const shownUsers = users.filter(user => lineOf.has(String(user.id).toLowerCase())).map(user => ({ ...user, id: String(user.id).toLowerCase() }));
    const found = await fillLinePictures(shownUsers, lineOf, undefined, undefined, 8).catch(() => new Map<string, string>());
    summary.latest = summary.latest.map(item => (item.avatarUrl || !found.has(item.userId) ? item : { ...item, avatarUrl: found.get(item.userId)! }));
  }
  const profiles = ids.length
    ? await db.from('cashflow_profiles').select('user_id,public_id,display_name').in('user_id', ids)
    : { data: [], error: null };
  if (profiles.error) throw profiles.error;
  const byId = new Map((profiles.data || []).map(row => [String((row as { user_id: string }).user_id).toLowerCase(), row as { public_id: string | null; display_name: string | null }]));
  return {
    ...summary,
    latest: summary.latest.map(item => ({ ...item, publicId: byId.get(item.userId)?.public_id ?? null, displayName: byId.get(item.userId)?.display_name?.trim() || null })),
  };
}
