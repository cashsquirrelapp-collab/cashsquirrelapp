import test from 'node:test';
import { statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { HttpError } from '../backend/src/http/guard';
import { lineAssistantAnswer } from '../backend/src/ai/lineBridge';
import type { AssistantDb, handleMessage } from '../backend/src/ai/service';
import { buildLineFeatureShortcut, isLineFeatureShortcut } from '../backend/src/services/lineFeatureShortcuts';
import { LINE_PLAN_CARD_FOLDER, LINE_PLAN_CARD_IMAGES } from '../backend/src/services/linePlanCardImages';
import { buildLineProPoster, buildLineUpgradeCard, buildLineUpgradeMessages, PLAN_OUTFIT_RATIO, planCardFacts, planCardWords, POSTER_ON, PRO_POSTER, UPGRADE_EVERY_MS, UPGRADE_USED_DAYS, upgradeDecision } from '../backend/src/services/lineUpgrade';
import { PRO_CHECKOUT_OPEN } from '../shared/proPricing';
import type { UserRow } from '../backend/src/services/lineAssistant';
import { safeLineDestination } from '../shared/lineDestination';
import { FIRST_WEEK_MS, inFirstWeek } from '../shared/firstWeek';

// Plus and Pro in LINE (owner, 2026-11-16: "เอาโฆษณาแบบพวกการเติมโปรเนี่ยลงในไลน์ด้วยนะ ... ให้มันสมัครง่ายมากขึ้น"; chose
// "ตอนโทเคนหมด + ในเมนู"). One card, a button per plan into the plans page in LINE; only in replies, at most weekly under answers.

process.env.APP_URL = 'https://krarok.com';
process.env.LIFF_ID = '1234567890-abcdEFGH';
const A = '77777777-7777-4777-8777-777777777777';
const NOW = new Date('2026-11-20T05:00:00Z');
const env = { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'g' };

const json = (message: unknown) => JSON.stringify(message);
const buttons = (message: unknown) => [...json(message).matchAll(/"label":"((?:สมัคร|ดูแพ็กเกจ)[^"]*)","uri":"([^"]+)"/g)].map(m => [m[1], decodeURIComponent(m[2])]);

test('the cards (owner, 2026-12-14: tidy, a few special things, the price told well): who, name and squirrel; one special box; four rows; the price panel', () => {
  // LINE's own words: what goes out when the pictures no longer say the same (below).
  const card = buildLineUpgradeCard('menu', NOW, { pictures: false });
  assert.equal((card as { type: string }).type, 'flex');
  // Three cards side by side, Pro first.
  const bubbles = (card as unknown as { contents: { type: string; contents: { size: string; body: unknown }[] } }).contents;
  assert.equal(bubbles.type, 'carousel');
  assert.deepEqual(bubbles.contents.map(bubble => (json(bubble).match(/"text":"(Pro|Plus|Free)"/) || [])[1]), ['Pro', 'Plus', 'Free']);
  assert.ok(bubbles.contents.every(bubble => bubble.size === 'mega'));
  const value = (bubble: unknown, label: string) => (json(bubble).match(new RegExp(`"text":"${label}"[^}]*\\},\\{"type":"text","text":"([^"]+)"`)) || [])[1];
  for (const [index, plan] of ['pro', 'plus', 'free'].entries()) {
    const text = json(bubbles.contents[index]);
    // The plan's colour, เลขากระรอก in its outfit (the app's own pictures, never redrawn).
    // Design B (owner, 2026-12-16): a flat member card in the plan's colour, no gradient, no icons.
    assert.doesNotMatch(text, /Gradient/, plan);
    assert.match(text, /"text":"Krarok Member"/, plan);
    assert.match(text, new RegExp(`"backgroundColor":"${{ pro: '#141110', plus: '#C24A16', free: '#F3ECE4' }[plan]}"`), plan);
    assert.ok(text.includes(`"url":"https://krarok.com/plans/squirrel-${plan}-v2.png"`), plan);
    assert.ok(text.includes(`"aspectRatio":"${PLAN_OUTFIT_RATIO}"`), plan);
    const size = statSync(new URL(`../frontend/public/plans/squirrel-${plan}-v2.png`, import.meta.url)).size;
    assert.ok(size > 10_000 && size < 1_000_000, plan);
    // Only four rows, the same on every card, so they compare; no long tick list any more.
    for (const label of ['ตั้งเตือนใน LINE', 'อ่านบิลและสลิป', 'ออกเอกสารให้ลูกค้า', 'คลังเก็บเอกสาร']) assert.ok(text.includes(`"text":"${label}"`), `${plan}: ${label}`);
    assert.doesNotMatch(text, /"text":"[✓✕]"/, plan);
    assert.doesNotMatch(text, /ย้ายบัญชีเก่าจาก Excel/, plan);
  }
  assert.deepEqual(bubbles.contents.map(bubble => value(bubble, 'ตั้งเตือนใน LINE')), ['ไม่จำกัด', '20 ครั้ง/เดือน', '5 ครั้ง/เดือน']);
  assert.deepEqual(bubbles.contents.map(bubble => value(bubble, 'อ่านบิลและสลิป')), ['ไม่จำกัด', '50 ใบ/เดือน', '10 ใบ/เดือน']);
  assert.deepEqual(bubbles.contents.map(bubble => value(bubble, 'คลังเก็บเอกสาร')), ['5 GB', '1 GB', '100 MB']);
  // One box with what is special about each plan.
  assert.match(json(bubbles.contents[0]), /"text":"เลขาดูแลครบ ไม่ต้องนับโควต้า"/);
  assert.match(json(bubbles.contents[0]), /ผู้ช่วยภาษี/);
  assert.match(json(bubbles.contents[1]), /"text":"เลขาทักทุกเช้า 8 โมง"/);
  assert.match(json(bubbles.contents[1]), /ข้อความตามเงินลูกค้า/);
  assert.match(json(bubbles.contents[2]), /"text":"จดเงินใน LINE ได้ไม่จำกัด"/);
  assert.match(json(bubbles.contents[0]), /"text":"แนะนำ"/);
  assert.match(json(bubbles.contents[1]), /"text":"ยอดนิยม"/);
  assert.match(json(bubbles.contents[2]), /"text":"เริ่มต้น"/);
  // Never tokens, never ทวง, never นำเข้า.
  assert.doesNotMatch(json(card), /โทเคน|ทวง|นำเข้า/);
  assert.match(json(card), /ราคายังไม่รวมค่าธรรมเนียมชำระเงิน/);
  // The price told well: the month (the smallest figure) with what it comes to a day, the year as what it comes to a month;
  // nothing crossed out unless the month is really on sale.
  assert.match(json(bubbles.contents[0]), /"text":"฿169"/);
  assert.match(json(bubbles.contents[0]), /"text":"\/เดือน"/);
  assert.match(json(bubbles.contents[0]), /"text":"ตกวันละไม่ถึง ฿6"/);
  assert.match(json(bubbles.contents[1]), /"text":"฿99"/);
  assert.match(json(bubbles.contents[1]), /"text":"ตกวันละไม่ถึง ฿4"/);
  assert.doesNotMatch(json(card), /line-through/);
  assert.match(json(bubbles.contents[2]), /"text":"฿0"/);
  if (PRO_CHECKOUT_OPEN.year) {
    assert.match(json(bubbles.contents[0]), /"text":"จ่ายรายปี เดือนละไม่ถึง ฿125 · ประหยัด ฿694"/);
    assert.match(json(bubbles.contents[1]), /"text":"จ่ายรายปี เดือนละไม่ถึง ฿75 · ประหยัด ฿442"/);
  }
  const link = (label: string) => buttons(card).find(([name]) => name === label)?.[1].replace(/^https:\/\/liff\.line\.me\/[^?]+\?openPath=/, '');
  assert.equal(link('สมัคร Pro'), '/plans?tier=pro&from=line');
  assert.equal(link('สมัคร Plus'), '/plans?tier=plus&from=line');
  // The top opens the same page as its button.
  const topLink = (json(bubbles.contents[0]).match(/"action":\{"type":"uri","label":"สมัคร Pro[^"]*","uri":"([^"]+)"\}/) || [])[1] ?? '';
  assert.match(decodeURIComponent(topLink), /openPath=\/plans\?tier=pro&from=line$/);
  // The plans page is a LINE destination, with only plus or pro kept.
  assert.equal(safeLineDestination('/plans?tier=plus'), '/plans?tier=plus&from=line');
  assert.equal(safeLineDestination('/plans?tier=gold'), '/plans?from=line');
});

// Owner, 2026-12-14: "อยากได้ฟอนต์ของเรา ... เรียบหรูมากกว่า". LINE writes words in the phone's font, so each card is a picture
// in the CI typeface (scripts/render-line-plan-cards.mts) made from exactly the words above.
test('the cards are pictures in our typeface, saying today\'s prices and limits; the whole picture opens the plans page', () => {
  const now = new Date();
  const facts = planCardFacts(now);
  for (const fact of facts) {
    const picture = LINE_PLAN_CARD_IMAGES[fact.tier];
    // Fails when a price, limit or word changed: run scripts/render-line-plan-cards.mts (LINE's words go out meanwhile).
    assert.equal(picture.words, planCardWords(fact), `${fact.tier}: the picture is stale, run npx tsx scripts/render-line-plan-cards.mts`);
    const size = statSync(new URL(`../frontend/public${LINE_PLAN_CARD_FOLDER}/${picture.file}`, import.meta.url)).size;
    assert.ok(size > 20_000 && size < 1_000_000, fact.tier);
    assert.ok(picture.width === 900 && picture.height <= picture.width * 3, fact.tier);
  }
  // Every card as tall as the others, so they line up.
  assert.equal(new Set(Object.values(LINE_PLAN_CARD_IMAGES).map(picture => picture.height)).size, 1);
  const card = buildLineUpgradeCard('menu', now);
  const bubbles = (card as unknown as { contents: { contents: { size: string; hero: { url: string; aspectRatio: string; action: { uri: string } }; body?: unknown }[] } }).contents.contents;
  assert.deepEqual(bubbles.map(bubble => bubble.hero.url), facts.map(fact => `https://krarok.com${LINE_PLAN_CARD_FOLDER}/${LINE_PLAN_CARD_IMAGES[fact.tier].file}`));
  assert.ok(bubbles.every(bubble => bubble.size === 'mega' && !bubble.body));
  assert.deepEqual(bubbles.map(bubble => decodeURIComponent(bubble.hero.action.uri).replace(/^https:\/\/liff\.line\.me\/[^?]+\?openPath=/, '')),
    ['/plans?tier=pro&from=line', '/plans?tier=plus&from=line', '/plans?from=line']);
  assert.equal(bubbles[0].hero.aspectRatio, `900:${LINE_PLAN_CARD_IMAGES.pro.height}`);
  // The words still reach the chat list and notifications.
  assert.match((card as { altText: string }).altText, /Plus ฿99\/เดือน หรือ Pro ฿169\/เดือน/);
  // A picture that says something else is never sent: LINE's own words go instead.
  const stale = buildLineUpgradeCard('menu', new Date('2026-11-01T05:00:00Z'));
  if (planCardWords(planCardFacts(new Date('2026-11-01T05:00:00Z'))[0]) !== LINE_PLAN_CARD_IMAGES.pro.words) {
    assert.match(json(stale), /"text":"ตั้งเตือนใน LINE"/);
  }
});

test('typing แพ็กเกจ (or pressing it in เมนูเพิ่มเติม) shows the card; เมนูเพิ่มเติม has the button', () => {
  for (const word of ['แพ็กเกจ', 'สมัคร Pro', 'สมัครPlus', 'อัปเกรด', 'สมัครสมาชิก']) {
    assert.equal(isLineFeatureShortcut(word), true, word);
    assert.match(json(buildLineFeatureShortcut(word, [], NOW)), /สมัคร Plus/, word);
  }
  assert.match(json(buildLineFeatureShortcut('เมนูเพิ่มเติม', [], NOW)), /"label":"แพ็กเกจ","text":"ดูแพ็กเกจ"/);
});

test('asked in a sentence ("การ์ดแพ็กเกจ", "แพ็กเกจมีอะไรบ้าง", "Pro ราคาเท่าไหร่") the cards come too; records, other packages and own-plan questions go on to เลขา', () => {
  for (const word of ['การ์ดแพ็กเกจ', 'ขอการ์ดแพ็กเกจหน่อยครับ', 'แพ็กเกจมีอะไรบ้าง', 'มีแพ็คเกจอะไรบ้าง', 'แพ็กเกจราคาเท่าไหร่', 'ราคา', 'ดูราคา',
    'Pro', 'โปร', 'pro ราคาเท่าไหร่', 'โปรกับพลัสต่างกันยังไง', 'แพ็กเกจทั้งหมด', 'เมนูแพ็กเกจ', 'อยากได้ Pro']) {
    assert.equal(isLineFeatureShortcut(word), true, word);
    assert.match(json(buildLineFeatureShortcut(word, [], NOW)), /สมัคร Plus/, word);
  }
  for (const word of ['ค่าแพ็กเกจเน็ต 599', 'ค่าแพ็คเกจมือถือ', 'แพ็กเกจถ่ายรูปรับปริญญา', 'โปรโมชั่น', 'โปรเจกต์ลูกค้าเอ', 'โปรแกรมนี้ใช้ยังไง',
    'งานโปรดักชั่นเอ', 'Pro ของฉันหมดเมื่อไหร่', 'ยกเลิกแพ็กเกจ', 'ตอนนี้ใช้แพ็กเกจอะไรอยู่', 'สมัคร', 'approve']) {
    assert.equal(isLineFeatureShortcut(word), false, word);
  }
});

const reply = { text: 'สรุปเดือนนี้ รายรับ 12,000 บาท', cards: [], route: 'chat', tokens: 3, tokensLeft: 80, trialLeft: null };
function answer(plan: 'trial' | 'pro' | 'lapsed', opts: { due?: boolean; left?: number; fail?: Error } = {}) {
  const marked: string[] = [];
  const run = (async () => { if (opts.fail) throw opts.fail; return { ...reply, tokensLeft: opts.left ?? 80 }; }) as unknown as typeof handleMessage;
  return lineAssistantAnswer({ user_id: A } as UserRow, 'สรุปเดือนนี้', [], {
    env, db: {} as AssistantDb, now: NOW, run,
    plan: async () => ({ plan, email: null, ...(plan === 'trial' ? { tokens: 100, free: true } : {}) }) as never,
    rateLimit: async () => undefined, consented: async () => true,
    upgradeDue: async () => opts.due ?? false, markUpgrade: async () => { marked.push('shown'); },
  }).then(result => ({ result: result!, marked }));
}

test('under an answer: once a week for an account without a paid plan; never for a paid plan', async () => {
  const weekly = await answer('trial', { due: true });
  assert.match(json(weekly.result.messages.at(-1)), /"altText":"ใช้เลขาได้มากขึ้นกับ Plus และ Pro/);
  assert.deepEqual(weekly.marked, ['shown']);
  const notDue = await answer('trial', { due: false });
  assert.doesNotMatch(json(notDue.result.messages), /สมัคร Plus/);
  assert.deepEqual(notDue.marked, []);
  const paid = await answer('pro', { due: true });
  assert.doesNotMatch(json(paid.result.messages), /สมัคร Plus/, 'Plus and Pro members never get it');
  assert.ok(UPGRADE_EVERY_MS === 7 * 86_400_000);
});

// Owner, 2026-12-08: "อย่าเพิ่งไปแนะนำโปรช่วงแรก ... จะแนะนำโปรก็ต่อเมื่อแบบใช้ไปในระยะหนึ่งหรือเขาใช้บ่อยหรือใกล้แบบถึงลิมิตแล้ว".
// Owner, 2026-12-27: "ใช้ไป 4-5 วันแล้วค่อยแนะนำดีกว่า ... เพิ่งบันทึกรายการแรกเอง ... ให้เขาใช้ไว้สักอาทิตย์หนึ่งก่อน".
test('no plans card in the first week, and only after four days of real use; then once a week', () => {
  const day = 86_400_000;
  const at = (offset: number) => new Date(NOW.getTime() + offset);
  // Just signed up and chatting: nothing, and the first chat and the day are kept.
  const first = upgradeDecision(null, NOW);
  assert.equal(first.due, false);
  assert.deepEqual(first.keep, { lineUseSince: NOW.toISOString(), lineUseDays: ['2026-11-20'] });
  // The same day again: nothing to write.
  assert.deepEqual(upgradeDecision({ since: NOW.toISOString(), days: ['2026-11-20'] }, at(3_600_000)), { due: false, keep: null });
  // Every day of the first week, however much it is used: still nothing.
  const daily = Array.from({ length: 7 }, (_, index) => `2026-11-${20 + index}`);
  for (let n = 1; n < 7; n += 1) assert.equal(upgradeDecision({ since: NOW.toISOString(), days: daily.slice(0, n) }, at(n * day)).due, false, `day ${n + 1}`);
  // The week is over and เลขา was used on four days, today with them: the card, then once a week.
  assert.equal(UPGRADE_USED_DAYS, 4);
  assert.equal(FIRST_WEEK_MS, 7 * day);
  const three = ['2026-11-20', '2026-11-21', '2026-11-23'];
  const ready = upgradeDecision({ since: NOW.toISOString(), days: three }, at(7 * day));
  assert.equal(ready.due, true);
  assert.deepEqual(ready.keep, { lineUseDays: [...three, '2026-11-27'] });
  assert.equal(upgradeDecision({ since: NOW.toISOString(), days: three, shownAt: at(7 * day).toISOString() }, at(9 * day)).due, false);
  assert.equal(upgradeDecision({ since: NOW.toISOString(), days: three, shownAt: at(7 * day).toISOString() }, at(7 * day + UPGRADE_EVERY_MS)).due, true);
  // Back after a long while with one day of use: not at the second hello.
  assert.equal(upgradeDecision({ since: NOW.toISOString(), days: ['2026-11-20'] }, at(30 * day)).due, false);
  // One shown the card on its first day under the old rule waits out the week and the days of use too.
  assert.equal(upgradeDecision({ shownAt: NOW.toISOString(), since: NOW.toISOString(), days: ['2026-11-20'] }, at(8 * day)).due, false);
  // Only the last ten days are kept.
  const many = Array.from({ length: 10 }, (_, index) => `2026-11-${String(index + 1).padStart(2, '0')}`);
  const long = upgradeDecision({ since: at(-30 * day).toISOString(), days: many }, NOW);
  assert.equal(long.due, true);
  assert.deepEqual(long.keep?.lineUseDays, [...many.slice(1), '2026-11-20']);
});

test('the first week: seven days from the start; an account with no date is not a newcomer', () => {
  const start = '2026-12-27T03:00:00Z', from = Date.parse(start), day = 86_400_000;
  for (const [offset, expected] of [[0, true], [day, true], [7 * day - 1, true], [7 * day, false], [90 * day, false]] as const) assert.equal(inFirstWeek(start, from + offset), expected, String(offset / day));
  for (const none of [null, undefined, '', 'not a date']) assert.equal(inFirstWeek(none, from), false, String(none));
});

test('the hidden allowance running low brings nothing by itself: the bridge asks only whether the card is due', async () => {
  const asked: unknown[][] = [];
  for (const left of [80, 5, 0]) {
    const result = await lineAssistantAnswer({ user_id: A } as UserRow, 'สรุปเดือนนี้', [], {
      env, db: {} as AssistantDb, now: NOW, run: (async () => ({ ...reply, tokensLeft: left })) as unknown as typeof handleMessage,
      plan: async () => ({ plan: 'trial', email: null, tokens: 100, free: true, fresh: true }) as never,
      rateLimit: async () => undefined, consented: async () => true,
      upgradeDue: async (...args: unknown[]) => { asked.push(args); return false; }, markUpgrade: async () => undefined,
    });
    assert.doesNotMatch(json(result!.messages), /สมัคร Plus|สมัคร Pro/, `${left} left`);
  }
  assert.deepEqual(asked, [[A, NOW], [A, NOW], [A, NOW]]);
});

test('out of tokens: the message, then the card for an account without a paid plan; a paid plan gets the message only', async () => {
  const out = new HttpError(402, 'โทเคนเลขาของรอบนี้ใช้ครบแล้ว อัปเกรดเป็น Pro เพื่อใช้เลขากระรอกต่อ', 'ai_tokens_used');
  const free = await answer('trial', { fail: out });
  // The old Pro poster is off since the new cards (owner, 2026-12-05).
  const withPoster = POSTER_ON ? 1 : 0;
  assert.equal(free.result.messages.length, 2 + withPoster, 'the message, (the Pro poster,) the plans');
  assert.match(json(free.result.messages[0]), /ใช้ครบแล้ว/);
  if (withPoster) assert.match(json(free.result.messages[1]), /pro-kv-v1\.jpg/);
  assert.match(json(free.result.messages.at(-1)), /"altText":"เดือนนี้ใช้เลขาครบสิทธิ์แล้ว/);
  assert.match(json(free.result.messages.at(-1)), /สมัคร Pro/);
  const lapsed = await answer('lapsed', { fail: out });
  assert.equal(lapsed.result.messages.length, 2 + withPoster);
  const paid = await answer('pro', { fail: out });
  assert.equal(paid.result.messages.length, 1);
});

test('the Pro poster: the app\'s own invitation as one picture, tapped (or its button) into the plans page with Pro chosen', () => {
  const poster = buildLineProPoster(NOW) as unknown as { altText: string; contents: { size: string; hero: { url: string; aspectRatio: string; action: { uri: string } }; footer: unknown } };
  assert.ok(poster);
  assert.equal(poster.contents.size, 'mega');
  assert.match(poster.contents.hero.url, /^https:\/\/krarok\.com\/line\/pro-kv-v1\.jpg$/);
  assert.equal(poster.contents.hero.aspectRatio, PRO_POSTER.ratio);
  assert.match(decodeURIComponent(poster.contents.hero.action.uri), /openPath=\/plans\?tier=pro&from=line/);
  assert.match(json(poster.contents.footer), /"label":"สมัคร Pro ฿169\/เดือน"/);
  assert.match(json(poster.contents.footer), /ราคายังไม่รวมค่าธรรมเนียมชำระเงิน/);
  assert.match(poster.altText, /วันละไม่ถึง ฿6/);
  // The picture says ฿169: at another price (the ฿159 sale before 16 Nov 2569 03:00) it is not sent, the plans come alone.
  assert.equal(buildLineProPoster(new Date('2026-11-15T19:00:00Z')), null);
  assert.equal(buildLineUpgradeMessages('menu', new Date('2026-11-15T19:00:00Z')).length, 1);
  // First the poster, then the plans, while the poster is on; off since 2026-12-05, the cards come alone.
  assert.deepEqual(buildLineUpgradeMessages('menu', NOW).map(message => (json(message).includes('pro-kv-v1') ? 'poster' : 'plans')), POSTER_ON ? ['poster', 'plans'] : ['plans']);
  assert.equal(buildLineUpgradeMessages('weekly', NOW, 1).length, 1);
  // The picture is in the app's public files, under LINE's 10 MB.
  assert.ok(statSync(new URL('../frontend/public/line/pro-kv-v1.jpg', import.meta.url)).size < 1_000_000);
});

// Owner, 2026-11-18: "กูยังพิมพ์ไม่เจอเลย": only แพ็กเกจ spelt with ก brought the plans; most people type it otherwise.
test('the plans come however the request is spelt; a sentence about something else still goes to เลขา', () => {
  for (const text of ['แพ็คเกจ', 'แพคเกจ', 'แพ็คเก็จ', 'แพกเกจ', 'Package', 'ดูแพ็คเกจ', 'ขอดูแพ็คเกจหน่อยครับ', 'สมัครโปร', 'สมัคร Plus', 'แพ็กเกจ Pro', 'แพ็คเกจโปร', 'อัปเกรดเป็นโปร', 'ราคาแพ็คเกจ']) {
    assert.equal(isLineFeatureShortcut(text), true, text);
    assert.ok(buildLineFeatureShortcut(text, [], new Date('2026-11-18T03:00:00Z')), text);
  }
  for (const text of ['โปรเจกต์', 'แพ็คเกจนี้ดีไหม', 'บันทึกค่าแพ็คเกจเน็ต 500', 'ค่าแพ็คเกจมือถือ 399']) {
    assert.equal(isLineFeatureShortcut(text), false, text);
  }
});

// Owner, 2026-11-18, a screenshot: "มันขึ้นแบบนี้แทน": asked in words only เลขา understood, the answer came with two
// "อัปเกรด Pro · เปิดหน้าในแอป" link cards and no plan cards.
test('เลขา\'s link to the plans page comes in LINE as the Pro poster and the plan cards, once, under its answer', async () => {
  const plansLink = { kind: 'navigation', label: 'อัปเกรด Pro', path: '/plans', autoOpen: false };
  for (const plan of ['pro', 'trial'] as const) {
    const run = (async () => ({ ...reply, text: 'Pro ตอนนี้เปิดขายเฉพาะรายเดือนครับ', cards: [plansLink, { ...plansLink }] })) as unknown as typeof handleMessage;
    const result = await lineAssistantAnswer({ user_id: A } as UserRow, 'การ์ดแพ็กเกจที่เราทำไว้ ส่งมาให้ดูหน่อยสิ', [], {
      env, db: {} as AssistantDb, now: NOW, run,
      plan: async () => ({ plan, email: null, ...(plan === 'trial' ? { tokens: 100, free: true } : {}) }) as never,
      rateLimit: async () => undefined, consented: async () => true, upgradeDue: async () => true, markUpgrade: async () => undefined,
    });
    const kinds = result!.messages.map(message => (json(message).includes('pro-kv-v1') ? 'poster' : /สมัคร Plus/.test(json(message)) ? 'plans' : message.type));
    assert.deepEqual(kinds, POSTER_ON ? ['text', 'poster', 'plans'] : ['text', 'plans'], plan);
    assert.doesNotMatch(json(result!.messages), /เปิดหน้าในแอป/, plan);
  }
});

// Owner, 2026-12-04: "เวลาส่งเกินกำหนด ... แนะนำให้เติมโปรหรือเติมพลัสเลยในแชท ... แล้วก็แชทไลน์ด้วย".
test('past the month\'s bills, LINE answers with the plan cards under the refusal', async () => {
  const upgrade = { kind: 'upgrade', what: 'bills', tiers: ['plus', 'pro'] };
  const run = (async () => ({ ...reply, text: 'เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ 10 ใบแล้ว', cards: [upgrade] })) as unknown as typeof handleMessage;
  const result = await lineAssistantAnswer({ user_id: A } as UserRow, 'บิลนี้', [], {
    env, db: {} as AssistantDb, now: NOW, run,
    plan: async () => ({ plan: 'trial', email: null, tokens: 100, free: true }) as never,
    rateLimit: async () => undefined, consented: async () => true, upgradeDue: async () => true, markUpgrade: async () => undefined,
  });
  const kinds = result!.messages.map(message => (json(message).includes('pro-kv-v1') ? 'poster' : /สมัคร Plus/.test(json(message)) ? 'plans' : message.type));
  assert.equal(kinds[0], 'text');
  assert.ok(kinds.includes('plans'));
});
