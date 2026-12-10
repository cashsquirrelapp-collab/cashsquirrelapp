import test from 'node:test';
import assert from 'node:assert/strict';
import { clientResponseText, quoteRevision, thaiShortDateTime } from '../shared/quoteApproval';
import { createToolbox } from '../backend/src/ai/tools';
import { memoryStores } from '../backend/src/ai/gateway';
import { executeAccountTool } from '../backend/src/ai/accountQueries';
import { shapeLineReply } from '../backend/src/ai/lineFormat';
import { weekPlan } from '../backend/src/ai/weekPlan';
import { buildSystemPrompt } from '../backend/src/ai/prompt';
import type { Invoice } from '../shared/types';

// Owner, 2026-12-10: the client had signed the quotation at 12:28 and the documents page said so, yet เลขา answered "ยังไม่มี
// การกดเซ็นยืนยัน" at 12:29: no tool told it. "ถ้ากูถามก็คือมึงต้องบอกว่าโอเคใบเสนอราคานี้เซ็นแล้ว". Synthetic documents only.

const OWNER = '55555555-5555-4555-8555-555555555555';
const base = (extra: Partial<Invoice> = {}): Invoice => ({
  id: 'q1', documentType: 'quotation', documentNo: 'QT-2569-0001', createdDate: '2026-12-10',
  issuer: { name: 'สตูดิโอตัวอย่าง', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' },
  client: { name: 'บริษัท ตัวอย่างโปรดักชัน', address: '', phone: '', email: '', taxId: '' },
  items: [{ id: 'i1', description: 'ถ่ายวิดีโอ', quantity: 1, price: 9000 }], vatRate: 0, whtRate: 0, note: '', ...extra,
} as unknown as Invoice);
const signed = (extra: Partial<Invoice> = {}) => {
  const doc = base(extra);
  return { ...doc, approval: { status: 'accepted' as const, name: 'คุณผู้เซ็นตัวอย่าง', at: '2026-12-10T05:28:00.000Z', revision: quoteRevision(doc) } };
};

test('the client\'s answer in words: signed with who and when, edited after, waiting, not sent; none for a receipt', () => {
  assert.equal(thaiShortDateTime('2026-12-10T05:28:00.000Z'), '10 ธ.ค. 69 12:28');
  assert.equal(clientResponseText(signed()), 'ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28');
  assert.equal(clientResponseText({ ...signed(), items: [{ id: 'i1', description: 'ถ่ายวิดีโอ', quantity: 1, price: 9500 }] } as Invoice), 'ลูกค้าเซ็นยืนยันแล้ว แต่เอกสารถูกแก้ไขหลังจากนั้น ต้องส่งลิงก์ใหม่');
  assert.equal(clientResponseText(base({ approvalLink: { code: 'AbCdEfGh2345', revision: 'x', expires: '2027-01-01T00:00:00Z' } })), 'ส่งลิงก์แล้ว รอลูกค้าเซ็นยืนยัน');
  assert.equal(clientResponseText(base({ approvalRequestedAt: '2026-12-10T01:00:00Z' })), 'ส่งลิงก์แล้ว รอลูกค้าเซ็นยืนยัน');
  assert.equal(clientResponseText(base()), 'ยังไม่ได้ส่งลิงก์ให้ลูกค้าเซ็นยืนยัน');
  const invoice = base({ documentType: 'invoice' });
  assert.equal(clientResponseText({ ...invoice, approval: { status: 'accepted', name: 'คุณผู้รับ', at: '2026-12-10T05:28:00.000Z', revision: quoteRevision(invoice) } } as Invoice), 'ลูกค้ากดรับทราบแล้ว โดย คุณผู้รับ เมื่อ 10 ธ.ค. 69 12:28');
  assert.equal(clientResponseText(base({ documentType: 'receipt' })), null);
});

test('เลขา reads it: search_documents rows and cards, account_data, the LINE card; a signed quotation is not waiting', async () => {
  const user = { user_id: OWNER, statuses: [], goals: [], expenses: [], settings: {}, jobs: [], invoices: [signed()] } as any;
  const execute = createToolbox({ user, ...memoryStores(), channel: 'line' });
  const found = await execute({ id: 's', name: 'search_documents', args: { type: 'quotation' } });
  const row = (found.result as any).rows?.[0] ?? (found.result as any).items?.[0];
  assert.equal(row.client_status, 'ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28');
  assert.match((found.result as any).note, /client_status is whether the client signed or acknowledged it/);
  const card = found.card as any;
  assert.equal(card.status, row.client_status);
  const line = JSON.stringify(shapeLineReply('ใบนี้ลูกค้าเซ็นแล้วครับ', [card], new Date('2026-12-10T05:30:00Z')).messages);
  assert.match(line, /"text":"สถานะ"/);
  assert.match(line, /ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28/);

  const listed = executeAccountTool('account_data', { domain: 'documents' }, user).result as any;
  assert.equal(JSON.stringify(listed).includes('ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง'), true);
  const one = executeAccountTool('account_data', { domain: 'documents', id: 'q1' }, user).result as any;
  assert.equal(one.document.client_status, 'ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28');

  // The week plan lists quotations still waiting: a signed one is not among them, an unsigned one of the same age is.
  const old = { createdDate: '2026-11-30' };
  const plan = weekPlan({ ...user, invoices: [signed({ id: 'a', documentNo: 'QT-A', ...old }), base({ id: 'b', documentNo: 'QT-B', ...old })] }, { now: new Date('2026-12-10T05:30:00Z') });
  assert.deepEqual(plan.quotes.map(quote => quote.number), ['QT-B']);
});

test('the prompt: a signature question is answered from client_status, never guessed', () => {
  for (const route of ['chat', 'action'] as const) {
    const prompt = buildSystemPrompt({ route, plan: 'pro', nowLocal: '10 ธ.ค. 2569 12:29', knowledge: 'K', accountContext: '{}', channel: 'line' });
    assert.match(prompt, /Whether the client signed or acknowledged a document \(เซ็นยัง, ยืนยันยัง, รับทราบยัง\): call search_documents and say its\n  client_status as written/);
    assert.match(prompt, /Without client_status, never say it is unsigned or waiting\./);
  }
});

test('a card says the status only once a link went out or the client answered; เลขา still reads "not sent"', async () => {
  const user = { user_id: OWNER, statuses: [], goals: [], expenses: [], settings: {}, jobs: [], invoices: [base()] } as any;
  const found = await createToolbox({ user, ...memoryStores() })({ id: 'n', name: 'search_documents', args: { type: 'quotation' } });
  assert.equal((found.card as any).status, undefined);
  assert.equal(JSON.stringify(found.result).includes('ยังไม่ได้ส่งลิงก์ให้ลูกค้าเซ็นยืนยัน'), true);
  assert.equal(clientResponseText(base(), { sentOnly: true }), null);
});
