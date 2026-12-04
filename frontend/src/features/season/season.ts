// The Christmas theme (owner's references of 2026-12-01): on by itself between two moments, off by itself after them. The
// decorations are drawn from /season (scripts/christmas); they never take a press and are never read out.
export const CHRISTMAS_FROM = Date.parse('2026-12-01T00:00:00+07:00');
export const CHRISTMAS_UNTIL = Date.parse('2026-12-28T00:00:00+07:00');
/** Owner, 2026-12-04: "ฝากเอาไฟล์คริสต์มาสออกหน่อย". Off for everyone; a browser that sets localStorage krarok.season=christmas
 *  (the owner's preview, the browser tests) still sees it inside the dates. Set to false to bring it back. */
export const CHRISTMAS_SWITCHED_OFF = true;

/** Automated browsers see it only when they ask, so the rest of the suite keeps its fixed screens. */
export function isChristmas(now = Date.now()): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  let asked = false;
  try { asked = localStorage.getItem('krarok.season') === 'christmas'; } catch { /* storage blocked: not asked */ }
  if ((CHRISTMAS_SWITCHED_OFF || navigator.webdriver) && !asked) return false;
  return now >= CHRISTMAS_FROM && now < CHRISTMAS_UNTIL;
}

/** Keeps it right on pages left open: at the moment it starts or ends, and when a sleeping phone comes back. */
export function startSeason(): void {
  applySeason();
  window.setInterval(applySeason, 60_000);
  document.addEventListener('visibilitychange', applySeason);
  const left = CHRISTMAS_UNTIL - Date.now();
  if (left > 0 && left < 2_000_000_000) window.setTimeout(applySeason, left + 50);
}

/** <html data-season="christmas"> is what season.css looks for. */
export function applySeason(): void {
  const root = document.documentElement;
  if (isChristmas()) root.dataset.season = 'christmas'; else delete root.dataset.season;
}
