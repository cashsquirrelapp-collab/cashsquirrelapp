import { expect, test, type Page } from '@playwright/test';
import { FULL_LAUNCH_AT } from '../../frontend/src/features/marketing/v5/launch';
import { textOverlapIssues } from './textOverlap';

// The landing's first screen (owner, 2026-12-22): managing jobs first, on a phone. The headline says what Krarok is for, one line says
// where it lives (LINE on the phone), then the start button. The picture is ตารางงาน's board on a phone on every screen, the app's own
// squirrel large beside it, and two cards about the same job, never over the board, the words or the button; no floating logos.

async function open(page: Page, size: { width: number; height: number }, at = FULL_LAUNCH_AT - 90061000) {
  await page.clock.setFixedTime(at);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize(size);
  await page.goto('/');
}

const HERO = 'ผู้ช่วยจัดการงานของฟรีแลนซ์ ตั้งแต่รับงาน จนเงินเข้าบัญชี';

test('the hero: managing jobs in the headline, LINE on the phone under it, and the launch countdown', async ({ page }) => {
  await open(page, { width: 1440, height: 900 });
  const hero = page.locator('.cl-hero');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(HERO);
  await expect(hero.locator('p')).toHaveText(['ใช้ใน LINE บนมือถือได้เลย ไม่ต้องโหลดแอปเพิ่ม', 'พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569']);
  await expect(hero.getByText('แค่พิมพ์หรือพูดภาษาปกติ')).toHaveCount(0);
  const timer = hero.getByRole('timer');
  await expect(timer).toHaveAttribute('data-seconds-left', '90061');
  await expect(timer).toHaveAccessibleName('เวลาที่เหลือ 1 วัน 1 ชั่วโมง 1 นาที 1 วินาที');
  await expect(timer.locator(':scope > span b')).toHaveText(['01', '01', '01', '01']);
  // ตารางงาน's board on a phone, the squirrel large on its left, both standing on one line
  await page.evaluate(() => document.fonts.ready); // measured in the page's own type, not a fallback
  await expect(page.locator('.v7-hero').getByRole('img', { name: /หน้าตารางงานแบบบอร์ดของแอปบนมือถือ/ })).toBeVisible();
  await expect(page.locator('.v7-hero .v7-window')).toHaveCount(0); // the computer comes later
  const squirrel = (await page.locator('.v7-hero-sq').boundingBox())!, phone = (await page.locator('.v7-hero-phone').boundingBox())!;
  expect(squirrel.width).toBeGreaterThanOrEqual(280);
  expect(squirrel.x + squirrel.width).toBeLessThanOrEqual(phone.x + 10);
  expect(Math.abs(squirrel.y + squirrel.height - phone.y - phone.height)).toBeLessThan(40);
  await expect(page.locator('.v7-hero .v7-card')).toHaveCount(2);
  await expect(page.locator('.cl-tile, .cl-perch')).toHaveCount(0);
  await expect(page.locator('.v7-hero .v7-with')).toHaveCount(0); // what it works with has its own row, further down
  await expect(page.locator('.cl-links')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await textOverlapIssues(page)).toEqual([]);
  // on the day it goes
  await page.clock.setFixedTime(FULL_LAUNCH_AT);
  await expect(hero.getByRole('timer')).toHaveCount(0);
  await expect(hero.getByText('พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569')).toHaveCount(0);
});

// Nothing covers anything on the first screen, and the phone is whole on it on computers.
for (const { width, height } of [{ width: 1100, height: 700 }, { width: 1200, height: 700 }, { width: 1280, height: 640 }, { width: 1440, height: 800 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 820, height: 1180 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`${width}×${height}: the cards clear of the words, the button, the squirrel and the phone`, async ({ page }) => {
    await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
    await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 1068, countedAt: new Date(FULL_LAUNCH_AT).toISOString() } }));
    await page.clock.install({ time: FULL_LAUNCH_AT + 3_600_000 });
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.locator('.cl-cta').waitFor();
    await page.clock.runFor(3000);
    await page.evaluate(() => document.fonts.ready);
    const look = await page.evaluate(() => {
      const boxes = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map(node => ({ name: node.className, box: node.getBoundingClientRect() })).filter(item => item.box.width > 0);
      const cards = boxes('.v7-hero .v7-card');
      const others = [...boxes('#cl-h1 .gl-nw'), ...boxes('.v7-hero-line'), ...boxes('.v7-hero .cl-btn'), ...boxes('.cl-signups'), ...boxes('.v7-hero-phone'), ...boxes('.v7-hero-sq'), ...boxes('.cl-bar-in'), ...cards];
      const covered: string[] = [];
      for (const card of cards) for (const other of others) if (card !== other && card.box.left < other.box.right - 1 && other.box.left < card.box.right - 1 && card.box.top < other.box.bottom - 1 && other.box.top < card.box.bottom - 1) covered.push(`${card.name} over ${other.name}`);
      const phone = boxes('.v7-hero-phone')[0].box;
      return { covered, cards: cards.length, inside: [...cards.map(card => card.box), phone].every(box => box.left >= 0 && box.right <= innerWidth), side: document.documentElement.scrollWidth - innerWidth, phoneBottom: phone.bottom };
    });
    expect(look).toEqual({ covered: [], cards: 2, inside: true, side: 0, phoneBottom: expect.any(Number) });
    if (width >= 1000) expect(look.phoneBottom).toBeLessThanOrEqual(height); // the whole phone on the first screen
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

for (const width of [320, 360, 390, 430]) {
  test(`${width}px phone: the headline whole, the countdown inside the screen, no help button in the bar`, async ({ page }) => {
    await open(page, { width, height: 844 });
    const h1 = page.getByRole('heading', { level: 1 });
    const lines = await h1.evaluate(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)));
    expect(lines).toBeLessThanOrEqual(4);
    const parts = await h1.locator('.gl-nw').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { rects: node.getClientRects().length, left: box.left, right: box.right }; }));
    expect(parts.every(part => part.rects === 1 && part.left >= 0 && part.right <= width)).toBe(true);
    const ticks = await page.locator('.cl-hero [role="timer"] > span').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, fits: node.scrollWidth <= node.clientWidth };
    }));
    expect(ticks).toHaveLength(4);
    expect(ticks.every(tick => tick.left >= 0 && tick.right <= width && tick.fits && Math.abs(tick.top - ticks[0].top) < 1)).toBe(true);
    await expect(page.locator('.cl-bar').getByRole('link', { name: 'ช่วยเหลือ' })).toBeHidden();
    // the squirrel on the phone's top edge, the two cards beside it
    // all measured at one moment, once the cards have come in and the headline's font has set its height
    await expect.poll(() => page.evaluate(wide => {
      const at = (what: string) => [...document.querySelectorAll(`.v7-hero ${what}`)].map(node => node.getBoundingClientRect());
      const inside = (box: DOMRect) => box.left >= 0 && box.right <= wide, [phone] = at('.v7-hero-phone'), [squirrel] = at('.v7-hero-sq');
      return { cards: at('.v7-card').every(box => inside(box) && box.bottom <= phone.top + 1), phone: inside(phone), squirrel: inside(squirrel) && squirrel.width > 80 };
    }, width)).toEqual({ cards: true, phone: true, squirrel: true });
    // one start button on the first screen
    await expect(page.locator('.cl-bar-cta')).toHaveAttribute('inert', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('the problems: เคยเป็นแบบนี้ไหม? and the owner\'s five notes, each on its own two lines on a computer', async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  const problem = page.locator('.cl-problem');
  await expect(problem.getByText('เคยเป็นแบบนี้ไหม?')).toBeVisible();
  await expect(problem.getByRole('heading', { level: 2 })).toHaveAccessibleName('แค่รับงานก็เหนื่อยพอแล้ว…');
  await expect(problem).toContainText('เรื่องที่เหลือ ให้เลขากระรอกจัดการ');
  const notes = problem.locator('.cl-note');
  await expect(notes).toHaveText([
    /โอ๊ย จ่ายอะไรไปบ้างเนี่ย\s*ไม่ได้จดอีกแล้ว/,
    /แค่ทำใบเสนอราคา\s*ทำไมมันยุ่งยากจัง/,
    /อันไหนเงินงาน อันไหนเงินตัวเอง\s*ปนกันไปหมดแล้ว/,
    /ลูกค้าคนไหนยังไม่จ่ายบ้างนะ\s*ต้องไล่เช็กใหม่อีกแล้ว/,
    /ทำงานมาตั้งเยอะ\s*ตกลงเหลือกำไรเท่าไรกันแน่/,
  ]);
  await problem.scrollIntoViewIfNeeded();
  // plain upright type in dark ink (owner, 2026-12-22: no more slanted hand)
  await expect(notes.first()).toHaveCSS('font-style', 'normal');
  expect(await notes.first().evaluate(node => getComputedStyle(node).fontFamily)).not.toMatch(/Sriracha/);
  const lines = await problem.locator('.cl-note .cl-note-text').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight))));
  expect(lines).toEqual([2, 2, 2, 2, 2]);
  expect(await textOverlapIssues(page)).toEqual([]);
});
