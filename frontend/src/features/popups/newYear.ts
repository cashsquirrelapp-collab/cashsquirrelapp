// การ์ดอวยพรปีใหม่ 2570 (owner, 2026-12-31: "ในเว็บไซต์ถ้าใครกดมาเปิดกูอยากทำการ์ดคำอวยพรให้กับทุกคน"): who gets the card now. The card
// itself is its own download (NewYearCard.tsx), so this small part is all a page carries. Once a device on the website and once
// in the app, where it has the person's own name; someone who had it in the app does not get it again on the website.
export const NEW_YEAR_FROM = Date.parse('2026-12-31T18:00:00+07:00');
export const NEW_YEAR_DAY = Date.parse('2027-01-01T00:00:00+07:00');
/** The end of the long weekend, Sunday 3 January. */
export const NEW_YEAR_UNTIL = Date.parse('2027-01-04T00:00:00+07:00');
const KEY = 'krarok.newyear2570';

/** Automated browsers get it only when they ask (localStorage krarok.newyear2570=ask), so the other tests keep their screens. */
export function newYearCardDue(place: 'web' | 'app', now = Date.now()): boolean {
  if (typeof window === 'undefined' || now < NEW_YEAR_FROM || now >= NEW_YEAR_UNTIL) return false;
  try {
    const seen = localStorage.getItem(KEY);
    if (navigator.webdriver && !seen) return false;
    return seen === null || seen === 'ask' || (place === 'app' && seen === 'web');
  } catch { return false; /* storage blocked: it would come on every visit */ }
}
export function markNewYearCard(place: 'web' | 'app'): void {
  try { localStorage.setItem(KEY, place); } catch { /* not kept: due() already says no */ }
}
