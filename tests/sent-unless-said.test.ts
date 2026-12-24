import assert from 'node:assert/strict';
import test from 'node:test';
import { entryCall, listedRecordCall, parseEntries, settleEntries } from '../backend/src/ai/batchEntries';
import { sentUnlessSaid } from '../backend/src/ai/moneyAhead';
import { presetRecordCall } from '../backend/src/ai/presetRecord';
import { createToolbox } from '../backend/src/ai/tools';
import { bangkokDay, handleAssistantMessage } from '../backend/src/services/lineAssistant';
import { parseLineJobRequest } from '../backend/src/services/lineQuickDraft';
import { payDayOf } from '../shared/payDay';

// Owner, 2026-12-24, a LINE screenshot: "บันทึกงานออกอีเวนต์ 3000 บาท เครดิตเทอม 30 วัน" was saved as unfinished with no day for its money.
// "ก็ควรที่จะแจ้งด้วยว่าเงินจะได้วันที่เท่าไร และแจ้งสถานะว่าส่งแล้วเพราะกูไม่ได้บอกว่ายังไม่ส่ง ... ถ้าไม่ส่งก็ไม่ส่ง ถ้ากูไม่ได้พูดเลยหรือบอกแล้ว".
const TODAY = '2026-12-24';
const plus = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** One message in LINE as a person sends it, with nothing but the rules: the job saved and the card sent back. */
async function typed(text: string) {
  process.env.APP_URL = process.env.APP_URL || 'https://krarok.com';
  const user: any = { user_id: '00000000-0000-4000-8000-000000000001', jobs: [], goals: [], settings: {}, expenses: [], statuses: [], notif_settings: {} };
  const saved: any[] = [];
  const reply = await handleAssistantMessage('Uline', text, `op-${text.length}`, {
    findUserByLineId: async () => user, checkLinkedAccountWriteAccess: async () => ({ allowed: true }), isProUser: async () => true,
    assistantAnswer: async () => ({ messages: [{ type: 'text', text: 'ai' }], text: 'ai' }),
    saveJobDraft: async (u: any, draft: any) => { u.notif_settings = { ...u.notif_settings, pendingJobDraft: { createdAt: new Date().toISOString(), draft } }; },
    clearJobDraft: async (u: any) => { u.notif_settings = {}; }, clearExpenseDraft: async () => undefined, saveHistory: async () => undefined,
    persistJob: async (_u: any, job: any) => { saved.push(job); return true; },
  } as any) as any[];
  return { job: saved[0], card: JSON.stringify(reply[0]) };
}

test('the owner\'s message: sent today, the money due 30 days later, both on the card', async () => {
  const today = bangkokDay(), due = plus(today, 30);
  for (const said of ['บันทึกงานออกอีเวนต์ 3000 บาท เครดิตเทอม 30 วัน', 'บันทึกงานออกอีเวนต์ 3000 ชำระเครดิตเทอม 30 วัน']) {
    const { job, card } = await typed(said);
    assert.deepEqual([job.name, job.value, job.isPosted, job.postDate, job.creditTerm, job.payDate, job.paymentStatus, job.received], ['ออกอีเวนต์', 3000, true, today, 30, due, 'unpaid', 0], said);
    assert.match(card, /วันรับเงิน/);
    assert.match(card, new RegExp(`${Number(due.slice(8))} [^"]+ ${Number(due.slice(0, 4)) + 543} \\(เครดิต 30 วัน\\)`), 'the day itself, not only the term');
    assert.match(card, /ส่งแล้ว /);
    assert.match(card, /ยังไม่รับเงิน/);
    assert.doesNotMatch(card, /คงเหลือเดือนนี้|ค้างรับ/, 'no money came, so nothing of it is counted');
  }
});

test('said to be unsent, it is; said to be sent, it is; neither becomes part of the name', async () => {
  for (const [said, posted] of [['บันทึกงานตัดต่อ 3000 ยังไม่ส่ง', false], ['บันทึกงานตัดต่อ 3000 ยังไม่ได้ส่งงาน', false], ['บันทึกงานตัดต่อ 3000 กำลังทำอยู่', false], ['บันทึกงานตัดต่อ 3000 ยังไม่เสร็จ', false],
    ['บันทึกงานตัดต่อ 3000 ส่งแล้ว', true], ['บันทึกงานตัดต่อ 3000 ส่งงานแล้ว', true], ['บันทึกงานตัดต่อ 3000 ทำเสร็จแล้ว', true], ['บันทึกงานตัดต่อ 3000', true]] as const) {
    const { job } = await typed(said);
    assert.deepEqual([job.name, job.isPosted], ['งานตัดต่อ', posted], said);
  }
  const later = await typed('บันทึกงานตัดต่อ 3000 ยังไม่ส่ง เครดิต 15 วัน');
  assert.deepEqual([later.job.isPosted, later.job.payDate, later.job.creditTerm], [false, null, 15]);
  assert.match(later.card, /15 วันหลังส่งงาน/, 'the days count from the day it is sent, not set yet');
});

test('no pay day said: none is made up, and the job is never late for it', async () => {
  const { job, card } = await typed('บันทึกงานตัดต่อ 3000');
  assert.equal(job.payDate, null);
  assert.match(card, /ยังไม่กำหนด/);
  assert.equal(payDayOf({ ...job, postDate: '2026-01-01' }), null);
  assert.equal(payDayOf({ payDate: null, postDate: '2026-12-24', isPosted: true, creditTerm: 30 }), '2027-01-23');
  assert.equal(payDayOf({ payDate: '2026-12-27', postDate: '2026-12-24', isPosted: true, creditTerm: 0 }), '2026-12-27');
  assert.equal(payDayOf({ payDate: null, postDate: '2026-12-30', isPosted: false, creditTerm: 0 }), '2026-12-30', 'work not sent yet is read as before');
  // Said to have no credit, it is due the day it was sent, as in the app's form.
  assert.equal(parseLineJobRequest('บันทึกงานตัดต่อ 3000 เครดิต 0 วัน', TODAY)?.jobCreditTerm, 0);
});

test('what says the work is still to do keeps it so', () => {
  const read = (args: Record<string, unknown>) => { const made = { payment_status: 'unpaid', ...args }; sentUnlessSaid(made, TODAY); return (made as any).delivered; };
  assert.equal(read({}), true);
  assert.equal(read({ credit_term_days: 30 }), true);
  assert.equal(read({ pay_date: '2026-12-27', remind_date: '2026-12-27' }), true, 'a reminder of the money says nothing of the work');
  assert.equal(read({ payment_status: 'paid' }), true);
  for (const args of [{ delivered: false }, { delivery_date: '2026-12-28' }, { delivered: true, delivery_date: '2026-12-28' }, { start_date: '2026-12-28' }, { payment_status: 'partial', received_amount: 1000 },
    { installments: [{}, {}] }, { work_status: 'ดราฟต์ 1' }, { pieces: [{ name: 'คลิป', count: 3 }] }, { remind_date: '2026-12-28', remind_time: '09:00' }, { remind_date: '2026-12-28', remind_kind: 'deliver', pay_date: '2026-12-30' }]) {
    assert.equal(read(args), false, JSON.stringify(args));
  }
});

test('the same rule through เลขา, a pasted list and the app\'s own reader', async () => {
  const saved: any[] = [];
  const statuses = [{ id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }, { id: 'done', label: 'จ่ายครบ', behavior: 'done' }];
  const toolbox = createToolbox({ user: { user_id: 'u1', jobs: [], expenses: [], goals: [], settings: {}, statuses } as never, proposals: { save: async (item: unknown) => { saved.push(item); } }, memory: { remember: async () => undefined },
    now: new Date('2026-12-24T12:13:00Z'), channel: 'line' } as never);
  const card = async (args: Record<string, unknown>) => ((await toolbox({ id: 'c', name: 'propose_add_job', args: { name: 'ออกอีเวนต์', value: 3000, ...args } })).card as any).changes.find((item: any) => item.label === 'ครบกำหนดรับเงิน').value;
  assert.equal(await card({ credit_term_days: 30 }), '23 ม.ค. 2570 (เครดิต 30 วัน)');
  assert.deepEqual([saved[0].record.isPosted, saved[0].record.postDate, saved[0].record.payDate], [true, TODAY, '2027-01-23']);
  assert.equal(await card({}), 'ยังไม่กำหนด');
  assert.deepEqual([saved[1].record.isPosted, saved[1].record.payDate], [true, null]);
  assert.equal(await card({ delivered: false, credit_term_days: 30 }), 'เครดิต 30 วันหลังส่งงาน');

  const app = presetRecordCall('บันทึกงานออกอีเวนต์ 3000 บาท เครดิตเทอม 30 วัน', TODAY)!.args;
  assert.deepEqual([app.delivered, app.delivery_date, app.credit_term_days, app.pay_day_unsaid], [true, TODAY, 30, undefined]);
  assert.equal(presetRecordCall('บันทึกงานตัดต่อ 3000 ยังไม่ส่ง', TODAY)!.args.delivered, false);

  const batch = parseEntries('ลูกค้าจ้างตัดต่อคลิป 3000 เครดิต 30 วัน\nลูกค้าจ้างถ่ายรูป 5000\nลูกค้าจ้างทำโลโก้ 2000 ยังไม่ส่ง', TODAY)!;
  settleEntries(batch, []);
  assert.deepEqual(batch.entries.map(entry => { const made = entryCall(entry)!.args; return [made.delivered, made.credit_term_days, made.pay_day_unsaid]; }), [[true, 30, undefined], [true, 0, true], [false, 0, true]]);
  assert.equal(listedRecordCall({ kind: 'job', name: 'ตัดต่อ', amount: 3000 }, TODAY)!.args.delivered, true);
  assert.equal(listedRecordCall({ kind: 'job', name: 'ตัดต่อ', amount: 3000, delivery_date: '2027-01-08' }, TODAY)!.args.delivered, false);
});

test('a sent job with no pay day is counted, and never called late anywhere', async () => {
  const { getJobPendingEntries, getJobScheduledPendingEntries, getOutstandingAmount, getPendingForMonth } = await import('../shared/installmentPayments');
  const { financialRadar } = await import('../shared/briefing');
  const { buildCashTimeline } = await import('../frontend/src/features/calendar/cashTimeline');
  const { deliveryEdit } = await import('../frontend/src/features/jobs/jobFieldEdits');
  const job = { id: 'j1', name: 'ตัดต่อ', client: '', value: 3000, received: 0, pending: 3000, creditTerm: 0, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: null } as any;
  assert.equal(getOutstandingAmount(job), 3000);
  assert.equal(getPendingForMonth(job, '2026-12'), 3000, 'still counted in the month it was sent');
  assert.deepEqual(getJobPendingEntries(job).map(entry => [entry.dueDate, entry.undated]), [[null, true]]);
  assert.deepEqual(getJobScheduledPendingEntries(job).map(entry => [entry.dueDate, entry.undated]), [['2026-12-01', true]]);
  const radar = financialRadar({ jobs: [job], expenses: [], now: new Date('2026-12-24T05:00:00Z') } as any);
  assert.deepEqual([radar.overdue, radar.expected30], [0, 0]);
  assert.equal(buildCashTimeline([job], { todayKey: TODAY, fromMonth: '2026-12', months: 1 }).undated.amount, 3000);
  assert.deepEqual(deliveryEdit(job, '2026-12-05')?.payDate, undefined, 'putting the sent day right sets no pay day');
  // One with a day, or a term, is late as before.
  assert.equal(financialRadar({ jobs: [{ ...job, payDate: '2026-12-10' }], expenses: [], now: new Date('2026-12-24T05:00:00Z') } as any).overdue, 3000);
  assert.equal(getJobPendingEntries({ ...job, isPosted: false, postDate: '2026-12-30' })[0].dueDate, '2026-12-30');
});
