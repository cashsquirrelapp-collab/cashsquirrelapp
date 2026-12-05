import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { textOverlapIssues } from './textOverlap';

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

async function open(page: Page, path: string, { width = 1280, height = 860, signers }: { width?: number; height?: number; signers?: Record<string, string> } = {}) {
  const saved: any[] = [];
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', ...(signers ? { receiptSigners: signers } : {}) };
  const snapshot = { jobs: [], expenses: [expense, lunch], goals: [], invoices: [], settings, statuses: [], job_types: [], notif_settings: { enabled: true, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };
  await page.addInitScript(() => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'นภัส ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { saved.push(...(route.request().postDataJSON().changes || [])); return route.fulfill({ json: { ok: true, versions } }); }
    return route.fulfill({ json: { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await page.setViewportSize({ width, height });
  await page.goto(path);
  return { saved };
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
  await expect.poll(() => saved.find(change => change.id === 'settings')?.data?.receiptSigners).toEqual({ payer: 'นภัส ตัวอย่าง', approver: 'สมหญิง รักงาน' });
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
