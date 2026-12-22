import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { BOARD_COVERS, BOARD_DRAWN, BOARD_PHOTOS, BOARD_PINS_MAX, boardFigures, boardLookOf, editLook, hasCover, lookFiles, newPinId, ownCover, BOARD_PIN_ID } from '../shared/boardLook.ts';
import { validateChanges } from '../shared/validation.ts';
import type { Job } from '../shared/types.ts';

// Owner, 2026-12-22: "ให้ผู้ใช้แต่งบอร์ดของตัวเองได้ เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน".
const FILE = '22222222-2222-4222-8222-222222222222', OTHER = '33333333-3333-4333-8333-333333333333';
const FULL = { cover: 'desk', picture: FILE, focus: 30, title: 'งานของฉัน', line: 'รับแต่งานที่อยากทำ', hideMoney: true, paper: 'dots', pins: [{ id: 'pin-aaaa', file: OTHER, text: 'กล้อง' }, { id: 'pin-bbbb', text: 'ส่งก่อนห้าโมง', tone: 2 }] } as const;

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

test('the person\'s own picture is shown while no drawn cover is chosen, and stays theirs when one is', () => {
  assert.equal(ownCover({ picture: FILE }), FILE);
  assert.equal(ownCover({ picture: FILE, cover: 'hills' }), undefined);
  assert.equal(ownCover(editLook({ picture: FILE, cover: 'hills' }, { cover: undefined })!), FILE);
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

test('every photograph is there in its three sizes and its phone cut, and no cover has another\'s id', () => {
  for (const id of BOARD_PHOTOS) for (const size of ['', '-1100', '-440', '-tall']) assert.ok(existsSync(`frontend/public/board-covers/${id}${size}.webp`), `${id}${size}`);
  assert.equal(new Set(BOARD_COVERS).size, BOARD_PHOTOS.length + BOARD_DRAWN.length);
});
