import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEEDBACK_ASK_KEY, FEEDBACK_WINDOW_MS, feedbackStep, feedbackWaiting } from '../shared/lineFeedback';
import { answerLineFeedback, FEEDBACK_ASK_TEXT, FEEDBACK_THANKS_TEXT, type LineFeedbackDeps } from '../backend/src/services/lineFeedback';
import { feedbackAlertText, type FeedbackAlert } from '../backend/src/services/feedbackAlert';
import { lineEventCommand } from '../backend/src/handlers/line-webhook';
import type { LinkedContext } from '../backend/src/services/lineAssistant';

// เสนอฟีเจอร์ทาง LINE (owner, 2026-12-11): a member's suggestion typed in LINE reaches the แจ้งปัญหา inbox and the admins,
// with no AI model.

const NOW = new Date('2026-12-11T10:00:00Z');
const linked = (settings: Record<string, unknown> = {}, allowed = true): LinkedContext => ({
  user: { status: 'fulfilled', value: { user_id: 'u1', notif_settings: settings } as never },
  access: { status: 'fulfilled', value: { allowed, error: 'บัญชีนี้ปิดแล้ว' } as never },
});

function fakeDeps(over: Partial<LineFeedbackDeps> = {}) {
  const patches: { patch: Record<string, unknown>; remove: string[] }[] = [];
  const limits: string[] = [];
  const created: { userId: string; body: string }[] = [];
  const alerts: FeedbackAlert[] = [];
  const deps: LineFeedbackDeps = {
    patch: async (_userId, patch, remove = []) => { patches.push({ patch, remove }); },
    limit: async scope => { limits.push(scope); },
    create: async (userId, body) => { created.push({ userId, body }); return '66666666-6666-4666-8666-666666666666'; },
    isAdmin: async () => false,
    alert: async alert => { alerts.push(alert); return 'sent'; },
    now: () => NOW,
    ...over,
  };
  return { deps, patches, limits, created, alerts };
}

test('the tap, the typed words, and words after them; a quotation request is not a suggestion', () => {
  assert.deepEqual(feedbackStep({ postback: 'feedback:ask', waiting: false }), { kind: 'ask' });
  assert.deepEqual(feedbackStep({ text: 'เสนอฟีเจอร์', waiting: false }), { kind: 'ask' });
  assert.deepEqual(feedbackStep({ text: 'อยากเสนอแนะครับ', waiting: false }), { kind: 'ask' });
  assert.deepEqual(feedbackStep({ text: 'เสนอฟีเจอร์: อยากให้ส่งใบแจ้งหนี้ทางอีเมลได้', waiting: false }), { kind: 'save', body: 'อยากให้ส่งใบแจ้งหนี้ทางอีเมลได้' });
  assert.equal(feedbackStep({ text: 'เสนอราคางานโลโก้ 5000', waiting: false }), null);
  assert.equal(feedbackStep({ text: 'อยากให้มีโหมดมืด', waiting: false }), null, 'without the tap, a message goes to เลขา as usual');
  assert.equal(feedbackStep({ postback: 'feedback:cancel', waiting: false }), null);
  assert.equal(feedbackStep({ postback: 'reengage:off', waiting: true }), null);
});

test('while waiting: the next message is the suggestion; ยกเลิก cancels; a menu tap or an old card button ends the wait', () => {
  assert.deepEqual(feedbackStep({ text: '  อยากให้มีโหมดมืด  ', waiting: true }), { kind: 'save', body: 'อยากให้มีโหมดมืด' });
  assert.deepEqual(feedbackStep({ text: 'ยกเลิก', waiting: true }), { kind: 'cancel' });
  assert.deepEqual(feedbackStep({ text: 'ไม่เป็นไรครับ', waiting: true }), { kind: 'cancel' });
  assert.deepEqual(feedbackStep({ postback: 'feedback:cancel', waiting: true }), { kind: 'cancel' });
  assert.deepEqual(feedbackStep({ text: 'รอรับเงิน', waiting: true }), { kind: 'leave' });
  assert.deepEqual(feedbackStep({ text: 'ยืนยันรายการเลขา p_12345678-1234-4234-8234-123456789012', waiting: true }), { kind: 'leave' });
});

test('the wait lasts 15 minutes from the tap', () => {
  const at = (ms: number) => ({ [FEEDBACK_ASK_KEY]: new Date(NOW.getTime() - ms).toISOString() });
  assert.equal(feedbackWaiting(at(60_000), NOW.getTime()), true);
  assert.equal(feedbackWaiting(at(FEEDBACK_WINDOW_MS + 1), NOW.getTime()), false);
  assert.equal(feedbackWaiting({}, NOW.getTime()), false);
  assert.equal(feedbackWaiting(undefined, NOW.getTime()), false);
});

test('the tap starts the wait and offers ยกเลิก; ยกเลิก clears it', async () => {
  const { deps, patches } = fakeDeps();
  const asked = await answerLineFeedback({ kind: 'ask' }, linked(), deps) as { text: string; quickReply: { items: { action: { label: string; data: string } }[] } };
  assert.equal(asked.text, FEEDBACK_ASK_TEXT);
  assert.deepEqual(asked.quickReply.items.map(item => [item.action.label, item.action.data]), [['ยกเลิก', 'feedback:cancel']]);
  assert.deepEqual(patches[0], { patch: { [FEEDBACK_ASK_KEY]: NOW.toISOString() }, remove: [] });
  const cancelled = await answerLineFeedback({ kind: 'cancel' }, linked(), deps) as { text: string };
  assert.match(cancelled.text, /^ยกเลิกแล้วครับ/);
  assert.deepEqual(patches[1], { patch: {}, remove: [FEEDBACK_ASK_KEY] });
});

test('the suggestion is saved like the app’s แจ้งปัญหา message: same limits, an idea, the admins told it came from LINE', async () => {
  const { deps, patches, limits, created, alerts } = fakeDeps();
  const thanks = await answerLineFeedback({ kind: 'save', body: 'อยากให้มีโหมดมืด' }, linked(), deps) as { text: string; quickReply: { items: { action: { label: string; data: string } }[] } };
  assert.equal(thanks.text, FEEDBACK_THANKS_TEXT);
  assert.deepEqual(thanks.quickReply.items.map(item => [item.action.label, item.action.data]), [['เสนอเพิ่ม', 'feedback:ask']]);
  assert.deepEqual(limits, ['feedback-write', 'feedback-create', 'feedback-message']);
  assert.deepEqual(created, [{ userId: 'u1', body: 'อยากให้มีโหมดมืด' }]);
  assert.deepEqual(patches, [{ patch: {}, remove: [FEEDBACK_ASK_KEY] }]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].category, 'idea');
  assert.equal(alerts[0].viaLine, true);
  assert.equal(alerts[0].fromAdmin, false);
  assert.match(feedbackAlertText(alerts[0], 'https://krarok.test'), /^แจ้งปัญหา · เรื่องใหม่ \(เสนอไอเดีย\) · ส่งทาง LINE\n“อยากให้มีโหมดมืด”/);
});

test('a failed save keeps the wait so the member can type again; too many in a row is said plainly', async () => {
  const failing = fakeDeps({ create: async () => { throw new Error('down'); } });
  const failed = await answerLineFeedback({ kind: 'save', body: 'อยากให้มีโหมดมืด' }, linked(), failing.deps) as { text: string };
  assert.match(failed.text, /ไม่สำเร็จ/);
  assert.equal(failing.patches.length, 0);
  assert.equal(failing.alerts.length, 0);
  const limited = fakeDeps({ limit: async () => { throw new Error('429'); } });
  const often = await answerLineFeedback({ kind: 'save', body: 'อยากให้มีโหมดมืด' }, linked(), limited.deps) as { text: string };
  assert.match(often.text, /ถี่เกินไป/);
  assert.equal(limited.created.length, 0);
});

test('an unlinked chat is pointed to Krarok Support; a closed account and a menu tap go on to the usual answer', async () => {
  const { deps, created, patches } = fakeDeps();
  const unlinked = await answerLineFeedback({ kind: 'ask' }, { user: { status: 'fulfilled', value: null } }, deps) as { text: string };
  assert.match(unlinked.text, /ยังไม่ได้เชื่อม/);
  assert.match(unlinked.text, /line\.me\/R\/ti\/p\/%40077chiaq/);
  assert.equal(await answerLineFeedback({ kind: 'cancel' }, { user: { status: 'fulfilled', value: null } }, deps), null);
  assert.equal(await answerLineFeedback({ kind: 'save', body: 'อยากให้มีโหมดมืด' }, linked({}, false), deps), null);
  assert.equal(await answerLineFeedback({ kind: 'ask' }, { user: { status: 'rejected', reason: new Error('down') } }, deps), null);
  assert.equal(created.length, 0);
  assert.equal(await answerLineFeedback({ kind: 'leave' }, linked(), deps), null);
  assert.deepEqual(patches, [{ patch: {}, remove: [FEEDBACK_ASK_KEY] }]);
});

test('LINE’s taps reach the webhook: เสนอฟีเจอร์, ยกเลิก, and the stop under เลขาทักก่อน and the broadcasts', () => {
  const tap = (data: string) => lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data } });
  for (const data of ['feedback:ask', 'feedback:cancel', 'reengage:off', 'reengage:on']) assert.equal(tap(data), data);
  assert.equal(tap('feedback:other'), null);
  // The box is answered before เลขา, so a suggestion never costs a model call.
  const source = readFileSync(new URL('../backend/src/handlers/line-webhook.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('answerLineFeedback(step, context)') > 0);
  assert.ok(source.indexOf('answerLineFeedback(step, context)') < source.indexOf('await handleAssistantMessage(lineUserId'));
});
