// The visitor's cookie choice (owner, 2026-11-02: "ทำปุ่มยอมรับคุกกี้"). The site uses only the cookies sign-in and
// security need, keeps some preferences in the browser, and keeps usage statistics: feature use, and when the account
// is on the app (the privacy policy, sections 2 and 7). The one optional part is those statistics: "เฉพาะที่จำเป็น"
// turns them off for this browser.
// Kept in this browser only; the banner comes back when the choice is cleared or its version changes.

export const COOKIE_CONSENT_KEY = 'krarok_cookie_consent';
/** Fired to open the banner again (the footer's ตั้งค่าคุกกี้). */
export const COOKIE_SETTINGS_EVENT = 'krarok:cookie-settings';
// Version 2 (2026-12-09, Facebook ads, shared/ads.ts): the banner names Meta's ad cookies, and "ยอมรับทั้งหมด" also allows
// them (`ads`). A version-1 choice was made before ads were named: its statistics choice stands, it never allows ads, and
// the landing asks again once the Pixel is on (features/marketing/LandingPage.tsx).
export interface CookieConsent { v: 1 | 2; stats: boolean; ads?: boolean; at: string }

export function readCookieConsent(): CookieConsent | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    const value = raw ? JSON.parse(raw) as Partial<CookieConsent> : null;
    if (!value || typeof value.stats !== 'boolean' || typeof value.at !== 'string') return null;
    if (value.v === 1) return { v: 1, stats: value.stats, at: value.at };
    return value.v === 2 && typeof value.ads === 'boolean' ? { v: 2, stats: value.stats, ads: value.ads, at: value.at } : null;
  } catch {
    return null;
  }
}

/** Meta's ad cookies: only a version-2 "ยอมรับทั้งหมด". */
export function adCookiesAllowed(): boolean {
  const choice = readCookieConsent();
  return choice?.v === 2 && choice.ads === true;
}

/** Fired after a choice is saved, so a signed-in app can pass it on (App.tsx, usageAnalyticsApi.statsChoice). */
export const COOKIE_CHOICE_EVENT = 'krarok:cookie-choice';

export function saveCookieConsent(stats: boolean, ads = stats): CookieConsent {
  const value: CookieConsent = { v: 2, stats, ads, at: new Date().toISOString() };
  try { window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(value)); } catch { /* storage blocked: asked again next visit */ }
  try { window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT)); } catch { /* no window events (tests) */ }
  return value;
}

/** Usage statistics (feature views, presence) are sent unless this browser chose essential cookies only. */
export function usageStatsAllowed(): boolean {
  return readCookieConsent()?.stats !== false;
}

export function openCookieSettings(): void {
  window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT));
}
