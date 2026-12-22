import { expect, test, type Page } from '@playwright/test';
import { noRadar } from './radarVisit';
import { textOverlapIssues } from './textOverlap';

// Since 2026-12-19 the table is WorkTable (owner: "เอาตารางตรงนั้น ... มาใส่ตรงนี้เลย"); what was asked here still holds.
// Owner, 2026-11-02 ("ฝากดู UI สถานะ ... ของไอแพดหน่อยมันแปลกๆ ช่องสถานะอ่ะ ไม่ควรเป็นงี้นะ"): below 1280px the jobs table put
// the work-stage chip and the payment chip in one narrow cell, so some rows stacked them and others did not, and the rows
// came out at different heights. iPads now get the computer's columns minus the client one: สถานะงาน and การชำระ each
// hold their own chip, and every row keeps one line. Computers (1280px and up) are unchanged.

test.use({ serviceWorkers: 'block' });

// Unreleased pages open for the owner's account only (2026-11-04); this account plays the owner when its role is admin.
const user = { adminLevel: 'owner' as const, id: '11111111-1111-4111-8111-111111111111', email: 'jobs@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const today = new Date('2026-10-28T05:00:00Z');
const day = (offset: number) => { const d = new Date(today); d.setDate(d.getDate() - offset); return d.toISOString().slice(0, 10); };
const base = { client: 'บริษัท ตัวอย่าง จำกัด', type: 'Design', creditTerm: 30, note: '', whtRate: 0, whtAmount: 0 };
const jobs = [
  { ...base, id: 'working', name: 'ออกแบบโลโก้', value: 5000, received: 0, pending: 5000, status: 'pending', paymentStatus: 'unpaid', isPosted: false, postDate: day(1), payDate: day(-30) },
  { ...base, id: 'awaiting', name: 'ถ่ายภาพสินค้า', value: 8000, received: 0, pending: 8000, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: day(10), payDate: day(-3) },
  { ...base, id: 'partial', name: 'ตัดต่อวิดีโอ', value: 12000, received: 4000, pending: 8000, status: 'partial', paymentStatus: 'partial', isPosted: true, postDate: day(12), payDate: day(2) },
  { ...base, id: 'closed', name: 'งานเขียนบทความ', value: 3000, received: 3000, pending: 0, status: 'done', paymentStatus: 'paid', isPosted: true, postDate: day(3), payDate: day(3) },
  { ...base, id: 'wht', name: 'ที่ปรึกษาการตลาด', value: 20000, received: 19400, pending: 0, status: 'done', paymentStatus: 'paid', isPosted: true, postDate: day(4), payDate: day(4), whtRate: 3, whtAmount: 600 },
  { ...base, id: 'late', name: 'งานค้างจ่ายนาน', value: 1250000, received: 0, pending: 1250000, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: day(40), payDate: day(20) },
];
const snapshot = { jobs, expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' }, statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, width: number, height: number, mode: 'light' | 'dark') {
  await page.clock.install({ time: today });
  await page.addInitScript(m => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: m, asked: true })); }, mode);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot, versions, subscription: null } }));
  await page.setViewportSize({ width, height });
  await page.goto(noRadar('/jobs'));
  await page.getByTestId('closed-jobs').click();
  await expect(page.getByTestId('table-row')).toHaveCount(jobs.length);
}

const header = (page: Page, name: string) => page.locator('table thead th').filter({ hasText: name });

// iPad mini, iPad and iPad Air/Pro 11, upright and lying down (the sidebar shows from 1024px).
const ipads = [
  { width: 744, height: 1133, mode: 'dark' }, { width: 820, height: 1180, mode: 'light' }, { width: 1024, height: 768, mode: 'light' },
  { width: 1133, height: 744, mode: 'dark' }, { width: 1180, height: 820, mode: 'dark' }, { width: 1194, height: 834, mode: 'light' },
] as const;

for (const size of ipads) {
  test(`iPad ${size.width}x${size.height} (${size.mode}): สถานะ and การรับเงิน have a column each, all five in sight`, async ({ page }, testInfo) => {
    await open(page, size.width, size.height, size.mode);
    for (const name of ['ชื่องาน', 'สถานะ', 'กำหนดส่ง', 'จำนวนเงิน', 'การรับเงิน']) await expect(header(page, name)).toBeVisible();
    // What a row says is read without moving the table sideways (owner, 2026-12-19: "ทำให้มันดูง่ายนะเว้ย").
    const box = page.locator('.wb-tablebox');
    const right = await box.evaluate(el => el.getBoundingClientRect().left + el.clientWidth);
    const money = (await header(page, 'การรับเงิน').boundingBox())!;
    expect(money.x + money.width).toBeLessThanOrEqual(right + 1);
    // With room to spare: letters come out a pixel or two wider in another browser (GitHub's cut the last column by 4px).
    const least = await box.evaluate(el => { const table = el.querySelector('table')!, was = table.style.width; table.style.width = '1px'; const sum = [...table.querySelectorAll('thead th')].slice(0, 5).reduce((all, th) => all + th.getBoundingClientRect().width, 0); table.style.width = was; return sum; });
    if (process.platform === 'darwin') expect(least).toBeLessThanOrEqual(await box.evaluate(el => el.clientWidth) - 18);
    const rows = await page.getByTestId('table-row').evaluateAll(trs => trs.map(tr => {
      const cell = (name: string) => tr.querySelector<HTMLElement>(`[data-cell="${name}"]`)!;
      return {
        id: tr.getAttribute('data-job-id') || '', height: Math.round(tr.getBoundingClientRect().height), stage: cell('stage').textContent, payment: cell('payment').textContent,
        spills: [...tr.children].slice(1).filter(c => c.scrollWidth > c.clientWidth + 1).map(c => c.textContent),
      };
    }));
    for (const row of rows) {
      expect(row.stage, row.id).not.toMatch(/ยังไม่รับเงิน|รับบางส่วน|รับเงินครบ/);
      expect(row.payment, row.id).toMatch(/ยังไม่รับเงิน|รับ|มัดจำ/);
      expect(row.spills, row.id).toEqual([]);
    }
    const plain = rows.filter(row => !['wht', 'partial'].includes(row.id)).map(row => row.height);
    expect(Math.max(...plain) - Math.min(...plain)).toBeLessThanOrEqual(1);
    // The cell opens its own list.
    await page.locator('[data-job-id="awaiting"]').getByRole('button', { name: /^การรับเงินของ/ }).click();
    await expect(page.getByRole('dialog', { name: /^การรับเงินของ/ })).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`jobs-ipad-${size.width}-${size.mode}.png`) });
  });
}
