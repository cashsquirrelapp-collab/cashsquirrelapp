import { AD_EVENTS, META_PIXEL_ID, adValueOf, pixelOn, type AdEvent } from '../../../shared/ads';
import type { PaidTier } from '../../../shared/plans';
import { COOKIE_CHOICE_EVENT, adCookiesAllowed } from './cookieConsent';
import { apiFetch } from './api';

// The Facebook Pixel (shared/ads.ts), loaded only with the Pixel on and the visitor's "ยอมรับทั้งหมด" for ad cookies.
// Public pages send a PageView; the app sends only the two moments that matter, an account made and a plan paid, each
// from the browser and once more from the server (Conversions API) under one event id, so Meta counts it once.
// No inline script (the site's CSP allows none): the Pixel's own queue is made here, then its file is loaded.

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue: unknown[]; push?: unknown; loaded?: boolean; version?: string };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

let loaded = false;
let pageViewSent = false;

export const adsAllowed = () => pixelOn() && adCookiesAllowed();

function load(): boolean {
  if (!adsAllowed()) return false;
  if (loaded) return true;
  loaded = true;
  if (!window.fbq) {
    const queue = function (this: unknown, ...args: unknown[]) {
      // Meta's file replaces the queue with callMethod once it runs; until then each call waits in line.
      if (queue.callMethod) queue.callMethod(...args); else queue.queue.push(args);
    } as Fbq;
    queue.push = queue; queue.loaded = true; queue.version = '2.0'; queue.queue = [];
    window.fbq = queue;
    window._fbq ??= queue;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }
  // No automatic button and page reading: only the events below.
  window.fbq!('set', 'autoConfig', false, META_PIXEL_ID);
  window.fbq!('init', META_PIXEL_ID);
  return true;
}

/** Public pages (the landing): one PageView once ad cookies are allowed, and the Pixel follows a later change of mind. */
export function startPublicPixel(): () => void {
  const choose = () => {
    if (adsAllowed()) {
      if (!load()) return;
      window.fbq?.('consent', 'grant');
      if (!pageViewSent) { pageViewSent = true; window.fbq?.('track', 'PageView'); }
    } else window.fbq?.('consent', 'revoke');
  };
  choose();
  window.addEventListener(COOKIE_CHOICE_EVENT, choose);
  return () => window.removeEventListener(COOKIE_CHOICE_EVENT, choose);
}

const cookie = (name: string) => document.cookie.split('; ').find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
const newEventId = (event: AdEvent) => `${event}-${crypto.randomUUID()}`;

/** An account made, or a plan paid: the browser's event, then the server's copy (which checks it really happened). */
export async function trackAdEvent(event: AdEvent, accountId: string, paid?: PaidTier): Promise<void> {
  if (!AD_EVENTS.includes(event) || !load()) return;
  const eventId = newEventId(event);
  const value = event === 'Subscribe' && paid ? { value: adValueOf(paid), currency: 'THB' } : {};
  window.fbq?.('track', event, value, { eventID: eventId });
  const fbp = cookie('_fbp');
  const fbc = cookie('_fbc');
  try {
    await apiFetch('/api/ads-event', { method: 'POST', headers: { 'X-Account-ID': accountId },
      body: JSON.stringify({ event, eventId, ...(fbp ? { fbp } : {}), ...(fbc ? { fbc } : {}), page: window.location.pathname }) });
  } catch { /* The browser's event stands; the server's copy is a second chance, never a blocker. */ }
}

/** A new account (made in the last 30 minutes) is told once per browser. */
export function trackNewAccount(account: { id: string; created_at?: string | null }, now = Date.now()): void {
  const made = account.created_at ? new Date(account.created_at).getTime() : NaN;
  if (!Number.isFinite(made) || now - made > 30 * 60_000 || now < made - 60_000 || !adsAllowed()) return;
  const key = `krarok_ad_signup_${account.id}`;
  try { if (window.localStorage.getItem(key)) return; window.localStorage.setItem(key, '1'); } catch { return; }
  void trackAdEvent('CompleteRegistration', account.id);
}
