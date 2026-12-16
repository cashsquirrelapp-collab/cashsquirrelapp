import { expect, test, type Page } from '@playwright/test';
import { PLAN_LIMITS, spaceLabel } from '../../shared/plans';
import { textOverlapIssues } from './textOverlap';

// The landing's features after the owner's review of 2026-12-08: the LINE chat stage takes its room and the topic showing
// says in words what it is and which plans have it ("พื้นที่มีตั้งเยอะ ขยับออกได้ ... เขียนเพิ่มเติมว่าอันนี้คืออะไร"); the
// client's sign-off link plays after the documents ("เอาแอนิเมชันนั้นมาใส่ด้วย"); and every feature, by topic, with a real
// example ("ทำหมวดฟีเจอร์ต่างๆ ... ต้องทำเป็นหมวดไป"). What a plan gets comes from shared/plans.ts; no text is covered at any size.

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

// Computers and iPads, the owner's last round of 2026-12-08 ("ทำแบบเหมือนเอกสารเก็บทั้งปี ... ตัวหนังสือขนาดพอๆกันเอาไว้ด้านซ้าย
// แล้วก็พรีวิว ... เอาไว้ด้านขวาใหญ่ๆ"): laid out as the vault part, the words for the topic showing large on the left (its
// headline at the vault heading's size), the chat large on the right with its steps as pills under it. Since 2026-12-16
// ("เลขารับงานยันรับเงิน ... สาธิตวิธีการใช้เยอะๆ") six steps of one job, each a chat of the cards LINE really gets.
for (const [width, height] of [[1440, 900], [1024, 768], [1470, 800]] as const) {
  test(`${width}×${height}: the stage as the vault part, words left at the vault's size, the chat large right, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    const stage = page.locator('.cs6v');
    await bring(page, '.cs6v-grid', 90);
    await expect(page.locator('.cs6-split')).toHaveCount(0);
    const pills = stage.locator('.cs6v-pill');
    await expect(pills).toHaveText(['รับงาน', 'เตือน', 'ออก', 'จด', 'ตาม', 'รับเงิน']);
    await expect(pills.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(stage.locator('.cs6-line-mark')).toContainText('เลขากระรอกใน LINE');
    const words = stage.locator('.cs6v-topic.is-on');
    await expect(words.getByRole('heading', { level: 3 })).toHaveText('รับงานทีเดียวเลขาจดให้ครบ');
    await expect(words.locator('.cs6v-tier')).toHaveText('จดงานได้ไม่จำกัดทุกแพ็กเกจ');
    // the server's own cards: the job saved, then its reminder ticket
    await expect(stage.locator('.cs6-chat')).toContainText('เพิ่มงานแล้ว');
    await expect(stage.locator('.cs6-chat')).toContainText('ตั้งเตือนแล้ว');
    // the headline at the vault heading's size, the chat on the right half, larger than it was (0.66 to 0.8 of its size)
    const size = (sel: string) => page.locator(sel).first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(await size('.cs6v-topic.is-on h3')).toBe(await size('.cl-feat.is-vault h2'));
    const chat = (await stage.locator('.cs6-chat').boundingBox())!, text = (await stage.locator('.cs6v-text').boundingBox())!;
    expect(chat.x).toBeGreaterThan(text.x + text.width);
    expect(chat.height).toBeGreaterThanOrEqual(750 * 0.72 - 1);
    expect(await textOverlapIssues(page)).toEqual([]);
    // เตือน: its words take the place, the first's go; the timed reminders as shared/plans.ts gives them
    await pills.nth(1).click();
    await expect(pills.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(pills.first()).toHaveAttribute('aria-pressed', 'false');
    await expect(words).toHaveCount(1);
    await expect(words.locator('.cs6v-tier')).toHaveText(`เตือนตรงเวลา ฟรี ${PLAN_LIMITS.free.timedRemindersPerMonth} ครั้งต่อเดือน · Plus ${PLAN_LIMITS.plus.timedRemindersPerMonth} ครั้ง · Pro ไม่จำกัด`);
    await expect(stage.locator('.cs6-chat')).toContainText('ถึงเวลาเตรียมตัวประชุม');
    expect(await textOverlapIssues(page)).toEqual([]);
    // ออก: the draft, then the document made
    await pills.nth(2).click();
    await expect(words.locator('.cs6v-tier')).toHaveText(`ฟรี ${PLAN_LIMITS.free.documentsPerMonth} ใบต่อเดือน · Plus และ Pro ไม่จำกัด`);
    await expect(stage.locator('.cs6-chat')).toContainText('INV-2569');
    expect(await textOverlapIssues(page)).toEqual([]);
    // จด: three receipts, one summary card
    await pills.nth(3).click();
    await expect(words.locator('.cs6v-tier')).toContainText(`อ่านรูปบิลหรือสลิป ฟรี ${PLAN_LIMITS.free.billReadsPerMonth} ใบ · Plus ${PLAN_LIMITS.plus.billReadsPerMonth} ใบต่อเดือน · Pro ไม่จำกัด`);
    await expect(stage.locator('.cs6-chat')).toContainText('รวม 3 รายการ');
    expect(await textOverlapIssues(page)).toEqual([]);
    // ตาม (owner, 2026-12-16): what Free gets first, a reminder the person sets for the money's day; Plus and Pro's 08:00 card
    // one press away. The money is followed for the person, never sent to a client.
    await pills.nth(4).click();
    await expect(words.locator('.cs6v-tier')).toHaveText(`ฟรีตั้งเตือนได้ ${PLAN_LIMITS.free.timedRemindersPerMonth} ครั้งต่อเดือน · Plus และ Pro สรุปเงินที่ถึงกำหนดให้ทุกเช้า 8 โมง`);
    await expect(stage.locator('.cs6-chat')).toContainText('ถึงวันรับเงินค่าถ่ายรูปสินค้า');
    await expect(stage.locator('.cs6-chat')).not.toContainText('เตือนรับเงิน');
    await expect(stage.locator('.cs6-chat')).not.toContainText('ทวง');
    expect(await textOverlapIssues(page)).toEqual([]);
    const plans = words.locator('.cs6-plan-switch button');
    await expect(plans).toHaveText(['Free', 'Plus · Pro ทุกเช้า 8 โมง']);
    await plans.nth(1).click();
    await expect(plans.nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(stage.locator('.cs6-chat')).toContainText('เตือนรับเงิน');
    await expect(stage.locator('.cs6-chat')).not.toContainText('ทวง');
    expect(await textOverlapIssues(page)).toEqual([]);
    await pills.nth(5).click();
    await expect(words.locator('.cs6v-tier')).toHaveText('ใช้ได้ทุกแพ็กเกจ');
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await fits(page)).toBe(true);
  });
}

// Phones keep their layout: the buttons two by two (six since 2026-12-16), the words for the one showing under them, then the chat.
for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`${width}×${height}: the stage says what each topic is, the chat follows the topic pressed, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    const stage = page.locator('.cs6-split');
    await bring(page, '.cs6-split .cs6-stage', 90);
    await expect(stage.locator('.cs6-item')).toHaveCount(6);
    await expect(stage.locator('.cs6-line-mark')).toContainText('เลขากระรอกใน LINE');
    await expect(stage.locator('.cs6-line-mark')).not.toContainText('เชื่อม LINE ได้');
    const topics = stage.locator('.cs6-topic');
    await expect(topics.first()).toHaveAttribute('aria-expanded', 'true');
    const words = stage.locator('.cs6-detail > .is-on');
    await expect(words).toBeVisible();
    await expect(words).toContainText('จดงานได้ไม่จำกัดทุกแพ็กเกจ');
    expect(await textOverlapIssues(page)).toEqual([]);
    // จด: its words open, the first closes, the chat shows the receipts summed up
    await topics.nth(3).click();
    await expect(topics.nth(3)).toHaveAttribute('aria-expanded', 'true');
    await expect(topics.first()).toHaveAttribute('aria-expanded', 'false');
    await expect(words).toContainText(`อ่านรูปบิลหรือสลิป ฟรี ${PLAN_LIMITS.free.billReadsPerMonth} ใบ · Plus ${PLAN_LIMITS.plus.billReadsPerMonth} ใบต่อเดือน · Pro ไม่จำกัด`);
    await expect(stage.locator('.cs6-chat')).toContainText('รวม 3 รายการ');
    expect(await textOverlapIssues(page)).toEqual([]);
    // ตาม: Free's reminder first, Plus and Pro's 08:00 card one press away
    await topics.nth(4).click();
    await expect(words).toContainText(`ฟรีตั้งเตือนได้ ${PLAN_LIMITS.free.timedRemindersPerMonth} ครั้งต่อเดือน`);
    await expect(stage.locator('.cs6-chat')).toContainText('ถึงวันรับเงินค่าถ่ายรูปสินค้า');
    expect(await textOverlapIssues(page)).toEqual([]);
    await words.locator('.cs6-plan-switch button').nth(1).click();
    await expect(stage.locator('.cs6-chat')).toContainText('เตือนรับเงิน');
    await bring(page, '.cs6-split .cs6-chat', 90);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await fits(page)).toBe(true);
  });
}

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 568]] as const) {
  test(`${width}×${height}: the sign-off link after the documents, on every plan, played to the signature, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    const sign = page.locator('.cl-feat.is-sign');
    await expect(sign.getByRole('heading', { level: 2 })).toHaveAccessibleName('ส่งลิงก์ให้ลูกค้าเซ็นกลับมาได้');
    await expect(sign.locator('.cl-tier')).toHaveText('ใช้ได้ทุกแพ็กเกจ');
    await bring(page, '.cl-feat-visual.is-sign', 110);
    // without motion it shows its last step: the quotation signed
    await expect(sign.locator('.fx6-sign-ok')).toContainText('ยืนยันแล้ว');
    const panel = (await sign.locator('.cl-feat-visual').boundingBox())!, card = (await sign.locator('.fx6-sign').boundingBox())!;
    expect(card.x >= panel.x && card.x + card.width <= panel.x + panel.width).toBe(true); // the page inside its panel
    expect(await textOverlapIssues(page)).toEqual([]);
    await bring(page, '.cl-feat.is-sign .cl-feat-text', 110);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await fits(page)).toBe(true);
  });
}

for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 568]] as const) {
  test(`${width}×${height}: every feature by topic, each line with its plans and a real example, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    const all = page.locator('#cl-all');
    await expect(all.getByRole('heading', { level: 2 })).toHaveAccessibleName('ดูทุกอย่างที่เลขากระรอกทำได้');
    const topics = all.locator('.fs6-groups button');
    await expect(topics).toHaveText(['จดรายรับรายจ่าย', 'เอกสาร', 'ตั้งเตือนและตามเงิน', 'สรุปและภาษี']);
    await expect(topics.first()).toHaveAttribute('aria-pressed', 'true');
    const lines = all.locator('.fs6-list > li > button');
    await expect(lines.first()).toHaveAttribute('aria-expanded', 'true');
    await bring(page, '.fs6-groups', 100);
    expect(await textOverlapIssues(page)).toEqual([]);
    // จดรายรับรายจ่าย › the slip read: saved cards with their lines one under another
    await lines.nth(1).click();
    await expect(lines.nth(1)).toHaveAttribute('aria-expanded', 'true');
    await bring(page, width >= 900 ? '.fs6-body' : '.fs6-list > li.is-on', 100);
    expect(await textOverlapIssues(page)).toEqual([]);
    // เอกสาร › คลังเก็บเอกสาร: each plan's space
    await topics.nth(1).click();
    await expect(lines).toHaveText([/ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ/, /ส่งลิงก์ให้ลูกค้าเซ็นยืนยัน/, /เอกสารใส่โลโก้และสีแบรนด์/, /คลังเก็บเอกสาร/]);
    await lines.nth(3).click();
    await expect(lines.nth(3)).toHaveAttribute('aria-expanded', 'true');
    await expect(all.locator('.fs6-list > li.is-on .fs6-plans dd')).toHaveText([spaceLabel(PLAN_LIMITS.free.vaultBytes), spaceLabel(PLAN_LIMITS.plus.vaultBytes), spaceLabel(PLAN_LIMITS.pro.vaultBytes)]);
    // the sign-off link: its example is the client's sign page
    await lines.nth(1).click();
    await expect(all.locator('.fx6-sign')).toBeVisible();
    await bring(page, width >= 900 ? '.fs6-body' : '.fs6-list > li.is-on', 100);
    expect(await textOverlapIssues(page)).toEqual([]);
    // สรุปและภาษี › ผู้ช่วยภาษี is Pro's only
    await topics.nth(3).click();
    await lines.nth(2).click();
    await expect(lines.nth(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(all.locator('.fs6-list > li.is-on .fs6-plans dl > div.is-no')).toHaveCount(2);
    await bring(page, width >= 900 ? '.fs6-body' : '.fs6-list > li.is-on', 100);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await fits(page)).toBe(true);
  });
}

// Owner, 2026-12-08 (a laptop screenshot: "ไม่เห็นเทคด้านบนหัวข้อ ต้องเอาตัวเล็กลงอีก ให้มันเห็นครบทุกอัน ... ตรงนี้ด้วย"): on computers
// and iPads each feature part fits one screen under the floating bar: the showcase with its heading, topics, lines and the
// example; the stage, made large in the owner's last round that day ("พรีวิว ... ใหญ่ๆ"), its words and the whole chat frame
// with its pills, the heading just above. Nothing covered at any of these sizes.
for (const [width, height] of [[1470, 800], [1440, 900], [1280, 800], [1536, 760], [1024, 768]] as const) {
  test(`${width}×${height}: each feature part fits one screen with its heading`, async ({ page }) => {
    await open(page, width, height);
    for (const [head, last] of [['.cs6v-visual', '.cs6v-pills'], ['#cl-all .cl-head', '.fs6-stage']] as const) {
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
