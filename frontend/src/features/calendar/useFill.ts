import React from 'react';

const placeOf = (box: HTMLElement) => { let top = 0; for (let at: HTMLElement | null = box; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop; return top; };

/**
 * A frame that always reaches the foot of the screen (owner, 2026-12-19: "ให้มันลงมาด้านล่างเลย ยาวลงมาด้านล่างเลย"). It sets the
 * least height as --fill and takes back the empty space the page keeps under its content for the squirrel or the phone's
 * bar; the same space stands inside the frame as --spare, so its last line is still scrolled clear of them.
 */
export function useFill(ref: React.RefObject<HTMLElement | null>, on: boolean, edge: number): void {
  React.useLayoutEffect(() => {
    const box = ref.current, page = box?.closest<HTMLElement>('#main-content');
    if (!on || !box || !page) return;
    const fit = () => {
      let under = 0;
      for (let at = box.parentElement; at; at = at.parentElement) { under += parseFloat(getComputedStyle(at).paddingBottom) || 0; if (at === page) break; }
      const spare = Math.max(0, Math.round(under) - edge);
      box.style.setProperty('--spare', `${spare}px`);
      box.style.setProperty('--fill', `${Math.max(320, Math.floor(page.clientHeight - placeOf(box) + placeOf(page) - edge))}px`);
      box.style.marginBottom = spare ? `${-spare}px` : '';
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(page);
    for (let at = box.previousElementSibling; at; at = at.previousElementSibling) watch.observe(at);
    return () => watch.disconnect();
  });
}
