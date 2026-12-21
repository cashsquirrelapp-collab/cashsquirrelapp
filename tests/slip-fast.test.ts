import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, ownSides, parseSlipRead, slipDirection, slipFast, slipInstructions } from '../backend/src/ai/slipFast.js';
import type { Provider, ToolCall } from '../backend/src/ai/types.js';

const usage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 120, thinkingTokens: 0 };
const provider = (text: string): Provider => ({ name: 'anthropic', run: async request => {
  assert.equal(request.tools.length, 0, 'one short request, no tools');
  assert.equal(request.turns[0].attachments?.length, 1);
  return { provider: 'anthropic', model: 'claude-sonnet-5-5', text, usage, toolCalls: [], cards: [], steps: 1 } as never;
} });
const user = { user_id: 'u1', jobs: [], expenses: [{ id: 'e0', name: 'เก่า', account: { bank: 'kbank', last4: '8348' } }], settings: {}, issuer_profile: { name: 'สตูดิโอตัวอย่าง', bankAccountName: 'นาย สมชาย ใจดี', bankAccount: '123-4-56789-0' } } as never;
const file = { name: 'slip.jpg', mimeType: 'image/jpeg', data: 'AAAA' } as never;
const read = (over: Record<string, unknown> = {}) => JSON.stringify({ is_slip: true, amount: 82, date: '2026-11-27', sender_name: 'นาย สมชาย จ***', sender_bank: 'กสิกรไทย', sender_last4: '8348',
  receiver_name: 'แกร็บแท็กซี่ (ประเทศไทย)', receiver_bank: '', receiver_last4: '3150', reference: '046331509cr3m0cvm0FN', memo: '', category: 'ค่าเดินทาง/น้ำมัน', ...over });
const run = async (text: string) => {
  const calls: ToolCall[] = [];
  const out = await slipFast({ user, accountName: 'สมชาย', file, apiKey: 'k', model: 'claude-sonnet-5-5', tokenUsd: 0.004, now: new Date('2026-12-03T03:00:00Z'), provider: provider(text),
    execute: async call => { calls.push(call); return { result: { ok: true }, card: { kind: 'confirm', id: 'p_1', title: 'เพิ่มรายจ่าย', changes: [] } } as never; } });
  return { out, calls };
};

test('a slip of money paid out: one read, then the same expense tool with the slip\'s own facts', async () => {
  const { out, calls } = await run(`\`\`\`json\n${read()}\n\`\`\``);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'propose_add_expense');
  assert.deepEqual(calls[0].args, { name: 'แกร็บแท็กซี่ (ประเทศไทย)', amount: 82, category: 'ค่าเดินทาง/น้ำมัน', date: '2026-11-27',
    slip: { own_side: 'sender', bank_text: 'กสิกรไทย', account_last4: '8348', reference: '046331509cr3m0cvm0FN' } });
  assert.equal(out.reply?.cards.length, 1);
  assert.ok(out.reply!.tokens >= 1 && out.costUsd > 0);
  assert.equal(out.reply!.routing?.reason, 'slip_fast');
});

test('the memo names the expense, and an unknown category is worked out from the words, else อื่นๆ', async () => {
  const memo = await run(read({ memo: 'ค่าเน็ตบ้าน', receiver_name: 'ทรู', category: 'ไม่มีหมวดนี้' }));
  assert.equal(memo.calls[0].args.name, 'ค่าเน็ตบ้าน · ทรู');
  assert.equal(memo.calls[0].args.category, 'ค่าบริการ/สาธารณูปโภค');
  assert.equal(memo.calls[0].args.note, 'ค่าเน็ตบ้าน');
  const other = await run(read({ receiver_name: 'นาย ประคัลภ์ เรืองเดช', category: 'อื่นๆ' }));
  assert.equal(other.calls[0].args.category, 'อื่นๆ');
});

test('not for the short path (money in has its own path, see slip-income): not a slip, no amount, a date ahead, an answer that is not JSON', async () => {
  for (const text of [
    read({ is_slip: false }), read({ amount: null }), read({ date: '2026-12-25' }), read({ date: '2569-11-27' }), 'ขออภัย อ่านไม่ได้',
  ]) {
    const { out, calls } = await run(text);
    assert.equal(out.reply, null, text.slice(0, 80));
    assert.equal(calls.length, 0);
    assert.ok(out.costUsd > 0, 'the read is still paid for');
  }
});

test('names and sides', () => {
  assert.equal(nameKey('นาย นพรัตน์ น***'), nameKey('นพรัตน์ นาวะบุตร'));
  assert.equal(nameKey('น.ส. สมหญิง xxx'), 'สมหญิง');
  assert.equal(nameKey('x'), '');
  const own = ownSides(user, 'สมชาย');
  assert.ok(own.names.has('สมชาย') && own.names.has('สตูดิโอตัวอย่าง'));
  assert.ok(own.last4.has('7890') && own.last4.has('8348'));
  assert.equal(slipDirection(parseSlipRead(read())!, own), 'out');
  assert.equal(parseSlipRead(read({ amount: '6,000.00' }))!.amount, 6000);
  assert.equal(parseSlipRead(read({ sender_last4: 'XXX-X-XX879-1' }))!.sender_last4, '8791');
  assert.match(slipInstructions(['อื่นๆ'], '2026-12-03'), /subtract 543/);
});

// Owner, 2026-12-21: "รายการที่โอนให้กูอะมึงก็ไม่ต้องนับ". Money moved between the account's own accounts is answered by the short
// read itself, nothing prepared; it went on to a full read by เลขา before (10–20 s a picture, and a LINE set's card waited for it).
test('own to own: answered here in one line, nothing prepared, no full read', async () => {
  for (const text of [read({ receiver_name: 'นาย สมชาย จ***', receiver_last4: '0000' }), read({ receiver_name: 'ร้านค้า', receiver_last4: '7890' })]) {
    const { out, calls } = await run(text);
    assert.equal(calls.length, 0, 'nothing prepared');
    assert.deepEqual(out.reply?.cards, []);
    assert.match(out.reply?.text ?? '', /^สลิปนี้โอน ฿[\d,.]+ ระหว่างบัญชีของคุณเอง.*เลยไม่บันทึกเป็นรายรับหรือรายจ่ายครับ$/);
    assert.ok(out.costUsd > 0, 'the read is still paid for');
  }
});
