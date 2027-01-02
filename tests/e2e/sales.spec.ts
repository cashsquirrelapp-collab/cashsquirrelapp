import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The week of ฿69 and the lock in the app (owner, 2027-01-03: shared/salesSystem.ts). Synthetic data only.
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'sales@example.com', role: 'user', created_at: '2026-06-01T00:00:00Z', user_metadata: {} };
const ANSWERED = { version: 'welcome-v1', status: 'COMPLETED', work_type: 'freelance', work_type_other: null, occupations: [], occupation_other: null, goals: [], updated_at: '2026-10-28T01:00:00.000Z' };
const job = { id: 'j1', name: 'ตัดคลิปโปรโมต', client: 'ร้านกาแฟดี', price: 9000, isPosted: false, postDate: '2027-01-20', dueDate: '2027-01-30', status: 'pending', type: 'freelance', createdAt: '2026-12-20T00:00:00Z' };
const snapshot = { jobs: [job], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', onboarding: ANSWERED }, statuses: [], job_types: [], notif_settings: { enabled: false } };
const versions = { cashflow_jobs: { j1: 1 }, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const WEEK = '2027-01-04T10:00:00+07:00', LOCKED = '2027-01-12T10:00:00+07:00';

async function open(page: Page, { now, path = '/', licence = false, ready = true, width = 390, height = 844 }: { now: string; path?: string; licence?: boolean; ready?: boolean; width?: number; height?: number }) {
  const saved: unknown[] = [];
  await page.clock.install({ time: new Date(now) });
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('cashflow_language', 'th'));
  await page.route('**/*', r => (['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()));
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  await page.route('**/api/auth*', r => r.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', r => r.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'มะลิ' } }));
  await page.route('**/api/groups?*', r => r.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/billing', r => r.fulfill({ json: { licence, licence_ready: ready, sales_lock: ready, pro_month: 169, checkout_ready: true, free_monthly_tokens: 100, subscription: null } }));
  await page.route('**/api/data*', r => {
    if (r.request().method() === 'POST') { saved.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true, versions } }); }
    return r.fulfill({ json: { snapshot, versions, subscription: null, web_licence: licence, licence_ready: ready, sales_lock: ready } });
  });
  await page.goto(path);
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  return saved;
}
const notice = (page: Page) => page.getByTestId('sales-window');

for (const [width, height, share] of [[390, 844, 0.52], [430, 932, 0.52], [375, 667, 0.56], [1440, 900, 0.72]] as const) test(`the notice at ${width}x${height}: once a day, no bigger than the owner allows, and it opens the plans page`, async ({ page }) => {
  await open(page, { now: WEEK, path: '/?notice=auto', width, height });
  await page.clock.runFor(2500);
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toContainText('ตั้งแต่ 11 ม.ค. 2570 Krarok มีค่าใช้งาน');
  const box = (await page.getByTestId('sales-poster').boundingBox())!;
  expect(box.height / height).toBeLessThanOrEqual(share);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await notice(page).getByRole('button', { name: 'ดูแบบซื้อขาด' }).click();
  await expect(page).toHaveURL(/\/plans/);
  await expect(page.getByTestId('web-card')).toBeVisible();
  await page.goto('/?notice=auto');
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  await page.clock.runFor(4000);
  await expect(notice(page)).toHaveCount(0);
});

for (const [name, state] of [['someone who has paid', { licence: true }], ['anyone while it cannot be bought yet', { ready: false }]] as const) test(`no notice and no ฿69 banner for ${name}`, async ({ page }) => {
  await open(page, { now: WEEK, path: '/?notice=auto', ...state });
  await page.clock.runFor(4000);
  await expect(notice(page)).toHaveCount(0);
  await expect(page.locator('img[src*="board-69"]')).toHaveCount(0);
});

test('the lock: adding a job says what is needed, and the old work still opens; with ซื้อขาด, and before it is ready, the form opens', async ({ page }) => {
  await open(page, { now: LOCKED });
  const add = page.getByRole('button', { name: 'เพิ่มงาน' }).last();
  await add.click();
  await expect(notice(page)).toHaveAttribute('data-kind', 'locked');
  await expect(notice(page)).toContainText('งานและข้อมูลเดิมยังอยู่ครบ');
  await expect(notice(page)).toContainText('฿99');
  await notice(page).getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
  await page.goto('/jobs');
  await expect(page.getByText('ตัดคลิปโปรโมต').first()).toBeVisible();
});
for (const [name, state] of [['with ซื้อขาด', { licence: true }], ['before it can be bought', { ready: false }]] as const) test(`after 11 January ${name}, adding a job opens the form`, async ({ page }) => {
  await open(page, { now: LOCKED, ...state });
  await page.getByRole('button', { name: 'เพิ่มงาน' }).last().click();
  await page.clock.runFor(800);
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole('dialog').first()).toBeVisible();
});
