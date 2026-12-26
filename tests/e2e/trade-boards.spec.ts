import { test, expect, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// บอร์ดตามสายงาน (owner, 2026-12-26: "เวลา user เข้ามาใหม่ๆ มึงก็จะแนะนำให้เขาได้ว่าควรจัดบอร์ดอะไรยังไง ให้เห็นภาพ แล้วก็ง่ายต่อการทำงานมากขึ้น",
// "เขาสามารถเปลี่ยนเองได้ด้วย"): one line on งาน, then templates to choose from ("โคตรรก ... เป็นเทมเพลตเอาไว้ให้เขาเลือก"); put on only when pressed, every part of it the person's own, เลิกทำ leaves nothing.
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'test@example.com', role: 'user', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const signup = (occupations: string[]) => ({ version: 'welcome-v2', status: 'COMPLETED', work_type: 'freelance', work_type_other: null, occupations, occupation_other: null, goals: [], records_in: 'none', updated_at: '2026-12-25T00:00:00Z', completed_at: '2026-12-25T00:00:00Z' });
const job = (id: string, name: string, over: object = {}) => ({ id, name, value: 30000, received: 0, pending: 30000, client: 'บริษัท ตัวอย่าง', type: 'ยังไม่ระบุ', status: 'pending', paymentStatus: 'unpaid', creditTerm: '7', postDate: '2027-01-10', startDate: '2026-12-20', dueDate: '2027-01-17', isPosted: false, ...over });
const EVENTS = [job('j1', 'งานเลี้ยงปีใหม่บริษัท'), job('j2', 'บูธงานหนังสือ', { value: 85000, pending: 85000 })];

async function open(page: Page, width: number, height: number, { path = '/jobs', settings = {}, jobs = [] as object[], dark = false, english = false } = {}) {
  await page.clock.install({ time: new Date('2026-12-26T05:00:00Z') });
  for (const [route, json] of [['**/api/groups?*', { systemRole: 'user', groups: [], invitations: [], total: 0, page: 0 }], ['**/api/profile', { userId: user.id, publicId: 'SQ-1111111111', displayName: 'Test user' }], ['**/api/vault', { files: [] }], ['**/api/usage-analytics', { ok: true }], ['**/api/account', { backupEmail: null }], ['**/api/auth', { session: { user } }]] as const) await page.route(route, r => r.fulfill({ json }));
  const saved: any[] = [];
  await page.route('**/api/data*', async r => {
    if (r.request().method() === 'POST') { saved.push(...r.request().postDataJSON().changes); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ json: { snapshot: { jobs, expenses: [], goals: [], invoices: [],
      settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance', ...settings },
      statuses: [{ id: 'done', label: 'จ่ายเงินครบแล้ว', behavior: 'done' }, { id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }], job_types: ['Sponsored Post'],
      notif_settings: { enabled: true, alertEmail: user.email, serviceType: 'mailto', pendingQueue: [], lineUserId: 'U1' }, avatar_data_url: null, issuer_profile: null },
      versions: { cashflow_jobs: Object.fromEntries(jobs.map((item: any) => [item.id, 1])), cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1, statuses: 1, job_types: 1, notif_settings: 1 } },
      subscription: { status: 'free' } } });
  });
  await page.addInitScript(([email, isDark, isEnglish]) => { if (isEnglish) localStorage.setItem('cashflow_language', 'en'); sessionStorage.setItem(`cashflow_queue_checked_${email}_2026-12-26`, '1'); if (isDark) localStorage.setItem('cashflow_theme_pref', JSON.stringify({ mode: 'dark', darkFrom: '18:00', lightFrom: '06:00', asked: true })); }, [user.email, dark, english] as const);
  await page.setViewportSize({ width, height });
  await page.goto(path);
  return saved;
}
const lastSettings = (saved: any[]) => saved.filter(change => change.table === 'cashflow_documents' && change.id === 'settings').at(-1)?.data;
const columns = (page: Page) => page.locator('.wb-col .wb-tag, .wb-jump button').allInnerTexts();
const tip = (page: Page) => page.getByTestId('trade-tip');
const chooser = (page: Page) => page.getByTestId('trade-chooser');
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const settled = async (page: Page) => { await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 }); await page.evaluate(() => Promise.all([...document.images].filter(img => img.getClientRects().length).map(img => Promise.race([img.decode().catch(() => {}), new Promise(done => setTimeout(done, 800))])))); await page.waitForTimeout(350); };
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await settled(page); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
const EVENT = ['รับบรีฟ', 'เสนอแผนงานและราคา', 'ยืนยันสถานที่และทีมงาน', 'เตรียมงาน', 'ติดตั้งและซักซ้อม', 'วันจัดงาน', 'รื้อถอนและสรุปผล'];

/** The page keeps its own height for the work: the recommendation is one line, never a board over the person's own. */
const oneLine = async (page: Page, most: number) => expect((await tip(page).boundingBox())!.height).toBeLessThanOrEqual(most);

test('computer: one line for a new person who said events; the template is seen whole, put on in one press, and เลิกทำ takes all of it off', async ({ page }) => {
  const saved = await open(page, 1440, 900, { settings: { onboarding: signup(['event']) }, jobs: EVENTS });
  await expect(tip(page)).toContainText('เทมเพลตแนะนำ: งานอีเวนต์และสัมมนา');
  await oneLine(page, 72);
  expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
  await shot(page, 'trade-tip-1440');
  await tip(page).getByRole('button', { name: /ดูเทมเพลต/ }).click();
  await expect(chooser(page).getByRole('heading', { name: 'งานอีเวนต์และสัมมนา' })).toBeVisible();
  await expect(chooser(page)).toContainText('แนะนำจากสายงานที่แจ้งไว้ตอนสมัคร');
  expect(await chooser(page).locator('.tb-board b').allInnerTexts()).toEqual([...EVENT, 'เสร็จสิ้นงานแล้ว', 'รับเงินแล้ว']);
  await expect(chooser(page).getByRole('checkbox')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-one-1440');
  expect(lastSettings(saved)?.workStages).toBeUndefined(); // nothing is put on by itself

  await chooser(page).getByRole('button', { name: 'ใช้เทมเพลตนี้' }).click();
  await expect(page.getByRole('tab', { name: 'คัมบัง' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.wb-col')).toHaveCount(10);
  await expect(tip(page)).toHaveCount(0);
  await expect.poll(() => lastSettings(saved)?.workStages?.map((stage: any) => stage.label)).toEqual(EVENT);
  expect(lastSettings(saved)).toMatchObject({ tradeBoards: ['event'], workAbout: 'งานอีเวนต์และสัมมนา', stageNames: { sent: 'เสร็จสิ้นงานแล้ว' }, monthlyRevenueGoal: 20000 });
  expect(lastSettings(saved).jobColumns.map((column: any) => column.label)).toEqual(['สถานที่จัดงาน', 'จำนวนผู้ร่วมงาน', 'ต้นทุนจัดงาน', 'กำไรโดยประมาณ']);
  await expect(page.locator('.app-toast')).toContainText('ใช้เทมเพลตงานอีเวนต์และสัมมนาแล้ว');
  await shot(page, 'trade-board-on-1440');
  await page.getByTestId('toast-action').filter({ hasText: 'เลิกทำ' }).first().click();
  await expect(tip(page)).toBeVisible();
  await expect.poll(() => lastSettings(saved)?.workStages ?? null).toBeNull();
  expect(lastSettings(saved).jobColumns ?? null).toBeNull();
  expect(lastSettings(saved).tradeBoards ?? null).toBeNull();
});

test('computer: with nothing known all the templates open; one is found, parts of it left out, and only the rest is put on', async ({ page }) => {
  const saved = await open(page, 1440, 900);
  await expect(tip(page)).toContainText('เลือกเทมเพลตบอร์ดตามสายงาน');
  await tip(page).getByRole('button', { name: /ดูเทมเพลต/ }).click();
  const cards = chooser(page).locator('.tb-card'), card = (name: string) => cards.filter({ has: page.locator('b', { hasText: name }) });
  await expect(cards).toHaveCount(16);
  // The picture says what is in the template (owner, 2026-12-26: "ให้มันชัดเจนมากขึ้นว่าจะมีอะไร"): its first columns by name, a job of the trade on each.
  await expect(card('นายหน้าอสังหาริมทรัพย์').locator('.tb-tag')).toHaveText(['รับฝากทรัพย์', 'จัดทำและลงประกาศ', 'นำชมทรัพย์', '']);
  await expect(card('นายหน้าอสังหาริมทรัพย์').locator('.tb-job > span')).toHaveText(['บ้านเดี่ยวพร้อมสระ บางนา', 'คอนโดมิเนียม อารีย์', 'ทาวน์โฮม รามอินทรา']);
  await expect(card('นายหน้าอสังหาริมทรัพย์')).toContainText('6 สถานะ, 4 ช่องข้อมูล, 2 ชุดงานย่อย');
  // Nothing in a picture is cut: every card stands whole inside it.
  expect(await cards.locator('.tb-job').evaluateAll(all => all.filter(one => { const box = one.getBoundingClientRect(), held = one.closest('.tb-thumb')!.getBoundingClientRect(); return box.bottom > held.bottom || box.right > held.right; }).length)).toBe(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-all-1440');
  await chooser(page).getByRole('tab', { name: 'อสังหาริมทรัพย์และงานก่อสร้าง' }).click();
  await expect(cards.locator('b')).toHaveText(['นายหน้าอสังหาริมทรัพย์', 'รับเหมาก่อสร้างและงานช่าง', 'ออกแบบตกแต่งภายใน']);
  // Found by a word of the work itself, not only by its name, whichever kind is open.
  await chooser(page).getByLabel('ค้นหาสายงาน').fill('ปิดงบ');
  await expect(cards.locator('b')).toHaveText(['บัญชีและที่ปรึกษา']);
  await chooser(page).getByLabel('ค้นหาสายงาน').fill('เลี้ยงผึ้ง');
  await expect(chooser(page)).toContainText('ไม่พบสายงาน “เลี้ยงผึ้ง”');
  await chooser(page).getByRole('tab', { name: 'ทั้งหมด' }).click();
  await card('รับเหมาก่อสร้างและงานช่าง').click();
  await chooser(page).getByRole('button', { name: 'เลือกบางรายการ' }).click();
  for (const name of ['เตรียมวัสดุและทีมงาน', 'ค่าแรง']) await chooser(page).getByRole('checkbox', { name }).uncheck();
  await expect(chooser(page).locator('.tb-board b', { hasText: 'เตรียมวัสดุและทีมงาน' })).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-one-parts-1440');
  await chooser(page).getByRole('button', { name: 'ใช้เทมเพลตนี้' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect.poll(() => lastSettings(saved)?.workStages?.map((stage: any) => stage.label)).toEqual(['สำรวจหน้างาน', 'เสนอราคา', 'ดำเนินงาน', 'เก็บรายละเอียดงาน', 'รอลูกค้าตรวจรับ']);
  expect(lastSettings(saved).jobColumns.map((column: any) => column.label)).toEqual(['ที่ตั้งหน้างาน', 'ค่าวัสดุ']);

  // Another trade later, from จัดการสถานะ: what the first one brought and nothing uses goes with it, unless kept.
  await page.getByRole('button', { name: 'จัดการสถานะ' }).click();
  await page.getByRole('dialog', { name: 'จัดการสถานะ' }).getByRole('button', { name: 'เลือกเทมเพลตบอร์ด' }).click();
  await card('กราฟิกและงานออกแบบ').click();
  await expect(chooser(page).getByRole('checkbox', { name: /บอร์ดเดิม/ })).toBeChecked();
  await chooser(page).getByRole('button', { name: 'ใช้เทมเพลตนี้' }).click();
  await expect.poll(() => lastSettings(saved)?.workStages?.map((stage: any) => stage.label)).toEqual(['รับบรีฟ', 'กำหนดแนวทางออกแบบ', 'จัดทำแบบร่าง', 'รอลูกค้าตรวจสอบ', 'แก้ไขงาน', 'เตรียมไฟล์ส่งมอบ']);
  expect(lastSettings(saved).tradeBoards).toEqual(['contractor', 'design']);
});

test('phone: the line, the templates and one of them each fit the screen; the line once closed stays closed and the templates are still there', async ({ page }) => {
  const saved = await open(page, 390, 844, { settings: { onboarding: signup(['real_estate']) }, jobs: [job('j1', 'คอนโดคุณนก')] });
  await expect(tip(page)).toContainText('นายหน้าอสังหาริมทรัพย์เทมเพลตแนะนำสำหรับคุณ');
  await oneLine(page, 92);
  expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
  await shot(page, 'trade-tip-390');
  await tip(page).getByRole('button', { name: /เทมเพลตแนะนำ/ }).click();
  await expect(chooser(page).getByRole('heading', { name: 'นายหน้าอสังหาริมทรัพย์' })).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-one-390');
  await chooser(page).getByRole('button', { name: 'เทมเพลตทั้งหมด' }).click();
  await expect(chooser(page).locator('.tb-card')).toHaveCount(16);
  await expect(chooser(page).locator('.tb-card').first()).toContainText('แนะนำสำหรับคุณ');
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-all-390');
  await page.getByRole('dialog').getByRole('button', { name: 'ปิด', exact: true }).click();
  await tip(page).getByRole('button', { name: 'ปิดคำแนะนำบอร์ด' }).click();
  await expect(tip(page)).toHaveCount(0);
  await expect.poll(() => lastSettings(saved)?.tradeTipClosed).toBe(true);
  // On the empty board the templates are one press away, and what is chosen there is seen at once.
  await page.getByRole('tab', { name: 'คัมบัง' }).click();
  await page.getByTestId('work-board').getByRole('button', { name: /เลือกเทมเพลตบอร์ด/ }).click();
  await chooser(page).locator('.tb-card').first().click();
  await chooser(page).getByRole('button', { name: 'ใช้เทมเพลตนี้' }).click();
  await expect.poll(async () => (await columns(page)).join(' ')).toContain('นำชมทรัพย์');
  await expect.poll(() => lastSettings(saved)?.stageNames).toEqual({ sent: 'โอนหรือส่งมอบแล้ว', paid: 'รับค่านายหน้าแล้ว' });
  await expect(chooser(page)).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, 'trade-board-on-390');
});

test('it stands on the empty board too, on an iPad and in the dark', async ({ page }) => {
  await open(page, 820, 1180, { path: '/calendar?view=board', settings: { workAbout: 'รับจัดงานแต่ง' }, jobs: EVENTS, dark: true });
  await expect(tip(page)).toContainText('เทมเพลตแนะนำ: วางแผนและจัดงานแต่งงาน');
  await oneLine(page, 72);
  expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
  await shot(page, 'trade-tip-820-dark');
  await tip(page).getByRole('button', { name: /ดูเทมเพลต/ }).click();
  await expect(chooser(page)).toContainText('แนะนำจากลักษณะงานที่แจ้งไว้');
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-one-820-dark');
  await chooser(page).getByRole('button', { name: 'เทมเพลตทั้งหมด' }).click();
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-all-820-dark');
});

test('a person with statuses of their own is told nothing', async ({ page }) => {
  await open(page, 1280, 800, { settings: { onboarding: signup(['event']), workStages: [{ id: 'st-1', label: 'รอลูกค้าตรวจ', tone: 1 }] }, jobs: EVENTS });
  await expect(page.getByText('งานเลี้ยงปีใหม่บริษัท').first()).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  // The templates are one press away for them too (owner, 2026-12-26: "หยน้าเทมเพจยุไหนกูหาไม่เจอ").
  await page.getByRole('button', { name: 'เลือกเทมเพลต', exact: true }).click();
  await expect(chooser(page).locator('.tb-card')).toHaveCount(16);
});

test('the narrowest phone shows the line and the templates with nothing cut or over anything else', async ({ page }) => {
  await open(page, 320, 640, { jobs: EVENTS, settings: { onboarding: signup(['construction']) } });
  await expect(tip(page)).toContainText('รับเหมาก่อสร้างและงานช่าง');
  expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
  // The page's own card closes as it is scrolled and settles once it stops: the line is brought in sight and left to settle, then pressed, as a person does.
  await tip(page).evaluate(line => line.scrollIntoView({ block: 'center' })); await page.waitForTimeout(900);
  await tip(page).getByRole('button', { name: /เทมเพลตแนะนำ/ }).click();
  await expect(chooser(page).getByRole('button', { name: 'ใช้เทมเพลตนี้' })).toBeInViewport();
  expect(await textOverlapIssues(page)).toEqual([]);
  await chooser(page).getByRole('button', { name: 'เทมเพลตทั้งหมด' }).click();
  expect(await textOverlapIssues(page)).toEqual([]);
  await shot(page, 'trade-all-320');
});

test('in English the template is shown and kept in English, on a small computer and a phone', async ({ page }) => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const saved = await open(page, width, height, { settings: { onboarding: signup(['event']) }, jobs: EVENTS, english: true });
    await expect(tip(page)).toContainText('Event organising');
    expect(await textOverlapIssues(page)).toEqual([]); await noSideScroll(page);
    await tip(page).getByRole('button', { name: /Event organising/ }).click();
    expect(await textOverlapIssues(page)).toEqual([]);
    await shot(page, `trade-one-en-${width}`);
    await chooser(page).getByRole('button', { name: 'Use this template' }).click();
    await expect.poll(() => lastSettings(saved)?.workStages?.map((stage: any) => stage.label)).toEqual(['Brief', 'Plan and quote', 'Venue and crew booking', 'Preparation', 'Set-up and rehearsal', 'Event day', 'Teardown and wrap-up']);
    expect(lastSettings(saved).workAbout).toBe('Event organising');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});
