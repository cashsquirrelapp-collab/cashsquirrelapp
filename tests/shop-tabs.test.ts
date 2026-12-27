import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryCall, handedOverEntries, parseEntries, readEntry, settleEntries } from '../backend/src/ai/batchEntries';
import { matchPayment, presetRecordCall, tabsPaidBy } from '../backend/src/ai/presetRecord';
import { parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';
import { handleAssistantMessage } from '../backend/src/services/lineAssistant';
import { OTHER_INCOME_TYPE } from '../shared/jobTypes';

// Owner, 2026-12-27, after a café owner tried the app: takings typed for the day, and customers who sign for 5 or 10 baht and pay
// next week. Several tabs in one message were saved as expenses, or as money already in.
const today = '2026-12-27';
const calls = (text: string, always = false) => {
  const batch = parseEntries(text, today, new Date(`${today}T05:00:00Z`), { always });
  if (!batch) return null;
  settleEntries(batch, []);
  return batch.entries.map(entry => ({ kind: entry.kind, ...entryCall(entry)!.args } as Record<string, unknown>));
};

test('customers who owe the shop: each line is that person\'s unpaid amount, never an expense and never money in', () => {
  for (const text of ['น้องเอค้าง 10\nน้องบีค้าง 5', 'น้องเอค้างจ่าย 10 บาท\nน้องบีค้างจ่าย 5 บาท', 'น้องเอติดไว้ 10\nน้องบีเซ็นไว้ 5', 'น้องเอยังไม่จ่าย 10\nน้องบียังไม่ได้จ่าย 5']) {
    const rows = calls(text)!;
    assert.deepEqual(rows.map(row => [row.kind, row.client, row.name, row.value, row.payment_status, row.delivered]),
      [['job', 'น้องเอ', 'ยอดค้างของน้องเอ', 10, 'unpaid', true], ['job', 'น้องบี', 'ยอดค้างของน้องบี', 5, 'unpaid', true]], text);
  }
  const bought = calls('พี่ซี กาแฟ 45 เซ็นไว้\nโต๊ะ 3 ค้าง 120\nเอค้าง 20')!;
  assert.deepEqual(bought.map(row => [row.client, row.name, row.value]), [['พี่ซี', 'กาแฟ', 45], ['โต๊ะ 3', 'ยอดค้างของโต๊ะ 3', 120], ['เอ', 'ยอดค้างของเอ', 20]]);
});

test('a tab with a day: the day is when they pay; "next week" is for เลขา to work out', () => {
  const dated = readEntry('น้องเอค้าง 10 จ่าย 5 ม.ค.', 1, today, null);
  assert.deepEqual([dated.kind, dated.client, dated.name, dated.amount, dated.creditDays, dated.date], ['job', 'น้องเอ', 'ยอดค้างของน้องเอ', 10, 9, today]);
  const later = 'น้องเอค้าง 10 จ่ายอาทิตย์หน้า\nน้องบีค้าง 5 จ่ายอาทิตย์หน้า';
  assert.equal(calls(later), null);
  assert.equal(handedOverEntries(later, today), true);
  assert.deepEqual(calls(later, true)!.map(row => [row.kind, row.payment_status]), [['job', 'unpaid'], ['job', 'unpaid']], 'the rules alone still never call it spending');
});

test('what the shop itself owes, a night\'s stay and paid work not paid yet are read as before', () => {
  assert.equal(readEntry('ค้างค่าไฟ 1,200', 1, today, null).kind, null);
  assert.equal(readEntry('ผมค้างร้านนม 300', 1, today, null).kind, null);
  assert.equal(readEntry('โรงแรมค้างคืน 1,200', 1, today, null).kind, null);
  const work = readEntry('ตัดต่อคลิป ยังไม่จ่าย 3,000', 1, today, null);
  assert.deepEqual([work.kind, work.name], ['job', 'ตัดต่อคลิป']);
  assert.equal(readEntry('ลูกค้าเอโอนมา 3,000', 1, today, null).kind, 'income');
});

test('the day\'s takings are money in, on the day said', () => {
  const cases: [string, number, string][] = [['วันนี้ขายได้ 3,250', 3250, today], ['ยอดขายวันนี้ 3,250 บาท', 3250, today], ['รายรับวันนี้ 3250', 3250, today],
    ['บันทึกยอดขายเมื่อวาน 2,900', 2900, '2026-12-26'], ['ขายได้ 840', 840, today]];
  for (const [text, value, day] of cases) {
    const args = presetRecordCall(text, today)?.args as Record<string, unknown>;
    assert.deepEqual([args?.name, args?.type, args?.value, args?.payment_status, args?.paid_date], ['ยอดขาย', OTHER_INCOME_TYPE, value, 'paid', day], text);
  }
  for (const text of ['ยอดขายวันนี้เท่าไร', 'รายรับเดือนนี้ 30,000', 'ขายกล้องได้ 5,000 ยังไม่โอน']) assert.notEqual(parseLineQuickDraft(text, { today })?.jobName, 'ยอดขาย', text);
  const mixed = calls('ยอดขายวันนี้ 3,250\nน้องเอค้าง 10\nซื้อนม 420')!;
  assert.deepEqual(mixed.map(row => row.kind), ['income', 'job', 'expense']);
});

test('cash, transfer and delivery-app lines are never spending: เลขา reads them; two Grab fares stay fares', () => {
  for (const text of ['เงินสด 2,000\nโอน 1,250\nGrab 1,250', 'ยอดขายวันนี้ 3,250\nเงินสด 2,000\nโอน 1,250']) {
    assert.equal(calls(text), null, text);
    assert.equal(handedOverEntries(text, today), true, text);
    assert.ok(calls(text, true)!.every(row => row.kind === 'income'), text);
  }
  assert.ok(calls('Grab 120\nกาแฟ 60')!.every(row => row.kind === 'expense'));
});

test('money from a person with an open tab pays that tab, and never someone else\'s', () => {
  const tabs = [{ id: 'a', name: 'ยอดค้างของน้องเอ', client: 'น้องเอ', pending: 10 }, { id: 'b', name: 'ยอดค้างของน้องบี', client: 'น้องบี', pending: 10 }];
  for (const text of ['น้องเอโอนมา 10 บาท', 'น้องเอจ่ายแล้ว 10', 'เอจ่ายแล้ว 10 บาท', 'น้องเอคืนเงิน 10']) {
    const match = matchPayment(text, tabs, today);
    assert.ok(match && 'job' in match && match.job.id === 'a', text);
  }
  assert.equal(matchPayment('เอจ่ายแล้ว 10 บาท', [tabs[1]], today), null, 'not น้องบี\'s, though the amount is the same');
  assert.equal(matchPayment('แม่โอนมา 10', tabs, today), null);
  assert.equal(tabsPaidBy('น้องเอโอนมา 10 บาท', tabs, today).length, 1);
  assert.equal(tabsPaidBy('แม่โอนมา 3000', tabs, today).length, 0);
});

test('in LINE: takings are saved at once with no model; money from someone with an open tab is not saved as new money', async () => {
  process.env.APP_URL = process.env.APP_URL || 'https://krarok.com';
  const typed = async (text: string) => {
    const user: any = { user_id: '00000000-0000-4000-8000-000000000001', jobs: [{ id: 'a', name: 'ยอดค้างของน้องเอ', client: 'น้องเอ', value: 10, received: 0, pending: 10, paymentStatus: 'unpaid' }], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
    const saved: any[] = []; let asked = 0;
    await handleAssistantMessage('Uline', text, `op-${text.length}`, {
      findUserByLineId: async () => user, checkLinkedAccountWriteAccess: async () => ({ allowed: true }), isProUser: async () => true,
      assistantAnswer: async () => { asked += 1; return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
      saveJobDraft: async (u: any, draft: any) => { u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; },
      clearJobDraft: async (u: any) => { u.notif_settings = {}; }, clearExpenseDraft: async () => undefined, saveHistory: async () => undefined,
      persistJob: async (_u: any, job: any) => { saved.push(job); return true; },
    } as any);
    return { saved, asked };
  };
  const sales = await typed('วันนี้ขายได้ 3,250');
  assert.deepEqual([sales.asked, sales.saved.length, sales.saved[0]?.name, sales.saved[0]?.received, sales.saved[0]?.pending], [0, 1, 'ยอดขาย', 3250, 0]);
  const paid = await typed('น้องเอโอนมา 10 บาท');
  assert.deepEqual([paid.asked, paid.saved.length], [1, 0], 'handed on, where the payment rule closes the tab');
  const mother = await typed('แม่โอนมา 3,000');
  assert.deepEqual([mother.asked, mother.saved.length], [0, 1], 'family money is saved as before');
});
