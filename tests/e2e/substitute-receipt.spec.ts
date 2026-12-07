import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { textOverlapIssues } from './textOverlap';
import { storedReceiptFileName, substituteReceiptFromExpense } from '../../shared/substituteReceipt';

// ใบรับรองแทนใบเสร็จรับเงิน (owner, 2026-12-06): every expense has one made by itself ("ต้องทำให้เขาอัตโนมัติ"); the
// account's own name is payer and approver (one person may be both); nobody has to type; plain black on white. The
// expense's panel shows it, LINE's ดูใบรับรองแทนใบเสร็จ opens it (/incomeExpense?expense=<id>&receipt=1), and the export
// menu downloads a month's receipts in one PDF.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'receipt@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const today = new Date().toISOString().slice(0, 10);
const expense = { id: 'exp-1', name: 'ค่าวินมอเตอร์ไซค์', amount: 40, category: 'ค่าเดินทาง/น้ำมัน', date: today, note: 'ไปส่งงานลูกค้า' };
const lunch = { id: 'exp-2', name: 'ข้าวกล่องทีมงาน', amount: 300, category: 'อาหาร/รับรองลูกค้า', date: today, note: '' };
const versions = { cashflow_jobs: {}, cashflow_expenses: { 'exp-1': 1, 'exp-2': 1 }, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, path: string, { width = 1280, height = 860, signers, auto = false, files = [], issuer = null }: { width?: number; height?: number; signers?: Record<string, string>; auto?: boolean; files?: any[]; issuer?: Record<string, string> | null } = {}) {
  const saved: any[] = [];
  const uploads: any[] = [];
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', ...(signers ? { receiptSigners: signers } : {}) };
  const snapshot = { jobs: [], expenses: [expense, lunch], goals: [], invoices: [], settings, statuses: [], job_types: [], notif_settings: { enabled: true, pendingQueue: [] }, avatar_data_url: null, issuer_profile: issuer };
  await page.addInitScript((autoOn) => {
    if (autoOn) localStorage.setItem('krarok.autoReceipts', '1');
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  }, auto);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'นภัส ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files } }));
  await page.route('**/api/vault-upload', route => {
    const meta = JSON.parse(decodeURIComponent(route.request().headers()['x-vault-meta']));
    const body = route.request().postDataBuffer()!;
    uploads.push({ ...meta, size: body.length, head: body.subarray(0, 5).toString() });
    return route.fulfill({ status: 201, json: { file: { id: `vf-${uploads.length}`, kind: meta.kind, jobId: meta.jobId, jobName: meta.jobName, client: null, fileName: meta.fileName, mimeType: 'application/pdf', sizeBytes: body.length, createdAt: new Date().toISOString() } } });
  });
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { saved.push(...(route.request().postDataJSON().changes || [])); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(path);
  const deleted: string[] = [];
  await page.route('**/api/vault', route => {
    if (route.request().method() === 'POST') { deleted.push(route.request().postDataJSON().id); return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { files: files.filter(file => !deleted.includes(file.id)) } });
  });
  return { saved, uploads, deleted };
}
const dialog = (page: Page) => page.getByTestId('substitute-receipt-dialog');
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); } };

test('computer: every expense shows its receipt, made already with the account name as payer and approver; download is a PDF', async ({ page }) => {
  const { saved } = await open(page, '/incomeExpense');
  await page.locator('table tbody tr[data-expense-id="exp-1"]').click();
  const row = page.getByTestId('substitute-receipt-row');
  await expect(row).toContainText('สร้างให้อัตโนมัติ');
  await shot(page, 'receipt-panel-computer');
  await row.getByTestId('substitute-receipt-open').click();
  const a4 = dialog(page).getByTestId('substitute-receipt-a4');
  await expect(a4).toContainText('ใบรับรองแทนใบเสร็จรับเงิน');
  await expect(a4).toContainText('ค่าวินมอเตอร์ไซค์ (ไปส่งงานลูกค้า)');
  await expect(a4).toContainText('สี่สิบบาทถ้วน');
  await expect(a4).toContainText('(นภัส ตัวอย่าง)');
  await expect(a4.locator('.sr-sign')).toHaveCount(2); // ผู้เบิกจ่าย and ผู้อนุมัติ; the payee does not sign
  await expect(a4).not.toContainText('ผู้รับเงิน (ถ้ามี)');
  // Every date is written already (the expense's date); only the signatures are left.
  await expect(a4).not.toContainText('......');
  await expect(a4.locator('.sr-sign .when')).toHaveCount(2);
  // Plain black on white: no coloured fills in the table.
  expect(await a4.locator('th, td').evaluateAll(cells => cells.map(c => getComputedStyle(c).backgroundColor).filter(c => c !== 'rgba(0, 0, 0, 0)'))).toEqual([]);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'receipt-dialog-computer');
  // A different approver, remembered for every receipt.
  await dialog(page).getByLabel('ผู้อนุมัติเป็นคนเดียวกับผู้เบิกจ่าย').uncheck();
  await dialog(page).locator('#sr-approver').fill('สมหญิง รักงาน');
  await expect(a4).toContainText('(สมหญิง รักงาน)');
  const download = page.waitForEvent('download');
  await page.getByTestId('substitute-receipt-download').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^ใบรับรองแทนใบเสร็จ-ค่าวินมอเตอร์ไซค์-ไปส่งงานลูกค้า-\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(readFileSync(await file.path()).subarray(0, 5).toString()).toBe('%PDF-');
  if (process.env.SHOT_DIR) await file.saveAs(`${process.env.SHOT_DIR}/ตัวอย่าง-ใบรับรองแทนใบเสร็จ.pdf`);
  await expect.poll(() => saved.find(change => change.id === 'settings')?.data?.receiptSigners).toEqual({ approver: 'สมหญิง รักงาน' }); // the payer is the profile's name: it is not kept, so it follows the profile
});

test('the real name from the business profile heads the receipt and signs it, in the panel and in the file kept', async ({ page }) => {
  const { uploads } = await open(page, '/incomeExpense', { auto: true, issuer: { name: 'นภัส วงศ์จริง', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' } });
  await expect.poll(() => uploads.length, { timeout: 20000 }).toBe(2);
  await page.locator('table tbody tr[data-expense-id="exp-1"]').click();
  await page.getByTestId('substitute-receipt-open').click();
  const a4 = dialog(page).getByTestId('substitute-receipt-a4');
  await expect(a4).toContainText('ชื่อกิจการ / ผู้จ่ายเงิน นภัส วงศ์จริง');
  await expect(a4.locator('.sr-sign .name')).toHaveText(['(นภัส วงศ์จริง)', '(นภัส วงศ์จริง)']);
  await expect(a4).not.toContainText('นภัส ตัวอย่าง');
  await shot(page, 'receipt-real-name');
});

test('computer: the export menu downloads the month receipts in one PDF, a page per expense', async ({ page }) => {
  await open(page, '/incomeExpense');
  await expect(page.locator('table tbody tr[data-expense-id]')).toHaveCount(2);
  await page.getByRole('button', { name: /ส่งออก/ }).first().click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: /ใบรับรองแทนใบเสร็จ .* \(PDF\)/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^ใบรับรองแทนใบเสร็จ-\d{4}-\d{2}\.pdf$/);
  const pdf = readFileSync(await file.path()).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(2);
});

for (const size of [{ name: 'ipad', width: 820, height: 1180 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`${size.name}: LINE's link opens the receipt straight away; fits, nothing overlaps`, async ({ page }) => {
    await open(page, '/incomeExpense?expense=exp-1&receipt=1&from=line', { ...size, signers: { business: 'สตูดิโอกระรอก', payer: 'สมชาย' } });
    await expect(dialog(page)).toBeVisible({ timeout: 10000 });
    const a4 = dialog(page).getByTestId('substitute-receipt-a4');
    await expect(a4).toContainText('สตูดิโอกระรอก');
    await expect(a4.locator('.sr-sign .name')).toHaveText(['(สมชาย)', '(สมชาย)']);
    const box = await dialog(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(size.width + 1);
    expect(await textOverlapIssues(page)).toEqual([]);
    await shot(page, `receipt-dialog-${size.name}`);
    const download = page.waitForEvent('download');
    await page.getByTestId('substitute-receipt-download').click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  });
}

test('phone: a reload on the way from LINE (a newer build) still lands on the receipt, not on the list alone', async ({ page }) => {
  // The address lost ?expense=…&receipt=1 in the reload; the tab still knows which receipt to open.
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); sessionStorage.setItem('krarok:openReceipt', JSON.stringify({ id: 'exp-1', at: Date.now() })); } });
  await open(page, '/incomeExpense', { width: 390, height: 844 });
  await expect(dialog(page)).toBeVisible({ timeout: 10000 });
  await expect(dialog(page).getByTestId('substitute-receipt-a4')).toContainText('ค่าวินมอเตอร์ไซค์');
  expect(await page.evaluate(() => sessionStorage.getItem('krarok:openReceipt'))).toBeNull();
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(dialog(page)).toBeHidden(); // opened once only
});

test('the app keeps a receipt in the vault by itself for an expense without one; one with its own receipt is left alone', async ({ page }) => {
  const bill = { id: 'vf-bill', kind: 'expense', jobId: 'exp-2', jobName: lunch.name, client: null, fileName: 'bill.jpg', mimeType: 'image/jpeg', sizeBytes: 1000, createdAt: new Date().toISOString() };
  const { uploads } = await open(page, '/incomeExpense', { auto: true, files: [bill] });
  await expect.poll(() => uploads.length, { timeout: 20000 }).toBe(1);
  expect(uploads[0]).toMatchObject({ kind: 'expense', jobId: 'exp-1', jobName: 'ค่าวินมอเตอร์ไซค์', head: '%PDF-' });
  expect(uploads[0].fileName).toMatch(/^ใบรับรองแทนใบเสร็จ-ค่าวินมอเตอร์ไซค์-ไปส่งงานลูกค้า-\d{4}-\d{2}-\d{2}-[0-9a-z]{5}\.pdf$/);
  expect(uploads[0].size).toBeLessThan(150_000); // kept small: the plan's space is shared with everything else
  await page.waitForTimeout(3500);
  expect(uploads).toHaveLength(1); // exp-2 has its own receipt
  await page.locator('table tbody tr[data-expense-id="exp-1"]').click();
  await expect(page.getByTestId('substitute-receipt-row')).toContainText('เก็บไว้ในคลังเอกสารกับรายจ่ายนี้แล้ว');
  await expect(page.getByTestId('expense-slips')).toContainText('ใบรับรองแทนใบเสร็จ');
  await shot(page, 'receipt-kept-computer');
  await page.keyboard.press('Escape');
  await page.locator('table tbody tr[data-expense-id="exp-2"]').click();
  // Its own receipt: no substitute receipt row at all (owner, 2026-12-07).
  await expect(page.getByTestId('expense-slips')).toBeVisible();
  await expect(page.getByTestId('substitute-receipt-row')).toHaveCount(0);
});

test('one receipt per expense: copies already kept are cleaned up to a single file, nothing new is added', async ({ page }) => {
  const name = storedReceiptFileName(substituteReceiptFromExpense(expense, undefined, expense.date, 'นภัส ตัวอย่าง'));
  const copy = (id: string, fileName: string) => ({ id, kind: 'expense', jobId: 'exp-1', jobName: expense.name, client: null, fileName, mimeType: 'application/pdf', sizeBytes: 90000, createdAt: new Date().toISOString() });
  const bill = { id: 'vf-bill', kind: 'expense', jobId: 'exp-2', jobName: lunch.name, client: null, fileName: 'bill.jpg', mimeType: 'image/jpeg', sizeBytes: 1000, createdAt: new Date().toISOString() };
  const { uploads, deleted } = await open(page, '/incomeExpense', { auto: true, files: [copy('c1', name), copy('c2', name), copy('c3', 'ใบรับรองแทนใบเสร็จ-ค่าวินมอเตอร์ไซค์-old00.pdf'), bill] });
  await expect.poll(() => [...deleted].sort(), { timeout: 20000 }).toEqual(['c2', 'c3']);
  await page.waitForTimeout(3500);
  expect(uploads).toHaveLength(0);
  await page.locator('table tbody tr[data-expense-id="exp-1"]').click();
  await expect(page.getByTestId('expense-slips')).toContainText('สลิป / ใบเสร็จ (1)');
});
