import { expect, test, type Page } from '@playwright/test';
import type { AdminAnalyticsSummary } from '../../shared/adminAnalytics';
import { emptyCounts, type ProblemItem, type ProblemReport } from '../../shared/assistantProblems';
import { textOverlapIssues } from './textOverlap';

// ปัญหาเลขา (owner, 2026-12-14: "แจ้งเตือนว่าวันนี้พิมพ์แล้วติดปัญหา ไม่เข้าใจ ไม่ได้การ์ด ไม่ได้ตามที่สั่ง ไม่ได้ดั่งใจ ... ก็ทำการแก้เลย"):
// the owner's list of messages เลขา got wrong, in ข้อความ on computers and iPads and its own page on phones, with a report to
// copy. The backend is mocked; every person and message here is made up (example.com).

test.use({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const owner = { id: OWNER_ID, email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const teamAdmin = { ...owner, email: 'team@example.com', canViewAdminAnalytics: false, adminLevel: 'admin' };
const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const analytics: AdminAnalyticsSummary = {
  range: 30, fromDate: '2026-11-15', toDate: '2026-12-14', generatedAt: '2026-12-14T04:00:00Z', liveSignature: 'pulse-1',
  totals: { accounts: 3, newAccounts: 1, activeUsers: 2, previousActiveUsers: 0, pageViews: 40, proAccounts: 1, paidProAccounts: 1, trialAccounts: 0,
    freeAccounts: 2, revenue: 0, previousRevenue: 0, paymentCount: 0, conversionRate: 0, averageRevenuePerPayer: 0 },
  daily: [], features: [], personas: [], accounts: [], payments: [],
};
const base: Omit<ProblemItem, 'id' | 'at' | 'kind'> = {
  also: [], channel: 'line', source: 'answer', userId: '00000000-0000-4000-8000-000000000001', person: { name: 'มินตรา ดีไซน์', publicId: 'SQ-0000000001' },
  said: null, reply: null, before: null, cards: null, files: 0, code: null, intent: null, outcome: 'answer', version: 'secretary-v70', sent: null,
};
const items: ProblemItem[] = [
  { ...base, id: 'a1', at: '2026-12-14T07:32:00Z', kind: 'no_card', intent: 'create', said: 'บันทึกค่าข้าว 60 แล้วส่งใบไปที่ [อีเมล]', reply: 'ได้ครับ' },
  { ...base, id: 'a2', at: '2026-12-14T06:10:00Z', kind: 'wrong', also: ['unhappy'], channel: 'app', intent: 'update', said: 'งงมาก ไม่ใช่ ค่ากาแฟ', reply: 'แก้เป็นค่ากาแฟให้แล้วครับ', cards: 'บันทึกแล้ว 1',
    before: { said: 'ค่าข้าว 60', reply: 'บันทึกค่าข้าว 60 บาท หมวดอาหารให้แล้วครับ' }, person: { name: 'ภูมิ ตัดต่อ', publicId: 'SQ-0000000002' }, userId: '00000000-0000-4000-8000-000000000002' },
  { ...base, id: 'r-9', at: '2026-12-14T03:05:00Z', kind: 'stuck', source: 'unfinished', sent: 'image', outcome: null, version: null, person: { name: 'ฟ้า ช่างภาพ', publicId: 'SQ-0000000003' }, userId: '00000000-0000-4000-8000-000000000003' },
  { ...base, id: 'a3', at: '2026-12-13T15:40:00Z', kind: 'not_understood', intent: 'chat', said: 'ทำอันนั้นให้หน่อย', reply: 'ขอโทษครับ ไม่เข้าใจคำถาม ช่วยพิมพ์ใหม่อีกครั้งได้ไหมครับ' },
];
function report(days: 1 | 7 | 30): ProblemReport {
  const counts = emptyCounts();
  for (const item of items) counts[item.kind] += 1;
  return { days, from: '2026-12-07T13:10:00Z', to: '2026-12-14T13:10:00Z', total: items.length, counts, people: 3, answers: 180, items };
}

async function open(page: Page, { width = 1440, height = 900, path = '/adminDashboard/team', user = owner } = {}) {
  const asked: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  await page.route('**/api/admin-analytics?*', route => route.fulfill({ json: analytics }));
  await page.route('**/api/admin-activity?*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('problems') === '1') {
      const days = Number(url.searchParams.get('days')) as 1 | 7 | 30;
      asked.push(`problems ${days}`);
      return route.fulfill({ json: report(days) });
    }
    return route.fulfill({ json: { range: 30, fromDate: '2026-11-15', toDate: '2026-12-14', generatedAt: new Date().toISOString(), trackingSince: null, totals: { accounts: 0, online: 0, today: 0, week: 0, month: 0, away: 0, none: 0, off: 0 }, heatmap: [], accounts: [] } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(path);
  return { asked };
}

for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'iPad', width: 1024, height: 768 }]) {
  test(`ปัญหาเลขา: each problem with its words, the exchange, a filter and a report to copy (${size.name})`, async ({ page }, testInfo) => {
    const { asked } = await open(page, size);
    await page.getByRole('navigation', { name: 'หมวดการวิเคราะห์' }).getByRole('button', { name: /^ข้อความ/ }).click();
    await page.getByRole('navigation', { name: 'หัวข้อย่อย' }).getByRole('button', { name: 'ปัญหาเลขา', exact: true }).click();
    const view = page.getByTestId('admin-assistant-problems');
    await expect(view).toContainText('จาก 180 ข้อความที่เลขาตอบ · 2.2%');
    await expect(view).toContainText('ไม่ได้ตามที่สั่ง 1 · ไม่พอใจ 0');
    const rows = view.locator('.aprob-row');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('สั่งแล้วไม่ได้การ์ด');
    await expect(rows.nth(0)).toContainText('บันทึกค่าข้าว 60 แล้วส่งใบไปที่ [อีเมล]');
    await expect(rows.nth(0)).toContainText('LINE');
    await expect(rows.nth(0)).toContainText('คำขอ: บันทึกรายการใหม่');
    await expect(rows.nth(1)).toContainText('ก่อนหน้า');
    await expect(rows.nth(1)).toContainText('พบด้วย: ผู้ใช้ไม่พอใจ');
    await expect(rows.nth(1)).toContainText('แอป');
    await expect(rows.nth(2)).toContainText('ผู้ใช้ส่งรูป แต่ระบบทำไม่จบ ผู้ใช้ไม่ได้คำตอบ');
    await expect(view).toContainText('ลบอัตโนมัติเมื่อครบ 30 วัน');
    expect(asked).toEqual(['problems 7']);
    await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`problems-${size.name}.png`), fullPage: true });
    // A filter by kind, then the copied report: what was said, never who.
    await view.getByRole('tab', { name: 'ค้าง ไม่ได้คำตอบ 1' }).click();
    await expect(rows).toHaveCount(1);
    await view.getByRole('tab', { name: 'ทั้งหมด 4' }).click();
    await view.getByRole('button', { name: 'คัดลอกรายงาน (4)' }).click();
    await expect(view.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('ผู้ใช้: บันทึกค่าข้าว 60 แล้วส่งใบไปที่ [อีเมล]');
    expect(copied).toContain('ระบบทำไม่จบ');
    expect(copied).not.toMatch(/มินตรา|ภูมิ|ฟ้า ช่างภาพ|SQ-000|00000000-0000/);
    // The period chips ask again.
    await view.getByRole('tab', { name: '30 วัน' }).click();
    await expect.poll(() => asked).toContain('problems 30');
  });
}

test('?view=problems (the LINE summary\'s link) opens ปัญหาเลขา straight away', async ({ page }) => {
  await open(page, { path: '/adminDashboard/team?view=problems' });
  await expect(page.getByRole('navigation', { name: 'หัวข้อย่อย' }).getByRole('button', { name: 'ปัญหาเลขา', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('admin-assistant-problems')).toContainText('ทำอันนั้นให้หน่อย');
});

test('team admins never see ปัญหาเลขา', async ({ page }) => {
  const { asked } = await open(page, { user: teamAdmin, path: '/adminDashboard/team?view=problems' });
  await expect(page.getByRole('navigation', { name: 'หมวดการวิเคราะห์' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ปัญหาเลขา', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('admin-assistant-problems')).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('phones: ปัญหาเลขา in the ข้อความ group of the menu, as cards', async ({ page }, testInfo) => {
  const { asked } = await open(page, { width: 390, height: 844 });
  await page.getByRole('button', { name: 'ปัญหาเลขา', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ปัญหาเลขา' }).first()).toBeVisible();
  const view = page.getByTestId('admin-assistant-problems');
  await expect(view.locator('.aprob-card')).toHaveCount(4);
  await expect(view).toContainText('จาก 180 ข้อความ · 2.2%');
  await expect(view).toContainText('ผู้ใช้ส่งรูป แต่ระบบทำไม่จบ');
  expect(asked).toEqual(['problems 7']);
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('problems-phone.png'), fullPage: true });
  await view.getByRole('tab', { name: '24 ชม.' }).click();
  await expect.poll(() => asked).toContain('problems 1');
});

test('phones: team admins have no ปัญหาเลขา', async ({ page }) => {
  await open(page, { width: 390, height: 844, user: teamAdmin, path: '/adminDashboard/team?view=problems' });
  await expect(page.getByRole('heading', { name: 'ข้อความ', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ปัญหาเลขา', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('admin-assistant-problems')).toHaveCount(0);
});
