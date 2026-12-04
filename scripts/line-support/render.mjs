// The Krarok Support LINE account's profile picture (owner, 2026-12-04: "ทำโลโก้ให้น้อง ... ฝ่ายคอยซัพพอร์ต ใส่หูฟัง"):
// the mascot already drawn with its headset (scripts/line-menu), never redrawn, on the CI brick red.
//   node scripts/line-support/render.mjs
import { chromium } from '@playwright/test';
const here = new URL('.', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1040, height: 1040 } });
await page.goto(`file://${here}profile.html`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: `${here}krarok-support-profile.png` });
await browser.close();
console.log(`${here}krarok-support-profile.png`);
