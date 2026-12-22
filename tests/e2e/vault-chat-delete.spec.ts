import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Owner, 2026-12-05: "ให้เลขาลบสลิปได้เลย". เลขา's ลบไฟล์ card lists the files; only ลบ sends their ids to the server,
// ไม่ลบ sends nothing. The backend is mocked; no AI is called.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'delete@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const ids = Array.from({ length: 10 }, (_, at) => `a000000${at}-0000-4000-8000-000000000000`);
const card = { kind: 'vault_delete', id: 'g0123456789abcdef01234567', total: ids.length,
  files: ids.map((id, at) => ({ id, fileName: `slip-${at + 1}.jpg`, fileKind: 'expense', ...(at === 0 ? { recordName: 'ค่าไฟ' } : {}) })) };

async function open(page: Page, width: number) {
  const posts: Record<string, unknown>[] = [];
  const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], statuses: [], job_types: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
    notif_settings: { enabled: true, alertEmail: user.email, serviceType: 'mailto', emailjsServiceId: '', emailjsTemplateId: '', emailjsPublicKey: '', pendingQueue: [], lineUserId: null },
    avatar_data_url: null, issuer_profile: null };
  await page.addInitScript(() => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions }
    : { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } }));
  await page.route('**/api/assistant', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true, plan: 'pro', tokensLeft: 994, trialLeft: null, resetsAt: '2026-11-15T17:00:00.000Z', tokenLimit: 1000, requestLimit: null } });
    const body = route.request().postDataJSON();
    if (body.action === 'vault-delete') { posts.push(body); return route.fulfill({ json: { deleted: body.ids.length, missing: 0 } }); }
    if (body.action !== 'message') return route.fulfill({ json: {} });
    return route.fulfill({ json: { text: 'พบสลิปที่ไม่ได้ผูกกับรายการ 10 ไฟล์ครับ กด ลบ บนการ์ดเพื่อลบ ไฟล์ที่ลบแล้วกู้คืนไม่ได้', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null, cards: [card] } });
  });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/assistant');
  await expect(page.locator('#asx-message')).toBeVisible();
  await page.locator('#asx-message').fill('ลบสลิปที่ไม่ได้ผูกกับรายการ');
  await page.locator('.asx-send').click();
  return { posts };
}

for (const width of [1440, 390]) {
  test(`the ลบไฟล์ card deletes only when ลบ is pressed (${width}px)`, async ({ page }) => {
    const { posts } = await open(page, width);
    const view = page.getByTestId('chat-vault-delete-card');
    await expect(view).toBeVisible();
    await expect(view).toContainText('ลบ 10 ไฟล์จากคลังเอกสาร');
    await expect(view).toContainText('slip-1.jpg · ค่าไฟ');
    await expect(view).not.toContainText('slip-10.jpg');
    await view.getByRole('button', { name: 'ดูอีก 2 ไฟล์' }).click();
    await expect(view).toContainText('slip-10.jpg');
    // The chat scrolls the opened list into view: measured once it has come to rest, not while it still slides under the composer.
    await expect.poll(() => textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: `test-results/vault-delete-${width}.png`, fullPage: false });
    expect(posts).toEqual([]);
    await view.getByRole('button', { name: 'ลบ 10 ไฟล์' }).click();
    await expect(view).toContainText('ลบ 10 ไฟล์ออกจากคลังเอกสารแล้ว');
    expect(posts).toEqual([{ action: 'vault-delete', ids }]);
  });
}

test('ไม่ลบ sends nothing', async ({ page }) => {
  const { posts } = await open(page, 1440);
  const view = page.getByTestId('chat-vault-delete-card');
  await view.getByRole('button', { name: 'ไม่ลบ' }).click();
  await expect(view).toContainText('ไม่ได้ลบไฟล์ใด');
  expect(posts).toEqual([]);
});
