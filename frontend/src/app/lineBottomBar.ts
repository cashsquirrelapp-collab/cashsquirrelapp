// LINE's own browser on iPhones with a home bar ends the page above the home-bar strip and fills that strip with white.
// On 2026-12-09 the phone's 100dvh layout ran into the strip and the tab bar was cut off (owner: "ปุ่มแท็บด้านล่างเอาขึ้นมา
// อีกได้ปะ เพราะว่ามันโดนบัง"), so the bottom pieces were lifted a fixed 34px there. Since 2026-12-11 the layout takes its
// height from what is really visible (visibleHeight.ts), and the two lifts stacked: the tab bar floated 84px up over a
// wide band of snow and LINE's white strip (owner, 2026-12-11, a screenshot from LINE: "แท็บด้านล่าง ... มันขาว").
//
// Now the page asks LINE to let it draw into the strip (viewport-fit=cover, only here), so the strip shows the page's own
// colour. A real phone (owner's screenshot, 2026-12-15: "เอาแท็บด้านล่างลงไปอีก") showed that LINE still ends the page
// above the strip while reporting the 34pt inset, so the tab bar floated 83pt up: index.css sets --ksm-sab to 0 under
// html.in-line-ios and the bottom pieces keep their usual gap above the page's end. If drawing to the edges ever put
// the page under LINE's own header or the notch (a top or side inset appears), the page takes the request back. Phones
// without a home bar (iPhone SE, 8), Safari and Android are left as they are.

export function isLineOnHomeBarIphone(agent: string, screenLongSide: number): boolean {
  return /\bLine\//.test(agent) && /\biPhone\b/.test(agent) && screenLongSide >= 812;
}

/** The viewport meta's content asking to draw to the screen's edges; unchanged when it already names a fit. */
export function withViewportCover(content: string): string {
  if (/viewport-fit\s*=/.test(content)) return content;
  const rest = content.trim().replace(/,\s*$/, '');
  return rest ? `${rest}, viewport-fit=cover` : 'viewport-fit=cover';
}

export function markLineBottomBar(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!isLineOnHomeBarIphone(navigator.userAgent, Math.max(window.screen.width, window.screen.height))) return;
  document.documentElement.classList.add('in-line-ios');
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || !document.body) return;
  const before = meta.content;
  const cover = withViewportCover(before);
  if (cover === before) return;
  meta.content = cover;
  // The insets change once LINE has applied the request, which resizes the page: check then, and once now.
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;z-index:-1;'
    + 'height:env(safe-area-inset-top, 0px);width:calc(env(safe-area-inset-left, 0px) + env(safe-area-inset-right, 0px))';
  document.body.appendChild(probe);
  const check = () => {
    const { width, height } = probe.getBoundingClientRect();
    if (width < 1 && height < 1) return;
    meta.content = before;
    window.removeEventListener('resize', check);
    probe.remove();
  };
  window.addEventListener('resize', check);
  check();
}
