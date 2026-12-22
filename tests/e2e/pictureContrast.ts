import type { Page } from '@playwright/test';

/** The contrast of every word and icon over the picture and its colours, against what is really painted behind it. */
export async function pictureContrast(page: Page): Promise<{ what: string; need: number; ratio: number }[]> {
  const spots = await page.evaluate(() => {
    const rgb = (value: string) => { const pen = document.createElement('canvas').getContext('2d')!; pen.fillStyle = value; pen.fillRect(0, 0, 1, 1); return [...pen.getImageData(0, 0, 1, 1).data]; };
    const found: { what: string; ink: number[]; need: number; box: number[] }[] = [];
    const add = (what: string, node: Element, need?: number) => {
      const style = getComputedStyle(node), walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      let box = node.getBoundingClientRect(), words = need ? null : walk.nextNode();
      while (words && !words.textContent?.trim()) words = walk.nextNode();
      if (words) { const range = document.createRange(); range.selectNodeContents(words); box = range.getBoundingClientRect(); } // the words alone, not the round corners outside a button
      if (box.width < 2 || box.height < 2 || box.bottom > innerHeight || box.top < 0 || box.left < 0 || box.right > innerWidth) return;
      const big = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.6 && Number(style.fontWeight) >= 700);
      found.push({ what, ink: rgb(style.color), need: need ?? (big ? 3 : 4.5), box: [box.left, box.top, box.width, box.height] });
    };
    for (const node of document.querySelectorAll('.bc-label :is(h2, p, dt, dd), .bc-dress, .ios-seg-item, .wb-bar p > span, .app-nav-label, .ksm-views > button, .ksm-wordmark')) if (node.textContent?.trim()) add(`${node.className || node.tagName} ${node.textContent.trim().slice(0, 14)}`, node);
    for (const node of document.querySelectorAll('.app-sidebar button svg, .ksm-iconbtn svg, .bc-dress svg, .app-menu-float svg')) add(`icon ${node.closest('button')?.textContent?.trim().slice(0, 14) || node.closest('button')?.getAttribute('aria-label')}`, node, 3);
    // The names of the statuses on a phone, and a card: its client, day and pills, on whatever is under them.
    for (const node of document.querySelectorAll('.wb-jump > div > button, .wb-card:first-child :is(.wb-face-words > b, .wb-client, .wb-date, .wb-field.is-chip), .wb-col > .wb-add, .wb-act:not(.is-add)')) if (node.getBoundingClientRect().right < innerWidth - 60 && node.getBoundingClientRect().bottom < innerHeight - 100) add(`board ${node.textContent?.trim().slice(0, 18)}`, node);
    return found;
  });
  const hide = await page.addStyleTag({ content: '#app-splash { display: none !important; } .bc-label *, .bc-dress, .ios-seg-item, .wb-bar p, .wb-bar p *, .app-sidebar button, .app-sidebar .app-nav-label, .ksm-views > button, .ksm-wordmark, .wb-jump button, .wb-jump button *, .wb-card *, .wb-add, .wb-act { color: transparent !important; } .app-sidebar svg, .ksm-iconbtn svg, .ksm-brand-mark, .bc-dress svg, .ios-seg svg, .app-menu-float svg, .wb-card svg, .wb-add svg, .wb-jump i, .wb-act-dots { visibility: hidden !important; } * { transition: none !important; }' });
  await page.waitForTimeout(80);
  const shot = (await page.screenshot()).toString('base64');
  await hide.evaluate(node => (node as Element).remove());
  return page.evaluate(async ({ shot, spots }) => {
    const picture = new Image(); picture.src = `data:image/png;base64,${shot}`; await picture.decode();
    const board = document.createElement('canvas'); board.width = picture.width; board.height = picture.height;
    const pen = board.getContext('2d', { willReadFrequently: true })!; pen.drawImage(picture, 0, 0);
    const scale = picture.width / innerWidth;
    const lum = (c: ArrayLike<number>) => { const [r, g, b] = [c[0], c[1], c[2]].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return spots.map(spot => {
      const [x, y, w, h] = spot.box.map(v => Math.max(1, Math.round(v * scale))), seen = pen.getImageData(x, y, w, h).data, ink = lum(spot.ink), all: number[] = [];
      for (let at = 0; at < seen.length; at += 4 * 3) { const l = lum(seen.subarray(at, at + 3)); all.push((Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05)); }
      all.sort((a, b) => a - b);
      return { what: spot.what, need: spot.need, ratio: Math.round(all[Math.floor(all.length * 0.03)] * 100) / 100 };
    });
  }, { shot, spots });
}