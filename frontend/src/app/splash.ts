// The logo shown while the app opens (phones since 2026-10-22, computers and iPads since 2026-11-11; look A was tried
// and taken back the same day: "เอาอันเดิมกลับมา"). boot-skeleton.js draws it before the app's code arrives; the app calls hideSplash() once the page under it is ready.
// - It stays long enough for its entrance to finish (MIN_VISIBLE_MS), so it never just flickers.
// - It waits for the page's own loading placeholders (aria-busy) to go, for at most MAX_WAIT_MS more,
//   so the logo hands over to real content rather than to a skeleton.
import { LOGO_MARK } from '../components/brand/logoMark';

const MIN_VISIBLE_MS = 1100;
const MAX_WAIT_MS = 2500;
const LEAVE_MS = 450;
const SETTLED_MIN_MS = 300;

// The logo mark, the same drawing boot-skeleton.js uses (public/kv/symbol.svg).
const MARK = LOGO_MARK;
const NAME_FONT = 'https://fonts.googleapis.com/css2?family=Prompt:wght@600&text=%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%A3%E0%B8%AD%E0%B8%81%E0%B8%95%E0%B8%B8%E0%B8%99%E0%B9%80%E0%B8%87%E0%B8%B4%E0%B8%99&display=swap';

/**
 * The same logo on every device whenever the app has to wait (owner, 2026-11-02: the waiting squirrel "ไม่เข้าทีม" ...
 * "เอาโลโก้ที่เป็นแอนิเมชันในมือถือเอามาใส่"): the phone's opening logo, drawn over the page, then hideSplash() lets it
 * finish its entrance and fade into the page. A caption under it says what is being waited for, when that is not
 * simply the app opening. Already on screen (the phone's opening logo): kept, so it never starts over.
 */
export function showSplash(options: { caption?: string; label?: string } = {}): void {
  if (typeof document === 'undefined') return;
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
  el.className = `splash${dark ? ' dark' : ''}${settled ? ' is-settled has-name' : ''}`;
  if (settled) el.dataset.settled = '1';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', options.label || 'กำลังเปิดกระรอกตุนเงิน');
  el.dataset.shownAt = String(Date.now());
  el.innerHTML = '<div class="splash-stage" aria-hidden="true"><span class="splash-glow"></span><span class="splash-ring"></span><span class="splash-ring is-late"></span>'
    + `<svg class="splash-mark" viewBox="0 0 1000 1000"><path fill="#E65F2B" fill-rule="evenodd" d="${MARK}"/></svg></div>`
    + '<div class="splash-name" aria-hidden="true">กระรอก<em>ตุนเงิน</em></div>'
    + '<div class="splash-dots" aria-hidden="true"><i></i><i></i><i></i></div>';
  setCaption(el, options.caption);
  document.body.appendChild(el);
  if (!document.querySelector(`link[href="${NAME_FONT}"]`)) {
    const font = document.createElement('link');
    font.rel = 'stylesheet';
    font.href = NAME_FONT;
    document.head.appendChild(font);
  }
  const name = () => el.classList.add('has-name');
  if (document.fonts?.load) document.fonts.load('600 24px Prompt', 'กระรอกตุนเงิน').then(name, name);
  window.setTimeout(name, 1400);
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
