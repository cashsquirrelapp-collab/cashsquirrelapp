import { expect, test, type Page } from '@playwright/test';
import { FULL_LAUNCH_AT } from '../../frontend/src/features/marketing/v5/launch';
import { textOverlapIssues } from './textOverlap';

// The landing's hero after the owner's review of 2026-10-29 night: the headline "ตั้งแต่รับงาน จนถึงรับเงิน / ให้เลขากระรอกดูแล"
// (two lines on phones too), no line of copy under it (typing or speaking to เลขา is Pro only), เริ่มใช้ฟรี, and a
// countdown to the full launch on 1 December 2569 that goes on the day. LINE, Gmail, the document and the squirrel float
// with no glass around them; the menu's links have no pill; phones have no help button in the bar.

async function open(page: Page, size: { width: number; height: number }, at = FULL_LAUNCH_AT - 90061000) {
  await page.clock.setFixedTime(at);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize(size);
  await page.goto('/');
}

test('the hero: the new headline, no copy line under it, and the launch countdown', async ({ page }) => {
  await open(page, { width: 1440, height: 900 });
  const hero = page.locator('.cl-hero');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('ตั้งแต่รับงาน จนถึงรับเงิน ให้เลขากระรอกดูแล');
  await expect(hero.locator('p')).toHaveText(['พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569']); // the only line of copy is the countdown's
  await expect(hero.getByText('แค่พิมพ์หรือพูดภาษาปกติ')).toHaveCount(0);
  const timer = hero.getByRole('timer');
  await expect(timer).toHaveAttribute('data-seconds-left', '90061');
  await expect(timer).toHaveAccessibleName('เวลาที่เหลือ 1 วัน 1 ชั่วโมง 1 นาที 1 วินาที');
  await expect(timer.locator(':scope > span b')).toHaveText(['01', '01', '01', '01']);
  // เลขากระรอก stands at the end of its line, waving, beside the words and never over them
  await page.evaluate(() => document.fonts.ready); // measured in the page's own type, not a fallback
  const perch = await page.locator('.cl-perch').boundingBox();
  const words = await page.locator('#cl-h1 .cl-w').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON() as DOMRect));
  expect(perch && perch.width > 40).toBe(true);
  expect(words.every(word => perch!.x >= word.right - 1 || perch!.x + perch!.width <= word.left || perch!.y >= word.bottom || perch!.y + perch!.height <= word.top)).toBe(true);
  // เลขากระรอก keeps running its colours (stopped only with reduced motion, as here)
  await expect(hero.locator('.cl-grad.is-flow')).toHaveText('เลขากระรอก');
  // LINE, Gmail and the document float with no glass around them; no second squirrel among the cards (it is in the headline)
  for (const n of [1, 4, 5]) await expect(page.locator(`.cl-tile.is-${n} .cl-tile-card`)).not.toHaveClass(/cl-glass/);
  await expect(page.locator('.cl-tile.is-6')).toHaveCount(0);
  await expect(page.locator('.cl-tiles svg')).toHaveCount(await page.locator('.cl-tiles .cl-tile svg').count());
  await expect(page.locator('.cl-hero .cl-perch')).toHaveCount(1);
  await expect(page.locator('.cl-links')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  expect(await textOverlapIssues(page)).toEqual([]);
  // on the day it goes
  await page.clock.setFixedTime(FULL_LAUNCH_AT);
  await expect(hero.getByRole('timer')).toHaveCount(0);
  await expect(hero.getByText('พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569')).toHaveCount(0);
});

// Owner, 2026-12-01 (design A): once the countdown had gone the first screen looked empty. The phone now stands right
// under the words, and the cards gather round it, clear of the words, the phone and each other, as they move.
for (const { width, height } of [{ width: 1200, height: 700 }, { width: 1280, height: 640 }, { width: 1440, height: 800 }, { width: 1920, height: 1080 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }]) {
  for (const english of [false, true]) test(`after the launch, ${width}×${height}${english ? ' English' : ''}: the phone right under the words, nothing covering anything`, async ({ page }) => {
    await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
    await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 68, countedAt: new Date(FULL_LAUNCH_AT).toISOString() } }));
    await page.clock.install({ time: FULL_LAUNCH_AT + 3_600_000 });
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.locator('.cl-cta').waitFor();
    if (english) await page.locator('.cl-lang').first().click();
    await page.clock.runFor(6000); // the arrival is over; the cards bob and the button may wiggle
    const look = await page.evaluate(() => {
      const boxes = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map(node => ({ name: node.className, box: node.getBoundingClientRect() })).filter(item => item.box.width > 0);
      const cards = boxes('.cl-tile');
      const others = [...boxes('.cl-hero .cl-w'), ...boxes('.cl-perch'), ...boxes('.cl-signups'), ...boxes('.cl-device-frame'), ...boxes('.cl-bar-in'), ...cards];
      const covered: string[] = [];
      for (const card of cards) for (const other of others) if (card !== other && card.box.left < other.box.right && other.box.left < card.box.right && card.box.top < other.box.bottom && other.box.top < card.box.bottom) covered.push(`${card.name} / ${other.name}`);
      const hero = boxes('.cl-hero')[0].box, device = boxes('.cl-device-frame')[0].box;
      const last = Math.max(hero.bottom, ...cards.filter(() => getComputedStyle(document.querySelector('.cl-tiles')!).position !== 'absolute').map(card => card.box.bottom));
      return { covered, gap: device.top - last, side: document.documentElement.scrollWidth - innerWidth };
    });
    expect(look.covered).toEqual([]);
    expect(look.gap).toBeGreaterThan(10);
    expect(look.gap).toBeLessThan(80);
    expect(look.side).toBe(0);
  });
}

for (const width of [320, 360, 390, 430]) {
  test(`${width}px phone: the headline on two lines, the countdown inside the screen, no help button in the bar`, async ({ page }) => {
    await open(page, { width, height: 844 });
    const h1 = page.getByRole('heading', { level: 1 });
    const lines = await h1.evaluate(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight)));
    expect(lines).toBe(2);
    const ticks = await page.locator('.cl-hero [role="timer"] > span').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, fits: node.scrollWidth <= node.clientWidth };
    }));
    expect(ticks).toHaveLength(4);
    expect(ticks.every(tick => tick.left >= 0 && tick.right <= width && tick.fits && Math.abs(tick.top - ticks[0].top) < 1)).toBe(true);
    await expect(page.locator('.cl-bar').getByRole('link', { name: 'ช่วยเหลือ' })).toBeHidden();
    // design E (owner, 2026-12-01): LINE, Gmail, 08:00 and +฿5,000 hold on to the phone's edges, inside the screen
    for (const n of [1, 2, 3, 5]) {
      const tile = (await page.locator(`.cl-tile.is-${n}`).boundingBox())!;
      expect(tile.x >= 0 && tile.x + tile.width <= width).toBe(true);
    }
    await expect(page.locator('.cl-tile.is-4')).toBeHidden();
    const device = (await page.locator('.cl-device-frame').boundingBox())!;
    expect(device.x >= 0 && device.x + device.width <= width).toBe(true);
    expect(device.y).toBeGreaterThan((await page.locator('.cl-hero').boundingBox())!.y + (await page.locator('.cl-hero').boundingBox())!.height);
    expect(device.y + device.height).toBeLessThan((await page.locator('.cl-side.is-left').boundingBox())!.y);
    // one start button on the first screen
    await expect(page.locator('.cl-bar-cta')).toHaveAttribute('inert', '');
    const perch = await page.locator('.cl-perch').boundingBox();
    expect(perch && perch.x + perch.width <= width).toBe(true); // the waving squirrel stays inside the screen
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('the problems: เคยเป็นแบบนี้ไหม? and the owner\'s five notes, each on its own two lines on a computer', async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  const problem = page.locator('.cl-problem');
  await expect(problem.getByText('เคยเป็นแบบนี้ไหม?')).toBeVisible();
  await expect(problem.getByRole('heading', { level: 2 })).toHaveAccessibleName('แค่รับงานก็เหนื่อยพอแล้ว…');
  const notes = problem.locator('.cl-note');
  await expect(notes).toHaveText([
    /โอ๊ย จ่ายอะไรไปบ้างเนี่ย\s*ไม่ได้จดอีกแล้ว/,
    /แค่ทำใบเสนอราคา\s*ทำไมมันยุ่งยากจัง/,
    /อันไหนเงินงาน อันไหนเงินตัวเอง\s*ปนกันไปหมดแล้ว/,
    /ลูกค้าคนไหนยังไม่จ่ายบ้างนะ\s*ต้องไล่เช็กใหม่อีกแล้ว/,
    /ทำงานมาตั้งเยอะ\s*ตกลงเหลือกำไรเท่าไรกันแน่/,
  ]);
  await problem.scrollIntoViewIfNeeded();
  const lines = await problem.locator('.cl-note .gl-hand').evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight))));
  expect(lines).toEqual([2, 2, 2, 2, 2]);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('the chat with เลขา is the app\'s own screen drawn live: the sample conversation, nothing sent anywhere', async ({ page }) => {
  const api: string[] = [];
  page.on('request', request => { const url = new URL(request.url()); if (url.pathname.startsWith('/api/')) api.push(`${request.method()} ${url.pathname}`); });
  await open(page, { width: 1440, height: 900 });
  const chat = page.locator('.cl-feat.is-chat');
  await chat.scrollIntoViewIfNeeded();
  // without motion the whole sample conversation is there at once: three questions, three answers
  await expect(chat.locator('.cl-chatlive .asx-msg')).toHaveCount(6);
  await expect(chat.locator('.cl-chatlive')).toContainText('ยังไม่ได้รับ 2 งาน รวม ฿12,500 ครับ');
  await expect(chat.locator('.cl-chatlive')).toContainText('สรุปเดือนตุลาคม 2569 ครับ');
  // written as the real เลขา writes: bold labels, no stray asterisks
  await expect(chat.locator('.cl-chatlive strong').first()).toHaveText('คุณเอ:');
  await expect(chat.locator('.cl-chatlive .asx-msg')).not.toContainText(['**']);
  await expect(chat.locator('.cl-chatlive-stage')).toHaveAttribute('inert', '');
  await expect(chat.getByRole('img', { name: /ถามเลขาว่าใครยังไม่จ่าย/ })).toBeVisible();
  await expect(chat.locator('video')).toHaveCount(0);
  // the plans: Pro for the chat and the reminder, Free for documents (10 a month) and the calendar
  await expect(chat.locator('.cl-tier')).toHaveText('KRAROK PRO');
  await expect(page.locator('.cl-feat.is-remind .cl-tier')).toHaveText('KRAROK PRO');
  await expect(page.locator('.cl-feat.is-docs .cl-tier')).toHaveText('ฟรี 10 ใบต่อเดือน · Pro ไม่จำกัด');
  await expect(page.locator('.cl-feat.is-calendar .cl-tier')).toHaveText('ใช้ฟรี');
  await expect(page.getByRole('heading', { name: 'ครบจบในแอปเดียว' })).toBeVisible();
  // no legend line under the heading (taken out, owner 2026-10-30); each feature carries its own label
  await expect(page.locator('#cl-features')).not.toContainText('คือฟีเจอร์ในแพ็กเกจ Pro');
  await expect(page.locator('#cl-features .cl-tier')).toHaveCount(0);
  // the documents are the app's own A4 sheets, not pictures
  const docs = page.locator('.cl-feat.is-docs');
  await docs.scrollIntoViewIfNeeded();
  await expect(docs.locator('.da4-page')).toHaveCount(3);
  await expect(docs).toContainText('QT-2569-001');
  await expect(docs.locator('.gl-doc > img')).toHaveCount(0);
  // the page reads only who is signed in and the signup total
  expect(api.filter(call => call !== 'GET /api/auth' && call !== 'GET /api/public-stats')).toEqual([]);
});

test('the reminder shows the real LINE and Gmail logos in its chips; on a phone the chat is a phone in the page, its words where the app puts them', async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  const chips = page.locator('.cl-feat.is-remind .cl-feat-apps');
  await chips.scrollIntoViewIfNeeded();
  const logos = await chips.locator('svg').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  expect(logos).toHaveLength(2);
  expect(logos.every(width => width >= 10)).toBe(true); // the logos themselves, not empty squares
  const chat = page.locator('.cl-feat.is-chat');
  await chat.scrollIntoViewIfNeeded();
  await expect(chat.locator('.cl-chatlive .asx-msg')).toHaveCount(6);
  const shot = (await chat.locator('.cl-chatshot').boundingBox())!;
  expect(shot.width).toBeLessThanOrEqual(280);
  expect(await chat.locator('.cl-chatlive-stage').evaluate(node => getComputedStyle(node).textAlign)).toBe('left');
});

test('เลขาคนเดียว ทำได้ขนาดนี้: nine cards, each with its plan, on one rust band; the old jobs strip is gone', async ({ page }) => {
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await open(page, size);
    await expect(page.locator('.cl-jobs')).toHaveCount(0);
    const band = page.locator('.cap');
    await band.scrollIntoViewIfNeeded();
    await expect(band.getByRole('heading', { level: 2 })).toHaveText('เลขาคนเดียว ทำได้ขนาดนี้');
    await expect(band.locator('.cap-card')).toHaveCount(9);
    await expect(band.locator('.cap-card .cap-plan')).toHaveCount(9);
    await expect(band.locator('.cap-plan.is-pro')).toHaveCount(4);
    expect(await band.locator('.cap-in').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgb(166, 63, 27)');
    await page.waitForTimeout(3200); // the one play-through ends on its last frame
    await expect(band.locator('.cap-confirm')).toHaveCSS('opacity', '1');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(await textOverlapIssues(page)).toEqual([]);
  }
});
