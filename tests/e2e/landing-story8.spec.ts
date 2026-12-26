import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The landing tells four things in order (owner, 2026-12-23: "เราต้องเล่ามาว่าเว็บไซต์ของเรามันทำอะไรได้ มันแก้ปัญหาให้ใครได้บ้าง และมันดียังไง ...
// ตัวไลน์ ทำไมต้องให้คนเชื่อม แล้วมันดียังไง เพราะเราสามารถใช้งานบนเว็บไซต์ได้แล้วก็บนไลน์ได้"), and sells each screen its own way ("คนใช้ในคอม ...
// คนที่ใช้ในมือถือจะขายให้คนใช้ในไลน์"). These are the three parts that came in for it: who it is for, how it is better than writing things
// down, and why connect LINE; and the job's papers that came in the same day ("ในหน้า landing page ยังไม่มีพวกข้อมูลเอกสาร พวกใบเสนอราคา
// ใบแจ้งหนี้ ใบเสร็จเลย"). The order of the whole page is in landing-planner.spec.ts, the first screen in landing-hero.spec.ts.

const SIZES = [[1440, 900], [1024, 768], [820, 1180], [390, 844], [320, 568]] as const;

async function open(page: Page, width: number, height: number) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.locator('#cl-line').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}
async function bring(page: Page, selector: string) {
  await page.evaluate(sel => { const box = document.querySelector(sel)!.getBoundingClientRect(); window.scrollTo(0, scrollY + box.top - 100); }, selector);
  await page.waitForTimeout(300);
}
/** Every piece that must stay on one line does, inside the screen. */
const pieces = (page: Page, selector: string) => page.locator(`${selector} .gl-nw`).evaluateAll(nodes => nodes.every(node => { const box = node.getBoundingClientRect(); return node.getClientRects().length === 1 && box.left >= 0 && box.right <= innerWidth; }));

for (const [width, height] of [[1280, 800], [390, 844], [320, 568]] as const) {
  test(`${width}×${height}: who it is for, by kind of work, over the five notes`, async ({ page }) => {
    await open(page, width, height);
    const who = page.locator('.cl-problem .v8-who');
    await expect(who.locator('li')).toHaveText(['เหมาะกับ', 'นักตัดต่อวิดีโอ', 'ช่างภาพ', 'ครีเอเตอร์', 'ติวเตอร์', 'ผู้ดูแลเพจ', 'ผู้รับงานเสริม']);
    await bring(page, '.cl-problem');
    const boxes = await page.evaluate(() => ({ who: document.querySelector('.v8-who')!.getBoundingClientRect().bottom, head: document.querySelector('.cl-problem-head')!.getBoundingClientRect().top, wide: document.documentElement.scrollWidth - innerWidth }));
    expect(boxes.who).toBeLessThanOrEqual(boxes.head);
    expect(boxes.wide).toBe(0);
    // each kind of work on one line
    expect(await who.locator('li').evaluateAll(nodes => nodes.every(node => node.getClientRects().length === 1))).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

for (const [width, height] of SIZES) {
  test(`${width}×${height}: how it is better, three things as they were and as they are, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    const part = page.locator('#cl-better');
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(/เลขากระรอก\s*ต่างจากจดเองอย่างไร/);
    await expect(part.locator('.v8-was p > span')).toHaveText([/ข้อมูลงานกระจาย\s*อยู่หลายที่/, /ทราบกำหนดส่ง\s*เมื่อลูกค้าสอบถาม/, /ทราบว่าเงินไม่พอ\s*เมื่อถึงสิ้นเดือน/]);
    await expect(part.locator('.v8-now p > span')).toHaveText([/แจ้งเพียงครั้งเดียว\s*งานครบในตารางงาน/, /ถึงกำหนดส่งงาน\s*เลขาแจ้งเตือนให้/, /เห็นภาพรวมทั้งเดือน\s*ทั้งรายรับและรายจ่าย/]);
    // Krarok reminds the person; it never writes to the client and never chases anyone
    await expect(part).not.toContainText('ทวง');
    await bring(page, '#cl-better');
    expect(await pieces(page, '#cl-better')).toBe(true);
    // Each side has its picture (owner, 2026-12-23: "ออกแบบด้วยภาพดีกว่า ... เสริมด้วยภาพกราฟฟิกเข้าไป"): the old way drawn and kept from readers, the
    // new way the app's own board and report and the reminder the server really sends for the day's job.
    await expect(part.locator('.v8-was > .v8-old[aria-hidden="true"]')).toHaveCount(3);
    await expect(part.locator('.v8-now > .v8-new')).toHaveCount(3);
    await expect(part.getByRole('img', { name: /ตารางงานแบบบอร์ด/ })).toHaveAttribute('src', '/landing-v7/better-board.webp');
    await expect(part.getByRole('img', { name: /หน้ารายงานของเดือน/ })).toHaveAttribute('src', '/landing-v7/better-month.webp');
    await expect(part.locator('.v8-new.is-remind')).toContainText('ถึงเวลาส่งงานตัดคลิปโปรโมตให้ร้านกาแฟดีแล้วนะครับ');
    await expect(part.locator('.v8-new.is-remind')).toContainText('ส่งแล้ว');
    await expect.poll(() => part.locator('img').evaluateAll(all => all.every(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
    // no picture lies on its words or leaves its side
    expect(await part.locator('.v8-rows li > div').evaluateAll(sides => sides.map(side => {
      const room = side.getBoundingClientRect(), picture = side.querySelector('.v8-old, .v8-new')!.getBoundingClientRect();
      const words = [...side.querySelectorAll('p .gl-nw, p small')].filter(node => node.getClientRects().length).map(node => node.getBoundingClientRect());
      return picture.width > 60 && picture.left >= room.left && picture.right <= room.right + 0.5 && picture.top >= room.top && picture.bottom <= room.bottom + 0.5
        && words.every(word => word.right <= picture.left + 0.5 || word.left >= picture.right - 0.5 || word.bottom <= picture.top + 0.5 || word.top >= picture.bottom - 0.5);
    }))).toEqual([true, true, true, true, true, true]);
    const rows = await part.locator('.v8-rows li').evaluateAll(nodes => nodes.map(node => { const was = node.querySelector('.v8-was')!.getBoundingClientRect(), now = node.querySelector('.v8-now')!.getBoundingClientRect(); return { beside: was.right <= now.left + 1 && Math.abs(was.top - now.top) < 1, under: was.bottom <= now.top + 1 }; }));
    expect(rows).toHaveLength(3);
    // side by side on computers and iPads, the new way under the old one on phones
    expect(rows.every(row => (width >= 744 ? row.beside : row.under))).toBe(true);
    // the new way in the brand's brick, flat
    await expect(part.locator('.v8-now').first()).toHaveCSS('background-color', 'rgb(194, 74, 22)');
    await expect(part.locator('.v8-now').first()).toHaveCSS('background-image', 'none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    expect(await textOverlapIssues(page)).toEqual([]);
  });

  test(`${width}×${height}: why connect LINE, three reasons with the real chat, sold as this screen's own`, async ({ page }) => {
    await open(page, width, height);
    const wide = width >= 744, part = page.locator('#cl-line');
    await expect(part.locator('.cl-eyebrow')).toHaveText('ทำไมต้องเชื่อม LINE');
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(wide ? /บริหารงานบนเว็บไซต์\s*บันทึกงานผ่าน LINE/ : /ใช้งานผ่าน LINE\s*ที่คุณใช้ทุกวัน/);
    await expect(part).toContainText(wide ? 'ข้อมูลเชื่อมโยงกันทุกอุปกรณ์' : 'ข้อมูลตรงกับบนเว็บไซต์');
    await bring(page, '#cl-line');
    const reasons = part.locator('.v8-reasons button');
    await expect(reasons.locator('b')).toHaveText(['แจ้งรายการ เลขาบันทึกให้', 'แจ้งเตือนตามกำหนดใน LINE', 'ส่งภาพสลิป เลขาอ่านให้']);
    await expect(reasons.nth(0)).toHaveAttribute('aria-pressed', 'true');
    const phone = part.locator('.v8-line-phone'), desk = part.locator('.v8-line-window');
    await expect(phone).toContainText(/ค่าข้าวกับลูกค้า 240[\s\S]*−฿240[\s\S]*\+฿3,500/);
    // a computer sees the page of the app where it ends up, behind the phone; a phone sees the phone only
    await expect(desk).toHaveCount(wide ? 1 : 0);
    if (wide) await expect(desk.getByRole('img')).toHaveAccessibleName(/หน้ารายงานของแอปบนคอม/);
    await reasons.nth(1).click();
    await expect(reasons.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(reasons.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(phone).toContainText(/ถึงเวลาส่งงานตัดต่อคลิปรีวิวสินค้า/);
    if (wide) await expect(desk.getByRole('img')).toHaveAccessibleName('หน้าตารางงานแบบปฏิทินของแอปบนคอม');
    await reasons.nth(2).click();
    await expect(phone).toContainText(/−฿70/);
    // the start button adds เลขากระรอก in LINE, and the bar's own steps aside while this one is on the screen
    const start = part.locator('.cl-btn.is-big');
    await expect(start).toHaveAttribute('href', /^https:\/\/line\.me\//);
    await start.scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLElement>('.cl-bar-cta')!.inert), { timeout: 4000 }).toBe(true);
    // both screens inside the page, the phone in front of the window and whole
    const look = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(`#cl-line ${selector}`)?.getBoundingClientRect();
      const phone = box('.v8-line-phone')!, desk = box('.v8-line-window'), words = box('.v8-line-words')!;
      return { inside: [phone, desk].every(b => !b || (b.left >= 0 && b.right <= innerWidth)), front: !desk || (phone.right > desk.right && phone.left < desk.right), clearOfWords: innerWidth < 960 || words.right <= (desk ?? phone).left, side: document.documentElement.scrollWidth - innerWidth };
    });
    expect(look).toEqual({ inside: true, front: true, clearOfWords: true, side: 0 });
    expect(await pieces(page, '#cl-line')).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

for (const [width, height] of SIZES) {
  test(`${width}×${height}: the job's papers, the line typed in LINE and the A4 page it makes`, async ({ page }) => {
    await open(page, width, height);
    const wide = width >= 744, part = page.locator('#cl-docs');
    await expect(part.locator('.cl-eyebrow')).toHaveText('เอกสาร');
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(wide ? /ใบเสนอราคาถึงใบเสร็จ\s*จัดทำได้ในประโยคเดียว/ : /ใบเสนอราคาถึงใบเสร็จ\s*สั่งงานผ่าน LINE ได้ทันที/);
    await expect(part).toContainText(wide ? 'แจ้งเลขาใน LINE หรือกรอกข้อมูลบนคอมพิวเตอร์' : 'แจ้งเลขาเพียงประโยคเดียว');
    // never more than a plan gives: Free's own number of documents a month is said
    await expect(part.locator('.v8-docs-plan')).toHaveText('แพ็กเกจ Free ออกเอกสารได้ 10 ฉบับต่อเดือน');
    // Krarok makes the papers; it never chases the client
    await expect(part).not.toContainText('ทวง');
    await bring(page, '#cl-docs');
    const steps = part.locator('.v8-docs-steps button'), phone = part.locator('.v8-docs-phone'), paper = part.locator('.v8-docs-paper'), total = paper.locator('.v7-total');
    await expect(steps.locator('small')).toHaveText(['ก่อนเริ่มงาน', 'ส่งงานแล้ว', 'เงินเข้าแล้ว']);
    await expect(steps.locator('b')).toHaveText(['ใบเสนอราคา', 'ใบแจ้งหนี้', 'ใบเสร็จ']);
    await expect(steps.nth(0)).toHaveAttribute('aria-pressed', 'true');
    // the quotation: the one line typed, the server's own draft card, and the document it makes with the same number
    await expect(phone).toContainText(/ออกใบเสนอราคาให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,000[\s\S]*฿9,000\.00[\s\S]*สร้างเอกสาร/);
    await expect(paper).toHaveAccessibleName('ใบเสนอราคาของงานตัดคลิปโปรโมต ร้านกาแฟดี ยอดชำระสุทธิ ฿9,000.00');
    await expect(paper).toContainText('QT-2569-5C1E7A02');
    await expect(total).toHaveText(/ยอดชำระสุทธิ\s*฿9,000\.00\s*รอลูกค้ายืนยัน/);
    // the invoice after the third edit: the 3% the client withholds comes off the same in the chat and on the paper
    await steps.nth(1).click();
    await expect(steps.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(steps.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(phone).toContainText(/ออกใบแจ้งหนี้ให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,500 หัก ณ ที่จ่าย 3%[\s\S]*฿9,215\.00[\s\S]*หัก ณ ที่จ่าย 3%[\s\S]*285\.00/);
    await expect(paper).toHaveAccessibleName('ใบแจ้งหนี้ของงานตัดคลิปโปรโมต ร้านกาแฟดี ยอดชำระสุทธิ ฿9,215.00');
    await expect(paper).toContainText('INV-2569-8B3F2D14');
    await expect(total).toHaveText(/฿9,215\.00\s*รอรับเงิน/);
    // the receipt once the money is in, stamped
    await steps.nth(2).click();
    await expect(phone).toContainText(/ออกใบเสร็จให้ร้านกาแฟดี[\s\S]*ใบเสร็จรับเงิน[\s\S]*฿9,215\.00[\s\S]*โอนเงิน/);
    await expect(paper).toHaveAccessibleName('ใบเสร็จของงานตัดคลิปโปรโมต ร้านกาแฟดี ยอดชำระสุทธิ ฿9,215.00');
    await expect(paper).toContainText('REC-2569-E94A6C38');
    await expect(total.locator('.v7-stamp')).toHaveText('ชำระแล้ว');
    // the chat then the paper, left to right on computers and iPads and top to bottom on phones; nothing covered, nothing off the screen
    const look = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(`#cl-docs ${selector}`)!.getBoundingClientRect();
      const phone = box('.v8-docs-phone'), paper = box('.v8-docs-paper'), total = box('.v7-total'), steps = box('.v8-docs-steps'), amount = box('.v7-total b'), state = box('.v7-total i');
      return {
        inside: [phone, paper, steps].every(b => b.left >= 0 && b.right <= innerWidth),
        apart: innerWidth >= 744 ? phone.right <= paper.left : phone.bottom <= paper.top,
        stepsAbove: steps.bottom <= Math.min(phone.top, paper.top),
        totalOnPaper: total.left >= paper.left && total.right <= paper.right && total.top >= paper.top && total.bottom <= paper.bottom,
        amountClear: amount.right <= state.left && state.right <= total.right,
        side: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(look).toEqual({ inside: true, apart: true, stepsAbove: true, totalOnPaper: true, amountClear: true, side: 0 });
    // the chosen document in the brand's brick, flat, on the flat grey stage
    await expect(steps.nth(2)).toHaveCSS('background-color', 'rgb(194, 74, 22)');
    await expect(steps.nth(2)).toHaveCSS('background-image', 'none');
    expect(await part.locator('.v8-docs-stage').evaluate(node => { const look = getComputedStyle(node, '::before'); return [look.backgroundColor, look.backgroundImage]; })).toEqual(['rgb(244, 242, 240)', 'none']);
    expect(await pieces(page, '#cl-docs')).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('with motion on: the new parts are settled once read, and no word is faded', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('#cl-line').waitFor({ state: 'attached' });
  for (const selector of ['#cl-docs', '#cl-better', '#cl-line']) {
    // What comes in is settled by the time it reaches the middle of the screen (motion.ts): each moving piece is brought there in turn. (The
    // whole part was centred before; its last piece then stood lower than the middle and, measured after the fonts came, was still a pixel out.)
    const moving = `${selector} .v8-now, ${selector} .v8-line-screens > *, ${selector} .v8-docs-stage > *`;
    const count = await page.locator(moving).count();
    expect(count).toBeGreaterThan(1);
    for (let at = 0; at < count; at++) {
      await page.evaluate(([sel, n]) => { const box = document.querySelectorAll(sel)[n].getBoundingClientRect(); window.scrollTo(0, scrollY + box.top - innerHeight / 2); }, [moving, at] as const);
      await expect.poll(() => page.evaluate(([sel, n]) => { const matrix = new DOMMatrix(getComputedStyle(document.querySelectorAll(sel)[n]).transform); return Math.abs(matrix.e) < 1 && Math.abs(matrix.f) < 1; }, [moving, at] as const), { message: `${selector} piece ${at + 1}`, timeout: 5000 }).toBe(true);
    }
    expect(await page.evaluate(sel => [...document.querySelectorAll<HTMLElement>(`${sel} *`)].every(node => getComputedStyle(node).opacity === '1' || !node.textContent?.trim() || node.closest('.lc6-thread, .fx6-flex, [aria-hidden="true"]') !== null), selector)).toBe(true);
  }
});
