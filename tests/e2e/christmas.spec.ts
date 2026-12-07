import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The Christmas theme (owner's references of 2026-12-01): on by its dates, never over words or figures, gone afterwards.
test.use({ serviceWorkers: 'block' });
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'xmas@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const job = (id: string, value: number, received: number, day: string) => ({ id, name: id, client: 'ลูกค้าตัวอย่าง', type: 'Sponsored Post', creditTerm: 0, note: '', value, received, pending: value - received,
  status: received >= value ? 'done' : 'pending', paymentStatus: received >= value ? 'paid' : 'unpaid', isPosted: true, postDate: day, payDate: day });
async function start(page: Page, at: string, mode = 'light') {
  await page.clock.install({ time: new Date(at) });
  await page.addInitScript(m => { localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('krarok.season', 'christmas'); localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: m, asked: true }));
    localStorage.setItem('krarok_cookie_consent', JSON.stringify({ v: 1, stats: false, at: '2026-11-01T00:00:00Z' })); }, mode);
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
}
async function appRoutes(page: Page) {
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => route.fulfill({ json: { snapshot: { jobs: [job('รีวิวสินค้า', 2000, 2000, '2026-12-01'), job('ออกแบบโลโก้', 12000, 12000, '2026-11-10'), job('ถ่ายภาพ', 9500, 0, '2026-12-20')],
    expenses: [{ id: 'e', name: 'ค่าเช่า', amount: 12540, category: 'อื่นๆ', date: '2026-12-01' }], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
    statuses: [{ id: 'done', label: 'จ่ายครบ', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }], job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null },
    versions: { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } }, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } }));
}
async function openApp(page: Page, size: { width: number; height: number }, at: string, mode = 'light') {
  await start(page, at, mode);
  await appRoutes(page);
  await page.setViewportSize(size);
  await page.goto('/dashboard');
  await expect(page.locator('#work-value-label')).toBeVisible();
  await page.clock.runFor(3000);
}
/** Decorations drawn over the words or figures that must stay readable. */
const covered = (page: Page, art: string, words: string) => page.evaluate(([a, w]) => {
  const seen = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter(node => node.offsetParent !== null || getComputedStyle(node).position === 'fixed').map(node => ({ name: node.className || node.textContent || '', box: node.getBoundingClientRect() })).filter(item => item.box.width > 1);
  const textBox = (node: Element) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect(); };
  const texts = [...document.querySelectorAll(w)].map(node => ({ name: node.textContent || '', box: textBox(node) })).filter(item => item.box.width > 1);
  const hits: string[] = [];
  for (const x of seen(a)) for (const y of texts) if (x.box.left < y.box.right - 1 && y.box.left < x.box.right - 1 && x.box.top < y.box.bottom - 1 && y.box.top < x.box.bottom - 1) hits.push(`${x.name} / ${y.name}`);
  return hits;
}, [art, words] as const);

for (const { width, height, mode } of [{ width: 1440, height: 900, mode: 'light' }, { width: 1440, height: 900, mode: 'dark' }, { width: 1280, height: 800, mode: 'light' }, { width: 1024, height: 768, mode: 'light' }]) {
  test(`the overview at ${width} (${mode}): dressed up, every word and figure clear, everything still pressed`, async ({ page }) => {
    await openApp(page, { width, height }, '2026-12-10T05:00:00Z', mode);
    await expect(page.locator('html')).toHaveAttribute('data-season', 'christmas');
    await expect(page.locator('.xm-b-santa')).toBeVisible();
    await expect(page.locator('.xm-lights')).toHaveCount(0); // owner, 2026-12-04: the lights are off, the rest stays
    expect(await covered(page, '.xm-banner img, .xm-shell img', '.xm-work p, .xm-work button, .xm-work .rounded-full, #main-content h1, #main-content h2, #main-content header p')).toEqual([]);
    expect(await page.evaluate(() => [...document.querySelectorAll('.xm-shell, .xm-sidebar, .xm-banner')].every(node => node.getAttribute('aria-hidden') === 'true' && getComputedStyle(node).pointerEvents === 'none'))).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('aside').getByRole('button', { name: 'งาน', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'งาน', exact: true })).toBeVisible();
  });
}

for (const { width, height } of [{ width: 1440, height: 800 }, { width: 1200, height: 700 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`the landing at ${width}: the scene behind, nothing over the headline or the button`, async ({ page }) => {
    await start(page, '2026-12-10T05:00:00Z');
    await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
    await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 68, countedAt: '2026-12-10T05:00:00Z' } }));
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.locator('.cl-cta').waitFor();
    await page.clock.runFor(6000);
    await expect(page.locator('.xm-land')).toBeAttached();
    expect(await covered(page, '.xm-l-santa, .xm-l-gift, .xm-l-tree', '.cl-hero .cl-w, .cl-hero .cl-btn-label, .cl-signups-count')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // the start button adds เลขากระรอก in LINE since 2026-12-08, in a new tab
    await expect(page.locator('.cl-hero .cl-btn.is-big')).toHaveAttribute('href', /^https:\/\/line\.me\//);
    await expect(page.locator('.cl-hero .cl-btn.is-big')).toHaveAttribute('target', '_blank');
  });
}

// Owner, 2026-12-02: the whole theme on phones, and no ears outside the hat.
for (const { width, height, mode } of [{ width: 390, height: 844, mode: 'light' }, { width: 390, height: 844, mode: 'dark' }, { width: 320, height: 640, mode: 'light' }]) {
  test(`the phone overview at ${width} (${mode}): red and snow, words clear, the ears tucked in`, async ({ page }) => {
    await start(page, '2026-12-10T05:00:00Z', mode);
    await appRoutes(page);
    await page.setViewportSize({ width, height });
    await page.goto('/dashboard');
    await expect(page.locator('.ksm-start')).toBeVisible(); // หน้าแรก since 2026-12-06
    await page.clock.runFor(3000);
    await expect(page.locator('.xm-p-santa')).toBeVisible();
    await expect(page.locator('.xm-phone')).toBeVisible();
    // Measured in the app's own typeface: before the font arrives the stand-in letters are wider (2026-12-07 run).
    await page.evaluate(() => document.fonts.ready);
    expect(await covered(page, '.xm-phone-top img', '.ksm-wordmark, .ksm-hello-text small, .ksm-hello-text b, .ksm-header .ksm-iconbtn')).toEqual([]);
    // the trees stand behind the bar, whose words lie on its own glass
    expect(await page.evaluate(() => Number(getComputedStyle(document.querySelector('.ksm-nav')!).zIndex) > Number(getComputedStyle(document.querySelector('.xm-phone')!).zIndex))).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll('.xm-ears')].every(node => getComputedStyle(node).display === 'none'))).toBe(true);
    expect(await page.evaluate(() => [...document.querySelectorAll('.xm-phone, .xm-phone-top')].every(node => node.getAttribute('aria-hidden') === 'true' && getComputedStyle(node).pointerEvents === 'none'))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'งาน', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'งานของฉัน' })).toBeVisible();
  });
}

test('on 28 December it is gone by itself', async ({ page }) => {
  await openApp(page, { width: 1440, height: 900 }, '2026-12-27T17:00:01Z');
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'christmas');
  await expect(page.locator('[class^="xm-"]:is(.xm-shell, .xm-sidebar, .xm-banner)')).toHaveCount(0);
});

test('a page left open past midnight goes back to normal by itself, without a reload', async ({ page }) => {
  await openApp(page, { width: 1440, height: 900 }, '2026-12-27T16:58:00Z'); // 23:58 on 27 December in Bangkok
  await expect(page.locator('.xm-b-santa')).toBeVisible();
  await page.clock.fastForward('03:00');
  await expect(page.locator('html')).not.toHaveAttribute('data-season', 'christmas');
  for (const part of ['.xm-b-santa', '.xm-sidebar', '.xm-mascot-hat']) await expect(page.locator(part).first()).toBeHidden();
  await expect(page.locator('.xm-work')).not.toHaveCSS('background-image', /196, 30, 30/);
});

// Owner, 2026-12-02: "อย่าให้อะไรมาบังโลโก้".
for (const { name, size, path, logo } of [{ name: 'computer', size: { width: 1440, height: 900 }, path: '/dashboard', logo: '.app-sidebar .krarok-brand-lockup' }, { name: 'phone', size: { width: 390, height: 844 }, path: '/dashboard', logo: '.ksm-brand' }, { name: 'landing', size: { width: 1440, height: 800 }, path: '/', logo: '.cl-logo' }]) {
  test(`nothing on or over the logo (${name})`, async ({ page }) => {
    await start(page, '2026-12-10T05:00:00Z');
    if (path === '/') await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } })); else await appRoutes(page);
    await page.setViewportSize(size);
    await page.goto(path);
    await expect(page.locator(logo).first()).toBeVisible();
    await page.clock.runFor(4000);
    const problems = await page.evaluate(selector => {
      const brand = document.querySelector<HTMLElement>(selector)!, box = brand.getBoundingClientRect();
      const out = [...document.querySelectorAll<HTMLElement>('.xm-shell img, .xm-sidebar img, .xm-phone-top img, .xm-land > img')].filter(node => { const b = node.getBoundingClientRect(); return b.width > 0 && b.left < box.right && box.left < b.right && b.top < box.bottom && box.top < b.bottom; }).map(node => node.className);
      for (const part of ['::before', '::after']) if (getComputedStyle(brand, part).backgroundImage.includes('/season/')) out.push(part);
      return out;
    }, logo);
    expect(problems).toEqual([]);
  });
}
