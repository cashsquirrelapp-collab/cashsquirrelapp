import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';
import { loadLayoutFonts } from './testFonts';

// ตั้งค่า › การแจ้งเตือน: the 08:00 reminders (วันส่งงาน since 2026-11-15) and the reports, under one switch since
// 2026-12-02. Computer and phone, no overlapping text.

test.use({ serviceWorkers: 'block' });

const user = { id: '99999999-9999-4999-8999-999999999999', email: 'deliver@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', onboarding: { completedAt: '2026-11-05T03:00:00.000Z' } };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, size: { width: number; height: number }) {
  const posts: string[] = [];
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00+07:00'));
  await page.addInitScript(id => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
    localStorage.setItem('krarok_consent', JSON.stringify({ [id]: { terms: '2026-11-05', ai: '2026-11-05', line: '2026-11-05' } }));
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: false, at: '2026-11-05T03:00:00.000Z' }));
  }, user.id);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-9999999999', displayName: 'ทดสอบ' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { posts.push(route.request().postData() ?? ''); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: {
      snapshot: { jobs: [], expenses: [], goals: [], invoices: [], settings, statuses: [], job_types: [], notif_settings: { enabled: true, dailyDigestEnabled: true, alertEmail: '', pendingQueue: [] }, avatar_data_url: null, issuer_profile: null },
      versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' },
    } });
  });
  await page.setViewportSize(size);
  await page.goto('/settings');
  await loadLayoutFonts(page);
  await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: 'การแจ้งเตือน', exact: true }).click();
  return { posts };
}

// 2026-12-02 (owner: "ไม่ต้องมีเปิดหลายสวิตช์"): the separate switches became one for every notification.
for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`${size.name}: one switch turns every reminder on, and off`, async ({ page }) => {
    const { posts } = await open(page, size);
    const all = page.getByRole('switch', { name: 'การแจ้งเตือนทั้งหมด' });
    await expect(page.getByRole('switch')).toHaveCount(1);
    // A Pro account has everything: no box of things to buy.
    await expect(page.getByTestId('push-paid')).toHaveCount(0);
    // The payment reminder is on, the monthly report is not: partly on.
    await expect(all).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('push-panel')).toContainText('เปิดอยู่บางส่วน');
    await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
    await page.waitForTimeout(500);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `test-results/delivery-reminder-${size.name}.png` });
    await all.click();
    await expect(all).toHaveAttribute('aria-checked', 'true');
    for (const key of ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled', 'wht50ReminderEnabled']) await expect.poll(() => posts.some(body => body.includes(`"${key}":true`))).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: `test-results/notices-on-${size.name}.png` });
    await all.click();
    await expect(all).toHaveAttribute('aria-checked', 'false');
    for (const key of ['dailyDigestEnabled', 'deliveryReminderEnabled', 'monthlyReportEnabled', 'wht50ReminderEnabled']) await expect.poll(() => posts.some(body => body.includes(`"${key}":false`))).toBe(true);
  });
}

// 2026-12-11 (owner: "ไม่จำเป็นต้องแจ้ง 8 โมงเช้า ... หรือจะปรับเวลาเองก็ได้"): เตือนส่งงาน at a time of the person's own,
// the money reminder still at 08:00. Choosing a time saves it and turns เตือนส่งงาน on, the list says the new time, and LINE is
// named as the other way to set it. Computer, iPad and phone, nothing overlapping.
for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'ipad', width: 820, height: 1180 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`${size.name}: the delivery reminder's time is chosen apart from the 08:00 money reminder`, async ({ page }) => {
    const { posts } = await open(page, size);
    const panel = page.getByTestId('push-panel');
    const time = page.getByLabel('เวลาเตือนส่งงาน');
    await expect(time).toHaveValue('08:00');
    await expect(panel).toContainText('เครดิตเทอม ทางอีเมลและ LINE ประมาณ 08:00 น.');
    await expect(panel).toContainText('วันส่งงาน ทางอีเมลและ LINE ประมาณ 08:00 น.');
    await expect(panel).toContainText('บอกเลขาใน LINE ก็ได้ เช่น “เตือนส่งงานตอน 1 ทุ่ม”');
    expect(await time.locator('option').count()).toBe(96);
    await time.selectOption('19:30');
    await expect(time).toHaveValue('19:30');
    await expect(panel).toContainText('วันส่งงาน ทางอีเมลและ LINE เวลา 19:30 น.');
    await expect(panel).toContainText('เครดิตเทอม ทางอีเมลและ LINE ประมาณ 08:00 น.');
    await expect.poll(() => posts.some(body => body.includes('"deliveryReminderTime":"19:30"') && body.includes('"deliveryReminderEnabled":true'))).toBe(true);
    await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
    await page.waitForTimeout(400);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await panel.screenshot({ path: `test-results/delivery-time-${size.name}.png` });
  });
}
