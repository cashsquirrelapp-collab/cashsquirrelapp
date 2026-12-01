// The official mascot poses with the Santa hat (and a present) drawn over them; the squirrel itself stays pixel for pixel.
// Run from the repository root after art.py: node scripts/christmas/render.mjs (needs Chrome; PLAYWRIGHT_EXECUTABLE_PATH).
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const uri = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const art = name => uri(`frontend/public/season/${name}.svg`, 'image/svg+xml'), pose = name => uri(`frontend/public/line/${name}.png`, 'image/png');
const hat = css => `<img src="${art('hat')}" style="position:absolute;${css}">`;
const scenes = {
  'santa-gift': `<img src="${pose('mascot-ci-received-v4')}" style="width:640px">${hat('left:176px;top:-14px;width:300px;transform:rotate(-5deg)')}<img src="${art('gift-green-bow')}" style="position:absolute;left:210px;top:308px;width:222px">`,
  'santa-laptop': `<img src="${pose('mascot-v6-working')}" style="width:640px">${hat('left:166px;top:-22px;width:300px;transform:rotate(-5deg)')}`,
};
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const page = await browser.newPage({ viewport: { width: 640, height: 690 } });
for (const [name, html] of Object.entries(scenes)) {
  await page.setContent(`<body style="margin:0;background:transparent"><div id="s" style="position:relative;width:640px;height:690px"><div style="position:absolute;left:0;top:50px;width:640px">${html}</div></div>`);
  await page.waitForTimeout(400);
  await page.locator('#s').screenshot({ path: `frontend/public/season/${name}.png`, omitBackground: true });
}
await browser.close();
