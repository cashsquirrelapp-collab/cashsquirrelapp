import { expect, test, type Page } from '@playwright/test';
import { openPhoneMenu } from './phoneMenu';
import { textOverlapIssues } from './textOverlap';

// (setup shared with assistant-chat.spec.ts) เลขากระรอก chat workspace (owner's brief "KRAROK — AI SECRETARY CHAT UI BRIEF", 2026-10-23): ChatGPT/Dot-style
// chat with a history sidebar, a slim glass header, a floating glass composer, Markdown answers, sample
// result cards, a token indicator and every UI state of §11. Screen only and admins only for now: nothing
// calls an AI, billing or the backend, and every sample is labelled.

test.use({ serviceWorkers: 'block' });

// Unreleased pages and the team's preview tools open for the owner's account only (2026-11-04).
const user = { adminLevel: 'owner' as const, id: '11111111-1111-4111-8111-111111111111', email: 'assistant@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' }, statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };

async function open(page: Page, width: number, height: number, options: { role?: 'admin' | 'user'; dark?: boolean; path?: string; free?: boolean; billing?: unknown; snapshot?: Record<string, unknown>; versions?: Record<string, unknown> } = {}) {
  const calls: string[] = [];
  await page.addInitScript(isDark => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', String(isDark));
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  }, Boolean(options.dark));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    calls.push(url.hostname + url.pathname);
    return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort();
  });
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: options.role ?? 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot: { ...snapshot, ...options.snapshot }, versions: { ...versions, ...options.versions }, subscription: options.free ? null : { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } }));
  if (options.billing) await page.route('**/api/billing', route => route.fulfill({ json: options.billing }));
  await page.setViewportSize({ width, height });
  await page.goto(options.path ?? '/assistant');
  return calls;
}

const snap = async (page: Page, name: string) => { await page.waitForTimeout(420); await page.screenshot({ path: test.info().outputPath(name) }); };

// เลขากระรอกติดตัว (owner, 2026-10-23: "ให้น้องตามไปทุกที่ทุกฟีเจอร์สำหรับคนที่ใช้โปร ... คล้าย Cowork"): the squirrel
// at the corner of every page for Pro accounts, with a small chat that knows the page. Screen only.
const GREETING = /^(?:สวัสดีตอน(?:เช้า|บ่าย|เย็น|ค่ำ)ครับ|ทำงานดึกเลยนะครับ)$/;
// The full chat's start: the old question on phones, the time-of-day greeting on computers and iPads (owner, 2026-10-27).
const WELCOME = /^(?:วันนี้อยากให้เลขากระรอกช่วยอะไร\?|สวัสดีตอน(?:เช้า|บ่าย|เย็น|ค่ำ)ครับ|ทำงานดึกเลยนะครับ)$/;
const buddy = (page: Page) => page.locator('.asx-buddy');
const panel = (page: Page) => page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });

test('Pro: the squirrel stands at the corner of each page and its chat knows the page', async ({ page }) => {
  const calls = await open(page, 1280, 820, { path: '/jobs' });
  const button = page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' });
  await expect(button).toBeVisible();
  // The corner squirrel wears its headset again (owner, 2026-10-29: "อยากได้น้องที่ใส่หูฟังแทน"), the headset alone.
  await expect(button.locator('.mo-pro')).toHaveCount(1);
  await expect(button.locator('.mpg-back, .mpg-spark')).toHaveCount(0);
  await expect(page.locator('aside.app-sidebar').getByRole('button', { name: 'เลขากระรอก', exact: true }).locator('.mo-pro')).toHaveCount(1);
  const box = (await button.boundingBox())!;
  expect(1280 - (box.x + box.width)).toBeLessThan(40);
  expect(820 - (box.y + box.height)).toBeLessThan(40);
  // The page leaves room at its foot, and nothing reads from under the squirrel.
  expect(await page.locator('#main-content').evaluate(el => parseFloat(getComputedStyle(el).paddingBottom))).toBeGreaterThanOrEqual(100);
  expect(await textOverlapIssues(page)).toEqual([]);
  const mainWidth = Math.round((await page.locator('#main-content').boundingBox())!.width);
  await button.click();
  const chat = panel(page);
  await expect(chat).toBeVisible();
  await expect(chat).toContainText('กำลังดูหน้างาน');
  // No "เปิดหน้าที่เกี่ยวข้อง" choice any more (owner, 2026-10-26).
  await expect(chat.getByText('เปิดหน้าที่เกี่ยวข้อง')).toHaveCount(0);
  await expect(chat.getByRole('combobox')).toHaveCount(0);
  await expect(chat.getByRole('group', { name: 'คำถามแนะนำ' }).getByRole('button')).toHaveText(['ช่วยเพิ่มงานใหม่ให้หน่อย', 'ตรวจงานที่ยังไม่ได้รับเงิน', 'หน้านี้ใช้ทำอะไร', 'สรุปเดือนนี้', 'รอรับเงิน', 'กำลังดำเนินการ']);
  // Computers and iPads (owner's brief "FLOATING TOP MASCOT CHAT UI V2", 2026-10-26): a floating window over the page,
  // which keeps its width and is not dimmed; the window stays inside the screen.
  const panelBox = (await chat.boundingBox())!;
  expect(panelBox.x).toBeGreaterThanOrEqual(12); expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(1280 - 12);
  expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(820 - 12);
  await expect(chat).toHaveAttribute('aria-modal', 'false');
  await expect(page.locator('.asx-buddy-scrim')).toHaveCount(0);
  expect(Math.round((await page.locator('#main-content').boundingBox())!.width)).toBe(mainWidth);
  // A solid warm surface (owner's reference mood, 2026-10-27): the page behind never reads through the words.
  // Plain since 2026-10-27 (the same set as the full chat): no gradient, no blur.
  expect(await chat.locator('.kfw-shell').evaluate(el => { const s = getComputedStyle(el); return s.backgroundColor === 'rgb(252, 251, 250)' && s.backgroundImage === 'none' && s.backdropFilter === 'none'; })).toBe(true);
  await expect(chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' })).toBeFocused();
  expect(await textOverlapIssues(page)).toEqual([]);
  // It prepares an action to confirm, like a coworker; confirming changes nothing (sample).
  await chat.getByRole('button', { name: 'ช่วยเพิ่มงานใหม่ให้หน่อย' }).click();
  const card = chat.locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' });
  await expect(card).toBeVisible({ timeout: 10000 });
  await card.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect(card).toContainText('ยืนยันแล้ว (ตัวอย่าง) · ยังไม่มีการเปลี่ยนแปลงข้อมูลจริง');
  await expect(chat.locator('.asx-meta').last()).toContainText('คำตอบตัวอย่าง', { timeout: 6000 });
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-1280-jobs.png');
  // "หน้านี้ใช้ทำอะไร" answers with what the page is for.
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).fill('หน้านี้ใช้ทำอะไร');
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).press('Enter');
  await expect(chat.locator('.asx-md').last()).toContainText('งานทั้งหมด สถานะ และการรับเงินของแต่ละงาน', { timeout: 10000 });
  // Escape closes it and gives focus back to the squirrel.
  await page.keyboard.press('Escape');
  await expect(chat).toHaveCount(0);
  await expect(button).toBeFocused();
  // On another page it knows that page; the full chat (from the sidebar) has the squirrel step aside.
  await page.locator('aside.app-sidebar').getByRole('button', { name: 'ภาพรวม' }).click();
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้าภาพรวม' }).click();
  await expect(panel(page)).toContainText('กำลังดูหน้าภาพรวม');
  await page.locator('aside.app-sidebar').getByRole('button', { name: 'เลขากระรอก', exact: true }).click();
  await expect(page).toHaveURL(/\/assistant/);
  await expect(buddy(page)).toHaveCount(0);
  await expect(page.locator('.kfw')).toHaveCount(0);
  expect(calls.filter(call => /openai|anthropic|gemini|line\.me|\/api\/(ai|assistant|chat)/i.test(call))).toEqual([]);
});

// Formal เลขากระรอก on computers (owner, 2026-10-26: the climbing squirrel and its comic bubble read as a toy, "ไม่ได้
// เหมือนพวกนักบัญชีใช้"; it had replaced the 2026-10-26 climbing squirrel): a plain glass pill with the squirrel in a
// round avatar (headset only), its face showing what is happening, and a small status card above the pill for real
// events only: a send in progress after the chat is closed, a card waiting for a yes, an answer that arrived unseen.
// An answer is never shown as a job done, and it is said in the squirrel's own words, typed out (owner: "น้องพิมพ์ออก
// มาเลยเป็นประโยค"). No hello on hover, no rainbow ring.
const say = (page: Page) => page.locator('.asx-climb-say');
const typed = (page: Page) => page.locator('.asx-climb-say .asx-climb-typed');
test('computers: the squirrel stands at the corner and waves; its bubble says hello now and then, and what is happening', async ({ page }) => {
  await open(page, 1280, 820, { path: '/jobs' });
  const button = page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' });
  await expect(button).toBeVisible();
  await expect(say(page)).toHaveCount(0);
  await expect(page.locator('.mascot-climb')).toHaveCount(0);
  // Version 2 (owner, 2026-10-27: "ชอบแบบที่สอง"): the official squirrel standing whole at the corner, waving, in its headset
  // (2026-10-29), no ring; no words or shortcut on a pill any more.
  expect(await button.evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
  const face = button.locator('.asx-buddy-stand');
  await expect(face.locator('.mo-pro')).toHaveCount(1); // Pro wears the suit, no headset (owner, 2026-12-05)
  await expect(face.locator('.mpg-back')).toHaveCount(0);
  await expect(face).toHaveAttribute('data-mood', 'wave');
  await expect(button.locator('.asx-buddy-label, kbd')).toHaveCount(0);
  const pill = (await button.boundingBox())!;
  expect([Math.round(pill.width), Math.round(pill.height)]).toEqual([96, 96]);
  // Its hello in a bubble at its left, now and then: "มีอะไรให้ช่วยไหมครับ" and only "กดที่ผม" under it (no ⌘K).
  const hello = page.locator('.asx-hello-say');
  await expect(hello).toHaveText('มีอะไรให้ช่วยไหมครับกดที่ผม');
  await expect(hello).not.toContainText('⌘');
  await expect.poll(() => hello.evaluate(el => Number(getComputedStyle(el).opacity)), { timeout: 4000 }).toBeGreaterThan(0.9);
  const bubble = (await hello.boundingBox())!;
  expect(bubble.x + bubble.width).toBeLessThanOrEqual(pill.x + 8);
  expect(bubble.y + bubble.height).toBeLessThanOrEqual(pill.y + pill.height);
  // A speech bubble out of the squirrel (owner, 2026-10-27: "กล่องข้อความโค้ง ๆ ออกมาจากตัวน้อง ... ให้คลิกเพื่อใช้งาน"):
  // its tail curls out toward the squirrel, it stays up while nothing else is said, and pressing it opens เลขา.
  const tail = (await hello.locator('.asx-say-tail').boundingBox())!;
  expect(tail.x + tail.width).toBeGreaterThan(bubble.x + bubble.width + 12);
  expect(tail.x + tail.width).toBeLessThanOrEqual(pill.x + 30);
  expect(tail.y + tail.height).toBeGreaterThan(bubble.y + bubble.height);
  expect(await hello.evaluate(el => getComputedStyle(el).animationIterationCount)).toBe('1');
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'stand-hello-bubble.png');
  await hello.click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(hello).toBeVisible();
  // Hovering says nothing.
  await button.hover();
  await page.waitForTimeout(700);
  await expect(say(page)).toHaveCount(0);
  await expect(page.locator('.mascot-climb')).toHaveCount(0);
  // Ask for something to confirm, then close the chat while it thinks: the card tells the steps outside.
  await button.click();
  const chat = panel(page);
  await chat.getByRole('button', { name: 'ช่วยเพิ่มงานใหม่ให้หน่อย' }).click();
  await page.keyboard.press('Escape');
  await expect(chat).toHaveCount(0);
  await page.mouse.move(400, 300);
  await expect(typed(page)).toHaveText('กำลังคิด');
  await expect(face).toHaveAttribute('data-mood', 'thinking');
  await expect(face.locator('.mo-pro')).toHaveCount(1);
  // The squirrel types the answer itself; it stays while the card waits for a yes, with a checking face.
  await expect(typed(page)).toHaveText('นี่คือรายละเอียดที่จะบันทึกครับ ตรวจสอบก่อนกดยืนยันได้เลย', { timeout: 10000 });
  await expect(say(page)).toHaveAttribute('data-kind', 'awaiting');
  await expect(say(page)).toHaveClass(/is-said/);
  await expect(say(page)).toHaveAttribute('role', 'status');
  await expect(face).toHaveAttribute('data-mood', 'checking');
  await page.waitForTimeout(700);
  // The news takes the same bubble at the squirrel's left (the hello steps aside), with no tail.
  await expect(hello).toHaveCount(0);
  const card = (await say(page).boundingBox())!;
  expect(card.x + card.width).toBeLessThanOrEqual(pill.x + 8);
  expect(card.y + card.height).toBeLessThanOrEqual(pill.y + pill.height);
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(await say(page).evaluate(el => getComputedStyle(el, '::after').content)).toBe('none');
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-status-awaiting.png');
  // Tapping the card opens the chat with the draft; once confirmed nothing is left to tell.
  await say(page).click();
  await expect(chat).toBeVisible();
  const draft = chat.locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' });
  await draft.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect(draft).toContainText('ยืนยันแล้ว (ตัวอย่าง)');
  await page.keyboard.press('Escape');
  await page.mouse.move(400, 300);
  await page.waitForTimeout(500);
  await expect(say(page)).toHaveCount(0);
  // An answer that arrives while the chat is closed waits on the pill until the chat is opened.
  await button.click();
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).fill('หน้านี้ใช้ทำอะไร');
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).press('Enter');
  await page.keyboard.press('Escape');
  await page.mouse.move(400, 300);
  // A long answer: its first words as one plain sentence (no ** marks), cut at a word with "…"; the chat has the rest.
  await expect(typed(page)).toHaveText(/^หน้างานใช้ดูงานทั้งหมด สถานะ และการรับเงินของแต่ละงานครับ .+…$/, { timeout: 10000 });
  await expect(say(page)).toHaveAttribute('data-kind', 'answered');
  const lines = await typed(page).evaluate(el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines).toBeLessThanOrEqual(3);
  await page.waitForTimeout(300);
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-status-answer.png');
  await button.click();
  await expect(chat.locator('.asx-md').last()).toContainText('งานทั้งหมด สถานะ และการรับเงินของแต่ละงาน');
  // The panel's questions are one grouped list with chevrons; its greeting has the small avatar, no glow.
  await page.keyboard.press('Escape');
  await page.mouse.move(400, 300);
  await page.waitForTimeout(500);
  await expect(say(page)).toHaveCount(0);
});

// Owner's brief "FLOATING TOP MASCOT CHAT UI V2" (2026-10-26): the official squirrel perches on the middle of the
// window's top edge, paws on the edge, its name on a dark capsule under it; the header has only minimise, maximise and
// close; the window moves, resizes and remembers; minimising folds it into the squirrel; it keeps clear of documents.
const win = (page: Page) => page.locator('.kfw');
const rectOf = (page: Page, selector: string) => page.locator(selector).first().evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const overlaps = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Waits out the window's short open animation, so measurements are of where it really is. */
const settle = (page: Page) => expect.poll(() => win(page).evaluate(el => getComputedStyle(el).transform)).toBe('none');
async function openWindow(page: Page, path = '/jobs', width = 1280, height = 820, dark = false) {
  await open(page, width, height, { path, dark });
  await page.locator('.asx-buddy-btn').click();
  await expect(win(page)).toBeVisible();
  await settle(page);
}

for (const dark of [false, true]) {
  test(`computers${dark ? ', dark' : ''}: the squirrel perches on the middle of the window's top edge, its name under it, never clipped`, async ({ page }) => {
    await openWindow(page, '/dashboard', 1280, 820, dark);
    const w = await rectOf(page, '.kfw');
    const perch = await rectOf(page, '.kfw-perch');
    const name = await rectOf(page, '.kfw-name');
    // In the middle, rising above the edge, its paws on the edge (to the pixel), fully on screen.
    expect(Math.abs(perch.x + perch.w / 2 - (w.x + w.w / 2))).toBeLessThanOrEqual(1);
    expect(perch.y).toBeLessThan(w.y - 40);
    expect(Math.abs(perch.y + perch.h - (w.y + 1))).toBeLessThanOrEqual(1.5);
    expect(perch.y).toBeGreaterThanOrEqual(0);
    // Outside the clipped glass, so nothing cuts it off; the official drawing in its headset alone (2026-10-29), no outfit, no glow.
    expect(await page.locator('.kfw-perch').evaluate(el => el.closest('.kfw-shell') === null && getComputedStyle(el.closest('.kfw')!).overflow === 'visible')).toBe(true);
    await expect(page.locator('.kfw-perch .mo-pro')).toHaveCount(1);
    await expect(win(page).locator('.mpg-back, .mpg-spark')).toHaveCount(0);
    await expect(page.locator('.kfw-perch [data-holo]')).toHaveCount(0);
    expect(await page.locator('.kfw-perch').evaluate(el => getComputedStyle(el).filter)).toBe('none');
    // The dark capsule under it, centred, inside the window.
    await expect(page.locator('.kfw-name')).toHaveText('เลขากระรอก');
    expect(Math.abs(name.x + name.w / 2 - (w.x + w.w / 2))).toBeLessThanOrEqual(1);
    expect(name.y).toBeGreaterThanOrEqual(w.y);
    // Dock at the right (2026-11-16), minimise, open the full chat and close, in the top right, clear of the squirrel and its name.
    const controls = win(page).locator('.kfw-controls button');
    await expect(controls).toHaveCount(4);
    expect(await controls.evaluateAll(list => list.map(el => el.getAttribute('aria-label')))).toEqual(['ชิดขวา หน้าแอปหดให้', 'ย่อหน้าต่าง', 'เปิดแชตเต็ม', 'ปิด']);
    const ctrl = await rectOf(page, '.kfw-controls');
    expect(overlaps(ctrl, perch) || overlaps(ctrl, name)).toBe(false);
    expect(ctrl.x + ctrl.w).toBeGreaterThan(w.x + w.w - 24);
    // The same set as the full chat (owner, 2026-10-27: "ทำเป็นชุดใหม่ทั้งหมด ... ฟอนต์ยังเป็น CI เดิม"): the chat's own type, no
    // gradient card; the greeting is the time of day and a question, never "สวัสดีครับ คุณ…".
    const chatFont = await page.evaluate(() => { const probe = document.createElement('div'); probe.className = 'asx'; document.body.append(probe); const font = getComputedStyle(probe).fontFamily; probe.remove(); return font; });
    expect(await win(page).evaluate(el => getComputedStyle(el).fontFamily)).toBe(chatFont);
    expect(chatFont).toMatch(/^"?Krarok Chat Thai"?, -apple-system/); // the iPhone's own type (owner, 2026-12-05)
    await expect(win(page).locator('.kfw-hero')).toHaveCount(0);
    await expect(win(page).locator('.kfw-welcome h3')).toHaveText(GREETING);
    await expect(win(page).locator('.kfw-welcome p')).toHaveText(/ครับ$/);
    await expect(win(page).getByText(/สวัสดีครับ คุณ/)).toHaveCount(0);
    // No usage meter in the header (owner, 2026-12-03).
    await expect(win(page).locator('.kfw-head .kfw-token')).toHaveCount(0);
    // The name is said once (the capsule). One mic in the composer (owner, 2026-10-27), as in the full chat.
    await expect(win(page).getByText('เลขากระรอก', { exact: true })).toHaveCount(1);
    await expect(win(page).locator('.asx-buddy-composer .asx-mic')).toHaveCount(1);
    // The questions as one grouped list with chevrons.
    const rows = win(page).getByRole('group', { name: 'คำถามแนะนำ' }).getByRole('button');
    await expect(rows.first().locator('.asx-buddy-go')).toHaveCount(1);
    const [a, b] = await rows.evaluateAll(list => list.slice(0, 2).map(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; }));
    expect(Math.round(a.x)).toBe(Math.round(b.x));
    expect(b.y).toBeGreaterThan(a.y + a.h - 1);
    expect(await textOverlapIssues(page)).toEqual([]);
    await snap(page, `float-perch${dark ? '-dark' : ''}.png`);
  });
}

test('computers: the window moves and resizes inside the screen, remembers its place, and the squirrel stays in the middle', async ({ page }) => {
  await openWindow(page);
  const start = await rectOf(page, '.kfw');
  const head = await rectOf(page, '.kfw-head');
  // Drag by the header's empty part.
  await page.mouse.move(head.x + 70, head.y + 26); await page.mouse.down();
  await page.mouse.move(head.x - 330, head.y - 80, { steps: 10 }); await page.mouse.up();
  const moved = await rectOf(page, '.kfw');
  const room = 12 + Math.round(Math.min(136, Math.max(96, start.w * 0.34)) * 0.64); // the squirrel's room above the window
  expect(Math.round(moved.x)).toBe(Math.round(start.x - 400)); expect(Math.round(moved.y)).toBe(Math.max(Math.round(start.y - 106), room));
  let perch = await rectOf(page, '.kfw-perch');
  expect(Math.abs(perch.x + perch.w / 2 - (moved.x + moved.w / 2))).toBeLessThanOrEqual(1);
  // Dragging the squirrel moves the window too, and a drag never presses a button.
  await page.mouse.move(perch.x + perch.w / 2, perch.y + 20); await page.mouse.down();
  await page.mouse.move(perch.x + perch.w / 2 + 60, perch.y + 50, { steps: 6 }); await page.mouse.up();
  const byPerch = await rectOf(page, '.kfw');
  expect(Math.round(byPerch.x - moved.x)).toBe(60); expect(Math.round(byPerch.y - moved.y)).toBe(30);
  await expect(win(page)).toBeVisible();
  // Resize from the bottom-right corner and from the left edge.
  const se = await rectOf(page, '.kfw-rz.is-se');
  await page.mouse.move(se.x + se.w / 2, se.y + se.h / 2); await page.mouse.down(); await page.mouse.move(se.x + se.w / 2 + 80, se.y + se.h / 2 + 40, { steps: 6 }); await page.mouse.up();
  const grown = await rectOf(page, '.kfw');
  expect(Math.round(grown.w - byPerch.w)).toBe(80); expect(Math.round(grown.h - byPerch.h)).toBe(40);
  const west = await rectOf(page, '.kfw-rz.is-w');
  await page.mouse.move(west.x + 3, west.y + 40); await page.mouse.down(); await page.mouse.move(west.x + 400, west.y + 40, { steps: 6 }); await page.mouse.up();
  const narrow = await rectOf(page, '.kfw');
  expect(Math.round(narrow.w)).toBe(320); // never narrower than the chat reads well in
  expect(Math.round(narrow.x + narrow.w)).toBe(Math.round(grown.x + grown.w)); // the right edge stayed put
  perch = await rectOf(page, '.kfw-perch');
  expect(Math.abs(perch.x + perch.w / 2 - (narrow.x + narrow.w / 2))).toBeLessThanOrEqual(1);
  // Never off the screen, the squirrel included.
  const head2 = await rectOf(page, '.kfw-head');
  await page.mouse.move(head2.x + 40, head2.y + 26); await page.mouse.down(); await page.mouse.move(-500, -500, { steps: 8 }); await page.mouse.up();
  const corner = await rectOf(page, '.kfw');
  perch = await rectOf(page, '.kfw-perch');
  expect(corner.x).toBeGreaterThanOrEqual(12); expect(perch.y).toBeGreaterThanOrEqual(12);
  // The composer stays whole and reachable at the smallest size.
  const composer = await rectOf(page, '.kfw .asx-buddy-composer');
  expect(composer.y + composer.h).toBeLessThanOrEqual(corner.y + corner.h);
  // Remembered after a reload.
  await page.reload();
  await page.locator('.asx-buddy-btn').click();
  await expect(win(page)).toBeVisible();
  await settle(page);
  const again = await rectOf(page, '.kfw');
  expect([Math.round(again.x), Math.round(again.y), Math.round(again.w)]).toEqual([Math.round(corner.x), Math.round(corner.y), Math.round(corner.w)]);
  // The keyboard moves it too (arrows on the grip), and a double-click on the header puts it back where it started.
  await win(page).getByRole('button', { name: /^ย้ายหน้าต่าง/ }).focus();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  const keyed = await rectOf(page, '.kfw');
  expect(Math.round(keyed.x - again.x)).toBe(32); expect(Math.round(keyed.y - again.y)).toBe(16);
  const head3 = await rectOf(page, '.kfw-head');
  await page.mouse.dblclick(head3.x + 60, head3.y + 26);
  const reset = await rectOf(page, '.kfw');
  expect([Math.round(reset.x), Math.round(reset.y), Math.round(reset.w), Math.round(reset.h)]).toEqual([Math.round(start.x), Math.round(start.y), Math.round(start.w), Math.round(start.h)]);
});

// Docked at the right (owner, 2026-11-16: "ลากเมาส์ไปไว้มุมขวาสุดแล้วมันก็จะมีช่องให้ใส่ พอใส่ปั๊บมันก็จะอยู่ฝั่งขวา แล้วก็จะบีบ
// UI ของฝั่ง preview ... ย่นลงมาอีกนิดนึง"): dragged to the right edge, an outline offers the dock; let go and the chat runs
// top to bottom at the right while the page card makes room; its left edge resizes it; dragging its head away, or the
// button, floats it again; it is remembered; minimised, the page takes its width back.
const pageCard = (page: Page) => rectOf(page, '.app-shell > .asx-panel-host');
const settleDock = (page: Page) => page.waitForTimeout(450);
for (const dark of [false, true]) {
  test(`computers${dark ? ', dark' : ''}: dragged to the right edge the chat docks there and the page makes room; it floats again when dragged away`, async ({ page }) => {
    await openWindow(page, '/jobs', 1440, 900, dark);
    const full = await pageCard(page);
    const head = await rectOf(page, '.kfw-head');
    await page.mouse.move(head.x + 70, head.y + 26); await page.mouse.down();
    await page.mouse.move(1440 - 120, head.y + 40, { steps: 6 });
    await expect(page.getByTestId('kfw-dock-offer')).toHaveCount(0);
    await page.mouse.move(1440 - 16, head.y + 40, { steps: 6 });
    const offer = page.getByTestId('kfw-dock-offer');
    await expect(offer).toBeVisible();
    await expect(offer).toContainText('วางที่นี่ เพื่อชิดขวา');
    await snap(page, `dock-offer${dark ? '-dark' : ''}.png`);
    await page.mouse.up();
    await expect(offer).toHaveCount(0);
    await expect(win(page)).toHaveClass(/is-docked/);
    await settleDock(page);
    // A sheet from the very top to the very bottom against the right edge (owner: "ขึ้นมายาวๆแบบนี้เลย"), the squirrel in its head.
    const docked = await rectOf(page, '.kfw');
    expect([Math.round(docked.x + docked.w), Math.round(docked.y), Math.round(docked.h)]).toEqual([1440, 0, 900]);
    expect(Math.round(docked.w)).toBe(420);
    await expect(page.locator('.kfw-perch')).toHaveCount(0);
    await expect(win(page).locator('.kfw-dock-face')).toBeVisible();
    // The sidebar shows its icons, each still named for screen readers and as a tooltip.
    expect(Math.round((await rectOf(page, '.app-sidebar')).w)).toBe(76);
    await expect(page.locator('.app-sidebar').getByRole('button', { name: 'งาน', exact: true })).toHaveAttribute('title', 'งาน');
    // The page card ends 12px before the chat: nothing of the page under it.
    const card = await pageCard(page);
    expect(Math.round(card.x + card.w)).toBe(Math.round(docked.x - 12));
    expect(card.w).toBeLessThan(full.w - 400);
    expect(await page.evaluate(() => document.documentElement.classList.contains('has-kfw-dock'))).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await snap(page, `dock-jobs${dark ? '-dark' : ''}.png`);
    // Only the left edge resizes it, and the page follows.
    await expect(page.locator('.kfw-rz')).toHaveCount(1);
    const west = await rectOf(page, '.kfw-rz.is-w');
    await page.mouse.move(west.x + 6, west.y + 60); await page.mouse.down(); await page.mouse.move(west.x - 94, west.y + 60, { steps: 6 }); await page.mouse.up();
    await settleDock(page);
    const wider = await rectOf(page, '.kfw');
    expect(Math.round(wider.w)).toBe(520);
    expect(Math.round((await pageCard(page)).x + (await pageCard(page)).w)).toBe(Math.round(wider.x - 12));
    // Remembered after a reload.
    await page.reload();
    await page.locator('.asx-buddy-btn').click();
    await expect(win(page)).toHaveClass(/is-docked/);
    await settleDock(page);
    expect(Math.round((await rectOf(page, '.kfw')).w)).toBe(520);
    // Minimised, the page takes its width back; opened again, it is docked again.
    await win(page).getByRole('button', { name: 'ย่อหน้าต่าง' }).click();
    await settleDock(page);
    expect(Math.round((await pageCard(page)).w)).toBe(Math.round(full.w));
    await page.locator('.kfm-btn, [aria-label="เปิดแชตเลขากระรอกอีกครั้ง"]').first().click();
    await expect(win(page)).toHaveClass(/is-docked/);
    // Opened again: its short animation done before it is taken by the head.
    await settle(page);
    await settleDock(page);
    // Dragging its head away floats it again, under the pointer, at its own size (by the empty part between the name and
    // the token ring and the buttons).
    const dockedHead = await rectOf(page, '.kfw-head');
    const grab = { x: dockedHead.x + dockedHead.w * 0.62, y: dockedHead.y + dockedHead.h / 2 };
    await page.mouse.move(grab.x, grab.y); await page.mouse.down();
    await page.mouse.move(grab.x - 40, grab.y + 20, { steps: 4 });
    await page.mouse.move(600, 420, { steps: 8 }); await page.mouse.up();
    await expect(win(page)).not.toHaveClass(/is-docked/);
    await settleDock(page);
    const floating = await rectOf(page, '.kfw');
    expect(Math.round(floating.w)).toBe(Math.round(full.w > 0 ? 400 : 0));
    expect(Math.abs(floating.x + floating.w / 2 - 600)).toBeLessThan(12);
    expect(Math.round((await pageCard(page)).w)).toBe(Math.round(full.w));
    // The button docks and floats it too.
    await win(page).getByRole('button', { name: 'ชิดขวา หน้าแอปหดให้' }).click();
    await expect(win(page)).toHaveClass(/is-docked/);
    await win(page).getByRole('button', { name: 'แยกเป็นหน้าต่างลอย' }).click();
    await expect(win(page)).not.toHaveClass(/is-docked/);
  });
}

test('computers: docked, the pages keep their text apart at 1280px', async ({ page }) => {
  await openWindow(page, '/dashboard', 1280, 820);
  await win(page).getByRole('button', { name: 'ชิดขวา หน้าแอปหดให้' }).click();
  await settleDock(page);
  for (const path of ['/dashboard', '/jobs', '/incomeExpense', '/receivables', '/invoice', '/settings']) {
    await page.evaluate(to => { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
    await page.waitForTimeout(700);
    await expect(win(page)).toHaveClass(/is-docked/);
    expect(await textOverlapIssues(page), path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), path).toBe(true);
    await snap(page, `dock-1280${path.replace('/', '-')}.png`);
  }
});

// iPads (owner, 2026-11-16: "ตรงน้องกระรอกอ่ะ มุมมองอ่ะ ที่ว่าเอาไว้แท็บฝั่งขวา ปรับใช้ในมุมมอง iPad ด้วยนะ"): lying down, the
// chat docks beside the page as on computers, a little narrower so the page keeps its layout; upright, a page beside it
// would be narrower than a phone's, so the sheet lies over the page's right side, top to bottom, and the page keeps its
// width. Fingers drag it to the edge and take its edge by a visible handle.
async function finger(page: Page, from: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  let at = from;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  return {
    move: async (to: { x: number; y: number }, steps = 8) => {
      for (let i = 1; i <= steps; i += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x + (to.x - at.x) * i / steps, y: at.y + (to.y - at.y) * i / steps }] });
      }
      at = to;
    },
    up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  };
}
const IPAD_PAGES = ['/dashboard', '/jobs', '/incomeExpense', '/receivables', '/calendar', '/invoice', '/settings'];
async function pagesStayWhole(page: Page, name: string) {
  for (const path of IPAD_PAGES) {
    await page.evaluate(to => { window.history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
    await page.waitForTimeout(700);
    await expect(win(page)).toHaveClass(/is-docked/);
    expect(await textOverlapIssues(page), path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), path).toBe(true);
    // Nothing of the page runs out of its card sideways.
    expect(await page.locator('#main-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1), path).toBe(true);
    await snap(page, `${name}${path.replace('/', '-')}.png`);
  }
}
async function headerFits(page: Page) {
  const sheet = await rectOf(page, '.kfw');
  const items = await page.locator('.kfw-head').evaluate(head => Array.from(head.querySelectorAll('button, .kfw-name, .kfw-dock-face')).map(el => {
    const r = el.getBoundingClientRect(); return { x: r.x, w: r.width, name: (el as HTMLElement).className };
  }).filter(item => item.w > 0));
  for (const item of items) expect(item.x + item.w, item.name).toBeLessThanOrEqual(sheet.x + sheet.w - 4);
  const sorted = items.sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i += 1) expect(sorted[i].x, `${sorted[i - 1].name} | ${sorted[i].name}`).toBeGreaterThanOrEqual(sorted[i - 1].x + sorted[i - 1].w - 0.5);
}

test.describe('iPads', () => {
  test.use({ hasTouch: true });

  for (const dark of [false, true]) {
    test(`lying down${dark ? ', dark' : ''}: a finger drags the chat to the right edge, it docks beside the page, and its handle resizes it`, async ({ page }) => {
      await openWindow(page, '/jobs', 1180, 760, dark);
      const full = await pageCard(page);
      await expect(win(page).getByTestId('kfw-dock')).toHaveAttribute('aria-label', 'ชิดขวา หน้าแอปหดให้');
      const head = await rectOf(page, '.kfw-head');
      const touch = await finger(page, { x: head.x + 70, y: head.y + 26 });
      await touch.move({ x: 1180 - 140, y: head.y + 40 });
      await expect(page.getByTestId('kfw-dock-offer')).toHaveCount(0);
      await touch.move({ x: 1180 - 20, y: head.y + 40 });
      await expect(page.getByTestId('kfw-dock-offer')).toBeVisible();
      await snap(page, `ipad-dock-offer${dark ? '-dark' : ''}.png`);
      await touch.up();
      await expect(win(page)).toHaveClass(/is-docked/);
      await expect(win(page)).not.toHaveClass(/is-over/);
      await settleDock(page);
      // Top to bottom at the right, narrower than on computers so the page keeps 780px.
      const docked = await rectOf(page, '.kfw');
      expect([Math.round(docked.x + docked.w), Math.round(docked.y), Math.round(docked.h), Math.round(docked.w)]).toEqual([1180, 0, 760, 376]);
      expect(Math.round((await rectOf(page, '.app-sidebar')).w)).toBe(76);
      const card = await pageCard(page);
      expect(Math.round(card.x + card.w)).toBe(Math.round(docked.x - 12));
      expect(card.w).toBeLessThan(full.w - 300);
      await headerFits(page);
      expect(await textOverlapIssues(page)).toEqual([]);
      await snap(page, `ipad-dock-jobs${dark ? '-dark' : ''}.png`);
      // The handle on its left edge is there for a finger, and the finger resizes it; the page follows.
      const handle = await rectOf(page, '.kfw-rz.is-w');
      expect(handle.w).toBeGreaterThanOrEqual(24);
      expect(await page.locator('.kfw-rz.is-w').evaluate(el => getComputedStyle(el, '::after').height)).toBe('44px');
      const grip = await finger(page, { x: handle.x + handle.w / 2, y: handle.y + handle.h / 2 });
      await grip.move({ x: handle.x + handle.w / 2 + 120, y: handle.y + handle.h / 2 });
      await grip.up();
      await settleDock(page);
      const narrow = await rectOf(page, '.kfw');
      expect(Math.round(narrow.w)).toBe(340);
      expect(Math.round((await pageCard(page)).x + (await pageCard(page)).w)).toBe(Math.round(narrow.x - 12));
      await headerFits(page);
      // A finger dragging its head away floats it again.
      const dockedHead = await rectOf(page, '.kfw-head');
      const away = await finger(page, { x: dockedHead.x + dockedHead.w * 0.5, y: dockedHead.y + dockedHead.h / 2 });
      await away.move({ x: 520, y: 400 });
      await away.up();
      await expect(win(page)).not.toHaveClass(/is-docked/);
      await settleDock(page);
      expect(Math.round((await pageCard(page)).w)).toBe(Math.round(full.w));
    });
  }

  for (const [width, height] of [[1180, 760], [1133, 700], [1080, 760], [1366, 960]] as const) {
    test(`lying down at ${width}×${height}: docked, every page keeps its text apart and inside its card`, async ({ page }) => {
      await openWindow(page, '/dashboard', width, height);
      await win(page).getByRole('button', { name: 'ชิดขวา หน้าแอปหดให้' }).click();
      await settleDock(page);
      await headerFits(page);
      await pagesStayWhole(page, `ipad-${width}`);
    });
  }

  for (const dark of [false, true]) {
    test(`upright${dark ? ', dark' : ''}: the chat docks over the page's right side, top to bottom, and the page keeps its width`, async ({ page }) => {
      await openWindow(page, '/jobs', 820, 1100, dark);
      const full = await pageCard(page);
      const button = win(page).getByTestId('kfw-dock');
      await expect(button).toHaveAttribute('aria-label', 'ชิดขวาเต็มความสูง');
      await button.click();
      await expect(win(page)).toHaveClass(/is-docked/);
      await expect(win(page)).toHaveClass(/is-over/);
      await settleDock(page);
      const sheet = await rectOf(page, '.kfw');
      expect([Math.round(sheet.x + sheet.w), Math.round(sheet.y), Math.round(sheet.h), Math.round(sheet.w)]).toEqual([820, 0, 1100, 394]);
      await expect(page.locator('.kfw-perch')).toHaveCount(0);
      await expect(win(page).locator('.kfw-dock-face')).toBeVisible();
      // The page is not squeezed: same card, same layout, still in use beside the sheet.
      expect(await pageCard(page)).toEqual(full);
      expect(await page.evaluate(() => document.documentElement.classList.contains('has-kfw-dock'))).toBe(false);
      await headerFits(page);
      expect(await textOverlapIssues(page)).toEqual([]);
      await snap(page, `ipad-upright-dock${dark ? '-dark' : ''}.png`);
      // Its handle resizes it, up to about half the screen.
      const handle = await rectOf(page, '.kfw-rz.is-w');
      const grip = await finger(page, { x: handle.x + handle.w / 2, y: handle.y + 300 });
      await grip.move({ x: handle.x + handle.w / 2 - 300, y: handle.y + 300 });
      await grip.up();
      await settleDock(page);
      expect(Math.round((await rectOf(page, '.kfw')).w)).toBe(394);
      // Remembered after a reload, and the button floats it again.
      await page.reload();
      await page.locator('.asx-buddy-btn').click();
      await expect(win(page)).toHaveClass(/is-over/);
      await win(page).getByRole('button', { name: 'แยกเป็นหน้าต่างลอย' }).click();
      await expect(win(page)).not.toHaveClass(/is-docked/);
      // A finger dragging it to the right edge docks it again (once it has glided back to where it floated).
      await settle(page);
      await settleDock(page);
      const head = await rectOf(page, '.kfw-head');
      const touch = await finger(page, { x: head.x + 70, y: head.y + 26 });
      await touch.move({ x: 820 - 18, y: head.y + 60 });
      await expect(page.getByTestId('kfw-dock-offer')).toBeVisible();
      await touch.up();
      await expect(win(page)).toHaveClass(/is-over/);
    });
  }

  test('turned upright and back: over the page upright, beside it lying down, at the width chosen', async ({ page }) => {
    await openWindow(page, '/jobs', 1180, 760);
    await win(page).getByRole('button', { name: 'ชิดขวา หน้าแอปหดให้' }).click();
    await settleDock(page);
    expect(Math.round((await rectOf(page, '.kfw')).w)).toBe(376);
    await page.setViewportSize({ width: 820, height: 1100 });
    await settleDock(page);
    await expect(win(page)).toHaveClass(/is-over/);
    expect(await page.evaluate(() => document.documentElement.classList.contains('has-kfw-dock'))).toBe(false);
    const upright = await rectOf(page, '.kfw');
    expect([Math.round(upright.x + upright.w), Math.round(upright.h)]).toEqual([820, 1100]);
    await page.setViewportSize({ width: 1180, height: 760 });
    await settleDock(page);
    await expect(win(page)).not.toHaveClass(/is-over/);
    const back = await rectOf(page, '.kfw');
    expect(Math.round(back.w)).toBe(376);
    expect(Math.round((await pageCard(page)).x + (await pageCard(page)).w)).toBe(Math.round(back.x - 12));
  });
});

test('computers: while เลขา works, a hologram screen rises in front of the squirrel and its paws tap on it', async ({ page }) => {
  await openWindow(page);
  await expect(page.locator('.kfw-perch [data-holo]')).toHaveCount(0);
  await win(page).getByRole('button', { name: 'ช่วยเพิ่มงานใหม่ให้หน่อย' }).click();
  await expect(page.locator('.kfw-perch [data-holo]')).toHaveCount(1);
  await expect(page.locator('.kfw-perch .mascot-tap')).toHaveCount(2);
  await snap(page, 'float-hologram.png');
  // Done: the screen goes and the paws rest on the edge again.
  await expect(win(page).locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' })).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.kfw-perch [data-holo]')).toHaveCount(0, { timeout: 6000 });
  await expect(page.locator('.kfw-perch .mascot-tap')).toHaveCount(0);
});

test('computers: minimise folds the chat into the squirrel, which keeps the conversation and its work and opens it again', async ({ page }) => {
  await openWindow(page);
  await win(page).getByRole('button', { name: 'ช่วยเพิ่มงานใหม่ให้หน่อย' }).click();
  const card = win(page).locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' });
  await expect(card).toBeVisible({ timeout: 10000 });
  await win(page).getByRole('button', { name: 'ย่อหน้าต่าง' }).click();
  await expect(win(page)).toBeHidden();
  await expect(page.locator('.asx-buddy-btn')).toBeHidden();
  const mini = page.getByRole('button', { name: 'เปิดแชตเลขากระรอกอีกครั้ง' });
  await expect(mini).toBeVisible(); await expect(mini).toBeFocused();
  // Its words come from what really happened: the draft waits for a yes.
  const say = page.locator('.kfw-mini-say');
  await expect(say).toContainText('นี่คือรายละเอียดที่จะบันทึกครับ', { timeout: 6000 });
  await expect(say).toHaveAttribute('role', 'status');
  const m = await rectOf(page, '.kfw-mini');
  const words = await rectOf(page, '.kfw-mini-say');
  expect(overlaps(m, words)).toBe(false);
  expect(m.x + m.w).toBeLessThanOrEqual(1280 - 12); expect(m.y + m.h).toBeLessThanOrEqual(820 - 12);
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'float-folded.png');
  // It can be dragged; a drag is not a tap.
  await page.mouse.move(m.x + m.w / 2, m.y + m.h / 2); await page.mouse.down(); await page.mouse.move(m.x + m.w / 2 - 300, m.y + m.h / 2 - 200, { steps: 8 }); await page.mouse.up();
  await expect(win(page)).toBeHidden();
  const dragged = await rectOf(page, '.kfw-mini');
  expect([Math.round(m.x - dragged.x), Math.round(m.y - dragged.y)]).toEqual([300, 200]);
  // A tap opens the window again with everything as it was.
  await mini.click();
  await expect(win(page)).toBeVisible();
  await settle(page);
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: 'บันทึกงาน' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'เปิดแชตเลขากระรอกอีกครั้ง' })).toHaveCount(0);
  // Close returns to the pill; Escape closes only from inside the window.
  await page.locator('#main-content').click({ position: { x: 40, y: 400 } });
  await page.keyboard.press('Escape');
  await expect(win(page)).toBeVisible();
  await win(page).getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).focus();
  await page.keyboard.press('Escape');
  await expect(win(page)).toHaveCount(0);
  await expect(page.locator('.asx-buddy-btn')).toBeFocused();
});

// The expand button opens the full chat page, the same one as the sidebar's เลขากระรอก (owner, 2026-10-27: "2 หน้านี้มันควร
// เป็นหน้าเดียวกัน"), with the conversation as it stood; neither says "สวัสดีครับ คุณ…" (2026-10-27): both greet for the time of day.
test('computers: the expand button opens the full chat page with the same conversation, and no greeting there', async ({ page }) => {
  await openWindow(page, '/jobs', 1440, 900);
  const chat = page.locator('section.asx');
  // Nothing asked yet: the full chat opens on its own start, without the window's greeting.
  await expect(win(page).locator('.kfw-welcome h3')).toHaveText(GREETING);
  await win(page).getByRole('button', { name: 'เปิดแชตเต็ม' }).click();
  await expect(page).toHaveURL(/\/assistant/);
  await expect(win(page)).toHaveCount(0);
  await expect(chat.getByRole('heading', { name: GREETING })).toBeVisible();
  await expect(page.getByText(/สวัสดีครับ คุณ/)).toHaveCount(0);
  // Back to the page it was opened on: the small window greets again.
  await chat.getByRole('button', { name: 'กลับ', exact: true }).first().click();
  await expect(page).toHaveURL(/\/jobs/);
  await page.locator('.asx-buddy-btn').click();
  await expect(win(page)).toBeVisible();
  await settle(page);
  await expect(win(page).locator('.kfw-welcome h3')).toHaveText(GREETING);
  // A question with a card still waiting for a yes, and something typed: all of it goes to the full chat.
  await win(page).getByRole('button', { name: 'ช่วยเพิ่มงานใหม่ให้หน่อย' }).click();
  await expect(win(page).locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' })).toBeVisible({ timeout: 10000 });
  await expect(win(page).getByRole('button', { name: 'เปิดแชตเต็ม' })).not.toHaveAttribute('aria-disabled', 'true');
  await win(page).getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).fill('ราคา 5,000 บาท');
  await win(page).getByRole('button', { name: 'เปิดแชตเต็ม' }).click();
  await expect(page).toHaveURL(/\/assistant/);
  await expect(win(page)).toHaveCount(0);
  await expect(chat.locator('.asx-msg.is-me').first()).toContainText('ช่วยเพิ่มงานใหม่ให้หน่อย');
  const card = chat.locator('.asx-rcard').filter({ hasText: 'เพิ่มงานใหม่ 1 งาน' });
  await expect(card.getByRole('button', { name: 'บันทึกงาน' })).toBeEnabled();
  await expect(chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' })).toHaveValue('ราคา 5,000 บาท');
  await expect(chat.getByRole('heading', { name: GREETING })).toHaveCount(0);
  await expect(page.getByText(/สวัสดีครับ คุณ/)).toHaveCount(0);
  // It is a chat of the history like any other, open and first.
  const side = chat.getByRole('complementary', { name: 'ประวัติแชต' });
  await expect(side.locator('.asx-side-item[aria-current="page"]')).toContainText('ช่วยเพิ่มงานใหม่ให้หน่อย');
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'expand-full-chat.png');
  // The card works there as it would have in the window.
  await card.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect(card.locator('.asx-card-state')).toHaveText(/บันทึกแล้ว|ยืนยันแล้ว/, { timeout: 8000 });
});

test('computers: the chat keeps clear of a document preview, folds when there is no room, and goes back when it closes', async ({ page }) => {
  await openWindow(page, '/jobs', 1365, 860);
  const home = await rectOf(page, '.kfw');
  const footprint = async () => { const w = await rectOf(page, '.kfw'); const p = await rectOf(page, '.kfw-perch'); return { x: w.x, y: p.y, w: w.w, h: w.y + w.h - p.y }; };
  const preview = (box: { left: number; top: number; width: number; height: number }) => page.evaluate(b => {
    const el = document.createElement('div');
    el.id = 'fake-preview'; el.dataset.krarokAvoid = 'document';
    Object.assign(el.style, { position: 'fixed', left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, background: 'rgba(0,0,0,0.05)' });
    document.body.appendChild(el);
  }, box);
  const close = () => page.evaluate(() => document.getElementById('fake-preview')?.remove());
  // A preview on the right half: the window moves to the left of it, its squirrel included.
  await preview({ left: 700, top: 0, width: 665, height: 860 });
  await expect.poll(async () => (await footprint()).x + (await footprint()).w <= 700 - 12).toBe(true);
  const zone = await rectOf(page, '#fake-preview');
  expect(overlaps(await footprint(), zone)).toBe(false);
  await snap(page, 'float-avoid.png');
  // Closed: back where it was.
  await close();
  await expect.poll(async () => Math.round((await rectOf(page, '.kfw')).x)).toBe(Math.round(home.x));
  // A preview that leaves no room: the chat folds into the squirrel, which sits clear of it, and opens again afterwards.
  await preview({ left: 60, top: 60, width: 1150, height: 740 });
  await expect(win(page)).toBeHidden({ timeout: 3000 });
  const mini = await rectOf(page, '.kfw-mini');
  expect(overlaps(mini, await rectOf(page, '#fake-preview'))).toBe(false);
  await close();
  await expect(win(page)).toBeVisible({ timeout: 3000 });
  await settle(page);
  expect(Math.round((await rectOf(page, '.kfw')).x)).toBe(Math.round(home.x));
  // Moved by the user during a preview: it stays where they put it, during the preview and after it.
  await preview({ left: 700, top: 0, width: 665, height: 860 });
  await expect.poll(async () => (await footprint()).x + (await footprint()).w <= 700 - 12).toBe(true);
  const head = await rectOf(page, '.kfw-head');
  await page.mouse.move(head.x + 60, head.y + 26); await page.mouse.down(); await page.mouse.move(head.x + 160, head.y + 26, { steps: 5 }); await page.mouse.up();
  const placed = await rectOf(page, '.kfw');
  await page.waitForTimeout(700);
  expect(Math.round((await rectOf(page, '.kfw')).x)).toBe(Math.round(placed.x));
  await close(); await page.waitForTimeout(700);
  expect(Math.round((await rectOf(page, '.kfw')).x)).toBe(Math.round(placed.x));
});

test('computers: on the real documents page the chat opens clear of the document and its buttons', async ({ page }) => {
  const profile = { name: 'สตูดิโอกระรอกน้อย', address: 'กรุงเทพฯ', phone: '', email: 'a@example.com', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' };
  const quote = { id: 'qt-1', documentType: 'quotation', documentNo: 'QT-2569-001', createdDate: '2026-10-20', issuer: profile, client: { name: 'บริษัท ตัวอย่าง จำกัด', address: '', phone: '', email: '', taxId: '' }, items: [{ id: 'i1', description: 'ตัดต่อวิดีโอ', quantity: 1, price: 15000 }], vatRate: 0, whtRate: 0 };
  await open(page, 1440, 900, { path: '/dashboard', snapshot: { invoices: [quote], issuer_profile: profile }, versions: { cashflow_invoices: { 'qt-1': 1 } } });
  await page.locator('aside.app-sidebar').getByRole('button', { name: 'เอกสาร', exact: true }).click();
  await page.getByText('QT-2569-001').first().click();
  const pane = page.locator('[data-krarok-avoid="document"]').first();
  await expect(pane).toBeVisible();
  await page.locator('.asx-buddy-btn').click();
  await expect(win(page)).toBeVisible();
  await expect.poll(async () => { const w = await rectOf(page, '.kfw'); const p = await rectOf(page, '.kfw-perch'); const d = await pane.evaluate(el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); return overlaps({ x: w.x, y: p.y, w: w.w, h: w.y + w.h - p.y }, d); }).toBe(false);
  await expect(page.getByRole('button', { name: 'ดาวน์โหลด PDF' })).toBeVisible();
  const paper = new Set(await page.locator('[data-testid="document-preview"]').first().evaluate(el => [...el.querySelectorAll('*')].map(n => (n.textContent || '').trim().slice(0, 40)).filter(Boolean)));
  expect((await textOverlapIssues(page)).filter(issue => !(paper.has(issue.a) && (!issue.b || paper.has(issue.b))))).toEqual([]);
  await snap(page, 'float-documents.png');
});

test('dark mode and reduced motion: the status card and its words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 1280, 820, { path: '/dashboard', dark: true });
  const button = page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้าภาพรวม' });
  await button.click();
  await panel(page).getByRole('button', { name: 'สรุปเดือนนี้' }).click();
  await page.keyboard.press('Escape');
  await page.mouse.move(400, 300);
  // Reduced motion: the answer's words are there at once, not typed.
  await expect(say(page)).toHaveAttribute('data-kind', 'answered', { timeout: 10000 });
  // An answer that is only a LINE card is said from the card (its one-line banner text), never "คำตอบพร้อมแล้ว".
  await expect(say(page)).toHaveClass(/is-said/);
  await expect(typed(page)).not.toHaveText('คำตอบพร้อมแล้ว');
  const words = await say(page).locator('.asx-climb-ghost').textContent();
  expect(words?.length).toBeGreaterThan(10);
  await expect(typed(page)).toHaveText(words!);
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-status-dark.png');
});

// Owner, 2026-10-27: "ทำในมือถือด้วยเลย": phones get the standing, waving squirrel too, smaller, with the same hello.
test('phones: the squirrel stands and waves above the bottom bar, says hello now and then, no status card', async ({ page }) => {
  await open(page, 390, 844, { path: '/jobs' }); // not on หน้าแรก since 2026-12-06: the ask box is there
  const button = page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' });
  await expect(button.locator('.asx-buddy-stand')).toHaveAttribute('data-mood', 'wave');
  const box = (await button.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([72, 72]);
  const hello = page.locator('.asx-hello-say');
  await expect(hello).toHaveText('มีอะไรให้ช่วยไหมครับกดที่ผม');
  await expect(hello).not.toContainText('⌘');
  await button.click();
  const sheet = panel(page);
  await sheet.getByRole('button', { name: 'หน้านี้ใช้ทำอะไร' }).click();
  await sheet.getByRole('button', { name: 'ปิด', exact: true }).click();
  await page.waitForTimeout(2500);
  await expect(say(page)).toHaveCount(0);
  await expect(page.locator('.mascot-climb')).toHaveCount(0);
});

test('very wide screens: the window floats over the page, which keeps its full width', async ({ page }) => {
  await open(page, 1800, 900, { path: '/jobs' });
  const before = (await page.locator('#main-content').boundingBox())!.width;
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const chat = panel(page);
  await expect(chat).toBeVisible();
  await expect(chat).toHaveAttribute('aria-modal', 'false');
  await expect(page.locator('.asx-buddy-scrim')).toHaveCount(0);
  expect((await page.locator('#main-content').boundingBox())!.width).toBe(before);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('phones: the squirrel waits above the bottom bar, opens a sheet, and steps aside for เมนู', async ({ page }) => {
  await open(page, 390, 844, { path: '/jobs' }); // not on หน้าแรก since 2026-12-06: the ask box is there
  const button = page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' });
  await expect(button).toBeVisible();
  const nav = (await page.getByRole('navigation', { name: 'เมนูหลัก' }).boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(nav.y);
  expect(390 - (box.x + box.width)).toBeLessThan(24);
  expect(await textOverlapIssues(page)).toEqual([]);
  await button.click();
  const sheet = panel(page);
  await expect(sheet).toBeVisible();
  const sheetBox = (await sheet.boundingBox())!;
  expect(Math.round(sheetBox.width)).toBe(390);
  expect(Math.round(sheetBox.y + sheetBox.height)).toBeGreaterThanOrEqual(843);
  await sheet.getByRole('button', { name: 'หน้านี้ใช้ทำอะไร' }).click();
  await expect(sheet.locator('.asx-md').last()).toContainText('งานทั้งหมด สถานะ', { timeout: 10000 });
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-390-sheet.png');
  await sheet.getByRole('button', { name: 'ปิด', exact: true }).click();
  await openPhoneMenu(page);
  await expect(buddy(page)).toHaveCount(0);
});

test('without Pro the squirrel does not follow you', async ({ page }) => {
  await open(page, 1280, 820, { role: 'user', free: true, path: '/jobs' });
  await expect(page.locator('aside.app-sidebar').getByRole('button', { name: 'งาน', exact: true })).toBeVisible();
  await expect(buddy(page)).toHaveCount(0);
  expect(await page.locator('#main-content').evaluate(el => parseFloat(getComputedStyle(el).paddingBottom))).toBeLessThan(100);
});

// Owner, 2026-10-23: the squirrel's arrival plays only right after paying for Pro ("ขึ้นเฉพาะตอนที่เพิ่งเติมโปรเสร็จ
// ... ถ้าขึ้นทุกครั้งมันจะดูน่ารำคาญ"). It is formal, after OpenAI's launch for dots ("ไม่ใช่เกม ... เหมือนนักบัญชี
// หรือเลขาที่พร้อมเข้ามาช่วย"): a doorway of light over a horizon, soft orbs, the squirrel in its Pro outfit, and a
// greeting that types itself out.
const stageOf = (page: Page) => page.getByRole('dialog', { name: 'เลขากระรอกพร้อมช่วยงานคุณแล้ว' });

test('the arrival plays only after a confirmed payment, once its success message is closed; never on an ordinary visit', async ({ page }) => {
  await open(page, 1280, 820, { path: '/dashboard' });
  await expect(page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้าภาพรวม' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.kb-stage')).toHaveCount(0); // a Pro visit: nothing plays
  await page.reload();
  await expect(page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้าภาพรวม' })).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.locator('.kb-stage')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('krarok_born')))).toEqual([]);
});

test('paying: the squirrel walks out of its door at once, with no success message, and lands at its corner', async ({ page }) => {
  const paid = { checkout_ready: true, subscription: { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z', cancel_at_period_end: false, stripe_status: 'active', has_subscription: true, intro_eligible: false, managed: false } };
  await open(page, 1280, 820, { free: true, billing: paid, path: '/plans?checkout=success&session_id=cs_test_arrival' });
  // Registered after open(), so it wins over its catch-all; the card asks once the tick has been shown.
  await page.route(url => url.pathname === '/api/billing' && url.searchParams.get('member') === 'pro', route => route.fulfill({ json: { member_no: 1 } }));
  // Owner, 2026-10-29: "ไม่ต้องบอกว่าสมัครสมาชิกสำเร็จ ... น้องออกมาเลย", then "ขึ้นว่าชำระสำเร็จแล้ว ... ติ๊กถูก": no message
  // box; inside the scene a tick draws itself with "ชำระเงินสำเร็จ", then the door scene starts as before.
  const stage = stageOf(page);
  await expect(stage).toBeVisible({ timeout: 10000 });
  await expect(page.getByRole('heading', { name: 'สมัครสมาชิกสำเร็จ!' })).toHaveCount(0);
  const paidTick = stage.getByRole('status').filter({ hasText: 'ชำระเงินสำเร็จ' });
  await expect(paidTick).toBeVisible();
  await expect(paidTick.locator('.kb-paid-tick')).toHaveCount(1);
  await expect(stage.locator('.kb-door')).toHaveCount(0); // the door waits for the tick
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'arrival-1280-paid.png');
  await expect(paidTick).toHaveCount(0, { timeout: 3000 });
  // Then the member's own card and spotlight (owner, 2026-12-05 "ใช่เอาตามนี้แหละ"): the card names the plan and the member's
  // place, เลขากระรอก arrives on it in the Pro suit, takes its sunglasses off and on, says hello and flies to its corner.
  const arrival = page.getByRole('dialog', { name: 'ยินดีต้อนรับสู่สมาชิก Pro' });
  await expect(arrival).toBeVisible();
  // Where the squirrel is when its flight to the corner ends.
  // (Recorded every frame while it flies: the scene can close in the same frame its flight ends, before transitionend.)
  await page.evaluate(() => {
    const watch = () => {
      const flyer = document.querySelector('.ma-flyer') as HTMLElement | null;
      if (flyer?.style.transform) {
        const r = flyer.querySelector('.ma-hero')!.getBoundingClientRect();
        (window as any).__landed = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
      if (flyer || !(window as any).__landed) requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await expect(arrival.locator('.ma-card')).toContainText('PRO');
  await expect(arrival.locator('.ma-who')).toContainText('สมาชิก Pro คนแรกของกระรอกตุนเงิน');
  await expect(arrival.locator('.ma-num')).toHaveText('No. 001', { timeout: 4000 });
  await expect(arrival.getByRole('button')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(arrival).toBeVisible();
  await expect(arrival.locator('.ma-hero.is-shown')).toHaveCount(1, { timeout: 8000 });
  await expect(arrival.locator('.ma-hero .mpg-headset')).toHaveCount(0);
  await expect(arrival.locator('.ma-shades')).toHaveCount(1);
  await expect(arrival.getByRole('heading', { name: 'คุณ ผู้ใช้ตัวอย่าง' })).toBeVisible({ timeout: 6000 });
  await expect(arrival.getByText('ยินดีต้อนรับสู่สมาชิก Pro', { exact: true })).toBeVisible({ timeout: 4000 });
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'arrival-1280-hello.png');
  const standing = page.locator('.asx-buddy-btn.is-stand');
  await expect(standing).toBeHidden();
  // The member number counts up big at the top, and the squirrel stays waving until it is tapped, so people can
  // screenshot it (owner, 2026-12-05).
  // Computers show it as one giant number filling the stage behind the squirrel (owner picked C, 2026-12-05).
  await expect(arrival.locator('.ma-giant-n')).toHaveText('1', { timeout: 8000 });
  await expect(arrival.locator('.ma-giant-first')).toHaveText('คนแรกของกระรอกตุนเงิน');
  await expect(arrival.locator('.ma-badge')).toBeHidden();
  await expect(arrival.locator('.ma-tap')).toHaveText('แตะหน้าจอเพื่อไปต่อ');
  await expect(arrival).toHaveClass(/is-waiting/, { timeout: 8000 });
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'arrival-1280-number.png');
  await page.waitForTimeout(2500);
  await expect(arrival).toBeVisible();
  await arrival.click();
  await expect(arrival).toHaveCount(0, { timeout: 5000 });
  const landed = await page.evaluate(() => (window as any).__landed as { x: number; y: number } | undefined);
  expect(landed).toBeTruthy();
  const spot = (await page.locator('.asx-buddy-stand svg').boundingBox())!;
  expect(Math.hypot(landed!.x - (spot.x + spot.width / 2), landed!.y - (spot.y + spot.height / 2))).toBeLessThan(16);
  await expect(stage).toHaveCount(0, { timeout: 10000 });
  await expect(page.getByRole('heading', { name: 'สมัครสมาชิกสำเร็จ!' })).toHaveCount(0); // not afterwards either
  // No 4-step guide after paying any more (owner, 2026-12-05: "ไม่จำเป็นไม่ต้องสอนก็ได้").
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('pro-guide')).toHaveCount(0);
  await expect(standing).toBeVisible({ timeout: 3000 });
  await expect.poll(() => standing.evaluate(el => Number(getComputedStyle(el).opacity)), { timeout: 3000 }).toBe(1);
  await expect(page.getByRole('button', { name: /^ถามเลขากระรอกเรื่องหน้า/ })).toBeVisible();
  const tip = page.locator('.asx-buddy-tip');
  await expect(tip).toContainText('แตะผมได้ทุกหน้า');
  await expect(tip.locator('svg.lucide-mouse-pointer-click')).toHaveCount(1);
  await expect(tip.locator('svg.lucide-sparkles')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// The page re-rendering while the arrival plays (data arriving, a route change) must not start its steps over: its
// timers used to restart on every render of the page, so a busy page could hold the squirrel at the doorway (owner,
// 2026-10-28: "แก้บั๊กจังหวะคลิป ห้ามเปลี่ยนหน้าตา").
test('the arrival keeps its timing while the page re-renders underneath it', async ({ page }) => {
  await open(page, 1280, 820, { path: '/dashboard?hello=krarok' });
  const stage = stageOf(page);
  await expect(stage).toBeVisible();
  const started = Date.now();
  // Switch the page under the scene every 250 ms for four seconds: each switch renders the whole app again.
  for (let i = 0; Date.now() - started < 4000; i += 1) {
    await page.evaluate(path => { history.pushState(history.state, '', path); window.dispatchEvent(new PopStateEvent('popstate')); }, i % 2 ? '/dashboard' : '/jobs');
    await page.waitForTimeout(250);
  }
  // Its own clock kept running: by now it has walked out, jumped and is waving (ready from 3.5 s).
  await expect(page.locator('.kb-stage.is-ready')).toHaveCount(1, { timeout: 1500 });
  // ...and it still leaves on time (the flight ends near 8 s; the safety net is at 9 s).
  await expect(stage).toHaveCount(0, { timeout: Math.max(1000, 9500 - (Date.now() - started)) });
});

test('the greeting types itself out letter by letter, keeping Thai marks whole and the line still', async ({ page }) => {
  await open(page, 1280, 820, { path: '/dashboard?hello=krarok' });
  const stage = stageOf(page);
  await expect(stage).toBeVisible();
  await expect(page).not.toHaveURL(/hello=krarok/);
  // Watch it in the page, every frame, from the first letter until the last.
  const samples = await page.evaluate(() => new Promise<{ text: string; rest: string; left: number }[]>(resolve => {
    const seen: { text: string; rest: string; left: number }[] = [];
    const started = performance.now();
    const tick = () => {
      const el = document.querySelector('.kb-hello h2 > span[aria-hidden]');
      if (el) {
        const text = el.firstChild?.nodeType === 3 ? el.firstChild.textContent ?? '' : '';
        const rest = el.querySelector('.kb-untyped')?.textContent ?? '';
        if (text && (!seen.length || seen[seen.length - 1].text !== text)) seen.push({ text, rest, left: el.getBoundingClientRect().left });
        if (text && !rest) { resolve(seen); return; }
      }
      if (performance.now() - started > 8000) { resolve(seen); return; }
      requestAnimationFrame(tick);
    };
    tick();
  }));
  expect(samples.length).toBeGreaterThan(8); // it grows letter by letter
  // Each step ends on a whole Thai letter: what is still to come never starts with a vowel or tone mark.
  for (const sample of samples) expect(sample.rest).not.toMatch(/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/);
  const lefts = samples.map(sample => sample.left);
  expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThan(1.5); // the line never shifts (letter shaping may move it a fraction of a pixel)
  await expect(stage.getByRole('heading', { name: 'สวัสดีครับ คุณผู้ใช้ตัวอย่าง' })).toBeVisible();
});

test('the arrival cannot be skipped and closes itself; with reduced motion it is a calm hello', async ({ page }) => {
  await open(page, 390, 844, { path: '/dashboard?hello=krarok' });
  const stage = stageOf(page);
  await expect(stage).toBeVisible();
  await expect(stage.getByRole('button', { name: 'ข้าม' })).toHaveCount(0);
  await stage.click({ position: { x: 195, y: 420 } }); // a tap does not end it early
  await page.waitForTimeout(400);
  await expect(stage).toBeVisible();
  await expect(stage).toHaveCount(0, { timeout: 12000 }); // it closes when the squirrel has landed
  // Phone หน้าแรก since 2026-12-06: the squirrel lives in the header's ask box, not in the corner.
  await expect(page.getByRole('button', { name: 'ถามเลขากระรอก', exact: true })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard?hello=krarok');
  await expect(stage).toBeVisible();
  await expect(page.locator('.kb-stage.is-calm')).toHaveCount(1);
  await expect(stage.getByRole('heading', { name: /^สวัสดีครับ/ })).toBeVisible();
  await expect(stage.getByText('เลขากระรอกพร้อมช่วยดูแลงาน เอกสาร และการเงินของคุณแล้ว')).toBeVisible();
  await expect(stage).toHaveCount(0, { timeout: 5000 });
});

test('removed for the redo: no automatic Pro promo for accounts without Pro', async ({ page }) => {
  await open(page, 1280, 820, { free: true, path: '/dashboard' });
  await expect(page.locator('#dashboard-top')).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('฿177')).toHaveCount(0);
});

// Owner, 2026-10-28: "สามารถเอาเมาส์ลากน้องไปอยู่ที่อื่นได้". The standing squirrel moves with the mouse, stays where it was
// put (also after a reload), a drag never opens the chat, and near the left edge its bubble opens to its right.
test('computers: the standing squirrel can be dragged anywhere, stays there, and a drag is not a tap', async ({ page }) => {
  await open(page, 1280, 820, { path: '/dashboard' });
  const button = page.locator('.asx-buddy-btn.is-stand');
  await expect(button).toBeVisible();
  const before = await rectOf(page, '.asx-buddy-btn.is-stand');
  await page.mouse.move(before.x + before.w / 2, before.y + before.h / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.w / 2 - 300, before.y + before.h / 2 - 250, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const moved = await rectOf(page, '.asx-buddy-btn.is-stand');
  expect(Math.abs(moved.x - (before.x - 300))).toBeLessThan(6);
  expect(Math.abs(moved.y - (before.y - 250))).toBeLessThan(6);
  await expect(panel(page)).toHaveCount(0); // the drag did not open the chat
  await expect(win(page)).toHaveCount(0);
  // A plain click still opens it.
  await button.click();
  await expect(win(page).or(panel(page)).first()).toBeVisible();
  await page.keyboard.press('Escape');
  // Kept for the next visit.
  await page.reload();
  await expect(page.locator('#app-splash')).toHaveCount(0, { timeout: 8000 }); // the opening logo has handed over
  await expect(button).toBeVisible();
  const again = await rectOf(page, '.asx-buddy-btn.is-stand');
  expect(Math.abs(again.x - moved.x) + Math.abs(again.y - moved.y)).toBeLessThan(4);
  // Near the left edge, the hello bubble is on its right and on screen.
  const now = await rectOf(page, '.asx-buddy-btn.is-stand');
  await page.mouse.move(now.x + now.w / 2, now.y + now.h / 2);
  await page.mouse.down();
  await page.mouse.move(60, now.y + now.h / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.asx-buddy.is-flip')).toHaveCount(1);
  const hello = page.locator('.asx-hello-say');
  if (await hello.count()) {
    const bubble = await rectOf(page, '.asx-hello-say');
    const squirrel = await rectOf(page, '.asx-buddy-btn.is-stand');
    expect(bubble.x).toBeGreaterThan(squirrel.x + squirrel.w / 2);
    expect(bubble.x + bubble.w).toBeLessThanOrEqual(1280);
  }
  expect(await textOverlapIssues(page)).toEqual([]);
  await snap(page, 'buddy-dragged-left.png');
});

test('phones: the standing squirrel stays where it is (no drag)', async ({ page }) => {
  await open(page, 390, 844, { path: '/jobs' }); // not on หน้าแรก since 2026-12-06: the ask box is there
  const before = await rectOf(page, '.asx-buddy-btn.is-stand');
  await page.mouse.move(before.x + before.w / 2, before.y + before.h / 2);
  await page.mouse.down();
  await page.mouse.move(before.x - 150, before.y - 200, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await rectOf(page, '.asx-buddy-btn.is-stand');
  expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeLessThan(6);
});

// แจ้งปัญหา is a chat with the team (owner, 2026-10-28): เลขา's corner squirrel stays out of it, on phones (it covered the
// composer) and on computers, and comes back on the next page.
for (const [label, width, height] of [['phone', 390, 844], ['computer', 1280, 820]] as const) {
  test(`${label}: no corner squirrel on แจ้งปัญหา, back on the next page`, async ({ page }) => {
    await open(page, width, height, { role: 'user', path: '/jobs' });
    const buddy = page.locator('.asx-buddy-btn');
    await expect(buddy).toBeVisible();
    if (width >= 1024) await page.locator('.app-sidebar').getByRole('button', { name: 'แจ้งปัญหา', exact: true }).click();
    else await page.goto('/feedback');
    await expect(page.getByRole('heading', { name: 'แจ้งปัญหา', exact: true }).first()).toBeVisible();
    await expect(buddy).toBeHidden();
    await expect(page.locator('.asx-buddy-tip, .asx-brief-tip, .asx-hello-say, .asx-climb-say')).toHaveCount(0);
    const send = page.locator('#main-content textarea').first();
    await expect(page.locator('#app-splash')).toHaveCount(0); // the opening logo has faded out
    if (await send.count()) {
      const box = (await send.boundingBox())!;
      const onTop = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [box.x + box.width - 12, box.y + box.height / 2]);
      expect(onTop).toBe('TEXTAREA');
    }
    expect(await textOverlapIssues(page)).toEqual([]);
    await snap(page, `buddy-feedback-${width}.png`);
    if (width >= 1024) await page.locator('.app-sidebar').getByRole('button', { name: 'งาน', exact: true }).click();
    else await page.goto('/jobs');
    await expect(buddy).toBeVisible();
  });
}
