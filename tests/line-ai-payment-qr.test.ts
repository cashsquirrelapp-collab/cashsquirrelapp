import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { AssistantCard } from '../backend/src/ai/types';
import type { ToolContext } from '../backend/src/ai/tools';
import type { UserRow } from '../backend/src/services/lineAssistant';
import type { Invoice, InvoiceProfile } from '../shared/types';

// Owner, 2026-12-15, a LINE screenshot. "…งานปล่อยจอยที่เหมารวมแก้ใหม่เป็น 12 คลิป แล้วก็ของพี่คิดด้วย Behind … เอาราคาสองตัวนี้
// มาบวกกันแล้วก็ขอ QR Code แล้วเอาใบเสร็จมาให้กูด้วย" was answered "QR เลขาทำให้ไม่ได้ ไปพิมพ์ในแชต LINE นี้ว่า ขอ QR 11,800" and
// "ใบเสร็จเลขาออกให้ไม่ได้"; "คิวอาร์ยอด 11,800 บาทดิพร้อมใบแจ้งหนี้" got "QR … ตามนี้เลยจ้า" with no picture and "เดี๋ยวเลขา
// จัดให้ … รอตรวจการ์ด" with no card. Made-up names and numbers; no network, no keys.

const saved = { app: process.env.APP_URL, secret: process.env.SESSION_SECRET };
process.env.APP_URL = 'https://preview.example.test';
process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough-0123456789';
after(() => {
  if (saved.app === undefined) delete process.env.APP_URL; else process.env.APP_URL = saved.app;
  if (saved.secret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = saved.secret;
});

const QR_URL = 'https://preview.example.test/api/qr-picture?t=sealed-test_1';
const user = (id: string) => ({ user_id: id, statuses: [], goals: [], expenses: [], jobs: [
  { id: 'j1', name: '12 คลิป', client: 'ปล่อยจอย โปรดักชั่น', value: 10800, received: 0, pending: 10800, paymentStatus: 'unpaid' },
  { id: 'j2', name: 'ตัดต่อ Behind ร้องเพลง', client: 'พี่ต้นกล้า', value: 1000, received: 0, pending: 1000, paymentStatus: 'unpaid' },
], settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } }) as unknown as UserRow;

async function run(text: string, provider: (request: any, name: string) => Promise<{ text: string; cards: unknown[] }>, options: { channel?: 'line' | 'app'; history?: unknown[] } = {}) {
  const { memoryStores, runAssistant } = await import('../backend/src/ai/gateway');
  const { aiConfig } = await import('../backend/src/ai/config');
  const { emptyUsage } = await import('../backend/src/ai/types');
  const asked: { amount: number | null; note?: string }[] = [];
  const make = (name: 'gemini' | 'anthropic' | 'openai') => ({ name, async run(request: any) {
    const out = await provider(request, name);
    return { provider: name, model: request.model, text: out.text, usage: emptyUsage(), toolCalls: [], cards: out.cards, steps: 1 };
  } });
  const reply = await runAssistant({ user: user('88888888-8888-4888-8888-888888888888'), plan: 'pro', text, channel: options.channel ?? 'line', history: options.history ?? [] } as never, {
    config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite' }),
    ...memoryStores(), now: new Date('2026-12-15T07:40:00Z'),
    providers: { gemini: make('gemini'), anthropic: make('anthropic'), openai: make('openai') } as never,
    fetchImpl: async () => { throw new Error('network access forbidden'); },
    paymentQr: async (amount: number | null, note?: string) => { asked.push({ amount, ...(note ? { note } : {}) }); return { imageUrl: QR_URL, text: `QR ยอด ฿${amount} ครับ` }; },
  });
  return { reply, asked };
}
const hasTool = (request: any, name: string) => request.tools.some((tool: { name: string }) => tool.name === name);

test('LINE: two jobs added up and a QR asked: เลขา sends the QR picture itself, never "go type ขอ QR"', async () => {
  const offered: boolean[] = [];
  const { reply, asked } = await run('ปล่อยจอยที่เหมารวมเป็น 12 คลิป กับ Behind ร้องเพลง เอาราคาสองตัวนี้มาบวกกันแล้วก็ขอ QR Code', async request => {
    offered.push(hasTool(request, 'payment_qr'));
    const outcome = await request.execute({ id: 'q1', name: 'payment_qr', args: { amount: 11800, note: '2 งาน' } });
    assert.equal(outcome.result.ok, true, JSON.stringify(outcome.result));
    return { text: '10,800 + 1,000 = ฿11,800\n\nQR ยอดนี้ส่งต่อให้ลูกค้าได้เลยครับ', cards: [outcome.card] };
  });
  assert.equal(offered[0], true, 'payment_qr is offered in LINE when a QR is asked');
  assert.deepEqual(asked, [{ amount: 11800, note: '2 งาน' }]);
  const qr = reply.cards.filter(card => card.kind === 'payment_qr');
  assert.equal(qr.length, 1);
  assert.deepEqual(qr[0], { kind: 'payment_qr', imageUrl: QR_URL, amount: '฿11,800.00', text: 'QR ยอด ฿11800 ครับ' });
  const { shapeLineReply } = await import('../backend/src/ai/lineFormat');
  const messages = shapeLineReply(reply.text, reply.cards, new Date('2026-12-15T07:40:00Z')).messages;
  assert.equal(messages[0].type, 'text');
  const picture = messages.find(message => message.type === 'image') as { originalContentUrl: string } | undefined;
  assert.equal(picture?.originalContentUrl, QR_URL, 'the picture goes out under the answer');
  assert.equal(shapeLineReply('', [{ ...qr[0], imageUrl: 'https://elsewhere.example/x.png' } as AssistantCard]).messages.some(message => message.type === 'image'), false, 'only the app\'s own QR address');
});

test('payment_qr is not offered in the app, nor in LINE when no QR is talked about', async () => {
  const seen: boolean[] = [];
  const look = async (request: any) => { seen.push(hasTool(request, 'payment_qr')); return { text: 'ได้เลยครับ', cards: [] }; };
  await run('ขอ QR 2,000', look, { channel: 'app' });
  await run('เดือนนี้รับเงินไปเท่าไหร่', look);
  assert.deepEqual(seen, [false, false]);
  // A QR asked a moment ago keeps it for the next message.
  await run('ยอด 2,500 นะ', look, { history: [{ role: 'user', text: 'ขอคิวอาร์หน่อย' }, { role: 'assistant', text: 'ได้ครับ ยอดเท่าไหร่ดีครับ' }] });
  assert.equal(seen[2], true);
});

test('an answer that says a QR is here with no picture, or a card is coming with none, is caught and made for real', async () => {
  const { claimsQr, claimsCard } = await import('../backend/src/ai/gateway');
  for (const text of ['QR รับเงินยอด ฿11,800 ตามนี้เลยจ้า สแกนแล้วจ่ายโลด', 'คิวอาร์ส่งให้แล้วนะ', 'QR ยอด 2,000 ส่งต่อให้ลูกค้าได้เลย']) assert.equal(claimsQr(text), true, text);
  for (const text of ['ขอ QR 2,000 พิมพ์มาได้เลย', 'QR ใช้กับพร้อมเพย์เท่านั้น']) assert.equal(claimsQr(text), false, text);
  for (const text of ['ส่วนใบแจ้งหนี้ เดี๋ยวเลขาจัดให้แป๊บเดียว', 'รอตรวจการ์ดแล้วกดยืนยันได้เลยนะ']) assert.equal(claimsCard(text), true, text);
  for (const text of ['ใบแจ้งหนี้นี้ให้ลูกค้าคนไหนครับ', 'เดี๋ยวลองดูอีกทีนะครับ']) assert.equal(claimsCard(text), false, text);

  const told: string[] = [];
  const { reply, asked } = await run('คิวอาร์ยอด 11,800 บาทดิ', async request => {
    const check = JSON.stringify(request).includes('SYSTEM CHECK');
    told.push(hasTool(request, 'propose_add_job') ? (check ? 'action+check' : 'action') : 'chat');
    if (told.length === 1) return { text: 'QR รับเงินยอด ฿11,800 ตามนี้เลยจ้า สแกนแล้วจ่ายโลด', cards: [] };
    const outcome = await request.execute({ id: 'q2', name: 'payment_qr', args: { amount: 11800 } });
    return { text: 'QR ยอด ฿11,800 ครับ', cards: [outcome.card] };
  });
  assert.equal(told.length, 2, told.join(','));
  assert.equal(told[0], 'chat');
  assert.deepEqual(asked, [{ amount: 11800 }]);
  assert.equal(reply.cards.filter(card => card.kind === 'payment_qr').length, 1);
});

test('the same QR asked twice in one answer goes out once', async () => {
  const { reply } = await run('ขอ QR 3,000 กับใบแจ้งหนี้ให้หน่อย', async request => {
    const first = await request.execute({ id: 'q3', name: 'payment_qr', args: { amount: 3000 } });
    const second = await request.execute({ id: 'q4', name: 'payment_qr', args: { amount: 3000 } });
    return { text: 'QR ยอด ฿3,000 ครับ', cards: [first.card, second.card] };
  });
  assert.equal(reply.cards.filter(card => card.kind === 'payment_qr').length, 1);
});

test('LINE history keeps a QR sent with an answer, so a new amount right after it is the new QR', async () => {
  const { lineHistoryText } = await import('../backend/src/ai/crossChannel');
  const { parseQrFollowUp, totalFromReply } = await import('../backend/src/services/lineQr');
  const history = lineHistoryText('10,800 + 1,000 = ฿11,800', [{ kind: 'payment_qr', imageUrl: QR_URL, amount: '฿11,800.00', text: 'QR ยอด ฿11,800 ครับ' }] as never);
  assert.match(history, /\[ส่ง QR แล้ว: ยอด ฿11,800\.00\]$/);
  assert.deepEqual(parseQrFollowUp('2000 บาท', history), { amount: 2000 });
  assert.equal(totalFromReply(history), 11800);
});

test('a QR asked with no amount right after a total uses that total', async () => {
  const { totalFromReply } = await import('../backend/src/services/lineQr');
  const said = '10,800 + 1,000 = ฿11,800 (คิดจากงาน 12 คลิป ปล่อยจอย โปรดักชั่น กับ งาน ตัดต่อ Behind ร้องเพลง)\n\nQR เลขาทำให้ไม่ได้ ไปพิมพ์ว่า "ขอ QR 11,800" ได้เลย';
  assert.equal(totalFromReply(said), 11800);
  assert.equal(totalFromReply('ยอดรวม 3,500 บาทครับ'), 3500);
  assert.equal(totalFromReply('รวม 12 คลิป ส่งพรุ่งนี้'), null, 'a count is not a total');
  assert.equal(totalFromReply('งาน ก 1,000 กับงาน ข 2,000'), null, 'no total given');
  assert.equal(totalFromReply('งานแรกรวม 1,000 บาท งานที่สองรวม 2,000 บาท'), null, 'two totals: none guessed');
  assert.equal(totalFromReply(undefined), null);

  const { handleAssistantMessage } = await import('../backend/src/services/lineAssistant');
  const row = user('99999999-9999-4999-8999-999999999999') as UserRow & { notif_settings: Record<string, unknown> };
  row.notif_settings = { lineUserId: 'U1', chatHistory: [{ role: 'user', text: 'เอาราคาสองงานมาบวกกัน' }, { role: 'assistant', text: said }], chatHistoryUpdatedAt: new Date().toISOString() };
  const calls: string[] = [];
  const profile: InvoiceProfile = { name: 'สตูดิโอตัวอย่าง', address: '', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '', promptPayId: '0812345678' };
  const reply = await handleAssistantMessage('Uline', 'ขอคิวอาร์หน่อย', 'op-qr-total', {
    async findUserByLineId() { return row; },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return false; },
    async loadQrProfile() { calls.push('profile'); return profile; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
  } as never) as any;
  const messages = Array.isArray(reply) ? reply : reply.messages ?? [reply];
  assert.deepEqual(calls, ['profile'], 'rules alone, no AI');
  assert.equal(messages[0].type, 'image');
  assert.match(messages[1].text, /^QR ยอด ฿11,800 ครับ/);
});

test('receipts: เลขา prepares one (REC, the day the money came in, how) instead of saying it cannot', async () => {
  const { executeDocumentAction } = await import('../backend/src/ai/documentActions');
  const kept: { record: unknown }[] = [];
  const issuer: InvoiceProfile = { name: 'สตูดิโอตัวอย่าง', address: 'กรุงเทพฯ', phone: '', email: '', taxId: '', bankName: '', bankAccount: '', bankAccountName: '' };
  const context: ToolContext = { user: { user_id: '11111111-1111-4111-8111-111111111111', jobs: [], invoices: [], issuer_profile: issuer } as ToolContext['user'],
    now: new Date('2026-12-15T07:40:00Z'), proposals: { async save(proposal) { kept.push(proposal as never); } }, memory: { async remember() {} } };
  const reply = await executeDocumentAction('propose_add_document', { document_type: 'receipt', client: { name: 'ปล่อยจอย โปรดักชั่น' },
    items: [{ description: 'ตัดต่อวิดีโอ', quantity: 12, price: 900, unit: 'คลิป' }], payment_method: 'โอนเงิน' }, context);
  assert.equal(reply.card?.kind, 'confirm', JSON.stringify(reply.result));
  const doc = kept[0].record as Invoice;
  assert.equal(doc.documentType, 'receipt');
  assert.match(doc.documentNo, /^REC-2569-[A-F0-9]{8}$/);
  assert.equal(doc.paidDate, '2026-12-15');
  assert.equal(doc.paymentMethod, 'โอนเงิน');
  const card = reply.card as Extract<AssistantCard, { kind: 'confirm' }>;
  assert.match(card.title, /^สร้างใบเสร็จรับเงิน REC-/);
  assert.ok(card.changes.some(row => row.label === 'วันที่รับเงิน' && row.value === '2026-12-15'));
  assert.ok(card.changes.some(row => row.label === 'วิธีชำระ' && row.value === 'โอนเงิน'));
  const tax = await executeDocumentAction('propose_add_document', { document_type: 'taxInvoice', client: { name: 'ก' }, items: [{ description: 'x', quantity: 1, price: 1 }] }, context);
  assert.equal((tax.result as { ok?: boolean }).ok, false, 'a tax invoice is still made on the เอกสาร page');
});

test('routing: a QR with a document, "…ดิพร้อมใบแจ้งหนี้", goes to the route that can make the card', async () => {
  const { routeMessage } = await import('../backend/src/ai/router');
  assert.equal(routeMessage({ text: 'คิวอาร์ยอด 11,800 บาทดิพร้อมใบแจ้งหนี้' }), 'action');
  assert.equal(routeMessage({ text: 'ขอใบเสร็จด้วย' }), 'action');
  assert.equal(routeMessage({ text: 'ใบเสร็จทำยังไง' }), 'chat', 'a how-to question stays');
});

test('routing in production (v2): "…พร้อมใบแจ้งหนี้" is a document to make, on the model that makes it', async () => {
  const { decideRoute } = await import('../backend/src/ai/routingPolicy');
  const made = decideRoute({ text: 'คิวอาร์ยอด 11,800 บาทดิพร้อมใบแจ้งหนี้' }, 'v2');
  assert.equal(made.intent, 'document');
  assert.equal(made.tools, 'action');
  assert.equal(made.tier, 'smart');
  assert.equal(decideRoute({ text: 'ทำใบเสร็จดิ' }, 'v2').intent, 'document');
  assert.notEqual(decideRoute({ text: 'ใบแจ้งหนี้ล่าสุดยอดเท่าไหร่' }, 'v2').intent, 'document', 'a question about one stays a question');
});
