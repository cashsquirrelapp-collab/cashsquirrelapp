import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { ensureDocumentClientLink, lineDocumentLinkReply, parseDocumentLinkRequest } from '../backend/src/services/documentClientLink';
import { handleAssistantMessage, type LineAssistantDependencies, type UserRow } from '../backend/src/services/lineAssistant';
import { createToolbox } from '../backend/src/ai/tools';
import { memoryStores } from '../backend/src/ai/gateway';
import { shapeLineReply } from '../backend/src/ai/lineFormat';
import { buildSystemPrompt } from '../backend/src/ai/prompt';
import { quoteRevision } from '../shared/quoteApproval';
import type { Invoice } from '../shared/types';

// A saved document's client link on request (owner, 2026-12-10, after เลขา in LINE answered "ส่งลิงก์หน้าเว็บให้ตรงๆ ไม่ได้":
// "ถ้ากูขอต้องทำให้กูได้นะ ไอ้ส่งลิงก์ไว้เสนอราคามา"). Synthetic accounts and documents, no network, no keys.

const saved = process.env.APP_URL;
process.env.APP_URL = 'https://preview.example.test';
after(() => { if (saved === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved; });

const OWNER = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-10T05:00:00Z');
const quotation = (extra: Partial<Invoice> = {}): Invoice => ({
  id: 'doc-1', documentType: 'quotation', documentNo: 'QT-2569-007', createdDate: '2026-12-08',
  issuer: { name: 'สตูดิโอตัวอย่าง', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' },
  client: { name: 'บริษัท ตัวอย่าง จำกัด', address: '', phone: '', email: '', taxId: '' },
  items: [{ id: 'i1', description: 'ถ่ายวิดีโอ', quantity: 1, price: 10000 }], vatRate: 0, whtRate: 0, note: '',
  ...extra,
} as unknown as Invoice);

/** The documents table of one account, as the server reads and writes it (cashflow_apply_changes checks the version). */
function fakeDatabase(rows: Record<string, { data: Invoice; version: number }>, options: { conflicts?: number } = {}) {
  const writes: { id: string; version: number; data: Invoice }[] = [];
  let conflicts = options.conflicts ?? 0;
  const database = {
    from(table: string) {
      assert.equal(table, 'cashflow_invoices');
      const filters: Record<string, string> = {};
      const query = {
        select() { return query; },
        eq(column: string, value: string) { filters[column] = value; return query; },
        async maybeSingle() {
          const row = filters.user_id === OWNER ? rows[filters.id] : undefined;
          return { data: row ? { data: row.data, version: row.version } : null, error: null };
        },
      };
      return query;
    },
    async rpc(name: string, args: { p_user_id: string; p_changes: { id: string; version: number; data: Invoice }[] }) {
      assert.equal(name, 'cashflow_apply_changes');
      assert.equal(args.p_user_id, OWNER);
      const [change] = args.p_changes;
      if (conflicts > 0) { conflicts--; rows[change.id] = { ...rows[change.id], version: rows[change.id].version + 1 }; return { data: false, error: null }; }
      if (rows[change.id].version !== change.version) return { data: false, error: null };
      writes.push(change);
      rows[change.id] = { data: change.data, version: change.version + 1 };
      return { data: true, error: null };
    },
  };
  return { database: database as any, writes, rows };
}

test('a link request is read by rules; other words about a link are left to เลขา', () => {
  for (const [text, type, query] of [
    ['ลิงก์ใบเสนอราคา', 'quotation', ''],
    ['ขอลิงก์ใบเสนอราคา', 'quotation', ''],
    ['ลิงค์ใบเสนอราคาหน่อย', 'quotation', ''],
    ['ลิงก์ใบเสนอราคามาให้หน่อย', 'quotation', ''],
    ['ส่งลิงก์ใบเสนอราคา คุณเอ ครับ', 'quotation', 'คุณเอ'],
    ['ขอลิงก์ใบแจ้งหนี้ INV-2569-003', 'invoice', 'INV-2569-003'],
    ['ลิงก์ให้ลูกค้าเซ็น', 'quotation', ''],
    ['ส่งลิงก์ให้ลูกค้าเซ็นใบเสนอราคา บริษัท บี', 'quotation', 'บริษัท บี'],
    ['ลิงก์ของใบเสร็จ ลูกค้า ซี', 'receipt', 'ซี'],
    ['link ใบวางบิล', 'invoice', ''],
  ] as const) {
    assert.deepEqual(parseDocumentLinkRequest(text), { type, query }, text);
  }
  // No document named: the conversation says which one, so เลขา answers.
  for (const text of ['ส่งลิงก์มาให้กูจะส่งให้ลูกค้า', 'ขอลิงก์', 'ใบเสนอราคา คุณเอ', 'ทำใบเสนอราคาให้หน่อย']) assert.equal(parseDocumentLinkRequest(text), null, text);
});

test('the link is the one the document keeps while unchanged, else a new one stamped on it with its version checked', async () => {
  const kept = quotation();
  const revision = quoteRevision(kept);
  const keptLink = { code: 'AbCdEfGh2345', revision, expires: '2027-01-30T00:00:00.000Z' };
  const unchanged = fakeDatabase({ 'doc-1': { data: { ...kept, approvalLink: keptLink }, version: 4 } });
  const same = await ensureDocumentClientLink(OWNER, 'doc-1', { database: unchanged.database, now: NOW });
  assert.deepEqual(same, { url: 'https://preview.example.test/q/AbCdEfGh2345', intro: 'ลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคา QT-2569-007 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ',
    kind: 'sign', documentNo: 'QT-2569-007', client: 'บริษัท ตัวอย่าง จำกัด' });
  assert.equal(unchanged.writes.length, 0, 'nothing is written when the link still works');

  // Edited since (another amount): the old code no longer matches, so a new one is made and saved on the document.
  const edited = fakeDatabase({ 'doc-1': { data: { ...quotation({ items: [{ id: 'i1', description: 'ถ่ายวิดีโอ', quantity: 1, price: 12000 }] as any }), approvalLink: keptLink }, version: 4 } });
  const fresh = await ensureDocumentClientLink(OWNER, 'doc-1', { database: edited.database, now: NOW });
  assert.equal(edited.writes.length, 1);
  const stamped = edited.writes[0].data.approvalLink!;
  assert.match(stamped.code, /^[A-Za-z0-9]{12}$/);
  assert.notEqual(stamped.code, keptLink.code);
  assert.equal(stamped.revision, quoteRevision(edited.writes[0].data));
  assert.equal(edited.writes[0].version, 4);
  assert.equal(edited.writes[0].data.approvalRequestedAt, undefined, 'the user sends it on: not marked as sent');
  assert.equal(fresh?.url, `https://preview.example.test/q/${stamped.code}`);

  // Saved on another device between the read and the write: read again and stamp the newer version.
  const busy = fakeDatabase({ 'doc-1': { data: quotation(), version: 1 } }, { conflicts: 1 });
  assert.ok(await ensureDocumentClientLink(OWNER, 'doc-1', { database: busy.database, now: NOW }));
  assert.equal(busy.writes[0].version, 2);

  // Another account's document, a group workspace, or no document: no link.
  assert.equal(await ensureDocumentClientLink('44444444-4444-4444-8444-444444444444', 'doc-1', { database: unchanged.database, now: NOW }), null);
  assert.equal(await ensureDocumentClientLink(`${OWNER}:group`, 'doc-1', { database: unchanged.database, now: NOW }), null);
  assert.equal(await ensureDocumentClientLink(OWNER, 'missing', { database: unchanged.database, now: NOW }), null);
});

test('LINE: the document named gets its link with no model; several and none named is left to เลขา', async () => {
  const reply = { url: 'https://preview.example.test/q/AbCdEfGh2345', intro: 'ลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคา QT-2569-007 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ', kind: 'sign' as const, documentNo: 'QT-2569-007', client: 'บริษัท ตัวอย่าง จำกัด' };
  const summary = (id: string) => ({ id, documentType: 'quotation' as const, documentNo: id, createdDate: '2026-12-08', clientName: 'บริษัท ตัวอย่าง จำกัด' });
  const ensured: string[] = [];
  const ensure = async (_owner: string, id: string) => { ensured.push(id); return reply; };

  const one = await lineDocumentLinkReply(OWNER, { type: 'quotation', query: '' }, { find: async () => ({ documents: [summary('d1')], hasMore: false }), ensure });
  assert.deepEqual(one, [{ type: 'text', text: `${reply.intro}\nลูกค้า: บริษัท ตัวอย่าง จำกัด` }, { type: 'text', text: reply.url }], 'the intro, then the link alone');

  const named = await lineDocumentLinkReply(OWNER, { type: 'quotation', query: 'ตัวอย่าง' }, { find: async () => ({ documents: [summary('d2'), summary('d3')], hasMore: false }), ensure });
  assert.equal(ensured.at(-1), 'd2', 'the newest match');
  assert.match((named![0] as any).text, /ถ้าไม่ใช่ใบนี้ พิมพ์ “ลิงก์ใบเสนอราคา” ตามด้วยเลขที่เอกสารหรือชื่อลูกค้า/);

  assert.equal(await lineDocumentLinkReply(OWNER, { type: 'quotation', query: '' }, { find: async () => ({ documents: [summary('d4'), summary('d5')], hasMore: false }), ensure }), null);
  assert.ok(!ensured.includes('d4'));

  const none = await lineDocumentLinkReply(OWNER, { type: 'invoice', query: '' }, { find: async () => ({ documents: [], hasMore: false }), ensure });
  assert.match((none![0] as any).text, /ยังไม่มีใบแจ้งหนี้.*พิมพ์ “ทำใบแจ้งหนี้”/);

  // In the LINE routing: before the AI, and on to เลขา when the rules leave it.
  const user: UserRow = { user_id: OWNER, jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const deps = (calls: string[], answer: Awaited<ReturnType<NonNullable<LineAssistantDependencies['documentLink']>>>): LineAssistantDependencies => ({
    async findUserByLineId() { return user; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async startDocument() { calls.push('start'); return { type: 'text', text: 'draft' }; },
    async documentLink(_owner, request) { calls.push(`link:${request.type}:${request.query}`); return answer; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
  });
  const linked: string[] = [];
  await handleAssistantMessage('Uline', 'ขอลิงก์ใบเสนอราคา คุณเอ', 'op-link-1', deps(linked, one));
  assert.deepEqual(linked, ['link:quotation:คุณเอ']);
  const left: string[] = [];
  await handleAssistantMessage('Uline', 'ลิงก์ใบเสนอราคา', 'op-link-2', deps(left, null));
  assert.deepEqual(left, ['link:quotation:', 'ai']);
});

test('เลขา: search_documents client_link makes the link of the first match and shows it as its own card', async () => {
  const docs = [quotation({ id: 'new', documentNo: 'QT-2569-009', createdDate: '2026-12-09' }), quotation({ id: 'old', documentNo: 'QT-2569-002', createdDate: '2026-11-02', client: { name: 'ร้านอื่น' } as any })];
  const user = { user_id: OWNER, statuses: [], goals: [], expenses: [], settings: {}, jobs: [], invoices: docs } as any;
  const asked: string[] = [];
  const execute = createToolbox({ user, ...memoryStores(), channel: 'line', clientLink: async id => {
    asked.push(id);
    return { url: 'https://preview.example.test/q/AbCdEfGh2345', intro: 'ลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคา QT-2569-009 ส่งลิงก์ด้านล่างให้ลูกค้าได้เลยครับ', kind: 'sign', documentNo: 'QT-2569-009', client: 'บริษัท ตัวอย่าง จำกัด' };
  } });
  const outcome = await execute({ id: 'd', name: 'search_documents', args: { type: 'quotation', client_link: true } });
  assert.deepEqual(asked, ['new']);
  const card = outcome.card as any;
  assert.equal(card.kind, 'client_link');
  assert.deepEqual([card.url, card.linkKind, card.number, card.client, card.amount], ['https://preview.example.test/q/AbCdEfGh2345', 'sign', 'QT-2569-009', 'บริษัท ตัวอย่าง จำกัด', '฿10,000']);
  assert.equal(outcome.extraCards, undefined, 'only the linked document');
  assert.match((outcome.result as any).note, /Never write the link yourself.*name another number or client/);

  // LINE: the intro with the client, then the link alone; never an address that is not the app's /q/ page.
  const shaped = shapeLineReply('ลิงก์ใบเสนอราคา QT-2569-009 ครับ', [card], NOW);
  assert.deepEqual(shaped.messages.slice(-2), [{ type: 'text', text: `${card.intro}\nลูกค้า: บริษัท ตัวอย่าง จำกัด` }, { type: 'text', text: card.url }]);
  assert.equal(shapeLineReply('x', [{ ...card, url: 'https://evil.example/q/AbCdEfGh2345/x' }], NOW).messages.some(message => (message as any).text?.includes('evil')), false);

  // Without the link maker (or when it fails): the document card, and a note to say so; nothing invented.
  const plain = createToolbox({ user, ...memoryStores() });
  const failed = await plain({ id: 'e', name: 'search_documents', args: { type: 'quotation', client_link: true } });
  assert.equal((failed.card as any).kind, 'document');
  assert.equal((failed.result as any).client_link, 'not_made');
  // A search without client_link makes no link.
  asked.length = 0;
  await execute({ id: 'f', name: 'search_documents', args: { type: 'quotation' } });
  assert.deepEqual(asked, []);
});

test('the prompt sends a link request to search_documents and never says a link cannot be sent', () => {
  for (const route of ['chat', 'action'] as const) {
    const prompt = buildSystemPrompt({ route, plan: 'pro', nowLocal: '10 ธ.ค. 2569 12:25', knowledge: 'K', accountContext: '{}', channel: 'line' });
    assert.match(prompt, /A link for the client \(ลิงก์ใบเสนอราคา, ส่งลิงก์ให้ลูกค้า, ลิงก์ให้ลูกค้าเซ็น\): call search_documents with client_link true/);
    assert.match(prompt, /Never say a link cannot be sent\./);
  }
});
