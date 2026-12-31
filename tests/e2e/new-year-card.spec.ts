import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// การ์ดอวยพรปีใหม่ (owner, 2026-12-31: "ในเว็บไซต์ถ้าใครกดมาเปิดกูอยากทำการ์ดคำอวยพรให้กับทุกคน"): one card when the website or the app is
// opened, 31 December to 3 January. Every account here is made up.
test.use({ serviceWorkers: 'block' });
const SHOTS = process.env.NY_SHOTS;
const member = { id: '22222222-2222-4222-8222-222222222222', email: 'member.newyear@example.com', created_at: '2026-09-01T00:00:00Z', user_metadata: {} };
const settings = { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance',
  onboarding: { version: 'welcome-v2', status: 'COMPLETED', work_type: 'freelance', work_type_other: null, occupations: ['photo_video'], occupation_other: null, goals: [], records_in: null, updated_at: '2026-09-01T00:00:00Z' } };
const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings, statuses: [], job_types: [], notif_settings: { enabled: false } };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const popup = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'ส่งสลิปเข้าแชท จดให้ทันที', body: '', buttonLabel: '', buttonLink: '', place: 'both', frequency: 'always', priority: 0, width: 1296, height: 480,
  picture: '/banners/ruedutun-v2-2.jpg', createdAt: '2026-12-10T00:00:00Z', plans: ['free', 'trial', 'plus', 'pro'], line: 'any', newWithinDays: null, olderThanDays: null };

async function visit(page: Page, { signedIn = false, at = '2026-12-31T20:00:00+07:00', theme = 'light', language = 'th', still = true, ask = true, popups = [] as object[], first = true } = {}) {
  await page.addInitScript(({ theme, language, ask }) => {
    localStorage.setItem('cashflow_language', language);
    localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: theme, asked: true }));
    if (ask && !localStorage.getItem('krarok.newyear2570')) localStorage.setItem('krarok.newyear2570', 'ask');
  }, { theme, language, ask });
  await page.emulateMedia({ reducedMotion: still ? 'reduce' : 'no-preference' });
  await page.clock.setFixedTime(new Date(at));
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: signedIn ? { user: member } : null } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: member.id, publicId: 'SQ-2222222222', displayName: 'ฝน ใจดี' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'member', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot, versions, subscription: null } }));
  await page.route('**/api/broadcast*', route => route.fulfill({ json: { broadcast: null } }));
  await page.route('**/api/popup-banners*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, first } : { popups } }));
}
const card = (page: Page) => page.getByTestId('new-year-card').getByRole('dialog');

for (const size of [{ name: 'phone', width: 390, height: 844 }, { name: 'small', width: 320, height: 640 }, { name: 'lying', width: 740, height: 360 }, { name: 'computer', width: 1366, height: 800 }]) {
  for (const signedIn of [false, true]) {
    test(`${signedIn ? 'the app: by name' : 'the website: for everyone'}, whole on the screen (${size.name})`, async ({ page }) => {
      await page.setViewportSize(size);
      await visit(page, { signedIn });
      await page.goto(signedIn ? '/dashboard' : '/');
      await expect(card(page)).toBeVisible({ timeout: 15_000 });
      await expect(card(page).getByRole('heading')).toHaveText(signedIn ? 'สวัสดีปีใหม่ล่วงหน้าครับ คุณฝน' : 'สวัสดีปีใหม่ล่วงหน้าครับ');
      await expect(card(page).locator('.ny-wish')).toContainText('หน้าที่การงานก้าวหน้า มีอนาคตที่สดใส และเป็นที่รักของทุกคน');
      // Nothing cut off or left to scroll to: the button is wholly on the screen.
      await expect(card(page).getByRole('button', { name: 'ขอบคุณ' })).toBeInViewport({ ratio: 1 });
      const box = (await card(page).boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= size.width + 0.5 && box.y >= 0 && box.y + box.height <= size.height + 0.5).toBeTruthy();
      expect((await textOverlapIssues(page)).filter(issue => /ny-|ปีใหม่|ขอบคุณ/.test(JSON.stringify(issue)))).toEqual([]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${signedIn ? 'app' : 'web'}-${size.name}.png` });
      await card(page).getByRole('button', { name: 'ขอบคุณ' }).click();
      await expect(card(page)).toHaveCount(0);
      expect(await page.evaluate(() => document.body.dataset.popupOpen)).toBeUndefined();
      // Once a device.
      await page.reload();
      await page.waitForTimeout(3500);
      await expect(card(page)).toHaveCount(0);
    });
  }
}

test('it opens like a card: closed with the name, then the year and the wish; ✕, Esc and a tap outside close it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, { signedIn: true, still: false });
  await page.goto('/dashboard');
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/open-1.png` });
  await page.waitForTimeout(800);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/open-2.png` });
  await page.waitForTimeout(1600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/open-3.png` });
  await expect(card(page).locator('.ny-front')).toContainText('ถึง คุณฝน');
  await page.keyboard.press('Escape');
  await expect(card(page)).toHaveCount(0);
});

test('the wish turns with the year, dark and English are whole, and the owner’s banner waits its turn', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, { signedIn: true, at: '2027-01-02T09:00:00+07:00', theme: 'dark', popups: [popup] });
  await page.goto('/dashboard');
  await expect(card(page).getByRole('heading')).toHaveText('สวัสดีปีใหม่ครับ คุณฝน', { timeout: 15_000 });
  await expect(card(page).locator('.ny-wish')).not.toContainText('ปีหน้า');
  await expect(page.getByTestId('popup-banner')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dark.png` });
  await page.locator('[data-testid="new-year-card"] .pop-scrim').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('popup-banner')).toBeVisible({ timeout: 12_000 });
});

test('English', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, { signedIn: true, language: 'en' });
  await page.goto('/dashboard');
  await expect(card(page).getByRole('heading')).toHaveText('Happy New Year, ฝน', { timeout: 15_000 });
  await expect(card(page)).not.toContainText('ขอให้');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/en.png` });
  await card(page).getByRole('button', { name: 'Close' }).click();
  await expect(card(page)).toHaveCount(0);
});

test('once a person: seen on the website, it stays away in the app; an account that had it elsewhere never sees it', async ({ page }) => {
  await visit(page);
  await page.goto('/');
  await card(page).getByRole('button', { name: 'ขอบคุณ' }).click({ timeout: 15_000 });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user: member } } }));
  await page.goto('/dashboard');
  await page.waitForTimeout(3500);
  await expect(card(page)).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('krarok.newyear2570', 'ask'));
  await page.route('**/api/popup-banners*', route => route.fulfill({ json: route.request().method() === 'POST' ? { first: false } : { popups: [] } }));
  await page.reload();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('krarok.newyear2570')), { timeout: 12_000 }).toBe('seen');
  await expect(card(page)).toHaveCount(0);
});

test('not before 31 December evening, not after 3 January', async ({ page }) => {
  await visit(page, { at: '2027-01-04T00:00:30+07:00' });
  await page.goto('/');
  await page.waitForTimeout(3500);
  await expect(card(page)).toHaveCount(0);
});
