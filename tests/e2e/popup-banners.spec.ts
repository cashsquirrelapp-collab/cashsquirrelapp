import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// แบนเนอร์/โฆษณา (owner, 2026-12-11: "แนบรูปภาพแล้วก็ขึ้นได้เลย แล้วกำหนดได้เลยว่าจะขึ้นอะไรยังไงกี่วัน หรือสำหรับยูเซอร์คนไหน
// ... สมัครไปแล้วก็ไม่ต้องขึ้น"). The owner makes them on the admin page; people see one window when the app or the website
// opens. Every account and banner here is made up.

test.use({ serviceWorkers: 'block' });

const member = { id: '22222222-2222-4222-8222-222222222222', email: 'member.popup@example.com', created_at: '2026-09-01T00:00:00Z', user_metadata: {} };
const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner.popup@example.com', role: 'admin', canViewAdminAnalytics: true, created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' }, statuses: [], job_types: [], notif_settings: { enabled: false } };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const ALL = ['free', 'trial', 'plus', 'pro'];
const slip = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'ส่งสลิปเข้าแชท จดให้ทันที', body: 'เชื่อม LINE ครั้งเดียว ส่งสลิปแล้วเลขาจดรายจ่ายให้เองทุกครั้ง',
  buttonLabel: 'เชื่อม LINE', buttonLink: '/settings?view=line', place: 'both', frequency: 'once', priority: 0, width: 1296, height: 480,
  picture: '/banners/ruedutun-v2-2.jpg', createdAt: '2026-12-10T00:00:00Z', plans: ALL, line: 'any', newWithinDays: null, olderThanDays: null,
};
// Pro people only, and more important: a Free account must not get it.
const proOnly = { ...slip, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', title: 'สำหรับสมาชิก Pro', priority: 2, plans: ['pro'] };

async function signIn(page: Page, who: typeof member | typeof owner, popups: object[]) {
  const events: Record<string, unknown>[] = [];
  const reads: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('cashflow_language', 'th');
    localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: 'light', asked: true }));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user: who } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: who.id, publicId: 'SQ-2222222222', displayName: who === owner ? 'เจ้าของระบบ' : 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: who === owner ? 'admin' : 'member', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot, versions, subscription: who === owner ? { status: 'active', plan: 'admin_grant', current_period_end: null } : null } }));
  await page.route('**/api/admin-ai-credit', route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.route('**/api/broadcast*', route => route.fulfill({ json: { broadcast: null } }));
  await page.route('**/api/popup-banners*', route => {
    if (route.request().method() === 'POST') { events.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } }); }
    reads.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { popups } });
  });
  return Object.assign(events, { reads });
}

for (const size of [{ name: 'phone', width: 390, height: 844 }, { name: 'computer', width: 1280, height: 800 }]) {
  test(`a banner opens once when the app opens: centred, for this person's plan, ✕ closes it for good (${size.name})`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    const events = await signIn(page, member, [slip, proOnly]);
    await page.goto('/dashboard');
    const popup = page.getByTestId('popup-banner');
    const card = popup.getByRole('dialog', { name: slip.title });
    await expect(card).toBeVisible({ timeout: 12_000 });
    await expect(popup).not.toContainText('สำหรับสมาชิก Pro');
    await expect(card.getByRole('img', { name: slip.title })).toBeVisible();
    await expect(card.getByRole('button', { name: 'เชื่อม LINE' })).toBeVisible();
    const box = (await card.boundingBox())!;
    expect(box.x >= 0 && box.x + box.width <= size.width + 0.5 && box.y >= 0 && box.y + box.height <= size.height + 0.5).toBeTruthy();
    // A centred card on phones too (not the bottom sheet).
    expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - size.height / 2)).toBeLessThan(4);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`popup-app-${size.name}.png`) });
    await expect.poll(() => events.map(event => event.event)).toEqual(['view']);
    expect(events[0]).toMatchObject({ action: 'event', id: slip.id });
    await card.getByRole('button', { name: 'ปิด' }).click();
    await expect(popup).toHaveCount(0);
    await expect.poll(() => events.map(event => event.event)).toEqual(['view', 'close']);

    // Once per person: the next visit does not open it again.
    await page.reload();
    await expect.poll(() => events.reads.length, { timeout: 12_000 }).toBe(2);
    expect(events.reads).toEqual(['?place=app', '?place=app']);
    await page.waitForTimeout(4000);
    await expect(page.getByTestId('popup-banner')).toHaveCount(0);
  });
}

test('the button opens its page in the app and is counted; a tall picture still fits a computer screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const tall = { ...slip, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', frequency: 'always', width: 620, height: 1258, picture: '/line-source/report-monthly.png' };
  const events = await signIn(page, member, [tall]);
  await page.goto('/dashboard');
  const card = page.getByTestId('popup-banner').getByRole('dialog');
  await expect(card).toBeVisible({ timeout: 12_000 });
  const box = (await card.boundingBox())!;
  expect(box.y >= 0 && box.y + box.height <= 720.5).toBeTruthy();
  await card.getByRole('button', { name: 'เชื่อม LINE' }).click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(page.getByTestId('popup-banner')).toHaveCount(0);
  await expect.poll(() => events.map(event => event.event)).toEqual(['view', 'click']);
});

test('the website: the banner comes after the page has loaded, as its own download, and Esc closes it', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const asked: string[] = [];
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  await page.route('**/api/popup-banners*', route => {
    asked.push(`${route.request().method()} ${new URL(route.request().url()).search}`);
    return route.request().method() === 'POST' ? route.fulfill({ json: { ok: true } }) : route.fulfill({ json: { popups: [{ ...slip, buttonLink: 'https://line.me/R/ti/p/@krarok' }] } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(asked).toEqual([]);
  const card = page.getByTestId('popup-banner').getByRole('dialog', { name: slip.title });
  await expect(card).toBeVisible({ timeout: 12_000 });
  expect(asked[0]).toBe('GET ?place=web');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('popup-website-phone.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('popup-banner')).toHaveCount(0);
});

for (const size of [{ name: 'computer', width: 1280, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`admin แบนเนอร์/โฆษณา: picture, words, where, when, how often and who; a live preview; saved once confirmed (${size.name})`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await signIn(page, owner, []);
    const saved: Record<string, unknown>[] = [];
    let list: object[] = [];
    await page.route('**/api/admin-analytics?*', route => route.fulfill({ json: {
      range: 30, fromDate: '2026-11-12', toDate: '2026-12-11', generatedAt: '2026-12-11T05:00:00Z',
      totals: { accounts: 38, newAccounts: 12, activeUsers: 19, previousActiveUsers: 14, pageViews: 820, proAccounts: 3, paidProAccounts: 1, trialAccounts: 4, freeAccounts: 31, revenue: 0, previousRevenue: 0, paymentCount: 0, conversionRate: 0.03, averageRevenuePerUser: 0 },
      daily: [], features: [], personas: [], accounts: [], payments: [], onboarding: null,
    } }));
    await page.route('**/api/popup-banners*', route => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        saved.push(body);
        list = [{ ...slip, ...body, id: slip.id, picture: '/banners/ruedutun-v2-2.jpg', status: 'live', paused: false, pictureAt: '2026-12-11T05:00:00Z', updatedAt: '2026-12-11T05:00:00Z', stats: { view: 128, click: 17, close: 64 } }];
        return route.fulfill({ status: 201, json: { ok: true, id: slip.id } });
      }
      return route.fulfill({ json: new URL(route.request().url()).searchParams.get('scope') === 'admin' ? { banners: list } : { popups: [] } });
    });
    await page.goto('/adminDashboard?view=banners');
    await expect(page.getByText('ยังไม่มีแบนเนอร์', { exact: false })).toBeVisible({ timeout: 12_000 });
    await page.getByTestId('popup-picture').setInputFiles('frontend/public/banners/ruedutun-v2-2.jpg');
    await expect(page.getByText(/1,280 × 474 px · [\d,]+ KB/)).toBeVisible();
    await page.getByRole('textbox', { name: 'หัวข้อ (ไม่บังคับ)' }).fill(slip.title);
    await page.getByRole('textbox', { name: 'ข้อความ (ไม่บังคับ)' }).fill(slip.body);
    await page.getByRole('textbox', { name: 'ข้อความบนปุ่ม (ไม่บังคับ)' }).fill('เชื่อม LINE');
    await page.getByRole('textbox', { name: 'ลิงก์ของปุ่ม' }).fill('/settings?view=line');
    await page.getByRole('button', { name: '14 วัน' }).click();
    await page.getByRole('radio', { name: 'วันละครั้ง' }).click();
    // Already paying people do not see it: Plus and Pro unticked.
    await page.getByRole('button', { name: 'Plus', exact: true }).click();
    await page.getByRole('button', { name: 'Pro', exact: true }).click();
    const preview = page.locator('.apb-preview');
    await expect(preview).toContainText(slip.title);
    await preview.scrollIntoViewIfNeeded();
    await expect(preview).toContainText('เชื่อม LINE');
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`popup-admin-form-${size.name}.png`), fullPage: true });

    await page.getByTestId('popup-save').click();
    await expect(page.getByText('เริ่มแสดงแบนเนอร์นี้')).toBeVisible();
    expect(saved).toEqual([]);
    await page.getByRole('button', { name: /ยืนยัน|ตกลง/ }).last().click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ action: 'save', title: slip.title, buttonLabel: 'เชื่อม LINE', buttonLink: '/settings?view=line', place: 'both', frequency: 'daily', plans: ['free', 'trial'], width: 1280, height: 474 });
    expect(Date.parse(String(saved[0].endsAt)) - Date.parse(String(saved[0].startsAt))).toBe(14 * 86_400_000);
    expect(String(saved[0].image).startsWith('/9j/')).toBe(true);
    expect(Buffer.from(String(saved[0].image), 'base64').length).toBeLessThanOrEqual(1_000_000);
    const row = page.getByTestId('popup-row');
    await expect(row).toContainText('กำลังแสดง');
    await expect(row).toContainText('เห็น 128 เครื่อง');
    await expect(row).toContainText('Free, ทดลองใช้ฟรี');
    expect(await textOverlapIssues(page)).toEqual([]);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`popup-admin-list-${size.name}.png`) });
    // ดูหน้าต่างจริง: the real window, nothing counted.
    await row.getByRole('button', { name: 'ดูหน้าต่างจริง' }).click();
    await expect(page.getByTestId('popup-banner').getByRole('dialog', { name: slip.title })).toBeVisible();
    await page.getByTestId('popup-banner').getByRole('button', { name: 'ปิด' }).click();
    await expect(page.getByTestId('popup-banner')).toHaveCount(0);
    expect(saved).toHaveLength(1);
  });
}
