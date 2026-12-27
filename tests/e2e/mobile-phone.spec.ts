import { expect, test, type Page } from '@playwright/test';
import { openPhoneMenu } from './phoneMenu';
import { textOverlapIssues } from './textOverlap';

// Phone checks from the owner's rounds of 2026-10-20:
// - the overview card with large amounts keeps its layout and every figure stays whole, only smaller,
//   from hundreds of thousands to hundreds of millions, on a 390px and a 320px phone;
// - the Pro package page can be reached from the phone menu, as from the desktop sidebar.

test.use({ serviceWorkers: 'block' });

const user = { id: '11111111-1111-4111-8111-111111111111', email: 'large-amounts@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const today = new Date();
const day = (offset: number) => { const d = new Date(today); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function snapshot(scale: number) {
  const job = (id: string, name: string, value: number, received: number) => ({
    id, name, client: 'ลูกค้าตัวอย่าง', type: 'Sponsored Post', creditTerm: 0, note: '', value: value * scale, received: received * scale, pending: (value - received) * scale,
    status: received >= value ? 'done' : received ? 'partial' : 'pending', paymentStatus: received >= value ? 'paid' : received ? 'partial' : 'unpaid',
    isPosted: true, postDate: day(0), payDate: day(0),
  });
  return {
    jobs: [job('a', 'รีวิวสินค้า', 18_000, 18_000), job('b', 'ถ่ายภาพแคมเปญ', 12_000, 5_000), job('c', 'ออกแบบโลโก้', 9_500, 0)],
    expenses: [{ id: 'e1', name: 'ค่าอุปกรณ์', category: 'Other', amount: 1_899 * scale, date: day(0) }],
    goals: [], invoices: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 20_000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' },
    statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'partial', label: 'มัดจำแล้ว', behavior: 'partial' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }],
    job_types: ['Sponsored Post'], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null,
  };
}

async function mock(page: Page, scale: number, subscription: Record<string, unknown> = { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' }) {
  await page.addInitScript(() => localStorage.setItem('cashflow_language', 'th'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ status: 501, json: { error: 'Unmocked test endpoint' } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/account', route => route.fulfill({ json: { backupEmail: null } }));
  await page.route('**/api/usage-analytics', route => route.fulfill({ json: { ok: true } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true } : {
    snapshot: snapshot(scale),
    versions: { cashflow_jobs: { a: 1, b: 1, c: 1 }, cashflow_expenses: { e1: 1 }, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
    subscription,
  } }));
}

async function open(page: Page, scale: number, subscription?: Record<string, unknown>) {
  await mock(page, scale, subscription);
  await page.goto('/dashboard/large-amounts');
  // A phone opens on หน้าแรก (2026-12-06); the figures these checks read are on การเงิน.
  await expect(page.locator('.ksm-start, [data-metric="work"]').first()).toBeVisible();
  if (await page.locator('.ksm-start').count()) await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'การเงิน', exact: true }).click();
  await expect(page.locator('[data-metric="work"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Four jobs owed: last month's, this month's, next month's and one with no day set, ฿17,000 in all. */
async function owedOverMonths(page: Page) {
  await page.addInitScript(email => { const d = new Date().toISOString().split('T')[0]; sessionStorage.setItem(`cashflow_queue_checked_${email}_${d}`, '1'); }, user.email);
  await mock(page, 1);
  const job = (id: string, name: string, value: number, payDate: string | null, postDate: string) => ({
    id, name, client: 'ลูกค้าตัวอย่าง', type: 'Sponsored Post', creditTerm: 0, note: '', value, received: 0, pending: value, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate, payDate });
  const jobs = [job('a', 'งานเดือนก่อน', 5_000, day(-40), day(-45)), job('b', 'งานเดือนนี้', 4_000, day(0), day(0)), job('c', 'งานเดือนหน้า', 6_000, day(40), day(-45)), job('d', 'งานไม่มีวัน', 2_000, null, day(-45))];
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true } : {
    snapshot: { ...snapshot(1), jobs, expenses: [] },
    versions: { cashflow_jobs: { a: 1, b: 1, c: 1, d: 1 }, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
    subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' },
  } }));
}

/** Every figure on the card whose text does not fit its box (shown with "…"). */
const cutFigures = (page: Page) => page.locator('.ksm-hero [data-metric]').evaluateAll(nodes =>
  nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent));

for (const width of [390, 320]) {
  test(`${width}px phone: same card layout, every digit shown, from hundreds of thousands to hundreds of millions`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const sizes: number[] = [];
    for (const scale of [10, 1_000, 10_000]) {
      await open(page, scale);
      // the work value is 39,500 × scale, every digit
      await expect(page.locator('[data-metric="work"]')).toHaveText(`฿${(39_500 * scale).toLocaleString('en-US')}`);
      await expect.poll(() => cutFigures(page)).toEqual([]);
      // the layout never changes: the pill beside the figure, the three figures in one row
      const figure = (await page.locator('.ksm-net').boundingBox())!;
      const pill = (await page.locator('.ksm-trend').boundingBox())!;
      expect(pill.x).toBeGreaterThan(figure.x + figure.width - 1);
      expect(Math.abs((pill.y + pill.height / 2) - (figure.y + figure.height / 2))).toBeLessThan(figure.height / 2);
      const tops = await page.locator('.ksm-hero-metrics > button').evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      // the three share one size
      const metricSizes = await page.locator('.ksm-hero-metrics b').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontSize));
      expect(new Set(metricSizes).size).toBe(1);
      sizes.push(parseFloat(metricSizes[0]));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // the bar it closes into shows the figure whole as well
      await page.evaluate(() => document.getElementById('main-content')!.scrollTo({ top: 400 }));
      await expect.poll(() => cutFigures(page)).toEqual([]);
      await expect.poll(async () => { const box = await page.locator('.ksm-net').boundingBox(); return box ? Math.round(box.x + box.width) : 9999; }).toBeLessThanOrEqual(width);
    }
    // only longer amounts get smaller
    expect(sizes[0]).toBeGreaterThanOrEqual(sizes[1]);
    expect(sizes[1]).toBeGreaterThan(sizes[2]);
  });
}

// The overview's รายการล่าสุด (owner, 2026-10-28: "ไอที่ว่าเป็นรายจ่ายมันยังเป็นกระเป๋าเงินอยู่ในบางส่วนของประวัติ"): an
// expense shows the falling line of เพิ่มรายจ่าย, not a wallet; money in keeps its arrow.
test('390px phone: an expense in รายการล่าสุด has the falling-line icon, not a wallet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  const list = page.getByRole('list', { name: 'รายการล่าสุด' });
  const expense = list.locator('li.is-out', { hasText: 'ค่าอุปกรณ์' });
  await expect(expense).toBeVisible();
  // การเงิน no longer carries the เพิ่มรายจ่าย shortcut (2026-12-06), so the falling line is the icon set's own drawing.
  const trendDown = '<path d="M16 17h6v-6"></path><path d="m22 17-8.5-8.5-5 5L2 7"></path>';
  expect(await expense.locator('.ksm-activity-icon svg').innerHTML()).toBe(trendDown);
  for (const income of await list.locator('li.is-in .ksm-activity-icon svg').all()) expect(await income.innerHTML()).not.toBe(trendDown);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.evaluate(() => document.getElementById('main-content')!.scrollTo({ top: 99999 }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('phone-recent-expense-icon.png') });
});

// Owner, 2026-12-04: LINE is for every account, so section 04 is LINE และเลขากระรอก (was แพ็กเกจ Pro from 2026-11-01);
// the package row and the plan's space moved to บัญชีและการตั้งค่า.
test('390px phone: the menu\'s LINE section is for everyone, and the package lives under บัญชีและการตั้งค่า', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // a Free account past its trial
  await open(page, 1, { status: 'inactive', plan: null, current_period_end: null });
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await expect(menu.getByText('แพ็กเกจ Pro', { exact: true })).toHaveCount(0);
  await menu.getByText('LINE และเลขากระรอก', { exact: true }).click();
  const line = menu.locator('details[open]');
  await expect(line).toContainText('เชื่อม LINE ได้ทุกบัญชี');
  await expect(line.getByRole('button', { name: /เชื่อมต่อ LINE/ })).toBeVisible();
  await expect(line.getByRole('button', { name: /เชื่อมต่อ LINE/ })).not.toContainText('ต้องใช้');
  await expect(line.getByRole('button', { name: /^การแจ้งเตือน/ })).toBeVisible();
  await expect(line.getByRole('button', { name: /ดูราคาและอัปเกรด/ })).toHaveCount(0);
  await menu.getByText('บัญชีและการตั้งค่า', { exact: true }).click();
  const account = menu.locator('details[open]');
  const plans = account.getByRole('button', { name: /ดูราคาและอัปเกรด/ });
  await expect(plans).toContainText('FREE');
  await expect(account.getByRole('button', { name: /^คลังเอกสาร/ })).toContainText('100 MB');
  await plans.click();
  await expect(page).toHaveURL(/\/plans\//);
  await expect(page.locator('.ksm-toolhero').getByRole('heading', { name: 'แพ็กเกจ Pro', exact: true })).toBeVisible();
});

// งาน layered like the overview (owner, 2026-10-20): the bar's terracotta runs on behind the title and
// half of a summary card. Since 2026-12-22 (owner's pick, design 3) the card is a ring of how many jobs each stage has, with
// the money of each stage under its name; each stage adds up the jobs its tab lists, and tapping it opens that tab.
for (const width of [390, 320]) {
  test(`${width}px phone: งาน has the overview's terracotta header and a summary that follows its tabs`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, 1);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'งาน', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'งานของฉัน' })).toBeVisible();
    await expect(page.locator('header.ksm-header')).toHaveClass(/is-hero/);
    const summary = page.getByRole('group', { name: 'สรุปงาน' });
    // b ฿7,000 and c ฿9,500 still to receive; a ฿18,000 received; nothing in progress, nothing late
    await expect(summary.locator('[data-metric="count"]')).toHaveText('3 งาน');
    await expect(summary.locator('[data-metric="waiting_payment"]')).toHaveText('฿16,500');
    // The month is this one; what is owed is counted whatever its month (owner, 2026-12-27), and says so.
    await expect(summary.getByRole('button', { name: /^รอรับทุกเดือน/ })).toContainText('2 งาน');
    await expect(summary.locator('img[src*="mascot/working"]')).toBeVisible();
    await expect(summary.getByRole('button', { name: /^กำลังทำ ฿0 / })).toBeVisible();
    await expect(summary.getByRole('button', { name: /^รอรับทุกเดือน ฿16,500 / })).toBeVisible();
    await expect(summary.getByRole('button', { name: /^ปิดงานแล้ว ฿18,000 / })).toBeVisible();
    await expect(summary).toContainText('ไม่มีงานเลยกำหนด');

    // One layer with the bar: the terracotta starts right under it, and the card sits half on it.
    const bar = (await page.locator('header.ksm-header').boundingBox())!;
    const backdrop = page.locator('.ksm-pagehero .ksm-hero-backdrop');
    const clip = page.locator('.ksm-pagehero .ksm-hero-clip');
    expect(Math.abs((await backdrop.boundingBox())!.y - (bar.y + bar.height))).toBeLessThanOrEqual(1);
    const opened = (await clip.boundingBox())!;
    const backdropBottom = () => backdrop.boundingBox().then(box => box!.y + box!.height);
    expect(await backdropBottom()).toBeGreaterThan(opened.y + 40);
    expect(await backdropBottom()).toBeLessThan(opened.y + opened.height - 40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // Scrolling the list closes the card into a bar under the top bar, as on the overview; back at the top it opens again.
    const main = page.locator('#main-content');
    await main.evaluate(el => el.scrollTo(0, 600));
    await expect.poll(async () => Math.round((await clip.boundingBox())!.height)).toBe(64);
    const closed = (await clip.boundingBox())!;
    expect(closed.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(closed.y).toBeLessThan(bar.y + bar.height + 16);
    expect(await backdropBottom()).toBeGreaterThan(closed.y + closed.height);
    await main.evaluate(el => el.scrollTo(0, 0));
    await expect.poll(async () => Math.round((await clip.boundingBox())!.height)).toBe(Math.round(opened.height));

    // A stage opens its tab; tapping it again shows every job.
    const cards = page.locator('.ksm-jobcard');
    await expect(cards).toHaveCount(3);
    // Money in from the card itself: the rest after a deposit (b), the full amount once delivered (c).
    await expect(cards.filter({ hasText: 'ถ่ายภาพแคมเปญ' }).getByRole('button', { name: 'รับส่วนที่เหลือ · ถ่ายภาพแคมเปญ' })).toBeVisible();
    await expect(cards.filter({ hasText: 'รีวิวสินค้า' }).locator('.ksm-receive')).toHaveCount(0);
    await cards.filter({ hasText: 'ออกแบบโลโก้' }).getByRole('button', { name: 'รับเงิน · ออกแบบโลโก้' }).click();
    const pay = page.getByRole('dialog').filter({ hasText: 'ออกแบบโลโก้' });
    await expect(pay.getByRole('radio', { name: 'รับเงินครบ' })).toHaveAttribute('aria-checked', 'true');
    await expect(pay.getByRole('radio', { name: 'รับมัดจำ / บางส่วน' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pay).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'แก้ไขงาน' })).toHaveCount(0); // the button does not open the job
    await summary.getByRole('button', { name: /^รอรับทุกเดือน/ }).click();
    await expect(page.getByRole('tab', { name: /^รอรับ/ })).toHaveAttribute('aria-selected', 'true');
    await expect(summary.getByRole('button', { name: /^รอรับเงิน/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(cards).toHaveCount(2);
    await summary.getByRole('button', { name: /^รอรับเงิน/ }).click();
    await expect(page.getByRole('tab', { name: /^ทั้งหมด/ })).toHaveAttribute('aria-selected', 'true');
    await expect(cards).toHaveCount(3);

    // The period pill opens the month choice; the filter note only shows for a search or filters.
    await expect(page.locator('.ksm-filter-note')).toHaveCount(0);
    await summary.getByRole('button', { name: 'ช่วงเวลา: เดือนนี้' }).click();
    await page.getByRole('dialog', { name: 'เลือกช่วงเวลา' }).getByRole('button', { name: 'เดือนทั้งหมด', exact: true }).click();
    await expect(summary.getByRole('button', { name: 'ช่วงเวลา: เดือนทั้งหมด' })).toBeVisible();
    await page.getByRole('textbox', { name: 'ค้นหางาน' }).fill('ออกแบบ');
    await expect(summary.locator('[data-metric="count"]')).toHaveText('1 งาน');
    await expect(summary.locator('[data-metric="waiting_payment"]')).toHaveText('฿9,500');
    await expect(page.locator('.ksm-filter-note')).toBeVisible();
  });
}

// Owner, 2026-11-01 ("ตรงปฏิทินมันแอบไม่สวย"): the overview's month pill opened a box that ran past the screen's right edge
// and pushed the whole page sideways. On phones it is now a sheet from the bottom: it fits the screen, the page never
// scrolls sideways, and picking a month closes it.
for (const width of [390, 320]) test(`${width}px phone: the month chooser is a sheet from the bottom that fits the screen`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await open(page, 1);
  const pill = page.getByRole('button', { name: /ช่วงเวลาที่แสดง/ }).first();
  await expect(pill).toBeVisible();
  const shown = await pill.innerText();
  await pill.click();
  const sheet = page.getByRole('dialog', { name: 'เลือกเดือน' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.ksm-monthsheet-grid button')).toHaveCount(12);
  // The sheet comes up on a spring: it is measured once it has come to rest, not 300 ms in (read 1 to 3px low there about four times in ten).
  await expect.poll(async () => { const at = (await sheet.boundingBox())!; return at.y + at.height; }).toBeLessThanOrEqual(844 + 0.5);
  const box = (await sheet.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  // the selected month is marked; the next year's January changes the month shown and closes the sheet
  await expect(sheet.locator('.ksm-monthsheet-grid button.is-selected')).toHaveCount(1);
  await sheet.getByRole('button', { name: 'ปีถัดไป' }).click();
  await sheet.getByRole('button', { name: /^มกราคม/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(pill).not.toHaveText(shown);
  // back to this month from the sheet's own button; the backdrop closes it too
  await pill.click();
  await page.getByRole('dialog', { name: 'เลือกเดือน' }).getByRole('button', { name: 'กลับมาเดือนนี้' }).click();
  await expect(pill).toHaveText(shown);
  await pill.click();
  await expect(page.getByRole('button', { name: 'กลับมาเดือนนี้' })).toBeDisabled();
  await page.mouse.click(width / 2, 40);
  await expect(page.getByRole('dialog', { name: 'เลือกเดือน' })).toHaveCount(0);
});

test('320px phone: งาน summary keeps every digit of hundreds of millions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await open(page, 10_000);
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'งาน', exact: true }).click();
  const summary = page.getByRole('group', { name: 'สรุปงาน' });
  await expect(summary.locator('[data-metric="waiting_payment"]')).toHaveText('฿165,000,000');
  await expect(summary.locator('[data-metric="closed"]')).toHaveText('฿180,000,000');
  await page.evaluate(() => document.fonts.ready);
  const cut = await summary.locator('[data-metric]').evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent));
  expect(cut).toEqual([]);
});

test('iPad width: งาน keeps the computer layout, without the phone header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1); // on a phone first: open() waits for the phone overview's card
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { name: /^งาน/ }).first()).toBeVisible();
  await expect(page.locator('.ksm-pagehero')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'เพิ่มงาน', exact: true }).first()).toBeVisible();
});

test('390px phone: the bottom bar has ปฏิทิน instead of รอรับ, and เงินรอรับ is in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  const nav = page.getByRole('navigation', { name: 'เมนูหลัก' });
  await expect(nav.getByRole('button', { name: 'รอรับ', exact: true })).toHaveCount(0);
  await nav.getByRole('button', { name: 'ปฏิทิน', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'งานของฉัน', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'ปฏิทิน', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: /เครื่องมือทั้งหมด/ })).toHaveCount(0); // a bottom-bar page, not a tool page
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await menu.getByRole('textbox').fill('รอรับ');
  await menu.getByRole('button', { name: /^เงินรอรับ/ }).click();
  await expect(page.getByRole('heading', { name: 'เงินรอรับ', exact: true })).toBeVisible();
});

// Owner, 2026-12-07 "ด้านล่าง ... ไม่ควรดึงแบบนี้ได้": the phone app is one fixed screen; the page under it cannot be pulled.
test('390px phone: the page itself never scrolls or bounces, only the content inside', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await expect(page.locator('html')).toHaveClass(/ksm-app-locked/);
  const css = await page.evaluate(() => ({ html: getComputedStyle(document.documentElement).overflowY, body: getComputedStyle(document.body).overflowY, bounce: getComputedStyle(document.body).overscrollBehaviorY }));
  expect(css).toEqual({ html: 'hidden', body: 'hidden', bounce: 'none' });
  await page.mouse.move(195, 600);
  await page.mouse.wheel(0, 3000);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('navigation', { name: 'เมนูหลัก' })).toBeInViewport();
});

// Owner, 2026-12-10, a screenshot from a phone browser: the bottom bar sat behind the browser's own toolbar. That browser
// draws its toolbar over the page while 100dvh still counts the strip under it; only pinned pieces stayed in view. The
// phone layout now takes the height a pinned box gets (app/visibleHeight.ts). Here the pinned box is made 70px shorter
// than the window, as that browser does, and the whole bottom bar must stay above the covered strip.
test('390px phone: a browser toolbar over the bottom of the page never hides the bottom bar', async ({ page }) => {
  const covered = 70;
  await page.addInitScript(strip => {
    const read = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const box = read.call(this);
      const style = (this as HTMLElement).style;
      if (style?.position === 'fixed' && style.top === '0px' && style.bottom === '0px' && style.width === '0px') return new DOMRect(box.x, box.y, box.width, window.innerHeight - strip);
      return box;
    };
  }, covered);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ksm-vh').trim())).toBe(`${844 - covered}px`);
  const nav = page.getByRole('navigation', { name: 'เมนูหลัก' });
  await expect(nav).toBeVisible();
  const box = (await nav.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(844 - covered);
  expect(box.y + box.height).toBeGreaterThan(844 - covered - 40); // still at the bottom, just above the toolbar
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('390px phone: where 100dvh is right, the bottom bar stays exactly where it was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ksm-vh').trim())).toBe('844px');
  const box = (await page.getByRole('navigation', { name: 'เมนูหลัก' }).boundingBox())!;
  // 68px tall, 16px above the bottom (no home-bar inset in this browser).
  expect(Math.round(box.y + box.height)).toBe(844 - 16);
  // Turning the phone or a toolbar sliding away resizes the window: the layout follows.
  await page.setViewportSize({ width: 390, height: 700 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ksm-vh').trim())).toBe('700px');
  await expect.poll(async () => Math.round(((await page.getByRole('navigation', { name: 'เมนูหลัก' }).boundingBox())!).y + 68)).toBe(700 - 16);
});

// รายงาน opened to every account on 2026-11-20 (owner: "รายงาน ปล่อยให้คนธรรมดาใช้เลย"): on a phone it sits in the menu's
// เอกสาร section, after ติดตามใบ 50 ทวิ, so เงินรอรับ and รายจ่าย still open with one tap; the admin-only tools stay hidden.
test('390px phone: an ordinary account finds รายงาน in the menu under เอกสาร and opens it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await expect(menu.getByRole('button', { name: /^เงินรอรับ/ })).toBeVisible();
  await menu.locator('details', { hasText: 'ใบเสนอราคาและใบเสร็จรับเงิน' }).locator('summary').click();
  const documents = menu.locator('details[open]');
  const rows = await documents.getByRole('button').evaluateAll(nodes => nodes.map(node => node.querySelector('b')?.textContent || ''));
  // ภาษี follows รายงาน since 2026-12-07 (it was in an admin-labelled group).
  expect(rows.slice(-2)).toEqual(['รายงาน', 'ภาษี']);
  await documents.getByRole('button', { name: /^รายงาน/ }).click();
  await expect(page.getByRole('heading', { name: 'รายงาน', exact: true })).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
});

// ตารางงาน layered like the overview and งาน (owner, 2026-10-20; rebuilt 2026-12-14, designs A and B): the same terracotta
// header with a รายการ / เดือน switch, one box with the month's money still to receive, and every row saying what it is.
for (const width of [390, 320]) {
  test(`${width}px phone: ปฏิทิน's สัปดาห์ and เดือน share the overview's header, and every row says what it is`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, 1);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'ปฏิทิน', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'งานของฉัน', exact: true })).toBeVisible();
    await expect(page.locator('header.ksm-header')).toHaveClass(/is-hero/);
    const views = page.getByRole('tablist', { name: 'มุมมองงาน' }), span = page.getByRole('group', { name: 'ช่วงของปฏิทิน' });
    await expect(views.getByRole('tab', { name: 'ปฏิทิน', exact: true })).toHaveAttribute('aria-selected', 'true');
    await span.getByRole('button', { name: 'สัปดาห์' }).click();
    // One box, nothing else on it: b ฿7,000 and c ฿9,500 are due this month, as on the เงินรอรับ page; nothing overdue.
    const box = page.locator('.ksm-toolhero .ksm-hero');
    await expect(box.locator('[data-metric]')).toHaveCount(1);
    await expect(box.locator('[data-metric="work"]')).toHaveText('฿16,500');
    await expect(box.locator('.ksm-hero-side')).toHaveCount(0);
    expect((await box.boundingBox())!.height).toBeLessThan(130);
    // wholly on the terracotta, which ends a little below it in one piece with the bar (no edge crossing the box)
    const backdrop = page.locator('.ksm-toolhero .ksm-hero-backdrop');
    const bandBottom = async () => { const b = (await backdrop.boundingBox())!; return b.y + b.height; };
    const boxRect = (await box.boundingBox())!;
    expect(await bandBottom()).toBeGreaterThan(boxRect.y + boxRect.height + 8);
    expect(await bandBottom()).toBeLessThan(boxRect.y + boxRect.height + 24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // รายการ: the week strip, today chosen, and today's rows: what each is, the name and the money
    await expect(span.getByRole('button', { name: 'สัปดาห์' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ksm-sched-days > button')).toHaveCount(7);
    await expect(page.locator('.ksm-sched-days > button.is-today')).toHaveAttribute('aria-pressed', 'true');
    const todayList = page.locator('.ksm-sched-day.is-today');
    await expect(todayList.locator('h3')).toContainText('วันนี้');
    await expect(todayList.locator('.ksm-sched-row.is-paid .ksm-sched-amount').first()).toContainText('+฿');
    await expect(todayList.locator('.ksm-sched-row.is-paid .ksm-sched-kind').first()).toHaveText('รับเงินแล้ว');
    await expect(todayList.locator('.ksm-sched-row.is-post').first()).toContainText('ส่งงาน');
    await expect(todayList.locator('.ksm-sched-row.is-due .ksm-sched-kind').first()).toHaveText('ครบกำหนดรับเงิน');
    expect(await textOverlapIssues(page)).toEqual([]);

    // a row opens the job's peek card
    await todayList.locator('.ksm-sched-row.is-due').first().click();
    await expect(page.getByRole('button', { name: /แก้ไข/ }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // ปฏิทิน: a number and short tags in each day (money first, "+N" past two); the box closes to one line
    await span.getByRole('button', { name: 'เดือน' }).click();
    await expect(views.getByRole('tab', { name: 'ปฏิทิน', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.ksm-sched-cells > button')).toHaveCount(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate());
    const todayCell = page.locator('.ksm-sched-cells > button.is-today');
    await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
    await expect(todayCell.locator('.ksm-sched-tag').first()).toHaveText('฿16.5K');
    await expect(todayCell.locator('.ksm-sched-tag.is-more')).toHaveText('+2');
    await expect(page.locator('.ksm-toolhero .ksm-hero.is-compact')).toBeVisible();
    expect((await box.boundingBox())!.height).toBeLessThanOrEqual(72);
    await expect(box.locator('[data-metric="work"]')).toHaveText('฿16,500');
    await expect(page.locator('.ksm-sched-key')).toContainText('เงินจะเข้า / รับแล้ว');
    await expect(page.locator('.ksm-sched-list .ksm-sched-day')).toHaveCount(1);
    for (const tag of await page.locator('.ksm-sched-tag').all()) expect(await tag.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);

    // the box opens เงินรอรับ
    await box.getByRole('button', { name: /^เงินรอรับ .* ฿16,500 · ดูรายการ$/ }).click();
    await expect(page.getByRole('heading', { name: 'เงินรอรับ', exact: true })).toBeVisible();
  });
}

// การเงิน (owner, 2026-12-15: "ทำเป็นปุ่มไอคอนในการกดก็ได้ ... แบบหนึ่งก็สวย ... เอาไอ้เงากระรอกข้างหลังออกด้วย"): the money pages
// as หน้าแรก's round discs in one row, each opening its own page; no faint squirrel behind the greeting.
for (const width of [390, 320]) {
  test(`${width}px phone: การเงิน has the money pages as round icon buttons`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, 1);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'การเงิน', exact: true }).click();
    const menu = page.getByRole('navigation', { name: 'เมนูการเงิน' });
    await expect(menu.getByRole('button')).toHaveText(['เงินรอรับ', 'รายจ่าย', 'รายงาน', 'ภาษี']);
    await expect(menu.locator('.ksm-start-disc svg')).toHaveCount(4);
    const tops = await menu.getByRole('button').evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(page.locator('.ksm-header .ksm-header-mascot, .ksm-header .mascot, .ksm-moneytiles')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    await menu.getByRole('button', { name: 'รายจ่าย', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'รายจ่าย', exact: true })).toBeVisible();
    await page.goBack();
    await page.getByRole('navigation', { name: 'เมนูการเงิน' }).getByRole('button', { name: 'เงินรอรับ', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'เงินรอรับ', exact: true })).toBeVisible();
  });
}

// หน้าแรก (owner's pick, 2026-12-22, design ก): the menu sits on the rust header in a block with a rounded bottom, ten white
// discs with the one CI orange (งาน and ตารางงาน are in the bottom bar; เลขากระรอก and เชื่อม LINE are left out), the bar keeps
// its rounded bottom while the page slides under it, and the month's spending ring opens รายงาน › หมวดหมู่.
for (const width of [390, 320]) {
  test(`${width}px phone: หน้าแรก has ten menu buttons on a rounded rust header and a spending ring`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, 1);
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'หน้าแรก', exact: true }).click();
    const start = page.locator('.ksm-start');
    const menu = start.getByRole('navigation', { name: 'เมนู', exact: true });
    await expect(menu.getByRole('button')).toHaveText(['เงินรอรับ', 'รายจ่าย', 'รายงาน', 'ภาษี', 'เอกสาร', '50 ทวิ', 'คลังเอกสาร', 'แจ้งปัญหา', 'ตั้งค่า', 'ทั้งหมด']);
    await expect(menu.getByRole('button', { name: /เลขากระรอก|LINE|^งาน$|ตารางงาน/ })).toHaveCount(0);
    const tops = await menu.getByRole('button').evaluateAll(buttons => buttons.map(button => Math.round(button.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(3);
    // the first row starts below the bar with the ask box, not half under it
    expect(await page.evaluate(() => document.querySelector('.ksm-start-disc')!.getBoundingClientRect().top - document.querySelector('.ksm-header')!.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(8);
    const discs = await menu.locator('.ksm-start-disc').evaluateAll(nodes => [...new Set(nodes.map(node => `${getComputedStyle(node).color}|${getComputedStyle(node).backgroundColor}`))]);
    // One look for all ten, in the theme on show (the app follows the time of day): CI orange on white, or on dark brown at night.
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(discs).toEqual([dark ? 'rgb(255, 164, 115)|rgb(43, 33, 28)' : 'rgb(230, 95, 43)|rgb(255, 255, 255)']);
    const hero = start.locator('.ksm-start-hero');
    expect(await hero.evaluate(node => [getComputedStyle(node).borderBottomLeftRadius, getComputedStyle(node).backgroundColor])).toEqual(['34px', dark ? 'rgb(61, 23, 9)' : 'rgb(166, 63, 27)']);
    // the money strip, the record buttons and กำหนดถัดไป stay; the banners moved under the spending card
    await expect(start.getByRole('button', { name: /เดือนนี้รับเงินแล้ว/ })).toBeVisible();
    await expect(start.getByRole('button', { name: /เพิ่มรายรับ/ })).toBeVisible();
    await expect(start.getByRole('heading', { name: 'กำหนดถัดไป' })).toBeVisible();
    const spend = start.locator('.ksm-start-spend');
    await expect(spend).toContainText('เดือนนี้ใช้ไป');
    expect((await start.locator('.ksm-banners').boundingBox())!.y).toBeGreaterThan((await spend.boundingBox())!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);

    // at the top the bar and the menu block are one rust frame; scrolled, the menu slides under the bar's rounded edge
    const header = page.locator('.ksm-header.has-ask');
    const radius = () => header.evaluate(node => getComputedStyle(node).borderBottomLeftRadius);
    expect(await radius()).toBe('30px');
    const bar = (await header.boundingBox())!;
    expect((await hero.boundingBox())!.y).toBeLessThan(bar.y + bar.height - 20);
    await page.evaluate(() => { (document.querySelector('#main-content') as HTMLElement).scrollTop = 200; });
    await expect.poll(async () => (await menu.getByRole('button').first().boundingBox())!.y < bar.y + bar.height).toBe(true);
    expect(await radius()).toBe('30px');
    await page.evaluate(() => { (document.querySelector('#main-content') as HTMLElement).scrollTop = 0; });

    await spend.click();
    await expect(page.getByRole('tab', { name: 'หมวดหมู่', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'หน้าแรก', exact: true }).click();
    await page.locator('.ksm-start').getByRole('navigation', { name: 'เมนู', exact: true }).getByRole('button', { name: 'คลังเอกสาร', exact: true }).click();
    await expect(page.locator('.ksm-start')).toHaveCount(0);
  });
}

test('320px phone: the calendar box keeps every digit of hundreds of millions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await open(page, 10_000);
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'ปฏิทิน', exact: true }).click();
  const figure = page.locator('.ksm-toolhero .ksm-hero [data-metric="work"]');
  await expect(figure).toHaveText('฿165,000,000');
  await page.evaluate(() => document.fonts.ready);
  expect(await figure.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  const box = (await page.locator('.ksm-toolhero .ksm-hero').boundingBox())!;
  const fig = (await figure.boundingBox())!;
  expect(fig.x + fig.width).toBeLessThanOrEqual(box.x + box.width);
});

// เมนู in the same mood (owner, 2026-10-20): the bar's terracotta runs on behind the title and the profile box.
test('390px phone: เมนู has the terracotta header with the profile box on it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await expect(menu.getByRole('heading', { name: 'เมนู', exact: true })).toBeVisible();
  await expect(page.locator('header.ksm-header')).toHaveClass(/is-hero/);
  const profile = menu.locator('.ksm-minisum .ksm-account');
  await expect(profile).toContainText('ผู้ใช้ตัวอย่าง');
  await expect(profile.locator('.ksm-plan-pill')).toHaveText('PRO');
  const box = (await menu.locator('.ksm-minisum').boundingBox())!;
  const band = await menu.locator('.ksm-toolhero .ksm-hero-backdrop').evaluate(el => el.getBoundingClientRect().bottom);
  expect(band).toBeGreaterThan(box.y + box.height + 8); // the box sits wholly on the terracotta
  const bar = (await page.locator('header.ksm-header').boundingBox())!;
  const top = await menu.locator('.ksm-toolhero .ksm-hero-backdrop').evaluate(el => el.getBoundingClientRect().top);
  expect(top).toBeLessThanOrEqual(bar.y + bar.height + 1); // no light gap under the bar
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Signed in, the box opens the account sheet (owner, 2026-10-23); its โปรไฟล์ row leads to the profile page.
  await profile.click();
  const sheet = page.getByRole('dialog', { name: 'บัญชีของฉัน' });
  await expect(sheet.getByRole('button', { name: 'ออกจากระบบ' })).toBeVisible();
  await sheet.getByRole('button', { name: 'โปรไฟล์' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(menu).toHaveCount(0);
});

// The menu's sections in their new order, without ปฏิทินและไทม์ไลน์ (on the bottom bar), and every page it
// opens on the same terracotta header with the way back (owner, 2026-10-20).
test('390px phone: the menu is reordered and every page it opens shares the terracotta header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  const nav = page.getByRole('navigation', { name: 'เมนูหลัก' });
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  const names = await menu.locator('.ksm-groups > .ksm-group').evaluateAll(nodes => nodes.map(node => node.querySelector('b')?.textContent));
  // No เครื่องมือขั้นสูง for an ordinary account (owner, 2026-12-07): ภาษี sits in เอกสาร beside รายงาน.
  // เป้าหมาย was taken out on 2026-12-14 (owner: "ซ่อนเป้าหมายเอาเลย"), and the sections are numbered without a gap.
  expect(names).toEqual(['เงินรอรับ', 'รายจ่าย', 'เอกสาร', 'LINE และเลขากระรอก', 'บัญชีและการตั้งค่า']);
  expect(await menu.locator('.ksm-groups > .ksm-group .ksm-group-number').allTextContents()).toEqual(['01', '02', '03', '04', '05']);
  await expect(menu.getByText('เครื่องมือขั้นสูง')).toHaveCount(0);
  await expect(menu.getByText('ปฏิทินและไทม์ไลน์')).toHaveCount(0);

  for (const [entry, title] of [['เงินรอรับ', 'เงินรอรับ'], ['รายจ่าย', 'รายจ่าย'], ['เอกสาร', 'เอกสาร']] as const) {
    await openPhoneMenu(page);
    // เอกสาร holds คลังเอกสาร and ติดตามใบ 50 ทวิ too since 2026-10-31, so it opens as a group first.
    if (entry === 'เอกสาร') await menu.getByText('ใบเสนอราคาและใบเสร็จรับเงิน').click();
    await menu.getByRole('button', { name: new RegExp(`^${entry}`) }).first().click();
    const hero = page.locator('.ksm-toolhero');
    await expect(hero.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(1); // no second title under it
    await expect(page.locator('header.ksm-header')).toHaveClass(/is-hero/);
    const bar = (await page.locator('header.ksm-header').boundingBox())!;
    expect(Math.abs((await hero.boundingBox())!.y - (bar.y + bar.height))).toBeLessThanOrEqual(1);
    await hero.getByRole('button', { name: 'กลับไปที่เมนู' }).click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('390px phone: every expense row says ประจำ or ทั่วไป, and the header closes into a bar on scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await page.goto('/incomeExpense');
  const rows = page.locator('.ksm-moneylist > button');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  for (let i = 0; i < count; i++) await expect(rows.nth(i).locator('.ksm-typepill')).toHaveText(/^(ประจำ|ทั่วไป)$/);
  await expect(page.getByRole('region', { name: /สรุปรายจ่าย/ })).toContainText('รายจ่ายรวม');
  const bar = (await page.locator('header.ksm-header').boundingBox())!;
  const backdrop = page.locator('.ksm-toolhero .ksm-hero-backdrop');
  expect(Math.abs((await backdrop.boundingBox())!.y - (bar.y + bar.height))).toBeLessThanOrEqual(1);
  await page.locator('#main-content').evaluate(el => el.scrollTo(0, 800));
  const clip = page.locator('.ksm-toolhero .ksm-hero-clip');
  await expect.poll(async () => Math.round((await clip.boundingBox())!.height)).toBe(64);
  const b = (await backdrop.boundingBox())!;
  expect(b.y).toBeLessThanOrEqual(bar.y + bar.height); // still joined to the bar, no gap, no cut
  expect(b.y + b.height).toBeGreaterThan((await clip.boundingBox())!.y + 64);
});

// Inside the menu's pages (owner, 2026-10-21): the reminders sit with Pro, a settings page's own title
// is on the terracotta header (one way back, no second title under it), and orange buttons carry white type.
test('390px phone: settings pages use the terracotta header, reminders are in the Pro section, orange buttons read white', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  const nav = page.getByRole('navigation', { name: 'เมนูหลัก' });
  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await menu.getByText('LINE และเลขากระรอก', { exact: true }).click();
  const pro = menu.locator('details[open]');
  await expect(pro.getByRole('button', { name: /^การแจ้งเตือน/ })).toBeVisible();
  await menu.getByText('บัญชีและการตั้งค่า', { exact: true }).click();
  await expect(menu.locator('details[open]').getByRole('button', { name: /^การแจ้งเตือน/ })).toHaveCount(0);

  await page.goto('/settings');
  const hero = page.locator('.ksm-toolhero');
  await expect(hero.getByRole('heading', { name: 'ตั้งค่า', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ข้อมูลส่วนตัว', exact: true }).last().click();
  await expect(hero.getByRole('heading', { name: 'ข้อมูลส่วนตัว', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ข้อมูลส่วนตัว', exact: true })).toHaveCount(1);
  await hero.getByRole('button', { name: 'กลับไปที่ตั้งค่า' }).click();
  await expect(hero.getByRole('heading', { name: 'ตั้งค่า', exact: true })).toBeVisible();
  await hero.getByRole('button', { name: 'กลับไปที่เมนู' }).click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/incomeExpense');
  const add = page.getByRole('button', { name: 'เพิ่มรายจ่าย', exact: true });
  await expect(add).toBeVisible();
  expect(await add.evaluate(el => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
});

// Phones (owner, 2026-10-21): confirming a deletion is a centred card with the mascot holding up a red
// "no" sign. The LINE section wears the LINE logo again (owner, 2026-12-04: LINE is for every account, not a Pro section).
test('390px phone: deleting a job asks in a centred card with the mascot, and the LINE section shows the LINE logo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 1);
  await page.goto('/jobs');
  await page.getByRole('button', { name: /^ตัวเลือกของงาน/ }).first().click();
  await page.getByRole('menuitem', { name: 'ลบงาน' }).click();
  const dialog = page.getByRole('dialog', { name: 'ยืนยันการลบงาน' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.ksm-confirm-mascot.is-destructive svg')).toBeVisible();
  const box = (await dialog.boundingBox())!;
  const middle = box.y + box.height / 2;
  expect(Math.abs(middle - 844 / 2)).toBeLessThan(60); // centred, not a bottom sheet
  await dialog.getByRole('button', { name: 'ยกเลิก', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.ksm-jobcard')).toHaveCount(3); // nothing was deleted

  await openPhoneMenu(page);
  const menu = page.getByRole('region', { name: 'เครื่องมือทั้งหมด' });
  await expect(menu.locator('.ksm-group-symbol.is-mark').getByRole('img', { name: 'LINE' })).toBeVisible();
});

// Owner, 2026-12-27: "เวลากูกดเข้าไปดูไอ้ตรงที่รอรับเงิน ... มันไม่ขึ้นให้เห็นนะ มันต้องแบบล้างตัวกรองออกทั้งหมด ... เวลาเรากดไปก็จะเห็นยอดทั้งหมดเลยที่เป็น
// ค้างชำระ": what is owed is never cut by the month, wherever it is pressed.
for (const width of [390, 320]) {
  test(`${width}px phone: รอรับเงิน lists every month at once, and the other tabs keep theirs`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await owedOverMonths(page);
    await page.goto('/jobs');
    const summary = page.getByRole('group', { name: 'สรุปงาน' }), cards = page.locator('.ksm-jobcard');
    await expect(cards).toHaveCount(1); // this month's
    await expect(summary.locator('[data-metric="count"]')).toHaveText('1 งาน'); // the month's own, beside เดือนนี้
    await expect(summary.locator('[data-metric="waiting_payment"]')).toHaveText('฿17,000');
    await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`month-jobs-${width}.png`) });
    await summary.getByRole('button', { name: /^รอรับทุกเดือน ฿17,000/ }).click();
    await expect(cards).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'ช่วงเวลา: เดือนทั้งหมด', exact: true })).toBeVisible();
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`owed-jobs-${width}.png`) });
    await page.getByRole('tablist', { name: 'สถานะงาน' }).getByRole('tab', { name: /^ทั้งหมด/ }).click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'ช่วงเวลา: เดือนนี้', exact: true })).toBeVisible();

    await page.goto('/receivables');
    await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator('.ksm-due')).toHaveCount(4);
    await expect(page.locator('.ksm-toolhero')).toContainText('฿17,000');
    await expect(page.locator('.ksm-group-title h3').first()).toHaveText('เลยกำหนดรับเงิน');
    await expect(page.locator('.ksm-group-title h3').last()).toHaveText('ยังไม่กำหนดวันรับ');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`owed-page-${width}.png`) });
  });
}

test('computer: the overview\'s รอรับเงิน opens everything owed, with the day each is due', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await owedOverMonths(page);
  await page.goto('/dashboard');
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 });
  await page.locator('.xm-kpi', { hasText: 'รอรับเงิน' }).click();
  const list = page.getByRole('heading', { name: 'งานที่ยังค้างรับ' }).locator('xpath=ancestor::div[contains(@class,"relative")][1]');
  await expect(list).toContainText('฿17,000');
  for (const name of ['งานเดือนก่อน', 'งานเดือนนี้', 'งานเดือนหน้า', 'งานไม่มีวัน']) await expect(list.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  await expect(list.getByRole('button', { name: /฿/ }).last()).toContainText('ยังไม่กำหนดวันรับ'); // no day was said: never given one, and last
  await page.waitForTimeout(400); // the window has opened fully
  await page.screenshot({ path: test.info().outputPath('owed-overview.png') });
});
