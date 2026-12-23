import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { BOARD_COVERS, BOARD_DRAWN_ONCE, BOARD_PINS_MAX, boardFigures, boardLookOf, editLook, goalPercent, hasCover, lookFiles, newPinId, ownCover, BOARD_PIN_ID } from '../shared/boardLook.ts';
import { validateChanges } from '../shared/validation.ts';
import type { Job } from '../shared/types.ts';
import { washPixel } from '../frontend/src/features/calendar/boardWash.ts';

// Owner, 2026-12-22: "ให้ผู้ใช้แต่งบอร์ดของตัวเองได้ เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน".
const FILE = '22222222-2222-4222-8222-222222222222', OTHER = '33333333-3333-4333-8333-333333333333';
const FULL = { cover: 'seadesk', picture: FILE, focus: 30, title: 'งานของฉัน', line: 'รับแต่งานที่อยากทำ', hideMoney: true, paper: 'dots', pins: [{ id: 'pin-aaaa', file: OTHER, text: 'กล้อง' }, { id: 'pin-bbbb', text: 'ส่งก่อนห้าโมง', tone: 2 }] } as const;

/** What the server says to settings holding this look. */
const taken = (boardLook: unknown) => {
  try { validateChanges([{ table: 'cashflow_documents', id: 'settings', op: 'set', version: 1, data: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 20, ...(boardLook === undefined ? {} : { boardLook }) } }]); return true; } catch { return false; }
};

test('nothing chosen is nothing shown and nothing kept', () => {
  for (const saved of [undefined, null, {}, { boardLook: null }, { boardLook: 'x' }, { boardLook: { pins: 'x', cover: 'castle', paper: 'gold', title: '   ' } }]) assert.deepEqual(boardLookOf(saved as never), {});
  assert.equal(hasCover({}), false);
  assert.equal(hasCover({ paper: 'dots' }), false, 'a paper alone puts nothing over the board');
  assert.equal(editLook({ title: 'งาน' }, { title: undefined }), undefined);
  assert.equal(editLook({}, { paper: 'plain' }), undefined);
});

test('a whole look comes back as it was saved, and the server takes it', () => {
  assert.deepEqual(boardLookOf({ boardLook: FULL }), FULL);
  assert.deepEqual(lookFiles(FULL as never), [FILE, OTHER]);
  assert.equal(taken(FULL), true);
  assert.equal(taken(undefined), true);
  for (const wrong of [{ cover: 'castle' }, { title: '' }, { pins: [{ id: 'pin-aaaa' }] }, { picture: 'https://example.com/a.jpg' }, { pins: Array.from({ length: BOARD_PINS_MAX + 1 }, () => ({ id: newPinId(), text: 'ก' })) }, { extra: 1 }])
    assert.equal(taken(wrong), false, JSON.stringify(wrong));
  for (const cover of BOARD_COVERS) assert.equal(taken({ cover }), true);
});

test('the person\'s own picture is shown while none of the app\'s covers is chosen, and stays theirs when one is', () => {
  assert.equal(ownCover({ picture: FILE }), FILE);
  assert.equal(ownCover({ picture: FILE, cover: 'peaks' }), undefined);
  assert.equal(ownCover(editLook({ picture: FILE, cover: 'peaks' }, { cover: undefined })!), FILE);
});

test('pins: at most eight, no empty ones, no id twice; an id is always one the server takes', () => {
  const many = Array.from({ length: 12 }, (_, at) => ({ id: `pin-a${100 + at}`, text: `คำที่ ${at}` }));
  assert.equal(boardLookOf({ boardLook: { pins: many } }).pins!.length, BOARD_PINS_MAX);
  assert.deepEqual(boardLookOf({ boardLook: { pins: [{ id: 'pin-aaaa', text: ' ' }, { id: 'pin-aaaa', text: 'ก' }, { id: 'pin-aaaa', text: 'ข' }, null] } }).pins, [{ id: 'pin-aaaa', text: 'ก' }]);
  for (let count = 0; count < 200; count++) assert.match(newPinId(), BOARD_PIN_ID);
});

test('the cover\'s figures: money in this month, money to come, work not delivered', () => {
  const job = (over: object) => ({ id: 'j', name: 'งาน', value: 5000, received: 0, pending: 5000, client: '', type: '', status: 'pending', paymentStatus: 'unpaid', creditTerm: 7, note: '', postDate: '2026-12-10', payDate: '2026-12-20', isPosted: false, ...over }) as unknown as Job;
  const figures = boardFigures([job({}), job({ isPosted: true, received: 5000, pending: 0, paymentStatus: 'paid', status: 'done', receivedDate: '2026-12-02', payDate: '2026-12-02' }), job({ isPosted: true, value: 7000, pending: 7000 })], '2026-12');
  assert.deepEqual(figures, { received: 5000, owed: 12000, open: 1 });
});

test('a goal is shown only to who set one: kept in whole baht, taken by the server, and never read from what every account starts with', () => {
  assert.deepEqual(boardLookOf({ boardLook: { goal: 40000 } }), { goal: 40000 });
  assert.deepEqual(boardLookOf({ monthlyRevenueGoal: 35000 } as never), {});
  for (const wrong of [0, -5, NaN, Infinity, '40000', null, 1e12]) assert.deepEqual(boardLookOf({ boardLook: { goal: wrong } }), {}, String(wrong));
  assert.equal(taken({ goal: 40000 }), true);
  for (const wrong of [0, -5, 1.5, '40000', 1e12]) assert.equal(taken({ goal: wrong }), false, String(wrong));
  assert.equal(hasCover({ goal: 40000 }), true);
  assert.equal(hasCover({ goal: 40000, hideMoney: true }), false, 'with the money left out there is nothing to show');
  assert.equal(editLook({ goal: 40000 }, { goal: undefined }), undefined);
});

test('the share of the goal is a whole percent, and 100 is said only when it is reached', () => {
  assert.equal(goalPercent(30000, 40000), 75);
  assert.equal(goalPercent(39999.99, 40000), 99);
  assert.equal(goalPercent(40000, 40000), 100);
  assert.equal(goalPercent(46000, 40000), 115);
  assert.equal(goalPercent(0, 40000), 0);
  for (let share = 1; share <= 100; share++) assert.equal(goalPercent(share * 333.33, 33333), share, String(share));
});

test('every photograph is there in its three sizes, its phone cut and the small one to choose it by, and no cover has another\'s id', () => {
  for (const id of BOARD_COVERS) for (const size of ['', '-1100', '-440', '-tall', '-thumb']) assert.ok(existsSync(`frontend/public/board-covers/${id}${size}.webp`), `${id}${size}`);
  assert.equal(new Set(BOARD_COVERS).size, BOARD_COVERS.length);
  assert.equal(readdirSync('frontend/public/board-covers').length, BOARD_COVERS.length * 5, 'no picture left behind that no cover shows');
});

// Owner, 2026-12-22: "เอารูปที่มึงทำออกให้หมด". A board dressed with one of the drawings before that day keeps a cover.
test('a drawing chosen before is the photograph nearest to it, and an older open page may still save it', () => {
  for (const [drawn, photo] of Object.entries(BOARD_DRAWN_ONCE)) {
    assert.ok(!(BOARD_COVERS as readonly string[]).includes(drawn), drawn);
    assert.equal(boardLookOf({ boardLook: { cover: drawn } } as never).cover, photo);
    assert.equal(taken({ cover: drawn }), true);
  }
});

// Owner, same day: "เอา eyeshadow ตรง text ออก ... ปรับให้มันเป็นมูดโทนเดียวกัน". The words stand on the picture's own colours with nothing behind them.
test('whatever the picture, the ground made of it is pale in the light and deep in the dark, so the words on it are read', () => {
  const lum = (c: number[]) => { const [r, g, b] = c.map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const against = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  for (let r = 0; r <= 255; r += 51) for (let g = 0; g <= 255; g += 51) for (let b = 0; b <= 255; b += 51) {
    const light = washPixel(r, g, b, 'light'), dark = washPixel(r, g, b, 'dark');
    for (const part of [...light, ...dark]) assert.ok(part >= 0 && part <= 255 && Number.isInteger(part));
    assert.ok(against(light, [28, 25, 23]) >= 9, `light ${r},${g},${b}`);
    assert.ok(against(dark, [245, 242, 238]) >= 9, `dark ${r},${g},${b}`);
  }
  // The hue is the picture's: a blue stays blue, a red stays red, a grey stays grey.
  const [r, , b] = washPixel(20, 60, 200, 'light'); assert.ok(b > r + 10);
  const red = washPixel(200, 40, 30, 'light'); assert.ok(red[0] > red[2] + 10);
  assert.equal(new Set(washPixel(120, 120, 120, 'dark')).size, 1);
});
