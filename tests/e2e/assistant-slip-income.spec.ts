import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';
import { loadLayoutFonts } from './testFonts';

// A slip of money that came in, near more than one job waiting for money (owner, 2026-12-08: "หายอดที่ใกล้เคียงกันแล้วก็
// เอามาให้จิ้มมาให้เลือก"): each job is a card with one button, เลือกงานนี้; never ยืนยันทั้งหมด; picking one saves it and the
// others turn to ไม่ได้เลือก (the server withdrew them). The backend is mocked; no AI is called.

test.use({ serviceWorkers: 'block' });

const user = { id: '44444444-4444-4444-8444-444444444444', email: 'slip-in@example.test', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
  statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const P = (n: number) => `p_0b9d3c1e-4f5a-4b6c-8d7e-${String(n).padStart(12, '0')}`;
const group = 'slip_0123456789abcdef01';
const CARDS = [
  { kind: 'confirm', id: P(1), title: 'บันทึกรับเงิน', choice: { group, of: 2 }, changes: [
    { label: 'งาน', value: 'แก้ดราฟ 4' }, { label: 'ยอดรับ', value: '฿300.00' }, { label: 'วันที่รับเงิน', value: '8 ธ.ค. 2569' }, { label: 'โอนจาก', value: 'ลูกค้าตัวอย่าง' },
  ] },
  { kind: 'confirm', id: P(2), title: 'บันทึกรับเงิน', choice: { group, of: 2 }, changes: [
    { label: 'งาน', value: 'ออกแบบโลโก้ร้านกาแฟ' }, { label: 'ยอดรับ', value: '฿320.00' }, { label: 'ยอดในสลิป', value: '฿300.00' }, { label: 'วันที่รับเงิน', value: '8 ธ.ค. 2569' }, { label: 'โอนจาก', value: 'ลูกค้าตัวอย่าง' },
  ] },
];
const TEXT = 'สลิปเงินเข้า ฿300 ใกล้กับงานที่รอรับเงิน 2 งาน กดเลือกงานที่ใช่ได้เลยครับ ถ้าไม่ใช่งานไหน พิมพ์บอกเลขาว่าเป็นค่าอะไร';

async function open(page: Page, size: { width: number; height: number }) {
  const confirms: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-4444444444', displayName: 'มายด์' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/labs', route => route.fulfill({ json: { labs: { tester: false, on: [] } } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions }
    : { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } }));
  await page.route('**/api/assistant', async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { enabled: true, plan: 'pro', tokensLeft: 994, trialLeft: null, resetsAt: '2027-01-01T00:00:00.000Z', tokenLimit: 1650, requestLimit: null } });
    const body = request.postDataJSON();
    if (body.action === 'confirm') { confirms.push(body.proposalId); return route.fulfill({ json: { status: 'applied', kind: 'record_payment', path: '/jobs' } }); }
    if (body.action === 'message') return route.fulfill({ json: { text: TEXT, route: 'action', tokens: 0, tokensLeft: 994, trialLeft: null, cards: CARDS } });
    return route.fulfill({ json: {} });
  });
  await page.setViewportSize(size);
  await page.goto('/assistant');
  await expect(page.locator('#asx-message')).toBeVisible();
  await loadLayoutFonts(page);
  return { confirms };
}

for (const device of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`a money-in slip near two jobs on the ${device.name}: เลือกงานนี้ on each, no ยืนยันทั้งหมด, the one not picked says ไม่ได้เลือก`, async ({ page }, info) => {
    const mock = await open(page, device);
    await page.locator('#asx-message').fill('สลิปลูกค้าโอนมา');
    await page.locator('.asx-send').click();
    await expect(page.getByText(TEXT)).toBeVisible();
    const cards = page.locator('.asx-rcard.is-confirm');
    await expect(cards).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'เลือกงานนี้' })).toHaveCount(2);
    await expect(page.locator('.asx-confirm-all')).toHaveCount(0);
    await expect(cards.nth(0)).toContainText('เลือกได้งานเดียว');
    await expect(cards.nth(1)).toContainText('ยอดในสลิป');
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath(`slip-income-choices-${device.name}.png`) });

    await cards.nth(0).getByRole('button', { name: 'เลือกงานนี้' }).click();
    await expect.poll(() => mock.confirms).toEqual([P(1)]);
    await expect(cards.nth(0)).toContainText('บันทึกแล้ว');
    await expect(cards.nth(1)).toContainText('ไม่ได้เลือก');
    await expect(cards.nth(1)).toContainText('เลือกงานอื่นแล้ว ไม่ได้บันทึกงานนี้');
    await expect(cards.nth(1).getByRole('button', { name: 'เลือกงานนี้' })).toHaveCount(0);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: info.outputPath(`slip-income-picked-${device.name}.png`) });
  });
}
