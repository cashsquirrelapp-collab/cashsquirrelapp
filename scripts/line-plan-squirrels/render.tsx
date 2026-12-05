// The LINE plan cards' squirrel (services/lineUpgrade.ts; owner, 2026-12-05: the cards show the app's own เลขากระรอก
// as it looks on each plan, "น้องกระรอกธรรมดาเหมือนที่เราทำ"): the real Mascot component, plain on Free; on Plus the
// character from the arrival in its long-sleeved white shirt and glasses, on Pro in its long-sleeved suit and sunglasses,
// with no headset ("จะใส่หูฟังทำแปะอะไร"), photographed on a transparent background.
// Writes frontend/public/plans/squirrel-{free,plus,pro}-v2.png (520 × 520).
// Run: PLAYWRIGHT_EXECUTABLE_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npx tsx scripts/line-plan-squirrels/render.tsx
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { Mascot } from '../../frontend/src/components/mascot/Mascot';

const out = resolve(import.meta.dirname, '../../frontend/public/plans');
const looks = { free: undefined, plus: 'plus', pro: 'pro' } as const;
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
for (const [plan, outfit] of Object.entries(looks)) {
  const markup = renderToStaticMarkup(<Mascot outfit={outfit ?? 'none'} mood="happy" action="idle" size={520} />);
  const page = await browser.newPage({ viewport: { width: 520, height: 520 } });
  // Still and standing: no motion, no floor shadow.
  await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}*{animation:none!important;transition:none!important}svg>ellipse:first-of-type{display:none}</style></head><body>${markup}</body></html>`);
  await page.waitForTimeout(200);
  await page.screenshot({ path: resolve(out, `squirrel-${plan}-v2.png`), omitBackground: true, clip: { x: 0, y: 0, width: 520, height: 520 } });
  await page.close();
  console.log(`squirrel-${plan}-v2.png`);
}
await browser.close();
