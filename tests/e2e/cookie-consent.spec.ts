import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The cookie banner and the loading logo (owner, 2026-11-02): "ทำปุ่มยอมรับคุกกี้" and the waiting squirrel replaced by
// the phone's opening logo on every device.

test.use({ storageState: { cookies: [], origins: [] } });

async function landing(page: Page) {
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.goto('/');
}

for (const size of [{ name: 'computer', width: 1440, height: 900, most: 52 }, { name: 'iPad', width: 820, height: 1180, most: 52 }, { name: 'phone', width: 390, height: 844, most: 54 }, { name: 'phone 320', width: 320, height: 640, most: 90 }]) {
  test(`cookie banner: shown on the first visit, gone once chosen, kept after a reload, back from the footer (${size.name})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await landing(page);
    const banner = page.getByRole('dialog', { name: 'เว็บไซต์นี้ใช้คุกกี้' });
    await expect(banner).toBeVisible();
    // One low strip (owner, 2026-12-27: "ขอเป็นแถบเล็กๆสั้นๆ อย่าเอามาบังเยอะขนาดนั้น"): what the cookies are for, where the rest is told, and both choices alike.
    await expect(banner.getByText(size.width < 744 ? 'คุกกี้สถิติและโฆษณา' : 'เว็บไซต์นี้ใช้คุกกี้เก็บสถิติและวัดผลโฆษณา', { exact: true })).toBeVisible();
    await expect(banner.getByRole('link', { name: 'รายละเอียด' })).toHaveAttribute('href', '/privacy#cookies');
    await page.waitForTimeout(500);
    const box = (await banner.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= size.width && box.y + box.height <= size.height).toBeTruthy();
    expect(box.height).toBeLessThanOrEqual(size.most);
    expect(box.width * box.height / size.width / size.height).toBeLessThan(size.width < 375 ? 0.15 : 0.07);
    const [less, all] = [(await banner.getByRole('button', { name: 'เฉพาะที่จำเป็น' }).boundingBox())!, (await banner.getByRole('button', { name: 'ยอมรับทั้งหมด' }).boundingBox())!];
    expect(Math.abs(less.y - all.y)).toBeLessThan(1); expect(Math.abs(less.height - all.height)).toBeLessThan(1);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`cookie-banner-${size.name}.png`) });

    await banner.getByRole('button', { name: 'เฉพาะที่จำเป็น' }).click();
    await expect(banner).toHaveCount(0);
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('krarok_cookie_consent')))!)).toMatchObject({ v: 2, stats: false, ads: false });
    await page.reload();
    await expect(page.locator('.ck-banner')).toHaveCount(0);

    await page.getByRole('button', { name: 'ตั้งค่าคุกกี้' }).click();
    await expect(page.getByRole('dialog', { name: 'เว็บไซต์นี้ใช้คุกกี้' })).toBeVisible();
    await page.getByRole('button', { name: 'ยอมรับทั้งหมด' }).click();
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('krarok_cookie_consent')))!)).toMatchObject({ v: 2, stats: true, ads: true });
  });
}

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'person@example.com' };
async function signedIn(page: Page, options: { consent?: boolean; slowAuthMs?: number } = {}) {
  const posts: string[] = [];
  await page.addInitScript(consent => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    if (consent !== undefined) localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: consent, at: '2026-11-02T00:00:00.000Z' }));
  }, options.consent);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', async route => {
    if (options.slowAuthMs) await new Promise(resolve => setTimeout(resolve, options.slowAuthMs));
    return route.fulfill({ json: { session: { user } } });
  });
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'member', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions: {} } : { snapshot: { jobs: [], expenses: [], goals: [], settings: {} }, versions: {} } }));
  await page.route('**/api/usage-analytics*', route => { if (route.request().method() === 'POST') posts.push(route.request().postData() || ''); return route.fulfill({ json: { ok: true } }); });
  return posts;
}

test('essential cookies only: the app sends no usage statistics; with everything accepted it does', async ({ page }) => {
  const off = await signedIn(page, { consent: false });
  await page.goto('/dashboard');
  await page.waitForTimeout(1500);
  await page.goto('/jobs');
  await page.waitForTimeout(1500);
  // Only the choice itself reaches the account (so the admin page can say "statistics off"); no statistics are sent.
  expect(off.filter(body => !body.includes('"stats-choice"'))).toEqual([]);
  expect(off.map(body => JSON.parse(body))).toContainEqual({ action: 'stats-choice', stats: false });

  const context = await page.context().browser()!.newContext({ baseURL: page.url().replace(/\/jobs.*$/, ''), storageState: { cookies: [], origins: [] } });
  const other = await context.newPage();
  const on = await signedIn(other, { consent: true });
  await other.goto('/dashboard');
  await expect.poll(() => on.filter(body => !body.includes('"stats-choice"')).length, { timeout: 8000 }).toBeGreaterThan(0);
  await context.close();
});

// Owner, 2026-12-16: "แอปเราไม่ต้องถาม มันเสียมูด": the app and its sign-in page never ask; only the landing does.
test('the app and the sign-in page never show the cookie banner, with no choice made', async ({ page }) => {
  await signedIn(page);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'ภาพรวม' }).first()).toBeVisible({ timeout: 10000 });
  await page.waitForTimeout(800);
  await expect(page.locator('.ck-banner')).toHaveCount(0);
  const context = await page.context().browser()!.newContext({ baseURL: page.url().replace(/\/dashboard.*$/, ''), storageState: { cookies: [], origins: [] } });
  const other = await context.newPage();
  await other.route('**/api/**', route => route.fulfill({ json: {} }));
  await other.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await other.goto('/login');
  await other.waitForLoadState('networkidle');
  await expect(other.locator('#root *').first()).toBeVisible({ timeout: 10000 });
  await other.waitForTimeout(1500);
  await expect(other.locator('.ck-banner')).toHaveCount(0);
  await context.close();
});

test('a slow start shows the logo, not the waiting squirrel, and it fades into the page', async ({ page }) => {
  await signedIn(page, { consent: true, slowAuthMs: 2500 });
  await page.goto('/dashboard');
  const splash = page.locator('#app-splash');
  await expect(splash).toBeVisible({ timeout: 4000 });
  await expect(splash.locator('.splash-o')).toBeVisible();
  await expect(page.getByText('กำลังโหลดข้อมูล กรุณารอสักครู่', { exact: true })).toHaveCount(0);
  await expect(splash).toHaveCount(0, { timeout: 10000 });
});
