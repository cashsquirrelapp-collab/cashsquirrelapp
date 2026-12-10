// Some phone browsers draw their bottom toolbar over the page while 100dvh still counts the strip under it, so the
// phone's tab bar, at the bottom of a 100dvh layout, sat behind the toolbar (owner, 2026-12-10, a screenshot from a
// phone browser: "แท็บด้านล่าง ... ถูกไอคอนด้านล่างบังหมดเลย"). Pinned pieces (the Christmas trees, the fade) stayed in
// view, because the browser places position:fixed against what is really visible. So the phone layout takes its height
// from a hidden pinned box: --ksm-vh on <html>, read by App.tsx with 100dvh as the fallback. Where 100dvh is right the
// two are the same, so nothing moves there.

export const VISIBLE_HEIGHT_VAR = '--ksm-vh';

/** The height a top:0/bottom:0 pinned box gets, in CSS pixels, or null when it cannot be read. */
export function pinnedHeight(probe: Pick<HTMLElement, 'getBoundingClientRect'>): number | null {
  const height = probe.getBoundingClientRect().height;
  return Number.isFinite(height) && height > 0 ? Math.round(height) : null;
}

export function watchVisibleHeight(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return () => undefined;
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;top:0;bottom:0;left:0;width:0;visibility:hidden;pointer-events:none;z-index:-1';
  document.body.appendChild(probe);
  const root = document.documentElement;
  const update = () => {
    const height = pinnedHeight(probe);
    if (height === null) root.style.removeProperty(VISIBLE_HEIGHT_VAR);
    else root.style.setProperty(VISIBLE_HEIGHT_VAR, `${height}px`);
  };
  update();
  // Toolbars that slide in and out, turning the phone, and the first paint after fonts settle all resize the window.
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('pageshow', update);
  return () => {
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    window.removeEventListener('pageshow', update);
    probe.remove();
    root.style.removeProperty(VISIBLE_HEIGHT_VAR);
  };
}
