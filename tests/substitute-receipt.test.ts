import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSubstituteReceiptFile, receiptExpenses, signersOf, substituteReceiptFileName, substituteReceiptFromExpense, substituteReceiptMissing,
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
