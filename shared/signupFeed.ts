// The admin page's live sign-ups card (owner, 2026-11-28). Built by backend/src/services/signupFeed.ts.
export type SignupVia = 'google' | 'line' | 'email' | 'other';
export interface SignupFeedItem {
  userId: string; publicId: string | null; displayName: string | null; createdAt: string; via: SignupVia; confirmed: boolean;
  /** The Google profile picture the account signed in with (https, Google's picture host only). */
  avatarUrl?: string | null;
  /** The sign-in address: for the owner only, never for team admins; none for accounts opened through LINE. */
  email?: string | null;
  /** The campaign that brought it (shared/signupSource.ts), e.g. "facebook"; none for most. */
  source?: string | null;
}
/** Sign-ups that came with a campaign tag, per source: all of them and today's. */
export interface SignupSourceCount { source: string; total: number; today: number }
export interface SignupFeed { total: number; today: number; latest: SignupFeedItem[]; at: string; bySource?: SignupSourceCount[] }

/** LINE's picture hosts (profile pictures come from any of these; the page's img-src allows them). */
export const LINE_PICTURE_HOSTS: readonly string[] = ['profile.line-scdn.net', 'sprofile.line-scdn.net', 'obs.line-scdn.net'];

/** A picture address the page may show: https on Google's or LINE's picture hosts (the page's img-src allows these). */
export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname.endsWith('.googleusercontent.com') || LINE_PICTURE_HOSTS.includes(url.hostname)) ? url.toString() : null;
  } catch { return null; }
}
