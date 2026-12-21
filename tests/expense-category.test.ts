import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EVERYDAY_FOOD, EXPENSE_CATEGORY, fitCategory, guessExpenseCategory } from '../shared/expenseCategory';
import { parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';

// Owner, 2026-11-15: "จ่ายกะเพรา 50 บาท มันก็มีคำถามมาว่ากะเพราอยู่หมวดไหนครับ ... มันเป็นความรู้พื้นฐานไหมที่มึงต้องรู้ว่าอะไร
// คืออาหาร อะไรคืออุปกรณ์". Everyday names say their category; a name no rule knows is still asked about in LINE.

test('everyday names say their category, by the words in them', () => {
  const cases: [string, string | null][] = [
    ['กะเพรา', EXPENSE_CATEGORY.food], ['กระเพราหมูสับ', EXPENSE_CATEGORY.food], ['ค่าข้าวมันไก่', EXPENSE_CATEGORY.food], ['ชาไข่มุก', EXPENSE_CATEGORY.food],
    ['ก๋วยเตี๋ยวเรือ', EXPENSE_CATEGORY.food], ['ปลาหมึกย่าง', EXPENSE_CATEGORY.food], ['Starbucks', EXPENSE_CATEGORY.food], ['GrabFood', EXPENSE_CATEGORY.food], ['เลี้ยงลูกค้า', EXPENSE_CATEGORY.food],
    ['ค่าแท็กซี่', EXPENSE_CATEGORY.travel], ['Grab ไปกองถ่าย', EXPENSE_CATEGORY.travel], ['ค่าน้ำมัน', EXPENSE_CATEGORY.travel], ['ค่าทางด่วน', EXPENSE_CATEGORY.travel], ['BTS', EXPENSE_CATEGORY.travel],
    ['ค่าไฟ', EXPENSE_CATEGORY.service], ['ค่าน้ำ', EXPENSE_CATEGORY.service], ['ค่าเน็ต', EXPENSE_CATEGORY.service], ['ค่าส่งของ', EXPENSE_CATEGORY.service],
    ['ค่าเช่ากล้อง', EXPENSE_CATEGORY.equipment], ['สายชาร์จ', EXPENSE_CATEGORY.equipment], ['Adobe', EXPENSE_CATEGORY.equipment], ['หมึกพิมพ์', EXPENSE_CATEGORY.equipment], ['เมาส์', EXPENSE_CATEGORY.equipment],
    ['ยิงแอดเฟซบุ๊ก', EXPENSE_CATEGORY.ads], ['boost โพสต์', EXPENSE_CATEGORY.ads],
    ['ค่าจ้างตัดต่อ', EXPENSE_CATEGORY.outsource], ['ค่าตัวนางแบบ', EXPENSE_CATEGORY.outsource],
    ['ภาษีป้าย', EXPENSE_CATEGORY.tax], ['ค่าธรรมเนียมธนาคาร', EXPENSE_CATEGORY.tax],
    ['ค่าเขียนเนื้อหา', null], ['ค่าคอม', null], ['ตั๋วหนัง', null], ['ของขวัญ', null], ['', null],
  ];
  for (const [name, category] of cases) assert.equal(guessExpenseCategory(name), category, name);
});

test('LINE: "จ่ายกะเพรา 50 บาท" is food at once, no question about its category', () => {
  assert.equal(parseLineQuickDraft('จ่ายกะเพรา 50 บาท')?.expenseCategory, EVERYDAY_FOOD);
  assert.equal(parseLineQuickDraft('จ่ายค่าข้าวมันไก่ 60')?.expenseCategory, EVERYDAY_FOOD);
  assert.equal(parseLineQuickDraft('ค่าแท็กซี่ 120')?.expenseCategory, EXPENSE_CATEGORY.travel);
  // A name no rule knows: no category, so LINE asks as before.
  const unknown = parseLineQuickDraft('จ่ายของขวัญ 300 บาท');
  assert.equal(unknown?.expenseName, 'ของขวัญ');
  assert.equal(unknown?.expenseCategory, undefined);
  // A name answered later (the "จ่ายค่าอะไรครับ" question) is read the same way before the category is asked.
  assert.match(readFileSync(new URL('../backend/src/services/lineAssistant.ts', import.meta.url), 'utf8'),
    /if \(!draft\.category && draft\.name\) \{ const guessed = fitCategory\(guessExpenseCategory\(draft\.name\), draft\.name, user\.settings\); if \(guessed\) draft\.category = guessed; \}/);
});

// Owner, 2026-12-10: "อันนี้เป็นโอนให้เพื่อนค่ากิน" became อาหาร/รับรองลูกค้า: "ทำไมไม่เป็นหมวดหมู่อาหารอย่างเดียว ... ให้สามารถ
// ปรับหมวดหมู่ได้ให้มันสอดคล้องมากที่สุด". Everyday food is อาหาร; อาหาร/รับรองลูกค้า only with a client in it.
test('food is everyday food unless a client is in it; the account\'s own food category wins; others stay', () => {
  assert.equal(guessExpenseCategory('โอนให้เพื่อนค่ากิน'), EXPENSE_CATEGORY.food);
  assert.equal(fitCategory(EXPENSE_CATEGORY.food, 'โอนให้เพื่อนค่ากิน'), EVERYDAY_FOOD);
  assert.equal(fitCategory(EXPENSE_CATEGORY.food, 'กะเพรา'), 'อาหาร');
  for (const client of ['เลี้ยงข้าวลูกค้า', 'กาแฟประชุมกับลูกค้า', 'ค่ารับรอง', 'dinner with client']) assert.equal(fitCategory(EXPENSE_CATEGORY.food, client), EXPENSE_CATEGORY.food, client);
  assert.equal(fitCategory(EVERYDAY_FOOD, 'ข้าวกับลูกค้า'), EXPENSE_CATEGORY.food);
  assert.equal(fitCategory(EXPENSE_CATEGORY.food, 'ข้าวมันไก่', { expenseCategories: ['ค่ากิน', 'ท่องเที่ยว'] }), 'ค่ากิน');
  assert.equal(fitCategory(EXPENSE_CATEGORY.travel, 'แท็กซี่'), EXPENSE_CATEGORY.travel);
  assert.equal(fitCategory(null, 'อะไรสักอย่าง'), null);
});

test('"ข้าว" inside "เข้าวันที่" is not food; rice still is (owner, 2026-12-21)', () => {
  assert.equal(guessExpenseCategory('ตัดต่อวิดีโอ 700 เข้าวันที่'), null);
  assert.equal(guessExpenseCategory('เงินเข้าวันจันทร์'), null);
  assert.equal(guessExpenseCategory('ข้าวมันไก่'), 'อาหาร/รับรองลูกค้า');
  assert.equal(guessExpenseCategory('ค่าข้าวเย็น'), 'อาหาร/รับรองลูกค้า');
});
