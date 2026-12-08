import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookForSlipQr, parseSlipQr, slipWarnings } from '../backend/src/ai/slipCheck.js';
import { NOT_MONEY_TEXT, SUSPICIOUS_TEXT, slipFast } from '../backend/src/ai/slipFast.js';
import { saveSlipCards } from '../backend/src/ai/lineSlipSave.js';
import type { Provider, ToolCall } from '../backend/src/ai/types.js';

// Owner, 2026-12-05: "ตรวจสลิปได้ไหมว่าอันนี้คือสลิปปลอมหรือสลิปจริง ... ถ้าสมมุติไม่ใช่สลิปเราก็จะไม่บันทึก หรือถ้าสลิปปลอมเราก็จะ
// บอกเตือน" (levels 1 and 2: no outside service). The pictures are made for the test: a slip-format QR, a PromptPay QR, none.
const picture = (name: string) => ({ name, mimeType: 'image/jpeg', data: readFileSync(new URL(`./fixtures/${name}`, import.meta.url)).toString('base64') });
const SCB_REF = '20261205153012345ABCDEFGH';

test('the slip QR gives the sending bank and the reference; other texts are not a slip QR', () => {
  assert.deepEqual(parseSlipQr(`0046000600000101030140225${SCB_REF}5102TH91049F2A`), { bank: 'SCB', bankCode: '014', ref: SCB_REF });
  assert.equal(parseSlipQr('00020101021129370016A000000677010111011300668123456785802TH530376463041234'), null, 'a PromptPay payment QR');
  assert.equal(parseSlipQr('https://example.com'), null);
  assert.equal(parseSlipQr(`0046000600000201030140225${SCB_REF}5102TH`), null, 'another API id');
});

test('the QR is read from the picture: a slip QR, another QR, none; a file that is not a JPEG is not judged', () => {
  const slip = lookForSlipQr(picture('slip-qr-scb.jpg'));
  assert.equal(slip.found, 'slip');
  assert.equal(slip.found === 'slip' && slip.qr.ref, SCB_REF);
  assert.equal(lookForSlipQr(picture('slip-qr-promptpay.jpg')).found, 'other');
  assert.equal(lookForSlipQr(picture('slip-no-qr.jpg')).found, 'none');
  assert.equal(lookForSlipQr({ mimeType: 'image/png', data: 'AAAA' }).found, 'unknown');
  assert.equal(lookForSlipQr({ mimeType: 'image/jpeg', data: 'AAAA' }).found, 'unknown');
});

test('warnings: another bank in the QR, no QR or a foreign QR on a bank slip; nothing for wallets, unknown banks or an unread picture', () => {
  const scb = { found: 'slip' as const, qr: { bank: 'SCB' as const, bankCode: '014', ref: SCB_REF } };
  assert.deepEqual(slipWarnings(scb, 'ไทยพาณิชย์'), []);
  assert.match(slipWarnings(scb, 'กสิกรไทย')[0], /ไม่ตรงกับที่พิมพ์บนสลิป \(กสิกรไทย\)/);
  assert.match(slipWarnings({ found: 'none' }, 'กสิกรไทย')[0], /ไม่พบ QR ตรวจสอบ/);
  assert.match(slipWarnings({ found: 'other' }, 'SCB')[0], /ไม่ใช่ QR ตรวจสอบของธนาคาร/);
  assert.deepEqual(slipWarnings({ found: 'none' }, 'TrueMoney Wallet'), []);
  assert.deepEqual(slipWarnings({ found: 'none' }, ''), []);
  assert.deepEqual(slipWarnings({ found: 'unknown' }, 'กสิกรไทย'), []);
  for (const words of [...slipWarnings(scb, 'กสิกรไทย'), ...slipWarnings({ found: 'none' }, 'SCB')]) assert.doesNotMatch(words, /ของจริงแน่|ปลอมแน่/);
});

const usage = { inputTokens: 1500, cachedInputTokens: 0, outputTokens: 120, thinkingTokens: 0 };
const provider = (text: string): Provider => ({ name: 'anthropic', run: async () => ({ provider: 'anthropic', model: 'claude-sonnet-5-5', text, usage, toolCalls: [], cards: [], steps: 1 }) } as never);
const user = { user_id: 'u1', jobs: [], expenses: [], settings: {}, issuer_profile: { name: 'สตูดิโอตัวอย่าง' } } as never;
const read = (over: Record<string, unknown> = {}) => JSON.stringify({ is_slip: true, money_document: true, amount: 500, date: '2026-12-05', sender_name: 'นาย สมชาย จ***', sender_bank: 'ไทยพาณิชย์', sender_last4: '8348',
  receiver_name: 'ร้านกาแฟ', receiver_bank: '', receiver_last4: '3150', reference: '', memo: '', category: 'อาหาร', ...over });
const run = async (text: string, file = picture('slip-qr-scb.jpg')) => {
  const calls: ToolCall[] = [];
  const out = await slipFast({ user, file: file as never, apiKey: 'k', model: 'claude-sonnet-5-5', tokenUsd: 0.004, now: new Date('2026-12-05T08:00:00Z'), provider: provider(text),
    execute: async call => { calls.push(call); return { result: { ok: true }, card: { kind: 'confirm', id: 'p_1', title: 'เพิ่มรายจ่าย', changes: [{ label: 'ยอด', value: '฿500' }] } } as never; } });
  return { out, calls };
};

test('level 1: a picture with nothing about money is said so, with no card and no เลขา; unsure counts as money', async () => {
  const stray = await run(read({ is_slip: false, money_document: false, amount: null }));
  assert.equal(stray.out.notMoney, true);
  assert.equal(stray.out.reply?.text, NOT_MONEY_TEXT);
  assert.deepEqual(stray.out.reply?.cards, []);
  assert.equal(stray.calls.length, 0);
  const receipt = await run(read({ is_slip: false, money_document: true }));
  assert.equal(receipt.out.reply, null, 'a receipt goes to เลขา as before');
  const unsaid = await run(JSON.stringify({ ...JSON.parse(read({ is_slip: false })), money_document: undefined }));
  assert.equal(unsaid.out.notMoney, undefined);
});

test('level 2: a clean slip saves as before with the QR reference; a suspicious one is marked on its card and said', async () => {
  const clean = await run(read());
  assert.equal(clean.out.reply?.text, 'อ่านสลิปแล้ว เตรียมรายจ่ายให้ครับ');
  assert.equal((clean.calls[0].args.slip as { reference?: string }).reference, SCB_REF, 'the QR reference stands in for a printed one');
  assert.equal((clean.out.reply!.cards[0] as { changes: unknown[] }).changes.length, 1);
  const other = await run(read({ sender_bank: 'กสิกรไทย' }));
  assert.equal(other.out.reply?.text, SUSPICIOUS_TEXT);
  assert.equal((other.out.reply!.cards[0] as { changes: { label: string }[] }).changes[0].label, 'ตรวจสลิป');
  const none = await run(read(), picture('slip-no-qr.jpg'));
  assert.match((none.out.reply!.cards[0] as { changes: { value: string }[] }).changes[0].value, /ไม่พบ QR/);
  // Money in has its own path now (slip-income): with no job to match it is asked about, and the check is said under the
  // question; nothing is saved by itself.
  const incoming = await run(read({ sender_bank: 'กสิกรไทย', receiver_name: 'สตูดิโอตัวอย่าง' }));
  assert.match(incoming.out.reply!.text, /^เงินเข้า ฿500 เป็นรายรับของอะไรครับ[\s\S]*ตรวจเบื้องต้นพบจุดน่าสงสัยในสลิปนี้: ธนาคารใน QR ตรวจสอบ/);
  assert.equal(incoming.out.check?.warnings.length, 1);
  assert.deepEqual(incoming.out.reply!.cards, []);
  assert.equal(incoming.calls.length, 0);
  // A paper card-machine slip (no bank app) has no bank QR: saved with no warning.
  const card = await run(read({ bank_app: false }), picture('slip-no-qr.jpg'));
  assert.equal(card.out.reply?.text, 'อ่านสลิปแล้ว เตรียมรายจ่ายให้ครับ');
  assert.equal((card.out.reply!.cards[0] as { changes: unknown[] }).changes.length, 1);
});

test('LINE never saves a flagged slip by itself', async () => {
  const card = (id: string, flagged: boolean) => ({ kind: 'confirm', id, title: 'เพิ่มรายจ่าย', fromSlip: true, changes: [...(flagged ? [{ label: 'ตรวจสลิป', value: 'ไม่พบ QR' }] : []), { label: 'ยอด', value: '฿1' }] });
  const confirmed: string[] = [];
  const out = await saveSlipCards('u1', [card('p_a', true), card('p_b', false)] as never, { atOnce: true, confirm: async (_: string, id: string) => { confirmed.push(id); return { status: 'applied', kind: 'add_expense', recordId: 'e1' } as never; } } as never);
  assert.deepEqual(confirmed, ['p_b']);
  assert.ok(out.rest.some(item => (item as { id: string }).id === 'p_a'));
});
