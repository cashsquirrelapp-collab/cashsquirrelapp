import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The Facebook Pixel, switched on 2026-12-10 (shared/ads.ts META_PIXEL_ID). Meta's file is never fetched from the network
// here: a stand-in records what the page asks the Pixel to do. Nothing loads until the visitor chooses "ยอมรับทั้งหมด".

// A first visit: no cookie choice yet (playwright.config.ts gives every other test a version-2 choice without ad cookies).
test.use({ serviceWorkers: 'block', storageState: { cookies: [], origins: [] } });

const PIXEL_FILE = 'https://connect.facebook.net/en_US/fbevents.js';
// Meta's file takes over the queue the page made: each call from then on is recorded, and the waiting ones too.
const STAND_IN = `(function(){var q=window.fbq;window.__fb=[];(q.queue||[]).forEach(function(a){window.__fb.push(Array.prototype.slice.call(a));});q.queue=[];q.callMethod=function(){window.__fb.push(Array.prototype.slice.call(arguments));};})();`;

async function openLanding(page: Page) {
  const pixelRequests: string[] = [];
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === PIXEL_FILE) { pixelRequests.push(url); return route.fulfill({ contentType: 'application/javascript', body: STAND_IN }); }
    return ['127.0.0.1', 'localhost'].includes(new URL(url).hostname) ? route.continue() : route.abort();
  });
  await page.route('**/api/**', route => route.fulfill({ json: { session: null } }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'ยอมรับทั้งหมด' })).toBeVisible();
  return pixelRequests;
}
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __fb?: unknown[][] }).__fb ?? []);
// The LINE buttons open a new tab; a click event is enough for the page's own listener.
const tapLine = (page: Page) => page.evaluate(() => {
  const link = document.querySelector('a[href^="https://line.me/"]') as HTMLAnchorElement;
  link.addEventListener('click', event => event.preventDefault(), { once: true });
  link.click();
});

test('the strip names the ad cookies, and "ยอมรับทั้งหมด" loads the Pixel: init, a PageView, then a Lead for a LINE tap', async ({ page }) => {
  const pixelRequests = await openLanding(page);
  // The strip says there are ad cookies; the policy's own part, one press away, names Meta (2026-12-27).
  await expect(page.getByText('เว็บไซต์นี้ใช้คุกกี้เก็บสถิติและวัดผลโฆษณา', { exact: true })).toBeVisible();
  await expect(page.locator('.ck-banner a')).toHaveAttribute('href', '/privacy#cookies');
  expect(readFileSync('frontend/public/privacy.html', 'utf8')).toMatch(/<h2 id="cookies">[\s\S]{0,400}คุกกี้ของ Meta \(Meta Pixel\) ใช้วัดผลโฆษณาของเราบน Facebook/);
  expect(pixelRequests).toHaveLength(0);
  await page.getByRole('button', { name: 'ยอมรับทั้งหมด' }).click();
  await expect.poll(() => pixelRequests.length).toBe(1);
  await expect.poll(async () => JSON.stringify(await calls(page))).toContain('["track","PageView"]');
  const first = await calls(page);
  expect(first).toContainEqual(['set', 'autoConfig', false, '1135732102628587']);
  expect(first).toContainEqual(['init', '1135732102628587']);
  expect(first).toContainEqual(['consent', 'grant']);
  await tapLine(page);
  await expect.poll(async () => JSON.stringify(await calls(page))).toContain('"Lead"');
  // Once per visit.
  await tapLine(page);
  expect((await calls(page)).filter(call => call[1] === 'Lead')).toHaveLength(1);
});

test('"เฉพาะที่จำเป็น": Meta’s file is never fetched, and a LINE tap sends nothing', async ({ page }) => {
  const pixelRequests = await openLanding(page);
  await page.getByRole('button', { name: 'เฉพาะที่จำเป็น' }).click();
  await tapLine(page);
  await page.waitForTimeout(800);
  expect(pixelRequests).toHaveLength(0);
  expect(await page.evaluate(() => typeof (window as unknown as { fbq?: unknown }).fbq)).toBe('undefined');
});

test('a visitor who chose before Meta’s cookies were named (version 1) is asked once more, and nothing loads until then', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: true, at: '2026-11-02T00:00:00.000Z' }));
      sessionStorage.setItem('seeded', '1');
    }
  });
  const pixelRequests = await openLanding(page);
  expect(pixelRequests).toHaveLength(0);
  await page.getByRole('button', { name: 'ยอมรับทั้งหมด' }).click();
  await expect.poll(() => pixelRequests.length).toBe(1);
  await page.reload();
  await expect(page.locator('#top').getByRole('link', { name: /เพิ่มเพื่อนใน LINE/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ยอมรับทั้งหมด' })).toHaveCount(0); // asked once, not on every visit
});
