import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Web notifications and ตั้งค่าให้ครบ, the setup wheel (owner, 2026-12-02): free accounts too; the sheet made for them with one
// press or an Excel file; old records brought in. The browser's push service, Google and the server are stood in; sending is tested in
// tests/web-push.test.ts.
test.use({ serviceWorkers: 'block' });
const user = { id: '22222222-2222-4222-8222-222222222222', email: 'push@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const FILE = { id: 'file-12345678', name: 'ชีตบัญชี', url: 'https://docs.google.com/spreadsheets/d/file-12345678/edit' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const cell = (text: string) => ({ raw: text, text });

/** A browser that can subscribe: permission as asked, one subscription, nothing sent anywhere. */
async function fakeBrowser(page: Page, answer: 'granted' | 'denied' = 'granted') {
  await page.addInitScript(reply => {
    let permission = (sessionStorage.getItem('fake.permission') || 'default') as NotificationPermission;
    const make = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test-device', options: {}, toJSON: () => ({ keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } }),
      unsubscribe: async () => { sessionStorage.removeItem('fake.sub'); return true; } });
    const registration = { pushManager: { getSubscription: async () => (sessionStorage.getItem('fake.sub') ? make() : null), subscribe: async () => { sessionStorage.setItem('fake.sub', '1'); return make(); } } };
    Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
    Object.defineProperty(window, 'Notification', { configurable: true, value: { get permission() { return permission; }, requestPermission: async () => { permission = reply as NotificationPermission; sessionStorage.setItem('fake.permission', permission); return permission; } } });
    const listeners: ((event: unknown) => void)[] = [];
    // Stands in for the service worker telling the open app that a notification was tapped.
    (window as unknown as { tapNotification: (url: string) => Promise<boolean> }).tapNotification = url => new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), 600);
      listeners.forEach(listener => listener({ data: { type: 'krarok.open', url }, ports: [{ postMessage: () => { clearTimeout(timer); resolve(true); } }] }));
    });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => registration, getRegistration: async () => registration, ready: Promise.resolve(registration),
      addEventListener: (name: string, listener: (event: unknown) => void) => { if (name === 'message') listeners.push(listener); }, removeEventListener: (_: string, listener: (event: unknown) => void) => { const at = listeners.indexOf(listener); if (at >= 0) listeners.splice(at, 1); }, startMessages() {}, controller: null } });
  }, answer);
}

async function open(page: Page, path: string, opts: { size?: { width: number; height: number }; dark?: boolean; card?: boolean; connected?: boolean; sheet?: boolean; line?: boolean; plan?: 'plus_prepaid' | 'pro_prepaid' } = {}) {
  const google = { connected: Boolean(opts.connected || opts.sheet), file: (opts.sheet ? FILE : null) as typeof FILE | null, map: null as unknown };
  const push: Record<string, unknown>[] = []; const posts: Record<string, unknown>[] = [];
  const status = () => ({ google: { configured: true, connected: google.connected, file: google.file, map: google.map } });
  await page.setViewportSize(opts.size ?? { width: 1440, height: 900 });
  await page.addInitScript(({ card, dark }) => {
    localStorage.setItem('cashflow_language', 'th');
    if (card) localStorage.setItem('krarok.setup', '1');
    localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: dark ? 'dark' : 'light', asked: true }));
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: false, at: '2026-11-01T00:00:00Z' }));
  }, { card: opts.card !== false, dark: Boolean(opts.dark) });
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-2222222222', displayName: 'ผู้ใช้ฟรี' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/labs', route => route.fulfill({ json: { labs: { tester: false, on: ['sheets', 'templates', 'sheetMap', 'excel'] } } }));
  await page.route('**/api/push', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { key: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url') } });
    push.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/google', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: status() });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    if (body.action === 'start') { google.connected = true; return route.fulfill({ json: { ...status(), url: `${new URL(page.url()).origin}/connect-sheets?new=1&google=connected` } }); }
    if (body.action === 'createTemplate') { google.file = { ...FILE, name: String(body.name) }; return route.fulfill({ json: { ...status(), created: true } }); }
    if (body.action === 'read') return route.fulfill({ json: { ...status(), tabs: [{ name: 'รายจ่าย', truncated: false, rows: [[cell('วันที่'), cell('รายการ'), cell('ยอดเงิน')]] }], readAt: '2026-11-10T05:00:00Z' } });
    if (body.action === 'saveMap') { google.map = body.map; return route.fulfill({ json: status() }); }
    return route.fulfill({ json: status() });
  });
  // A free account with one job.
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot: {
    jobs: [{ id: 'a', name: 'ตัดต่อคลิป', client: 'ร้านกาแฟ', type: 'Sponsored Post', creditTerm: 0, note: '', value: 5000, received: 0, pending: 5000, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-11-09', payDate: '2026-11-20' }],
    expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
    statuses: [{ id: 'done', label: 'จ่ายครบ', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }], job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [], ...(opts.line ? { lineUserId: 'U-test-line' } : {}) }, avatar_data_url: null, issuer_profile: null },
    versions: { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
    subscription: opts.plan ? { status: 'active', plan: opts.plan, current_period_end: new Date(Date.now() + 20 * 86400_000).toISOString(), cancel_at_period_end: false } : null } }));
  await page.goto(path);
  return { push, posts };
}
const clean = async (page: Page) => {
  const issues = await textOverlapIssues(page);
  if (issues.length) console.log('OVERLAP', JSON.stringify(issues));
  expect(issues).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
};

/** The wheel in its corner, pressed: the list of steps. */
async function openSteps(page: Page) {
  await page.getByTestId('setup-wheel').click();
  const panel = page.getByTestId('setup-panel');
  await expect(panel).toBeVisible();
  return panel;
}
/** The splash and the panel's own arrival are over before pictures and checks. */
const settle = (page: Page) => expect(page.locator('#app-splash')).toHaveCount(0);

for (const { width, height, dark } of [{ width: 1440, height: 900, dark: false }, { width: 1440, height: 900, dark: true }, { width: 1280, height: 720, dark: false }, { width: 1024, height: 768, dark: false }, { width: 834, height: 1112, dark: false }, { width: 390, height: 844, dark: false }, { width: 390, height: 844, dark: true }, { width: 320, height: 640, dark: false }]) {
  test(`the setup wheel at ${width}${dark ? ' (dark)' : ''}: in its corner on every page, three steps, LINE first (notifications left the wheel, owner 2026-12-04), clear and in place`, async ({ page }) => {
    await fakeBrowser(page);
    await open(page, '/dashboard', { size: { width, height }, dark });
    await settle(page);
    const wheel = page.getByTestId('setup-wheel');
    await expect(wheel).toBeVisible();
    await expect(wheel).toHaveAccessibleName('ตั้งค่าให้ครบ ทำแล้ว 0 จาก 3 ขั้นตอน');
    const box = (await wheel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
    await clean(page);
    await page.screenshot({ path: `test-results/wheel-${width}${dark ? '-dark' : ''}.png`, animations: 'disabled' });
    const panel = await openSteps(page);
    for (const step of ['setup-line', 'setup-sheet', 'setup-records']) await expect(panel.getByTestId(step)).toBeVisible();
    await expect(panel.getByTestId('setup-push')).toHaveCount(0);
    await expect(panel.getByTestId('setup-line-connect')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'สร้าง Google Sheet' })).toBeVisible();
    // Google Sheet only; the Excel download left the wheel (owner, 2026-12-04).
    await expect(panel.getByRole('button', { name: 'ดาวน์โหลด Excel' })).toHaveCount(0);
    await expect(panel.getByTestId('setup-line').locator('.setup-step-icon [aria-label="LINE"] svg')).toBeVisible();
    await expect(panel.getByTestId('setup-records').locator('.setup-logo')).toHaveCount(1);
    // Whole on the screen (its list scrolls on short ones), every logo loaded.
    const inside = (await panel.boundingBox())!;
    expect(inside.y).toBeGreaterThanOrEqual(0); expect(inside.y + inside.height).toBeLessThanOrEqual(height + 1);
    expect(inside.x).toBeGreaterThanOrEqual(0); expect(inside.x + inside.width).toBeLessThanOrEqual(width + 1);
    await expect.poll(() => panel.locator('img').evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await clean(page);
    await page.screenshot({ path: `test-results/wheel-open-${width}${dark ? '-dark' : ''}.png`, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });
}

test('the wheel follows to other pages, and each step done counts up until it is gone', async ({ page }) => {
  await fakeBrowser(page);
  // LINE already linked: its step is ticked from the start (owner, 2026-12-04: LINE first in the wheel).
  await open(page, '/jobs', { line: true });
  const panel = await openSteps(page);
  await expect(panel.getByTestId('setup-line')).toContainText('เชื่อมแล้ว');
  await expect(panel).toContainText('ทำแล้ว 1 จาก 3 ขั้นตอน');
  await panel.getByRole('button', { name: 'ปิด', exact: true }).click();
  // The sheet made (as สร้าง Google Sheet does): the step ticks on the next page.
  await open(page, '/dashboard', { line: true, sheet: true });
  await openSteps(page);
  await expect(panel.getByTestId('setup-sheet')).toContainText('เชื่อม Google Sheet แล้ว');
  await expect(panel).toContainText('ทำแล้ว 2 จาก 3 ขั้นตอน');
  await clean(page);
  await page.screenshot({ path: 'test-results/wheel-two-done.png', animations: 'disabled' });
  await panel.getByRole('button', { name: 'ไม่มีข้อมูลเดิม' }).click();
  await expect(panel).toContainText('ครบทุกขั้นตอนแล้ว');
  await panel.getByRole('button', { name: 'ปิด', exact: true }).click();
  await expect(page.getByTestId('setup-wheel')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.getByTestId('setup-wheel')).toHaveCount(0);
});

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`Settings at ${size.width}: one switch on, a test, names hidden, and off again`, async ({ page }) => {
    await fakeBrowser(page);
    const { push } = await open(page, '/settings', { size, card: false });
    await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: 'การแจ้งเตือน', exact: true }).click();
    await expect(page.getByTestId('setup-wheel')).toHaveCount(0);
    const panel = page.getByTestId('push-panel');
    const all = panel.getByRole('switch', { name: 'การแจ้งเตือนทั้งหมด' });
    await expect(page.getByRole('switch')).toHaveCount(1);
    await expect(all).toHaveAttribute('aria-checked', 'false');
    // A free account: what the paid plans add is listed, with one way to upgrade.
    const paid = page.getByTestId('push-paid');
    await expect(paid.getByRole('heading', { name: 'เพิ่มได้ในแพ็กเกจ Pro' })).toBeVisible();
    await expect(paid.locator('li')).toHaveCount(3);
    await expect(panel.locator('.push-items li')).toHaveCount(1);
    await expect(paid.getByRole('button', { name: 'ดูแพ็กเกจ' })).toBeVisible();
    await all.click();
    await expect(all).toHaveAttribute('aria-checked', 'true');
    await panel.getByRole('button', { name: 'ส่งทดสอบ' }).click();
    await expect(panel).toContainText('ส่งแล้ว');
    await expect(page.locator('#app-splash')).toHaveCount(0);
    await clean(page);
    await page.screenshot({ path: `test-results/push-settings-${size.width}.png`, animations: 'disabled' });
    // Names and amounts: shown unless hidden here, kept for this device.
    await panel.getByRole('button', { name: 'ซ่อนชื่อลูกค้าและยอดเงินบนหน้าจอ' }).click();
    await expect(panel).toContainText('แจ้งสรุปจำนวนรายการ');
    await all.click();
    await expect(all).toHaveAttribute('aria-checked', 'false');
    await all.click();
    await expect(panel.getByRole('button', { name: 'แสดงชื่อลูกค้าและยอดเงินบนหน้าจอ' })).toBeVisible();
    expect(push.map(item => item.action)).toEqual(['subscribe', 'test', 'detail', 'unsubscribe', 'subscribe']);
    expect(push[0].detail).toBe(true);
    expect(push[2]).toEqual({ action: 'detail', endpoint: 'https://fcm.googleapis.com/fcm/send/test-device', detail: false });
    expect(push[4].detail).toBe(false);
  });
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`Settings at ${size.width}: Plus has every reminder Pro has, and nothing is named as Pro's alone`, async ({ page }) => {
    await fakeBrowser(page);
    await open(page, '/settings', { size, card: false, plan: 'plus_prepaid' });
    await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: 'การแจ้งเตือน', exact: true }).click();
    const panel = page.getByTestId('push-panel');
    await expect(panel.locator('.push-items li')).toHaveCount(5);
    await expect(panel).toContainText('สรุปการเงินรายเดือน');
    await expect(panel).toContainText('50 ทวิ');
    await expect(page.getByTestId('push-paid')).toHaveCount(0);
    await expect(page.locator('#app-splash')).toHaveCount(0);
    await clean(page);
    await page.screenshot({ path: `test-results/push-settings-plus-${size.width}.png`, animations: 'disabled' });
  });
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`a tapped notification at ${size.width} opens that job, in the open app and from closed`, async ({ page }) => {
    await fakeBrowser(page);
    await open(page, '/dashboard', { size, card: false });
    await expect(page.locator('#app-splash')).toHaveCount(0);
    const answered = () => page.evaluate(() => (window as unknown as { tapNotification: (url: string) => Promise<boolean> }).tapNotification(`${location.origin}/jobs?job=a`));
    await expect.poll(answered).toBe(true);
    await expect(page).toHaveURL(/\/jobs/);
    await expect(page.getByText('ตัดต่อคลิป').first()).toBeVisible();
    await expect(page.locator('[data-job-id="a"].job-spotlight').filter({ visible: true })).toHaveCount(1);
    // The app was closed: the window opens on the address in the notification.
    await page.goto('/jobs?job=a');
    await expect(page.locator('[data-job-id="a"].job-spotlight').filter({ visible: true })).toHaveCount(1);
    await expect(page).not.toHaveURL(/job=a/);
  });
}

test.describe('on an iPhone in Safari', () => {
  test.use({ userAgent: IPHONE });
  test('the steps to add the app to the home screen', async ({ page }) => {
    // In Settings › การแจ้งเตือน now that the wheel no longer asks for notifications.
    await open(page, '/settings', { size: { width: 390, height: 844 }, card: false });
    await page.getByRole('region', { name: 'LINE · การแจ้งเตือน' }).getByRole('button', { name: 'การแจ้งเตือน', exact: true }).click();
    const panel = page.getByTestId('push-panel');
    await expect(panel.getByTestId('push-install')).toContainText('เพิ่ม Krarok ไปหน้าจอโฮมก่อน');
    await settle(page);
    await clean(page);
    // One press opens the guide whose arrow points at Safari's own share button (owner, 2027-01-02); ✕ closes it.
    await panel.getByRole('button', { name: 'เพิ่มไปหน้าจอโฮม' }).click();
    const guide = page.getByTestId('install-guide');
    await expect(guide).toHaveAttribute('data-way', 'ios');
    await expect(guide.getByRole('dialog', { name: 'เพิ่ม Krarok ไปหน้าจอโฮม' }).locator('li')).toHaveCount(2);
    await expect(guide).toContainText('เพิ่มไปยังหน้าจอโฮม');
    await page.screenshot({ path: 'test-results/push-ios-steps.png', animations: 'disabled' });
    await guide.getByRole('button', { name: 'ปิดหน้าต่าง' }).click();
    await expect(guide).toHaveCount(0);
  });
});

test.describe('on an iPhone inside LINE', () => {
  test.use({ userAgent: `${IPHONE} Line/14.20.0` });
  test('the page says to open Safari first, and its button asks LINE for the real browser', async ({ page }) => {
    await open(page, '/dashboard', { size: { width: 390, height: 844 }, card: false });
    await page.getByTestId('install-strip').getByRole('button').first().click();
    const guide = page.getByTestId('install-guide');
    await expect(guide.getByRole('dialog', { name: 'เปิดใน Safari ก่อน' })).toBeVisible();
    await expect(guide.getByRole('link', { name: 'เปิดใน Safari' })).toHaveAttribute('href', /openExternalBrowser=1/);
  });
});

test.describe('on an Android phone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36' });
  test('one press on the row opens the browser\'s own install question', async ({ page }) => {
    await open(page, '/dashboard', { size: { width: 390, height: 844 }, card: false });
    await page.evaluate(() => {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => { document.body.dataset.asked = String(Number(document.body.dataset.asked ?? 0) + 1); return { outcome: 'dismissed' }; },
        userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }),
      });
      window.dispatchEvent(event);
    });
    await page.getByTestId('install-strip').getByRole('button').first().click();
    await expect(page.locator('body')).toHaveAttribute('data-asked', '1');
    await expect(page.getByTestId('install-guide')).toHaveCount(0);
  });
});

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`สร้าง Google Sheet at ${size.width}: Google once, the sheet is made by itself, then back to the overview`, async ({ page }) => {
    await fakeBrowser(page);
    const { posts } = await open(page, '/dashboard', { size });
    await (await openSteps(page)).getByRole('button', { name: 'สร้าง Google Sheet' }).click();
    await expect(page.getByRole('heading', { name: 'สร้างชีตแล้ว' })).toBeVisible();
    expect(posts.map(post => post.action)).toEqual(['start', 'createTemplate', 'read', 'saveMap']);
    expect(posts[0]).toEqual({ action: 'start', back: 'connect_new' });
    await expect(page.getByRole('link', { name: 'กลับไปที่ LINE' })).toHaveCount(0);
    await clean(page);
    await page.getByRole('link', { name: 'กลับหน้าภาพรวม' }).click();
    await expect(page.getByTestId('setup-wheel')).toHaveAccessibleName('ตั้งค่าให้ครบ ทำแล้ว 1 จาก 3 ขั้นตอน');
    await expect((await openSteps(page)).getByTestId('setup-sheet')).toContainText('เชื่อม Google Sheet แล้ว');
  });
}

test('Google already allowed: the sheet is made without asking Google again', async ({ page }) => {
  await fakeBrowser(page);
  const { posts } = await open(page, '/dashboard', { connected: true });
  await (await openSteps(page)).getByRole('button', { name: 'สร้าง Google Sheet' }).click();
  await expect(page.getByRole('heading', { name: 'สร้างชีตแล้ว' })).toBeVisible();
  expect(posts.map(post => post.action)).toEqual(['createTemplate', 'read', 'saveMap']);
});

test('old records: the import opens; an existing Google Sheet opens the picker page; a press outside closes the list', async ({ page }) => {
  await fakeBrowser(page);
  await open(page, '/dashboard');
  await (await openSteps(page)).getByRole('button', { name: 'นำเข้าไฟล์' }).click();
  await expect(page.getByTestId('setup-panel')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.reload();
  await (await openSteps(page)).getByRole('button', { name: 'ใช้ Google Sheet เดิม' }).click();
  await expect(page.getByTestId('sheets-panel')).toBeVisible();
  await page.goto('/dashboard');
  await openSteps(page);
  await page.mouse.click(1300, 100);
  await expect(page.getByTestId('setup-panel')).toHaveCount(0);
});
