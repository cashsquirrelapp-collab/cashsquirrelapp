// The landing opens without the app (owner, 2026-12-09: "เอาเลย แก้ความเร็วหน้าแรก"). Before this, a visitor from an ad
// downloaded the whole app (about 670 KB compressed: spreadsheets, charts, every page) before the landing could draw:
// about 7.5 s to the LINE button on a slow phone connection. Now main.tsx shows the landing from its own small files
// when the address is the bare home page (or the home page with an ad's tags) and nothing says this browser is signed
// in; everything else loads the app as before. A session the browser cannot see (just back from Google or Facebook
// sign-in, which returns to /) is asked of the server first, so a signed-in person still opens the app.

/** Ad and campaign tags: the only query a landing visit may carry. Anything else is for the app (sign-in returns,
 *  links from LINE, settings tabs), so it opens the app as before. */
const LANDING_QUERY = /^(?:utm_[a-z]+|fbclid|gclid|ttclid)$/;

export const SIGNED_IN_HINT = 'cashflow_signed_in';
const GUEST_SESSION = 'cashflow_guest_session';

export function opensOnLanding(place: { pathname: string; search: string; hash: string }, signedInHint: boolean, standalone: boolean): boolean {
  if (signedInHint || standalone || place.pathname !== '/') return false;
  // The landing's own section links (#plans) are fine; a sign-in hash (#access_token=…) is not.
  if (place.hash && !/^#[\w-]*$/.test(place.hash)) return false;
  for (const key of new URLSearchParams(place.search).keys()) if (!LANDING_QUERY.test(key)) return false;
  return true;
}

/** This page, as the browser opened it. */
export function landingFirst(): boolean {
  let hint = false;
  // Signed in before, or trying the app as a guest (that session lives only in this browser): the app opens as before.
  try { hint = window.localStorage.getItem(SIGNED_IN_HINT) === '1' || window.localStorage.getItem(GUEST_SESSION) !== null; } catch { /* storage blocked: no hint */ }
  const standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches) || (window.navigator as { standalone?: boolean }).standalone === true;
  return opensOnLanding(window.location, hint, standalone);
}

/** Whether the server holds a session for this browser (sign-in cookies are not readable here). */
export async function sessionOpen(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher('/api/auth', { credentials: 'same-origin', cache: 'no-store', headers: { 'X-CSRF-Protection': '1' } });
    if (!response.ok) return false;
    const body = await response.json() as { session?: { user?: unknown } | null };
    return Boolean(body?.session?.user);
  } catch { return false; }
}
