import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEntries } from '../backend/src/ai/batchEntries';
import { calculateJobFinancialEdit } from '../backend/src/ai/jobFinancialEdit';
import { savedMoneyMessage } from '../backend/src/ai/lineBridge';
import { matchPayment } from '../backend/src/ai/presetRecord';
import { createToolbox } from '../backend/src/ai/tools';

// Owner, 2026-12-24, a LINE screenshot: a job of ฿3,000 with "วันที่ 27 ธันวานี้ฝากแจ้งเตือนด้วย 10 โมงเช้า", said on the 24th, was saved
// as "รับเงินเข้าแล้ว … รับเงินแล้ว 27 ธ.ค." and delivered: "กูหมายถึงว่ากูจะรับเงินวันที่ 27 ยังไม่ใช่ว่ารับเงินแล้ว".
const NOW = new Date('2026-12-24T12:06:00Z'), TODAY = '2026-12-24';
const SAID = 'ตัดต่อ 3000 รับเงินวันที่ 27 ธันวานี้ฝากแจ้งเตือนด้วย 10 โมงเช้า';
const statuses = [{ id: 'pending', label: 'ยังไม่จ่าย', behavior: 'pending' }, { id: 'done', label: 'จ่ายครบ', behavior: 'done' }];

function box(options: { jobs?: unknown[]; said?: string; channel?: 'app' | 'line' } = {}) {
  const saved: any[] = [];
  const user = { user_id: 'u1', jobs: options.jobs ?? [], expenses: [], goals: [], settings: {}, statuses, notif_settings: { lineUserId: 'U1' } } as never;
  const run = createToolbox({ user, proposals: { save: async (proposal: unknown) => { saved.push(proposal); } }, memory: { remember: async () => undefined },
    now: NOW, channel: options.channel ?? 'line', requestText: options.said, reminderTier: async () => 'pro' } as never);
  return { saved, run: (name: string, args: Record<string, unknown>) => run({ id: 'c', name, args }) as Promise<any> };
}
const row = (card: any, label: string) => card.changes.find((item: any) => item.label === label)?.value;

test('"รับเงินวันที่ 27" said on the 24th: not received, paid on the 27th, sent since nothing says otherwise, reminded about the money', async () => {
  // What the model wrote that day, and the shorter ways it could write the same reading.
  const written = [
    { delivered: true, delivery_date: TODAY, paid_date: '2026-12-27', remind_date: '2026-12-27', remind_kind: 'payment' },
    { paid_date: '2026-12-27', remind_date: '2026-12-27' },
    { delivered: true, delivery_date: '2026-12-27', paid_date: '2026-12-27' },
    { pay_date: '2026-12-27' },
  ];
  for (const args of written) {
    const t = box({ said: SAID });
    const { card, result } = await t.run('propose_add_job', { name: 'ตัดต่อ', value: 3000, payment_status: 'paid', remind_time: '10:00', ...args });
    const job = t.saved[0].record;
    assert.deepEqual([job.received, job.pending, job.paymentStatus, job.status, job.payDate], [0, 3000, 'unpaid', 'pending', '2026-12-27'], JSON.stringify(args));
    assert.deepEqual([job.isPosted, job.postDate], [true, TODAY], 'the pay day is not a day to send the work');
    assert.deepEqual([job.remindAt, job.remindTime, job.remindKind], ['2026-12-27', '10:00', 'payment']);
    assert.equal(row(card, 'การชำระ'), 'ยังไม่จ่าย');
    assert.equal(row(card, 'ครบกำหนดรับเงิน'), '27 ธ.ค. 2569', 'no credit term was said, so none is written');
    assert.match(result.still_to_come, /not received yet/);
  }
});

test('the LINE card of it: a job with วันรับเงิน 27 ธ.ค., never "รับเงินเข้าแล้ว"', async () => {
  process.env.APP_URL = process.env.APP_URL || 'https://krarok.com';
  const t = box({ said: SAID });
  const { card } = await t.run('propose_add_job', { name: 'ตัดต่อ', value: 3000, payment_status: 'paid', paid_date: '2026-12-27', remind_date: '2026-12-27', remind_time: '10:00' });
  const words = JSON.stringify(savedMoneyMessage([{ ...card, saved: { kind: 'add_job', name: 'ตัดต่อ', ref: 'job_id=j1' } }]));
  assert.doesNotMatch(words, /รับเงินแล้ว|รับเงินเข้าแล้ว|income-v1|\+฿/);
  assert.match(words, /บันทึกงานแล้ว/);
  assert.match(words, /27 ธ\.ค\. 2569/);
  assert.match(words, /ยังไม่รับเงิน/);
  assert.match(words, /ส่งแล้ว 24 ธ\.ค\./);
});

test('money that did come stays received: today, a past day, and the work said to be sent', async () => {
  for (const [paid_date, expected] of [[undefined, TODAY], [TODAY, TODAY], ['2026-12-20', '2026-12-20']] as const) {
    const t = box({ said: 'ตัดต่อ 3000 โอนมาแล้ว' });
    await t.run('propose_add_job', { name: 'ตัดต่อ', value: 3000, payment_status: 'paid', ...(paid_date ? { paid_date } : {}) });
    const job = t.saved[0].record;
    assert.deepEqual([job.received, job.paymentStatus, job.payDate, job.isPosted], [3000, 'paid', expected, true]);
  }
  const sent = box({ said: 'ตัดต่อ 3000 ส่งงานแล้ว รับเงินวันที่ 27' });
  await sent.run('propose_add_job', { name: 'ตัดต่อ', value: 3000, payment_status: 'paid', paid_date: '2026-12-27', delivered: true, delivery_date: TODAY });
  assert.deepEqual([sent.saved[0].record.isPosted, sent.saved[0].record.postDate, sent.saved[0].record.received, sent.saved[0].record.payDate], [true, TODAY, 0, '2026-12-27']);
  // The day to send it is its own day.
  const both = box({ said: 'ตัดต่อ 3000 ส่งวันที่ 26 รับเงินวันที่ 30' });
  await both.run('propose_add_job', { name: 'ตัดต่อ', value: 3000, payment_status: 'paid', paid_date: '2026-12-30', delivered: true, delivery_date: '2026-12-26' });
  const job = both.saved[0].record;
  assert.deepEqual([job.isPosted, job.postDate, job.received, job.payDate], [false, '2026-12-26', 0, '2026-12-30']);
});

test('a deposit, an installment and money from family that come later are not received either', async () => {
  const deposit = box({ said: 'งานถ่ายรูป 20000 มัดจำ 5000 เข้าวันที่ 27' });
  await deposit.run('propose_add_job', { name: 'ถ่ายรูป', value: 20000, payment_status: 'partial', received_amount: 5000, paid_date: '2026-12-27' });
  const job = deposit.saved[0].record;
  assert.deepEqual([job.received, job.pending, job.paymentStatus, job.payDate, job.isPosted], [0, 20000, 'unpaid', '2026-12-27', false]);
  assert.deepEqual(job.installments.map((part: any) => [part.amount, part.dueDate, part.status]), [[5000, '2026-12-27', 'pending'], [15000, null, 'pending']]);

  const parts = box();
  await parts.run('propose_add_job', { name: 'เว็บไซต์', value: 9000, installments: [{ amount: 3000, paid: true, paid_date: TODAY }, { amount: 3000, paid: true, paid_date: '2027-01-24' }, { due_date: '2027-02-24' }] });
  assert.deepEqual(parts.saved[0].record.installments.map((part: any) => [part.status, part.dueDate, part.paidAt]), [['paid', null, TODAY], ['pending', '2027-01-24', null], ['pending', '2027-02-24', null]]);
  assert.equal(parts.saved[0].record.received, 3000);

  const family = box({ said: 'แม่จะโอนให้ 3000 วันที่ 27' });
  const { card } = await family.run('propose_add_job', { name: 'เงินจากแม่', client: 'แม่', value: 3000, type: 'รายรับอื่น', payment_status: 'paid', paid_date: '2026-12-27', delivered: true, delivery_date: '2026-12-27' });
  assert.deepEqual([family.saved[0].record.received, family.saved[0].record.payDate, family.saved[0].record.isPosted], [0, '2026-12-27', true]);
  assert.doesNotMatch(JSON.stringify(savedMoneyMessage([{ ...card, saved: { kind: 'add_job', name: 'เงินจากแม่', ref: 'job_id=j1' } }])), /รับเงินเข้าแล้ว|income-v1|\+฿/);
});

const OPEN = { id: 'j1', name: 'ตัดต่อ', client: 'ลูกค้าตัวอย่าง', type: '', note: '', value: 3000, whtRate: 0, received: 0, pending: 3000, creditTerm: 0, status: 'pending', paymentStatus: 'unpaid', isPosted: true, postDate: '2026-12-01', payDate: null };

test('a job already waiting is not ticked as paid by a day still to come, by a rule or by เลขา', async () => {
  const jobs = [{ id: 'j1', name: 'ตัดต่อ', client: '', pending: 3000 }];
  for (const said of ['ตัดต่อ 3000 รับเงินวันที่ 27', 'ตัดต่อ 3000 รับเงินพรุ่งนี้', 'ตัดต่อ 3000 รับเงิน 27 ธ.ค.', 'ตัดต่อ 3000 ได้เงินวันศุกร์', 'ลูกค้าจะโอน 3000', 'ตัดต่อ 3000 ลูกค้าจะโอนสิ้นเดือน', 'ตัดต่อ 3000 รับเงินแล้ววันที่ 20']) {
    assert.equal(matchPayment(said, jobs, TODAY), null, said);
  }
  assert.ok(matchPayment('ตัดต่อ 3000 โอนมาแล้ว', jobs, TODAY), 'money that came is still recorded with no model');

  const t = box({ jobs: [OPEN] });
  for (const [name, args] of [['propose_record_payment', { job_id: 'j1', mode: 'full', date: '2026-12-27' }], ['propose_record_payments', { job_ids: ['j1'], date: '2026-12-27' }],
    ['propose_edit_job', { job_id: 'j1', payment_status: 'paid', paid_date: '2026-12-27' }]] as const) {
    const { card, result } = await t.run(name, args as never);
    assert.equal(card, undefined, name);
    assert.equal(result.ok, false);
    assert.match(JSON.stringify(result), /pay_date/, 'says what to do instead');
  }
  assert.equal(t.saved.length, 0);
  assert.equal((await t.run('propose_record_payment', { job_id: 'j1', mode: 'full' })).card?.kind, 'confirm');
  const moved = await t.run('propose_edit_job', { job_id: 'j1', pay_date: '2026-12-27' });
  assert.equal(moved.card?.kind, 'confirm');
});

test('a pasted list with money still to come goes to เลขา; received money stays with the rules', () => {
  for (const line of ['ตัดต่อคลิปเอ 3000 รับเงิน 27 ธ.ค.', 'ถ่ายรูปบี 5000 ได้เงินวันที่ 30', 'ลูกค้าเอจะโอน 3000']) assert.equal(parseEntries(`${line}\nค่ารถ 200`, TODAY, NOW), null, line);
  assert.deepEqual(parseEntries('รับเงินค่าตัดต่อเอ 3000 20 ธ.ค.\nรับเงินค่าถ่ายบี 5000 วันนี้', TODAY, NOW)?.entries.map(entry => [entry.kind, entry.date]), [['income', '2026-12-20'], ['income', TODAY]]);
});

test('a job saved as received on a day still to come can be put right in the chat; real receipts stay protected', async () => {
  const wrong = { ...OPEN, received: 3000, pending: 0, status: 'done', paymentStatus: 'paid', payDate: '2026-12-27' };
  const t = box({ jobs: [wrong] });
  const { card } = await t.run('propose_edit_job', { job_id: 'j1', payment_status: 'unpaid', pay_date: '2026-12-28' });
  assert.equal(card?.kind, 'confirm');
  const job = t.saved[0].record;
  assert.deepEqual([job.received, job.pending, job.paymentStatus, job.status, job.payDate], [0, 3000, 'unpaid', 'pending', '2026-12-28']);
  for (const real of [{ payDate: TODAY }, { payDate: '2026-12-20' }, { depositDate: '2026-12-10', depositAmount: 1000 }]) {
    assert.equal(calculateJobFinancialEdit({ ...wrong, ...real } as never, statuses as never, { payment_status: 'unpaid' }, TODAY).ok, false, JSON.stringify(real));
  }
});

test('เลขา is told the same thing', async () => {
  const { readFileSync } = await import('node:fs');
  const prompt = readFileSync('backend/src/ai/prompt.ts', 'utf8');
  assert.match(prompt, /a day still to come is never received/);
  assert.match(prompt, /delivery not mentioned → delivered today, paid or not/);
});
