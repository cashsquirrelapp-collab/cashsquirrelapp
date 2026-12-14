import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Inside LINE on an iPhone with a home bar, the page asks to draw into the home-bar strip (viewport-fit=cover) and lifts
// its tab bar, fade and bottom room by the real inset (owner, 2026-12-09: the tab bar was cut off in LINE; 2026-12-11: a
// fixed 34px lift on top of the visible-height layout left it floating over a white band). Where the inset is 0 the tab
// bar keeps its usual 16px. Safari and LINE on phones without a home bar never ask.

const LINE_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.20.0';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

test.use({ serviceWorkers: 'block' });

const user = { id: '33333333-3333-4333-8333-333333333309', email: 'line-bottom@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };

async function open(page: Page, language: 'th' | 'en' = 'th') {
  await page.addInitScript(lang => localStorage.setItem('cashflow_language', lang), language);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-3333333309', displayName: 'ผู้ใช้ตัวอย่าง' } }));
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


const navGap = (page: Page) => page.locator('nav.ksm-nav').evaluate(nav => window.innerHeight - nav.getBoundingClientRect().bottom);

for (const [name, agent, height, lifted] of [
  ['LINE on an iPhone with a home bar', LINE_IPHONE, 844, true],
  ['LINE on an iPhone SE', LINE_IPHONE, 667, false],
  ['Safari on an iPhone', SAFARI_IPHONE, 844, false],
] as const) test.describe(name, () => {
  test.use({ userAgent: agent, viewport: { width: 390, height }, contextOptions: { screen: { width: 390, height } } });
  test(`the tab bar keeps its 16px${lifted ? ' and the page asks to draw into the home-bar strip' : ''}`, async ({ page }) => {
    await open(page);
    await expect(page.locator('nav.ksm-nav')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.classList.contains('in-line-ios'))).toBe(lifted);
    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewport).toContain('user-scalable=no');
    expect(viewport?.includes('viewport-fit=cover')).toBe(lifted);
    expect(Math.round(await navGap(page))).toBe(16);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
});

// A real phone (owner's screenshot, 2026-12-15: "เอาแท็บด้านล่างลงไปอีก"): LINE reports the 34pt home-bar inset while the
// page already ends above that strip, so lifting by it put the tab bar 83pt up. Inside LINE the bar keeps its 16px even
// when the inset is 34.
test.describe('LINE on an iPhone that reports the home-bar inset', () => {
  test.use({ userAgent: LINE_IPHONE, viewport: { width: 390, height: 844 }, contextOptions: { screen: { width: 390, height: 844 } } });
  test('the tab bar is not lifted by the inset a second time', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: 0, left: 0, right: 0, bottom: 34 } } as never);
    await open(page);
    await expect(page.locator('nav.ksm-nav')).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ksm-sab').trim())).toBe('0px');
    expect(Math.round(await navGap(page))).toBe(16);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
});
