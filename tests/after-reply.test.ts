import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { afterReply, runAfterReply, withAfterReply } from '../backend/src/services/afterReply';

// Owner, 2026-12-17: "บันทึกงานในไลน์ไปมันไม่ขึ้น … แล้วมันขึ้นช้ามาก" — a job typed in LINE was saved in the app but reached the
// sheet only when the app was opened. Its row is now written right after LINE's reply.

test('work queued while a LINE reply is prepared runs only after it, in order, and a failure stops nothing', async () => {
  const done: string[] = [];
  const later: (() => Promise<unknown>)[] = [];
  const reply = await withAfterReply(later, async () => {
    assert.equal(afterReply(async () => { done.push('first'); }), true);
    await Promise.resolve();
    assert.equal(afterReply(async () => { throw new Error('sheet down'); }), true);
    assert.equal(afterReply(async () => { done.push('third'); }), true);
    return 'บันทึกให้แล้วครับ';
  });
  assert.equal(reply, 'บันทึกให้แล้วครับ');
  assert.deepEqual(done, [], 'nothing runs before the reply goes out');
  await runAfterReply(later);
  assert.deepEqual(done, ['first', 'third']);
  assert.equal(later.length, 0);
});

test('outside a LINE reply nothing is queued (the LINE form writes its own row)', () => {
  assert.equal(afterReply(async () => undefined), false);
});

test('LINE quick saves queue their sheet row, and the webhook runs the queue after sending the reply', () => {
  const assistant = readFileSync(new URL('../backend/src/services/lineAssistant.ts', import.meta.url), 'utf8');
  assert.match(assistant, /if \(saved\.inserted\) sheetAfterReply\(user\.user_id, 'job'/);
  assert.match(assistant, /if \(saved\.inserted\) sheetAfterReply\(user\.user_id, 'expense'/);
  const webhook = readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  const sent = webhook.indexOf('if (assistantReply.length) await send(assistantReply);');
  const ran = webhook.indexOf('await runAfterReply(later);');
  assert.ok(sent > 0 && ran > sent, 'the sheet row is written after the reply is sent');
  assert.match(webhook, /withAfterReply\(later, \(\) => handleAssistantMessage\(/);
});
