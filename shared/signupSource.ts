// Where a sign-up came from (owner, 2026-12-09: "เอาเลย ทำ A C B D", B: count the sign-ups the Facebook ads really bring,
// since Meta's own numbers miss people). An ad links to krarok.com with ?utm_source=facebook (Meta also adds fbclid by
// itself). The site keeps that tag in this browser for 30 days, and an account made here within a day carries it
// (Supabase app_metadata, written by the server only), so the admin's live sign-ups show which came from a campaign.
// A sign-up inside LINE starts in LINE's own browser, which never saw the tag: those are not counted here.

export const SIGNUP_SOURCE_KEY = 'krarok_signup_source';
export const SIGNUP_SOURCE_DAYS = 30;
/** A source or campaign name: lower-case letters, digits, dot, dash and underscore, at most 40. */
export const SIGNUP_SOURCE_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,39}$/;

export interface SignupSource { source: string; campaign?: string }

const ALIASES: Readonly<Record<string, string>> = {
  fb: 'facebook', 'facebook.com': 'facebook', 'm.facebook.com': 'facebook', 'l.facebook.com': 'facebook',
  ig: 'instagram', 'instagram.com': 'instagram',
};

const clean = (value: string | null | undefined): string | undefined => {
  const text = (value || '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
  return SIGNUP_SOURCE_PATTERN.test(text) ? text : undefined;
};

/** The campaign tag in a page address's query (utm_source, else Meta's fbclid), or null. */
export function signupSourceFrom(search: string): SignupSource | null {
  const params = new URLSearchParams(search);
  const named = clean(params.get('utm_source'));
  const source = named ? (ALIASES[named] ?? named) : params.has('fbclid') ? 'facebook' : undefined;
  if (!source) return null;
  const campaign = clean(params.get('utm_campaign'));
  return campaign ? { source, campaign } : { source };
}

/** A stored or sent tag, checked: null when anything is off. */
export function cleanSignupSource(value: unknown): SignupSource | null {
  if (!value || typeof value !== 'object') return null;
  const { source, campaign } = value as { source?: unknown; campaign?: unknown };
  if (typeof source !== 'string' || !SIGNUP_SOURCE_PATTERN.test(source)) return null;
  if (campaign !== undefined && (typeof campaign !== 'string' || !SIGNUP_SOURCE_PATTERN.test(campaign))) return null;
  return campaign ? { source, campaign } : { source };
}

/** The name shown to the team. */
export function signupSourceLabel(source: string): string {
  return ({ facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', line: 'LINE', google: 'Google', youtube: 'YouTube' } as Record<string, string>)[source] ?? source;
}
