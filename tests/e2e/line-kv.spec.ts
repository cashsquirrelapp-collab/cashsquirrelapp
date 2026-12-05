import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The weekly invitation to connect LINE (owner, 2026-12-06: "ชวนทุกคนเชื่อมไลน์ก่อน เพราะว่ายังมียูเซอร์เก่ายังไม่ได้เชื่อมไลน์"):
// an account with no LINE connected sees it on the overview on every load of the app, whatever its plan; ✕ closes it
// until the next refresh; เชื่อมเลย opens ตั้งค่า › เชื่อมต่อ LINE. Automated browsers see it only with ?kv=auto / ?kv=pro.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'kv@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const KEY = `krarok.lineKv.${user.id}`;

async function open(page: Page, path: string, { width = 1280, height = 820, pro = false, line = false, lastShown, dark = false }: { width?: number; height?: number; pro?: boolean; line?: boolean; lastShown?: string; dark?: boolean } = {}) {
  const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' }, statuses: [], job_types: [],
    notif_settings: { enabled: true, pendingQueue: [], lineUserId: line ? 'U1234567890' : null }, avatar_data_url: null, issuer_profile: null };
  await page.addInitScript(([key, last, isDark]) => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', isDark);
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
    if (last && !sessionStorage.getItem('kv-seeded')) { localStorage.setItem(key, last); sessionStorage.setItem('kv-seeded', '1'); }
  }, [KEY, lastShown ?? '', String(dark)] as const);
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions }
    : { snapshot, versions, subscription: pro ? { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } : null } }));
  await page.setViewportSize({ width, height });
  await page.goto(path);
}
const kv = (page: Page) => page.getByTestId('line-kv');
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); } };

for (const size of [{ name: 'computer', width: 1280, height: 820 }, { name: 'big-computer', width: 1920, height: 1080 }, { name: 'ipad', width: 820, height: 1180 }, { name: 'phone', width: 390, height: 844 }, { name: 'small-phone', width: 360, height: 640 }]) {
  test(`${size.name}: an account without LINE gets the invitation; it fits and no text overlaps`, async ({ page }) => {
    await open(page, '/dashboard?kv=pro', size);
    await expect(kv(page)).toBeVisible({ timeout: 8000 });
    await expect(kv(page).getByRole('heading', { name: 'ไม่ต้องเปิดแอป ทักกระรอก ใน LINE ได้เลย' })).toBeVisible();
    await expect(kv(page).getByRole('listitem')).toHaveCount(3);
    await expect(kv(page)).not.toContainText('฿');
    const box = await kv(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width); expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    // Computers: not too big (owner, 2026-12-06: "มันใหญ่ไป"), at most 70% of the screen's height.
    if (size.width >= 1024) expect(box!.height).toBeLessThanOrEqual(size.height * 0.72);
    expect(await textOverlapIssues(page)).toEqual([]);
    await shot(page, `line-kv-${size.name}`);
  });
}

test('every refresh: ✕ closes it for this visit, a refresh brings it back; เชื่อม LINE opens the LINE settings', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, '/dashboard?kv=auto');
  await expect(kv(page)).toBeVisible({ timeout: 8000 });
  await kv(page).getByRole('button', { name: 'ปิด' }).click();
  await expect(kv(page)).toHaveCount(0);
  // Closed stays closed for the rest of this visit.
  await page.waitForTimeout(3500);
  await expect(kv(page)).toHaveCount(0);
  // A refresh shows it again (owner, 2026-12-06).
  await page.goto('/dashboard?kv=auto');
  await expect(kv(page)).toBeVisible({ timeout: 8000 });
  await kv(page).getByRole('button', { name: 'ปิด' }).click();
  await page.goto('/dashboard?kv=pro');
  await kv(page).getByRole('button', { name: 'เชื่อมเลย' }).click({ timeout: 8000 });
  await expect(page).toHaveURL(/\/settings/);
  await expect(kv(page)).toHaveCount(0);
});

test('an account with LINE connected never sees it, Pro or not; a Pro account without LINE does', async ({ page }) => {
  await open(page, '/dashboard?kv=pro', { line: true });
  await page.waitForTimeout(2500);
  await expect(kv(page)).toHaveCount(0);
  await open(page, '/dashboard?kv=pro', { pro: true });
  await expect(kv(page)).toBeVisible({ timeout: 8000 });
});

test('dark mode: the same poster, readable', async ({ page }) => {
  await open(page, '/dashboard?kv=pro', { dark: true });
  await expect(kv(page)).toBeVisible({ timeout: 8000 });
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'line-kv-dark');
});
