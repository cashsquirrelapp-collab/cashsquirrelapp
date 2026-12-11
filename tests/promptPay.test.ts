import test from 'node:test';
import assert from 'node:assert/strict';
import jsQR from 'jsqr';
import { crc16, maskedPromptPay, promptPayOf, promptPayPayload, readPromptPay, validThaiId } from '../shared/promptPay.js';
import { applyDocumentBranding, documentIssuerFor, profilePromptPay } from '../shared/documentBranding.js';
import { validateChanges } from '../shared/validation.js';
import { billPromptPay, qrDrawing } from '../frontend/src/features/invoices/billPromptPay.js';
import type { Invoice, InvoiceProfile } from '../shared/types.js';

// Made-up numbers only (the repo is public): 081-234-5678 is a sample mobile, 1234567890121 a sample ID whose check digit
// works out.
const profile = (extra: Partial<InvoiceProfile> = {}): InvoiceProfile => ({ name: 'สตูดิโอตัวอย่าง', address: '', phone: '', email: '', taxId: '', bankName: 'กสิกรไทย', bankAccount: '123-4-56789-0', bankAccountName: 'สตูดิโอตัวอย่าง', ...extra });
const bill = (issuer: InvoiceProfile, extra: Partial<Invoice> = {}): Invoice => ({
  id: 'inv-1', documentType: 'invoice', documentNo: 'INV-2569-0001', createdDate: '2026-12-11', issuer,
  client: { name: 'ลูกค้าตัวอย่าง', address: '', phone: '', email: '', taxId: '' },
  items: [{ id: 'i1', description: 'ตัดต่อคลิปรีวิวสินค้า', quantity: 1, price: 15000 }], vatRate: 0, whtRate: 3, ...extra,
});

test('the QR check value is CRC-16/CCITT-FALSE', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('PromptPay numbers are read as people type them, and nothing else is', () => {
  assert.deepEqual(readPromptPay('0812345678'), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(readPromptPay('081-234-5678'), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(readPromptPay('+66 81 234 5678'), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(readPromptPay('1-2345-67890-12-1'), { kind: 'id', value: '1234567890121' });
  assert.deepEqual(readPromptPay('123456789012345'), { kind: 'ewallet', value: '123456789012345' });
  assert.equal(validThaiId('1234567890121'), true);
  assert.equal(validThaiId('1234567890122'), false, 'a wrong check digit is a typo, not a PromptPay ID');
  assert.equal(readPromptPay('1234567890122'), null);
  assert.equal(readPromptPay('021234567'), null, 'a landline is not PromptPay');
  assert.equal(readPromptPay('123-4-56789-0'), null, 'a bank account number is not PromptPay');
  assert.equal(readPromptPay(''), null);
  assert.equal(readPromptPay(undefined), null);
});

test('the masked number hides the middle', () => {
  assert.equal(maskedPromptPay({ kind: 'phone', value: '0812345678' }), '081-xxx-5678');
  assert.equal(maskedPromptPay({ kind: 'id', value: '1234567890121' }), 'x-xxxx-xxxxx-12-1');
});

test('the QR text follows the Thai QR payment layout, with the amount when there is one', () => {
  const phone = readPromptPay('0812345678')!;
  const open = promptPayPayload(phone);
  // No amount: a static QR (01 = 11) and no field 54.
  assert.equal(open.slice(0, -4), '00020101021129370016A000000677010111011300668123456785802TH53037646304');
  assert.equal(open.slice(-4), crc16(open.slice(0, -4)));

  // An amount: a one-time QR (01 = 12) with field 54.
  const paid = promptPayPayload(phone, 14550);
  assert.equal(paid.slice(0, -4), '00020101021229370016A000000677010111011300668123456785802TH5303764540814550.006304');
  assert.equal(paid.slice(-4), crc16(paid.slice(0, -4)));
  assert.equal(promptPayPayload(phone, 0), open, 'nothing to pay: no amount');
  assert.ok(promptPayPayload(phone, 4.225).includes('54044.23'), 'satang are rounded');

  assert.ok(promptPayPayload(readPromptPay('1234567890121')!).includes('0213' + '1234567890121'));
  assert.ok(promptPayPayload(readPromptPay('123456789012345')!).includes('0315' + '123456789012345'));
});

test('the drawn QR reads back as the same text, with the middle left for the logo', () => {
  const text = promptPayPayload(readPromptPay('0812345678')!, 14550);
  const drawing = qrDrawing(text, 4);
  const count = drawing.dark.length;
  assert.equal(drawing.size, count + 8);
  // The hole for the mark is light, in the middle, and small next to the 30% the code can lose.
  const middle = Math.floor(count / 2);
  assert.equal(drawing.dark[middle][middle], false);
  const hidden = drawing.dark.flat().filter((shown, i) => !shown && Math.abs(Math.floor(i / count) - middle) <= 3 && Math.abs((i % count) - middle) <= 3).length;
  assert.equal(hidden, 49);
  assert.ok(drawing.modules.length > 0 && drawing.eyes.length > 0 && drawing.badge.startsWith('M'));
  const scale = 4, margin = 4, side = (count + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  drawing.dark.forEach((cells, row) => cells.forEach((shown, col) => {
    if (!shown) return;
    for (let y = (row + margin) * scale; y < (row + margin + 1) * scale; y += 1) for (let x = (col + margin) * scale; x < (col + margin + 1) * scale; x += 1) pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
  }));
  assert.equal(jsQR(pixels, side, side)?.data, text);
});

test('the PromptPay number a bill uses: the saved one, else a "พร้อมเพย์" account, never a guess', () => {
  assert.deepEqual(promptPayOf(profile({ promptPayId: '081-234-5678' })), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(promptPayOf(profile({ bankName: 'พร้อมเพย์', bankAccount: '0812345678' })), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(promptPayOf(profile({ bankName: 'PromptPay', bankAccount: '1234567890121' })), { kind: 'id', value: '1234567890121' });
  assert.equal(promptPayOf(profile()), null, 'a bank account alone gives no QR');
  assert.equal(promptPayOf(profile({ bankName: 'พร้อมเพย์', bankAccount: '0812345678', promptPayId: '12345' })), null, 'a saved number that is wrong is not replaced by a guess');
});

test('an invoice or quotation with something to pay gets a QR, for the amount after tax withheld; paid documents do not', () => {
  const issuer = profile({ promptPayId: '0812345678' });
  assert.deepEqual(billPromptPay(bill(issuer)), { target: { kind: 'phone', value: '0812345678' }, amount: 14550 });
  assert.deepEqual(billPromptPay(bill(issuer, { documentType: 'quotation' })), { target: { kind: 'phone', value: '0812345678' }, amount: 14550 }, 'clients pay from quotations too');
  assert.equal(billPromptPay(bill(issuer, { documentType: 'receipt' })), null);
  assert.equal(billPromptPay(bill(issuer, { documentType: 'taxInvoice' })), null);
  assert.equal(billPromptPay(bill(issuer, { documentType: 'receiptTaxInvoice' })), null);
  assert.equal(billPromptPay(bill(issuer, { items: [] })), null);
  assert.equal(billPromptPay(bill(profile())), null);
  const vat = billPromptPay(bill(issuer, { vatRate: 7, whtRate: 3 }));
  assert.equal(vat?.amount, 15600, '15,000 + 7% VAT − 3% withheld');
});

test('a bill saved before the number was added gets it only when it pays the same account', () => {
  const saved = profile({ promptPayId: '0812345678' });
  assert.deepEqual(profilePromptPay(profile(), saved), { promptPayId: '0812345678' });
  assert.deepEqual(profilePromptPay(profile({ bankAccount: '1234567890' }), saved), { promptPayId: '0812345678' }, 'same digits, other dashes');
  assert.deepEqual(profilePromptPay(profile({ bankAccount: '' }), saved), { promptPayId: '0812345678' });
  assert.deepEqual(profilePromptPay(profile({ bankAccount: '999-9-99999-9' }), saved), {}, 'another account never gets this QR');
  assert.deepEqual(profilePromptPay(profile({ promptPayId: '0898765432' }), saved), {}, 'a bill keeps its own number');
  assert.deepEqual(profilePromptPay(profile(), profile()), {});

  assert.equal(applyDocumentBranding(bill(profile()), saved).issuer.promptPayId, '0812345678');
  assert.equal(applyDocumentBranding(bill(profile(), { issuerCustom: true }), saved).issuer.promptPayId, undefined, 'someone else as issuer: no QR of ours');
  assert.equal('promptPayId' in applyDocumentBranding(bill(profile()), profile()).issuer, false, 'nothing added when there is no number');
});

test('a document of its own issuer carries its own PromptPay number', () => {
  const custom = profile({ name: 'อีกคน', promptPayId: '0898765432' });
  assert.equal(documentIssuerFor(custom, profile({ promptPayId: '0812345678' }), { logo: false, signature: false }).promptPayId, '0898765432');
});

test('saving the business profile keeps the PromptPay number', () => {
  const [change] = validateChanges([{ table: 'cashflow_documents', id: 'issuer_profile', op: 'set', version: 1, data: profile({ promptPayId: '0812345678' }) }]);
  assert.equal((change.data as InvoiceProfile).promptPayId, '0812345678');
  assert.throws(() => validateChanges([{ table: 'cashflow_documents', id: 'issuer_profile', op: 'set', version: 1, data: profile({ promptPayId: 'x'.repeat(41) }) }]));
});
