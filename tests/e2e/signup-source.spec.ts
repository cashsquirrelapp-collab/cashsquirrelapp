import { expect, test, type Page } from '@playwright/test';
import type { SignupFeed } from '../../shared/signupFeed';
import { textOverlapIssues } from './textOverlap';

// Where a sign-up came from (owner, 2026-12-09, "เอาเลย ทำ A C B D", B): an ad's ?utm_source is kept by the browser, a new
// account hands it over once (only with usage statistics allowed), and the team's live sign-ups show it. The backend is
// mocked; every person here is made up (example.com).

test.use({ serviceWorkers: 'block' });

const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function mockApp(page: Page, user: Record<string, unknown>) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-0000000009', displayName: 'ทดสอบ แคมเปญ' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: null } }));
}

test('the landing keeps an ad’s campaign tag from the address; a plain visit keeps nothing', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 401, json: { error: 'กรุณาเข้าสู่ระบบ' } }));
  await page.goto('/?utm_source=facebook&utm_medium=paid&utm_campaign=ruedutun&fbclid=IwAR0made-up');
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('krarok_signup_source') || 'null'));
  expect(kept).toMatchObject({ source: 'facebook', campaign: 'ruedutun' });
  expect(typeof kept.at).toBe('number');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  expect(await page.evaluate(() => localStorage.getItem('krarok_signup_source'))).toBeNull();
});

for (const stats of [true, false]) {
  test(`a new account ${stats ? 'hands its campaign over once' : 'keeps it to itself when only essential cookies are allowed'}`, async ({ page }) => {
    const user = { id: '22222222-2222-4222-8222-222222222222', email: 'new-person@example.com', created_at: new Date(Date.now() - 5 * 60_000).toISOString(), user_metadata: {} };
    await page.addInitScript(([allowStats]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('cashflow_language', 'th');
      localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 2, stats: allowStats, ads: false, at: new Date().toISOString() }));
      localStorage.setItem('krarok_signup_source', JSON.stringify({ source: 'facebook', campaign: 'ruedutun', at: Date.now() - 60_000 }));
    }, [stats]);
    await mockApp(page, user);
    const sent: unknown[] = [];
    await page.route('**/api/signup-source', route => { sent.push(route.request().postDataJSON()); return route.fulfill({ json: { kept: true } }); });
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    if (stats) {
      expect(sent).toEqual([{ source: 'facebook', campaign: 'ruedutun' }]);
      expect(await page.evaluate(() => localStorage.getItem('krarok_signup_source'))).toBeNull();
      await page.reload();
      await page.waitForLoadState('networkidle');
      expect(sent).toHaveLength(1);
    } else {
      expect(sent).toEqual([]);
    }
  });
}

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const feed: SignupFeed = {
  total: 88, today: 5, at: '2026-12-09T07:36:59Z',
  bySource: [{ source: 'facebook', total: 12, today: 3 }, { source: 'tiktok', total: 1, today: 0 }],
  latest: [
    { userId: '00000000-0000-4000-8000-000000000701', publicId: 'SQ-0000000701', displayName: 'มินตรา ดีไซน์', createdAt: '2026-12-09T07:30:00Z', via: 'google', confirmed: true, email: 'mintra@example.com', avatarUrl: null, source: 'facebook' },
    { userId: '00000000-0000-4000-8000-000000000702', publicId: 'SQ-0000000702', displayName: 'ภูมิ ตัดต่อ', createdAt: '2026-12-09T06:00:00Z', via: 'line', confirmed: true, email: null, avatarUrl: null, source: null },
  ],
};

for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`${size.name}: the team's live sign-ups say how many came from each campaign, and which one each came from`, async ({ page }, testInfo) => {
    await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
    await mockApp(page, owner);
    await page.route('**/api/profile', route => route.fulfill({ json: { userId: owner.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
    await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
    await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
    for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*', 'admin-analytics?*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 403, json: { error: 'owner only' } }));
    await page.route('**/api/admin-activity?*', route => (new URL(route.request().url()).searchParams.has('signups') ? route.fulfill({ json: feed }) : route.fulfill({ status: 503, json: { error: 'not in this test' } })));
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/adminDashboard/team?view=activity');
    const live = page.getByTestId('live-signups');
    await expect(live).toContainText('มินตรา ดีไซน์');
    const sources = live.getByTestId('signup-sources');
    await expect(sources).toContainText('มาจากลิงก์แคมเปญ');
    await expect(sources).toContainText('Facebook 12 (วันนี้ +3)');
    await expect(sources).toContainText('TikTok 1');
    await expect(live.locator('li', { hasText: 'มินตรา ดีไซน์' })).toContainText('จาก Facebook');
    await expect(live.locator('li', { hasText: 'ภูมิ ตัดต่อ' })).not.toContainText('จาก');
    await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
    await live.screenshot({ path: testInfo.outputPath(`signup-sources-${size.name}.png`) });
  });
}
