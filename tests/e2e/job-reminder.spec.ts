import { expect, test, type Page } from '@playwright/test';
import { noRadar } from './radarVisit';
import { textOverlapIssues } from './textOverlap';
import { loadLayoutFonts } from './testFonts';

// เตือนใน LINE in the job form (owner, 2026-12-11: "ตั้งเตือนในแอปได้ด้วย แบบในเว็บ แล้วมันก็จะแจ้งเตือนใน LINE"): a day and a
// time on the job; at that time เลขา sends a LINE message (send-job-reminders.ts). Phone, iPad and computer.

test.use({ serviceWorkers: 'block', timezoneId: 'Asia/Bangkok' });

const user = { id: '77777777-7777-4777-8777-777777777777', email: 'remind@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', onboarding: { completedAt: '2026-11-05T03:00:00.000Z' } };
const versions = { cashflow_jobs: { 'job-a': 1 }, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const base = { client: 'สตูดิโอใบเตย', type: 'ตัดต่อ', creditTerm: 7, note: '', whtRate: 0, whtAmount: 0, received: 0, status: 'pending', paymentStatus: 'unpaid', isPosted: false, startDate: '2026-12-08' };
const workJob = { ...base, id: 'job-a', name: 'ตัดต่อคลิปรีวิวสินค้า', value: 5000, pending: 5000, postDate: '2026-12-13', payDate: '2026-12-20' };
// Paid at the end of the month, so the app's overdue alert never covers the form.
const used = (id: string, remindAt: string) => ({ ...base, id, name: `งานเดิม ${id}`, value: 1000, pending: 1000, postDate: '2026-12-01', payDate: '2026-12-31', remindAt, remindTime: '09:00' });

async function open(page: Page, size: { width: number; height: number }, options: { lineUserId?: string; jobs?: object[] } = {}) {
  const posts: string[] = [];
  await page.clock.setFixedTime(new Date('2026-12-11T10:00:00+07:00'));
  await page.addInitScript(id => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: 'light', asked: true }));
    localStorage.setItem('krarok_consent', JSON.stringify({ [id]: { terms: '2026-11-05', ai: '2026-11-05', line: '2026-11-05' } }));
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: false, at: '2026-11-05T03:00:00.000Z' }));
  }, user.id);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-7777777777', displayName: 'ทดสอบ' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { posts.push(route.request().postData() ?? ''); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: {
      snapshot: { jobs: [workJob, ...(options.jobs ?? [])], expenses: [], goals: [], invoices: [], settings, statuses: [], job_types: [],
        notif_settings: { enabled: true, alertEmail: '', pendingQueue: [], ...(options.lineUserId ? { lineUserId: options.lineUserId } : {}) } },
      versions, subscription: null,
    } });
  });
  await page.setViewportSize(size);
  await page.goto(noRadar('/jobs'));
  await loadLayoutFonts(page);
  await page.addStyleTag({ content: '.asx-hello-say, .asx-buddy-tip, .asx-brief-tip { display: none !important; }' });
  const row = page.locator('[data-job-id="job-a"]').filter({ visible: true }).first();
  await expect(row).toBeVisible();
  if (size.width < 744) { await row.locator('.ksm-jobtitle').click(); await page.getByRole('dialog').getByRole('button', { name: 'แก้ไขงาน' }).click(); }
  else {
    await row.hover();
    await row.getByRole('button', { name: /เมนู|ตัวเลือก|เพิ่มเติม/ }).first().click();
    await page.getByRole('menuitem', { name: 'ดูและแก้ไขรายละเอียด' }).click();
  }
  await expect(page.locator('#job-form-value-input').filter({ visible: true })).toBeVisible();
  // Phones keep สถานะงาน behind รายละเอียดเพิ่มเติม.
  const more = page.locator('details.ksm-jobmore > summary').filter({ visible: true });
  if (await more.count()) await more.first().click();
  const field = page.locator('#job-form-remind').filter({ visible: true });
  await field.scrollIntoViewIfNeeded();
  await expect(field).toBeVisible();
  return { posts, field };
}

const savedJob = (posts: string[]) => {
  const body = posts.find(text => text.includes('"remindTime"'));
  return body ? JSON.parse(body).changes.find((change: { table: string }) => change.table === 'cashflow_jobs').data : null;
};

const sizes = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'ipad', width: 820, height: 1180 },
  { name: 'computer', width: 1440, height: 900 },
];

for (const size of sizes) {
  test(`${size.name}: a day and a time on the job, saved for the LINE reminder`, async ({ page }) => {
    const { posts, field } = await open(page, size, { lineUserId: 'U-test' });
    // Its own block with the month's count (owner, 2026-12-11: "ทำช่องตั้งเวลาต่างหาก ... เหลือโควต้ากี่อัน"); since a42f4441
    // (2026-12-13) it shows how many are used of the plan's limit.
    await expect(field.locator('#job-form-remind-quota')).toContainText('ใช้ไปแล้วเดือนนี้0/5 ครั้ง');
    await field.getByRole('button', { name: 'ตั้งเตือน' }).click();
    await expect(field.locator('#job-form-remind-date')).toHaveValue('2026-12-11');
    // What it is about: the work is not delivered yet, so ส่งงาน until another is chosen.
    await expect(field.getByRole('radio', { name: 'ส่งงาน' })).toHaveAttribute('aria-checked', 'true');
    await field.locator('#job-form-remind-time').fill('14:10');
    await expect(field.locator('#job-form-remind-quota')).toContainText('ใช้ไปแล้วเดือนนี้1/5 ครั้ง');
    await expect(field).toContainText('บัญชีฟรีตั้งเตือนใน LINE ได้เดือนละ 5 ครั้ง');
    // Phones: the day and the time each take the full width, so no figure is cut.
    if (size.width < 744) {
      const [day, clock] = await Promise.all(['#job-form-remind-date', '#job-form-remind-time'].map(id => field.locator(id).boundingBox()));
      const box = await field.boundingBox();
      expect(day!.width).toBeGreaterThan(box!.width - 2);
      expect(clock!.width).toBeGreaterThan(box!.width - 2);
      expect(clock!.y).toBeGreaterThan(day!.y + day!.height);
    }
    // iPhone put the date and the time at the top of the box ("ตัวเลขมันแหว่ง", owner's screenshot): a line as tall as the box.
    for (const id of ['#job-form-remind-date', '#job-form-remind-time', '#job-form-postDate-input', '#job-form-startDate'])
      if (await page.locator(id).filter({ visible: true }).count())
        expect(await page.locator(id).filter({ visible: true }).first().evaluate(el => getComputedStyle(el).lineHeight), id).toBe('42px');
    await expect(field).not.toContainText('ยังไม่ได้เชื่อม LINE');
    await page.waitForTimeout(400);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await field.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/job-reminder-${size.name}.png` });
    await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
    await expect.poll(() => savedJob(posts)?.remindTime).toBe('14:10');
    expect(savedJob(posts)).toMatchObject({ id: 'job-a', remindAt: '2026-12-11', remindTime: '14:10', remindKind: 'deliver', remindNote: null, name: workJob.name });
  });

  test(`${size.name}: เตือนเรื่อง ลูกค้าชำระเงิน or the person's own words`, async ({ page }) => {
    const { posts, field } = await open(page, size, { lineUserId: 'U-test' });
    await field.getByRole('button', { name: 'ตั้งเตือน' }).click();
    await field.locator('#job-form-remind-time').fill('15:20');
    await field.getByRole('radio', { name: 'เรื่องอื่น' }).click();
    await expect(field.getByRole('radio', { name: 'เรื่องอื่น' })).toHaveAttribute('aria-checked', 'true');
    await field.locator('#job-form-remind-note').fill('โทรหาลูกค้า');
    await page.waitForTimeout(300);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await field.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/job-reminder-kind-${size.name}.png` });
    await field.getByRole('radio', { name: 'ลูกค้าชำระเงิน' }).click();
    await expect(field.locator('#job-form-remind-note')).toHaveCount(0);
    await field.getByRole('radio', { name: 'เรื่องอื่น' }).click();
    await expect(field.locator('#job-form-remind-note')).toHaveValue('โทรหาลูกค้า');
    await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
    await expect.poll(() => savedJob(posts)?.remindTime).toBe('15:20');
    expect(savedJob(posts)).toMatchObject({ remindKind: 'other', remindNote: 'โทรหาลูกค้า' });
  });
}

test('phone: an account without LINE is shown how to link it; a time already past is refused', async ({ page }) => {
  const { posts, field } = await open(page, sizes[0]);
  await field.getByRole('button', { name: 'ตั้งเตือน' }).click();
  await expect(field).toContainText('บัญชีนี้ยังไม่ได้เชื่อม LINE เชื่อมก่อนจึงจะได้รับข้อความเตือน');
  await expect(field.getByRole('button', { name: 'เชื่อม LINE' })).toBeVisible();
  await field.locator('#job-form-remind-time').fill('09:30');
  await page.waitForTimeout(300);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: 'test-results/job-reminder-phone-no-line.png' });
  await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
  await expect(field).toContainText('วันและเวลานี้ผ่านไปแล้ว');
  expect(savedJob(posts)).toBeNull();
});

test('computer: a Free account with five reminders this month cannot set a sixth; another month it can', async ({ page }) => {
  const five = [2, 4, 5, 7, 9].map(day => used(`old-${day}`, `2026-12-0${day}`));
  const { posts, field } = await open(page, sizes[2], { lineUserId: 'U-test', jobs: five });
  await expect(field.locator('#job-form-remind-quota')).toContainText('ใช้ไปแล้วเดือนนี้5/5 ครั้ง');
  await field.getByRole('button', { name: 'ตั้งเตือน' }).click();
  await field.locator('#job-form-remind-time').fill('14:10');
  await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
  await expect(field).toContainText('บัญชีฟรีตั้งเตือนใน LINE ได้เดือนละ 5 ครั้ง เดือนนี้ครบแล้ว');
  expect(savedJob(posts)).toBeNull();
  await field.locator('#job-form-remind-date').fill('2027-01-05');
  await expect(field.locator('#job-form-remind-quota')).toContainText('ใช้ไปแล้วในเดือนที่เตือน1/5 ครั้ง');
  await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
  await expect.poll(() => savedJob(posts)?.remindAt).toBe('2027-01-05');
});

test('computer: ไม่ต้องเตือน clears the day and the time', async ({ page }) => {
  const { posts, field } = await open(page, sizes[2], { lineUserId: 'U-test' });
  await field.getByRole('button', { name: 'ตั้งเตือน' }).click();
  await field.locator('#job-form-remind-time').fill('16:45');
  await field.getByRole('button', { name: 'ไม่ต้องเตือน' }).click();
  await expect(field.getByRole('button', { name: 'ตั้งเตือน' })).toBeVisible();
  await page.getByRole('button', { name: 'บันทึกงาน' }).filter({ visible: true }).first().click();
  // Nothing was set before and nothing is now: the reminder is left out of the save.
  await expect.poll(() => posts.length).toBeGreaterThan(0);
  expect(posts.join('')).not.toContain('"remindTime":"16:45"');
});
