// The Christmas theme (owner's references of 2026-12-01): on by itself between two moments, off by itself after them. The
// decorations are drawn from /season (scripts/christmas); they never take a press and are never read out.
export const CHRISTMAS_FROM = Date.parse('2026-12-01T00:00:00+07:00');
export const CHRISTMAS_UNTIL = Date.parse('2026-12-28T00:00:00+07:00');

/** Automated browsers see it only when they ask, so the rest of the suite keeps its fixed screens. */
export function isChristmas(now = Date.now()): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try { if (navigator.webdriver && localStorage.getItem('krarok.season') !== 'christmas') return false; } catch { if (navigator.webdriver) return false; }
  return now >= CHRISTMAS_FROM && now < CHRISTMAS_UNTIL;
}

/** <html data-season="christmas"> is what season.css looks for. */
export function applySeason(): void {
  const root = document.documentElement;
  if (isChristmas()) root.dataset.season = 'christmas'; else delete root.dataset.season;
}
