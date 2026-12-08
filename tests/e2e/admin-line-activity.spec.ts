import { expect, test, type Page } from '@playwright/test';
import type { AdminAnalyticsSummary } from '../../shared/adminAnalytics';
import type { LineActivitySummary, LineUser } from '../../shared/lineActivity';
import { textOverlapIssues } from './textOverlap';

// ผู้ใช้ LINE (owner, 2026-12-08: "กูอยากระบุได้เลยแต่ละคนเลยว่าแต่ละคนเขาไม่แอคทีฟอะไรยังไงเท่าไหร่พิมพ์ไหม"): each person
// linked to LINE, when they last wrote, how many days, what they sent and how often เลขา answered. Inside the new ผู้ใช้ group
// on computers and iPads, and its own page on phones. The backend is mocked; every person here is made up (example.com).

test.use({ serviceWorkers: 'block' });

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const owner = { id: OWNER_ID, email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const analytics: AdminAnalyticsSummary = {
  range: 30, fromDate: '2026-11-09', toDate: '2026-12-08', generatedAt: '2026-12-08T04:00:00Z', liveSignature: 'pulse-1',
  totals: { accounts: 3, newAccounts: 1, activeUsers: 2, previousActiveUsers: 0, pageViews: 40, proAccounts: 1, paidProAccounts: 1, trialAccounts: 0,
    freeAccounts: 2, revenue: 0, previousRevenue: 0, paymentCount: 0, conversionRate: 0, averageRevenuePerPayer: 0 },
  daily: [], features: [], personas: [], accounts: [], payments: [],
};
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const person = (n: number, displayName: string, over: Partial<LineUser>): LineUser => ({
  userId: `00000000-0000-4000-8000-00000000000${n}`, publicId: `SQ-000000000${n}`, displayName, avatarUrl: null, email: `person${n}@example.com`, plan: 'free',
  status: 'silent', lastAt: null, daysAway: null, activeDays: 0, counts: { typed: 0, pictures: 0, files: 0, voice: 0, stickers: 0, taps: 0 },
  ai: { answers: 0, tokens: 0 }, spark: Array(14).fill(0), ...over,
});
const days = Array.from({ length: 30 }, (_, index) => new Date(Date.now() + 7 * 3_600_000 - (29 - index) * 86_400_000).toISOString().slice(0, 10));
const line: LineActivitySummary = {
  generatedAt: new Date().toISOString(), range: 30, countingSince: days[27],
  totals: { linked: 3, activeToday: 1, active7: 1, activeRange: 2, sent: 17, typed: 12, pictures: 3, taps: 6, aiAnswers: 9, silent: 0, blocked: 1, unlinked: { people: 2, sent: 5 } },
  daily: days.map((date, index) => ({ date, people: index === 29 ? 1 : index === 10 ? 1 : 0, sent: index === 29 ? 16 : index === 10 ? 1 : 0 })),
  users: [
    person(1, 'มินตรา ดีไซน์', { plan: 'pro', status: 'today', lastAt: hoursAgo(1), daysAway: 0, activeDays: 4, counts: { typed: 11, pictures: 3, files: 1, voice: 1, stickers: 0, taps: 6 }, ai: { answers: 9, tokens: 4_200 }, spark: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 3, 4, 13] }),
    person(2, 'ภูมิ ตัดต่อ', { status: 'blocked', lastAt: hoursAgo(19 * 24), daysAway: 19, activeDays: 1, counts: { typed: 1, pictures: 0, files: 0, voice: 0, stickers: 0, taps: 0 } }),
    person(3, 'ฟ้า ช่างภาพ', { status: 'month', lastAt: hoursAgo(12 * 24), daysAway: 12, activeDays: 0 }),
  ],
};

async function open(page: Page, { width = 1440, height = 900, path = '/adminDashboard/team' } = {}) {
  const asked: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: owner } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: owner.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.route('**/api/admin-analytics?*', route => route.fulfill({ json: analytics }));
  await page.route('**/api/admin-activity?*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('line') === '1') { asked.push(`line ${url.searchParams.get('range')}`); return route.fulfill({ json: line }); }
    return route.fulfill({ json: { range: 30, fromDate: '2026-11-09', toDate: '2026-12-08', generatedAt: new Date().toISOString(), trackingSince: null, totals: { accounts: 0, online: 0, today: 0, week: 0, month: 0, away: 0, none: 0, off: 0 }, heatmap: [], accounts: [] } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(path);
  return { asked };
}

for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'iPad', width: 1024, height: 768 }]) {
  test(`ผู้ใช้ LINE: each person, what they sent and when, a filter and a side panel (${size.name})`, async ({ page }, testInfo) => {
    const { asked } = await open(page, size);
    await page.getByRole('navigation', { name: 'หมวดการวิเคราะห์' }).getByRole('button', { name: 'ผู้ใช้', exact: true }).click();
    await page.getByRole('navigation', { name: 'หัวข้อย่อย' }).getByRole('button', { name: 'ผู้ใช้ LINE', exact: true }).click();
    const view = page.getByTestId('admin-line-activity');
    await expect(view).toContainText('เชื่อม LINE แล้ว');
    await expect(view).toContainText('บล็อกแล้ว 1 · ยังไม่เคยพิมพ์ 0');
    await expect(view).toContainText('พิมพ์ 12 · รูป 3 · กดปุ่ม 6');
    await expect(view.getByRole('heading', { name: 'คนที่ใช้ LINE ต่อวัน' })).toBeVisible();
    const rows = view.locator('tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('มินตรา ดีไซน์');
    await expect(rows.nth(0)).toContainText('person1@example.com · SQ-0000000001');
    await expect(rows.nth(0)).toContainText('ใช้วันนี้');
    await expect(rows.nth(0)).toContainText('4/30');
    await expect(rows.nth(1)).toContainText('บล็อกหรือลบเพื่อนแล้ว');
    await expect(view).toContainText('เพื่อน LINE ที่ยังไม่ได้เชื่อมบัญชี 2 คน ส่งมา 5 ข้อความในช่วงนี้');
    await expect(view).toContainText('นับเฉพาะจำนวนและชนิดของข้อความ ไม่เก็บเนื้อหาที่ผู้ใช้พิมพ์');
    await expect(view).toContainText('จำนวนข้อความเริ่มนับตั้งแต่');
    expect(asked).toEqual(['line 30']);
    await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`line-users-${size.name}.png`), fullPage: true });
    // A filter by state, then one person's panel.
    await view.getByRole('tab', { name: 'บล็อกหรือลบเพื่อนแล้ว 1' }).click();
    await expect(rows).toHaveCount(1);
    await view.getByRole('tab', { name: 'ทั้งหมด 3' }).click();
    await rows.nth(0).click();
    const panel = page.getByRole('dialog', { name: 'มินตรา ดีไซน์' });
    await expect(panel).toContainText('พิมพ์ข้อความ');
    await expect(panel).toContainText('11 ข้อความ');
    await expect(panel).toContainText('9 ครั้ง · 4,200 โทเคน');
    await expect(panel).toContainText('4 จาก 30 วัน');
    expect(await textOverlapIssues(page)).toEqual([]);
    await panel.getByRole('button', { name: 'ปิด' }).click();
    await expect(panel).toHaveCount(0);
    // The range applies here too.
    await page.getByRole('combobox', { name: 'เลือกช่วงเวลา' }).selectOption('7');
    await expect.poll(() => asked).toContain('line 7');
  });
}

test('?view=line opens ผู้ใช้ LINE straight away', async ({ page }) => {
  await open(page, { path: '/adminDashboard/team?view=line' });
  await expect(page.getByRole('navigation', { name: 'หัวข้อย่อย' }).getByRole('button', { name: 'ผู้ใช้ LINE', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('admin-line-activity')).toContainText('มินตรา ดีไซน์');
});

test('phones: ผู้ใช้ LINE in the ผู้ใช้ group of the menu, a list and a sheet per person', async ({ page }, testInfo) => {
  await open(page, { width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'ผู้ใช้', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'บัญชีและทีม', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ผู้ใช้ LINE', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ผู้ใช้ LINE' }).first()).toBeVisible();
  const view = page.getByTestId('admin-line-activity');
  await expect(view).toContainText('มินตรา ดีไซน์');
  await expect(view).toContainText('พิมพ์ 11');
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('line-users-phone.png'), fullPage: true });
  await view.getByRole('button', { name: 'มินตรา ดีไซน์ ใช้วันนี้' }).click();
  await expect(page.getByRole('dialog')).toContainText('11 ข้อความ');
});
