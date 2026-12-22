import { expect, test } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The landing is Thai only (owner, 2026-12-08: "ภาษาไทยก็ได้ เอาภาษาอังกฤษออกเลย"): the English switch that sat at the bar's
// right end is gone, and a visitor who chose English in the app still reads the landing in Thai. The start buttons open LINE
// since the same day, so the bar has เข้าสู่ระบบ again for accounts made on the web; it fits every phone.

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
});

test('Thai only: no language switch, and Thai even when English was chosen before', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('cashflow_language', 'en'); } catch { /* private window */ } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('ผู้ช่วยจัดการงานของฟรีแลนซ์ ตั้งแต่รับงาน จนเงินเข้าบัญชี');
  await expect(page.locator('.cl-lang')).toHaveCount(0);
  await expect(page.locator('.cl-bar').getByRole('button', { name: /Switch to/ })).toHaveCount(0);
});

for (const width of [320, 390]) {
  test(`${width}px phone: เข้าสู่ระบบ and the bar's own button both inside the bar, nothing overlapping`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.locator('.cl-cta').waitFor();
    await page.evaluate(() => window.scrollTo(0, 1600)); // past the first screen's own button, so the bar's comes in
    await expect.poll(() => page.locator('.cl-bar').evaluate(bar => bar.classList.contains('has-start')), { timeout: 4000 }).toBe(true);
    await page.waitForTimeout(600); // the bar's button has slid in
    const bar = (await page.locator('.cl-bar-in').boundingBox())!;
    for (const selector of ['.cl-logo', '.cl-login-link', '.cl-bar-cta .cl-btn']) {
      const box = (await page.locator(selector).boundingBox())!;
      expect(box.x >= bar.x - 1 && box.x + box.width <= bar.x + bar.width + 1, selector).toBe(true);
    }
    await expect(page.locator('.cl-bar-cta .cl-btn')).toHaveAttribute('href', /^https:\/\/line\.me\//);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}
