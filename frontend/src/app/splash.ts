// The logo shown while the app opens (phones since 2026-10-22, computers and iPads since 2026-11-11). Since 2026-12-11
// (owner picked it from five: "ขอแบบ 2") dots gather into the mark, which shrinks into the o of Krar●k; its pieces and
// movement are public/splash-logo.js and public/splash-logo.css, shared with boot-skeleton.js and LINE's page.
// boot-skeleton.js draws it before the app's code arrives; the app calls hideSplash() once the page under it is ready.
// - It stays long enough for its entrance to finish (MIN_VISIBLE_MS), so it never just flickers.
// - It waits for the page's own loading placeholders (aria-busy) to go, for at most MAX_WAIT_MS more,
//   so the logo hands over to real content rather than to a skeleton.

const MIN_VISIBLE_MS = 1800;
const MAX_WAIT_MS = 2500;
const LEAVE_MS = 450;
const SETTLED_MIN_MS = 300;

interface SplashKit { markup(): string; play(el: HTMLElement): void }
const kit = (): SplashKit | undefined => (window as unknown as { KrarokSplash?: SplashKit }).KrarokSplash;

/**
 * The same logo on every device whenever the app has to wait (owner, 2026-11-02: the waiting squirrel "ไม่เข้าทีม" ...
 * "เอาโลโก้ที่เป็นแอนิเมชันในมือถือเอามาใส่"): the phone's opening logo, drawn over the page, then hideSplash() lets it
 * finish its entrance and fade into the page. A caption under it says what is being waited for, when that is not
 * simply the app opening. Already on screen (the phone's opening logo): kept, so it never starts over.
 */
export function showSplash(options: { caption?: string; label?: string } = {}): void {
  const splashKit = typeof document === 'undefined' ? undefined : kit();
  if (!splashKit) return; // public/splash-logo.js did not load: the page shows its own placeholders
  const current = document.getElementById('app-splash');
  // Still on screen, or on its way out: kept as it is (owner, 2026-11-14: the logo came up three times on opening).
  if (current) {
    if (current.dataset.leaving) {
      window.clearTimeout(pending);
      delete current.dataset.leaving;
      current.classList.remove('is-leaving');
    }
    setCaption(current, options.caption);
    return;
  }
  const dark = document.documentElement.classList.contains('dark');
  // Seen once already in this page (boot-skeleton.js or an earlier wait), or moments ago in this tab (LINE's page):
  // shown as its entrance ends, never again from the start.
  const settled = document.documentElement.dataset.splashSeen === '1' || Date.now() - lastShown() < RECENT_MS;
  document.documentElement.dataset.splashSeen = '1';
  markShown();
  const el = document.createElement('div');
  el.id = 'app-splash';
  el.className = `splash${dark ? ' dark' : ''}${settled ? ' is-settled' : ''}`;
  if (settled) el.dataset.settled = '1';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', options.label || 'กำลังเปิด Krarok');
  el.dataset.shownAt = String(Date.now());
  el.innerHTML = splashKit.markup();
  setCaption(el, options.caption);
  document.body.appendChild(el);
  splashKit.play(el);
}

function setCaption(el: HTMLElement, caption?: string): void {
  el.querySelector('.splash-caption')?.remove();
  if (!caption) return;
  const line = document.createElement('p');
  line.className = 'splash-caption';
  line.textContent = caption;
  el.appendChild(line);
}

// The one timer of the logo on its way out, so a wait that starts again keeps it (showSplash).
let pending: number | undefined;

// When the logo was last on screen in this tab, shared with boot-skeleton.js and LINE's page (liff-add.js).
const SHOWN_KEY = 'krarok:splash';
const RECENT_MS = 20_000;
function lastShown(): number {
  try { return Number(sessionStorage.getItem(SHOWN_KEY)) || 0; } catch { return 0; }
}
function markShown(): void {
  try { sessionStorage.setItem(SHOWN_KEY, String(Date.now())); } catch { /* none */ }
}

export function hideSplash(): void {
  const el = typeof document === 'undefined' ? null : document.getElementById('app-splash');
  if (!el || el.dataset.leaving) return;
  el.dataset.leaving = '1';
  const shownAt = Number(el.dataset.shownAt) || Date.now();
  const askedAt = Date.now();
  // A logo shown as it ends has no entrance to wait for: only long enough not to flicker.
  const minimum = el.dataset.settled ? SETTLED_MIN_MS : MIN_VISIBLE_MS;
  const leave = () => {
    el.classList.add('is-leaving');
    markShown();
    pending = window.setTimeout(() => el.remove(), LEAVE_MS);
  };
  const check = () => {
    if (!el.dataset.leaving) return;
    const entranceDone = Date.now() - shownAt >= minimum;
    const placeholders = document.querySelector('#root [aria-busy="true"]');
    if (entranceDone && (!placeholders || Date.now() - askedAt >= MAX_WAIT_MS)) leave();
    else pending = window.setTimeout(check, 80);
  };
  check();
}
