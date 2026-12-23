import { useSyncExternalStore } from 'react';

// The eye (owner, 2026-12-23: "อยากให้มันมีปุ่มตาเพื่อปิดเลขจำนวนเงินด้วย ... จำนวนเงินทั้งหมดได้"). One switch for every page, kept on
// this device. It covers what is drawn, never the data: while it is on, every amount in the page's text and labels is replaced by dots before
// the browser paints, and what leaves the app (PDF, copied words, exports, what เลขา is asked) still carries the real figures.
//
//   data-real-money   what is inside is never covered: our own prices, a payment being made, a page being turned into a PDF
//   data-money        what is inside is money even without ฿, or a field that takes an amount
//   data-not-money    a number field that is not an amount (a rate, a count)

const KEY = 'ksm_hide_amounts'; // the phone overview's own switch from before; whoever had it on keeps it on
export const MONEY_DOTS = '••••';

const NUMBER = /\d+(?:,\d{3})*(?:\.\d+)?(?:\s?(?:พัน(?!ธ)|หมื่น|แสน|ล้าน)+|[KMBkmb](?![A-Za-z]))?/g;
const SIGN_BEFORE = /(?:฿|THB)\s?[-−+]?\s?$/;
const WORD_AFTER = /^\s?(?:บาท|สตางค์|฿(?!\s?[-−+]?\d)|THB(?!\s?\d)|[Bb]aht)/; // "INV-0007" beside "฿500" is a number of its own
const RANGE_AFTER = /^\s?[-–~]\s?\d[\d,.]*\s?(?:บาท|THB|[Bb]aht)/;
const OTHER_AFTER = /^\s?(?:%|โทเคน|[Tt]okens?|แถว|[Rr]ows?|ตัวอักษร|[Cc]haracters?|วิว|[Vv]iews?|ผู้ติดตาม|[Ff]ollowers?|[KMG]B|px)/;
const OTHER_BEFORE = /(?:โทเคน|[Tt]okens?|แถว|[Rr]ows?|วิว|[Vv]iews?|ผู้ติดตาม|[Ff]ollowers?)[^\d฿]{0,14}$/;
const ALONE = /^\s*[-−+(]?\s?(?:\d[\d,]*\.\d{2}|\d[\d,.]*[KMBkmb])\)?\s*$/;
const THAI_WORDS = /(?:(?:ศูนย์|หนึ่ง|เอ็ด|สอง|ยี่|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|ร้อย|พัน|หมื่น|แสน|ล้าน)\s?)+(?=บาท|สตางค์)/g;
const ENGLISH_WORDS = /(?:[A-Z][a-z]+(?:-[A-Z][a-z]+)?\s)+(?=(?:Baht|Satang)\b)/g;

/** The words with every amount in them turned to dots. `before` and `after` are what stands right beside them on the page (฿ and the figure
 *  are often two pieces of text), `all` says that every number here is money. */
export function maskMoney(text: string, before = '', after = '', all = false): string {
  const alone = ALONE.test(text);
  return text
    .replace(NUMBER, (found, at: number) => {
      const left = before + text.slice(0, at), right = text.slice(at + found.length) + after;
      if (/[\d.,]$/.test(left) && /\d[.,]?$/.test(left)) return found; // the tail of something that is not one number
      const money = all || SIGN_BEFORE.test(left) || WORD_AFTER.test(right) || RANGE_AFTER.test(right)
        || (!OTHER_AFTER.test(right) && !OTHER_BEFORE.test(left) && (alone || found.includes(',') || /[พหแล]/.test(found)));
      return money ? MONEY_DOTS : found;
    })
    .replace(THAI_WORDS, MONEY_DOTS)
    .replace(ENGLISH_WORDS, `${MONEY_DOTS} `);
}

const LABELS = ['aria-label', 'title', 'aria-valuetext', 'aria-description'];
const LEFT_ALONE = '[data-real-money], script, style, noscript, textarea, [contenteditable="true"]';
type Covered = { real: string; shown: string };
let texts = new WeakMap<Text, Covered>();
let labels = new WeakMap<Element, Record<string, Covered>>();
const maybe = (text: string) => /\d|บาท|สตางค์|Baht|Satang/.test(text);

/** What is written right beside a piece of text, looking one element up when it stands alone in its own. */
function beside(node: Text, side: 'previousSibling' | 'nextSibling'): string {
  let at: Node | null = node;
  for (let up = 0; up < 2 && at; up++) {
    let next: ChildNode | null = at[side];
    while (next && !next.textContent?.trim()) next = next[side];
    if (next) return side === 'previousSibling' ? next.textContent!.slice(-24) : next.textContent!.slice(0, 24);
    at = at.parentNode;
  }
  return '';
}

function coverText(node: Text) {
  const now = node.data;
  if (texts.get(node)?.shown === now) return;
  const shown = maybe(now) ? maskMoney(now, beside(node, 'previousSibling'), beside(node, 'nextSibling'), Boolean(node.parentElement?.closest('[data-money]'))) : now;
  if (shown === now) { texts.delete(node); return; }
  texts.set(node, { real: now, shown });
  node.data = shown;
}

function coverLabels(el: Element) {
  for (const name of LABELS) {
    const now = el.getAttribute(name);
    const known = labels.get(el);
    if (now === null || known?.[name]?.shown === now) continue;
    const shown = maybe(now) ? maskMoney(now) : now;
    if (shown === now) { if (known) delete known[name]; continue; }
    labels.set(el, { ...known, [name]: { real: now, shown } });
    el.setAttribute(name, shown);
  }
}

/** A name or a note being written is the person's own words, kept by the field itself, so its text cannot be changed here: one that tells an
 *  amount is covered whole (index.css) until it is pressed. */
function coverField(field: HTMLInputElement | HTMLTextAreaElement) {
  if (field instanceof HTMLInputElement && (!['text', 'search'].includes(field.type) || field.inputMode === 'decimal')) return;
  if (field.closest('[data-real-money]')) return;
  field.toggleAttribute('data-money-said', maybe(field.value) && maskMoney(field.value) !== field.value);
}
const FIELDS = 'input, textarea';
const fieldsIn = (el: Element) => { if (el.matches(FIELDS)) coverField(el as HTMLInputElement); el.querySelectorAll<HTMLInputElement>(FIELDS).forEach(coverField); };
const onLeave = (event: FocusEvent) => { if (event.target instanceof Element && event.target.matches(FIELDS)) coverField(event.target as HTMLInputElement); };

function walk(root: Node, onText: (node: Text) => void, onElement: (el: Element) => void) {
  const start = root instanceof Element ? root : root.parentElement;
  if (!start || start.closest(LEFT_ALONE)) return;
  if (root instanceof Text) return onText(root);
  if (!(root instanceof Element)) return;
  onElement(root);
  const steps = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => (node instanceof Element && node.matches(LEFT_ALONE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  while (steps.nextNode()) {
    const node = steps.currentNode;
    if (node instanceof Text) onText(node); else onElement(node as Element);
  }
}

function read(changes: MutationRecord[]) {
  for (const change of changes) {
    const field = (change.target instanceof Element ? change.target : change.target.parentElement)?.closest('textarea');
    if (field) coverField(field);
    else if (change.type === 'childList') change.addedNodes.forEach(node => { if (node.isConnected) { walk(node, coverText, coverLabels); if (node instanceof Element) fieldsIn(node); } });
    else if (change.type === 'characterData') { if (change.target instanceof Text) walk(change.target, coverText, coverLabels); }
    else if (change.attributeName === 'value') { if (change.target instanceof HTMLInputElement) coverField(change.target); }
    else if (!(change.target as Element).closest(LEFT_ALONE)) coverLabels(change.target as Element);
  }
}

let watcher: MutationObserver | null = null;
/** Runs before the next paint, so an amount that has just been drawn is never seen. */
function cover() {
  if (watcher) return;
  watcher = new MutationObserver(read);
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...LABELS, 'value'] });
  document.addEventListener('focusout', onLeave);
  walk(document.body, coverText, coverLabels);
  fieldsIn(document.body);
}
function uncover() {
  if (!watcher) return;
  read(watcher.takeRecords());
  watcher.disconnect();
  watcher = null;
  document.removeEventListener('focusout', onLeave);
  document.querySelectorAll('[data-money-said]').forEach(field => field.removeAttribute('data-money-said'));
  walk(document.body, node => { const known = texts.get(node); if (known?.shown === node.data) node.data = known.real; }, el => {
    for (const [name, known] of Object.entries(labels.get(el) ?? {})) if (el.getAttribute(name) === known.shown) el.setAttribute(name, known.real);
  });
  texts = new WeakMap(); labels = new WeakMap();
}

// Browser storage may be unavailable: the eye then works for this visit.
const stored = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let hidden = stored();
let inApp = false;
let paused = false;
const listeners = new Set<() => void>();
function settle() {
  const on = hidden && inApp && !paused;
  document.documentElement.toggleAttribute('data-money-hidden', on);
  if (on) cover(); else uncover();
}
function set(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  settle();
  listeners.forEach(listener => listener());
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('storage', event => { if (event.key === KEY || event.key === null) set(stored()); });

/** Only the signed-in app is covered; the front page, sign-in and a client's document page never are. */
export function setMoneyInApp(open: boolean) { if (open !== inApp) { inApp = open; settle(); } }
export function toggleMoneyHidden() {
  try { localStorage.setItem(KEY, hidden ? '0' : '1'); } catch { /* still hides for this visit */ }
  set(!hidden);
}
export const moneyHidden = () => hidden;
export const useMoneyHidden = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, moneyHidden, () => false);

/** A paper to hand in carries the real figures. */
export function printWithMoney() {
  paused = true; settle();
  window.addEventListener('afterprint', () => { paused = false; settle(); }, { once: true });
  window.print();
}
