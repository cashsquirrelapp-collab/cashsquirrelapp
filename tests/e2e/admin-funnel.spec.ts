import { expect, test, type Page } from '@playwright/test';
import type { SignupFunnel } from '../../shared/signupFunnel';
import { textOverlapIssues } from './textOverlap';

// ผู้ใช้ใหม่ไปถึงขั้นไหน on the admin's ผู้ใช้งาน view (owner, 2026-12-15: "สมัครมา 90 กว่าคน ... แทบไม่ใช้เลย กูไม่รู้มันเกิด
// ปัญหาอะไรตรงไหน"): counts only, the owner only, on computers, iPads and phones. The backend is mocked; every number is
// made up.

test.use({ serviceWorkers: 'block' });

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const funnel = (span: 'all' | '30' | '7'): SignupFunnel => {
  const total = span === 'all' ? 94 : span === '30' ? 41 : 12;
  const counts = span === 'all' ? [94, 61, 23, 9, 2, 1] : span === '30' ? [41, 30, 11, 4, 1, 0] : [12, 9, 3, 1, 0, 0];
  const keys = ['signedUp', 'lineLinked', 'firstRecord', 'twoDays', 'fiveDays', 'paying'] as const;
  return {
    span, at: '2026-12-15T05:00:00Z', total, viaLine: Math.round(total * 0.6), viaWeb: total - Math.round(total * 0.6),
    steps: keys.map((key, n) => ({ key, count: counts[n] })),
    biggestDrop: { from: 'lineLinked', to: 'firstRecord', lost: counts[1] - counts[2] },
    activeWeek: Math.round(total / 9), oneDayOnly: total - counts[3], blockedLine: Math.round(total / 12), lineSince: '2026-12-08',
  };
};

async function open(page: Page, { width, height, level = 'owner' }: { width: number; height: number; level?: 'owner' | 'team' }) {
  const spans: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: { ...owner, adminLevel: level } } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: owner.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*', 'admin-analytics?*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 403, json: { error: 'owner only' } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/admin-activity?*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('signups')) return route.fulfill({ json: { total: 94, today: 2, at: '2026-12-15T05:00:00Z', latest: [] } });
    if (url.searchParams.has('funnel')) {
      const span = (url.searchParams.get('span') || 'all') as 'all' | '30' | '7';
      spans.push(span);
      return level === 'owner' ? route.fulfill({ json: funnel(span) }) : route.fulfill({ status: 403, json: { error: 'เฉพาะผู้ดูแลระบบเท่านั้น' } });
    }
    return route.fulfill({ status: 503, json: { error: 'not in this test' } });
  });
  await page.setViewportSize({ width, height });
  await page.goto('/adminDashboard/team?view=activity');
  return spans;
}

const hideTips = (page: Page) => page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip, .ksm-nav-fade { display: none !important; }' });

for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'iPad', width: 1024, height: 768 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`${size.name}: the owner sees how far sign-ups get, where most stop, and can pick the period`, async ({ page }, testInfo) => {
    const spans = await open(page, size);
    const card = page.getByTestId('signup-funnel');
    await expect(card).toContainText('ผู้ใช้ใหม่ไปถึงขั้นไหน');
    await expect(card).toContainText('จากผู้สมัคร 94 คน');
    await expect(card.locator('[data-step]')).toHaveCount(6);
    await expect(card.locator('[data-step="firstRecord"]')).toContainText('23');
    await expect(card.locator('[data-step="firstRecord"]')).toContainText('24%');
    await expect(card.getByTestId('funnel-drop')).toContainText('เชื่อม LINE แล้ว');
    await expect(card.getByTestId('funnel-drop')).toContainText('บันทึกรายการแรกแล้ว');
    await expect(card.getByTestId('funnel-drop')).toContainText('38 คน');
    await expect(card).toContainText('บล็อก LINE (นับตั้งแต่ 8 ธ.ค.)');
    // The bars follow the counts: the first is full, the paying one a sliver.
    const widths = await card.locator('.aact-funnel-bar i').evaluateAll(bars => bars.map(bar => (bar as HTMLElement).getBoundingClientRect().width));
    expect(widths[0]).toBeGreaterThan(widths[2] * 3);
    expect(widths[5]).toBeGreaterThan(0);
    await hideTips(page);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await card.screenshot({ path: testInfo.outputPath(`funnel-${size.name}.png`) });
    await card.getByRole('button', { name: '7 วัน' }).click();
    await expect(card).toContainText('จากผู้สมัคร 12 คน');
    await expect(card.getByRole('button', { name: '7 วัน' })).toHaveAttribute('aria-pressed', 'true');
    expect(spans).toEqual(['all', '7']);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('a team admin does not get the card (it counts who pays)', async ({ page }) => {
  const spans = await open(page, { width: 1440, height: 900, level: 'team' });
  await expect(page.getByTestId('live-signups')).toBeVisible();
  await expect.poll(() => spans.length).toBeGreaterThan(0);
  await expect(page.getByTestId('signup-funnel')).toHaveCount(0);
});
