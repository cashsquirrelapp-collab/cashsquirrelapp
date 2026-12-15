// The landing's overview pictures (v5/CleanLanding.tsx: phone and computer), shot from the app with made-up data only:
// every /api call is answered here, so no real account is read. Owner, 2026-12-16: "UI อะไรที่อัปเดตลงใหม่ที่อยู่ในพรีวิว
// ... ปรับด้วย". Run against a local build (npm run build && npm start), then look at the PNGs before committing.
//   CAPTURE_BASE=http://127.0.0.1:3191 PLAYWRIGHT_EXECUTABLE_PATH=... npx tsx scripts/landing/refresh-overview-shots.ts
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CAPTURE_NOW, SUBSCRIPTION, sampleUser, sampleVaultFiles, snapshot, versions } from './sampleData';

const BASE = process.env.CAPTURE_BASE || 'http://127.0.0.1:3191';
const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'krarok-overview-'));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined });

async function shoot(width: number, height: number, scale: number, name: string, target: string, tab?: string) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'th-TH', timezoneId: 'Asia/Bangkok', isMobile: width < 600, hasTouch: width < 600 });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(CAPTURE_NOW));
  await page.addInitScript(email => {
    const day = new Date().toISOString().split('T')[0];
    localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 2, stats: false, ads: false, at: new Date().toISOString() }));
    localStorage.setItem(`cashflow_promo_last_shown_${email}`, day);
    localStorage.setItem(`cashflow_pro_banner_last_shown_${email}`, String(Date.now()));
    sessionStorage.setItem(`cashflow_queue_checked_${email}_${day}`, '1');
  }, sampleUser.email);
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: sampleUser } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: sampleUser.id, publicId: 'SQ-0000000001', displayName: 'มิ้นท์', lineLinked: true } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: sampleVaultFiles } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { snapshot: snapshot(), versions: versions(), subscription: SUBSCRIPTION.pro } })
    : route.fulfill({ json: { ok: true } }));
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  // The phone shows การเงิน, the month's figures (owner, 2026-12-16: "หน้าแรกไม่เอา ให้มันเห็นหน้าการเงิน").
  if (tab) { await page.getByRole('button', { name: tab, exact: true }).last().click(); await page.waitForTimeout(800); }
  await page.evaluate(() => document.fonts.ready);
  // The morning tip beside เลขา hides itself after 6 seconds.
  await page.waitForTimeout(7500);
  const png = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: png });
  execFileSync('cwebp', ['-quiet', '-q', '88', png, '-o', path.join(ROOT, 'frontend/public', target)]);
  console.log(name, png);
  await ctx.close();
}

await shoot(390, 844, 3, 'phone', 'landing-v5/overview-phone-v2.webp', 'การเงิน');
await shoot(1200, 750, 2, 'desktop', 'landing-v5/overview-desktop-v2.webp');
await browser.close();
