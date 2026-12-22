import { expect, test, type Page } from '@playwright/test';
import { PLAN_LIMITS, spaceLabel } from '../../shared/plans';
import { textOverlapIssues } from './textOverlap';

// Every feature by topic, for visitors who want the details after the story (owner, 2026-12-08: "ทำหมวดฟีเจอร์ต่างๆ ... ต้องทำเป็นหมวดไป"):
// managing jobs first since 2026-12-22, each line with its plans and a real example. What a plan gets comes from shared/plans.ts; the
// documents are large enough to read, the client's sign-off finished from the start; no text is covered at any size.

async function open(page: Page, width: number, height: number) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}
/** Brings a part to just under the floating bar. */
async function bring(page: Page, selector: string, offset = 100) {
  await page.locator(selector).first().waitFor({ state: 'attached' }); // the landing draws after its sign-in check
  await page.evaluate(([sel, off]) => { const el = document.querySelector(sel)!; window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - Number(off)); }, [selector, offset] as const);
  await page.waitForTimeout(500);
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [390, 844], [320, 568]] as const) {
  test(`${width}×${height}: every feature by topic, each line with its plans and a real example, nothing covered`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, width, height);
    const all = page.locator('#cl-all'), wide = width >= 900;
    await expect(all.getByRole('heading', { level: 2 })).toHaveAccessibleName('ดูทุกอย่างที่เลขากระรอกทำได้');
    const topics = all.locator('.fs6-groups button'), lines = all.locator('.fs6-list > li > button');
    await expect(topics).toHaveText(['จัดการงาน', 'เตือนและตามเงิน', 'เอกสาร', 'รายรับรายจ่าย', 'สรุปและภาษี']);
    await expect(topics.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(lines.first()).toHaveAttribute('aria-expanded', 'true');
    const press = async (line: number) => {
      await lines.nth(line).click();
      await expect(lines.nth(line)).toHaveAttribute('aria-expanded', 'true');
      await bring(page, wide ? '.fs6-body' : '.fs6-list > li.is-on', 100);
      expect(await textOverlapIssues(page)).toEqual([]);
    };
    /** Nothing in the example runs out of its panel at the sides. */
    const within = async (selector: string) => {
      const stage = (await all.locator('.fs6-stage').boundingBox())!, box = (await all.locator(selector).first().boundingBox())!;
      expect(box.x >= stage.x && box.x + box.width <= stage.x + stage.width + 1, `${selector} inside its panel`).toBe(true);
    };
    // จัดการงาน: the four views, แต่งบอร์ด, งานย่อย, คิดเงินเพิ่ม, เลขาจัดบอร์ด
    await expect(lines).toHaveText([/ตารางงาน 4 มุมมอง/, /แต่งบอร์ดเป็นของตัวเอง/, /งานย่อย/, /คิดเงินเพิ่ม/, /เลขาจัดบอร์ด/]);
    await press(1); await within('.v7-example');
    for (const line of [2, 3]) { await press(line); await within('.v7-crop'); }
    await press(4);
    await expect(all.locator('.fs6-stage')).toContainText('จัดบอร์ดแล้ว');
    // เตือนและตามเงิน › ขอ QR
    await topics.nth(1).click();
    await press(1);
    await expect(all.locator('.fs6-stage')).toContainText('9,215');
    // เอกสาร: one sheet at a time, large, opened on the receipt with its total and ชำระแล้ว in view
    await topics.nth(2).click();
    await expect(lines).toHaveText([/ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ/, /ส่งลิงก์ให้ลูกค้าเซ็นยืนยัน/, /โลโก้และสี/, /คลัง/]);
    await bring(page, wide ? '.fs6-body' : '.fs6-list > li.is-on', 100);
    const docs = all.locator('.fs6-stage');
    await expect(docs.locator('.da4-page')).toHaveCount(1);
    await expect(docs).toContainText('RC-2569-001');
    await expect(docs.locator('.v7-total')).toContainText('฿7,500.00');
    await expect(docs.locator('.v7-stamp')).toHaveText('ชำระแล้ว');
    const paper = (await docs.locator('.v7-paper').boundingBox())!, stamp = (await docs.locator('.v7-stamp').boundingBox())!, sum = (await docs.locator('.v7-total b').boundingBox())!;
    expect(stamp.x >= sum.x + sum.width && stamp.x + stamp.width <= paper.x + paper.width).toBe(true); // the stamp whole, beside the total
    await within('.v7-paper');
    for (const [name, number, state] of [['ใบเสนอราคา', 'QT-2569-001', 'รอลูกค้ายืนยัน'], ['ใบแจ้งหนี้', 'INV-2569-001', 'รอรับเงิน']]) {
      await docs.getByRole('button', { name }).click();
      await expect(docs.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
      await expect(docs).toContainText(number);
      await expect(docs.locator('.v7-total')).toContainText(state);
      await expect(docs.locator('.v7-stamp')).toHaveCount(0);
      expect(await textOverlapIssues(page)).toEqual([]);
    }
    // เอกสาร › the client's sign-off: the form filled in, the quotation signed, from the start
    await press(1);
    await expect(all.locator('.fx6-sign-input')).toHaveText('สมชาย ใจดี');
    await expect(all.locator('.fx6-sign-ok')).toContainText('ยืนยันแล้ว');
    await within('.v7-signed');
    const zoom = (await all.locator('.v7-signature').boundingBox())!, signed = (await all.locator('.v7-signature .da4-sig > div:nth-child(4)').boundingBox())!;
    expect(signed.x >= zoom.x && signed.x + signed.width <= zoom.x + zoom.width && signed.y >= zoom.y && signed.y + signed.height <= zoom.y + zoom.height + 1).toBe(true);
    // เอกสาร › คลังเก็บเอกสาร: each plan's space
    await press(3);
    await expect(all.locator('.fs6-list > li.is-on .fs6-plans dd')).toHaveText([spaceLabel(PLAN_LIMITS.free.vaultBytes), spaceLabel(PLAN_LIMITS.plus.vaultBytes), spaceLabel(PLAN_LIMITS.pro.vaultBytes)]);
    // รายรับรายจ่าย › the slip read
    await topics.nth(3).click();
    await press(1);
    // สรุปและภาษี › ผู้ช่วยภาษี is Pro's only
    await topics.nth(4).click();
    await press(3);
    await expect(all.locator('.fs6-list > li.is-on .fs6-plans dl > div.is-no')).toHaveCount(2);
    expect(await fits(page)).toBe(true);
  });
}

// Owner, 2026-12-08 (a laptop screenshot: "ไม่เห็นเทคด้านบนหัวข้อ ต้องเอาตัวเล็กลงอีก ให้มันเห็นครบ"): on computers and iPads the
// part fits one screen under the floating bar: its heading, topics, lines and the example.
for (const [width, height] of [[1470, 800], [1440, 900], [1280, 800], [1536, 760], [1024, 768]] as const) {
  test(`${width}×${height}: the features fit one screen with their heading`, async ({ page }) => {
    await open(page, width, height);
    for (const [head, last] of [['#cl-all .cl-head', '.fs6-stage']] as const) {
      await page.locator(last).first().waitFor();
      await page.evaluate(sel => {
        const bar = document.querySelector('.cl-bar')!.getBoundingClientRect().bottom;
        window.scrollTo(0, document.querySelector(sel)!.getBoundingClientRect().top + window.scrollY - bar - 8);
      }, head);
      await page.waitForTimeout(400);
      const box = await page.evaluate(([h, l]) => ({
        head: document.querySelector(h)!.getBoundingClientRect().top,
        bar: document.querySelector('.cl-bar')!.getBoundingClientRect().bottom,
        bottom: document.querySelector(l)!.getBoundingClientRect().bottom,
      }), [head, last] as const);
      expect(box.head).toBeGreaterThanOrEqual(box.bar);
      expect(box.bottom, `${last} ends inside the screen`).toBeLessThanOrEqual(height);
      expect(await textOverlapIssues(page)).toEqual([]);
    }
  });
}
