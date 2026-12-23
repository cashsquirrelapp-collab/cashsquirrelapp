import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDocumentCreatedCard, buildDocumentDraftCard, buildLineDocumentRecord, decodeLineDocumentAction, documentIdFor, documentIssuer,
  documentMissing, isActiveDocumentDraft, issuerMissing, mergeIssuerEdits, newDocumentDraft, parseDocumentCommand, parseLineDocumentCreate, DOCUMENT_DRAFT_TTL_MS,
} from '../backend/src/services/lineDocumentDraft';
import { handleAssistantMessage, type LineAssistantDependencies, type UserRow } from '../backend/src/services/lineAssistant';
import { lineEventCommand } from '../backend/src/handlers/line-webhook';
import { createLiffSubmitHandler } from '../backend/src/handlers/liff-submit';
import { validateChanges } from '../shared/validation';
import { quoteRevision } from '../shared/quoteApproval';

// Quotations and invoices from LINE as cards, with no model call (owner, 2026-10-30): a short request gets an empty
// draft card at once, details typed in one message fill it, the LINE form fills the rest, and สร้างเอกสาร saves it.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://preview.example.test';
process.env.LIFF_ID = '1234567890-abcdefgh';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const flex = (message: any) => JSON.stringify(message.contents);
// The user's own business, complete (owner, 2026-10-30: name, address, 13-digit tax ID and phone, as on the app's documents).
const ISSUER = { name: 'สตูดิโอตัวอย่าง', address: '99 ถนนสุขุมวิท กรุงเทพฯ 10110', taxId: '0-1055-12345-67-8', phone: '089-999-9999' };
const buttons = (message: any) => (JSON.stringify(message.contents.footer).match(/"label":"[^"]+"/g) || []).map(label => label.slice(9, -1));

test('a short request is a document to make; a name alone is still a search', () => {
  for (const text of ['ขอใบเสนอราคาหน่อย', 'สร้างใบเสนอราคาให้หน่อย', 'ทำใบเสนอราคาให้หน่อยครับ', 'ช่วยทำใบเสนอราคาให้หน่อย']) {
    assert.deepEqual(parseLineDocumentCreate(text), { type: 'quotation', client: {}, items: [], vatRate: 0, whtRate: 0 }, text);
  }
  assert.equal(parseLineDocumentCreate('ออกใบแจ้งหนี้')?.type, 'invoice');
  assert.equal(parseLineDocumentCreate('ทำใบวางบิล')?.type, 'invoice');
  for (const text of ['ขอใบเสนอราคา คุณเอ', 'ใบเสนอราคา คุณเอ', 'ขอใบเสนอราคา ล่าสุด', 'ดูใบเสนอราคา', 'ใบแจ้งหนี้', 'เปิดใบเสนอราคา QT-2569-001']) {
    assert.equal(parseLineDocumentCreate(text), null, text);
  }
});

test('details typed in one message fill the draft; what is unsure is left for the form', () => {
  assert.deepEqual(parseLineDocumentCreate('ทำใบเสนอราคาให้ บริษัท แบรนด์เอ ถ่ายรูปสินค้า 20 รูป รูปละ 300'), {
    type: 'quotation', client: { name: 'บริษัท แบรนด์เอ' }, items: [{ description: 'ถ่ายรูปสินค้า', quantity: 20, unit: 'รูป', price: 300 }],
    vatRate: 0, whtRate: 0, heard: 'ให้ บริษัท แบรนด์เอ ถ่ายรูปสินค้า 20 รูป รูปละ 300' });
  const job = parseLineDocumentCreate('ทำใบเสนอราคา ถ่ายภาพ ให้ร้านดอกไม้ 12000')!;
  assert.deepEqual([job.client.name, job.items], ['ร้านดอกไม้', [{ description: 'ถ่ายภาพ', quantity: 1, price: 12000 }]]);
  // the competitor's example, word for word
  const paypers = parseLineDocumentCreate('ออกใบแจ้งหนี้ 12 Ngam ยอด 4,000 งานรื้อกะบะปลูก')!;
  assert.deepEqual([paypers.type, paypers.client.name, paypers.items], ['invoice', '12 Ngam', [{ description: 'งานรื้อกะบะปลูก', quantity: 1, price: 4000 }]]);
  const terms = parseLineDocumentCreate('ออกใบแจ้งหนี้ให้คุณบี ตัดต่อวิดีโอ 5 คลิป คลิปละ 1,500 เครดิต 30 วัน หัก 3%')!;
  assert.deepEqual([terms.client.name, terms.items[0], terms.creditTerm, terms.whtRate], ['คุณบี', { description: 'ตัดต่อวิดีโอ', quantity: 5, unit: 'คลิป', price: 1500 }, 30, 3]);
  const vat = parseLineDocumentCreate('ทำใบเสนอราคา บริษัท แบรนด์เอ จำกัด ออกแบบโลโก้ 8,000 บาท +VAT')!;
  assert.deepEqual([vat.client.name, vat.items[0].price, vat.vatRate], ['บริษัท แบรนด์เอ จำกัด', 8000, 7]);
  assert.deepEqual(parseLineDocumentCreate('สร้างใบเสนอราคา ๕๐๐๐')!.items, [{ description: '', quantity: 1, price: 5000 }]); // Thai digits
});

// The owner's own words (2026-11-13): "ลูกค้านาย A" was read as a client called "นาย", and "มูลค่างาน" / "เป็น" were left
// in the line item, while the card said it was ready to make.
test('a person\'s title starts the client name; มูลค่างาน names the amount; "เป็น" before the work is not part of it', () => {
  const read = (text: string) => { const draft = parseLineDocumentCreate(text)!; return [draft.client.name ?? '', draft.items.map(item => `${item.description}|${item.quantity}${item.unit ?? ''}|${item.price}`)]; };
  for (const [text, client, items] of [
    ['สร้างใบเสนอราคาให้หน่อยลูกค้านาย A มูลค่างาน 5,000 บาท เป็นงานตัดต่อ', 'นาย A', ['งานตัดต่อ|1|5000']],
    ['สร้างใบเสนอราคาให้หน่อย ลูกค้า นาย A มูลค่างาน 5,000 บาท เป็นงานตัดต่อ', 'นาย A', ['งานตัดต่อ|1|5000']],
    ['ทำใบเสนอราคาให้ลูกค้านาย A 5000 เป็นค่าตัดต่อ', 'นาย A', ['ค่าตัดต่อ|1|5000']],
    ['ทำใบเสนอราคาให้ ลูกค้า นาย A งานตัดต่อ 5000', 'นาย A', ['งานตัดต่อ|1|5000']],
    ['ทำใบเสนอราคา ลูกค้าชื่อ นาย A ราคา 5,000 เป็นงานตัดต่อ', 'นาย A', ['งานตัดต่อ|1|5000']],
    ['ทำใบเสนอราคา ลูกค้า ชื่อ คุณบี งานออกแบบ ราคาอยู่ที่ 2,500', 'คุณบี', ['งานออกแบบ|1|2500']],
    ['ทำใบเสนอราคาให้นางสาว บี งานถ่ายรูป 3,000', 'นางสาว บี', ['งานถ่ายรูป|1|3000']],
    ['ทำใบเสนอราคาให้นางสาวบี งานถ่ายรูป 3,000', 'นางสาวบี', ['งานถ่ายรูป|1|3000']],
    ['ทำใบเสนอราคา นาง เอ งานตัดต่อ 4000', 'นาง เอ', ['งานตัดต่อ|1|4000']],
    ['ออกใบแจ้งหนี้ให้นายสมชาย ค่าตัดต่อ 5000', 'นายสมชาย', ['ค่าตัดต่อ|1|5000']],
    ['ทำใบเสนอราคาให้ น.ส.ซี ราคางาน 2,500 งานออกแบบ', 'น.ส.ซี', ['งานออกแบบ|1|2500']],
    ['ทำใบเสนอราคาให้ ดร.ดี งานบรรยาย 10,000', 'ดร.ดี', ['งานบรรยาย|1|10000']],
    ['ทำใบเสนอราคาสำหรับลูกค้าคุณบี งานถ่ายรูป 3000', 'คุณบี', ['งานถ่ายรูป|1|3000']],
    ['ทำใบเสนอราคาให้นาย A ตัดต่อวิดีโอ 5 คลิป คลิปละ 1,500', 'นาย A', ['ตัดต่อวิดีโอ|5คลิป|1500']],
    ['ทำใบแจ้งหนี้ ค่านายหน้า 5000', '', ['ค่านายหน้า|1|5000']],
    ['ทำใบแจ้งหนี้ นายหน้าขายบ้าน 5000', '', ['นายหน้าขายบ้าน|1|5000']],
  ] as const) assert.deepEqual(read(text), [client, items], text);
  assert.equal(applyDocumentFollowUp(parseLineDocumentCreate('ทำใบเสนอราคา งานตัดต่อ ให้คุณบี')!, 'มูลค่างาน 5000')!.items[0].price, 5000);
  // Jobs read the client and the amount the same way.
  assert.deepEqual(parseLineJobRequest('บันทึกงาน ตัดต่อให้นาย A มูลค่างาน 5,000'), { intent: 'add_job', freshDraft: true, jobValue: 5000, jobName: 'ตัดต่อ', jobClient: 'นาย A' });
  assert.deepEqual(parseLineJobRequest('รับงาน ลูกค้านางสาว บี เป็นงานถ่ายรูป 3000'), { intent: 'add_job', freshDraft: true, jobValue: 3000, jobName: 'งานถ่ายรูป', jobClient: 'นางสาว บี' });
});

// How people name a person they work for (owner, 2026-11-13: "พี่, อาจารย์, Mr./Ms."), read only after ให้ / ลูกค้า /
// สำหรับ, and "ให้พี่หน่อย" as the speaker, not a client called "พี่".
test('พี่ / น้อง / อาจารย์ / อ. / หมอ / เจ๊ / เฮีย / ผศ. / Mr. start a client name; ให้พี่หน่อย is the speaker; a bare title names nobody', () => {
  const read = (text: string) => { const draft = parseLineDocumentCreate(text)!; return [draft.client.name ?? '', draft.items.map(item => `${item.description}|${item.price}`)]; };
  for (const [text, client, items] of [
    ['ทำใบเสนอราคาให้พี่บี งานตัดต่อ 5000', 'พี่บี', ['งานตัดต่อ|5000']],
    ['ทำใบเสนอราคาให้พี่ บี งานตัดต่อ 5000', 'พี่ บี', ['งานตัดต่อ|5000']],
    ['ทำใบเสนอราคาให้พี่หน่อย งานตัดต่อ 5000', '', ['งานตัดต่อ|5000']],
    ['ทำใบเสนอราคาให้พี่ งานตัดต่อ 5000', '', ['งานตัดต่อ|5000']],
    ['ทำใบเสนอราคาให้น้องเอ ค่าตัดต่อ 3000', 'น้องเอ', ['ค่าตัดต่อ|3000']],
    ['ทำใบเสนอราคาให้อาจารย์สมชาย ค่าบรรยาย 8000', 'อาจารย์สมชาย', ['ค่าบรรยาย|8000']],
    ['ทำใบเสนอราคาให้ อ.สมชาย ค่าบรรยาย 8000', 'อ.สมชาย', ['ค่าบรรยาย|8000']],
    ['ออกใบแจ้งหนี้ให้ Mr. John งานแปลเอกสาร 3000', 'Mr. John', ['งานแปลเอกสาร|3000']],
    ['ออกใบแจ้งหนี้ให้ Ms Anna งานแปล 3000', 'Ms Anna', ['งานแปล|3000']],
    ['ออกใบแจ้งหนี้ให้Mrs.Smith ค่าออกแบบ 2000', 'Mrs.Smith', ['ค่าออกแบบ|2000']],
    ['ทำใบเสนอราคาให้เจ๊แดง ค่าออกแบบเมนู 2500', 'เจ๊แดง', ['ค่าออกแบบเมนู|2500']],
    ['ทำใบเสนอราคาให้หมอ เอ ค่าถ่ายรูปคลินิก 4000', 'หมอ เอ', ['ค่าถ่ายรูปคลินิก|4000']],
    ['ทำใบเสนอราคาให้ ผศ.ดร.สมศรี ค่าที่ปรึกษา 10000', 'ผศ.ดร.สมศรี', ['ค่าที่ปรึกษา|10000']],
    ['ทำใบเสนอราคา ลูกค้าเฮียเอ ค่าป้าย 1500', 'เฮียเอ', ['ค่าป้าย|1500']],
    ['ทำใบเสนอราคา ตัดต่อให้พี่บี 5000', 'พี่บี', ['ตัดต่อ|5000']],
    ['ทำใบเสนอราคาให้นาย งานตัดต่อ 5000', '', ['งานตัดต่อ|5000']],
    // Never a client on their own: these are the work.
    ['ทำใบแจ้งหนี้ ครูสอนพิเศษ 3000', '', ['ครูสอนพิเศษ|3000']],
    ['ทำใบเสนอราคา Mission Impossible 5000', '', ['Mission Impossible|5000']],
  ] as const) assert.deepEqual(read(text), [client, items], text);
  assert.equal(parseLineDocumentCreate('ทำใบเสนอราคาให้พี่หน่อย')!.client.name, undefined, 'the speaker asking for one');
  assert.deepEqual(parseLineJobRequest('รับงาน ถ่ายรูปให้อาจารย์สมชาย 3000'), { intent: 'add_job', freshDraft: true, jobValue: 3000, jobName: 'ถ่ายรูป', jobClient: 'อาจารย์สมชาย' });
});

test('the empty card says what is missing and opens the form; nothing can be made yet', () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  const card = buildDocumentDraftCard(stored, ISSUER) as any;
  assert.equal(card.type, 'flex');
  assert.match(flex(card), /ยังไม่ได้กรอก/);
  assert.match(flex(card), /สตูดิโอตัวอย่าง/);
  assert.deepEqual(buttons(card), ['กรอกข้อมูล', 'สร้างเอกสาร', 'ยกเลิก']); // สร้างเอกสาร is always there; here it opens the form at what is missing
  assert.match(flex(card), new RegExp(`https://liff.line.me/1234567890-abcdefgh\\?draftKind=document&draftKey=${stored.id}`));
  assert.match(flex(card), new RegExp(`doc:cancel:${stored.id}`));
  assert.doesNotMatch(flex(card), /doc:create/);
  assert.deepEqual(documentMissing(stored.draft, ISSUER), ['ลูกค้า', 'รายการและราคา']);
  assert.deepEqual(documentMissing(stored.draft, { name: '' }), ['ข้อมูลผู้ออกเอกสาร', 'ลูกค้า', 'รายการและราคา']);
});

test('a complete draft offers สร้างเอกสาร first, the form to change it, and the total after taxes', () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ออกใบแจ้งหนี้ให้คุณบี ตัดต่อวิดีโอ 5 คลิป คลิปละ 1,500 เครดิต 30 วัน หัก 3%')!);
  const card = buildDocumentDraftCard(stored, ISSUER) as any;
  assert.deepEqual(buttons(card), ['สร้างเอกสาร', 'แก้ไข / กรอกเพิ่ม', 'ยกเลิก']);
  // สร้างเอกสาร opens the form to create at once, so the page can be sent as a picture too
  assert.match(flex(card), new RegExp(`draftKind=document&draftKey=${stored.id}&create=1`));
  const liff = process.env.LIFF_ID; delete process.env.LIFF_ID;
  try { assert.match(flex(buildDocumentDraftCard(stored, ISSUER)), new RegExp(`doc:create:${stored.id}`)); } // no form: a postback
  finally { process.env.LIFF_ID = liff; }
  assert.match(flex(card), /฿7,275\.00/); // 7,500 less 3% withheld
  assert.match(flex(card), /เครดิต/);
  assert.match(card.altText, /ใบแจ้งหนี้ แบบร่าง ฿7,275\.00/);
});

test('the issuer needs its name, address, 13-digit tax ID and phone; the card shows them or says what is missing', () => {
  assert.deepEqual(issuerMissing(ISSUER), []);
  assert.deepEqual(issuerMissing({ name: 'สตูดิโอตัวอย่าง' }), ['ที่อยู่', 'เลขผู้เสียภาษี', 'เบอร์โทร']);
  assert.deepEqual(issuerMissing({ ...ISSUER, taxId: '12345' }), ['เลขผู้เสียภาษี 13 หลัก']);
  assert.deepEqual(issuerMissing({ ...ISSUER, phone: '1234' }), ['เบอร์โทร']);
  const stored = newDocumentDraft(parseLineDocumentCreate('ออกใบแจ้งหนี้ให้คุณบี ตัดต่อวิดีโอ 5 คลิป คลิปละ 1,500')!);
  const complete = flex(buildDocumentDraftCard(stored, ISSUER));
  for (const text of ['99 ถนนสุขุมวิท กรุงเทพฯ 10110', 'เลขผู้เสียภาษี 0-1055-12345-67-8', 'โทร 089-999-9999']) assert.ok(complete.includes(text), text);
  // a saved business without its address, tax ID or phone: the card is not ready and says what to fill
  const partial = buildDocumentDraftCard(stored, { name: 'สตูดิโอตัวอย่าง', phone: '089-999-9999' }) as any;
  assert.match(flex(partial), /ยังไม่ได้กรอก ที่อยู่ · เลขผู้เสียภาษี/);
  assert.deepEqual(buttons(partial), ['กรอกข้อมูล', 'สร้างเอกสาร', 'ยกเลิก']);
  assert.match(partial.altText, /ยังไม่ได้กรอก ข้อมูลผู้ออกเอกสาร/);
  // the form's edits go over the saved profile: the logo and signature stay
  assert.deepEqual(mergeIssuerEdits({ name: 'เก่า', signatureUrl: 'data:image/png;base64,AAAA', logoUrl: 'data:image/png;base64,BBBB', logoHeight: 60 }, { name: ' ใหม่ ', taxId: '1234567890123' }),
    { name: 'ใหม่', address: '', phone: '', email: '', taxId: '1234567890123', bankName: '', bankAccount: '', bankAccountName: '', signatureUrl: 'data:image/png;base64,AAAA', logoUrl: 'data:image/png;base64,BBBB', logoHeight: 60 });
});

test('the saved document has the app เลขา draft shape: unsigned, numbered, dated, due after the credit days', () => {
  const draft = parseLineDocumentCreate('ออกใบแจ้งหนี้ให้คุณบี ตัดต่อวิดีโอ 5 คลิป คลิปละ 1,500 เครดิต 30 วัน หัก 3%')!;
  const issuer = documentIssuer({ name: 'สตูดิโอตัวอย่าง', taxId: '1234567890123', signatureUrl: 'data:image/png;base64,AAAA', logoUrl: 'https://x.test/logo.png' });
  const id = documentIdFor('0123456789abcdef');
  const record = buildLineDocumentRecord(draft, issuer, new Date('2026-10-30T08:00:00Z'), id);
  assert.equal(record.id, id);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(documentIdFor('0123456789abcdef'), id, 'the same draft always gives the same document');
  assert.equal(record.assistantDraft, true);
  assert.equal((record.issuer as any).signatureUrl, undefined, 'never the saved signature');
  assert.equal(record.issuer.logoUrl, 'https://x.test/logo.png');
  assert.match(record.documentNo, /^INV-2569-[0-9A-F]{8}$/);
  assert.deepEqual([record.createdDate, record.dueDate, record.paymentTerm, record.whtRate], ['2026-10-30', '2026-11-29', 'เครดิต 30 วัน', 3]);
  assert.doesNotThrow(() => validateChanges([{ table: 'cashflow_invoices', id: record.id, op: 'set', version: null, data: record as any }]));
  const card = buildDocumentCreatedCard(record) as any;
  // The kind is the CI-typeface title picture with a สร้างแล้ว pill; the words stay in the message's alt text.
  assert.match(card.altText, /สร้างใบแจ้งหนี้แล้ว/);
  assert.match(flex(card), /"text":"ใบแจ้งหนี้","size":"md"/);
  assert.match(flex(card), /"สร้างแล้ว"/);
  assert.match(flex(card), new RegExp(record.documentNo));
  assert.match(flex(card), /ดูเอกสาร · ดาวน์โหลด PDF/);
  assert.match(flex(card), /openPath=%2Finvoice%3Ftype%3Dinvoice%26document%3D/);
});

test('buttons come back as the chat commands; drafts expire and belong to one card', () => {
  assert.equal(decodeLineDocumentAction('doc:create:0123456789abcdef'), 'สร้างเอกสาร 0123456789abcdef');
  assert.equal(decodeLineDocumentAction('doc:cancel:0123456789abcdef'), 'ยกเลิกเอกสาร 0123456789abcdef');
  assert.equal(decodeLineDocumentAction('doc:create:nothex'), null);
  assert.equal(lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data: 'doc:create:0123456789abcdef' } } as any), 'สร้างเอกสาร 0123456789abcdef');
  assert.deepEqual(parseDocumentCommand('สร้างเอกสาร 0123456789abcdef'), { action: 'create', key: '0123456789abcdef' });
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!, new Date('2026-10-30T08:00:00Z'));
  const at = Date.parse('2026-10-30T08:00:00Z');
  assert.equal(isActiveDocumentDraft(stored, stored.id, at + 1000), true);
  assert.equal(isActiveDocumentDraft(stored, 'ffffffffffffffff', at + 1000), false);
  assert.equal(isActiveDocumentDraft(stored, stored.id, at + DOCUMENT_DRAFT_TTL_MS), false);
});

const userId = '11111111-1111-4111-8111-111111111111';
function lineDeps(calls: string[], user: UserRow): LineAssistantDependencies {
  return {
    async findUserByLineId() { calls.push('find'); return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async startDocument(_user, draft) { calls.push(`start:${draft.type}:${draft.client.name ?? ''}`); return { type: 'text', text: 'draft card' }; },
    async documentCommand(_user, command) { calls.push(`command:${command.action}:${command.key}`); return { type: 'text', text: 'done' }; },
    async findLineDocuments() { calls.push('search'); return { documents: [], hasMore: false }; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
  };
}

test('in LINE a document request never reaches the AI, and a search still searches', async () => {
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  for (const [message, expected] of [
    ['ขอใบเสนอราคาหน่อย', 'start:quotation:'],
    ['ออกใบแจ้งหนี้ 12 Ngam ยอด 4,000 งานรื้อกะบะปลูก', 'start:invoice:12 Ngam'],
    ['สร้างเอกสาร 0123456789abcdef', 'command:create:0123456789abcdef'],
    ['ยกเลิกเอกสาร 0123456789abcdef', 'command:cancel:0123456789abcdef'],
    ['ขอใบเสนอราคา คุณเอ', 'search'],
  ] as const) {
    const calls: string[] = [];
    await handleAssistantMessage('Uline', message, `op-${message}`, lineDeps(calls, { ...user }));
    assert.ok(calls.includes(expected), `${message}: ${calls.join(', ')}`);
    assert.ok(!calls.includes('ai'), `${message} must not call the AI`);
  }
});

// The LINE form's server side (draftKind document).
function response() {
  const state = { status: 200, body: null as any };
  const res = { setHeader() {}, status(status: number) { state.status = status; return res; }, json(body: unknown) { state.body = body; return res; } };
  return { res: res as any, state };
}
const requestId = '22222222-2222-4222-8222-222222222222';
function formHandler(stored: any, account: Record<string, unknown>, calls: Record<string, any[]>, saveResult: boolean | Error = true, owned = true) {
  return createLiffSubmitHandler({
    verifyLiffIdToken: async () => 'U-line-user',
    findUserByLineId: async () => ({ user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: { pendingDocumentDraft: stored } }) as any,
    checkLinkedAccountWriteAccess: async () => ({ allowed: true as const }),
    rateLimit: async () => undefined,
    isProUser: async () => true,
    sendLineMessagePayload: async (_to: string, message: any) => { (calls.sent ||= []).push(message); return true; },
    loadDocumentAccount: async () => ({ issuer: documentIssuer(account), issuerVersion: 4, profile: account }),
    saveLineDocument: async (_owner: string, record: any, issuer: any) => { (calls.saved ||= []).push({ record, issuer }); if (saveResult instanceof Error) throw saveResult; return saveResult; },
    clearDocumentDraft: async () => { (calls.cleared ||= []).push(true); },
    ownDocumentSummary: async (_owner: string, id: string) => { (calls.owned ||= []).push(id); return owned ? { documentNo: 'QT-2569-ABCDEF12' } : null; },
    storeDocumentImage: async (_owner: string, id: string, bytes: Uint8Array) => { (calls.stored ||= []).push({ id, size: bytes.length }); return `https://storage.example.test/${id}.jpg?token=x`; },
  } as any);
}
const form = { type: 'quotation', client: { name: 'บริษัท แบรนด์เอ', address: '', taxId: '', branch: '', phone: '' },
  items: [{ description: 'ถ่ายรูปสินค้า', quantity: 20, unit: 'รูป', price: 300 }], vatRate: 0, whtRate: 0, creditTerm: 30, note: '' };

test('the form loads the current draft with the saved issuer, and an old card is refused', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  const calls: Record<string, any[]> = {};
  const { res, state } = response();
  await formHandler(stored, { ...ISSUER, signatureUrl: 'data:image/png;base64,AAAA' }, calls)({ method: 'POST', body: { idToken: 't', action: 'load-draft', draftKind: 'document', draftKey: stored.id } } as any, res);
  assert.equal(state.status, 200);
  assert.deepEqual([state.body.kind, state.body.draft.type], ['document', 'quotation']);
  assert.deepEqual(state.body.issuer, { ...ISSUER, email: '', bankName: '', bankAccount: '', bankAccountName: '' }, 'every field the form shows, never the signature');
  const old = response();
  await formHandler(stored, { name: 'สตูดิโอตัวอย่าง' }, calls)({ method: 'POST', body: { idToken: 't', action: 'load-draft', draftKind: 'document', draftKey: 'ffffffffffffffff' } } as any, old.res);
  assert.equal(old.state.status, 409);
});

// The forms follow the LINE chat (owner, 2026-11-13: the draft form said "ฟีเจอร์นี้ต้องใช้แพ็กเกจ Pro" on a free account the
// chat had just made the card for, "ปลดให้หมด"): every account while the free allowance is on, Pro only while it is off.
test('a free account opens the form while the free allowance is on; with it off the form is Pro only, as before', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  const freeHandler = (calls: Record<string, any[]>) => createLiffSubmitHandler({ ...(formHandler as any).deps, verifyLiffIdToken: async () => 'U-line-user',
    findUserByLineId: async () => ({ user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: { pendingDocumentDraft: stored } }) as any,
    checkLinkedAccountWriteAccess: async () => ({ allowed: true as const }), rateLimit: async () => undefined,
    isProUser: async () => { (calls.pro ||= []).push(true); return false; },
    loadDocumentAccount: async () => ({ issuer: documentIssuer(ISSUER), issuerVersion: 4, profile: ISSUER }) } as any);
  const before = process.env.FREE_MONTHLY_TOKENS;
  try {
    process.env.FREE_MONTHLY_TOKENS = '200';
    const open = response();
    await freeHandler({})({ method: 'POST', body: { idToken: 't', action: 'load-draft', draftKind: 'document', draftKey: stored.id } } as any, open.res);
    assert.equal(open.state.status, 200, 'free account, free allowance on');
    delete process.env.FREE_MONTHLY_TOKENS;
    const shut = response();
    await freeHandler({})({ method: 'POST', body: { idToken: 't', action: 'load-draft', draftKind: 'document', draftKey: stored.id } } as any, shut.res);
    // The forms are every account's since 2026-12-03 (owner): open with the allowance off too.
    assert.equal(shut.state.status, 200, 'free account, free allowance off');
  } finally {
    if (before === undefined) delete process.env.FREE_MONTHLY_TOKENS; else process.env.FREE_MONTHLY_TOKENS = before;
  }
});

test('the form saves one document for its draft, clears the draft, and sends the created card', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  const calls: Record<string, any[]> = {};
  const { res, state } = response();
  await formHandler(stored, ISSUER, calls)({ method: 'POST', body: { idToken: 't', action: 'confirm-draft', draftKind: 'document', draftKey: stored.id, requestId, document: form } } as any, res);
  assert.equal(state.status, 200, JSON.stringify(state.body));
  assert.equal(state.body.ok, true);
  assert.match(state.body.documentNo, /^QT-\d{4}-[0-9A-F]{8}$/);
  const { record, issuer } = calls.saved[0];
  assert.equal(record.id, documentIdFor(stored.id));
  assert.deepEqual([record.client.name, record.items[0].quantity, record.items[0].price, record.paymentTerm], ['บริษัท แบรนด์เอ', 20, 300, 'เครดิต 30 วัน']);
  assert.equal(issuer, undefined, 'the saved issuer is kept as it is');
  assert.equal(calls.cleared.length, 1);
  // The card, then in the same push which link it is and the link alone (owner, 2026-12-09).
  assert.equal(calls.sent[0].length, 3);
  const [card, intro, link] = calls.sent[0];
  assert.match(card.altText, /สร้างใบเสนอราคาแล้ว/);
  assert.match(JSON.stringify(card.contents), /"text":"ใบเสนอราคา","size":"md"/);
  assert.match(record.approvalLink.code, /^[A-Za-z0-9]{12}$/, 'saved with its client link');
  assert.equal(record.approvalLink.revision, quoteRevision(record), 'for the version saved');
  assert.equal(intro.type, 'text');
  assert.equal(intro.text, `ลิงก์ให้ลูกค้าเซ็นใบเสนอราคา ${record.documentNo} ส่งต่อได้เลยครับ`);
  assert.equal(link.type, 'text');
  assert.match(link.text, new RegExp(`^https://[^/\\s]+/q/${record.approvalLink.code}$`), 'the link alone');
  assert.match(JSON.stringify(card.contents), /ยังไม่ได้ส่งให้ลูกค้า/, 'the card itself is as before');
  assert.doesNotMatch(JSON.stringify(card.contents), /line\.me\/R\/share/);
  assert.equal(state.body.document.id, record.id, 'the saved document goes back to be drawn as a picture');
});

// The real router in front of the form (the browser tests stand in for the server): a picture of the largest size the
// server keeps (1 MB) must reach the form's handler, not be refused as too large (it was, with the 16 KB default).
test('the router lets a full-size document picture through to the LINE form handler', async () => {
  const { Readable } = await import('node:stream');
  const { routeHandler } = await import('../backend/src/http/router');
  const keys = ['APP_URL', 'NODE_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  process.env.NODE_ENV = 'development'; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const call = async (body: Buffer) => {
    const req = Object.assign(Readable.from([body]), { method: 'POST', url: '/api/liff-submit', headers: { 'content-type': 'application/json', 'content-length': String(body.length) } });
    let status = 200; const headers: Record<string, unknown> = {};
    const res = { headersSent: false, setHeader: (key: string, value: unknown) => { headers[key] = value; }, getHeader: (key: string) => headers[key], hasHeader: (key: string) => key in headers,
      status(value: number) { status = value; return this; }, json() { this.headersSent = true; } };
    await routeHandler('liff-submit')(req as any, res as any);
    return status;
  };
  try {
    const picture = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1_000_000 - 4, 7)]).toString('base64');
    const body = Buffer.from(JSON.stringify({ action: 'document-image', draftKind: 'document', draftKey: '0123456789abcdef', image: picture }));
    assert.ok(body.length > 1_300_000);
    assert.equal(await call(body), 400, 'reached the handler (no LINE sign-in in this call), not refused as too large');
    assert.equal(await call(Buffer.alloc(1536 * 1024 + 1)), 413);
  } finally {
    for (const key of keys) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString('base64');
test('the picture of the new document goes into the chat, only for this draft’s own document and only as a real JPEG', async () => {
  const key = '0123456789abcdef';
  const calls: Record<string, any[]> = {};
  const { res, state } = response();
  await formHandler(undefined, { name: 'สตูดิโอตัวอย่าง' }, calls)({ method: 'POST', body: { idToken: 't', action: 'document-image', draftKind: 'document', draftKey: key, image: jpeg } } as any, res);
  assert.deepEqual([state.status, state.body.imageSent], [200, true], JSON.stringify(state.body));
  assert.deepEqual(calls.owned, [documentIdFor(key)]);
  assert.equal(calls.stored[0].id, documentIdFor(key));
  assert.deepEqual(calls.sent[0], { type: 'image', originalContentUrl: `https://storage.example.test/${documentIdFor(key)}.jpg?token=x`, previewImageUrl: `https://storage.example.test/${documentIdFor(key)}.jpg?token=x` });
  for (const image of ['not-base64!', Buffer.from('GIF89a' + 'x'.repeat(200)).toString('base64'), Buffer.alloc(1_100_000, 0xff).toString('base64')]) {
    const bad = response();
    await formHandler(undefined, { name: 'x' }, {})({ method: 'POST', body: { idToken: 't', action: 'document-image', draftKind: 'document', draftKey: key, image } } as any, bad.res);
    assert.equal(bad.state.status, 400);
  }
  const other = response();
  await formHandler(undefined, { name: 'x' }, {}, true, false)({ method: 'POST', body: { idToken: 't', action: 'document-image', draftKind: 'document', draftKey: key, image: jpeg } } as any, other.res);
  assert.equal(other.state.status, 404, 'not this account’s document');
});

const fullIssuer = { ...ISSUER, email: '', bankName: '', bankAccount: '', bankAccountName: '' };
const confirm = (document: unknown, stored: any) => ({ method: 'POST', body: { idToken: 't', action: 'confirm-draft', draftKind: 'document', draftKey: stored.id, requestId, document } }) as any;
test('the form must give the user’s business a name, address, tax ID and phone, and keeps it for the next document', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  for (const [account, issuer] of [[{ name: '' }, undefined], [{ name: 'สตูดิโอตัวอย่าง' }, undefined],
    [{ name: '' }, { ...fullIssuer, address: '' }], [{ name: '' }, { ...fullIssuer, taxId: '12345' }], [{ name: '' }, { ...fullIssuer, phone: '' }], [{ name: '' }, { ...fullIssuer, email: 'not-an-email' }]] as const) {
    const refused = response(); const calls: Record<string, any[]> = {};
    await formHandler(stored, account, calls)(confirm({ ...form, ...(issuer ? { issuer } : {}) }, stored), refused.res);
    assert.equal(refused.state.status, 400, JSON.stringify(issuer));
    assert.equal(calls.saved, undefined);
  }
  const calls: Record<string, any[]> = {};
  const { res, state } = response();
  await formHandler(stored, { name: '' }, calls)(confirm({ ...form, issuer: { ...fullIssuer, name: 'สตูดิโอใหม่', bankName: 'กสิกรไทย', bankAccount: '123-4-56789-0' } }, stored), res);
  assert.equal(state.status, 200, JSON.stringify(state.body));
  assert.deepEqual([calls.saved[0].record.issuer.name, calls.saved[0].record.issuer.address, calls.saved[0].record.issuer.bankAccount], ['สตูดิโอใหม่', ISSUER.address, '123-4-56789-0']);
  assert.deepEqual([calls.saved[0].issuer.profile.name, calls.saved[0].issuer.profile.taxId, calls.saved[0].issuer.version], ['สตูดิโอใหม่', ISSUER.taxId, 4]);
});

test('a saved business changed in the form is saved over the profile, keeping its logo and signature; unchanged, it is left alone', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  const account = { ...ISSUER, email: '', bankName: '', bankAccount: '', bankAccountName: '', signatureUrl: 'data:image/png;base64,AAAA', logoUrl: 'data:image/png;base64,BBBB' };
  const calls: Record<string, any[]> = {};
  await formHandler(stored, account, calls)(confirm({ ...form, issuer: { ...fullIssuer, phone: '02-111-2222' } }, stored), response().res);
  const { record, issuer } = calls.saved[0];
  assert.equal(record.issuer.phone, '02-111-2222');
  assert.equal(record.issuer.signatureUrl, undefined, 'the document itself is unsigned');
  assert.deepEqual([issuer.profile.phone, issuer.profile.signatureUrl, issuer.profile.logoUrl, issuer.profile.address], ['02-111-2222', account.signatureUrl, account.logoUrl, ISSUER.address]);
  const same: Record<string, any[]> = {};
  await formHandler(stored, account, same)(confirm({ ...form, issuer: fullIssuer }, stored), response().res);
  assert.equal(same.saved[0].issuer, undefined, 'nothing changed: the profile is not written');
});

test('the form refuses bad values, a changed type, and reports the Free plan limit as the app does', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!);
  for (const document of [{ ...form, items: [] }, { ...form, items: [{ ...form.items[0], price: 0 }] }, { ...form, vatRate: 10 }, { ...form, client: { ...form.client, name: '' } }, { ...form, type: 'invoice' }]) {
    const { res, state } = response();
    await formHandler(stored, ISSUER, {})({ method: 'POST', body: { idToken: 't', action: 'confirm-draft', draftKind: 'document', draftKey: stored.id, requestId, document } } as any, res);
    assert.equal(state.status, 400, JSON.stringify(document));
  }
  const quota = Object.assign(new Error('ใช้สิทธิ์ออกเอกสารฟรีครบ 10 ใบในเดือนนี้แล้ว'), { status: 402 });
  const { res, state } = response();
  await formHandler(stored, ISSUER, {}, quota)({ method: 'POST', body: { idToken: 't', action: 'confirm-draft', draftKind: 'document', draftKey: stored.id, requestId, document: form } } as any, res);
  assert.deepEqual([state.status, state.body.error], [402, quota.message]);
  const twice = response();
  await formHandler(stored, ISSUER, {}, false)({ method: 'POST', body: { idToken: 't', action: 'confirm-draft', draftKind: 'document', draftKey: stored.id, requestId, document: form } } as any, twice.res);
  assert.deepEqual([twice.state.status, twice.state.body.duplicate], [200, true]);
});

// Jobs in LINE (owner, 2026-10-30): a card every time, even when everything is there; nothing missing is asked as a
// question (the card's form takes it); details typed afterwards fill the draft.
import { parseLineJobRequest, parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';
import { applyDocumentFollowUp, splitClientWork } from '../backend/src/services/lineDocumentDraft';

test('a job in everyday words becomes a draft; several jobs or a date stay with เลขา', () => {
  assert.deepEqual(parseLineJobRequest('บันทึกงาน ถ่ายรูปให้ร้านบี 8,000 เครดิต 30 วัน หัก 3%'),
    { intent: 'add_job', freshDraft: true, jobCreditTerm: 30, jobWhtRate: 3, jobValue: 8000, jobName: 'ถ่ายรูป', jobClient: 'ร้านบี' });
  assert.deepEqual(parseLineJobRequest('รับงาน ออกแบบโลโก้ 5 ชิ้น ชิ้นละ 1,500 ยังไม่ได้รับเงิน'),
    { intent: 'add_job', freshDraft: true, jobPaymentStatus: 'pending', jobValue: 7500, jobName: 'ออกแบบโลโก้ 5 ชิ้น' });
  assert.deepEqual(parseLineJobRequest('จดงาน รีวิวสินค้า บริษัท แบรนด์เอ ยอด 5,000 รับเงินแล้ว'),
    { intent: 'add_job', freshDraft: true, jobPaymentStatus: 'paid', jobValue: 5000, jobName: 'รีวิวสินค้า', jobClient: 'บริษัท แบรนด์เอ' });
  assert.deepEqual(parseLineJobRequest('ได้งาน ตัดต่อ ให้คุณเอ 6000 มัดจำ 2000'),
    { intent: 'add_job', freshDraft: true, jobReceivedAmount: 2000, jobValue: 6000, jobPaymentStatus: 'partial', jobName: 'ตัดต่อ', jobClient: 'คุณเอ' });
  assert.deepEqual(parseLineJobRequest('มีงานใหม่ ตัดต่อวิดีโอ ให้คุณบี'), { intent: 'add_job', freshDraft: true, jobName: 'ตัดต่อวิดีโอ', jobClient: 'คุณบี' });
  assert.deepEqual(parseLineQuickDraft('บันทึกงานหน่อย'), { intent: 'add_job', freshDraft: true }, 'a bare request is the empty card, not a job named หน่อย');
  for (const text of ['บันทึกงาน รีวิว 2 งาน งานละ 5,000', 'บันทึกงาน รีวิวพรุ่งนี้ 5000', 'มีงานไหม', 'วันนี้มีอะไรบ้าง']) assert.equal(parseLineJobRequest(text), null, text);
  assert.deepEqual(splitClientWork('ให้คำปรึกษาการตลาด'), { client: '', work: 'ให้คำปรึกษาการตลาด' }, 'ให้ inside a word is not a client');
});

test('details typed after the job card fill its draft', () => {
  const pendingJob = { name: 'ถ่ายรูป', value: 8000 } as any;
  assert.deepEqual(parseLineQuickDraft('เครดิต 30 วัน', { pendingJob }), { intent: 'add_job', jobCreditTerm: 30, freshDraft: false });
  assert.deepEqual(parseLineQuickDraft('หัก 3%', { pendingJob }), { intent: 'add_job', jobWhtRate: 3, freshDraft: false });
  assert.deepEqual(parseLineQuickDraft('ให้ร้านบี', { pendingJob }), { intent: 'add_job', jobClient: 'ร้านบี', freshDraft: false });
  assert.deepEqual(parseLineQuickDraft('มัดจำ 2000', { pendingJob }), { intent: 'add_job', jobPaymentStatus: 'partial', jobReceivedAmount: 2000, freshDraft: false });
  assert.equal(parseLineQuickDraft('มัดจำ 9000', { pendingJob }), null, 'a deposit over the value is unclear');
  assert.deepEqual(parseLineQuickDraft('ยอด 6000 ยังไม่ได้รับเงิน', { pendingJob: { name: 'ตัดต่อวิดีโอ' } as any }),
    { intent: 'add_job', jobValue: 6000, jobPaymentStatus: 'pending', freshDraft: false });
  assert.equal(parseLineQuickDraft('เครดิต 30 วัน'), null, 'with no job open, credit words stay away from new records');
});

test('details typed after the document card fill the draft; other messages are left alone', () => {
  let draft = parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!;
  for (const text of ['ลูกค้า บริษัท แบรนด์เอ จำกัด', 'ที่อยู่ 88 ถนนพระราม 9 กรุงเทพฯ', 'เลขผู้เสียภาษี 0105-56123-4567', 'รายการ ถ่ายรูปสินค้า 20 รูป รูปละ 300', 'รายการ รีทัช 1000', 'VAT', 'หัก 3%', 'เครดิต 30 วัน']) {
    const next = applyDocumentFollowUp(draft, text);
    assert.ok(next, text); draft = next!;
  }
  assert.deepEqual(draft, { type: 'quotation', vatRate: 7, whtRate: 3, creditTerm: 30,
    client: { name: 'บริษัท แบรนด์เอ จำกัด', address: '88 ถนนพระราม 9 กรุงเทพฯ', taxId: '0105561234567' },
    items: [{ description: 'ถ่ายรูปสินค้า', quantity: 20, unit: 'รูป', price: 300 }, { description: 'รีทัช', quantity: 1, price: 1000 }] });
  assert.equal(applyDocumentFollowUp(draft, 'สวัสดีครับ'), null);
  assert.equal(applyDocumentFollowUp(draft, 'ยอด 500'), null, 'every line has a price already: unclear');
  const priced = applyDocumentFollowUp(parseLineDocumentCreate('ทำใบเสนอราคา ออกแบบโลโก้ ให้คุณบี')!, 'ยอด 8000')!;
  assert.equal(priced.items[0].price, 8000, 'an amount alone prices the one open line');
});

test('in LINE a typed detail goes to the newest draft card; a job request gets its card, not the AI', async () => {
  const stored = newDocumentDraft(parseLineDocumentCreate('ขอใบเสนอราคาหน่อย')!, new Date(Date.now() - 60_000));
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: { pendingDocumentDraft: stored } };
  const calls: string[] = [];
  const deps = { ...lineDeps(calls, user), async updateDocument(_user: UserRow, _stored: any, draft: any) { calls.push(`update:${draft.client.name}`); return { type: 'text' as const, text: 'card' }; } };
  await handleAssistantMessage('Uline', 'ลูกค้า ร้านบี', 'op-doc-follow', deps);
  assert.deepEqual(calls.filter(call => call.startsWith('update') || call === 'ai'), ['update:ร้านบี']);
  // a job draft started after the document takes the typed details instead
  const later = { ...user, notif_settings: { pendingDocumentDraft: stored, pendingJobDraft: { createdAt: new Date(Date.now() - 1000).toISOString(), draft: { name: 'ถ่ายรูป', value: 8000 } } } } as UserRow;
  const jobCalls: string[] = [];
  await handleAssistantMessage('Uline', 'ลูกค้า ร้านบี', 'op-job-follow', { ...lineDeps(jobCalls, later), async updateDocument() { jobCalls.push('update'); return { type: 'text' as const, text: 'card' }; },
    async saveJobDraft(u: UserRow, draft: any) { jobCalls.push(`job:${draft.client}`); u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; } } as any);
  assert.ok(jobCalls.includes('job:ร้านบี') && !jobCalls.includes('update'), jobCalls.join(', '));
  const aiCalls: string[] = [];
  await handleAssistantMessage('Uline', 'บันทึกงาน ถ่ายรูปให้ร้านบี 8,000 เครดิต 30 วัน', 'op-job', { ...lineDeps(aiCalls, { ...user, notif_settings: {} }),
    async saveJobDraft(u: UserRow, draft: any) { aiCalls.push(`job:${draft.name}:${draft.client}:${draft.value}:${draft.creditTerm}`); u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; } } as any);
  assert.ok(aiCalls.includes('job:งานถ่ายรูป:ร้านบี:8000:30') && !aiCalls.includes('ai'), aiCalls.join(', '));
});

import { buildLineDraftReview } from '../backend/src/services/lineDraftReview';
test('every job card has ยืนยันบันทึก; payment not said means not paid yet; missing details are said, not asked', async () => {
  const at = new Date().toISOString();
  const complete = buildLineDraftReview('job', { createdAt: at, draft: { name: 'ตัดต่อวิดีโอ', client: 'คุณบี', value: 6000 } }) as any;
  assert.deepEqual(buttons(complete), ['ยืนยันบันทึก', 'แก้ไขรายการ', 'ยกเลิก'], 'no payment said: still complete');
  assert.match(flex(complete), /ยังไม่ได้รับเงิน/);
  const open = buildLineDraftReview('job', { createdAt: at, draft: { name: 'ตัดต่อวิดีโอ' } }) as any;
  assert.deepEqual(buttons(open), ['เติมข้อมูล / แก้ไข', 'ยืนยันบันทึก', 'ยกเลิก']);
  // pressing ยืนยันบันทึก on it says what is missing and shows the card again
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: { pendingJobDraft: { createdAt: at, draft: { name: 'ตัดต่อวิดีโอ' } } } };
  const { lineDraftKey } = await import('../backend/src/services/lineDraftReview');
  const key = lineDraftKey('job', user.notif_settings!.pendingJobDraft as any);
  const reply = await handleAssistantMessage('Uline', `ยืนยันบันทึกงาน ${key}`, 'op-confirm-open', lineDeps([], user)) as any[];
  assert.match(reply[0].text, /ขาดมูลค่างาน/);
  assert.equal(reply[1].type, 'flex');
  // A job typed without payment is saved as it was said, not paid yet (owner, 2026-12-03: "ถามแค่ข้อมูลที่มันจำเป็น"), with a
  // note that more can be told; the kind of work alone becomes its name.
  const persisted: any[] = [];
  const done = await handleAssistantMessage('Uline', 'บันทึกงาน ตัดต่อวิดีโอ ให้คุณบี 6000', 'op-no-payment', { ...lineDeps([], { ...user, notif_settings: {} }),
    async saveJobDraft(u: UserRow, draft: any) { u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; },
    async clearJobDraft() {}, async persistJob(_u: UserRow, job: any) { persisted.push(job); return true; } } as any) as any[];
  assert.equal(persisted.length, 1);
  assert.deepEqual([persisted[0].name, persisted[0].client, persisted[0].value, persisted[0].paymentStatus, persisted[0].isPosted], ['งานตัดต่อวิดีโอ', 'คุณบี', 6000, 'unpaid', false]);
  // The card alone (owner, 2026-12-22: "เอาข้อความออกให้เพิ่มแค่การ์ดพอ"); แก้ไขงาน on it opens the job to add more.
  assert.deepEqual(done.map(message => message.type), ['flex']);
  assert.match(JSON.stringify(done[0]), /"label":"แก้ไขงาน"/);
});


// Only what cannot be saved without is asked (owner, 2026-12-03): a job's name and value, an expense's name and amount; the
// typed answer fills it and the record is saved at once.
test('a job or expense missing its name or amount asks only that; the typed answer saves it', async () => {
  const keep = (field: 'pendingJobDraft' | 'pendingExpenseDraft') => async (u: UserRow, draft: any, fresh: boolean) => {
    const before = (u.notif_settings as any)?.[field]?.draft ?? {};
    u.notif_settings = { ...u.notif_settings, [field]: { createdAt: new Date().toISOString(), draft: fresh ? draft : { ...before, ...draft } } };
  };
  const clear = (field: string) => async (u: UserRow) => { const rest: any = { ...u.notif_settings }; delete rest[field]; u.notif_settings = rest; };
  const persisted: any[] = [];
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const deps = { ...lineDeps([], user), saveJobDraft: keep('pendingJobDraft'), saveExpenseDraft: keep('pendingExpenseDraft'),
    clearJobDraft: clear('pendingJobDraft'), clearExpenseDraft: clear('pendingExpenseDraft'),
    async persistJob(_u: UserRow, job: any) { persisted.push(job); return true; }, async persistExpense(_u: UserRow, expense: any) { persisted.push(expense); return true; } } as any;
  const first = await handleAssistantMessage('Uline', 'บันทึกงาน A', 'op-ask-1', deps) as any[];
  assert.equal(first.length, 1);
  assert.match(first[0].text, /^“A” ค่าจ้างเท่าไรครับ/);
  const answered = await handleAssistantMessage('Uline', 'ค่าจ้าง 5000', 'op-ask-2', deps) as any[];
  assert.deepEqual([persisted[0].name, persisted[0].value, persisted[0].client], ['A', 5000, '']);
  assert.equal(answered[0].type, 'flex');
  assert.doesNotMatch(JSON.stringify(answered), /ลูกค้าคือใคร|หัก ณ ที่จ่ายไหม/);
  // "บันทึกงาน" alone: its empty card with the form, and the name question under it.
  const bare = await handleAssistantMessage('Uline', 'บันทึกงาน', 'op-ask-3', deps) as any[];
  assert.equal(bare[0].type, 'flex');
  assert.match(bare[1].text, /^งานนี้ชื่ออะไรครับ/);
  // An expense the same way: saved once the amount is there, its category from the words or อื่นๆ, never asked.
  user.notif_settings = {};
  const spent = await handleAssistantMessage('Uline', 'บันทึกรายจ่าย ค่ากาแฟ', 'op-ask-5', deps) as any[];
  assert.match(spent[0].text, /^“ค่ากาแฟ” จ่ายไปเท่าไรครับ/);
  const card = await handleAssistantMessage('Uline', '120', 'op-ask-6', deps) as any[];
  assert.deepEqual([persisted.at(-1).name, persisted.at(-1).amount, persisted.at(-1).category], ['ค่ากาแฟ', 120, 'อาหาร']);
  assert.equal(card[0].type, 'flex');
  user.notif_settings = {};
  await handleAssistantMessage('Uline', 'ซื้อของขวัญ 2500', 'op-ask-7', deps);
  assert.equal(persisted.at(-1).category, 'อื่นๆ');
});

test('a short answer is a name only when the open card has none, never a command or a question', async () => {
  const { parseLineQuickDraft } = await import('../backend/src/services/lineQuickDraft');
  assert.deepEqual(parseLineQuickDraft('ตัดต่อวิดีโอ', { pendingJob: {} as any }), { intent: 'add_job', jobName: 'ตัดต่อวิดีโอ', freshDraft: false });
  assert.equal(parseLineQuickDraft('ตัดต่อวิดีโอ', { pendingJob: { name: 'A' } as any }), null, 'a card with a name keeps it');
  for (const text of ['รอรับเงิน', 'สรุปเดือนนี้', 'สวัสดีครับ', 'งานนี้ได้เท่าไร', 'ยกเลิก']) assert.equal(parseLineQuickDraft(text, { pendingJob: {} as any }), null, text);
  assert.deepEqual(parseLineQuickDraft('มูลค่างาน 5,000', { pendingJob: { name: 'A' } as any }), { intent: 'add_job', jobValue: 5000, freshDraft: false });
});

// Every add command in LINE gets its card (owner, 2026-10-30: "ใบแจ้งหนี้กับใบเสร็จยังถามปกติอยู่ ... ทั้งหมดเลยที่เป็น
// คำสั่งให้เพิ่ม ต้องเพิ่มการ์ดมา"), and every document its picture: quotations, invoices, receipts and tax invoices alike.
import { isReceiptType, isTaxType } from '../backend/src/services/lineDocumentDraft';

test('every document the app makes is read from everyday words; a lookup still searches', () => {
  for (const [text, type] of [
    ['ขอใบแจ้งหนี้ให้คุณเอ', 'invoice'], ['ออกบิล', 'invoice'], ['เปิดบิล', 'invoice'], ['วางบิลคุณเอ 5000', 'invoice'], ['เพิ่มใบแจ้งหนี้', 'invoice'], ['อยากออกใบแจ้งหนี้', 'invoice'],
    ['ทำใบเสร็จ', 'receipt'], ['ขอใบเสร็จหน่อย', 'receipt'], ['ออกใบเสร็จรับเงินให้คุณบี 3000', 'receipt'],
    ['สร้างใบกำกับภาษี', 'taxInvoice'], ['ออกใบเสร็จรับเงิน/ใบกำกับภาษี ให้คุณซี 2000', 'receiptTaxInvoice'], ['ออกใบกำกับภาษี/ใบเสร็จรับเงิน', 'receiptTaxInvoice'],
    ['ใบเสนอราคาใหม่', 'quotation'],
  ] as const) assert.equal(parseLineDocumentCreate(text)?.type, type, text);
  assert.deepEqual(parseLineDocumentCreate('ทำใบเสนอราคาใหม่')!.items, [], '"ใหม่" is not a line item');
  for (const text of ['ขอใบเสร็จ คุณบี', 'ขอใบแจ้งหนี้ คุณเอ', 'เปิดใบเสนอราคา QT-2569-001', 'บิล', 'ใบเสร็จ', 'ออกใบเสร็จจากใบแจ้งหนี้ INV-2569-AAAA1111']) {
    assert.equal(parseLineDocumentCreate(text), null, text);
  }
  const receipt = parseLineDocumentCreate('ออกใบเสร็จ คุณบี ค่าตัดต่อ 5000 รับเงินสดแล้ว')!;
  assert.deepEqual([receipt.client.name, receipt.items, receipt.paymentMethod], ['คุณบี', [{ description: 'ค่าตัดต่อ', quantity: 1, price: 5000 }], 'เงินสด']);
  assert.equal(parseLineDocumentCreate('ออกใบเสร็จให้คุณบี 3000 โอนแล้ว')!.paymentMethod, 'โอนเงิน');
  // A receipt with tax withheld: "ที่จ่าย" is part of the tax's name, and the tax is read (it used to be left in the item's name).
  const withheld = parseLineDocumentCreate('ออกใบเสร็จให้ร้านกาแฟดี ตัดคลิปโปรโมต 9,500 หัก ณ ที่จ่าย 3% โอนแล้ว')!;
  assert.deepEqual([withheld.whtRate, withheld.items[0].description, withheld.items[0].price, withheld.paymentMethod], [3, 'ตัดคลิปโปรโมต', 9500, 'โอนเงิน']);
  assert.equal(parseLineDocumentCreate('ออกใบเสร็จให้คุณบี ค่าตัดต่อ 5000 จ่ายแล้ว')!.items[0].description, 'ค่าตัดต่อ');
  assert.equal(parseLineDocumentCreate('ออกใบเสร็จให้คุณบี 3000 เครดิต 30 วัน')!.creditTerm, undefined, 'a receipt has no credit days');
  assert.equal(parseLineDocumentCreate('ทำใบกำกับภาษีให้ บริษัท เอ จำกัด ค่าออกแบบ 10000')!.vatRate, 7);
  assert.deepEqual([isReceiptType('receiptTaxInvoice'), isTaxType('receiptTaxInvoice'), isReceiptType('invoice'), isTaxType('receipt')], [true, true, false, false]);
});

test('each type is saved as the app saves it: its own number prefix, a receipt dated and paid, a tax invoice with VAT 7%', () => {
  const at = new Date('2026-10-30T08:00:00Z');
  for (const [type, prefix] of [['quotation', 'QT'], ['invoice', 'INV'], ['receipt', 'REC'], ['taxInvoice', 'TAX'], ['receiptTaxInvoice', 'RTX']] as const) {
    const record = buildLineDocumentRecord({ type, client: { name: 'คุณบี' }, items: [{ description: 'ตัดต่อ', quantity: 1, price: 5000 }], vatRate: 0, whtRate: 0, creditTerm: 30, paymentMethod: 'โอนเงิน' }, documentIssuer(ISSUER), at, documentIdFor(`0123456789abcd${type.length}0`));
    assert.match(record.documentNo, new RegExp(`^${prefix}-2569-[0-9A-F]{8}$`), type);
    assert.equal(record.vatRate, isTaxType(type) ? 7 : 0, type);
    assert.deepEqual([record.paidDate, record.paymentMethod, record.dueDate, record.paymentTerm],
      isReceiptType(type) ? ['2026-10-30', 'โอนเงิน', undefined, undefined] : [undefined, undefined, type === 'quotation' ? undefined : '2026-11-29', 'เครดิต 30 วัน'], type);
    assert.doesNotThrow(() => validateChanges([{ table: 'cashflow_invoices', id: record.id, op: 'set', version: null, data: record as any }]), type);
  }
  const card = buildDocumentDraftCard(newDocumentDraft(parseLineDocumentCreate('ออกใบเสร็จ คุณบี ค่าตัดต่อ 5000 โอนแล้ว')!), ISSUER) as any;
  assert.match(flex(card), /"text":"ใบเสร็จรับเงิน","size":"md"/);
  assert.match(card.altText, /ใบเสร็จรับเงิน/);
  assert.match(flex(card), /วันที่รับเงิน.*วันนี้/);
  assert.match(flex(card), /วิธีชำระ/);
  assert.match(flex(card), /โอนเงิน/);
  assert.doesNotMatch(flex(card), /เครดิต/);
  assert.deepEqual(buttons(card), ['สร้างเอกสาร', 'แก้ไข / กรอกเพิ่ม', 'ยกเลิก']);
  const created = buildDocumentCreatedCard(buildLineDocumentRecord(newDocumentDraft(parseLineDocumentCreate('ออกใบเสร็จ คุณบี ค่าตัดต่อ 5000 โอนแล้ว')!).draft, documentIssuer(ISSUER), at, documentIdFor('0123456789abcdef'))) as any;
  assert.match(created.altText, /สร้างใบเสร็จรับเงินแล้ว/);
  assert.match(flex(created), /"text":"ใบเสร็จรับเงิน","size":"md"/);
  assert.match(flex(created), /วันที่รับเงิน/);
  // typed afterwards: how it was paid; a tax invoice keeps its VAT
  assert.equal(applyDocumentFollowUp(parseLineDocumentCreate('ทำใบเสร็จ')!, 'เงินสด')!.paymentMethod, 'เงินสด');
  assert.equal(applyDocumentFollowUp(parseLineDocumentCreate('สร้างใบกำกับภาษี')!, 'ไม่มี VAT')!.vatRate, 7);
});

test('the form saves a receipt with its date and method, and a tax invoice always with VAT 7%', async () => {
  for (const [type, extra, expected] of [
    ['receipt', { paidDate: '2026-10-29', paymentMethod: 'พร้อมเพย์', creditTerm: 30 }, { paidDate: '2026-10-29', paymentMethod: 'พร้อมเพย์', paymentTerm: undefined }],
    ['taxInvoice', { vatRate: 0 }, { vatRate: 7 }],
    ['receiptTaxInvoice', { paidDate: '2026-10-30' }, { vatRate: 7, paidDate: '2026-10-30' }],
  ] as const) {
    const stored = newDocumentDraft({ type, client: {}, items: [], vatRate: isTaxType(type) ? 7 : 0, whtRate: 0 });
    const calls: Record<string, any[]> = {};
    const { res, state } = response();
    await formHandler(stored, ISSUER, calls)(confirm({ ...form, type, ...extra }, stored), res);
    assert.equal(state.status, 200, `${type}: ${JSON.stringify(state.body)}`);
    assert.match(calls.saved[0].record.documentNo, /^(REC|TAX|RTX)-/);
    for (const [key, value] of Object.entries(expected)) assert.equal(calls.saved[0].record[key], value, `${type} ${key}`);
  }
  const stored = newDocumentDraft({ type: 'receipt', client: {}, items: [], vatRate: 0, whtRate: 0 });
  const bad = response();
  await formHandler(stored, ISSUER, {})(confirm({ ...form, type: 'receipt', paidDate: '30/10/2026' }, stored), bad.res);
  assert.equal(bad.state.status, 400);
});

test('in LINE invoices, receipts and tax invoices open their card, never the AI', async () => {
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  for (const [message, expected] of [['ออกใบเสร็จให้คุณบี 3000', 'start:receipt:คุณบี'], ['ขอใบแจ้งหนี้ให้คุณเอ', 'start:invoice:คุณเอ'], ['วางบิล', 'start:invoice:'], ['สร้างใบกำกับภาษี', 'start:taxInvoice:']] as const) {
    const calls: string[] = [];
    await handleAssistantMessage('Uline', message, `op-${message}`, lineDeps(calls, { ...user }));
    assert.ok(calls.includes(expected) && !calls.includes('ai'), `${message}: ${calls.join(', ')}`);
  }
});

test('an expense in everyday words is its card; the bare request is the empty card; a question is not an expense', async () => {
  for (const [text, name, value] of [['จดรายจ่าย ค่ากาแฟ 80', 'ค่ากาแฟ', 80], ['ลงรายจ่าย ค่าไฟ 1200', 'ค่าไฟ', 1200], ['บันทึกค่าใช้จ่าย ค่าเน็ต 599', 'ค่าเน็ต', 599],
    ['ค่าใช้จ่าย ค่าเช่า 8000', 'ค่าเช่า', 8000], ['ซื้อกล้อง 25000', 'ซื้อกล้อง', 25000], ['เสียค่าจอดรถ 60', 'ค่าจอดรถ', 60], ['มีรายจ่าย ค่าโฆษณา 3000', 'ค่าโฆษณา', 3000],
    ['ช่วยบันทึกรายจ่าย ค่ากาแฟ 80', 'ค่ากาแฟ', 80]] as const) {
    const draft = parseLineQuickDraft(text);
    assert.deepEqual([draft?.intent, draft?.expenseName, draft?.expenseAmount], ['add_expense', name, value], text);
  }
  for (const text of ['เพิ่มรายจ่าย', 'บันทึกรายจ่ายหน่อย', 'รายจ่ายใหม่', 'ขอบันทึกรายจ่ายหน่อย']) assert.deepEqual(parseLineQuickDraft(text), { intent: 'add_expense', freshDraft: true }, text);
  for (const text of ['รายจ่ายเดือนนี้', 'ค่าใช้จ่ายประจำ', 'รายจ่ายทั้งหมด', 'จ่ายแล้ว', 'ซื้อของให้แม่']) assert.equal(parseLineQuickDraft(text), null, text);
  // the empty card goes out with its form, not to the AI
  const calls: string[] = [];
  const user: UserRow = { user_id: userId, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const reply = await handleAssistantMessage('Uline', 'เพิ่มรายจ่าย', 'op-expense-empty', { ...lineDeps(calls, user),
    async saveExpenseDraft(u: UserRow, draft: any) { calls.push(`expense:${draft.name ?? ''}`); u.notif_settings = { ...u.notif_settings, pendingExpenseDraft: { createdAt: new Date().toISOString(), draft } }; } } as any) as any;
  assert.ok(calls.includes('expense:') && !calls.includes('ai'), calls.join(', '));
  const cards = (Array.isArray(reply) ? reply : [reply]).filter((message: any) => message.type === 'flex');
  assert.equal(cards.length, 1);
  assert.ok(buttons(cards[0]).includes('ยืนยันบันทึก'));
});
