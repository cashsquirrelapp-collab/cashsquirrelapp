// The members' LINE menu picture from menu.html (2500x1686 JPEG under LINE's 1 MB limit), plain and Christmas.
//   node scripts/line-menu/2026-12-04/render.mjs   (after: npx tsx scripts/line-menu/2026-12-03/mascot-note.tsx … for both svgs)
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
const pub = new URL('../../../frontend/public/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--allow-file-access-from-files'] });
for (const xmas of [false, true]) {
  const page = await browser.newPage({ viewport: { width: 2500, height: 1686 } });
  await page.goto(`file://${here}menu.html${xmas ? '?xmas' : ''}`);
  const note = readFileSync(`${here}mascot-note${xmas ? '-xmas' : ''}.svg`, 'utf8').replaceAll('"/season/', `"file://${pub}season/`);
  await page.evaluate(([html, seasonDir]) => {
    document.getElementById('note').innerHTML = html;
    for (const img of document.querySelectorAll('img[src^="season/"]')) img.src = seasonDir + img.getAttribute('src').slice(7);
  }, [note, `file://${pub}season/`]);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  const out = `${pub}line/${xmas ? 'richmenu-members-xmas-2026-12-15b.jpg' : 'richmenu-members-2026-12-15b.jpg'}`;
  writeFileSync(out, await page.screenshot({ type: 'jpeg', quality: 88 }));
  console.log(out, statSync(out).size, 'bytes');
}
await browser.close();
