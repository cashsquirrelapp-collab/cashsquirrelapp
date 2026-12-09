import { expect, test, type Page } from '@playwright/test';
import type { AdminAnalyticsAccount, AdminAnalyticsSummary } from '../../shared/adminAnalytics';
import { textOverlapIssues } from './textOverlap';

// Paying members by round (owner, 2026-12-09: "ทำระบบรู้ว่าใครจ่ายแบบรายปีกี่คน จ่ายรายเดือนกี่คน จ่าย 3 เดือนกี่คน"): the
// admin overview counts monthly, 3-month and yearly payers (Pro and Plus), a tap lists who and until when, and each account
// says its round. Computers and phones. The backend is mocked; every person here is made up (example.com).

test.use({ serviceWorkers: 'block' });

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const person = (n: number, name: string, planStatus: AdminAnalyticsAccount['planStatus'], billingPeriod: AdminAnalyticsAccount['billingPeriod'], currentPeriodEnd: string | null): AdminAnalyticsAccount => ({
  userId: `00000000-0000-4000-8000-00000000000${n}`, publicId: `SQ-000000000${n}`, displayName: name, createdAt: '2026-10-01T09:00:00Z', persona: 'freelance', jobTypes: [],
  planStatus, plan: planStatus === 'plus' ? 'plus_prepaid' : planStatus === 'pro' ? 'pro_prepaid' : null, currentPeriodEnd, billingPeriod,
  totalSpent: 0, paymentCount: 0, lastPaymentAt: null, activeDays: 3, pageViews: 20, lastSeenAt: `2026-12-0${n}T02:00:00Z`, topFeatures: [],
});
const analytics: AdminAnalyticsSummary = {
  range: 30, fromDate: '2026-11-10', toDate: '2026-12-09', generatedAt: '2026-12-09T04:00:00Z',
  totals: {
    accounts: 75, newAccounts: 6, activeUsers: 6, previousActiveUsers: 0, pageViews: 120, proAccounts: 4, paidProAccounts: 4, trialAccounts: 0,
    freeAccounts: 1, revenue: 0, previousRevenue: 0, paymentCount: 0, conversionRate: 0, averageRevenuePerPayer: 0,
    billingPeriods: { month: { pro: 1, plus: 1 }, quarter: { pro: 0, plus: 1 }, halfYear: { pro: 0, plus: 0 }, year: { pro: 2, plus: 0 }, other: { pro: 0, plus: 0 } },
  },
  daily: [], features: [], personas: [],
  accounts: [
    person(1, 'มินตรา ดีไซน์', 'pro', 'year', '2027-11-20T00:00:00Z'),
    person(2, 'ภูมิ ตัดต่อ', 'pro', 'year', '2027-03-02T00:00:00Z'),
    person(3, 'ฟ้า ช่างภาพ', 'plus', 'quarter', '2027-02-15T00:00:00Z'),
    person(4, 'ต้น สอนพิเศษ', 'pro', 'month', '2026-12-30T00:00:00Z'),
    person(5, 'แพร คอนเทนต์', 'plus', 'month', '2027-01-04T00:00:00Z'),
    person(6, 'ยังใช้ฟรี', 'free', null, null),
  ],
  payments: [],
};

async function open(page: Page, { width = 1440, height = 900 } = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: owner } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: owner.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 403, json: { error: 'owner only' } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/admin-analytics?*', route => route.fulfill({ json: analytics }));
  await page.setViewportSize({ width, height });
  await page.goto('/adminDashboard/team');
}

const hideTips = (page: Page) => page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });

test('computers: the overview counts monthly, 3-month and yearly payers, lists who, and each account says its round', async ({ page }, testInfo) => {
  await open(page);
  const panel = page.getByTestId('admin-billing-periods');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'สมาชิกที่จ่ายเงิน แยกตามรอบที่จ่าย' })).toBeVisible();
  // Against everyone who pays and everyone who signed up (owner: "75 คน มีคนสมัคร 1 คน คิดเป็นกี่เปอร์เซ็นต์ใน 75 คน").
  await expect(panel.getByTestId('billing-periods-summary')).toContainText('จ่ายอยู่ 5 คน จาก 75 บัญชีที่สมัคร (6.7%)');
  await expect(panel.getByTestId('billing-period-month-share')).toContainText('40% ของคนที่จ่าย');
  await expect(panel.getByTestId('billing-period-month-share')).toContainText('2.7% ของคนที่สมัคร (75 บัญชี)');
  await expect(panel.getByTestId('billing-period-quarter-share')).toContainText('20% ของคนที่จ่าย');
  await expect(panel.getByTestId('billing-period-quarter-share')).toContainText('1.3% ของคนที่สมัคร');
  await expect(panel.getByTestId('billing-period-year-share')).toContainText('40% ของคนที่จ่าย');
  await expect(panel.getByTestId('billing-period-month')).toContainText('รายเดือน');
  await expect(panel.getByTestId('billing-period-month')).toContainText('2 คน');
  await expect(panel.getByTestId('billing-period-month')).toContainText('Pro 1 · Plus 1');
  await expect(panel.getByTestId('billing-period-quarter')).toContainText('3 เดือน');
  await expect(panel.getByTestId('billing-period-quarter')).toContainText('1 คน');
  await expect(panel.getByTestId('billing-period-year')).toContainText('รายปี');
  await expect(panel.getByTestId('billing-period-year')).toContainText('2 คน');
  // 6 months is closed and nobody has an admin date: neither is shown.
  await expect(panel.getByTestId('billing-period-halfYear')).toHaveCount(0);
  await expect(panel.getByTestId('billing-period-other')).toHaveCount(0);

  await panel.getByTestId('billing-period-year').click();
  await expect(panel.getByTestId('billing-period-year')).toHaveAttribute('aria-pressed', 'true');
  const people = panel.locator('#admin-billing-periods-people li');
  await expect(people).toHaveCount(2);
  // Soonest to end first.
  await expect(people.nth(0)).toContainText('ภูมิ ตัดต่อ');
  await expect(people.nth(0)).toContainText('2 มี.ค. 2570');
  await expect(people.nth(1)).toContainText('มินตรา ดีไซน์');
  await hideTips(page);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('billing-periods-computer.png'), fullPage: true });

  await panel.getByTestId('billing-period-quarter').click();
  await expect(people).toHaveCount(1);
  await expect(people.first()).toContainText('ฟ้า ช่างภาพ');
  await expect(people.first()).toContainText('Plus');

  await page.getByTestId('admin-group-accounts').click();
  const row = page.getByRole('row', { name: /มินตรา ดีไซน์/ });
  await expect(row).toContainText('จ่ายรายปี');
  await expect(page.getByRole('row', { name: /ฟ้า ช่างภาพ/ })).toContainText('จ่ายครั้งละ 3 เดือน');
  await expect(page.getByRole('row', { name: /ยังใช้ฟรี/ })).not.toContainText('จ่าย');
  await row.click();
  await expect(page.getByRole('dialog')).toContainText('จ่ายรายปี');
});

test('phones: the same counts in the phone design, a tap lists who, and the account sheet says its round', async ({ page }, testInfo) => {
  await open(page, { width: 390, height: 844 });
  const panel = page.getByTestId('admin-billing-periods');
  await expect(panel).toBeVisible();
  await expect(page.getByRole('heading', { name: 'สมาชิกที่จ่ายเงิน แยกตามรอบ' })).toBeVisible();
  await expect(panel.getByTestId('billing-period-month')).toContainText('Pro 1 · Plus 1');
  await expect(panel.getByTestId('billing-period-month')).toContainText('2');
  await expect(panel.getByTestId('billing-period-quarter')).toContainText('1');
  await expect(panel.getByTestId('billing-period-year')).toContainText('2');
  await expect(panel.getByTestId('billing-period-other')).toHaveCount(0);
  await expect(page.getByTestId('billing-periods-summary')).toContainText('จ่ายอยู่ 5 คน จาก 75 บัญชีที่สมัคร (6.7%)');
  await expect(panel.getByTestId('billing-period-month-share')).toContainText('40% ของคนที่จ่าย · 2.7% ของคนที่สมัคร');
  await expect(panel.getByTestId('billing-period-quarter-share')).toContainText('20% ของคนที่จ่าย · 1.3% ของคนที่สมัคร');

  await panel.getByTestId('billing-period-month').click();
  await expect(panel.getByTestId('billing-period-month')).toHaveAttribute('aria-expanded', 'true');
  const ton = page.getByRole('button', { name: /เปิดรายละเอียดบัญชี ต้น สอนพิเศษ/ });
  await expect(ton).toBeVisible();
  await expect(page.getByRole('button', { name: /เปิดรายละเอียดบัญชี แพร คอนเทนต์/ })).toBeVisible();
  await hideTips(page);
  // Checked at rest at the top: the header card folds as the page scrolls, and words pass under it while it moves.
  await page.evaluate(() => document.getElementById('main-content')?.scrollTo({ top: 0 }));
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  // And with the panel in the middle of the screen, at rest. The folded header card then sits over the figures above, as
  // it always has; only that card is left out.
  await page.evaluate(() => document.querySelector('[data-testid=admin-billing-periods]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(600);
  expect((await textOverlapIssues(page)).filter(issue => !issue.a.startsWith('รายได้ Pro ·'))).toEqual([]);
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.viewport);
  await panel.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.getElementById('main-content')?.scrollBy({ top: 120 }));
  await page.screenshot({ path: testInfo.outputPath('billing-periods-phone.png') });

  await ton.click();
  await expect(page.getByRole('dialog')).toContainText('จ่ายรายเดือน');
});
