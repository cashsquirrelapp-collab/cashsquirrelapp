import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The ฤดูตุน story banners (owner, 2026-12-09): three finished pictures that slide, on the phone's หน้าแรก and in the
// overview's right column on computers and iPads. The LINE picture opens LINE settings, as the LINE banners did; the
// Pro banner stays after the pictures. In English the same entries are worded cards, since the pictures are drawn in Thai.

test.use({ serviceWorkers: 'block' });

const user = { id: '22222222-2222-4222-8222-222222222209', email: 'season-banners@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };

async function open(page: Page, language: 'th' | 'en' = 'th') {
  await page.addInitScript(lang => localStorage.setItem('cashflow_language', lang), language);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-2222222209', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true } : {
    snapshot: {
      jobs: [], expenses: [], goals: [], invoices: [],
      settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
      statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }],
      job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
    },
    versions: { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
    subscription: null,
  } }));
  await page.goto('/dashboard');
  await page.evaluate(() => document.fonts.ready);
}

const pictureSources = (page: Page, scope: string) => page.locator(`${scope} img`).evaluateAll(nodes =>
  (nodes as HTMLImageElement[]).map(node => node.getAttribute('src')).filter(src => src?.startsWith('/banners/')));

test('390px phone: หน้าแรก slides the three ฤดูตุน pictures first, then the Pro banner, and the LINE picture opens LINE', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const rail = page.locator('.ksm-banner-rail');
  await expect(rail).toBeVisible();
  expect(await pictureSources(page, '.ksm-banner-rail')).toEqual(['/banners/ruedutun-v2-1.jpg', '/banners/ruedutun-v2-2.jpg', '/banners/ruedutun-v2-3.jpg']);
  await expect(rail.locator('.ksm-banner')).toHaveCount(4);
  await expect(rail.locator('.ksm-banner').nth(3)).toHaveClass(/is-pro/);
  await expect(page.locator('.ksm-banner-dots i')).toHaveCount(4);
  const first = rail.locator('.ksm-banner.is-picture img').first();
  await expect.poll(() => first.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(1000);
  const box = await rail.locator('.ksm-banner').first().boundingBox();
  expect(Math.round(box?.height ?? 0)).toBe(128);
  expect(await textOverlapIssues(page)).toEqual([]);
  await rail.getByRole('button', { name: /ส่งสลิปเข้าแชท LINE จดให้ทันที/ }).click();
  await expect(page.getByRole('region', { name: 'LINE' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'เชื่อมต่อ LINE' })).toBeVisible();
});

for (const width of [1280, 768]) test(`${width}px: the overview's right-column banner slides the pictures, dots jump to one`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await open(page);
  const ticker = page.locator('[data-banner-ticker]');
  await expect(ticker).toBeVisible();
  expect(await pictureSources(page, '[data-banner-ticker]')).toEqual(['/banners/ruedutun-v2-1.jpg', '/banners/ruedutun-v2-2.jpg', '/banners/ruedutun-v2-3.jpg']);
  await expect(ticker).toHaveAttribute('data-banner', 'season-hoard');
  const dots = ticker.locator('span.absolute button');
  await expect(dots).toHaveCount(4);
  await dots.nth(2).click();
  await expect(ticker).toHaveAttribute('data-banner', 'season-wht50');
  const track = ticker.locator('> div').first();
  await expect.poll(() => track.evaluate(node => (node as HTMLElement).style.transform)).toBe('translateX(-200%)');
  const shown = track.locator('> button').nth(2);
  await expect(shown).toHaveAttribute('aria-label', /ตุนใบ 50 ทวิ ให้ครบก่อนยื่นภาษี/);
  const box = await shown.boundingBox(), frame = await ticker.boundingBox();
  expect(Math.abs((box?.x ?? 0) - (frame?.x ?? 0))).toBeLessThan(2);
  expect(Math.round((box?.width ?? 0) / (box?.height ?? 1) * 10) / 10).toBe(2.7);
  await dots.nth(3).click();
  await expect(ticker).toHaveAttribute('data-banner', 'pro');
  // On an iPad the banner sits lower, so clicking a dot scrolls the page under the floating menu button; the check is
  // about the banner, read with the page back at the top.
  await page.evaluate(() => document.querySelectorAll('*').forEach(node => { if (node.scrollTop > 0) node.scrollTop = 0; }));
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('English: the season banners are worded cards, not the Thai pictures', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, 'en');
  const ticker = page.locator('[data-banner-ticker]');
  await expect(ticker).toBeVisible();
  expect(await pictureSources(page, '[data-banner-ticker]')).toEqual([]);
  await expect(ticker.getByText('Stock up your papers before tax season')).toBeVisible();
});
