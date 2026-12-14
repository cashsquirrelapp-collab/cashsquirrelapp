import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import jsQR from 'jsqr';
import { parseQrFollowUp, lineQrMessages, openQr, parseLineQrRequest, sealQr, QR_MAX_AMOUNT } from '../backend/src/services/lineQr';
import { qrAmountText, qrPictureIndices, qrPicturePng, setLine } from '../backend/src/services/qrPicture';
import { handleAssistantMessage, type LineAssistantDependencies, type UserRow } from '../backend/src/services/lineAssistant';
import { BANK_QR_ON, bankQrProblem, bankQrTarget, maskedPromptPay, promptPayOf, promptPayPayload, promptPayProblem, readPromptPay } from '../shared/promptPay';
import { applyDocumentBranding, profilePromptPay } from '../shared/documentBranding';
import { validateChanges } from '../shared/validation';
import type { Invoice, InvoiceProfile } from '../shared/types';

// The payment QR from a bank account, refusals that say why, and "ขอ QR 5,000" in LINE (owner, 2026-12-14). Made-up
// numbers only (the account and phone numbers here belong to no one); no network, no keys.

const saved = { app: process.env.APP_URL, secret: process.env.SESSION_SECRET };
process.env.APP_URL = 'https://preview.example.test';
process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough-0123456789';
after(() => {
  if (saved.app === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved.app;
  if (saved.secret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = saved.secret;
});

const profile = (extra: Partial<InvoiceProfile> = {}): InvoiceProfile => ({ name: 'สตูดิโอตัวอย่าง', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '', ...extra });
const KBANK = { bankName: 'ธนาคารกสิกรไทย', bankAccount: '123-4-56789-0' };

/** Reads a 4-bit palette PNG back to RGBA and the QR in it. */
function readPng(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  let at = 8, palette = new Uint8Array(); const data: Buffer[] = [];
  while (at < png.length) {
    const length = view.getUint32(at), type = String.fromCharCode(...png.subarray(at + 4, at + 8)), body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IDAT') data.push(Buffer.from(body)); else if (type === 'PLTE') palette = body;
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data)), row = width + 1, rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const index = raw[y * row + 1 + x];
    rgba.set([palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2], 255], (y * width + x) * 4);
  }
  return { width, height, text: jsQR(rgba, width, height)?.data };
}

test('a bank account makes the Thai QR bank-account transfer: the bank code, then the account digits', () => {
  const target = bankQrTarget(KBANK.bankName, KBANK.bankAccount)!;
  assert.deepEqual(target, { kind: 'bank', value: '0041234567890' });
  assert.equal(maskedPromptPay(target), 'xxx-x-x7890');
  const payload = promptPayPayload(target, 5000);
  assert.ok(payload.startsWith('00020101021229370016A000000677010111'));
  assert.ok(payload.includes('04130041234567890'), 'sub-tag 04 with the bank code and account');
  assert.ok(payload.includes('54075000.00'));
  assert.equal(bankQrTarget('ธนาคารไทยพาณิชย์', '1112223334')?.value, '0141112223334');
  assert.equal(bankQrTarget('ธนาคารออมสิน', '020-1-2345678-9')?.value, '030020123456789');
  assert.equal(bankQrProblem('', '1234567890'), 'bank_missing');
  assert.equal(bankQrProblem('ธนาคารซิตี้แบงก์', '1234567890'), 'bank_unsupported', 'a bank without a known code gets no QR');
  assert.equal(bankQrProblem(KBANK.bankName, ''), 'account_missing');
  assert.equal(bankQrProblem(KBANK.bankName, '12345'), 'account_length');
});

// Off since the owner scanned one (2026-12-14: "ยอดธนาคารโอนไม่ได้นะ"): a saved 'bank' choice is read as PromptPay, so no bill
// or LINE reply ever carries a bank-account QR that cannot be paid.
test('the bank-account QR is off: a saved bank choice makes no bank QR, PromptPay still works', () => {
  assert.equal(BANK_QR_ON, false);
  assert.equal(promptPayOf(profile({ ...KBANK, qrSource: 'bank' })), null);
  assert.deepEqual(promptPayOf(profile({ ...KBANK, qrSource: 'bank', promptPayId: '0812345678' })), { kind: 'phone', value: '0812345678' });
  assert.deepEqual(profilePromptPay(profile(), profile({ ...KBANK, qrSource: 'bank' })), {});
  assert.deepEqual(profilePromptPay(profile(), profile({ ...KBANK, qrSource: 'bank', promptPayId: '0812345678' })), { promptPayId: '0812345678' });
  const bill = { id: 'b', documentType: 'invoice', documentNo: 'INV-1', createdDate: '2026-12-14', issuer: profile(), client: { name: 'ลูกค้า', address: '', phone: '', email: '', taxId: '' },
    items: [{ id: 'i', description: 'งาน', quantity: 1, price: 1000 }], vatRate: 0, whtRate: 0, note: '' } as unknown as Invoice;
  assert.equal(promptPayOf(applyDocumentBranding(bill, profile({ ...KBANK, qrSource: 'bank' })).issuer), null);
  assert.equal(promptPayOf({ ...profile(KBANK), qrSource: 'bank' }), null, 'a bill saved with the bank choice shows no QR');
  assert.ok(validateChanges([{ table: 'cashflow_documents', id: 'issuer_profile', op: 'set', version: null, data: { ...profile(KBANK), qrSource: 'bank' } }]).length, 'old saved profiles still save');
});

test('a wrong PromptPay number is refused with the reason', () => {
  assert.equal(promptPayProblem('0212345678'), 'phone_prefix', 'a landline');
  assert.equal(promptPayProblem('081234567'), 'phone_length');
  assert.equal(promptPayProblem('1234567890122'), 'id_check', 'the last digit of a citizen ID does not check out');
  assert.equal(promptPayProblem('12345'), 'length');
  assert.equal(promptPayProblem('0812345678'), null);
  assert.equal(promptPayProblem(''), null);
});

test('"ขอ QR …" in LINE: the amount in any common form, questions and documents left alone', () => {
  assert.deepEqual(parseLineQrRequest('ขอ QR Code ในการชำระ 5,000 บาท'), { amount: 5000 });
  assert.deepEqual(parseLineQrRequest('ขอqr 300'), { amount: 300 });
  assert.deepEqual(parseLineQrRequest('QR 1,250.50'), { amount: 1250.5 });
  assert.deepEqual(parseLineQrRequest('ทำคิวอาร์รับเงิน 2 หมื่น'), { amount: 20000 });
  assert.deepEqual(parseLineQrRequest('ขอ qr 1.5k ค่าตัดต่อคุณเอ'), { amount: 1500 });
  assert.deepEqual(parseLineQrRequest('ช่วยทำ QR ให้หน่อย ๕๐๐'), { amount: 500 });
  assert.deepEqual(parseLineQrRequest('ขอ QR รับเงินหน่อยครับ'), { amount: null });
  assert.equal(parseLineQrRequest('QR ใช้ยังไง'), null);
  assert.equal(parseLineQrRequest('ขอ QR ใบแจ้งหนี้ คุณเอ 5000'), null);
  assert.equal(parseLineQrRequest('ค่ากาแฟ 65'), null);
  assert.equal(parseLineQrRequest('สแกน QR แล้วจ่ายไป 300'), null);
  assert.equal(parseLineQrRequest('ลูกค้าบอกว่าสแกน QR ไม่ได้'), null);
});

// The owner's own words (2026-12-14, a LINE screenshot): "ORN Thngthai ทำคิวอาร์มาหน่อย จะส่งให้ลูกค้าชำระ" got the invoice
// link from the AI; it should be the QR picture with what that job still has to come in. Made-up jobs.
test('"‹job› ทำคิวอาร์มาหน่อย": the QR for what that job still has to come in', () => {
  const jobs = [
    { id: 'j1', name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', value: 1500, received: 0, pending: 1500, paymentStatus: 'unpaid' },
    { id: 'j2', name: 'ตัดต่อ EP3', client: 'ร้านกาแฟตัวอย่าง', value: 4000, received: 1000, pending: 3000, paymentStatus: 'partial' },
    { id: 'j3', name: 'โลโก้', client: 'ร้านกาแฟตัวอย่าง', value: 2000, received: 0, pending: 2000, paymentStatus: 'unpaid' },
    { id: 'j4', name: 'งานเก่า', client: 'บริษัทจ่ายครบ', value: 900, received: 900, pending: 0, paymentStatus: 'paid' },
  ];
  assert.deepEqual(parseLineQrRequest('ORN Thngthai ทำคิวอาร์มาหน่อย จะส่งให้ลูกค้าชำระ', jobs), { amount: 1500, job: { name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', count: 1 } });
  assert.deepEqual(parseLineQrRequest('ขอ QR งาน orn thngthai', jobs), { amount: 1500, job: { name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', count: 1 } });
  assert.deepEqual(parseLineQrRequest('ขอ QR ตัดต่อ EP3', jobs), { amount: 3000, job: { name: 'ตัดต่อ EP3', client: 'ร้านกาแฟตัวอย่าง', count: 1 } }, 'the 3 in the name is not an amount');
  assert.deepEqual(parseLineQrRequest('ขอ QR ของลูกค้าปล่อยจอย', jobs), { amount: 1500, job: { name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', count: 1 } }, 'by the client\'s first word');
  assert.deepEqual(parseLineQrRequest('ทำ QR ร้านกาแฟตัวอย่าง', jobs), { amount: 5000, job: { name: 'ตัดต่อ EP3', client: 'ร้านกาแฟตัวอย่าง', count: 2 } }, 'all of a client\'s open jobs');
  assert.deepEqual(parseLineQrRequest('ขอ QR ORN Thngthai 1,000', jobs), { amount: 1000, job: { name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', count: 1 } }, 'a typed amount wins');
  assert.deepEqual(parseLineQrRequest('ขอ QR งานเก่า', jobs), { amount: null, paidUp: 'งานเก่า' });
  assert.deepEqual(parseLineQrRequest('ขอ QR งานถ่ายแบบคุณบี', jobs), { amount: null, missing: 'ถ่ายแบบคุณบี' });
  assert.deepEqual(parseLineQrRequest('ขอ QR รับเงินหน่อยครับ', jobs), { amount: null });
});

test('the picture address is sealed: it opens here, and a changed one does not', async () => {
  const payload = promptPayPayload(readPromptPay('0812345678')!, 300);
  const words = { payee: { name: 'นายตัวอย่าง ใจดี', number: '081-xxx-5678' }, note: 'งานตัวอย่าง' };
  const sealed = await sealQr(payload, 300, words);
  assert.ok(!sealed.includes('0812345678') && !Buffer.from(sealed, 'base64url').toString('latin1').includes('0812345678'));
  assert.deepEqual(await openQr(sealed), { payload, amount: 300, words });
  const changed = sealed.slice(0, 20) + (sealed[20] === 'A' ? 'B' : 'A') + sealed.slice(21);
  assert.equal(await openQr(changed), null);
  assert.equal(await openQr('not-a-token'), null);
  assert.deepEqual(await openQr(await sealQr(payload, null)), { payload, amount: null, words: { payee: { name: '', number: '' }, note: undefined } });
});

// The app's saved picture (owner, 2026-12-14: "ชอบคิวอาแลบนี้มากว่า"): 720 wide, the title, the QR, the amount, who it pays.
test('the LINE picture is the app\'s saved QR picture, and reads back as the same QR', async () => {
  const words = { payee: { name: 'นายตัวอย่าง ใจดี', number: '081-xxx-5678' }, note: 'ORN Thngthai' };
  for (const [target, amount] of [[readPromptPay('0812345678')!, 1500], [readPromptPay('1234567890121')!, QR_MAX_AMOUNT], [readPromptPay('0812345678')!, null], [bankQrTarget(KBANK.bankName, KBANK.bankAccount)!, 5000]] as const) {
    const payload = promptPayPayload(target, amount ?? undefined);
    const png = await qrPicturePng(payload, amount, words);
    assert.ok(png.length < 80_000, 'a small picture');
    const read = readPng(png);
    assert.equal(read.width, 720);
    assert.equal(read.height, 1044);
    assert.equal(read.text, payload);
  }
  // A long name is shortened to fit; Thai marks find their letter; nothing unknown breaks it.
  const long = setLine('บริษัท ตัวอย่างที่มีชื่อยาวมากจริงๆ จำกัด (สำนักงานใหญ่) · 081-xxx-5678');
  assert.ok(long.width > 600);
  const { pixels, width } = qrPictureIndices(promptPayPayload(readPromptPay('0812345678')!, 10), 10, { payee: { name: 'บริษัท ตัวอย่างที่มีชื่อยาวมากจริงๆ จำกัด (สำนักงานใหญ่) น้ำใจดี', number: '081-xxx-5678' } });
  const inked = (y0: number, y1: number) => { let left = width, right = -1; for (let y = y0; y < y1; y += 1) for (let x = 0; x < width; x += 1) if (pixels[y * width + x]) { left = Math.min(left, x); right = Math.max(right, x); } return [left, right]; };
  const [left, right] = inked(860, 905);
  assert.ok(left >= 60 && right <= 660, `the payee line stays inside the QR's width (${left}–${right})`);
  assert.ok(setLine('น้ำ ปิ่น ฎุ 😀').width > 0);
  assert.equal(qrAmountText(5000), '฿5,000');
  assert.equal(qrAmountText(1250.5), '฿1,250.50');
});

test('the reply: the picture and facts as lines, or how to set it up', async () => {
  const ready = await lineQrMessages(profile({ ...KBANK, promptPayId: '0812345678', bankAccountName: 'นายตัวอย่าง ใจดี' }), 5000);
  const [picture, facts] = ready.messages as any[];
  assert.equal(picture.type, 'image');
  assert.match(picture.originalContentUrl, /^https:\/\/preview\.example\.test\/api\/qr-picture\?t=[A-Za-z0-9_-]+$/);
  assert.equal(picture.previewImageUrl, picture.originalContentUrl);
  assert.equal(facts.text, 'QR ยอด ฿5,000 ครับ ส่งต่อให้ลูกค้าได้เลย', 'one short line, like a person'); 
  assert.deepEqual(await openQr(new URL(picture.originalContentUrl).searchParams.get('t')), { payload: promptPayPayload(readPromptPay('0812345678')!, 5000), amount: 5000, words: { payee: { name: 'นายตัวอย่าง ใจดี', number: '081-xxx-5678' }, note: undefined } });
  const bankOnly = await lineQrMessages(profile({ ...KBANK, qrSource: 'bank' }), 300);
  assert.match((bankOnly.messages[0] as any).text, /^ยังไม่ได้ตั้งค่า QR รับเงินครับ\nไปที่ ตั้งค่า > โปรไฟล์ธุรกิจ > พร้อมเพย์สำหรับ QR รับเงิน/);

  const none = await lineQrMessages(profile(), 300);
  assert.match((none.messages[0] as any).text, /^ยังไม่ได้ตั้งค่า QR รับเงินครับ\nไปที่ ตั้งค่า > โปรไฟล์ธุรกิจ/);
  const wrong = await lineQrMessages(profile({ promptPayId: '0212345678' }), 300);
  assert.match((wrong.messages[0] as any).text, /เลขพร้อมเพย์ที่บันทึกไว้ไม่ถูกต้อง/);
  const forJob = await lineQrMessages(profile({ promptPayId: '0812345678' }), { amount: 1500, job: { name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', count: 1 } });
  assert.match((forJob.messages[1] as any).text, /^QR งาน ORN Thngthai ยอด ฿1,500 ครับ ส่งต่อให้ลูกค้าได้เลย$/);
  const missing = await lineQrMessages(profile({ promptPayId: '0812345678' }), { amount: null, missing: 'ถ่ายแบบคุณบี' });
  assert.match((missing.messages[0] as any).text, /^ยังหางาน “ถ่ายแบบคุณบี” ไม่เจอครับ/);
  const big = await lineQrMessages(profile({ promptPayId: '0812345678' }), 20_000_000);
  assert.match((big.messages[0] as any).text, /ยอดต่อ QR สูงสุด ฿9,999,999.99/);
});

test('in the LINE routing: before the AI, with no model and the profile read on its own', async () => {
  const user: UserRow = { user_id: '44444444-4444-4444-8444-444444444444', jobs: [{ id: 'j1', name: 'ORN Thngthai', client: 'ปล่อยจอย โปรดักชั่น', value: 1500, received: 0, pending: 1500, paymentStatus: 'unpaid' } as any], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const calls: string[] = [];
  const deps: LineAssistantDependencies = {
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return false; },
    async loadQrProfile(id) { calls.push(`profile:${id}`); return profile({ promptPayId: '0812345678' }); },
    async startDocument() { calls.push('document'); return { type: 'text', text: 'draft' }; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
  };
  const reply = await handleAssistantMessage('Uline', 'ขอ QR Code ในการชำระ 5,000 บาท', 'op-qr-1', deps) as any;
  assert.deepEqual(calls, [`profile:${user.user_id}`]);
  const messages = Array.isArray(reply) ? reply : reply.messages ?? [reply];
  assert.equal(messages[0].type, 'image');
  assert.match(messages[1].text, /^QR ยอด ฿5,000 ครับ/);
  const question: string[] = [];
  await handleAssistantMessage('Uline', 'QR ใช้ยังไง', 'op-qr-2', { ...deps, async loadQrProfile() { question.push('profile'); return profile(); }, async assistantAnswer() { question.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; } });
  assert.deepEqual(question, ['ai']);
  const owner: string[] = [];
  const forJob = await handleAssistantMessage('Uline', 'ORN Thngthai ทำคิวอาร์มาหน่อย จะส่งให้ลูกค้าชำระ', 'op-qr-3', { ...deps, async assistantAnswer() { owner.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; } }) as any;
  const sent = Array.isArray(forJob) ? forJob : forJob.messages ?? [forJob];
  assert.deepEqual(owner, [], 'no AI, no invoice link');
  assert.equal(sent[0].type, 'image');
  assert.match(sent[1].text, /^QR งาน ORN Thngthai ยอด ฿1,500 ครับ/);
  // Right after a QR, "บอกว่าขอ 2000 บาท" is the new QR, never the AI.
  user.notif_settings = { chatHistory: [{ role: 'user', text: 'ขอคิวอาร์ 3000 บาท' }, { role: 'assistant', text: 'QR ยอด ฿3,000 ครับ ส่งต่อให้ลูกค้าได้เลย' }], chatHistoryUpdatedAt: new Date().toISOString() } as any;
  const again: string[] = [];
  const next = await handleAssistantMessage('Uline', 'บอกว่าขอ 2000 บาท', 'op-qr-4', { ...deps, async assistantAnswer() { again.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; } }) as any;
  const nextMessages = Array.isArray(next) ? next : next.messages ?? [next];
  assert.deepEqual(again, []);
  assert.equal(nextMessages[0].type, 'image');
  assert.equal(nextMessages[1].text, 'QR ยอด ฿2,000 ครับ ส่งต่อให้ลูกค้าได้เลย');
});

// The owner's screenshot (2026-12-14): "ขอคิวอาร์ 3000 บาท" sent a QR, then "ขอยอดคิวอาร์ 2000 บาท" and "บอกว่าขอ 2000 บาท" went
// to the AI, which said a QR was sent and sent none.
test('"ขอยอดคิวอาร์ 2000" asks, and a new amount right after a QR makes the new QR', () => {
  assert.deepEqual(parseLineQrRequest('ขอยอดคิวอาร์ 2000 บาท'), { amount: 2000 });
  assert.deepEqual(parseLineQrRequest('ขออีกอัน QR 2000'), { amount: 2000 });
  assert.deepEqual(parseLineQrRequest('แก้เป็น QR 2,500'), { amount: 2500 });
  assert.equal(parseLineQrRequest('แก้ QR ไม่ได้'), null);
  const sent = 'QR ยอด ฿3,000 ครับ ส่งต่อให้ลูกค้าได้เลย';
  assert.deepEqual(parseQrFollowUp('บอกว่าขอ 2000 บาท', sent), { amount: 2000 });
  assert.deepEqual(parseQrFollowUp('2000 บาท', sent), { amount: 2000 });
  assert.deepEqual(parseQrFollowUp('เอา 2,000 ครับ', sent), { amount: 2000 });
  assert.deepEqual(parseQrFollowUp('ไม่ใช่ แก้เป็น 2000', sent), { amount: 2000 });
  assert.deepEqual(parseQrFollowUp('2000', 'QR งาน ORN Thngthai ยอด ฿1,500 ครับ ส่งต่อให้ลูกค้าได้เลย'), { amount: 2000 });
  assert.equal(parseQrFollowUp('กะเพรา 50 บาท', sent), null, 'an expense stays an expense');
  assert.equal(parseQrFollowUp('2000 บาท', 'บันทึกรายจ่ายแล้วครับ'), null, 'only right after a QR');
  assert.equal(parseQrFollowUp('2000 บาท', undefined), null);
  assert.equal(parseQrFollowUp('ทำไมยอด 2000', sent), null);
});
