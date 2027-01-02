import { expect, test, type Page } from '@playwright/test';
import { FULL_LAUNCH_AT } from '../../frontend/src/features/marketing/v5/launch';
import { textOverlapIssues } from './textOverlap';

// The landing's first screen. The headline says what Krarok is for (owner, 2026-12-22: managing jobs first), then one line and the start
// button. Since 2026-12-23 the line and the picture are the visitor's own device (owner: "บนเว็บไซต์อยากจะขายให้ ... คนใช้ในคอม คนที่ใช้ในมือถือ
// จะขายให้คนใช้ในไลน์"): a computer or iPad sees ตารางงาน's board in a computer window, the app's squirrel on its top edge and the same board
// on a small phone at its corner; a phone sees the phone's board, the squirrel and two cards about the same job (the board everywhere
// since 2027-01-03, when LINE became part of Pro).
// Nothing is ever over the words or the button; no floating logos.

async function open(page: Page, size: { width: number; height: number }, at = FULL_LAUNCH_AT - 90061000) {
  await page.clock.setFixedTime(at);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize(size);
  await page.goto('/');
}

const HERO = 'ผู้ช่วยจัดการงานของฟรีแลนซ์'; // tightened 2026-12-23 (owner: "มันยาวไป มันเยอะไป")

test('the hero on a computer: managing jobs in the headline, the board in a computer window with the board on a phone beside it, and the launch countdown', async ({ page }) => {
  await open(page, { width: 1440, height: 900 });
  const hero = page.locator('.cl-hero');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(HERO);
  await expect(hero.locator('p')).toHaveText(['เห็นทุกงานบนกระดานเดียว ตั้งแต่รับบรีฟจนส่งมอบ ใช้ได้ทั้งคอมพิวเตอร์และมือถือ', 'พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569']);
  await expect(hero.getByText('แค่พิมพ์หรือพูดภาษาปกติ')).toHaveCount(0);
  const timer = hero.getByRole('timer');
  await expect(timer).toHaveAttribute('data-seconds-left', '90061');
  await expect(timer).toHaveAccessibleName('เวลาที่เหลือ 1 วัน 1 ชั่วโมง 1 นาที 1 วินาที');
  await expect(timer.locator(':scope > span b')).toHaveText(['01', '01', '01', '01']);
  // the board in a computer window, the squirrel standing on its top edge, the phone's own board at its right corner
  await page.evaluate(() => document.fonts.ready); // measured in the page's own type, not a fallback
  await expect(page.locator('.v7-hero .v7-window').getByRole('img', { name: /หน้าตารางงานแบบบอร์ดของแอปบนคอม/ })).toBeVisible();
  await expect(page.locator('.v7-hero-phone').getByRole('img', { name: /หน้าตารางงานแบบคัมบัง/ })).toBeVisible();
  const squirrel = (await page.locator('.v7-hero-sq').boundingBox())!, desk = (await page.locator('.v8-hero-window').boundingBox())!, phone = (await page.locator('.v7-hero-phone').boundingBox())!;
  expect(desk.width).toBeGreaterThanOrEqual(520);
  expect(squirrel.width).toBeGreaterThanOrEqual(140);
  expect(Math.abs(squirrel.y + squirrel.height - desk.y)).toBeLessThan(30);
  expect(phone.x).toBeGreaterThan(desk.x + desk.width / 2);
  expect(phone.x + phone.width).toBeGreaterThan(desk.x + desk.width);
  await expect(page.locator('.v7-hero .v7-card')).toHaveCount(0);
  await expect(page.locator('.cl-tile, .cl-perch')).toHaveCount(0);
  await expect(page.locator('.v7-hero .v7-with')).toHaveCount(0); // what it works with has its own row, further down
  await expect(page.locator('.cl-links')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await textOverlapIssues(page)).toEqual([]);
  // on the day it goes
  await page.clock.setFixedTime(FULL_LAUNCH_AT);
  await expect(hero.getByRole('timer')).toHaveCount(0);
  await expect(hero.getByText('พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569')).toHaveCount(0);
});

// Nothing covers the words or the button on the first screen, and the picture is whole on it on computers.
for (const { width, height } of [{ width: 1100, height: 700 }, { width: 1200, height: 700 }, { width: 1280, height: 640 }, { width: 1440, height: 800 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 820, height: 1180 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`${width}×${height}: the picture clear of the words and the button, nothing off the side`, async ({ page }) => {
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
      const wide = innerWidth >= 744;
      const words = [...boxes('#cl-h1 .gl-nw'), ...boxes('.v7-hero-line'), ...boxes('.v7-hero .cl-btn'), ...boxes('.cl-signups'), ...boxes('.cl-bar-in')];
      // computers and iPads: the window, the phone and the squirrel stay off the words; phones: the two cards stay off everything
      const picture = wide ? [...boxes('.v8-hero-window'), ...boxes('.v7-hero-phone'), ...boxes('.v7-hero-sq')] : cards;
      const others = wide ? words : [...words, ...boxes('.v7-hero-phone'), ...boxes('.v7-hero-sq'), ...cards];
      const covered: string[] = [];
      for (const part of picture) for (const other of others) if (part !== other && part.box.left < other.box.right - 1 && other.box.left < part.box.right - 1 && part.box.top < other.box.bottom - 1 && other.box.top < part.box.bottom - 1) covered.push(`${part.name} over ${other.name}`);
      const phone = boxes('.v7-hero-phone')[0].box;
      return { covered, cards: cards.length, windows: boxes('.v8-hero-window').length, inside: [...picture.map(part => part.box), phone].every(box => box.left >= 0 && box.right <= innerWidth), side: document.documentElement.scrollWidth - innerWidth, phoneBottom: phone.bottom };
    });
    expect(look).toEqual({ covered: [], cards: width >= 744 ? 0 : 2, windows: width >= 744 ? 1 : 0, inside: true, side: 0, phoneBottom: expect.any(Number) });
    if (width >= 1000) expect(look.phoneBottom).toBeLessThanOrEqual(height); // the whole phone on the first screen
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

for (const width of [320, 360, 390, 430]) {
  test(`${width}px phone: the headline whole, the countdown inside the screen, no help button in the bar`, async ({ page }) => {
    await open(page, { width, height: 844 });
    const h1 = page.getByRole('heading', { level: 1 });
    const lines = await h1.evaluate(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)));
    expect(lines).toBeLessThanOrEqual(2);
    const parts = await h1.locator('.gl-nw').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { rects: node.getClientRects().length, left: box.left, right: box.right }; }));
    expect(parts.every(part => part.rects === 1 && part.left >= 0 && part.right <= width)).toBe(true);
    const ticks = await page.locator('.cl-hero [role="timer"] > span').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, fits: node.scrollWidth <= node.clientWidth };
    }));
    expect(ticks).toHaveLength(4);
    expect(ticks.every(tick => tick.left >= 0 && tick.right <= width && tick.fits && Math.abs(tick.top - ticks[0].top) < 1)).toBe(true);
    await expect(page.locator('.cl-bar').getByRole('link', { name: 'ช่วยเหลือ' })).toBeHidden();
    // the board is what is sold on every screen (owner, 2027-01-02): a phone shows the phone's own board, with no computer window
    await expect(page.locator('.v7-hero-line')).toHaveText('เห็นทุกงานบนกระดานเดียว ตั้งแต่รับบรีฟจนส่งมอบ');
    await expect(page.locator('.v7-hero-phone').getByRole('img', { name: /หน้าตารางงานแบบคัมบัง/ })).toBeVisible();
    await expect(page.locator('.v7-hero .v7-window')).toHaveCount(0);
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
