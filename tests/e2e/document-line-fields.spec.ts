import { expect, test, type Page } from '@playwright/test';
import { noRadar } from './radarVisit';

// Document line numbers (owner, 2026-12-02: "ถ้ากูไม่ใส่จำนวนมึงก็ไม่ควรมีเลข0มา มันลบเลข0ไม่ได้ ... ส่วนลด ... ยอดมันก็ดันเพิ่มเอง"):
// empty fields stay empty, typing never lands beside a stuck 0, and a discount only ever takes money off its own line.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'test@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const issuer = { name: 'สตูดิโอกระรอก', address: '99 ถนนสุขุมวิท กรุงเทพฯ 10110', phone: '089-999-9999', email: 'studio@example.com', taxId: '0105555555555', bankName: 'ธนาคารกสิกรไทย', bankAccount: '123-4-56789-0', bankAccountName: 'สตูดิโอกระรอก' };
const doc = (i: number, type: string, no: string, client: string, price: number, date: string, extra = {}) => ({
  id: `d000000${i}-0000-4000-8000-00000000000${i}`, documentType: type, documentNo: no, createdDate: date, dueDate: '2026-12-01', issuer,
  client: { name: client, address: '1 ถนนพระราม 9 กรุงเทพฯ', phone: '', email: '', taxId: '0105550000000' },
  items: [{ id: 'i1', description: 'ถ่ายรีวิวสินค้า 1 คลิป', quantity: 1, price }, { id: 'i2', description: 'โพสต์ลง Instagram', quantity: 2, price: 1500 }], vatRate: 7, whtRate: 3, ...extra,
});
const invoices = [
  doc(4, 'invoice', 'INV-2026-006', 'บริษัท สยามบิวตี้ จำกัด', 12000, '2026-11-02', { linkedFromId: 'd0000001-0000-4000-8000-000000000001' }),
  doc(1, 'quotation', 'QT-2026-011', 'บริษัท สยามบิวตี้ จำกัด', 12000, '2026-11-01'),
  doc(2, 'quotation', 'QT-2026-010', 'ร้านกาแฟดอยช้าง', 8000, '2026-10-28'),
  doc(3, 'quotation', 'QT-2026-009', 'แบรนด์ Lumi Skin', 25000, '2026-10-20'),
];
const job = (i: number, name: string, client: string, value: number) => ({ id: `job-${i}`, name, value, whtRate: 3, whtAmount: value * 0.03, received: value * 0.97, pending: 0, client, type: 'Sponsored Post', status: 'done', paymentStatus: 'paid', creditTerm: 0, note: '', postDate: '2026-10-10', payDate: `2026-10-${String(10 + i).padStart(2, '0')}`, isPosted: true });
const jobs = [job(1, 'รีวิวเซรั่ม', 'แบรนด์ Lumi Skin', 25000), job(2, 'โพสต์ IG ร้านกาแฟ', 'ร้านกาแฟดอยช้าง', 8000), job(3, 'คลิป TikTok', 'บริษัท สยามบิวตี้ จำกัด', 12000)];
const snapshot = {
  jobs, expenses: [], goals: [], invoices, settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
  statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }], job_types: ['Sponsored Post'],
  notif_settings: { enabled: true, alertEmail: user.email, serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [], lineUserId: null }, avatar_data_url: null, issuer_profile: issuer,
};
const versions = { cashflow_jobs: Object.fromEntries(jobs.map(j => [j.id, 1])), cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: Object.fromEntries(invoices.map(d => [d.id, 1])), cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1, issuer_profile: 1 } };
const files = [
  { id: 'f0000000-0000-4000-8000-000000000001', kind: 'wht50', jobId: 'job-1', jobName: 'รีวิวเซรั่ม', client: 'แบรนด์ Lumi Skin', fileName: '50ทวิ_LumiSkin.pdf', mimeType: 'application/pdf', sizeBytes: 84_000, createdAt: '2026-10-20T00:00:00Z' },
  { id: 'f0000000-0000-4000-8000-000000000004', kind: 'contract', jobId: null, jobName: null, client: 'บริษัท สยามบิวตี้ จำกัด', fileName: 'สัญญาจ้าง_สยามบิวตี้.pdf', mimeType: 'application/pdf', sizeBytes: 230_000, createdAt: '2026-10-04T00:00:00Z' },
];

type Change = { table: string; id: string; op: string; data?: Record<string, unknown> };
async function open(page: Page, path: string, { width = 390, height = 844, dark = false } = {}) {
  const saved: Change[] = [];
  await page.addInitScript(isDark => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', String(isDark));
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  }, dark);
  await page.route('**/*', route => { const url = new URL(route.request().url()); return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort(); });
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files } }));
  await page.route('**/api/broadcast*', route => route.fulfill({ json: { broadcast: null } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { saved.push(...((route.request().postDataJSON() as { changes: Change[] }).changes || [])); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(noRadar(path));
  return saved;
}

const total = (page: Page) => page.locator('p', { hasText: /^รวม/ }).first().locator('span');

test('computers: line fields can be emptied, typing does not join a stuck 0, a discount only lowers the line', async ({ page }) => {
  await open(page, '/invoice?type=quotation', { width: 1365, height: 900 });
  await page.getByRole('button', { name: /ออกเอกสารใหม่/ }).first().click();
  await page.getByRole('menuitem', { name: 'ใบเสนอราคา' }).click();
  const price = page.getByLabel('ราคาต่อหน่วยของรายการที่ 1');
  const discount = page.getByLabel('ส่วนลดของรายการที่ 1');
  const quantity = page.getByLabel('จำนวนของรายการที่ 1');
  await expect(price).toHaveValue('');
  await expect(discount).toHaveValue('');
  await expect(quantity).toHaveValue('1');
  // The caret at the start (where a click on a right-aligned "0" used to put it): 500 stays 500, not 5,000.
  await price.click(); await page.keyboard.press('Home'); await page.keyboard.type('500');
  await expect(price).toHaveValue('500');
  await quantity.fill(''); await expect(quantity).toHaveValue('');
  await expect(total(page)).toHaveText('฿500');
  await quantity.fill('2');
  await expect(total(page)).toHaveText('฿1,000');
  await discount.click(); await page.keyboard.type('100');
  await expect(discount).toHaveValue('100');
  await expect(total(page)).toHaveText('฿900');
  await discount.fill(''); await expect(discount).toHaveValue('');
  await expect(total(page)).toHaveText('฿1,000');
  await discount.fill('5000');
  await expect(total(page)).toHaveText('฿0');
  await expect(page.getByRole('alert').filter({ hasText: 'ส่วนลดมากกว่ายอดของรายการนี้' })).toBeVisible();
  await price.fill(''); await expect(price).toHaveValue('');
  await price.fill('0.5'); await expect(price).toHaveValue('0.5');
});

test('phones: the same line fields on the phone form', async ({ page }) => {
  await open(page, '/invoice?type=quotation');
  await page.locator('.ksm-nav-add').click();
  await page.getByRole('dialog', { name: 'ออกเอกสารใหม่' }).getByRole('listitem').filter({ hasText: 'ใบเสนอราคา' }).click();
  await page.getByRole('radio', { name: /ร้านกาแฟดอยช้าง/ }).click();
  await page.getByRole('button', { name: /ถัดไป: รายการ/ }).click();
  const price = page.getByLabel('ราคาต่อหน่วยของรายการที่ 1');
  await expect(price).toHaveValue('');
  await price.click(); await page.keyboard.press('Home'); await page.keyboard.type('500');
  await expect(price).toHaveValue('500');
  await page.getByRole('button', { name: 'เพิ่มจำนวน' }).click();
  await page.getByRole('button', { name: 'หน่วย ส่วนลด และรายละเอียด' }).click();
  const discount = page.locator('.dp-item-more input.dp-price');
  await expect(discount).toHaveValue('');
  await discount.click(); await page.keyboard.type('100');
  await expect(page.locator('.dp-item-foot .dp-money')).toHaveText('฿900');
});
