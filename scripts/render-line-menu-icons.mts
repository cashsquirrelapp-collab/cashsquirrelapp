// The icons on LINE's menu card (backend/src/services/lineMenuCard.ts): the app's own two-tone menu icons, each on its round disc,
// drawn at three times their size. After changing one, bump the name in lineMenuCard.ts (LINE keeps pictures by address):
//   PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/render-line-menu-icons.mts
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { GLYPHS } from '../frontend/src/features/mobile/glyphs.ts';
import { MENU_ITEMS, menuIconFile } from '../backend/src/services/lineMenuCard.ts';

const DISC = '#FDE9DE', INK = '#E65F2B', SIZE = 46;
await mkdir(resolve('frontend/public/line/menu'), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const page = await browser.newPage({ viewport: { width: 100, height: 100 }, deviceScaleFactor: 3 });
for (const { icon } of MENU_ITEMS) {
  const glyph = GLYPHS[icon as keyof typeof GLYPHS];
  if (!glyph) throw new Error(`no icon named ${icon}`);
  await page.setContent(`<style>*{margin:0}html,body{background:transparent}#i{--ksm-muted:${DISC};width:${SIZE}px;height:${SIZE}px;border-radius:50%;background:${DISC};color:${INK};display:grid;place-items:center}</style><div id="i"><svg width="25" height="25" viewBox="0 0 24 24">${glyph.body}</svg></div>`);
  const png = await page.locator('#i').screenshot({ omitBackground: true });
  await writeFile(resolve('frontend/public', menuIconFile(icon).slice(1)), png);
  console.log(icon, png.length);
}
await browser.close();
