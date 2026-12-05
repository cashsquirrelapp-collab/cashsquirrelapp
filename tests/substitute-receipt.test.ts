import test from 'node:test';
import assert from 'node:assert/strict';
import {
  expenseHasReceipt, isSubstituteReceiptFile, planStoredReceipts, receiptExpenses, signersOf, storedReceiptFileName, storedReceiptsSince, substituteReceiptFileName, substituteReceiptFromExpense, substituteReceiptMissing,
} from '../shared/substituteReceipt';
import { safeLineDestination } from '../shared/lineDestination';
import { validateChanges } from '../shared/validation';
import { lineDoneCard, lineReceiptLink } from '../backend/src/services/lineCards';
import { buildExpenseSavedMessage } from '../backend/src/services/lineAssistant';

const withAppUrl = <T>(run: () => T): T => {
  const saved = process.env.APP_URL; const liff = process.env.LIFF_ID;
  process.env.APP_URL = 'https://krarok.com'; delete process.env.LIFF_ID;
  try { return run(); } finally {
    if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved;
    if (liff !== undefined) process.env.LIFF_ID = liff;
  }
};

test('a substitute receipt is filled from the expense and the remembered signers', () => {
  const receipt = substituteReceiptFromExpense({ name: 'ค่าวินมอเตอร์ไซค์', amount: 40, date: '2026-12-04', note: 'ไปส่งงานลูกค้า' },
    { business: 'สตูดิโอกระรอก', payer: 'สมชาย', approver: 'สมหญิง' }, '2026-12-06');
  assert.equal(receipt.detail, 'ค่าวินมอเตอร์ไซค์ (ไปส่งงานลูกค้า)');
  assert.equal(receipt.amount, 40);
  assert.equal(receipt.date, '2026-12-04');
  assert.equal(receipt.madeOn, '2026-12-06');
  assert.equal(receipt.business, 'สตูดิโอกระรอก');
  assert.equal(receipt.payer, 'สมชาย');
  assert.equal(receipt.approver, 'สมหญิง');
  // Nothing to type: the payee is optional (a motorbike taxi does not sign).
  assert.deepEqual(substituteReceiptMissing(receipt), []);
  assert.deepEqual(substituteReceiptMissing({ ...receipt, approver: ' ' }), ['approver']);
  assert.deepEqual(signersOf({ ...receipt, business: '  ' }), { business: undefined, payer: 'สมชาย', approver: 'สมหญิง' });
});

test('first time: the account own name is both payer and approver; a note equal to the name is not repeated', () => {
  const receipt = substituteReceiptFromExpense({ name: 'ข้าวกล่อง', amount: 60, date: '', note: 'ข้าวกล่อง' }, undefined, '2026-12-06', 'นภัส');
  assert.equal(receipt.detail, 'ข้าวกล่อง');
  assert.equal(receipt.date, '2026-12-06');
  assert.equal(receipt.payer, 'นภัส');
  assert.equal(receipt.approver, 'นภัส');
  assert.deepEqual(substituteReceiptMissing(receipt), []);
  // A remembered payer is the approver too unless another approver was set.
  assert.equal(substituteReceiptFromExpense({ name: 'x', amount: 1, date: '2026-12-01' }, { payer: 'ก' }, '2026-12-06', 'นภัส').approver, 'ก');
  // Without any name it cannot be signed for.
  assert.deepEqual(substituteReceiptMissing(substituteReceiptFromExpense({ name: 'x', amount: 1, date: '2026-12-01' }, undefined, '2026-12-06')), ['payer', 'approver']);
});

test('a month of receipts: every expense with an amount, oldest first', () => {
  const list = receiptExpenses([{ amount: 10, date: '2026-12-09' }, { amount: 0, date: '2026-12-01' }, { amount: 5, date: '2026-12-02' }]);
  assert.deepEqual(list.map(item => item.date), ['2026-12-02', '2026-12-09']);
});

test('its file name says what it is and is recognised in the vault', () => {
  const name = substituteReceiptFileName({ detail: 'ค่าวิน / ไปส่งงาน (ด่วน)', date: '2026-12-04' });
  assert.equal(name, 'ใบรับรองแทนใบเสร็จ-ค่าวิน-ไปส่งงาน-ด่วน-2026-12-04.pdf');
  assert.ok(isSubstituteReceiptFile(name));
  assert.ok(!isSubstituteReceiptFile('slip.jpg'));
});

test('the remembered signers pass the settings check; unknown keys do not', () => {
  const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 40, receiptSigners: { business: 'ร้าน', payer: 'ก', approver: 'ข' } };
  assert.doesNotThrow(() => validateChanges([{ table: 'cashflow_documents', id: 'settings', op: 'set', version: null, data: settings }]));
  assert.throws(() => validateChanges([{ table: 'cashflow_documents', id: 'settings', op: 'set', version: null, data: { ...settings, receiptSigners: { payer: 'x'.repeat(200) } } }]));
});

test('LINE: the receipt link opens the expense with its form, only for a safe id', () => {
  assert.equal(safeLineDestination('/incomeExpense?expense=abc-1&receipt=1'), '/incomeExpense?expense=abc-1&receipt=1&from=line');
  assert.equal(safeLineDestination('/incomeExpense?receipt=1'), '/incomeExpense?from=line');
  withAppUrl(() => {
    assert.deepEqual(lineReceiptLink('abc-1'), { label: 'ดูใบรับรองแทนใบเสร็จ', uri: 'https://krarok.com/incomeExpense?expense=abc-1&receipt=1' });
    assert.equal(lineReceiptLink('/incomeExpense?expense=abc-1')?.uri, 'https://krarok.com/incomeExpense?expense=abc-1&receipt=1');
    assert.equal(lineReceiptLink('/incomeExpense'), undefined);
    assert.equal(lineReceiptLink('bad id!'), undefined);
  });
});

test('LINE: every saved-expense card carries ดูใบรับรองแทนใบเสร็จ above เปิดในแอป', () => {
  withAppUrl(() => {
    const message = buildExpenseSavedMessage({ id: 'exp-9', name: 'ค่าวิน', amount: 40, category: 'ค่าเดินทาง/น้ำมัน', date: '2026-12-06' } as never) as any;
    const text = JSON.stringify(message);
    assert.ok(text.includes('ดูใบรับรองแทนใบเสร็จ'));
    assert.ok(text.indexOf('ดูใบรับรองแทนใบเสร็จ') < text.indexOf('เปิดในแอป'));
    assert.ok(text.includes('expense=exp-9&receipt=1'));
    // A card without the second button looks as before.
    const plain = JSON.stringify(lineDoneCard({ kind: 'income', status: 'x', altText: 'x', rows: [{ name: 'a' }] }));
    assert.ok(!plain.includes('"type":"button"'));
  });
});

test('the vault keeps one current receipt for every expense without a receipt of its own', () => {
  const expenses = [
    { id: 'a', name: 'ค่าวิน', amount: 40, date: '2026-12-05' },
    { id: 'b', name: 'ข้าวกล่อง', amount: 60, date: '2026-12-04' },
    { id: 'c', name: 'โอนค่าจ้าง', amount: 500, date: '2026-12-03', slipRef: 'REF1' },
    { id: 'd', name: 'ซื้อของเก่า', amount: 90, date: '2024-06-01' },
    { id: 'e', name: 'แก้ยอด', amount: 70, date: '2026-12-02' },
  ];
  const receiptOf = (expense: typeof expenses[number]) => substituteReceiptFromExpense(expense, undefined, expense.date, 'นภัส');
  const files = [
    // b has a receipt picture of its own; an old substitute kept before that goes.
    { id: 'f1', kind: 'expense', jobId: 'b', fileName: 'bill.jpg' },
    { id: 'f2', kind: 'expense', jobId: 'b', fileName: 'ใบรับรองแทนใบเสร็จ-ข้าวกล่อง-2026-12-04-aaaaa.pdf' },
    // c came from a transfer slip: the slip is not a receipt, so it still gets one.
    { id: 'f3', kind: 'expense', jobId: 'c', fileName: 'slip.jpg' },
    // e was kept before the amount was edited: remade, the old one replaced.
    { id: 'f4', kind: 'expense', jobId: 'e', fileName: 'ใบรับรองแทนใบเสร็จ-แก้ยอด-2026-12-02-zzzzz.pdf' },
  ];
  const plan = planStoredReceipts(expenses, files, undefined, 'นภัส', storedReceiptsSince('2026-12-06'));
  assert.deepEqual(plan.make.map(item => item.expense.id), ['a', 'c', 'e']); // newest first; d is before January last year
  assert.deepEqual(plan.drop.map(file => file.id), ['f2']);
  assert.deepEqual(plan.make.find(item => item.expense.id === 'e')!.replace.map(file => file.id), ['f4']);
  assert.equal(plan.make[0].fileName, storedReceiptFileName(receiptOf(expenses[0])));
  assert.ok(isSubstituteReceiptFile(plan.make[0].fileName));
  assert.ok(expenseHasReceipt(expenses[1], files));
  assert.ok(!expenseHasReceipt(expenses[2], files));
  // Once kept, nothing more to do for it.
  const kept = [...files, { id: 'k', kind: 'expense', jobId: 'a', fileName: plan.make[0].fileName }];
  assert.ok(!planStoredReceipts(expenses, kept, undefined, 'นภัส', '2025-01-01').make.some(item => item.expense.id === 'a'));
  // New signer names give every receipt a fresh file.
  assert.notEqual(storedReceiptFileName({ ...receiptOf(expenses[0]), approver: 'สมหญิง' }), plan.make[0].fileName);
  // No name anywhere (a shared workspace with no names set): nothing is made.
  assert.equal(planStoredReceipts(expenses, files, undefined, '', '2025-01-01').make.length, 0);
});

test('one per expense: extra copies (same receipt kept twice, or older ones) are removed, the current one stays', () => {
  const expense = { id: 'a', name: 'ค่าวิน', amount: 40, date: '2026-12-05' };
  const name = storedReceiptFileName(substituteReceiptFromExpense(expense, undefined, expense.date, 'นภัส'));
  const files = [
    { id: 'k1', kind: 'expense', jobId: 'a', fileName: name },
    { id: 'k2', kind: 'expense', jobId: 'a', fileName: name },
    { id: 'k3', kind: 'expense', jobId: 'a', fileName: 'ใบรับรองแทนใบเสร็จ-ค่าวิน-2026-12-05-old00.pdf' },
  ];
  const plan = planStoredReceipts([expense], files, undefined, 'นภัส', '2025-01-01');
  assert.equal(plan.make.length, 0);
  assert.deepEqual(plan.drop.map(file => file.id), ['k2', 'k3']);
});

test('LINE: the receipt sits beside the saved expense card as a plain white paper card; the card loses its own receipt button', async () => {
  const { lineReceiptBubble, withLineReceipt } = await import('../backend/src/services/lineReceipt');
  withAppUrl(() => {
    const expense = { id: 'exp-9', name: 'ค่าวิน', amount: 40, category: 'ค่าเดินทาง/น้ำมัน', date: '2026-12-05', note: '' };
    const message = buildExpenseSavedMessage(expense as never, undefined, { ownName: 'นภัส' }) as any;
    assert.equal(message.contents.type, 'carousel');
    const [card, paper] = message.contents.contents;
    assert.ok(!JSON.stringify(card).includes('ดูใบรับรองแทนใบเสร็จ'));
    assert.ok(JSON.stringify(card).includes('เปิดในแอป'));
    const text = JSON.stringify(paper);
    for (const want of ['ใบรับรองแทนใบเสร็จรับเงิน', '5 ธันวาคม 2569', '40.00 บาท', 'สี่สิบบาทถ้วน', '(นภัส)', 'ผู้เบิกจ่าย', 'ผู้อนุมัติ', 'วันที่ 5 ธันวาคม 2569', 'ดาวน์โหลด PDF', 'expense=exp-9&receipt=1']) assert.ok(text.includes(want), want);
    // Black on white only (the button keeps the CI colour).
    const colours = [...text.matchAll(/"(?:color|backgroundColor|borderColor)":"(#[0-9A-Fa-f]{6})"/g)].map(m => m[1].toUpperCase());
    assert.deepEqual([...new Set(colours)].filter(c => !['#000000', '#333333', '#FFFFFF', '#C24A16'].includes(c)), []);
    // No name anywhere: no receipt, the card alone with its button.
    assert.equal(lineReceiptBubble(expense, {}), null);
    const alone = buildExpenseSavedMessage(expense as never, undefined, {}) as any;
    assert.equal(alone.contents.type, 'bubble');
    assert.ok(JSON.stringify(alone).includes('ดูใบรับรองแทนใบเสร็จ'));
    // Names set in the app win; one name signs both.
    const set = JSON.stringify(withLineReceipt(alone, expense, { signers: { payer: 'สมชาย', business: 'สตูดิโอ' }, ownName: 'นภัส' }));
    assert.equal(set.match(/\(สมชาย\)/g)?.length, 2);
    assert.ok(set.includes('สตูดิโอ'));
  });
});
