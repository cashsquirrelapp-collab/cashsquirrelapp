import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';
import { CONSENT_VERSIONS } from '../../shared/consents';

// Owner, 2026-12-27: "อย่าเพิ่งแนะนำในช่วงต้นเลย ... ให้เขาใช้ไว้สักอาทิตย์หนึ่งก่อน" (shared/firstWeek.ts): an account two days old is
// offered no plan by itself on any page; one that is ten days old sees what it always did.

test.use({ serviceWorkers: 'block' });

const DAY = 86_400_000;
const agreed = Object.fromEntries(Object.entries(CONSENT_VERSIONS).map(([key, version]) => [key, { version, at: '2026-11-05T00:00:00.000Z' }]));

async function open(page: Page, path: string, days: number, used = 0) {
  const user = { id: '22222222-2222-4222-8222-222222222227', email: 'first-week@example.com', role: 'user', created_at: new Date(Date.now() - days * DAY).toISOString(), user_metadata: {} };
  const job = { id: 'job-1', name: 'ตัดต่อวิดีโอ', client: 'ลูกค้าตัวอย่าง', workDate: '2026-12-01', dueDate: '2026-12-05', payDate: '2026-12-10', jobType: 'Sponsored Post', status: 'done', totalAmount: 3000, paidAmount: 3000, notes: '' };
  await page.addInitScript(() => localStorage.setItem('cashflow_language', 'th'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/consent', route => route.fulfill({ json: { consents: agreed, versions: CONSENT_VERSIONS } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-2222222227', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: used ? [{ id: 'f0000000-0000-4000-8000-000000000001', kind: 'other', fileName: 'contract.pdf', mimeType: 'application/pdf', sizeBytes: used, createdAt: new Date().toISOString() }] : [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true } : {
    snapshot: {
      jobs: [job], expenses: [], goals: [], invoices: [],
      settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', onboarding: { completedAt: '2026-11-05T03:00:00.000Z' } },
      statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }],
      job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
    },
    versions: { cashflow_jobs: { 'job-1': 1 }, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
    subscription: null,
  } }));
  await page.goto(path);
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, height] of [[390, 844], [1366, 768]] as const) {
  const banner = width < 744 ? '.ksm-banner-rail .ksm-banner' : '[data-banner-ticker]';
  test(`${width}px: หน้าแรก has its banners and none for a plan in the first week; the plans banner comes after it`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '/dashboard', 2);
    await expect(page.locator(banner).first()).toBeVisible();
    await expect(page.locator('#main-content')).not.toContainText('ให้เลขาช่วยทำงานแทน');
    await expect(page.locator('#main-content')).not.toContainText('ดูแพ็กเกจ');
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await open(page, '/dashboard', 10);
    await expect(page.locator(banner).first()).toBeVisible();
    await expect(page.locator('#main-content')).toContainText('ให้เลขาช่วยทำงานแทน');
  });

  test(`${width}px: คลังเอกสาร says the space used; the larger plan's space comes after the first week, or when this one is nearly full`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const line = page.getByTestId('vault-free-usage');
    await open(page, '/vault', 2);
    await expect(line).toContainText('จาก 100 MB');
    await expect(line).not.toContainText(/Pro|ซื้อขาด/);
    for (const [days, used] of [[2, 90 * 1024 * 1024], [10, 0]] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await open(page, '/vault', days, used);
      await expect(line).toContainText('ซื้อขาดเก็บได้ 1 GB');
    }
  });
}

test('ตั้งค่า and รายงาน: no plan offered in the first week, both offered after it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  for (const [days, shown] of [[2, 0], [10, 1]] as const) {
    await open(page, '/settings', days);
    await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: 'การแจ้งเตือน', exact: true }).click();
    await expect(page.getByTestId('push-panel')).toBeVisible();
    await expect(page.getByTestId('push-paid')).toHaveCount(shown);
    await page.goto('/settings');
    await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: /^LINE/ }).click();
    // what LINE does; that it will be Pro's is said after the first week
    const line = page.getByText(/^เชื่อมบัญชี LINE เพื่อคุยกับเลขากระรอกและจดงานในแชท/);
    await expect(line).toBeVisible();
    expect((await line.innerText()).includes('LINE อยู่ในแพ็กเกจ Pro')).toBe(Boolean(shown));
    await page.goto('/report');
    await expect(page.getByRole('heading', { name: 'รายงาน', level: 1 })).toBeVisible();
    await page.locator('#main-content').getByRole('button', { name: 'ลูกค้า', exact: true }).or(page.locator('#main-content').getByRole('tab', { name: 'ลูกค้า', exact: true })).click();
    await expect(page.getByText('ลูกค้าสูงสุด')).toBeVisible();
    await expect(page.getByText('ดูลูกค้าเดิม vs ใหม่', { exact: false })).toHaveCount(shown);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});
