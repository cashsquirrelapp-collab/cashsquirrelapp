import { SIGNUP_SOURCE_DAYS, SIGNUP_SOURCE_KEY, cleanSignupSource, signupSourceFrom, type SignupSource } from '../../../shared/signupSource';
import { apiFetch } from './api';
import { usageStatsAllowed } from './cookieConsent';

// The campaign that brought this browser here (shared/signupSource.ts): kept from the address for 30 days, in this browser
// only, then handed to the server once, by an account made in the last day, and only if usage statistics are allowed on
// the cookie banner (privacy.html sections 2 and 7: "เฉพาะที่จำเป็น" sends no statistics). The newest campaign wins.

const DAY = 24 * 3600_000;

/** At start: a campaign tag in the address is kept (no tag, nothing changes). */
export function keepSignupSource(search = window.location.search, now = Date.now()): void {
  const found = signupSourceFrom(search);
  if (!found) return;
  try { window.localStorage.setItem(SIGNUP_SOURCE_KEY, JSON.stringify({ ...found, at: now })); } catch { /* storage blocked: not counted */ }
}

function kept(now: number): SignupSource | null {
  try {
    const raw = window.localStorage.getItem(SIGNUP_SOURCE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { at?: unknown };
    const at = Number(value?.at);
    if (!Number.isFinite(at) || now - at > SIGNUP_SOURCE_DAYS * DAY || at > now + 60_000) { window.localStorage.removeItem(SIGNUP_SOURCE_KEY); return null; }
    return cleanSignupSource(value);
  } catch { return null; }
}

/** A new account (made in the last day) tells the server where it came from, once; the tag is then forgotten. */
export async function reportSignupSource(account: { id: string; created_at?: string | null }, now = Date.now()): Promise<void> {
  const made = account.created_at ? new Date(account.created_at).getTime() : NaN;
  if (!Number.isFinite(made) || now - made > DAY || now < made - 60_000) return;
  const source = kept(now);
  if (!source || !usageStatsAllowed()) return;
  try { window.localStorage.removeItem(SIGNUP_SOURCE_KEY); } catch { /* nothing kept */ }
  try {
    await apiFetch('/api/signup-source', { method: 'POST', headers: { 'X-Account-ID': account.id }, body: JSON.stringify(source) });
  } catch { /* not counted; never in the user's way */ }
}
