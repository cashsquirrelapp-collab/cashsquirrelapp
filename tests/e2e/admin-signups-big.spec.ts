import { expect, test, type Page } from '@playwright/test';
import type { SignupFeed } from '../../shared/signupFeed';
import { textOverlapIssues } from './textOverlap';

// The sign-up total alone, full screen (owner, 2026-12-09: "ตัวเลขผู้ใช้ 76 คน ... ย้ายเป็นเลขตัวใหญ่ๆ โดยที่ไม่เห็นข้อมูลของ
// ผู้ใช้ ... เอาไว้ดูยอดแล้วก็เอาไว้ถ่ายรูป"). The backend is mocked; every person here is made up (example.com).

test.use({ serviceWorkers: 'block' });

const owner = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', role: 'admin', canViewAdminAnalytics: true, adminLevel: 'owner', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = {
  jobs: [], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', theme: { mode: 'light', darkFrom: '18:00', lightFrom: '06:00', asked: true } },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const people = [
  { name: 'มินตรา ดีไซน์', id: 'SQ-0000000001', email: 'mintra@example.com', via: 'google' as const },
  { name: 'ภูมิ ตัดต่อ', id: 'SQ-0000000002', email: null, via: 'line' as const },
  { name: 'ฟ้า ช่างภาพ', id: 'SQ-0000000003', email: null, via: 'line' as const },
];
const feed = (total: number, today: number): SignupFeed => ({
  total, today, at: '2026-12-09T07:36:59Z',
  latest: people.map((person, n) => ({ userId: `00000000-0000-4000-8000-00000000000${n + 1}`, publicId: person.id, displayName: person.name, createdAt: `2026-12-0${9 - n}T05:00:00Z`, via: person.via, confirmed: true, email: person.email, avatarUrl: null })),
});

async function open(page: Page, { width = 1440, height = 900 } = {}) {
  let reply = feed(76, 2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user: owner } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: owner.id, publicId: 'SQ-0000000000', displayName: 'Krarok team' } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'admin_grant', current_period_end: null } } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  for (const panel of ['admin-stripe-finance?*', 'admin-ai-credit*', 'admin-payment-readiness*', 'admin-profit-live*', 'admin-analytics?*']) await page.route(`**/api/${panel}`, route => route.fulfill({ status: 403, json: { error: 'owner only' } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/admin-activity?*', route => {
    const url = new URL(route.request().url());
    return url.searchParams.has('signups') ? route.fulfill({ json: reply }) : route.fulfill({ status: 503, json: { error: 'not in this test' } });
  });
  await page.setViewportSize({ width, height });
  await page.goto('/adminDashboard/team?view=activity');
  return { setReply: (next: SignupFeed) => { reply = next; } };
}

const hideTips = (page: Page) => page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });

async function expectNobody(page: Page) {
  const big = page.getByTestId('signups-big');
  const text = await big.innerText();
  for (const person of people) {
    expect(text).not.toContain(person.name);
    expect(text).not.toContain(person.id);
    if (person.email) expect(text).not.toContain(person.email);
  }
  await expect(big.locator('img:not(.krarok-brand-lockup img)')).toHaveCount(0);
  // Nothing of the page behind shows through or sits on top.
  const covered = await page.evaluate(() => {
    const box = document.querySelector('[data-testid=signups-big]')!.getBoundingClientRect();
    const spots = [[0.05, 0.05], [0.5, 0.5], [0.95, 0.95], [0.95, 0.5], [0.05, 0.95]].map(([x, y]) => document.elementFromPoint(box.width * x, box.height * y));
    return spots.filter(spot => !spot?.closest('[data-testid=signups-big]')).length;
  });
  expect(covered).toBe(0);
}

for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'iPad', width: 1024, height: 768 }]) {
  test(`${size.name}: the sign-up total opens full screen with nobody's details, keeps counting, and closes`, async ({ page }, testInfo) => {
    const { setReply } = await open(page, size);
    const live = page.getByTestId('live-signups');
    await expect(live).toContainText('ภูมิ ตัดต่อ');
    await hideTips(page);
    expect(await textOverlapIssues(page)).toEqual([]);
    await live.screenshot({ path: testInfo.outputPath(`signups-card-${size.name}.png`) });
    await live.getByTestId('signups-big-open').click();
    const big = page.getByTestId('signups-big');
    await expect(big).toBeVisible();
    await expect(big.getByTestId('signups-big-count')).toHaveAttribute('aria-label', '76 บัญชี');
    await expect(big).toContainText('บัญชีที่สมัครแล้ว');
    await expect(big.getByTestId('signups-big-today')).toHaveText('วันนี้ +2');
    await expect(big.getByTestId('signups-big-time')).toContainText('ข้อมูล ณ 9 ธันวาคม 2569 เวลา 14:36 น.');
    await expect(big.getByRole('button', { name: 'ปิดตัวเลขเต็มจอ' })).toBeFocused();
    await expectNobody(page);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`signups-big-${size.name}.png`) });

    // A new account while it is open: the number follows (the card asks every 15 seconds).
    setReply(feed(77, 3));
    await expect(big.getByTestId('signups-big-count')).toHaveAttribute('aria-label', '77 บัญชี', { timeout: 20_000 });
    await expect(big.getByTestId('signups-big-today')).toHaveText('วันนี้ +3');

    await page.keyboard.press('Escape');
    await expect(big).toHaveCount(0);
    await expect(live.getByTestId('signups-big-open')).toBeFocused();
    await live.getByTestId('signups-big-open').click();
    await page.getByRole('button', { name: 'ปิดตัวเลขเต็มจอ' }).click();
    await expect(page.getByTestId('signups-big')).toHaveCount(0);
  });
}

test('phones: the same full-screen total, nothing about anyone, no sideways scroll', async ({ page }, testInfo) => {
  await open(page, { width: 390, height: 844 });
  const live = page.getByTestId('live-signups');
  await expect(live).toContainText('ฟ้า ช่างภาพ');
  await hideTips(page);
  expect(await textOverlapIssues(page)).toEqual([]);
  await live.getByTestId('signups-big-open').click();
  const big = page.getByTestId('signups-big');
  await expect(big.getByTestId('signups-big-count')).toHaveAttribute('aria-label', '76 บัญชี');
  await expect(big.getByTestId('signups-big-today')).toHaveText('วันนี้ +2');
  await expectNobody(page);
  expect(await textOverlapIssues(page)).toEqual([]);
  const box = await big.getByTestId('signups-big-count').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('signups-big-phone.png') });
  await page.getByRole('button', { name: 'ปิดตัวเลขเต็มจอ' }).click();
  await expect(big).toHaveCount(0);
});
