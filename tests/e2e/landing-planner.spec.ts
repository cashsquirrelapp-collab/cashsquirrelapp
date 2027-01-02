import { expect, test, type Page } from '@playwright/test';
import { PLAN_LIMITS } from '../../shared/plans';
import { textOverlapIssues } from './textOverlap';

// The landing as one story (owner, 2026-12-22: "One storyline, not a set of separate features ... Tell it as one day of a freelancer", "Phone
// first ... Bring in the computer only near the end, as the place to open the big board", "lead with job management"; since 2026-12-23 a
// computer sees the big board before the day, tests/e2e/landing-story8.spec.ts). One job on one
// phone from 09:12 to 18:20 (the money is how it ends, owner 2027-01-02; the tax scene after it is gone), with the same client and figures all the way: 9,000, a third round of edits for 500 (9,500), 3% withheld (285),
// 9,215 received. Then ตารางงาน's four views on a computer. With reduced motion everything is there from the start; the last tests are the motion.

const TIMES = ['09:12', '09:15', '09:16', '14:20', '16:30', '17:45', '18:20'];
const SCENES = ['รับงานผ่านแชต', 'แจ้งเลขาเพียง ประโยคเดียว', 'งานแสดงบนบอร์ดทันที', 'ลูกค้าขอแก้ไขเพิ่ม ยอดเงินปรับอัตโนมัติ', 'ถึงกำหนดส่งงาน เลขาแจ้งเตือนใน LINE', 'ติดตามยอดค้างรับ ได้ครบทุกงาน', 'ได้รับชำระเรียบร้อย'];
/** What each scene's phone shows: a chat's words, or a picture of the app by its name. */
const SHOWN: (RegExp | { picture: RegExp })[] = [
  /9,000 บาท แก้ฟรี 2 ครั้ง/, /฿9,000[\s\S]*ตัดคลิปโปรโมต[\s\S]*16:30/, { picture: /^หน้าตารางงานแบบคัมบังบนมือถือ$/ }, { picture: /แก้ 3 ครั้ง คิดเงินเพิ่ม 500 บาท ยอดเป็น 9,500 บาท/ },
  /ส่งงานแล้ว[\s\S]*฿9,500[\s\S]*17:45/, /ขอ QR 9,215/, /9,215[\s\S]*285/,
];

async function open(page: Page, width: number, height: number, motion = false) {
  await page.emulateMedia({ reducedMotion: motion ? 'no-preference' : 'reduce' });
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: null } }));
  await page.route('**/api/public-stats', route => route.fulfill({ json: { signups: 18 } }));
  await page.setViewportSize({ width, height });
  await page.goto('/');
  await page.locator('#cl-story').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
}
async function bring(page: Page, selector: string, at = 0, middle = false) {
  await page.evaluate(([sel, n, mid]) => {
    const box = document.querySelectorAll(sel as string)[n as number].getBoundingClientRect();
    window.scrollTo(0, scrollY + (mid ? box.top + box.height / 2 - innerHeight / 2 : box.top - 100));
  }, [selector, at, middle] as const);
  await page.waitForTimeout(300);
}

// The order answers the owner's four questions (2026-12-23): what it does, whose problems, how it is better, why connect LINE. A computer
// is shown the big board before the day in LINE; a phone the day first (after the templates by trade, 2026-12-27), and the computer after the words about LINE.
test('a phone: the templates, the day in LINE, how it is better, why connect LINE, then the big board and the price', async ({ page }) => {
  await open(page, 390, 844);
  const order = await page.evaluate(() => [...document.querySelectorAll('main section:not(.bc)')].map(el => el.id || el.classList[0]));
  expect(order.slice(0, 9)).toEqual(['top', 'cl-problem', 'cl-templates', 'cl-story', 'cl-docs', 'cl-better', 'cl-line', 'cl-planner', 'cl-pricing']);
});

test('a computer: the templates, a board of one\'s own, the day, how it is better, why connect LINE, the price; the bar goes to the day', async ({ page }) => {
  await open(page, 1440, 900);
  const order = await page.evaluate(() => [...document.querySelectorAll('main section:not(.bc)')].map(el => el.id || el.classList[0]));
  expect(order.slice(0, 9)).toEqual(['top', 'cl-problem', 'cl-templates', 'cl-dress', 'cl-story', 'cl-docs', 'cl-better', 'cl-line', 'cl-pricing']);
  // Told once (owner, 2026-12-27, of the line of trades and the board shown again under the first screen: "เอาพวกนี้ออกดีมั้ย เพราะมันซ้ำ").
  await expect(page.locator('#cl-planner, .v7-desk, .v8-who')).toHaveCount(0);
  await expect(page.locator('main img[src*="landing-v7/board.webp"]')).toHaveCount(1);
  // The list of every feature by topic is gone, with its place in the menu (owner, 2026-12-23, of that part: "ตัดทิ้งเลยหน้านี้").
  await expect(page.locator('#cl-all, .fs6-body, .fs6-groups')).toHaveCount(0);
  const menu = await page.locator('.cl-links a').evaluateAll(links => links.map(link => link.getAttribute('href')!));
  expect(menu).toEqual(['#cl-story', '#pricing', '#cl-faq', '#cl-help']);
  for (const place of menu) await expect(page.locator(place)).toHaveCount(1);
  await expect(page.locator('.cl-links').getByRole('link', { name: 'ฟีเจอร์' })).toHaveCount(0);
  // the parts that told the same things apart are gone
  await expect(page.locator('#cl-features, .cl-feat, .cs6v, .cs6-split, .gl-vault, .v7-latest, .v7-overview')).toHaveCount(0);
  await expect(page.locator('.v7-scene time')).toHaveText(TIMES);
  await expect(page.locator('.v7-scene h3')).toHaveText(SCENES);
  // Krarok reminds the person and never writes to the client
  await expect(page.locator('#cl-story')).not.toContainText('ทวง');
  await page.locator('.cl-links').getByRole('link', { name: 'วิธีใช้' }).click();
  await expect(page.getByRole('heading', { name: /หนึ่งวันของฟรีแลนซ์/ })).toBeInViewport();
});

for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [820, 1180]] as const) {
  test(`${width}×${height}: the words scroll, one phone stays whole and changes with them, nothing covered`, async ({ page }) => {
    await open(page, width, height);
    await expect(page.locator('.v7-scene-phone')).toHaveCount(0);
    for (const [at, time] of TIMES.entries()) {
      await bring(page, '.v7-scene', at, true);
      const phone = page.locator('.v7-stage-phone.is-on');
      await expect(phone).toHaveCount(1);
      await expect(phone.locator('.v7-clock b')).toHaveText(time); // the clock is the scene's
      await expect(page.locator('.v7-scene.is-now time')).toHaveText(time);
      const shown = SHOWN[at];
      if ('picture' in shown) {
        const picture = phone.getByRole('img', { name: shown.picture });
        await expect(picture).toBeVisible();
        await expect.poll(() => picture.evaluate(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 1000)).toBe(true);
      } else await expect(phone).toContainText(shown);
      // the other scenes' phones show nothing through it
      const seen = await page.locator('.v7-stage-phone:not(.is-on)').evaluateAll(phones => phones.flatMap(node => [node, ...node.querySelectorAll('*')]).filter(node => getComputedStyle(node).visibility === 'visible').length);
      expect(seen).toBe(0);
      const box = (await phone.boundingBox())!, bar = (await page.locator('.cl-bar-in').boundingBox())!, words = (await page.locator('.v7-scene.is-now .v7-scene-words').boundingBox())!, squirrel = (await page.locator('.v7-stage-sq').boundingBox())!;
      expect(box.y, `${time}: under the bar`).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(box.y + box.height, `${time}: whole on the screen`).toBeLessThanOrEqual(height);
      expect(words.x + words.width).toBeLessThanOrEqual(box.x);
      expect(squirrel.x + squirrel.width).toBeLessThanOrEqual(box.x + 12); // beside the phone, not on it
      expect(await textOverlapIssues(page), time).toEqual([]);
    }
    // the title is clear of the phone
    await bring(page, '#cl-story-title');
    const title = (await page.locator('#cl-story-title').boundingBox())!, phone = (await page.locator('.v7-stage-phones').boundingBox())!;
    expect(title.x + title.width <= phone.x || title.y + title.height <= phone.y).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`${width}×${height}: each scene in turn on its own phone, nothing covered`, async ({ page }) => {
    test.setTimeout(75_000);
    await open(page, width, height);
    await expect(page.locator('.v7-stage')).toHaveCount(0);
    for (const [at, time] of TIMES.entries()) {
      const scene = page.locator('.v7-scene').nth(at), phone = scene.locator('.v7-phone');
      await bring(page, '.v7-scene', at);
      await expect(phone.locator('.v7-clock b')).toHaveText(time);
      const shown = SHOWN[at];
      if ('picture' in shown) await expect(scene.getByRole('img', { name: shown.picture })).toBeVisible(); else await expect(phone).toContainText(shown);
      expect(await textOverlapIssues(page), time).toEqual([]);
      await bring(page, '.v7-scene-phone', at);
      expect(await textOverlapIssues(page), `${time}: the phone`).toEqual([]);
      const box = (await phone.boundingBox())!, words = (await scene.locator('.v7-scene-words').boundingBox())!, squirrel = (await scene.locator('.v7-scene-sq').boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= width).toBe(true);
      expect(squirrel.y).toBeGreaterThanOrEqual(words.y + words.height - 1); // the squirrel under the words, on the phone's top edge
      // a chat cut short still ends below its last message
      const messages = scene.locator('.lc6-thread > *'), frame = (await scene.locator('.v7-scene-phone').boundingBox())!;
      const last = await messages.count() ? await messages.last().boundingBox() : null;
      if (last && at !== TIMES.length - 1) expect(last.y + last.height, `${time}: the last message whole`).toBeLessThanOrEqual(frame.y + frame.height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the plan each scene needs, from shared/plans.ts, and the phone\'s four views on the board scene', async ({ page }) => {
  await open(page, 390, 844);
  // LINE is said to be Pro's where the day first uses it, and again where adding LINE is offered (owner, 2027-01-02)
  await expect(page.locator('.v7-scene[data-scene="note"] .v7-scene-plan')).toHaveText('แชตใน LINE อยู่ในแพ็กเกจ Pro ทดลองฟรี 7 วัน');
  await expect(page.locator('#cl-line .v7-scene-plan')).toHaveText('LINE เป็นฟังก์ชันแยก อยู่ในแพ็กเกจ Pro สมาชิกใหม่ใช้ได้ฟรี 7 วัน');
  await expect(page.locator('#cl-docs .v8-docs-plan')).toHaveText(`แบบฟรีออกเอกสารได้เดือนละ ${PLAN_LIMITS.free.documentsPerMonth} ฉบับ Pro ไม่จำกัด`);
  const board = page.locator('.v7-scene[data-scene="board"]');
  await expect(board.getByRole('button')).toHaveText(['คัมบัง', 'ปฏิทิน', 'รายการ', 'ไทม์ไลน์']);
  for (const name of ['ปฏิทิน', 'รายการ', 'ไทม์ไลน์', 'คัมบัง']) {
    await board.getByRole('button', { name }).click();
    await expect(board.locator('img.is-on')).toHaveCount(1);
    await expect(board.locator('img.is-on')).toHaveAccessibleName(`หน้าตารางงานแบบ${name}บนมือถือ`);
  }
});

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`${width}×${height}: the big board on a computer, four views, each whole, then what it works with`, async ({ page }) => {
    await open(page, width, height);
    const part = page.locator('#cl-planner'), names = ['คัมบัง', 'ปฏิทิน', 'ตาราง', 'ไทม์ไลน์'];
    await expect(part.getByRole('heading', { level: 2 })).toHaveText(/บริหารทุกงานในที่เดียว\s*ด้วยกระดานคัมบัง/);
    const title = await part.locator('h2 .gl-nw').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()).every(box => box.left >= 0 && box.right <= innerWidth));
    expect(title).toBe(true);
    await expect(part.locator('.v7-tabs').getByRole('button')).toHaveText(names);
    await bring(page, '#cl-planner .v7-tabs');
    const lines = new Set<string>();
    for (const name of names) {
      await part.getByRole('button', { name, exact: true }).click();
      await expect(part.locator('img.is-on')).toHaveCount(1);
      await expect(part.locator('img.is-on')).toHaveAccessibleName(`หน้าตารางงานแบบ${name}บนคอม`);
      await expect.poll(() => part.locator('img.is-on').evaluate(img => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 1000)).toBe(true);
      lines.add(await part.locator('.v7-views-line').innerText());
      expect(await textOverlapIssues(page)).toEqual([]);
    }
    expect(lines.size).toBe(4);
    // whole: as wide as the window, inside the screen (owner: the app's right edge was cut off)
    const cut = await page.locator('.v7-window-page > img, .v7-phone-page > img').evaluateAll(images => images.filter(image => {
      const own = image.getBoundingClientRect(), frame = image.parentElement!.getBoundingClientRect();
      return own.width > 0 && (own.right > frame.right + 1 || own.left < frame.left - 1 || own.right > innerWidth);
    }).length);
    expect(cut).toBe(0);
    await bring(page, '.v7-with');
    await expect(page.locator('.v7-with li')).toHaveText(['LINE', 'Google Sheets', 'Excel', 'Gmail']);
    expect(await textOverlapIssues(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

// Owner, 2026-12-22: "Don't draw a new squirrel ... use that same squirrel everywhere on the landing page".
test('the app\'s own squirrel all the way down, without a headset or a costume', async ({ page }) => {
  await open(page, 1440, 900);
  const looks = await page.locator('main .v7-sq').evaluateAll(nodes => nodes.map(node => ({ pose: (node as HTMLElement).dataset.pose, drawn: !!node.querySelector('svg') })));
  expect(looks.length).toBeGreaterThanOrEqual(7);
  expect(looks.every(look => look.drawn && ['wave', 'stand', 'check', 'baht'].includes(look.pose!))).toBe(true);
  await expect(page.locator('main img[src*="outfit-"], main img[src*="landing-v6/profile"]:not(.fx6-avatar):not(.lc6-win img)')).toHaveCount(0);
});

// Owner, 2026-12-22: a heading came up half and went, and an example was an empty white box for seconds; then "อยากให้มีแอนิเมชันด้วย แบบหน้า
// iPhone ของ Apple ที่แต่ละฉากค่อยๆ ขยับเข้ามาตอนเลื่อนจอ". So with motion on: what comes in is in its place by the time it is read, words never
// fade, a chat is never empty, and words like รายจ่าย are never broken across lines.
const settle = (page: Page) => page.waitForTimeout(1100);
const look = (page: Page, part: string) => page.locator(part).first().evaluate(node => {
  let opacity = 1; for (let at: Element | null = node; at; at = at.parentElement) opacity *= parseFloat(getComputedStyle(at).opacity);
  const { a, b, d, e, f } = new DOMMatrix(getComputedStyle(node).transform);
  return { opacity, still: Math.abs(a - 1) < 0.004 && Math.abs(b) < 0.004 && Math.abs(d - 1) < 0.004 && Math.abs(e) < 1 && Math.abs(f) < 1 };
});
test('with motion on: every part in its place once it is read, words never faded, whole Thai words on one line', async ({ page }) => {
  test.setTimeout(75_000);
  await open(page, 390, 844, true);
  for (const part of ['.v7-scene .v7-tile', '[data-scene="note"] h3', '[data-scene="note"] .v7-rise', '[data-scene="paid"] .v7-rise', '#cl-planner .cl-head', '.v7-desk-in', '.cl-problem-head', '.cl-note', '.cl-faq-side', '.cl-final-card']) {
    await page.evaluate(sel => { const el = document.querySelector(sel)!; window.scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.8); }, part);
    await page.waitForTimeout(120);
    expect((await look(page, part)).opacity, `${part}, coming in`).toBe(1);
    await page.evaluate(sel => { const el = document.querySelector(sel)!; window.scrollTo(0, scrollY + el.getBoundingClientRect().top - 120); }, part);
    await settle(page);
    expect(await look(page, part), part).toEqual({ opacity: 1, still: true });
  }
  const broken = await page.locator('.v7-whole').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length > 1).map(node => node.textContent));
  expect(broken).toEqual([]);
  expect(await page.locator('.v7-whole').count()).toBeGreaterThan(20);
});

test('with motion on, a phone: the first message is there from the start and the others arrive; the squirrel climbs up and stands', async ({ page }) => {
  await open(page, 390, 844, true);
  const scene = page.locator('[data-scene="chase"]'), said = scene.locator('.lc6-thread > *'), squirrel = scene.locator('.v7-sq');
  const shown = () => said.evaluateAll(nodes => nodes.map(node => Number(getComputedStyle(node).opacity)));
  const total = await said.count();
  expect(await shown()).toEqual([1, ...Array(total - 1).fill(0)]);
  await expect(squirrel).toHaveClass(/is-behind/);
  await bring(page, '[data-scene="chase"] .v7-scene-phone');
  await expect.poll(shown).toEqual(Array(total).fill(1));
  await expect(squirrel).not.toHaveClass(/is-behind/);
  await expect(squirrel).not.toHaveAttribute('data-act', /./);
  await squirrel.click();
  await expect(squirrel).toHaveAttribute('data-act', 'jump');
});

test('with motion on, a phone: the job drops into the board, then its four views go by while the tile stays', async ({ page }) => {
  await open(page, 390, 664, true);
  const scene = page.locator('[data-scene="board"]'), tile = scene.locator('.v7-tile');
  await expect(scene.locator('.v7-drop b')).toHaveCSS('opacity', '0');
  const start = await page.evaluate(() => { const li = document.querySelector('[data-scene="board"]')!; return li.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(li.querySelector('.v7-tile')!).top); });
  const run = await scene.locator('.v7-hold').evaluate(node => node.getBoundingClientRect().height);
  await page.evaluate(y => window.scrollTo(0, y), start + 10); await settle(page);
  await expect(scene).toHaveClass(/is-live/);
  await expect(scene.locator('.v7-drop b')).toHaveCSS('opacity', '1');
  await expect(scene.locator('.v7-drop i')).toHaveCSS('opacity', '0');
  const top = (await tile.boundingBox())!.y;
  for (const [share, name] of [[0.2, 'คัมบัง'], [0.45, 'ปฏิทิน'], [0.68, 'รายการ'], [0.92, 'ไทม์ไลน์'], [0.45, 'ปฏิทิน'], [0.1, 'คัมบัง']] as const) {
    await page.evaluate(y => window.scrollTo(0, y), start + run * share);
    await expect(scene.getByRole('button', { pressed: true })).toHaveText(name);
    expect(Math.abs((await tile.boundingBox())!.y - top), name).toBeLessThan(2); // it stays
    const foot = (await scene.locator('.v7-tile-foot').boundingBox())!;
    expect(foot.y + foot.height).toBeLessThanOrEqual(664); // with its buttons on the screen
  }
  await scene.getByRole('button', { name: 'รายการ' }).click();
  await expect(scene.locator('img.is-on')).toHaveAccessibleName('หน้าตารางงานแบบรายการบนมือถือ');
});

test('with motion on, a phone: the squirrel walks along the computer\'s window while the page scrolls and stops with it', async ({ page }) => {
  await open(page, 390, 844, true);
  const squirrel = page.locator('.v7-desk-sq');
  const to = (share: number) => page.evaluate(k => { const desk = document.querySelector('.v7-desk')!; window.scrollTo(0, desk.getBoundingClientRect().top + scrollY - innerHeight * k); }, share);
  await to(0.8); await settle(page);
  const from = (await squirrel.boundingBox())!.x;
  await to(0.6);
  await expect(squirrel).toHaveAttribute('data-act', 'walk');
  await settle(page);
  await expect(squirrel).not.toHaveAttribute('data-act', /./);
  await to(0.2); await settle(page);
  expect((await squirrel.boundingBox())!.x).toBeGreaterThan(from + 60);
});

test('with motion on, a computer: the light of the day stays behind its last scene once it has gone by', async ({ page }) => {
  await open(page, 1440, 900, true);
  // the day comes after the boards on a computer (2026-12-23): once it has gone by, the light of the day behind its last scene
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#cl-better')!.getBoundingClientRect().top + scrollY - innerHeight * 0.4));
  await expect(page.locator('.v7-stage-in')).toHaveAttribute('data-day', 'sunset');
});

test('with reduced motion nothing waits: no card in the air, no coins, the board\'s tile scrolls like the others', async ({ page }) => {
  await open(page, 390, 844);
  await expect(page.locator('.v7-drop, .v7-coins, .v7-hold').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('.v7-tile.is-held')).toHaveCSS('position', 'relative');
  await expect(page.locator('.is-behind')).toHaveCount(0);
  expect(await page.locator('.lc6-thread > *').evaluateAll(nodes => nodes.every(node => getComputedStyle(node).opacity === '1'))).toBe(true);
});

// แต่งบอร์ด (owner, 2026-12-22: "บอร์ดเป็นจุดขายหลักของหน้า landing ด้วย เลยอยากให้ส่วนนี้สวยที่สุด"): the app's own cover, to try.
const DRESSED = [['ห้องอัดเพลง', 'สตูดิโอของฉัน'], ['ดอยเช้าหมอก', 'ปี 2570'], ['โต๊ะริมทะเล', 'แผนงานของมิ้นท์ 2570'], ['คาเฟ่ริมทะเล', 'บอร์ดของมิ้นท์']] as const;
const shoot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
for (const [width, height] of [[1440, 900], [820, 1180], [390, 844], [320, 568]] as const) {
  test(`${width}×${height}: the board dressed eight ways, a press changes it, nothing covered or cut`, async ({ page }) => {
    await open(page, width, height);
    await shoot(page, `${width}-hero`);
    if (width < 744) { await bring(page, '.v7-desk', 0, true); await shoot(page, `${width}-desk`); }
    await bring(page, '.v7-dress'); await page.locator('.v7-dress-covers').waitFor();
    const stage = page.locator('.v7-dress-stage'), covers = page.locator('.v7-dress-covers button');
    await expect(covers).toHaveCount(8);
    await expect(stage).toHaveAccessibleName(/โต๊ะริมทะเล/);
    for (const [name, title] of DRESSED) {
      await covers.and(page.getByRole('button', { name: `ปก ${name}` })).click();
      await expect(covers.and(page.getByRole('button', { name: `ปก ${name}` }))).toHaveAttribute('aria-pressed', 'true');
      await expect(stage).toContainText(title);
      await expect(stage).toContainText('฿43,500');
      await expect(page.locator('.v7-dress-layer')).toHaveCount(1); // the cover before is gone once this one is open
      await bring(page, '.v7-dress'); await shoot(page, `${width}-${name}`);
      expect(await textOverlapIssues(page), name).toEqual([]);
      // the label and every pin whole on the stage
      const out = await stage.evaluate(node => { const box = node.getBoundingClientRect(); return [...node.querySelectorAll('.bc-label, .bc-pins li')].map(item => item.getBoundingClientRect()).filter(item => item.left < box.left - 1 || item.right > box.right + 1).length; });
      expect(out, name).toBe(0);
      const cut = await stage.evaluate(node => [...node.querySelectorAll('.bc-pins button span, .bc-pins li > p')].filter(item => item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 2).map(item => item.textContent));
      expect(cut, name).toEqual([]);
    }
    for (const box of await covers.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))) { expect(box.height).toBeGreaterThanOrEqual(width < 744 ? 34 : 44); expect(box.right).toBeLessThanOrEqual(width); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('with motion on, the covers go by by themselves until one is pressed, then that one stays', async ({ page }) => {
  await open(page, 390, 844, true);
  await bring(page, '.v7-dress'); await page.locator('.v7-dress-covers').waitFor(); await bring(page, '.v7-dress');
  const now = page.locator('.v7-dress-covers button[aria-pressed="true"]');
  await expect(now).toHaveAccessibleName('ปก โต๊ะริมทะเล');
  await expect(now).toHaveAccessibleName('ปก กรุงเทพยามเย็น', { timeout: 6000 });
  await page.getByRole('button', { name: 'ปก สมุดจดงาน' }).click();
  await page.waitForTimeout(260); await shoot(page, '390-turn');
  await page.waitForTimeout(4200);
  await expect(now).toHaveAccessibleName('ปก สมุดจดงาน');
  await expect(page.locator('.v7-dress-layer')).toHaveCount(1);
});

// The board templates by trade (owner, 2026-12-27: "หน้าเทมเพลตเอาไปไว้ใน landing page ... ไม่ว่าคุณจะเป็นงานไหน คุณสามารถเลือกตามแบบงานของคุณได้เลย").
for (const [width, height] of [[1440, 900], [1024, 768], [820, 1180], [390, 844], [320, 640]] as const) test(`${width}px: every trade has its board; the jobs move on, and a pressed trade stays`, async ({ page }) => {
  await open(page, width, height, true);
  const part = page.locator('#cl-templates'), trades = part.locator('.v9-trades button'), column = (at: number) => part.locator('.v9-jobs article').nth(at).evaluate(el => Math.round(el.getBoundingClientRect().x - el.closest('.v9-board')!.getBoundingClientRect().x));
  await expect(trades).toHaveCount(16);
  await bring(page, '#cl-templates .v9-window', 0, true);
  const start = await column(0);
  await expect.poll(() => column(0), { timeout: 6000 }).toBeGreaterThan(start + 100); // one status on
  await expect.poll(() => part.locator('.v9-window h3').textContent(), { timeout: 9000 }).not.toBe('งานอีเวนต์และสัมมนา'); // then the next trade
  await trades.filter({ hasText: 'วางแผนและจัดงานแต่งงาน' }).click();
  await expect(part.locator('.v9-window h3')).toHaveText('วางแผนและจัดงานแต่งงาน');
  await expect(trades.filter({ hasText: 'วางแผนและจัดงานแต่งงาน' })).toHaveAttribute('aria-pressed', 'true');
  await expect(trades.filter({ hasText: 'วางแผนและจัดงานแต่งงาน' })).toBeInViewport({ ratio: 0.95 });
  await page.waitForTimeout(6500);
  await expect(part.locator('.v9-window h3')).toHaveText('วางแผนและจัดงานแต่งงาน');
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('with reduced motion the trades wait to be pressed and nothing moves', async ({ page }) => {
  await open(page, 1440, 900);
  const part = page.locator('#cl-templates'), at = () => part.locator('.v9-jobs article').first().evaluate(el => Math.round(el.getBoundingClientRect().x));
  await bring(page, '#cl-templates .v9-window', 0, true);
  const start = await at();
  await page.waitForTimeout(6500);
  expect(await at()).toBe(start);
  await expect(part.locator('.v9-window h3')).toHaveText('งานอีเวนต์และสัมมนา');
  await part.getByRole('button', { name: 'นายหน้าอสังหาริมทรัพย์' }).click();
  await expect(part.locator('.v9-window h3')).toHaveText('นายหน้าอสังหาริมทรัพย์');
});
