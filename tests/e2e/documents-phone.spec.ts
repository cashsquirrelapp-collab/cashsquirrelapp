import { expect, test, type Locator, type Page } from '@playwright/test';
import { noRadar } from './radarVisit';
import { textOverlapIssues } from './textOverlap';

// เอกสาร on phones (owner, 2026-11-03: "แก้ UI ของตัวฟีเจอร์เอกสารทั้งหมดที่อยู่ในมือถือ มันแอบเหมือนคอม", approved on the
// preview canvas: "โอเค ทำจริงทั้งชุดเลย"). The list with the issuer row and a four-part type switch, the tab bar's middle
// button as ออกเอกสาร, a document on its own page with one bar of actions, the form in three steps, the issuer details in
// เอกสาร, and คลังเอกสาร / ติดตามใบ 50 ทวิ in the same set. Computers and iPads keep their page.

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
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); } };
const dialog = (page: Page) => page.locator('.ksm-modal');
const screen = (page: Page) => page.locator('.dp').getAttribute('data-screen');
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const width of [390, 320]) {
  test(`${width}px phone: the list has the issuer row, a four-part type switch and documents by month; the middle button is ออกเอกสาร`, async ({ page }) => {
    await open(page, '/invoice?type=quotation', { width });
    await expect(page.getByRole('heading', { name: 'เอกสาร', level: 2 })).toBeVisible();
    await expect(page.getByTestId('issuer-row')).toContainText('ข้อมูลผู้ออกเอกสาร');
    await expect(page.getByTestId('issuer-row')).toContainText('สตูดิโอกระรอก');
    const tabs = page.getByRole('tablist', { name: 'ประเภทเอกสาร' }).getByRole('tab');
    await expect(tabs).toHaveCount(4);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    // Four equal parts on one row, inside the screen.
    const boxes = await tabs.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()).map(box => ({ top: Math.round(box.top), right: box.right })));
    expect(new Set(boxes.map(box => box.top)).size).toBe(1);
    expect(Math.max(...boxes.map(box => box.right))).toBeLessThanOrEqual(width);
    await expect(page.locator('.dp-group-head')).toHaveText([/พฤศจิกายน 2569/, /ตุลาคม 2569/]);
    await expect(page.locator('.dp-docrow')).toHaveCount(3);
    await expect(page.locator('.dp-docrow').first()).toContainText('ออกใบแจ้งหนี้ต่อแล้ว');
    // No big orange button at the top any more: the tab bar's middle button issues documents here.
    const middle = page.locator('.ksm-nav-add');
    await expect(middle).toHaveAttribute('aria-label', 'ออกเอกสาร');
    await expect(middle).toHaveAttribute('data-add', 'document');
    expect(await noSideScroll(page)).toBe(true);
    await page.waitForTimeout(400);
    expect(await textOverlapIssues(page)).toEqual([]);
    await shot(page, `docs-list-${width}`);
    await middle.click();
    const sheet = page.getByRole('dialog', { name: 'ออกเอกสารใหม่' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('listitem')).toHaveText([/ใบเสนอราคา/, /ใบแจ้งหนี้/, /ใบเสร็จรับเงิน/, /ใบกำกับภาษี/]);
    await expect(sheet.getByRole('button', { name: /จากงานที่บันทึกไว้/ })).toBeVisible();
    await shot(page, `docs-sheet-${width}`);
    await sheet.getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
    // Elsewhere the middle button adds a job again.
    await page.locator('.ksm-nav').getByRole('button', { name: 'หน้าแรก' }).click();
    await expect(page.locator('.ksm-nav-add')).toHaveAttribute('aria-label', 'เพิ่มงาน');
  });
}

test('phones: a document opens on its own page, full screen on a tap, and the phone\'s back closes it', async ({ page }) => {
  await open(page, '/invoice?type=quotation');
  await page.getByRole('button', { name: /เปิด QT-2026-011/ }).click();
  expect(await screen(page)).toBe('document');
  await expect(page.getByRole('heading', { name: 'QT-2026-011', level: 2 })).toBeVisible();
  await expect(page.locator('.dp-summary')).toContainText('฿15,600');
  await expect(page.locator('.dp-summary')).toContainText('หัก ณ ที่จ่าย 3%');
  await expect(page.getByRole('region', { name: 'เอกสารที่ลิงก์กัน' }).or(page.locator('section[aria-label="เอกสารที่ลิงก์กัน"]'))).toContainText('INV-2026-006');
  // The tab bar and the corner squirrel step aside; one bar of actions instead.
  await expect(page.locator('.ksm-nav')).toBeHidden();
  const bar = page.locator('.dp-bar');
  await expect(bar.getByRole('button')).toHaveText(['แก้ไข', 'PDF', 'ออกต่อ', 'แชร์ให้ลูกค้า']);
  const barBox = (await bar.boundingBox())!;
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(844 + 1);
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-document');
  await page.getByTestId('document-view').click();
  await expect(page.getByTestId('document-fullscreen')).toBeVisible();
  await page.getByRole('button', { name: 'ขยายเอกสาร' }).click();
  await expect(page.getByRole('button', { name: 'ย่อให้พอดีจอ' })).toBeVisible();
  await page.getByRole('button', { name: 'ปิดเต็มจอ' }).click();
  await expect(page.getByTestId('document-fullscreen')).toHaveCount(0);
  // แชร์ให้ลูกค้า inside the full-screen view opens the share choices where they can be seen (owner, 2026-11-28: the
  // button looked dead because the choices opened behind the viewer).
  await page.getByTestId('document-view').click();
  await page.getByTestId('document-fullscreen').getByRole('button', { name: 'แชร์ให้ลูกค้า' }).click();
  const shareSheet = page.getByRole('dialog', { name: 'แชร์เอกสาร' });
  await expect(shareSheet).toBeVisible();
  await expect(page.getByTestId('document-fullscreen')).toHaveCount(0);
  const download = shareSheet.getByRole('button', { name: /ดาวน์โหลด PDF/ });
  const box = (await download.boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=dialog]')?.getAttribute('aria-labelledby') ? 'sheet' : 'other', [box.x + box.width / 2, box.y + box.height / 2])).toBe('sheet');
  await shareSheet.getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
  await expect(shareSheet).toHaveCount(0);
  // The linked invoice opens in place; the phone's back gesture goes to the list.
  await page.locator('section[aria-label="เอกสารที่ลิงก์กัน"]').getByRole('button', { name: /INV-2026-006/ }).click();
  await expect(page.getByRole('heading', { name: 'INV-2026-006', level: 2 })).toBeVisible();
  await page.goBack();
  await expect.poll(() => screen(page)).toBe('list');
  await expect(page.locator('.ksm-nav')).toBeVisible();
});

test('phones: a new quotation in three steps, saved, then on its own page ready to share', async ({ page }) => {
  test.setTimeout(60_000);
  const saved = await open(page, '/invoice?type=quotation');
  await page.locator('.ksm-nav-add').click();
  await page.getByRole('dialog', { name: 'ออกเอกสารใหม่' }).getByRole('listitem').filter({ hasText: 'ใบเสนอราคา' }).click();
  expect(await screen(page)).toBe('form');
  await expect(page.getByRole('heading', { name: 'ใบเสนอราคาใหม่', level: 2 })).toBeVisible();
  await expect(page.getByText('ขั้นที่ 1 จาก 3 · ลูกค้า')).toBeVisible();
  // Step 1 asks for the customer first.
  await page.getByRole('button', { name: /ถัดไป: รายการ/ }).click();
  await expect(page.getByRole('alert')).toHaveText('กรุณาระบุชื่อลูกค้าก่อนไปขั้นถัดไป');
  await page.getByRole('radio', { name: /ร้านกาแฟดอยช้าง/ }).click();
  await expect(page.locator('#dp-client-name')).toHaveValue('ร้านกาแฟดอยช้าง');
  await expect(page.locator('#dp-client-tax')).toHaveValue('0105550000000');
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-form-1');
  await page.getByRole('button', { name: /ถัดไป: รายการ/ }).click();
  // Step 2: the items, VAT and withholding; the total follows.
  await expect(page.getByText('ขั้นที่ 2 จาก 3 · รายการและภาษี')).toBeVisible();
  await page.getByLabel('รายการที่ 1', { exact: true }).fill('ถ่ายรีวิวเมนูใหม่');
  await page.getByLabel('ราคาต่อหน่วยของรายการที่ 1').fill('10000');
  await page.getByRole('button', { name: 'เพิ่มจำนวน' }).click();
  await page.getByRole('radio', { name: '7%' }).click();
  await page.getByRole('radiogroup', { name: 'หัก ณ ที่จ่าย' }).getByRole('radio', { name: '3%' }).click();
  await expect(page.locator('.dp-bar-total b')).toHaveText('฿20,800'); // 20,000 + 1,400 − 600
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-form-2');
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click();
  // Step 3: check, then save.
  await expect(page.getByText('ขั้นที่ 3 จาก 3 · ตรวจแล้วบันทึก')).toBeVisible();
  await expect(page.locator('#dp-doc-type')).toHaveValue('quotation');
  await expect(page.getByRole('button', { name: /ผู้ออกเอกสาร/ })).toContainText('สตูดิโอกระรอก');
  // A trip to ข้อมูลผู้ออกเอกสาร (the default details) and back keeps the step and what was filled in.
  await page.getByRole('button', { name: /ผู้ออกเอกสาร/ }).click();
  const issuerSheet = page.getByRole('dialog', { name: 'ผู้ออกเอกสาร' });
  await expect(issuerSheet).toContainText('ใบนี้ใช้ข้อมูลตั้งต้น: สตูดิโอกระรอก');
  await issuerSheet.getByRole('button', { name: /แก้ข้อมูลตั้งต้น/ }).click();
  await expect(page.getByRole('heading', { name: 'ข้อมูลผู้ออกเอกสาร', level: 2 })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('ขั้นที่ 3 จาก 3 · ตรวจแล้วบันทึก')).toBeVisible();
  // Someone else issues this one (owner, 2026-11-22): typed for this document alone.
  await page.getByRole('button', { name: /ผู้ออกเอกสาร/ }).click();
  await issuerSheet.getByRole('button', { name: 'แก้ไขสำหรับใบนี้' }).click();
  await expect(issuerSheet.locator('#dp-doc-issuer-name')).toHaveValue('สตูดิโอกระรอก');
  // Typed key by key, the way a phone keyboard does: the field keeps focus (owner, 2026-11-28: the keyboard closed after
  // one letter because the sheet moved focus to its title on every render).
  const nameField = issuerSheet.locator('#dp-doc-issuer-name');
  await nameField.fill('');
  await nameField.pressSequentially('คุณสมชาย ใจดี');
  await expect(nameField).toBeFocused();
  await expect(nameField).toHaveValue('คุณสมชาย ใจดี');
  const taxField = issuerSheet.locator('#dp-doc-issuer-tax');
  await taxField.fill('');
  await taxField.click();
  await page.keyboard.type('3100500000001');
  await expect(taxField).toBeFocused();
  await expect(taxField).toHaveValue('3100500000001');
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-issuer-this-doc');
  await issuerSheet.getByRole('button', { name: 'เสร็จ' }).click();
  await expect(page.getByRole('button', { name: /ผู้ออกเอกสาร/ })).toContainText('คุณสมชาย ใจดี · เฉพาะใบนี้');
  await expect(page.getByText('ขั้นที่ 3 จาก 3 · ตรวจแล้วบันทึก')).toBeVisible();
  await expect(page.locator('.dp-review')).toContainText('฿20,800');
  await page.getByRole('button', { name: /ดูหน้า A4 ก่อนบันทึก/ }).click();
  await expect(page.getByTestId('document-fullscreen')).toBeVisible();
  await page.getByRole('button', { name: 'กลับไปแก้ไข' }).click();
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-form-3');
  await page.getByRole('button', { name: 'บันทึกใบเสนอราคา' }).click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => saved.some(change => change.table === 'cashflow_invoices' && (change.data?.client as { name?: string } | undefined)?.name === 'ร้านกาแฟดอยช้าง')).toBe(true);
  const created = saved.find(change => change.table === 'cashflow_invoices' && (change.data?.client as { name?: string } | undefined)?.name === 'ร้านกาแฟดอยช้าง')!;
  expect(created.data).toMatchObject({ documentType: 'quotation', vatRate: 7, whtRate: 3, items: [expect.objectContaining({ description: 'ถ่ายรีวิวเมนูใหม่', quantity: 2, price: 10000 })] });
  expect(created.data).toMatchObject({ issuerCustom: true, issuer: { name: 'คุณสมชาย ใจดี', taxId: '3100500000001' } });
  expect((created.data?.issuer as { signatureUrl?: string }).signatureUrl).toBeUndefined();
  // The saved quotation opens on its own page; back lands on the list with it.
  expect(await screen(page)).toBe('document');
  await expect(page.locator('.dp-summary')).toContainText('฿20,800');
  await page.goBack();
  await expect.poll(() => screen(page)).toBe('list');
  await expect(page.locator('.dp-docrow')).toHaveCount(4);
});

test('phones: issue an invoice from a quotation, linked to it', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await page.getByRole('button', { name: /เปิด QT-2026-010/ }).click();
  await page.locator('.dp-bar').getByRole('button', { name: 'ออกต่อ' }).click();
  await page.getByRole('dialog', { name: 'ออกต่อจาก QT-2026-010' }).getByRole('button', { name: 'ออกต่อเป็นใบแจ้งหนี้' }).click();
  await expect(page.getByRole('heading', { name: 'ใบแจ้งหนี้ใหม่', level: 2 })).toBeVisible();
  await expect(page.locator('.dp-linkbox')).toContainText('QT-2026-010');
  await expect(page.locator('#dp-client-name')).toHaveValue('ร้านกาแฟดอยช้าง');
  await page.getByRole('button', { name: /ถัดไป: รายการ/ }).click();
  await page.getByRole('button', { name: 'ถัดไป', exact: true }).click();
  await page.getByRole('button', { name: 'บันทึกใบแจ้งหนี้' }).click();
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => saved.find(change => change.table === 'cashflow_invoices' && change.data?.documentType === 'invoice')?.data?.linkedFromId).toBe('d0000002-0000-4000-8000-000000000002');
  // The new invoice opens on its own page, linked back to the quotation; back goes to the list.
  expect(await screen(page)).toBe('document');
  await expect(page.getByRole('heading', { name: /INV-/, level: 2 })).toBeVisible();
  await expect(page.locator('section[aria-label="เอกสารที่ลิงก์กัน"]')).toContainText('QT-2026-010');
  await page.goBack();
  await expect.poll(() => screen(page)).toBe('list');
});

test('phones: ⋯ on a document duplicates or deletes it', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await page.getByRole('button', { name: /เปิด QT-2026-009/ }).click();
  await page.getByRole('button', { name: 'ตัวเลือกเพิ่มเติมของ QT-2026-009' }).click();
  await page.getByRole('dialog', { name: 'QT-2026-009' }).getByRole('button', { name: /ลบเอกสาร/ }).click();
  await expect(dialog(page)).toContainText('ยืนยันการลบบิล');
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => screen(page)).toBe('list');
  await expect(page.locator('.dp-docrow')).toHaveCount(2);
  await expect.poll(() => saved.some(change => change.table === 'cashflow_invoices' && change.op === 'delete' && change.id === 'd0000003-0000-4000-8000-000000000003')).toBe(true);
});

// Many at once (owner, 2026-12-05: "กดแช่แล้วก็สามารถเลือกหรือไล่ลบเยอะๆได้ ... มันต้องมาลบทีละอัน มันเหนื่อย").
const hold = async (page: Page, name: RegExp) => {
  const box = (await page.getByRole('button', { name }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
};
test('phones: holding a document starts choosing; taps pick more; one confirm deletes them all', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await expect(page.locator('.dp-docrow')).toHaveCount(3);
  await hold(page, /QT-2026-009/);
  // Held, not opened: still the list, now choosing with that one picked.
  expect(await screen(page)).toBe('list');
  const bar = page.getByRole('toolbar', { name: 'เลือกเอกสาร' });
  await expect(bar).toContainText('เลือกแล้ว 1 ใบ');
  await page.getByRole('button', { name: /เลือก QT-2026-010/ }).click();
  await expect(bar).toContainText('เลือกแล้ว 2 ใบ');
  await expect(page.getByRole('button', { name: /เลือก QT-2026-010/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await noSideScroll(page)).toBe(true);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-choose-phone');
  // A tap on a picked one unpicks it, and back.
  await page.getByRole('button', { name: /เลือก QT-2026-010/ }).click();
  await expect(bar).toContainText('เลือกแล้ว 1 ใบ');
  await page.getByRole('button', { name: /เลือก QT-2026-010/ }).click();
  await bar.getByRole('button', { name: 'ลบ' }).click();
  await expect(dialog(page)).toContainText('ลบเอกสาร 2 ใบ?');
  await dialog(page).getByRole('button').last().click();
  await expect(page.locator('.dp-docrow')).toHaveCount(1);
  await expect(bar).toHaveCount(0);
  await expect.poll(() => saved.filter(change => change.table === 'cashflow_invoices' && change.op === 'delete').map(change => change.id).sort())
    .toEqual(['d0000002-0000-4000-8000-000000000002', 'd0000003-0000-4000-8000-000000000003']);
});

test('phones: เลือก starts choosing too, เลือกทั้งหมด picks every one shown, and X stops without deleting', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation', { width: 320 });
  await page.getByRole('button', { name: 'เลือก', exact: true }).click();
  const bar = page.getByRole('toolbar', { name: 'เลือกเอกสาร' });
  await expect(bar).toContainText('แตะเอกสารเพื่อเลือก');
  await expect(bar.getByRole('button', { name: 'ลบ' })).toBeDisabled();
  await bar.getByRole('button', { name: 'เลือกทั้งหมด' }).click();
  await expect(bar).toContainText('เลือกแล้ว 3 ใบ');
  await expect(bar.getByRole('button', { name: 'ไม่เลือกเลย' })).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-choose-phone-320');
  await bar.getByRole('button', { name: 'เลิกเลือก' }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.dp-docrow')).toHaveCount(3);
  // Back to normal: a tap opens the document.
  await page.getByRole('button', { name: /เปิด QT-2026-009/ }).click();
  await expect.poll(() => screen(page)).toBe('document');
  expect(saved.some(change => change.op === 'delete')).toBe(false);
});

test('phones: ข้อมูลผู้ออกเอกสาร is edited inside เอกสาร and saved as the business profile', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await page.getByTestId('issuer-row').click();
  expect(await screen(page)).toBe('issuer');
  await expect(page.getByRole('heading', { name: 'ข้อมูลผู้ออกเอกสาร', level: 2 })).toBeVisible();
  await expect(page.locator('.ksm-nav')).toBeHidden();
  await expect(page.locator('#dp-biz-name')).toHaveValue('สตูดิโอกระรอก');
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-issuer');
  await page.locator('#dp-biz-name').fill('สตูดิโอกระรอกน้อย');
  await page.locator('#dp-biz-account').fill('987-6-54321-0');
  // The bank opens as a sheet with the whole list to scroll (it was cut off by its card, 2026-11-03).
  await page.getByRole('button', { name: /^ธนาคาร:/ }).click();
  const banks = page.getByRole('dialog', { name: 'เลือกธนาคาร' });
  await expect(banks.getByRole('option')).not.toHaveCount(0);
  expect(await banks.getByRole('option').count()).toBeGreaterThan(8);
  await shot(page, 'docs-banks');
  await expect(banks.getByRole('option', { name: /ธนาคารกสิกรไทย/ })).toHaveAttribute('aria-selected', 'true');
  await banks.getByPlaceholder('ค้นหาธนาคาร').fill('กรุงเทพ');
  await banks.getByRole('option', { name: /ธนาคารกรุงเทพ/ }).click();
  await expect(banks).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^ธนาคาร:/ })).toContainText('ธนาคารกรุงเทพ');
  await page.getByRole('button', { name: /โลโก้ธุรกิจ/ }).click();
  await expect(page.getByRole('dialog', { name: 'โลโก้ธุรกิจ' })).toContainText('อัปโหลดโลโก้');
  await page.getByRole('dialog', { name: 'โลโก้ธุรกิจ' }).getByRole('button', { name: 'เสร็จ' }).click();
  // The colour is picked above a document's picture now, not here (owner, 2026-11-22).
  await expect(page.getByRole('button', { name: /สีเอกสาร/ })).toHaveCount(0);
  await page.locator('.dp-bar').getByRole('button', { name: 'บันทึก' }).click();
  await expect(dialog(page)).toContainText('บันทึกโปรไฟล์ธุรกิจแล้ว');
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ name: 'สตูดิโอกระรอกน้อย', bankName: 'ธนาคารกรุงเทพ', bankAccount: '987-6-54321-0', taxId: '0105555555555' });
  await expect.poll(() => screen(page)).toBe('list');
  await expect(page.getByTestId('issuer-row')).toContainText('สตูดิโอกระรอกน้อย');
});

test('phones: คลังเอกสาร has one add button, four kind tiles that filter, and the year and ZIP behind ⋯', async ({ page }) => {
  await open(page, '/vault');
  await expect(page.getByRole('heading', { name: 'คลังเอกสาร', level: 2 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'เพิ่มไฟล์' })).toBeVisible();
  const tiles = page.getByRole('group', { name: 'ประเภทไฟล์ที่จัดเก็บ' }).getByRole('button');
  await expect(tiles).toHaveCount(4);
  await expect(page.locator('.dp-filerow')).toHaveCount(2);
  await tiles.filter({ hasText: 'สัญญา / PO' }).click();
  await expect(tiles.filter({ hasText: 'สัญญา / PO' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.dp-filerow')).toHaveCount(1);
  await expect(page.locator('.dp-filerow')).toContainText('สัญญาจ้าง_สยามบิวตี้.pdf');
  expect(await noSideScroll(page)).toBe(true);
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-vault');
  await page.getByRole('button', { name: 'เครื่องมือคลังเอกสาร' }).click();
  const tools = page.getByRole('dialog', { name: 'เครื่องมือคลังเอกสาร' });
  await expect(tools.getByRole('radio', { name: 'ทุกปีที่อัปโหลด' })).toHaveAttribute('aria-checked', 'true');
  await expect(tools.getByRole('button', { name: /ดาวน์โหลดไฟล์ที่แสดง \(1\)/ })).toBeVisible();
  await tools.getByRole('button', { name: /ติดตามใบ 50 ทวิ/ }).click();
  await expect(page).toHaveURL(/\/wht50/);
});

// Owner, 2026-12-07 "ข้างบนมันบังตัวเลข": the header ends before a page's first block, on every page with it; since the same
// day the header ends in a solid rounded edge again, with no soft fade under it.
for (const path of ['/wht50', '/vault', '/invoice', '/receivables', '/calendar']) test(`phones: the header never lies over the first block (${path})`, async ({ page }) => {
  await open(page, path);
  await expect(page.locator('.ksm-toolhero .ksm-hero-backdrop')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const backdrop = document.querySelector('.ksm-toolhero .ksm-hero-backdrop')!;
    if (getComputedStyle(backdrop, '::after').content !== 'none') return -999;
    const edge = backdrop.getBoundingClientRect().bottom;
    let next = document.querySelector('.ksm-toolhero')!.nextElementSibling;
    while (next && next.getBoundingClientRect().height < 4) next = next.nextElementSibling;
    return Math.round(next!.getBoundingClientRect().top - edge);
  })).toBeGreaterThanOrEqual(0);
});

test('phones: ติดตามใบ 50 ทวิ shows one summary with a bar, a three-part switch and an attach button per job', async ({ page }) => {
  // The page opens on this year, and the sample jobs were paid in October 2026.
  await page.clock.setFixedTime(new Date('2026-11-21T10:00:00+07:00'));
  await open(page, '/wht50');
  await expect(page.getByRole('heading', { name: 'ติดตามใบ 50 ทวิ', level: 2 })).toBeVisible();
  await expect(page.getByTestId('wht-total')).toHaveText('฿1,350');
  await expect(page.getByTestId('wht-have')).toHaveText('฿750');
  await expect(page.getByTestId('wht-waiting')).toHaveText('฿600');
  await expect(page.locator('.dp-whtbar > span')).toHaveCount(2);
  await expect(page.getByRole('tablist', { name: 'สถานะใบ 50 ทวิ' }).getByRole('tab')).toHaveText([/ยังรอ\s*2/, /ได้รับแล้ว\s*1/, /ทั้งหมด\s*3/]);
  await expect(page.locator('.dp-whtrow')).toHaveCount(2);
  await expect(page.locator('.dp-whtrow').first().getByRole('button', { name: /แนบใบ 50 ทวิ/ })).toBeVisible();
  await page.getByRole('button', { name: 'ภาษีที่ถูกหักใช้ทำอะไร' }).click();
  await expect(page.getByRole('dialog', { name: 'ภาษีที่ถูกหักใช้ทำอะไร' })).toContainText('ใบ 50 ทวิ');
  await page.getByRole('dialog', { name: 'ภาษีที่ถูกหักใช้ทำอะไร' }).getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
  expect(await noSideScroll(page)).toBe(true);
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-wht50');
});

test('phones in dark mode: the document page reads', async ({ page }) => {
  await open(page, '/invoice?type=quotation', { dark: true });
  await page.getByRole('button', { name: /เปิด QT-2026-011/ }).click();
  await expect(page.locator('.dp-summary')).toContainText('฿15,600');
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-document-dark');
});

test('computers: the documents page keeps its layout and edits ข้อมูลผู้ออกเอกสาร in a dialog on the page', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation', { width: 1280, height: 820 });
  await expect(page.locator('.dp')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'เอกสาร', level: 1 })).toBeVisible();
  // Edited on the documents page itself (owner, 2026-11-22): a dialog, and saving stays on เอกสาร.
  await page.getByTestId('issuer-button').click();
  const dialog = page.getByTestId('issuer-dialog');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/invoice/);
  await expect(dialog.locator('#issuer-dialog-name')).toHaveValue('สตูดิโอกระรอก');
  await dialog.locator('#issuer-dialog-name').fill('สตูดิโอกระรอกน้อย');
  // The header preview follows: the name, then a logo placed on the right.
  const preview = dialog.getByTestId('issuer-dialog-preview');
  await expect(preview).toContainText('สตูดิโอกระรอกน้อย');
  await dialog.locator('input[type="file"]').first().setInputFiles('tests/e2e/fixtures/logo-two-colors.png');
  await expect(preview.locator('img.da4-logo')).toBeVisible();
  await dialog.getByRole('group', { name: 'ตำแหน่งโลโก้' }).getByRole('button', { name: 'ขวา' }).click();
  await expect(preview.locator('.da4-top')).toHaveClass(/pos-right/);
  await page.waitForTimeout(400);
  const dialogText = await dialog.innerText();
  const previewText = await preview.innerText();
  expect((await textOverlapIssues(page)).filter(issue => dialogText.includes(issue.a ?? '') && dialogText.includes(issue.b ?? '')
    && !previewText.includes(issue.a ?? '') && !previewText.includes(issue.b ?? ''))).toEqual([]);
  await shot(page, 'docs-issuer-dialog-computer');
  // The bank list with logos, as in Settings; no colour picker here (the row above the preview does that).
  await expect(dialog.getByRole('radiogroup', { name: 'สีเอกสาร' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'ธนาคาร', exact: true }).click();
  await page.waitForTimeout(500);
  await expect(dialog.getByRole('option', { name: /ธนาคารกสิกรไทย/ })).toBeInViewport();
  await shot(page, 'docs-issuer-dialog-banks');
  await dialog.getByRole('option', { name: /ธนาคารกรุงเทพ/ }).click();
  await expect(dialog.getByRole('button', { name: 'ธนาคาร', exact: true })).toContainText('ธนาคารกรุงเทพ');
  await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/invoice/);
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ name: 'สตูดิโอกระรอกน้อย', bankName: 'ธนาคารกรุงเทพ' });
});

test('computers: the colour row above the preview recolours the document and saves the profile', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation', { width: 1440, height: 900 });
  await page.locator('[data-testid="document-view"]').first().waitFor();
  const row = page.getByTestId('document-view').getByRole('radiogroup', { name: 'สีเอกสาร' });
  await expect(row.getByRole('radio', { name: 'ส้ม' })).toHaveAttribute('aria-checked', 'true');
  await row.getByRole('radio', { name: 'น้ำเงิน' }).click();
  await expect(page.getByTestId('document-view').locator('.da4-titlebox h1').first()).toHaveCSS('color', 'rgb(31, 63, 115)');
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ docColor: 'navy' });
  await page.waitForTimeout(400);
  // Only the new row is checked: the scaled A4 preview's own small labels sit close by design.
  const rowText = await row.innerText();
  expect((await textOverlapIssues(page)).filter(issue => rowText.includes(issue.a ?? '') || rowText.includes(issue.b ?? ''))).toEqual([]);
  await shot(page, 'docs-color-row-computer');
});

test('computers: แก้ไขสำหรับใบนี้ types another issuer for one document; the business profile stays', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation', { width: 1280, height: 820 });
  await page.getByRole('button', { name: 'ออกเอกสารใหม่' }).first().click();
  await page.getByRole('menuitem', { name: 'ใบเสนอราคา' }).click();
  const section = page.getByTestId('doc-issuer');
  await expect(section).toContainText('สตูดิโอกระรอก · ใช้ข้อมูลตั้งต้นจากโปรไฟล์ธุรกิจ');
  await section.getByRole('button', { name: 'แก้ไขสำหรับใบนี้' }).click();
  await page.locator('#doc-issuer-name').fill('คุณสมชาย ใจดี');
  await page.locator('#doc-issuer-account').fill('111-2-33333-4');
  // The bank comes from the list with logos, as on phones (owner, 2026-11-28), not typed.
  await section.getByRole('button', { name: 'ธนาคาร', exact: true }).click();
  const banks = section.getByRole('listbox', { name: 'ธนาคาร' });
  await expect(banks.getByRole('option', { name: /ธนาคารกรุงไทย/ })).toBeVisible();
  await shot(page, 'docs-issuer-bank-list-computer');
  await banks.getByRole('option', { name: /ธนาคารกรุงไทย/ }).click();
  await expect(section.getByRole('button', { name: 'ธนาคาร', exact: true })).toContainText('ธนาคารกรุงไทย');
  await page.locator('#client-name').fill('ร้านกาแฟดอยช้าง');
  await section.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  // Only the new section is checked: the long form scrolls under its sticky save bar, and the scaled A4 preview is tiny.
  const sectionText = await section.innerText();
  expect((await textOverlapIssues(page)).filter(issue => sectionText.includes(issue.a ?? '') && sectionText.includes(issue.b ?? ''))).toEqual([]);
  await shot(page, 'docs-issuer-this-doc-computer');
  await page.getByRole('button', { name: /บันทึกและสร้างเอกสาร/ }).click();
  await expect.poll(() => saved.some(change => change.table === 'cashflow_invoices' && (change.data?.client as { name?: string } | undefined)?.name === 'ร้านกาแฟดอยช้าง')).toBe(true);
  const created = saved.find(change => change.table === 'cashflow_invoices' && (change.data?.client as { name?: string } | undefined)?.name === 'ร้านกาแฟดอยช้าง')!;
  expect(created.data).toMatchObject({ issuerCustom: true, issuer: { name: 'คุณสมชาย ใจดี', bankName: 'ธนาคารกรุงไทย', bankAccount: '111-2-33333-4' } });
  expect(saved.some(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')).toBe(false);
});

// The 12-second refresh (owner, 2026-11-22: "แก้ไขในตั้งค่า ... บันทึกไม่สำเร็จ"): the light read has no documents and no
// issuer profile, and it used to wipe what the next save compares against, so every save sent them as new. Here the
// mock answers like the real server, the refresh runs, and the saves after it still carry each record's version.
test('phones: after the live refresh, deleting a document and saving the business profile send their versions', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-21T10:00:00+07:00') });
  await page.addInitScript(() => localStorage.setItem('krarok.liveRefresh', 'on'));
  await open(page, '/invoice?type=quotation');
  const sent: { table: string; id: string; op: string; version: number | null }[] = [];
  let lightReads = 0;
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') { sent.push(...((route.request().postDataJSON() as { changes: typeof sent }).changes || [])); return route.fulfill({ json: { ok: true, versions } }); }
    if (!route.request().url().includes('includeInvoices=0')) return route.fallback();
    lightReads += 1;
    const { invoices: _invoices, issuer_profile: _issuer, ...light } = snapshot as Record<string, unknown>;
    const { cashflow_invoices: _versions, ...lightVersions } = versions as Record<string, any>;
    const { issuer_profile: _issuerVersion, ...documents } = lightVersions.cashflow_documents;
    return route.fulfill({ json: { snapshot: light, versions: { ...lightVersions, cashflow_documents: documents }, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  await expect(page.locator('.dp-docrow')).toHaveCount(3);
  await page.clock.runFor(40_000);
  await expect.poll(() => lightReads).toBeGreaterThan(0);
  // A document: deleted with its version, and no other document is sent as new.
  await page.getByRole('button', { name: /เปิด QT-2026-009/ }).click();
  await page.getByRole('button', { name: 'ตัวเลือกเพิ่มเติมของ QT-2026-009' }).click();
  await page.getByRole('dialog', { name: 'QT-2026-009' }).getByRole('button', { name: /ลบเอกสาร/ }).click();
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => sent.find(change => change.op === 'delete' && change.id === 'd0000003-0000-4000-8000-000000000003')?.version).toBe(1);
  expect(sent.filter(change => change.table === 'cashflow_invoices' && change.op === 'set')).toEqual([]);
  // The business profile: saved over version 1, not as a new record.
  await expect.poll(() => screen(page)).toBe('list');
  await page.getByTestId('issuer-row').click();
  await page.locator('#dp-biz-name').fill('สตูดิโอกระรอกน้อย');
  await page.locator('.dp-bar').getByRole('button', { name: 'บันทึก' }).click();
  await expect.poll(() => sent.find(change => change.id === 'issuer_profile')?.version).toBe(1);
});

// Up and down only (owner, 2026-11-22): the job sheet's form never scrolls sideways, even with a row wider than it.
test('phones: the add-job sheet scrolls up and down only', async ({ page }) => {
  await open(page, '/');
  await page.locator('.ksm-nav-add').click();
  await page.locator('.ksm-jobmore summary').click();
  const form = page.locator('.ksm-jobform-scroll');
  await expect(form).toHaveCSS('overflow-x', 'hidden');
  // A row made too wide on purpose, as a wider font on an iPhone can make one: the form still cannot be moved sideways.
  await form.evaluate(node => { const wide = document.createElement('div'); wide.style.width = '700px'; wide.style.height = '4px'; node.append(wide); node.scrollLeft = 200; });
  expect(await form.evaluate(node => node.scrollLeft)).toBe(0);
  expect(await noSideScroll(page)).toBe(true);
});

// Owner, 2026-11-22: pushing the job form further up opens สถานะและรายละเอียดเพิ่มเติม without a tap; a tap still works.
test('phones: scrolling the add-job form up opens its status and details by itself', async ({ page }) => {
  await open(page, '/');
  await page.locator('.ksm-nav-add').click();
  const more = page.locator('.ksm-jobmore');
  await expect(more).not.toHaveAttribute('open', '');
  const form = page.locator('.ksm-jobform-scroll');
  const box = (await form.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // It opens for a push at the form's end. The form still has a little to scroll, and whether one push from the top is heard before or after the
  // browser has moved the form is chance (GitHub, 2026-12-24), so the form is at its end first, and that alone opens nothing.
  await form.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(more).not.toHaveAttribute('open', '');
  await page.mouse.wheel(0, 300);
  await expect(more).toHaveAttribute('open', '');
  await expect(page.getByRole('tablist', { name: 'หมวดรายละเอียดของงาน' })).toBeInViewport();
  await page.waitForTimeout(500);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'job-form-scroll-opens-details');
  // Closing it by a tap keeps it closed until the form is pushed up again.
  await page.locator('.ksm-jobmore summary').click();
  await expect(more).not.toHaveAttribute('open', '');
});

// Owner, 2026-11-22 ("ทำในมือถือด้วย"): the colours above a document's picture on phones recolour it and save the profile.
test('phones: the colour row above the document picture recolours it and saves the profile', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await page.getByRole('button', { name: /เปิด QT-2026-009/ }).click();
  const row = page.locator('.dp-colorrow').getByRole('radiogroup', { name: 'สีเอกสาร' });
  await expect(row.getByRole('radio', { name: 'ส้ม' })).toHaveAttribute('aria-checked', 'true');
  const size = await row.getByRole('radio', { name: 'เขียว', exact: true }).boundingBox();
  expect(size!.width).toBeGreaterThanOrEqual(30);
  await row.getByRole('radio', { name: 'เขียว', exact: true }).click();
  await expect(page.getByTestId('document-view').locator('.da4-titlebox h1').first()).toHaveCSS('color', 'rgb(47, 107, 59)');
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ docColor: 'green' });
  expect(await noSideScroll(page)).toBe(true);
  await page.waitForTimeout(400);
  const rowText = await row.innerText();
  expect((await textOverlapIssues(page)).filter(issue => rowText.includes(issue.a ?? '') || rowText.includes(issue.b ?? ''))).toEqual([]);
  await shot(page, 'docs-color-row-phone');
});

// ลิงก์ให้ลูกค้ายืนยันใบเสนอราคา (owner, 2026-11-22). The owner makes the link on a quotation; the client opens it,
// types a name, signs, ticks and confirms; the quotation then shows who confirmed, and the signature sits on the paper.
for (const device of [{ name: 'computer', width: 1440, height: 900, path: '/invoice?type=quotation', open: async (_page: Page) => {} },
  { name: 'phone', width: 390, height: 844, path: '/invoice?type=quotation', open: async (page: Page) => { await page.getByRole('button', { name: /เปิด QT-2026-011/ }).click(); } }]) {
  test(`${device.name}: แชร์ให้ลูกค้า on a quotation offers the confirmation link and copies it and notes that it was sent`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const saved = await open(page, device.path, { width: device.width, height: device.height });
    await device.open(page);
    await expect(page.getByTestId('quote-approval-status')).toHaveCount(0);
    // Inside แชร์ให้ลูกค้า, first among the ways to share (owner, 2026-11-22).
    await page.getByRole('button', { name: 'แชร์ให้ลูกค้า' }).first().click();
    await shot(page, `quote-share-menu-${device.name}`);
    await page.getByRole(device.name === 'phone' ? 'button' : 'menuitem', { name: /ลิงก์ให้ลูกค้าเซ็นยืนยัน/ }).click();
    await expect(dialog(page)).toContainText('คัดลอกลิงก์แล้ว');
    // A short link (owner, 2026-11-22): krarok.com/q/ and twelve letters and digits, the code kept on the quotation.
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/\/q\/[A-Za-z0-9]{12}$/);
    const change = saved.find(item => item.table === 'cashflow_invoices' && item.id === 'd0000001-0000-4000-8000-000000000001' && typeof item.data?.approvalRequestedAt === 'string');
    expect(change).toBeTruthy();
    expect((change!.data as { approvalLink?: { code?: string } }).approvalLink?.code).toBe(copied.split('/q/')[1]);
    await dialog(page).getByRole('button').last().click();
    await expect(page.getByTestId('quote-approval-status').first()).toContainText('รอลูกค้ายืนยัน');
    await page.waitForTimeout(400);
    await shot(page, `quote-link-${device.name}`);
  });
}

for (const device of [{ name: 'phone', width: 390, height: 844 }, { name: 'computer', width: 1280, height: 860 }]) {
  test(`the client confirms a quotation from its link (${device.name})`, async ({ page }) => {
    const quotation = invoices[1];
    let accepted: Record<string, unknown> | null = null;
    await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
    await page.route('**/api/**', route => route.fulfill({ json: {} }));
    await page.route('**/api/auth*', route => route.fulfill({ status: 401, json: { error: 'no session' } }));
    await page.route('**/api/quote-approval*', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { invoice: quotation, approval: null } });
      accepted = route.request().postDataJSON();
      return route.fulfill({ json: { ok: true, approval: { status: 'accepted', name: 'คุณมานี ใจดี บริษัท ตัวอย่างชื่อยาวมากเป็นพิเศษสำหรับทดสอบการขึ้นบรรทัดใหม่ จำกัด', signatureUrl: (accepted as { signature: string }).signature, at: '2026-11-22T05:30:00.000Z', revision: 'x' } } });
    });
    await page.setViewportSize({ width: device.width, height: device.height });
    await page.goto('/q/tok_example_000000000000000000000000.sig');
    await expect(page.getByRole('heading', { name: 'QT-2026-011' })).toBeVisible();
    await expect(page.getByText('ใบเสนอราคาจาก สตูดิโอกระรอก')).toBeVisible();
    // Confirming without a name, a signature or the tick says what is missing.
    await page.getByRole('button', { name: 'ยืนยันใบเสนอราคา' }).click();
    await expect(page.getByRole('alert')).toContainText('กรุณาพิมพ์ชื่อผู้อนุมัติ');
    await page.getByLabel('ชื่อผู้อนุมัติ').fill('คุณมานี ใจดี');
    await expect(page.getByRole('alert')).toHaveCount(0);
    const pad = page.getByLabel('ช่องเซ็นชื่อ');
    await pad.scrollIntoViewIfNeeded();
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 90); await page.mouse.down();
    for (const [dx, dy] of [[60, -30], [110, 20], [170, -25], [230, 15]]) await page.mouse.move(box.x + dx, box.y + 90 + dy, { steps: 6 });
    await page.mouse.up();
    await page.getByRole('checkbox').check();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await shot(page, `quote-client-${device.name}`);
    await page.getByRole('button', { name: 'ยืนยันใบเสนอราคา' }).click();
    await expect(page.getByRole('status')).toContainText('ยืนยันแล้ว');
    await expect(page.getByRole('status')).toContainText('โดย คุณมานี ใจดี');
    // A long name wraps inside its box (2026-11-22: it ran past the edge).
    const fits = await page.getByRole('status').evaluate(node => node.scrollWidth <= node.clientWidth + 1);
    expect(fits).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    expect(accepted).toMatchObject({ action: 'accept', token: 'tok_example_000000000000000000000000.sig', name: 'คุณมานี ใจดี', agree: true });
    expect(String((accepted as unknown as { signature: string }).signature)).toMatch(/^data:image\/png;base64,/);
    await expect(page.getByRole('button', { name: 'ยืนยันใบเสนอราคา' })).toHaveCount(0);
    await shot(page, `quote-client-done-${device.name}`);
  });
}

test('the client page says plainly when a link no longer works', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/quote-approval*', route => route.fulfill({ status: 410, json: { error: 'ลิงก์นี้ใช้ไม่ได้แล้ว อาจหมดอายุหรือใบเสนอราคาถูกแก้ไข กรุณาขอลิงก์ใหม่จากผู้ออกเอกสาร' } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/q/old_link_000000000000000000000000.sig');
  await expect(page.getByRole('alert')).toContainText('ลิงก์นี้ใช้ไม่ได้แล้ว');
});


// Every document has a link (owner, 2026-11-22): an invoice is acknowledged (a signature optional), a receipt or tax
// invoice is only viewed; every client page downloads the PDF.
async function clientPage(page: Page, invoice: Record<string, unknown>, approvalName = 'ฝ่ายบัญชี บริษัท สยามบิวตี้') {
  let accepted: Record<string, unknown> | null = null;
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/quote-approval*', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { invoice, approval: null, watermark: false } });
    accepted = route.request().postDataJSON();
    return route.fulfill({ json: { ok: true, approval: { status: 'accepted', name: approvalName, at: '2026-11-22T05:30:00.000Z', revision: 'x' } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/q/AbCdEfGhJk23');
  return () => accepted;
}

test('the client acknowledges an invoice from its link, without a signature, and downloads it', async ({ page }) => {
  const sent = await clientPage(page, invoices[0]);
  await expect(page.getByText('ใบแจ้งหนี้จาก สตูดิโอกระรอก')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'รับทราบใบแจ้งหนี้' })).toBeVisible();
  // A bill carries the issuer's signature only (owner, 2026-12-11): no pad on the link, no client boxes on the paper.
  await expect(page.locator('.qa-form canvas')).toHaveCount(0);
  await expect(page.locator('.qa-form').getByText('ลายเซ็น')).toHaveCount(0);
  await expect(page.locator('.qa-paper .da4-sig')).toContainText('ผู้ออกเอกสาร (ผู้ขาย)');
  await expect(page.locator('.qa-paper .da4-sig')).not.toContainText('(ลูกค้า)');
  if (process.env.SHOT_DIR) await page.locator('.qa-paper .da4-sig').screenshot({ path: `${process.env.SHOT_DIR}/sign-row-invoice.png` });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ดาวน์โหลด PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/INV-2026-006.*\.pdf$/);
  await page.getByLabel('ชื่อผู้รับเอกสาร').fill('ฝ่ายบัญชี บริษัท สยามบิวตี้');
  await page.getByRole('checkbox').check();
  await shot(page, 'doc-link-invoice');
  await page.getByRole('button', { name: 'รับทราบใบแจ้งหนี้' }).click();
  await expect(page.getByRole('status')).toContainText('รับทราบแล้ว');
  expect(sent()).toMatchObject({ action: 'accept', token: 'AbCdEfGhJk23', name: 'ฝ่ายบัญชี บริษัท สยามบิวตี้', agree: true });
  expect((sent() as unknown as { signature?: string }).signature).toBeUndefined();
});

test('a receipt link is view and download only', async ({ page }) => {
  await clientPage(page, { ...invoices[0], documentType: 'receipt', documentNo: 'REC-2026-003' });
  await expect(page.getByText('ใบเสร็จรับเงินจาก สตูดิโอกระรอก')).toBeVisible();
  await expect(page.getByText('สำเนาเอกสารสำหรับเก็บไว้')).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ดาวน์โหลด PDF' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await shot(page, 'doc-link-receipt');
});

test('phones: an invoice offers a link to acknowledge the bill in แชร์ให้ลูกค้า', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/invoice?type=invoice');
  await page.getByRole('button', { name: /เปิด INV-2026-006/ }).click();
  await page.getByRole('button', { name: 'แชร์ให้ลูกค้า' }).first().click();
  await page.getByRole('button', { name: /ลิงก์ให้ลูกค้ารับทราบบิล/ }).click();
  await expect(dialog(page)).toContainText('คัดลอกลิงก์แล้ว');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/q\/[A-Za-z0-9]{12}$/);
  await dialog(page).getByRole('button').last().click();
  await expect(page.getByTestId('quote-approval-status').first()).toContainText('รอลูกค้ารับทราบ');
});

// The squirrel tells good news from bad at a glance (owner, 2026-11-23): a green tick sign when something worked, the red
// cross sign when it did not or something is missing; computers and phones alike.
const sign = (page: Page) => page.locator('[role="dialog"] svg circle[fill="#3E9B5A"], [role="dialog"] svg circle[fill="#E95454"]').first();
for (const device of [{ name: 'phone', width: 390, height: 844 }, { name: 'computer', width: 1280, height: 860 }]) {
  test(`${device.name}: dialogs hold a tick for good news and a cross for bad news`, async ({ page }) => {
    await open(page, '/invoice?type=quotation', { width: device.width, height: device.height });
    if (device.name === 'phone') {
      await page.getByTestId('issuer-row').click();
      await page.locator('.dp-bar').getByRole('button', { name: 'บันทึก' }).click();
    } else {
      await page.getByTestId('issuer-button').click();
      await page.getByTestId('issuer-dialog').getByRole('button', { name: 'บันทึก', exact: true }).click();
    }
    await expect(dialog(page)).toContainText('บันทึกสำเร็จ');
    await expect(sign(page)).toHaveAttribute('fill', '#3E9B5A');
    await page.waitForTimeout(300);
    await shot(page, `dialog-good-${device.name}`);
    await dialog(page).getByRole('button').last().click();
    await page.route('**/api/data*', route => route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'บริการไม่พร้อมใช้งาน กรุณาลองใหม่' } }) : route.fallback());
    if (device.name === 'phone') {
      await page.getByTestId('issuer-row').click();
      await page.locator('#dp-biz-name').fill('สตูดิโอกระรอกน้อย');
      await page.locator('.dp-bar').getByRole('button', { name: 'บันทึก' }).click();
    } else {
      await page.getByTestId('issuer-button').click();
      await page.locator('#issuer-dialog-name').fill('สตูดิโอกระรอกน้อย');
      await page.getByTestId('issuer-dialog').getByRole('button', { name: 'บันทึก', exact: true }).click();
    }
    await expect(dialog(page)).toContainText('บันทึกไม่สำเร็จ');
    await expect(sign(page)).toHaveAttribute('fill', '#E95454');
    await page.waitForTimeout(300);
    await shot(page, `dialog-bad-${device.name}`);
  });
}

// Owner, 2026-12-03: opened from LINE's ออกเอกสาร tile the page did not say where to press ("ทำแสงกระพริบไว้ตรงปุ่มออกเอกสาร").
test('phones: arriving from LINE\'s ออกเอกสาร tile, a light blinks on the ออกเอกสาร button until it is pressed', async ({ page }) => {
  await open(page, '/invoice?hint=new');
  const add = page.locator('.ksm-nav-add');
  await expect(add).toHaveClass(/is-hint/);
  expect(await add.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('ksm-add-hint');
  expect(await textOverlapIssues(page)).toEqual([]);
  await add.click();
  await expect(page.getByRole('dialog', { name: 'ออกเอกสารใหม่' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(add).not.toHaveClass(/is-hint/);
});

test('phones: an ordinary visit to เอกสาร has no blinking light', async ({ page }) => {
  await open(page, '/invoice?type=quotation');
  await expect(page.locator('.ksm-nav-add')).toBeVisible();
  await expect(page.locator('.ksm-nav-add')).not.toHaveClass(/is-hint/);
});

test('computers: เลือก shows a box on every document; ลบ N ใบ deletes the chosen ones after one confirm', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation', { width: 1280, height: 820 });
  await page.getByRole('button', { name: 'เลือก', exact: true }).click();
  await expect(page.getByText('คลิกเอกสารเพื่อเลือก')).toBeVisible();
  const rows = page.locator('li button[aria-pressed]');
  await expect(rows).toHaveCount(3);
  await rows.filter({ hasText: 'QT-2026-011' }).click();
  await rows.filter({ hasText: 'QT-2026-009' }).click();
  await expect(page.getByText('เลือกแล้ว 2 ใบ')).toBeVisible();
  await page.waitForTimeout(300);
  // Only the list and its bar (the A4 preview beside it is drawn small and is checked elsewhere).
  const listText = await rows.first().locator('xpath=ancestor::ul[1]/..').innerText();
  expect((await textOverlapIssues(page)).filter(issue => listText.includes(issue.a ?? '') && listText.includes(issue.b ?? ''))).toEqual([]);
  await shot(page, 'docs-choose-computer');
  await page.getByRole('button', { name: 'ลบ 2 ใบ' }).click();
  await expect(dialog(page)).toContainText('ลบเอกสาร 2 ใบ?');
  await dialog(page).getByRole('button').last().click();
  await expect(page.locator('li button[aria-pressed]')).toHaveCount(0);
  await expect.poll(() => saved.filter(change => change.table === 'cashflow_invoices' && change.op === 'delete').map(change => change.id).sort())
    .toEqual(['d0000001-0000-4000-8000-000000000001', 'd0000003-0000-4000-8000-000000000003']);
});

// คลังเอกสาร, many at once too (owner, 2026-12-05: "ทำหน้าคลังเอกสารให้เลือกลบหลายไฟล์ได้ด้วย").
const vaultDeletes = async (page: Page) => {
  const ids: string[] = [];
  await page.route('**/api/vault', route => {
    if (route.request().method() === 'POST') { const body = route.request().postDataJSON() as { action?: string; id?: string }; if (body.action === 'delete' && body.id) ids.push(body.id); return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { files } });
  });
  return ids;
};
for (const width of [390, 320]) {
  test(`${width}px phone: คลังเอกสาร — hold a file to choose, pick the rest, one confirm deletes them`, async ({ page }) => {
    await open(page, '/vault', { width });
    const deleted = await vaultDeletes(page);
    await expect(page.locator('.dp-filerow')).toHaveCount(2);
    await hold(page, /50ทวิ_LumiSkin/);
    const bar = page.getByRole('toolbar', { name: 'เลือกไฟล์' });
    await expect(bar).toContainText('เลือกแล้ว 1 ไฟล์');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /เลือก สัญญาจ้าง/ }).click();
    await expect(bar).toContainText('เลือกแล้ว 2 ไฟล์');
    expect(await noSideScroll(page)).toBe(true);
    await page.waitForTimeout(300);
    expect(await textOverlapIssues(page)).toEqual([]);
    await shot(page, `docs-vault-choose-${width}`);
    await bar.getByRole('button', { name: 'ลบ' }).click();
    await expect(dialog(page)).toContainText('ลบ 2 ไฟล์?');
    await dialog(page).getByRole('button').last().click();
    await expect(page.locator('.dp-filerow')).toHaveCount(0);
    await expect(bar).toHaveCount(0);
    expect(deleted.sort()).toEqual(files.map(file => file.id).sort());
  });
}

test('computers: คลังเอกสาร — เลือก puts a box on every file; ลบ N ไฟล์ deletes the chosen ones', async ({ page }) => {
  await open(page, '/vault', { width: 1280, height: 820 });
  const deleted = await vaultDeletes(page);
  await page.getByRole('button', { name: 'เลือก', exact: true }).click();
  await expect(page.getByText('คลิกไฟล์เพื่อเลือก')).toBeVisible();
  const rows = page.getByTestId('vault-page').locator('li button[aria-pressed]');
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasText: 'สัญญาจ้าง' }).click();
  await expect(page.getByText('เลือกแล้ว 1 ไฟล์')).toBeVisible();
  await expect(page.getByRole('button', { name: /ตัวเลือกของ/ })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'docs-vault-choose-computer');
  // One file: the usual one-file confirm.
  await page.getByRole('button', { name: 'ลบ 1 ไฟล์' }).click();
  await expect(dialog(page)).toContainText('ลบไฟล์นี้?');
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => deleted).toEqual(['f0000000-0000-4000-8000-000000000004']);
  await expect(page.getByTestId('vault-page').locator('li')).toHaveCount(1);
  await expect(page.getByText('คลิกไฟล์เพื่อเลือก')).toHaveCount(0);
});

// PromptPay QR on bills (owner, 2026-12-11: "เพิ่ม QR code ใส่ก็ดีนะ"). The business profile takes a PromptPay number; an
// invoice then carries a QR with its amount after tax withheld, on the paper and as its own card on the client's page.
const sampleMobile = '081-234-5678';
const billAmount = 15600; // 12,000 + 2 × 1,500, plus 7% VAT, less 3% withheld on 15,000

/** Reads a QR back into its text the way a camera would: the picture drawn on a canvas in a blank page, then jsQR. */
async function scanned(page: Page, picture: { svg?: Locator; png?: Buffer }): Promise<string | null> {
  const source = picture.svg
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await picture.svg.evaluate(node => new XMLSerializer().serializeToString(node)))
    : 'data:image/png;base64,' + picture.png!.toString('base64');
  const scratch = await page.context().newPage();
  try {
    await scratch.setContent('<!doctype html><body></body>');
    await scratch.addScriptTag({ path: 'node_modules/jsqr/dist/jsQR.js' });
    return await scratch.evaluate(async src => {
      const image = new Image(); image.src = src; await image.decode();
      const width = 520, height = Math.round(image.height * width / image.width), pad = 24;
      const canvas = document.createElement('canvas'); canvas.width = width + pad * 2; canvas.height = height + pad * 2;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, pad, pad, width, height);
      const read = (window as unknown as { jsQR: (data: Uint8ClampedArray, w: number, h: number) => { data: string } | null }).jsQR;
      return read(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
    }, source);
  } finally { await scratch.close(); }
}

test('phones: the business profile takes a PromptPay number, says whether it works, and saves it', async ({ page }) => {
  const saved = await open(page, '/invoice?type=quotation');
  await page.getByTestId('issuer-row').click();
  const field = page.locator('#dp-biz-promptpay');
  await field.scrollIntoViewIfNeeded();
  await field.fill('12345');
  await expect(page.getByRole('alert')).toContainText('ปฏิเสธ');
  await expect(page.getByRole('alert')).toContainText('เบอร์มือถือ 10 หลัก');
  await expect(page.getByTestId('qr-check')).toHaveCount(0);
  // The bank-account QR is off (owner, 2026-12-14: "ยอดธนาคารโอนไม่ได้นะ"): PromptPay only, no switch.
  await expect(page.getByRole('radio', { name: 'บัญชีธนาคาร' })).toHaveCount(0);
  await field.fill(sampleMobile);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.dp-pp-hint')).toContainText('081-xxx-5678');
  await expect(page.getByTestId('qr-check')).toContainText('ตรวจชื่อผู้รับก่อนใช้จริง');
  await field.evaluate(node => node.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await noSideScroll(page)).toBe(true);
  await shot(page, 'promptpay-profile-phone');
  await page.locator('.dp-bar').getByRole('button', { name: 'บันทึก' }).click();
  await expect(dialog(page)).toContainText('บันทึกโปรไฟล์ธุรกิจแล้ว');
  await dialog(page).getByRole('button').last().click();
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ promptPayId: sampleMobile });
});

test('computers: ข้อมูลผู้ออกเอกสาร takes a PromptPay number and the invoice shows its QR', async ({ page }) => {
  const saved = await open(page, '/invoice?type=invoice', { width: 1280, height: 860 });
  await page.getByTestId('issuer-button').click();
  const issuerDialog = page.getByTestId('issuer-dialog');
  await issuerDialog.locator('#issuer-dialog-promptpay').fill(sampleMobile);
  await expect(issuerDialog.getByTestId('promptpay-hint')).toContainText('081-xxx-5678');
  await issuerDialog.getByTestId('promptpay-hint').evaluate(node => node.scrollIntoView({ block: 'center' }));
  await shot(page, 'promptpay-issuer-dialog-computer');
  await issuerDialog.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(issuerDialog).toHaveCount(0);
  await expect.poll(() => saved.find(change => change.table === 'cashflow_documents' && change.id === 'issuer_profile')?.data).toMatchObject({ promptPayId: sampleMobile });
  await page.locator('.ksm-modal').getByRole('button').last().click();
  // The invoice was saved before the number: it pays the same account, so it gets the QR too.
  const qr = page.getByTestId('document-promptpay').first();
  await expect(qr).toBeVisible();
  await expect(qr).toContainText('สแกนจ่ายด้วยพร้อมเพย์');
  const text = await scanned(page, { svg: qr.locator('svg') });
  expect(text).toContain('01130066812345678');
  expect(text).toContain(`5408${billAmount}.00`);
  await qr.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, 'promptpay-invoice-computer');
  if (process.env.SHOT_DIR) await qr.locator('xpath=ancestor::div[contains(@class,"da4-sec")][1]').screenshot({ path: `${process.env.SHOT_DIR}/promptpay-invoice-row.png` });
});

for (const device of [{ name: 'phone', width: 390, height: 844 }, { name: 'computer', width: 1280, height: 860 }]) {
  test(`the client pays a bill by its PromptPay QR (${device.name})`, async ({ page }) => {
    await clientPage(page, { ...invoices[0], issuer: { ...issuer, promptPayId: sampleMobile } });
    await page.setViewportSize({ width: device.width, height: device.height });
    const card = page.getByTestId('client-promptpay');
    await expect(card.getByRole('heading', { name: 'ชำระเงินด้วยพร้อมเพย์' })).toBeVisible();
    await expect(card).toContainText('฿15,600.00');
    await expect(card).toContainText('สตูดิโอกระรอก');
    await expect(card).toContainText('081-xxx-5678');
    await expect(card).toContainText('INV-2026-006');
    const text = await scanned(page, { svg: card.locator('svg.qa-pay-qr') });
    expect(text).toMatch(/^000201010212/);
    expect(text).toContain(`5408${billAmount}.00`);
    // The paper below carries the same QR.
    expect(await scanned(page, { svg: page.locator('.qa-paper').getByTestId('document-promptpay').locator('svg') })).toBe(text);
    // The picture to keep scans to the same payment.
    const download = page.waitForEvent('download');
    await card.getByRole('button', { name: 'บันทึกรูป QR' }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe('QR-INV-2026-006.png');
    const { readFile } = await import('node:fs/promises');
    const png = await readFile((await saved.path())!);
    expect(await scanned(page, { png })).toBe(text);
    if (process.env.SHOT_DIR) await saved.saveAs(`${process.env.SHOT_DIR}/promptpay-picture.png`);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const cardText = await card.innerText();
    expect((await textOverlapIssues(page)).filter(issue => cardText.includes(issue.a ?? '') || cardText.includes(issue.b ?? ''))).toEqual([]);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `promptpay-client-${device.name}`);
  });
}

// Clients often pay straight from a quotation (owner, 2026-12-11: "ปกติก็ส่งใบเสนอราคาให้ลูกค้าก็โอนตามเลย"), so a
// quotation carries the QR for its full amount; a receipt records money already paid and carries none.
test('a quotation carries the QR for its full amount beside the sign form; a receipt carries none', async ({ page }) => {
  await clientPage(page, { ...invoices[1], issuer: { ...issuer, promptPayId: sampleMobile } });
  const card = page.getByTestId('client-promptpay');
  await expect(card).toContainText('QT-2026-011');
  const text = await scanned(page, { svg: card.locator('svg.qa-pay-qr') });
  expect(text).toContain(`5408${billAmount}.00`);
  expect(await scanned(page, { svg: page.locator('.qa-paper').getByTestId('document-promptpay').locator('svg') })).toBe(text);
  await expect(page.getByRole('heading', { name: 'ยืนยันใบเสนอราคา' })).toBeVisible();
  await expect(page.locator('.qa-form canvas')).toHaveCount(1);
  await expect(page.locator('.qa-paper .da4-sig')).toContainText('ผู้สั่งซื้อ (ลูกค้า)');
  if (process.env.SHOT_DIR) await page.locator('.qa-paper .da4-sig').screenshot({ path: `${process.env.SHOT_DIR}/sign-row-quotation.png` });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await clientPage(page, { ...invoices[0], documentType: 'receipt', documentNo: 'REC-2026-003', paidDate: '2026-11-20', issuer: { ...issuer, promptPayId: sampleMobile } });
  await expect(page.getByRole('heading', { name: 'REC-2026-003' })).toBeVisible();
  await expect(page.getByTestId('client-promptpay')).toHaveCount(0);
  await expect(page.getByTestId('document-promptpay')).toHaveCount(0);
  await expect(page.locator('.qa-paper .da4-sig')).toContainText('ผู้รับเงิน (ผู้ขาย)');
  await expect(page.locator('.qa-paper .da4-sig')).not.toContainText('(ลูกค้า)');
});

test('a bill without a PromptPay number shows no QR', async ({ page }) => {
  await clientPage(page, invoices[0]);
  await expect(page.getByText('ใบแจ้งหนี้จาก สตูดิโอกระรอก')).toBeVisible();
  await expect(page.getByTestId('client-promptpay')).toHaveCount(0);
  await expect(page.getByTestId('document-promptpay')).toHaveCount(0);
});

// Owner, 2026-12-16: "LINE ไม่สามารถบันทึก PDF ได้ในการ์ด". A document opened from a LINE card shows in LINE's own browser,
// which cannot save a file the page makes. There the PDF goes to the server for 15 minutes and LINE's page
// (/liff-add.html) opens its link in Safari or Chrome: liff.openWindow in the LINE app's own view, the link itself
// (openExternalBrowser=1) in LINE's plain browser.
test.describe('inside LINE\'s own browser', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0' });
  const KEY = 'sealed-test-link-0123456789';

  async function lineDocument(page: Page, inClient: boolean) {
    await open(page, '/invoice?type=quotation');
    const sent: { body: Buffer | null; name?: string; csrf?: string }[] = [];
    await page.route('**/api/pdf-handoff*', async route => {
      const request = route.request();
      if (request.method() === 'POST') {
        sent.push({ body: request.postDataBuffer(), name: request.headers()['x-file-name'], csrf: request.headers()['x-csrf-protection'] });
        return route.fulfill({ status: 201, json: { url: `${new URL(page.url()).origin}/api/pdf-handoff?t=${KEY}&openExternalBrowser=1` } });
      }
      return route.fulfill({ status: 200, headers: { 'content-type': 'text/plain' }, body: 'the file, in the phone browser' });
    });
    await page.route('**/api/liff-config', route => route.fulfill({ json: { liffId: '2000000000-test' } }));
    await page.route('https://static.line-scdn.net/**', route => route.fulfill({ contentType: 'text/javascript',
      body: `window.__opened=[];window.liff={init:async()=>{},isLoggedIn:()=>false,isInClient:()=>${inClient},openWindow(o){window.__opened.push(o)},closeWindow(){},login(){window.__login=true}};` }));
    let downloaded = false;
    page.on('download', () => { downloaded = true; });
    await page.getByRole('button', { name: /เปิด QT-2026-011/ }).click();
    await page.locator('.dp-bar').getByRole('button', { name: 'PDF' }).click();
    return { sent, downloaded: () => downloaded };
  }

  test('LINE app view: PDF opens the file in Safari through LINE, with a way back to the document', async ({ page }) => {
    const { sent, downloaded } = await lineDocument(page, true);
    await page.waitForURL(`**/liff-add.html?pdf=${KEY}`);
    await expect(page.getByRole('heading', { name: 'เปิดไฟล์ในเบราว์เซอร์แล้ว' })).toBeVisible();
    const origin = new URL(page.url()).origin;
    expect(await page.evaluate(() => (window as any).__opened)).toEqual([{ url: `${origin}/api/pdf-handoff?t=${KEY}&openExternalBrowser=1`, external: true }]);
    expect(await page.evaluate(() => (window as any).__login ?? false)).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0].body?.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(decodeURIComponent(sent[0].name || '')).toBe('QT-2026-011.pdf');
    expect(sent[0].csrf).toBe('1');
    expect(downloaded()).toBe(false);
    const status = page.locator('#status-view');
    await expect(status.getByRole('button')).toHaveText(['กลับไปที่เอกสาร', 'กลับไปแชท']);
    await status.getByRole('button', { name: 'กลับไปที่เอกสาร' }).click();
    await page.waitForURL(/\/invoice/);
  });

  test('LINE plain browser: PDF goes to the link itself, which LINE opens in Safari', async ({ page }) => {
    const { sent, downloaded } = await lineDocument(page, false);
    await page.waitForURL(`**/api/pdf-handoff?t=${KEY}&openExternalBrowser=1`);
    expect(sent).toHaveLength(1);
    expect(downloaded()).toBe(false);
  });
});
