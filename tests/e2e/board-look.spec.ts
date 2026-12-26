import { test, expect, type Page } from '@playwright/test';
import { EN } from '../../frontend/src/i18n/en/index';
import { BOARD_COVERS } from '../../shared/boardLook';
import { pictureContrast } from './pictureContrast';
import { textOverlapIssues } from './textOverlap';

// แต่งบอร์ด (owner, 2026-12-22): "ให้ผู้ใช้แต่งบอร์ดของตัวเองได้ เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน".
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'test@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const job = (id: string, name: string, over: object = {}) => ({ id, name, value: 5000, received: 0, pending: 5000, client: 'แบรนด์ บี', type: 'Sponsored Post', status: 'pending', paymentStatus: 'unpaid', creditTerm: 7, note: '', postDate: '2026-12-16', payDate: '2026-12-23', isPosted: false, wht: false, whtRate: 0, vat: false, ...over });
const JOBS = [job('j1', 'คลิปรีวิวสกินแคร์', { workStage: 'st-cut' }), job('j2', 'ถ่ายภาพสินค้า', { value: 18500, pending: 18500 }), job('j3', 'โลโก้ร้านกาแฟ', { isPosted: true, value: 7000, received: 7000, pending: 0, paymentStatus: 'paid', status: 'done', postDate: '2026-12-01', payDate: '2026-12-02', receivedDate: '2026-12-02' })];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const FILE = '22222222-2222-4222-8222-222222222222', PINNED = '33333333-3333-4333-8333-333333333333';
const FULL = { cover: 'seadesk', title: 'งานของมิ้นท์ 2570', line: 'รับแต่งานที่อยากทำ ส่งตรงเวลา เงินเข้าครบ', paper: 'dots', pins: [{ id: 'pin-aaaa', file: PINNED, text: 'กล้องตัวใหม่' }, { id: 'pin-bbbb', text: 'งานเสร็จก่อนห้าโมง', tone: 1 }] };

/** The server as it is: settings saved here come back after a reload, and so do the files. */
async function open(page: Page, width: number, height: number, look?: object, dark = false) {
  await page.clock.setFixedTime(new Date('2026-12-12T05:00:00Z'));
  const kept = { settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', workStages: [{ id: 'st-cut', label: 'กำลังตัด', tone: 1 }], ...(look ? { boardLook: look } : {}) } as Record<string, any> };
  const files: any[] = look ? [{ id: PINNED, kind: 'other', fileName: 'รูปบนบอร์ด.jpg', mimeType: 'image/jpeg', sizeBytes: 900, jobId: null, jobName: null, client: null, createdAt: '2026-12-10T00:00:00Z' }] : [];
  const sent: any[] = [], gone: string[] = [];
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'Test user' } }));
  await page.route('**/api/popup-banners', route => route.fulfill({ json: { banners: [] } }));
  await page.route('**/api/auth', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/vault', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { files } });
    const body = route.request().postDataJSON();
    if (body.action === 'delete') { gone.push(body.id); files.splice(files.findIndex(file => file.id === body.id), 1); }
    return route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/vault-upload', route => {
    const meta = JSON.parse(decodeURIComponent(route.request().headers()['x-vault-meta']));
    sent.push({ ...meta, type: route.request().postDataBuffer()?.subarray(0, 3).toString('hex') });
    const file = { id: FILE, mimeType: 'image/jpeg', sizeBytes: 900, jobId: null, jobName: null, client: null, createdAt: '2026-12-12T05:00:00Z', ...meta };
    files.unshift(file);
    return route.fulfill({ json: { file } });
  });
  await page.route('**/api/vault-file*', route => route.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'POST') {
      for (const change of route.request().postDataJSON().changes) if (change.id === 'settings') kept.settings = change.data;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { snapshot: { jobs: JOBS, expenses: [], goals: [], invoices: [], settings: kept.settings, statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }], job_types: ['Sponsored Post'],
      notif_settings: { enabled: true, alertEmail: user.email, serviceType: 'mailto', pendingQueue: [], lineUserId: 'U1' }, avatar_data_url: null, issuer_profile: null },
      versions: { cashflow_jobs: Object.fromEntries(JOBS.map(item => [item.id, 1])), cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
      subscription: { status: 'active', current_period_end: '2027-01-01T00:00:00Z' } } });
  });
  await page.addInitScript(isDark => { if (isDark) localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: 'dark', darkFrom: '18:00', lightFrom: '06:00', asked: true })); }, dark);
  await page.setViewportSize({ width, height });
  await page.goto('/calendar?view=board');
  await page.getByTestId('work-board').waitFor();
  return { kept, sent, gone };
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const panel = (page: Page) => page.getByRole('dialog', { name: 'แต่งบอร์ด' });
const cover = (page: Page) => page.getByTestId('board-cover').first();
const tab = (page: Page, name: 'ปก' | 'ข้อความ' | 'ของแปะ' | 'พื้น') => panel(page).getByRole('tab', { name }).click();

test('computer: nothing over the board until it is chosen; a cover, a name, a note and a paper are kept at once and after a reload', async ({ page }) => {
  const { kept } = await open(page, 1440, 900);
  await expect(cover(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ปก ทิวเขา' }).click();
  await expect(cover(page)).toBeVisible();
  // The panel is small, and what stands on the cover, the views and the board move over beside it.
  await expect.poll(async () => { const side = (await panel(page).boundingBox())!; const ends = await Promise.all([page.getByRole('tab', { name: 'ไทม์ไลน์' }), page.getByTestId('work-board'), page.getByRole('button', { name: 'เพิ่มงาน', exact: true }).first()].map(async item => { const at = (await item.boundingBox())!; return at.x + at.width; })); return side.width <= 320 && side.height < 600 && ends.every(end => end <= side.x); }).toBe(true);
  await tab(page, 'ข้อความ');
  await panel(page).getByLabel('ชื่อบอร์ด').fill('งานของฉัน 2570');
  await tab(page, 'ของแปะ');
  await panel(page).getByRole('button', { name: 'แปะข้อความ' }).click();
  await panel(page).getByLabel('ข้อความที่จะแปะ').fill('เก็บเงินซื้อกล้อง');
  await panel(page).getByRole('button', { name: 'แปะ', exact: true }).click();
  await tab(page, 'พื้น');
  await panel(page).getByRole('button', { name: 'ตาราง', exact: true }).click();
  await expect(cover(page).getByRole('heading', { name: 'งานของฉัน 2570' })).toBeVisible();
  await expect(cover(page).getByRole('list', { name: 'ที่แปะไว้บนบอร์ด' })).toContainText('เก็บเงินซื้อกล้อง');
  await expect(cover(page)).toContainText('฿7,000'); // in this month
  await expect(cover(page)).toContainText('฿23,500'); // still to come
  await expect(page.getByTestId('work-board')).toHaveClass(/is-grid/);
  await expect.poll(() => kept.settings.boardLook).toMatchObject({ cover: 'peaks', title: 'งานของฉัน 2570', paper: 'grid', pins: [{ text: 'เก็บเงินซื้อกล้อง' }] });
  await panel(page).getByRole('button', { name: 'ปิด' }).click();
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await expect(cover(page).getByRole('heading', { name: 'งานของฉัน 2570' })).toBeVisible();
  // The work is as it was.
  await expect(page.locator('.wb-col[data-stage="st-cut"]').getByTestId('board-card')).toContainText('คลิปรีวิวสกินแคร์');
  expect(await textOverlapIssues(page)).toEqual([]);
  await noSideScroll(page);
});

test('computer: a picture of their own goes up small as a private file, becomes the cover, and leaves คลังเอกสาร when taken off', async ({ page }) => {
  const { kept, sent, gone } = await open(page, 1440, 900);
  await page.getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByTestId('board-cover-file').setInputFiles({ name: 'IMG_1234.png', mimeType: 'image/png', buffer: PNG });
  await expect.poll(() => kept.settings.boardLook).toMatchObject({ picture: FILE });
  expect(sent).toEqual([{ kind: 'other', fileName: 'ปกบอร์ด.jpg', type: 'ffd8ff' }]);
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', new RegExp(FILE));
  // One of the app's covers over it keeps the picture to go back to, by a press on the picture itself; the cover pressed again stays.
  await panel(page).getByRole('button', { name: 'ปก ดอยเช้าหมอก' }).click();
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /mist/);
  await panel(page).getByRole('button', { name: 'ปก ดอยเช้าหมอก' }).click();
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /mist/);
  await panel(page).getByRole('button', { name: 'ปกรูปของฉัน' }).click();
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', new RegExp(FILE));
  await panel(page).getByRole('button', { name: 'เอารูปออก' }).click();
  await expect.poll(() => gone).toEqual([FILE]);
  await expect.poll(() => kept.settings.boardLook).toBeUndefined();
  await expect(cover(page)).toHaveCount(0);
});

// Owner, 2026-12-24, whose board had lost its cover: "กูตั้งปกทะเลไว้ เวลากูเข้าไปมันก็ยังจะเป็นปกทะเลเหมือนเดิม ... มึงห้ามเปลี่ยนเอง". The chosen
// cover pressed a second time came off without a word, so a double click took it away.
for (const [name, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) {
  test(`${name}: the chosen cover pressed again, or pressed twice, stays, after a reload too; only เอาปกออก takes it off`, async ({ page }) => {
    const { kept } = await open(page, width, height, { cover: 'sandbar', paper: 'dots' });
    const pick = (cover: string) => panel(page).getByRole('button', { name: `ปก ${cover}`, exact: true });
    await page.getByRole('button', { name: 'แต่งบอร์ด' }).first().click();
    await pick('หาดทราย').click();
    await pick('หาดทราย').dblclick();
    await expect(pick('หาดทราย')).toHaveAttribute('aria-pressed', 'true');
    await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /sandbar/);
    await pick('ทะเลยามเย็น').dblclick();
    await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /dusk/);
    await expect.poll(() => kept.settings.boardLook).toEqual({ cover: 'dusk', paper: 'dots' });
    expect(await textOverlapIssues(page)).toEqual([]);
    await noSideScroll(page);
    await page.reload();
    await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /dusk/);
    await page.getByRole('button', { name: 'แต่งบอร์ด' }).first().click();
    await panel(page).getByRole('button', { name: 'เอาปกออก' }).click();
    await expect.poll(() => kept.settings.boardLook).toEqual({ paper: 'dots' });
    await expect(cover(page)).toHaveCount(0);
    await expect(panel(page).getByRole('button', { name: 'เอาปกออก' })).toHaveCount(0);
  });
}

test('ล้างที่แต่งไว้ asks once, then the board is plain again with every job on it', async ({ page }) => {
  const { kept, gone } = await open(page, 1440, 900, FULL);
  await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ล้างที่แต่งไว้' }).click();
  await panel(page).getByRole('button', { name: 'ยกเลิก' }).click();
  await expect(cover(page)).toBeVisible();
  await panel(page).getByRole('button', { name: 'ล้างที่แต่งไว้' }).click();
  await panel(page).getByRole('button', { name: 'เอาออกทั้งหมด' }).click();
  await expect(cover(page)).toHaveCount(0);
  await expect.poll(() => kept.settings.boardLook).toBeUndefined();
  await expect.poll(() => gone).toEqual([PINNED]);
  await expect(page.getByTestId('board-card')).toHaveCount(3);
});

test('the money can be left out; a pinned picture opens large', async ({ page }) => {
  const { kept } = await open(page, 1440, 900, FULL);
  await expect(cover(page)).toContainText('฿23,500');
  await cover(page).getByRole('button', { name: 'ดูรูป กล้องตัวใหม่' }).click();
  await expect(page.getByRole('dialog', { name: 'กล้องตัวใหม่' })).toBeVisible();
  await page.keyboard.press('Escape');
  await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await tab(page, 'ข้อความ');
  await panel(page).getByRole('switch', { name: 'แสดงยอดเงินบนปก' }).click();
  await expect(cover(page)).not.toContainText('฿');
  await expect.poll(() => kept.settings.boardLook?.hideMoney).toBe(true);
});

// Owner, 2026-12-23: "แถบความคืบหน้าเป้าหมายรายได้รายเดือน ... ได้แล้ว 30,000 ขึ้นว่า 75%", "ทำแค่แถบเดียวพอ". ฿7,000 came in this month.
for (const [width, height, dark] of [[1440, 900, false], [1180, 820, true], [820, 1180, false], [390, 844, false], [390, 844, true], [320, 568, false]] as const) {
  test(`${width}px${dark ? ' dark' : ''}: a monthly goal is one bar on the cover, there only once it is set`, async ({ page }) => {
    const { kept } = await open(page, width, height, { cover: 'sandbar', title: 'ปีนี้เอาจริง 2570' }, dark);
    const bar = cover(page).getByRole('progressbar');
    await expect(cover(page)).toContainText('฿7,000');
    await expect(bar).toHaveCount(0);
    await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
    await tab(page, 'ข้อความ');
    const field = panel(page).getByLabel('เป้ารายได้ต่อเดือน (บาท)');
    await field.pressSequentially('14000');
    await expect(field).toHaveValue('14,000');
    await expect(cover(page)).toContainText('50% ของเป้าเดือนละ ฿14,000');
    await expect(bar).toHaveAttribute('aria-valuenow', '50');
    await expect.poll(() => kept.settings.boardLook?.goal).toBe(14000);
    if (process.env.SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOTS}/goal-panel-${width}${dark ? '-dark' : ''}.png` }); }
    await panel(page).getByRole('button', { name: 'ปิด' }).click();
    await page.reload();
    await expect(cover(page)).toContainText('50% ของเป้าเดือนละ ฿14,000');
    await page.clock.setFixedTime(new Date('2026-12-12T05:00:10Z')); // the opening logo counts its time by the clock this test holds still
    await expect(page.locator('#app-splash')).toHaveCount(0); // the opening logo has gone, so what is measured is what is seen
    // Half the bar is filled, and nothing on the page is pushed over anything.
    await expect.poll(() => bar.evaluate(at => Math.round((at.firstElementChild!.getBoundingClientRect().width / at.getBoundingClientRect().width) * 100))).toBe(50);
    await expect.poll(() => textOverlapIssues(page)).toEqual([]);
    await noSideScroll(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/goal-${width}${dark ? '-dark' : ''}.png` });
  });
}

test('a goal passed fills the bar and says how far; without the money, or emptied, there is no bar', async ({ page }) => {
  const { kept } = await open(page, 1440, 900, { goal: 5000 });
  const bar = cover(page).getByRole('progressbar');
  // A goal alone, without a picture, stands on the plain label.
  await expect(cover(page)).toContainText('140% ของเป้าเดือนละ ฿5,000');
  await expect(bar).toHaveAttribute('aria-valuenow', '100');
  await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ปก ทิวเขา' }).click();
  await tab(page, 'ข้อความ');
  await panel(page).getByRole('switch', { name: 'แสดงยอดเงินบนปก' }).click();
  await expect(bar).toHaveCount(0);
  await expect(panel(page).getByLabel('เป้ารายได้ต่อเดือน (บาท)')).toHaveCount(0);
  await panel(page).getByRole('switch', { name: 'แสดงยอดเงินบนปก' }).click();
  await expect(bar).toHaveCount(1);
  await panel(page).getByLabel('เป้ารายได้ต่อเดือน (บาท)').fill('');
  await expect(bar).toHaveCount(0);
  await expect.poll(() => kept.settings.boardLook).toEqual({ cover: 'peaks' });
});

for (const [width, height, dark] of [[390, 844, false], [390, 844, true], [320, 568, false], [820, 1180, false], [1180, 820, true]] as const) {
  test(`${width}px${dark ? ' dark' : ''}: a dressed board and its panel, no words over each other, nothing off the side`, async ({ page }) => {
    await open(page, width, height, FULL, dark);
    await expect(cover(page).getByRole('heading', { name: 'งานของมิ้นท์ 2570' })).toBeVisible();
    await expect.poll(() => textOverlapIssues(page)).toEqual([]);
    await noSideScroll(page);
    if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/pins-${width}${dark ? '-dark' : ''}.png` }); }
    const dress = cover(page).getByRole('button', { name: 'แต่งบอร์ด' });
    // 32px to look at, 44 to press: a touch six pixels outside the circle still opens it.
    if (width < 744) expect(await dress.evaluate(button => { const at = button.getBoundingClientRect(); return [[-5, 16], [16, -5], [at.width + 5, 16], [16, at.height + 5]].every(([x, y]) => button.contains(document.elementFromPoint(at.x + x, at.y + y))); })).toBe(true);
    await dress.click();
    await expect(panel(page).getByRole('button', { name: 'ปก โต๊ะริมทะเล' })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(400);
    // Half a sheet on phones: the cover's name is still in sight over it, and changes as it is typed.
    if (width === 390) { const name = (await cover(page).getByRole('heading').boundingBox())!, sheet = (await panel(page).boundingBox())!; expect(name.y + name.height).toBeLessThan(sheet.y); expect(sheet.y).toBeGreaterThan(height * 0.45); }
    const inside = () => textOverlapIssues(page);
    for (const name of ['ปก', 'ของแปะ', 'พื้น', 'ข้อความ'] as const) {
      await tab(page, name);
      await expect.poll(inside).toEqual([]);
      if (width < 744) for (const button of await panel(page).locator('.bd-add, .bd-words input, .bd-pins li > button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dress-${width}${dark ? '-dark' : ''}-${name}.png` });
    }
    await expect(panel(page).getByLabel('ชื่อบอร์ด')).toHaveValue('งานของมิ้นท์ 2570');
    await noSideScroll(page);
  });
}

test('phone: the palette beside the statuses opens it while the board is plain', async ({ page }) => {
  const { kept } = await open(page, 390, 844);
  await expect(cover(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ปก กรุงเทพยามเย็น' }).click();
  await panel(page).getByRole('button', { name: 'ปิด' }).click();
  await expect(cover(page)).toBeVisible();
  await expect.poll(() => kept.settings.boardLook).toEqual({ cover: 'bangkok' });
});

// Owner, 2026-12-22: "หาภาพประมาณนี้ให้หน่อยแล้วก็เอามาใส่ได้เลย". SHOTS=<folder> keeps a picture of each.
for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`${width}px: each photograph loads as the cover, and the one chosen is there after a reload`, async ({ page }) => {
    const shoot = async (name: string) => { if (!process.env.SHOTS) return; await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}.png` }); };
    const { kept } = await open(page, width, height, { cover: 'seadesk', title: 'งานของฉัน 2570', line: 'ส่งงานตรงเวลา แล้วไปทะเล', pins: [{ id: 'pin-aaaa', text: 'งานเสร็จก่อนห้าโมง', tone: 1 }, { id: 'pin-bbbb', text: 'หยุดวันอาทิตย์', tone: 4 }] });
    await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
    const loaded = (within: ReturnType<typeof panel>) => within.locator('img[src*="/board-covers/"]').evaluateAll(all => all.map(one => (one as HTMLImageElement).complete && (one as HTMLImageElement).naturalWidth > 0));
    await expect.poll(() => loaded(panel(page).locator('.bd-covers'))).toEqual(BOARD_COVERS.map(() => true));
    await page.waitForTimeout(400);
    await shoot('panel');
    for (const [id, name] of [['camera', 'กล้อง'], ['coffee', 'กาแฟ'], ['lamp', 'แดดบ่าย'], ['peaks', 'ทิวเขา'], ['dusk', 'ทะเลยามเย็น'], ['sandbar', 'หาดทราย'], ['harbor', 'หน้าต่างริมทะเล'], ['seadesk', 'โต๊ะริมทะเล']]) {
      await panel(page).getByRole('button', { name: `ปก ${name}`, exact: true }).click();
      await expect.poll(() => loaded(cover(page).locator('.bc-art'))).toEqual([true]);
      await expect.poll(() => kept.settings.boardLook.cover).toBe(id);
      if (width > 744) await cover(page).screenshot(process.env.SHOTS ? { path: `${process.env.SHOTS}/cover-${id}.png` } : {});
    }
    await panel(page).getByRole('button', { name: 'ปิด' }).click();
    await expect(panel(page)).toHaveCount(0);
    await shoot('board');
    await page.reload();
    await expect.poll(() => loaded(cover(page).locator('.bc-art'))).toEqual([true]);
    await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /seadesk/);
    expect(await textOverlapIssues(page)).toEqual([]);
    await noSideScroll(page);
  });
}

// Owner, 2026-12-22, with a TikTok profile: "ทำให้มันขึ้นไฮไลท์สวยๆเลยแบบ tiktok ... ด้านบนอ่ะ".
for (const [width, height, dark, id] of [[390, 844, false, 'seadesk'], [390, 844, true, 'dusk'], [320, 568, false, 'peaks'], [1440, 900, false, 'seadesk'], [1440, 900, true, 'lamp'], [820, 1180, false, 'sandbar']] as const) {
  test(`${width}px${dark ? ' dark' : ''}: the cover is the top of the page, from edge to edge, with nothing lost on it`, async ({ page }) => {
    const shoot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/top-${name}-${width}${dark ? '-dark' : ''}.png` }); };
    await open(page, width, height, { cover: id, title: 'งานของฉัน 2570', line: 'ส่งงานตรงเวลา แล้วไปทะเล' }, dark);
    await expect.poll(() => cover(page).locator('.bc-art img').evaluate(one => (one as HTMLImageElement).complete && (one as HTMLImageElement).naturalWidth > 0)).toBe(true);
    const phone = width < 744, art = (await cover(page).locator('.bc-art').boundingBox())!, edge = (await page.locator('#main-content').boundingBox())!;
    expect(Math.abs(art.y - edge.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(art.x + art.width - edge.x - edge.width)).toBeLessThanOrEqual(1);
    if (phone) { expect(art.y).toBeLessThanOrEqual(1); expect(art.width).toBe(width); }
    await expect(cover(page)).toContainText('รับแล้วเดือนนี้');
    await expect(cover(page)).toContainText('งาน');
    await expect(page.getByRole('tab', { name: 'คัมบัง', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(500);
    expect(await textOverlapIssues(page)).toEqual([]);
    await noSideScroll(page);
    await shoot('board');
    if (phone) {
      await page.setViewportSize({ width, height: 520 });
      await expect.poll(() => page.locator('#main-content').evaluate(at => at.clientHeight)).toBeLessThanOrEqual(520); // shorter first, or there is nothing to scroll yet
      await page.locator('#main-content').evaluate(at => { at.scrollTop = 200; });
      await expect(page.locator('.ksm-header')).toHaveClass(/is-passed/);
      await page.waitForTimeout(300);
      await shoot('scrolled');
      await page.locator('#main-content').evaluate(at => { at.scrollTop = 0; });
      await expect(page.locator('.ksm-header')).not.toHaveClass(/is-passed/);
    }
    // Owner, 2026-12-23: "เอาแท็บลงมาข้างล่างเพราะว่าถ้ามองไปดูด้านบนแล้วมองไม่เห็น": the views stand under the figures, off the picture, and stay there;
    // on computers at the right ("เอาไว้ด้านขวาสิ มันหนักซ้ายแล้ว").
    const views = page.getByRole('tablist', { name: 'มุมมองงาน' }), stood = (await views.boundingBox())!, figures = (await cover(page).locator('.bc-label dl').boundingBox())!;
    if (width >= 1200) { // in the figures' own row, well clear of them
      expect(Math.abs(stood.y + stood.height / 2 - figures.y - figures.height / 2)).toBeLessThanOrEqual(6);
      expect(stood.x).toBeGreaterThanOrEqual(figures.x + figures.width + 24);
    } else {
      expect(stood.y).toBeGreaterThanOrEqual(figures.y + figures.height + 4);
      expect(stood.y - figures.y - figures.height).toBeLessThanOrEqual(32);
    }
    if (phone) expect(Math.abs(stood.x - figures.x)).toBeLessThanOrEqual(14);
    else expect(Math.abs(stood.x + stood.width - await page.locator('.page-content.is-crowned').evaluate(at => at.getBoundingClientRect().right - parseFloat(getComputedStyle(at).paddingRight)))).toBeLessThanOrEqual(1);
    // The same picture stays at the top of every view of งาน, in the same place (owner, 2026-12-23), and leaves with them.
    for (const [view, name] of [['calendar', 'ปฏิทิน'], ['timeline', 'ไทม์ไลน์'], ['table', phone ? 'รายการ' : 'ตาราง']] as const) {
      await page.getByRole('tab', { name, exact: true }).click();
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.bc.is-top')).toHaveCount(1);
      if (phone) await expect(page.locator('.is-over')).toHaveCount(1);
      await expect.poll(async () => { const at = (await cover(page).locator('.bc-art').boundingBox())!; return [at.x, at.y, at.width].map(Math.round); }).toEqual([art.x, art.y, art.width].map(Math.round));
      await page.waitForTimeout(500);
      const at = (await views.boundingBox())!;
      expect([at.x, at.y].map(Math.round), view).toEqual([stood.x, stood.y].map(Math.round));
      expect(await textOverlapIssues(page), view).toEqual([]);
      await noSideScroll(page);
      await shoot(view);
    }
    // With แต่งบอร์ด's panel open the views move clear of it, on a wide screen and on a narrower one.
    if (width >= 1200) {
      await page.getByRole('tab', { name: 'คัมบัง', exact: true }).click();
      await page.getByRole('button', { name: 'แต่งบอร์ด', exact: true }).click();
      for (const wide of [1440, 1280]) {
        await page.setViewportSize({ width: wide, height });
        await page.waitForTimeout(600);
        const at = (await views.boundingBox())!, panel = (await page.locator('.bd').first().boundingBox())!, words = (await cover(page).locator('.bc-label dl').boundingBox())!;
        expect(at.x + at.width, String(wide)).toBeLessThanOrEqual(panel.x - 6);
        expect(at.x >= words.x + words.width + 12 || at.y >= words.y + words.height + 4, String(wide)).toBe(true);
        expect(await textOverlapIssues(page), String(wide)).toEqual([]);
        await noSideScroll(page);
        await shoot(`panel-${wide}`);
      }
    }
  });
}

// Owner, same day: "มันต้องเป็น liquid card ... ด้านข้างก็ต้องเป็น liquid card ... เอา eyeshadow ตรง text ออก ... มูดโทนเดียวกัน". Glass on the picture, no halo
// behind the words, the page in the picture's colours, and every word still read: on the darkest, the palest and the brightest covers.
for (const [width, height, dark, id] of [[1440, 900, false, 'filmset'], [1440, 900, true, 'coffee'], [390, 844, false, 'rain'], [390, 844, true, 'resort'], [820, 1180, false, 'garden']] as const) {
  test(`${width}px${dark ? ' dark' : ''}: over ${id}, the buttons and the menu are glass and every word is read`, async ({ page }) => {
    await open(page, width, height, { cover: id, title: 'งานของฉัน 2570', line: 'ส่งงานตรงเวลา แล้วไปทะเล' }, dark);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--wash-light').startsWith('url("data:image/png'))).toBe(true);
    await page.waitForTimeout(500);
    const glass = (selector: string) => page.locator(selector).first().evaluate(node => getComputedStyle(node).backdropFilter);
    for (const selector of width < 744 ? ['.ksm-brand', '.bc-dress'] : width < 1024 ? ['.app-menu-float', '.ios-seg', '.bc-dress'] : ['.app-sidebar', '.ios-seg', '.bc-dress']) expect(await glass(selector), selector).toContain('blur');
    expect(await cover(page).locator('.bc-label h2').evaluate(node => getComputedStyle(node).textShadow)).toBe('none');
    const spots = await pictureContrast(page);
    expect(spots.length).toBeGreaterThan(8);
    expect(spots.filter(spot => spot.ratio < spot.need)).toEqual([]);
    // The other views are read as well on the same colours, which leave with the pages of งาน.
    for (const name of ['ปฏิทิน', 'ไทม์ไลน์', width < 744 ? 'รายการ' : 'ตาราง']) {
      const leaving = width < 744 ? null : await page.locator('.wb-act.is-templates').elementHandle();
      await page.getByRole('tab', { name, exact: true }).click();
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
      // The view before fades out first, slowly where there is no graphics card, and the next one fades in; no word is read on its way out or in.
      await expect(page.getByTestId('board-card')).toHaveCount(0, { timeout: 15_000 });
      if (leaving) {
        await expect.poll(() => leaving.evaluate(node => node.isConnected), { timeout: 15_000 }).toBe(false);
        await expect.poll(() => page.locator('.wb-act.is-templates').evaluate(node => { let all = 1; for (let at: Element | null = node; at; at = at.parentElement) all *= Number(getComputedStyle(at).opacity); return all; }), { timeout: 15_000 }).toBe(1);
      }
      await page.waitForTimeout(500);
      expect((await pictureContrast(page)).filter(spot => spot.ratio < spot.need), name).toEqual([]);
    }
    if (width >= 1024) {
      await page.locator('.app-sidebar').getByRole('button', { name: 'รายจ่าย' }).click();
      await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--wash-light'))).toBe('');
    }
  });
}

// Owner, 2026-12-23, of a cover picked and the page reloaded: "เวลากูปรับอันไหนแล้ว ... เปลี่ยนเป็นวิวบรรยากาศทิวทัศน์อื่น มึงจะเปลี่ยนทำไม ในเมื่อกูเลือกอันนั้นแล้ว".
// The app saves 1.5 s after the last change and once more as the page goes away; the browser dropped that last request with the page (Chrome
// leaves it within a millisecond), so the choice never reached the server and the older cover came back. The save now goes out as a request
// the browser finishes without the page, and the page that comes back reads after it has landed. (A request made while the page goes away
// is out of this test's pretend server's reach, so what the browser was asked to send is read from the page itself.)
test('a cover chosen and the page reloaded at once: the choice goes out as a save the browser finishes, and the page reads after it', async ({ page }) => {
  await page.addInitScript(() => {
    const send = window.fetch.bind(window);
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/data') && init?.method === 'POST') {
        const cover = JSON.parse(String(init.body)).changes.find((change: { id: string }) => change.id === 'settings')?.data.boardLook?.cover;
        sessionStorage.setItem('test_saves', JSON.stringify([...JSON.parse(sessionStorage.getItem('test_saves') || '[]'), { keepalive: init.keepalive === true, cover }]));
      }
      return send(input, init);
    }) as typeof fetch;
  });
  const reads: number[] = [];
  page.on('request', request => { if (request.method() === 'GET' && request.url().includes('/api/data')) reads.push(Date.now()); });
  await open(page, 1440, 900, { cover: 'seadesk' });
  await page.waitForTimeout(2200); // what the first load saves by itself is out of the way
  await page.evaluate(() => sessionStorage.removeItem('test_saves'));
  await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ปก แดดบ่าย', exact: true }).click();
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /lamp/);
  const reloaded = Date.now();
  reads.length = 0;
  await page.reload();
  await page.getByTestId('work-board').waitFor();
  const saves = await page.evaluate(() => JSON.parse(sessionStorage.getItem('test_saves') || '[]'));
  expect(saves[0]).toEqual({ keepalive: true, cover: 'lamp' });
  expect(reads[0] - reloaded, 'the page that came back gave the save time to land before it read').toBeGreaterThanOrEqual(1300);
  expect(await page.evaluate(() => sessionStorage.getItem('krarok_save_out'))).toBeNull();
  // A save answered while the page is still there leaves nothing to wait for: the next reload reads at once.
  await cover(page).getByRole('button', { name: 'แต่งบอร์ด' }).click();
  await panel(page).getByRole('button', { name: 'ปก ทิวเขา', exact: true }).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('test_saves') || '[]').at(-1)?.cover), { timeout: 5000 }).toBe('peaks');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('krarok_save_out'))).toBeNull();
  await page.reload();
  await page.getByTestId('work-board').waitFor();
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /peaks/);
});

test('a board dressed with one of the old drawings opens with the photograph nearest to it', async ({ page }) => {
  await open(page, 1440, 900, { cover: 'hills', title: 'งานของฉัน 2570' });
  await expect(cover(page).locator('.bc-art img')).toHaveAttribute('src', /peaks/);
});

// Owner, 2026-12-23: "ที่ 5". Every photograph can be a job's, so its name and client are read on all of them.
for (const [width, height] of [[1440, 900], [390, 844]] as const) test(`${width}px: a job's name is read on every photograph a card can have`, async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, width, height, { cover: 'seadesk' });
  const face = page.locator('.wb-card .wb-face').first();
  await face.scrollIntoViewIfNeeded();
  for (const cover of BOARD_COVERS) {
    await face.locator('img').evaluate(async (img: HTMLImageElement, at) => { img.removeAttribute('srcset'); img.loading = 'eager'; img.src = at; await img.decode(); }, `/board-covers/${cover}-1100.webp`);
    const spots = (await pictureContrast(page)).filter(spot => spot.what.startsWith('board '));
    expect(spots.length, cover).toBeGreaterThan(3);
    expect(spots.filter(spot => spot.ratio < spot.need), cover).toEqual([]);
  }
});

// 2026-12-26: เทมเพลต joined the table's tools and pushed them onto a second line on a laptop, with what is told under them pushed down too.
for (const width of [1366, 1440]) test(`${width}px: the table's tools stay on one line, เลือกเทมเพลต with its word`, async ({ page }) => {
  await open(page, width, 800);
  await page.getByRole('tab', { name: 'ตาราง', exact: true }).click();
  const bar = page.locator('.work-bar'), middles = () => bar.locator('button, input').evaluateAll(all => all.map(one => one.getBoundingClientRect()).filter(box => box.width > 8 && box.height > 20).map(box => box.y + box.height / 2));
  await expect(bar.getByRole('button', { name: 'แต่งบอร์ด', exact: true })).toBeVisible();
  await expect(bar.getByText('เลือกเทมเพลต', { exact: true })).toBeVisible();
  await expect.poll(async () => { const all = await middles(); return Math.max(...all) - Math.min(...all); }).toBeLessThan(6);
  // The hint in the search box is whole, in Thai and in English.
  const spare = await bar.locator('input').first().evaluate((box: HTMLInputElement, english) => [box.placeholder, english].map(words => {
    const look = getComputedStyle(box), pen = document.createElement('span'); pen.textContent = words; pen.style.cssText = `position:absolute;white-space:nowrap;font:${getComputedStyle(box, '::placeholder').font}`; document.body.append(pen);
    const width = pen.getBoundingClientRect().width; pen.remove(); return box.getBoundingClientRect().width - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight) - 2 - width;
  }), EN['ค้นหางานหรือลูกค้า'] as string);
  for (const left of spare) expect(left).toBeGreaterThanOrEqual(0);
});

// Owner, 2026-12-24: "ใส่ปุ่มแต่งบอร์ดให้". The button stood on บอร์ด alone, so whoever opened งาน on another view never met it.
for (const [device, width, height] of [['computer', 1440, 900], ['iPad', 820, 1180], ['phone', 390, 844], ['phone 320', 320, 640]] as const) test(`${device}: every view has แต่งบอร์ด while there is no picture, and the picture's own once there is`, async ({ page }) => {
  await open(page, width, height);
  const views = [[width < 744 ? 'รายการ' : 'ตาราง', 'table'], ['ปฏิทิน', 'calendar'], ['ไทม์ไลน์', 'timeline'], ['คัมบัง', 'board']] as const;
  for (const [name, file] of views) {
    await page.getByRole('tab', { name, exact: true }).click();
    const dress = page.getByRole('button', { name: 'แต่งบอร์ด', exact: true }), templates = page.getByRole('button', { name: 'เลือกเทมเพลต', exact: true });
    await expect(dress, name).toHaveCount(1);
    await expect(dress, name).toBeInViewport();
    expect((await dress.boundingBox())!.height, name).toBeGreaterThanOrEqual(width < 744 ? 40 : 32);
    // เลือกเทมเพลต stands right beside it in every view (owner, 2026-12-26: "เพิ่มปุ่มเทมเพลตด้วย"), solid (2026-12-27: "มันควรเด่นเว้ย").
    await expect(templates, name).toHaveCount(1); await expect(templates, name).toBeInViewport();
    const [a, b] = [(await dress.boundingBox())!, (await templates.boundingBox())!];
    expect(Math.abs(a.y - b.y), name).toBeLessThan(2); expect(b.x - a.x - a.width, name).toBeGreaterThanOrEqual(0); expect(b.x - a.x - a.width, name).toBeLessThan(24);
    await page.waitForTimeout(700);
    expect(await textOverlapIssues(page), name).toEqual([]);
    await noSideScroll(page);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dress-${device.replace(' ', '')}-${file}.png` });
  }
  // From the calendar: the panel opens there, and the picture is over every view after.
  await page.getByRole('tab', { name: 'ปฏิทิน', exact: true }).click();
  await page.getByRole('button', { name: 'แต่งบอร์ด', exact: true }).click();
  await panel(page).getByRole('button', { name: 'ปก ทิวเขา' }).click();
  await panel(page).getByRole('button', { name: /^(ปิด|เสร็จ)$/ }).first().click();
  await expect(panel(page)).toHaveCount(0);
  for (const [name] of views) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expect(cover(page), name).toBeVisible();
    await expect(page.getByRole('button', { name: 'แต่งบอร์ด', exact: true }), name).toHaveCount(1);
    // On a phone it is on the picture; on a computer it stays in the row where work is added, never in the picture's corner (2026-12-27: "มันแอบซ่อนไป").
    await expect(page.getByRole('button', { name: 'เลือกเทมเพลต', exact: true }), name).toHaveCount(1);
    await expect(cover(page).getByRole('button', { name: 'เลือกเทมเพลต', exact: true }), name).toHaveCount(width < 744 ? 1 : 0);
    if (process.env.SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/dress-${device.replace(' ', '')}-cover-${name}.png` }); }
  }
  expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
  await page.getByRole('button', { name: 'เลือกเทมเพลต', exact: true }).click();
  await expect(page.getByTestId('trade-chooser').locator('.tb-card')).toHaveCount(16);
});
