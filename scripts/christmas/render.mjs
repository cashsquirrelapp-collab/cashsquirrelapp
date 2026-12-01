// The official mascot poses with the Santa hat (and a present) drawn over them. Under the hat the ears are tucked in (owner,
// 2026-12-02: no ears may show): the fur and pink above the hat's band are cleared; everything else stays pixel for pixel.
// Run from the repository root after art.py: node scripts/christmas/render.mjs (needs Chrome; PLAYWRIGHT_EXECUTABLE_PATH).
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const uri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const art = name => uri(`frontend/public/season/${name}.svg`, 'image/svg+xml'), pose = name => uri(`frontend/public/line/${name}.png`, 'image/png');
const hat = css => `<img src="${art('hat')}" style="position:absolute;${css}">`;
const scenes = {
  'santa-gift': `<img class="pose" data-coins="1" src="${pose('mascot-ci-received-v4')}" style="width:640px">${hat('left:148px;top:-34px;width:356px;transform:rotate(-5deg)')}<img src="${art('gift-green-bow')}" style="position:absolute;left:214px;top:334px;width:216px">`,
  'santa-laptop': `<img class="pose" src="${pose('mascot-v6-working')}" style="width:640px">${hat('left:140px;top:-42px;width:356px;transform:rotate(-5deg)')}`,
};
const tuck = `(async () => { for (const img of document.querySelectorAll('img.pose')) { await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), end = Math.round(c.height * 0.215);
  for (let y = 0; y < end; y++) for (let x = 0; x < c.width; x++) { const k = (y * c.width + x) * 4; if (d.data[k] > 150 || d.data[k + 3] < 250) d.data[k + 3] = 0; }
  // the coins it holds give way to the present
  if (img.dataset.coins) for (let y = Math.round(c.height * 0.5); y < c.height * 0.75; y++) for (let x = Math.round(c.width * 0.38); x < c.width * 0.64; x++) { const k = (y * c.width + x) * 4; if (d.data[k] > 150 && d.data[k + 2] < 120) { d.data[k] = 253; d.data[k + 1] = 247; d.data[k + 2] = 238; } }
  g.putImageData(d, 0, 0); img.src = c.toDataURL(); await img.decode(); } })()`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const page = await browser.newPage({ viewport: { width: 640, height: 690 } });
for (const [name, html] of Object.entries(scenes)) {
  await page.setContent(`<body style="margin:0;background:transparent"><div id="s" style="position:relative;width:640px;height:690px"><div style="position:absolute;left:0;top:50px;width:640px">${html}</div></div>`);
  await page.evaluate(tuck);
  await page.waitForTimeout(300);
  await page.locator('#s').screenshot({ path: `frontend/public/season/${name}.png`, omitBackground: true });
}
await browser.close();
