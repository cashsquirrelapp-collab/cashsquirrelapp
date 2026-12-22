import { getSupabaseAdmin } from '../config/supabase.js';
import { LINE_ONLY_DOMAIN } from '../../../shared/lineAccount.js';

// "มีผู้สมัครแล้ว {จำนวน} คน" on the landing: every account that is open, the same number as the admin page's บัญชีที่สมัครทั้งหมด (owner,
// 2026-12-23: "ด้านหน้ามันขึ้นแค่ 93 คน ทั้งที่ตอนนี้มีคนสมัครมาที่ 102 คน"; until then the team, unconfirmed addresses and a few others were left
// out of it, so the two never agreed). A closed account leaves both. Only the total ever leaves the server.
//
// countsAsSignup is the stricter rule kept for the admin's own lists and funnel (new today, campaign links): confirmed, not a guest,
// not the team, not a test account. The system has no "test account" mark, so a test account is one on a reserved test domain
// (.test, .example, .invalid, .localhost, example.com/.net/.org), or one the owner lists in SIGNUP_COUNT_EXCLUDE (a Worker secret:
// account ids or emails, comma-separated; never in the repository).

export type AuthUserLike = { id: string; email?: string | null; is_anonymous?: boolean | null; email_confirmed_at?: string | null; confirmed_at?: string | null };

const TEST_DOMAIN = /(?:^|\.)(?:test|example|invalid|localhost)$|^example\.(?:com|net|org)$/i;

export function isTestEmail(email: string | null | undefined): boolean {
  const domain = (email || '').trim().toLowerCase().split('@')[1] || '';
  // Accounts opened through LINE carry an inner address on a .invalid domain (shared/lineAccount.ts). They are real
  // sign-ups, and were left out of the count by the test-domain rule until 2026-11-28.
  if (domain === LINE_ONLY_DOMAIN) return false;
  return !domain || TEST_DOMAIN.test(domain);
}

/** One account counts once: confirmed, not a guest, not on a test domain, and not on the excluded list. */
export function countsAsSignup(user: AuthUserLike, excluded: ReadonlySet<string>): boolean {
  if (user.is_anonymous) return false;
  if (!user.email_confirmed_at && !user.confirmed_at) return false;
  if (isTestEmail(user.email)) return false;
  return !excluded.has(user.id) && !excluded.has((user.email || '').trim().toLowerCase());
}

/** The owner's list (ids or emails) and the account the public page files reports under. */
export function listedExclusions(env: Record<string, string | undefined> = process.env): string[] {
  const listed = (env.SIGNUP_COUNT_EXCLUDE || '').split(/[,\s]+/).map(item => item.trim().toLowerCase()).filter(Boolean);
  const intake = env.FEEDBACK_PUBLIC_ACCOUNT_ID?.trim().toLowerCase();
  return intake ? [...listed, intake] : listed;
}

/** How many accounts are open now (a count only: no row of them is read). */
export async function countSignups(db: Pick<ReturnType<typeof getSupabaseAdmin>, 'from'> = getSupabaseAdmin()): Promise<number> {
  const { count, error } = await db.from('cashflow_profiles').select('user_id', { count: 'exact', head: true });
  if (error) throw error;
  if (typeof count !== 'number') throw new Error('The accounts could not be counted');
  return count;
}

/** The total kept for a minute, so visitors never each reach the database; one count at a time. */
export function signupCache(count: () => Promise<number>, ttlMs = 60_000, now = () => Date.now()) {
  let kept: { value: number; at: number } | null = null;
  let running: Promise<number> | null = null;
  return async function read(): Promise<{ signups: number; countedAt: number; fresh: boolean }> {
    if (kept && now() - kept.at < ttlMs) return { signups: kept.value, countedAt: kept.at, fresh: true };
    running ??= count().then(value => { kept = { value, at: now() }; return value; }).finally(() => { running = null; });
    try {
      await running;
      return { signups: kept!.value, countedAt: kept!.at, fresh: true };
    } catch (error) {
      // A failed count keeps the last real total (for a day); with none, the page shows no number at all.
      if (kept && now() - kept.at < 86_400_000) return { signups: kept.value, countedAt: kept.at, fresh: false };
      throw error;
    }
  };
}
