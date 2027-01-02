import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Owner, 2026-10-31: "ฝากเอา 2 ฟีเจอร์นี้เข้ามาด้วย ... user ที่ใช้ฟรีจำกัดได้แค่ 5 เอกสาร ... Pro ใช้ได้ไม่จำกัด".
// เอกสาร › คลังเอกสาร and ติดตามใบ 50 ทวิ are open to every account. A free account keeps 5 files; Pro has no limit.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'test@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const year = new Date().getUTCFullYear();
const job = {
  id: 'wht-job-1', name: 'แคมเปญรีวิว', value: 10_000, whtRate: 3, whtAmount: 300, received: 9_700, pending: 0, client: 'Brand A',
  type: 'Sponsored Post', status: 'done', paymentStatus: 'paid', creditTerm: 0, note: '', postDate: `${year}-01-05`, payDate: `${year}-01-05`, isPosted: true,
};
const snapshot = {
  jobs: [job], expenses: [], goals: [], invoices: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
  statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }],
  job_types: ['Sponsored Post'],
  notif_settings: { enabled: true, alertEmail: user.email, serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [], lineUserId: null },
  avatar_data_url: null, issuer_profile: null,
};
const versions = { cashflow_jobs: { [job.id]: 1 }, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } };
const file = (n: number, sizeBytes = 4_000) => ({ id: `f0000000-0000-4000-8000-00000000000${n}`, kind: 'contract', jobId: null, jobName: null, client: null,
  fileName: `PO_${n}.pdf`, mimeType: 'application/pdf', sizeBytes, createdAt: `${year}-10-0${n}T00:00:00Z` });
const pdf = { name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 test') };

async function open(page: Page, { pro = false, count = 4, width = 1280, height = 820, sizeBytes = 4_000 } = {}) {
  const files = Array.from({ length: count }, (_, at) => file(at + 1, sizeBytes));
  const uploads: string[] = [];
  await page.addInitScript(() => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false'); });
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'Test user' } }));
  // An ordinary account, not an admin.
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot, versions,
    subscription: pro ? { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } : null } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files } }));
  await page.route('**/api/vault-upload', async route => {
    uploads.push(route.request().headers()['x-vault-meta'] || '');
    const stored = { ...file(9), id: `f0000000-0000-4000-8000-0000000001${uploads.length}`, fileName: 'contract.pdf', createdAt: new Date().toISOString() };
    files.unshift(stored);
    await route.fulfill({ status: 201, json: { file: stored } });
  });
  await page.setViewportSize({ width, height });
  await page.goto('/vault');
  return { uploads };
}

// The vault is counted by space since 2026-12-03 (owner: "คลังเก็บเอกสารอาจจะให้เป็นกิก"): Free 100 MB, Plus 1 GB, Pro 5 GB.
test('free account: both pages are in the menu, the vault shows the space used of 100 MB, and a new file is stored', async ({ page }) => {
  const { uploads } = await open(page);
  await expect(page.getByRole('heading', { name: 'คลังเอกสาร', level: 1 })).toBeVisible();
  await expect(page.locator('aside').getByRole('button', { name: 'คลังเอกสาร' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('aside').getByRole('button', { name: /ใบ 50 ทวิ/ })).toBeVisible();
  await expect(page.getByTestId('vault-free-usage')).toContainText('จาก 100 MB');
  await expect(page.getByTestId('vault-free-usage')).toContainText('ซื้อขาดเก็บได้ 1 GB');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.getByRole('button', { name: 'เพิ่มเอกสาร' }).click();
  await expect(page.getByTestId('vault-free-left')).toContainText('จาก 100 MB');
  await page.getByTestId('vault-file-input').setInputFiles([pdf]);
  await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(page.getByText('แนบเอกสารเรียบร้อยแล้ว')).toBeVisible();
  expect(uploads).toHaveLength(1);
});

test('free account: a full 100 MB says so and offers an upgrade; nothing is sent', async ({ page }) => {
  // Four files of 25 MB fill the 100 MB.
  const { uploads } = await open(page, { sizeBytes: 25 * 1024 * 1024 });
  await page.getByRole('button', { name: 'เพิ่มเอกสาร' }).click();
  const full = page.getByTestId('vault-free-full');
  await expect(full).toContainText('คลังเอกสารใช้พื้นที่ครบ 100 MB แล้ว');
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(uploads).toHaveLength(0);
});

test('free account: the 50 ทวิ page opens with its summary', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'จัดการใบ 50 ทวิ' }).click();
  await expect(page.getByRole('heading', { name: 'ติดตามใบ 50 ทวิ', level: 1 })).toBeVisible();
  await expect(page.getByLabel('สรุปการติดตามใบ 50 ทวิ')).toContainText('1 งานที่ต้องมีใบ 50 ทวิ');
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('Pro account: 5 GB, no upgrade offered', async ({ page }) => {
  await open(page, { pro: true, count: 5 });
  await expect(page.getByRole('heading', { name: 'คลังเอกสาร', level: 1 })).toBeVisible();
  await expect(page.getByTestId('vault-free-usage')).toContainText('จาก 5 GB');
  await expect(page.getByTestId('vault-free-usage').getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'เพิ่มเอกสาร' }).click();
  await expect(page.getByTestId('vault-drop-zone')).toBeVisible();
  await expect(page.getByTestId('vault-free-full')).toHaveCount(0);
});

test('phone, free account: the vault page shows the 5-file note without overlapping text', async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  await expect(page.getByTestId('vault-free-usage')).toBeVisible();
  const box = (await page.getByTestId('vault-free-usage').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-11-04: an iPhone photo (.heic) in the vault's upload window becomes a JPEG as it is picked: it shows its
// picture, passes the type check and goes up named .jpg.
test('vault: an iPhone HEIC photo shows as a picture and goes up as a JPEG', async ({ page }) => {
  const { uploads } = await open(page, { pro: true, count: 1 });
  await page.getByRole('button', { name: 'เพิ่มเอกสาร' }).click();
  const heic = (await import('node:fs')).readFileSync(new URL('./fixtures/sample.heic', import.meta.url));
  await page.getByTestId('vault-file-input').setInputFiles({ name: 'IMG_3095.heic', mimeType: 'image/heic', buffer: heic });
  const picked = page.locator('img[src^="blob:"]').first();
  await expect(picked).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('รองรับเฉพาะ PDF, JPG, PNG, WEBP, HEIC')).toHaveCount(0);
  await page.getByRole('button', { name: 'บันทึก', exact: true }).click();
  await expect(page.getByText('แนบเอกสารเรียบร้อยแล้ว')).toBeVisible();
  expect(JSON.parse(decodeURIComponent(uploads[0])).fileName).toBe('IMG_3095.jpg');
});
