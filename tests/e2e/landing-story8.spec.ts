import { expect, test, type Page } from '@playwright/test';
import { textOverlapIssues } from './textOverlap';

// The landing tells four things in order (owner, 2026-12-23: "เราต้องเล่ามาว่าเว็บไซต์ของเรามันทำอะไรได้ มันแก้ปัญหาให้ใครได้บ้าง และมันดียังไง ...
// ตัวไลน์ ทำไมต้องให้คนเชื่อม แล้วมันดียังไง เพราะเราสามารถใช้งานบนเว็บไซต์ได้แล้วก็บนไลน์ได้"), and sells each screen its own way ("คนใช้ในคอม ...
// คนที่ใช้ในมือถือจะขายให้คนใช้ในไลน์"). These are the three parts that came in for it: who it is for, how it is better than writing things
// down, and why connect LINE. The order of the whole page is in landing-planner.spec.ts, the first screen in landing-hero.spec.ts.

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
    await expect(who.locator('li')).toHaveText(['เหมาะกับ', 'คนตัดต่อ', 'ช่างภาพ', 'ครีเอเตอร์', 'ติวเตอร์', 'แอดมินเพจ', 'คนรับงานเสริม']);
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
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(/มีเลขากระรอกแล้ว\s*ดีกว่าจดเองยังไง/);
    await expect(part.locator('.v8-was > span')).toHaveText([/จดงานไว้ในโน้ต\s*ในแชต ในหัว/, /ลูกค้าทักมา\s*ถึงนึกได้ว่าต้องส่งวันนี้/, /สิ้นเดือน\s*ถึงรู้ว่าเงินไม่พอ/]);
    await expect(part.locator('.v8-now > span')).toHaveText([/พิมพ์บอกครั้งเดียว\s*งานอยู่ครบในตารางงาน/, /ถึงเวลาส่ง\s*เลขาเตือนก่อน/, /เห็นทั้งเดือน\s*เงินเข้าเท่าไร จ่ายไปเท่าไร/]);
    // Krarok reminds the person; it never writes to the client and never chases anyone
    await expect(part).not.toContainText('ทวง');
    await bring(page, '#cl-better');
    expect(await pieces(page, '#cl-better')).toBe(true);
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
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(wide ? /จัดงานบนคอม\s*บอกงานใน LINE/ : /ใช้ใน LINE\s*ที่เปิดอยู่ทุกวัน/);
    await expect(part).toContainText(wide ? 'ข้อมูลชุดเดียวกัน' : 'ข้อมูลชุดเดียวกับบนเว็บ');
    await bring(page, '#cl-line');
    const reasons = part.locator('.v8-reasons button');
    await expect(reasons.locator('b')).toHaveText(['พิมพ์บอก เลขาบันทึกให้', 'ถึงเวลา เตือนใน LINE', 'ส่งรูปสลิป เลขาอ่านให้']);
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

test('with motion on: the new parts are settled once read, and no word is faded', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.locator('#cl-line').waitFor({ state: 'attached' });
  for (const selector of ['#cl-better', '#cl-line']) {
    await page.evaluate(sel => { const box = document.querySelector(sel)!.getBoundingClientRect(); window.scrollTo(0, scrollY + box.top + box.height / 2 - innerHeight / 2); }, selector);
    await expect.poll(() => page.evaluate(sel => [...document.querySelectorAll<HTMLElement>(`${sel} .v8-now, ${sel} .v8-line-screens > *`)].every(node => { const matrix = new DOMMatrix(getComputedStyle(node).transform); return Math.abs(matrix.e) < 1 && Math.abs(matrix.f) < 1; }), selector), { timeout: 5000 }).toBe(true);
    expect(await page.evaluate(sel => [...document.querySelectorAll<HTMLElement>(`${sel} *`)].every(node => getComputedStyle(node).opacity === '1' || !node.textContent?.trim() || node.closest('.lc6-thread, .fx6-flex, [aria-hidden="true"]') !== null), selector)).toBe(true);
  }
});
