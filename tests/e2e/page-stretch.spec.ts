import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// Owner, 2026-12-25, an iPad pulled down and sideways: "แก้ตรงนี้หน่อย เห็นป่ะว่ามันยืดได้ ปรับหน้าให้มันพอดีทั้งไอแพด และมือถือ".
// The app is one fixed screen on every size: the document never moves, the page stops at its ends instead of stretching,
// nothing is wider than its page, and an iPad's sidebar shows its account card whole.
test.use({ serviceWorkers: 'block', hasTouch: true });

// Unreleased pages open for the owner's account only (2026-11-04); this account plays the owner, whose menu is the longest.
const user = { adminLevel: 'owner', id: '11111111-1111-4111-8111-111111111111', email: 'stretch@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const job = (i: number) => ({ id: `j${i}`, name: ['รีวิวลิปเซรั่ม สีชมพูกุหลาบ', 'งาน 12 คลิปสั้นของร้านกาแฟเดือนธันวาคม', 'โลโก้ร้านกาแฟ'][i % 3], client: 'บริษัท ตัวอย่าง จำกัด', type: 'Design', value: 1200 * (i + 1), received: i > 1 ? 1200 * (i + 1) : 0, pending: i > 1 ? 0 : 1200 * (i + 1), status: i > 1 ? 'done' : 'pending', paymentStatus: i > 1 ? 'paid' : 'unpaid', isPosted: i > 1, creditTerm: 7, note: '', whtRate: 0, whtAmount: 0, postDate: '2026-12-16', payDate: '2026-12-23', ...(i > 1 ? {} : { workStage: 'st-1' }), ...(i === 1 ? { parts: Array.from({ length: 12 }, (_, n) => ({ id: `p-${n}`, name: `คลิป ${n + 1}` })) } : {}) });
const jobs = Array.from({ length: 24 }, (_, i) => job(i));
const versions = { cashflow_jobs: Object.fromEntries(jobs.map(j => [j.id, 1])), cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const snapshot = { jobs, expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', workStages: [{ id: 'st-1', label: 'กำลังทำ', tone: 1 }], boardLook: { cover: 'seadesk' } }, statuses: [], job_types: ['Design'], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };

async function open(page: Page, width: number, height: number, path: string) {
  await page.clock.install({ time: new Date('2026-12-12T05:00:00Z') });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/popup-banners', route => route.fulfill({ json: { banners: [] } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot, versions, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } }));
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await page.locator('#app-splash').waitFor({ state: 'detached' });
  await expect(page.locator('#main-content')).toBeVisible();
}

const hold = (page: Page) => page.evaluate(() => {
  const main = document.querySelector<HTMLElement>('#main-content')!, css = getComputedStyle(main), root = document.documentElement;
  const right = main.getBoundingClientRect().left + main.clientWidth;
  return {
    page: { sideways: css.overflowX, x: css.overscrollBehaviorX, y: css.overscrollBehaviorY },
    document: [root, document.body].map(el => { const s = getComputedStyle(el); return `${s.overflowY} ${s.overscrollBehaviorX} ${s.overscrollBehaviorY}`; }),
    taller: root.scrollHeight - innerHeight,
    // The page cannot be scrolled sideways any more, so nothing may stand past its edge, out of reach.
    wider: main.scrollWidth - main.clientWidth,
    past: main.scrollWidth > main.clientWidth ? [...main.querySelectorAll<HTMLElement>('*')].filter(el => el.getBoundingClientRect().right > right + 1).slice(0, 4).map(el => `${el.tagName} ${el.className}`) : [],
  };
});
const HELD = { page: { sideways: 'hidden', x: 'none', y: 'none' }, document: ['hidden none none', 'hidden none none'], taller: 0, wider: 0, past: [] };
const PAGES = ['/jobs', '/calendar?view=board', '/calendar?view=calendar', '/calendar?view=timeline', '/receivables', '/incomeExpense', '/report', '/tax', '/invoice', '/vault', '/wht50', '/plans', '/settings', '/dashboard'];

// iPad Pro 11 and iPad mini lying down under the status bar, upright, and two phones.
for (const [name, width, height] of [['iPad lying down', 1194, 802], ['iPad mini lying down', 1133, 712], ['iPad upright', 834, 1162], ['iPad mini upright', 744, 1101], ['phone', 390, 844], ['small phone', 320, 640]] as const) {
  test(`${name} ${width}x${height}: no page stretches or slides sideways`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, width, height, '/dashboard');
    for (const path of PAGES) {
      await page.evaluate(to => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, path);
      await page.clock.runFor(1200);
      await expect.poll(() => hold(page), { message: path }).toEqual(HELD);
    }
  });
}

// iPad Pro 11, iPad Air and iPad 10.2 lying down, as high as they are under the status bar.
for (const [width, height] of [[1194, 802], [1180, 788], [1080, 778]] as const) {
  test(`iPad ${width}x${height}: the sidebar shows the account card whole`, async ({ page }, testInfo) => {
    await open(page, width, height, '/jobs');
    const side = page.locator('.app-sidebar');
    await expect(side.locator('.app-account-card')).toBeVisible();
    expect(await side.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`ipad-${width}.png`) });
  });
}

// Lying down beside the sidebar the ✕ of a finger made the table 81px too wide, and the last column was cut.
for (const width of [1112, 1133, 1180, 1194, 1210]) {
  test(`iPad ${width} lying down: the job table fits the page, ⋯ included`, async ({ page }) => {
    await open(page, width, 790, '/jobs');
    await expect(page.locator('.wb-tablebox')).toBeVisible();
    await expect.poll(() => page.locator('.wb-tablebox').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const row of await page.getByTestId('table-row').all()) expect(await row.locator('.wb-name > span').evaluate(el => el.clientWidth)).toBeGreaterThan(40);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('iPad browser with its own bar over the foot: the app is as high as what is seen', async ({ page }) => {
  await open(page, 1194, 834, '/jobs');
  await page.evaluate(() => document.documentElement.style.setProperty('--ksm-vh', '770px'));
  const foot = (selector: string) => page.locator(selector).evaluate(el => Math.round(el.getBoundingClientRect().bottom));
  expect(await foot('.app-shell')).toBe(770);
  expect(await foot('.asx-panel-host')).toBe(758);
  expect(await foot('.app-sidebar')).toBe(750);
});

for (const [width, height] of [[1194, 802], [834, 1162]] as const) {
  test(`iPad ${width}x${height}: the full chat fills the screen and its message box is in sight`, async ({ page }, testInfo) => {
    await open(page, width, height, '/assistant');
    const chat = page.locator('.asx-panel-host .asx').first();
    await expect(chat).toBeVisible();
    await expect(chat.getByRole('textbox').last()).toBeInViewport({ ratio: 1 });
    const box = (await chat.boundingBox())!;
    expect(Math.round(box.y + box.height)).toBeGreaterThan(height - 60);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(height);
    await page.screenshot({ path: testInfo.outputPath(`chat-${width}.png`) });
  });
}
