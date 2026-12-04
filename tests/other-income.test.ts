import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OTHER_INCOME_TYPE } from '../shared/jobTypes';
import { parseLineJobRequest, parseLineQuickDraft } from '../backend/src/services/lineQuickDraft';
import { matchPayment, presetRecordCall } from '../backend/src/ai/presetRecord';
import { buildJobFromDraft } from '../backend/src/services/lineAssistant';
import { nextJobQuestion } from '../backend/src/services/lineJobQuestions';

// Owner, 2026-12-04: "บันทึกเงินแม่โอนให้ 3,000 บาทวันนี้" was refused because เลขา thought only work income counts.
const today = '2026-12-04';
const read = (text: string) => parseLineQuickDraft(text, { today }) ?? parseLineJobRequest(text);

test('other income: money from family, friends, refunds and interest is read as paid รายรับอื่น on the day said', () => {
  const cases: [string, string, string, number, string][] = [
    ['บันทึกเงินแม่โอนให้ 3,000 บาทวันนี้', 'เงินจากแม่', 'แม่', 3000, today],
    ['แม่โอนให้ 3000', 'เงินจากแม่', 'แม่', 3000, today],
    ['ได้เงินจากพ่อ 2,000 เมื่อวาน', 'เงินจากพ่อ', 'พ่อ', 2000, '2026-12-03'],
    ['พี่ให้เงินมา 500', 'เงินจากพี่', 'พี่', 500, today],
    ['เพื่อนคืนเงิน 500', 'เงินคืนจากเพื่อน', 'เพื่อน', 500, today],
    ['ดอกเบี้ยเงินฝาก 120', 'ดอกเบี้ยเงินฝาก', '', 120, today],
    ['รายรับ แม่โอนให้ 3000 วันที่ 2', 'เงินจากแม่', 'แม่', 3000, '2026-12-02'],
  ];
  for (const [text, name, client, value, day] of cases) {
    const result = read(text);
    assert.equal(result?.intent, 'add_job', text);
    assert.equal(result?.jobType, OTHER_INCOME_TYPE, text);
    assert.equal(result?.jobName, name, text);
    assert.equal(result?.jobClient, client, text);
    assert.equal(result?.jobValue, value, text);
    assert.equal(result?.jobPaymentStatus, 'paid', text);
    assert.equal(result?.jobWhtRate, 0, text);
    assert.equal(result?.jobPaidDate, day, text);
  }
});

test('other income: a client, a company, a fee, a future day or a plan is never read as other income', () => {
  for (const text of ['ลูกค้าโอนให้ 5000', 'บริษัทเอโอนมา 5000', 'ได้เงินค่าตัดต่อ 3000', 'แม่โอนให้ 3000 พรุ่งนี้', 'แม่จะโอนให้ 3000', 'แม่โอนให้ไหม 3000']) {
    assert.notEqual(read(text)?.jobType, OTHER_INCOME_TYPE, text);
  }
  assert.equal(read('ค่ากาแฟ 60')?.intent, 'add_expense');
});

test('other income in LINE: nothing is asked, and the record is paid and dated the day the money came', () => {
  const result = read('ได้เงินจากพ่อ 2,000 เมื่อวาน')!;
  const draft = { name: result.jobName, client: result.jobClient, type: result.jobType, value: result.jobValue,
    paymentStatus: result.jobPaymentStatus, whtRate: result.jobWhtRate, paidDate: result.jobPaidDate };
  assert.equal(nextJobQuestion(draft), null);
  const job = buildJobFromDraft(draft);
  assert.equal(job.type, OTHER_INCOME_TYPE);
  assert.equal(job.paymentStatus, 'paid');
  assert.equal(job.received, 2000);
  assert.equal(job.pending, 0);
  assert.equal(job.payDate, '2026-12-03');
  assert.equal(job.postDate, '2026-12-03');
});

test('other income in the app chat: the rule card, and never matched to a job that happens to owe the same amount', () => {
  const call = presetRecordCall('แม่โอนมา 3000 เมื่อวาน', today);
  assert.equal(call?.name, 'propose_add_job');
  assert.deepEqual({ type: call?.args.type, client: call?.args.client, paid: call?.args.paid_date, delivered: call?.args.delivery_date, status: call?.args.payment_status, wht: call?.args.wht_rate },
    { type: OTHER_INCOME_TYPE, client: 'แม่', paid: '2026-12-03', delivered: '2026-12-03', status: 'paid', wht: 0 });
  assert.equal(presetRecordCall('ดอกเบี้ยเงินฝาก 120', today)?.args.client, 'ไม่ระบุ');
  assert.equal(matchPayment('แม่โอนมา 3000', [{ id: 'j1', name: 'ตัดต่อ', client: 'ร้านบี', pending: 3000 }], today), null);
  assert.notEqual(matchPayment('ร้านบีโอนมา 3000', [{ id: 'j1', name: 'ตัดต่อ', client: 'ร้านบี', pending: 3000 }], today), null);
});
