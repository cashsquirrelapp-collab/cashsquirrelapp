// Never read and left unanswered (owner, 2026-12-16: "ห้ามอ่านแล้วไม่ตอบต้องตอบได้"), and 30 receipts sent together fit the
// per-account limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANSWER_FAILED_TEXT, LINE_MESSAGES_A_MINUTE, answerFailed } from '../backend/src/handlers/line-webhook';
import { FILE_READS_PER_10_MIN } from '../backend/src/ai/attachment';

test('a message that failed after it was taken gets one line: by reply, else by push, and it never throws', async () => {
  const pushed: string[] = [];
  const replied: string[] = [];
  assert.equal(await answerFailed('t', 'r', 'U1', { reply: async (_a, _r, messages) => { replied.push((messages[0] as { text: string }).text); }, push: async () => true }), 'reply');
  assert.deepEqual(replied, [ANSWER_FAILED_TEXT]);
  assert.equal(await answerFailed('t', 'r', 'U1', { reply: async () => { throw new Error('LINE reply failed (400)'); }, push: async (_id, text) => { pushed.push(text); return true; } }), 'push');
  assert.deepEqual(pushed, [ANSWER_FAILED_TEXT]);
  assert.equal(await answerFailed('t', 'r', 'U1', { reply: async () => { throw new Error('x'); }, push: async () => { throw new Error('Too many subrequests'); } }), 'none');
  assert.doesNotMatch(ANSWER_FAILED_TEXT, /error|Gemini|Claude|Cloudflare/i, 'nothing internal reaches the customer');
});

test('the webhook sends that line only for a message it took and had not answered, and still logs the failure', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  assert.match(source, /answering\.claimed = true;/);
  assert.match(source, /answering\.sent = true;/);
  assert.match(source, /if \(answering\.claimed && !answering\.sent && event\.replyToken && event\.source\?\.userId\) \{\s*await answerFailed\(/);
  assert.match(source, /await answerFailed\([^)]*\);\s*\}\s*throw error;/, 'the error still reaches the log');
  assert.match(source, /status !== 429\) throw error;\s*await send\(\[\{ type: 'text', text: 'ส่งข้อความเข้ามาถี่เกินไปครับ/, 'too many at once is said, not left silent');
});

test('30 receipts sent together fit: messages a minute and files read in ten minutes', () => {
  assert.ok(LINE_MESSAGES_A_MINUTE >= 35, 'thirty pictures and a few words');
  assert.ok(FILE_READS_PER_10_MIN >= 30);
});
