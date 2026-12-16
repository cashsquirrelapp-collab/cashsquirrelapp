import test from 'node:test';
process.env.LIFF_ID ||= '1234567890-abcdEFGH';
process.env.APP_URL ||= 'https://krarok.com';
import assert from 'node:assert/strict';
import { commissionRequest, lineCommissionTurn, readShops, type CommissionShops } from '../backend/src/ai/lineCommission';

// Owner, 2026-12-16, "ทำเลย เวอร์ชันง่ายสุด": a page admin earns 0.6% of every order and "ต้องมานั่งคำนวณเองทุกๆวัน".
const SHOPS: CommissionShops = { 'ร้านเอ': { name: 'ร้านเอ', rate: 0.6, months: {} } };

test('the words: a rate kept once, the day\'s sales of a kept shop, a summary; one-off records stay with เลขา', () => {
  assert.deepEqual(commissionRequest('ร้านเอ คอม 0.6%', {}), { kind: 'rate', key: 'ร้านเอ', name: 'ร้านเอ', rate: 0.6, sales: null });
  assert.deepEqual(commissionRequest('ค่าคอมร้านเอ 0.6%', {}), { kind: 'rate', key: 'ร้านเอ', name: 'ร้านเอ', rate: 0.6, sales: null });
  assert.deepEqual(commissionRequest('Shop B ค่าคอม 1.5 เปอร์เซ็นต์', {}), { kind: 'rate', key: 'shopb', name: 'Shop B', rate: 1.5, sales: null });
  assert.deepEqual(commissionRequest('ร้านเอ ยอดขายวันนี้ 48,500 คอม 0.6%', {}), { kind: 'rate', key: 'ร้านเอ', name: 'ร้านเอ', rate: 0.6, sales: 48500 });
  assert.deepEqual(commissionRequest('ร้านเอ 48,500', SHOPS), { kind: 'sales', key: 'ร้านเอ', sales: 48500 });
  assert.deepEqual(commissionRequest('ร้านเอ ยอดขาย 1,250.50 บาท', SHOPS), { kind: 'sales', key: 'ร้านเอ', sales: 1250.5 });
  assert.deepEqual(commissionRequest('ร้านเอ -48,500', SHOPS), { kind: 'sales', key: 'ร้านเอ', sales: -48500 });
  assert.deepEqual(commissionRequest('สรุปค่าคอม', SHOPS), { kind: 'summary', key: null, previous: false });
  assert.deepEqual(commissionRequest('เดือนนี้ได้ค่าคอมรวมเท่าไหร่', SHOPS), { kind: 'summary', key: null, previous: false });
  assert.deepEqual(commissionRequest('สรุปค่าคอมร้านเอเดือนที่แล้ว', SHOPS), { kind: 'summary', key: 'ร้านเอ', previous: true });
  for (const other of ['ร้านเอ 48,500', 'สรุปค่าคอม']) assert.equal(commissionRequest(other, {}), null, `${other}: no shop kept, เลขา answers`);
  for (const oneOff of ['ค่าคอมร้านกระเป๋าบี 5% จากยอดขาย 120,000 จ่ายวันที่ 30 ธ.ค.', 'ร้านครีมซี จ้างแอดมินเดือนละ 8,000 บวกค่าคอม 3% จากยอดขาย 50,000',
    'จ่ายค่าคอมให้เซล 5%', 'ได้ค่าคอม 5% ครับ', 'ร้านเอ ส่งงานแล้ว', 'ร้านเอ 500 กับ 300', 'ค่ากาแฟ 60', 'VAT 7%'])
    assert.equal(commissionRequest(oneOff, SHOPS), null, oneOff);
});

const owner = (shops: CommissionShops = {}) => ({ user_id: '11111111-1111-4111-8111-111111111111', notif_settings: { commissionShops: shops } }) as never;
function fakeDb(jobs: { id: string }[] = []) {
  const saved: { name?: string; args?: Record<string, unknown>; record?: Record<string, unknown>; kind?: string }[] = [];
  return { saved, db: {
    loadAccount: async () => ({ user: { user_id: '11111111-1111-4111-8111-111111111111', jobs, expenses: [], statuses: [], settings: {} }, versions: Object.fromEntries(jobs.map(job => [job.id, 1])), absentRecords: new Set() }),
    saveProposal: async (proposal: Record<string, unknown>) => { saved.push(proposal as never); return { id: `p${saved.length}`, ...proposal }; },
  } as never };
}
const job = (id: string, value: number) => ({ id, name: 'ค่าคอมร้านเอ ธ.ค. 2569', client: 'ร้านเอ', value, received: 0, pending: value, status: 'pending', type: 'ค่าคอม',
  postDate: '2026-12-16', payDate: '2026-12-31', creditTerm: 15, isPosted: true, note: '' });

test('LINE: the rate is kept; the day\'s sales make one commission job, the next day adds to it, a minus takes it off', async () => {
  const kept: CommissionShops[] = [];
  const keep = async (_userId: string, shops: CommissionShops) => { kept.push(shops); };
  const now = new Date('2026-12-16T12:00:00Z');

  const rate = await lineCommissionTurn(owner(), 'ร้านเอ คอม 0.6%', { keep, now, db: fakeDb().db, confirm: async () => { throw new Error('nothing to save yet'); } });
  assert.match(rate!.text, /จำไว้แล้วครับ ร้านเอ ค่าคอม 0\.6%/);
  assert.match(rate!.text, /“ร้านเอ 48,500”/);
  assert.equal(kept.at(-1)!['ร้านเอ'].rate, 0.6);

  // Day one: a new job of ฿291, unpaid until the month's last day.
  const first = fakeDb();
  const day1 = await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ 48,500', { keep, now, db: first.db, confirm: async () => ({ jobId: 'j1' }) });
  const added = first.saved[0].record as Record<string, unknown>;
  assert.equal(first.saved[0].kind, 'add_job');
  assert.equal(added.name, 'ค่าคอมร้านเอ ธ.ค. 2569');
  assert.equal(added.client, 'ร้านเอ');
  assert.equal(added.value, 291);
  assert.equal(added.payDate, '2026-12-31');
  assert.match(day1!.text, /ยอดขาย: ฿48,500\nค่าคอม 0\.6%: ฿291\nเดือนนี้รวม: ฿291 \(ยอดขาย ฿48,500 · 1 วัน\)/);
  assert.match(day1!.text, /\[บันทึกแล้ว: บันทึกค่าคอมแล้ว · ค่าคอมร้านเอ ธ\.ค\. 2569 · job_id=j1\]/);
  assert.deepEqual(kept.at(-1)!['ร้านเอ'].months['2026-12'], { jobId: 'j1', sales: 48500, commission: 291, days: ['2026-12-16'] });

  // Day two: the same job grows; no second job.
  const second = fakeDb([job('j1', 291)]);
  const day2 = await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ 30,000', { keep, now: new Date('2026-12-17T12:00:00Z'), db: second.db, confirm: async () => ({ jobId: 'j1' }) });
  assert.equal(second.saved[0].kind, 'edit_job');
  assert.equal((second.saved[0].record as Record<string, unknown>).value, 471);
  assert.match(day2!.text, /เดือนนี้รวม: ฿471 \(ยอดขาย ฿78,500 · 2 วัน\)/);

  // Sent wrong: a minus takes it off; more than the month has is refused.
  const fix = fakeDb([job('j1', 471)]);
  const minus = await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ -30,000', { keep, now: new Date('2026-12-17T13:00:00Z'), db: fix.db, confirm: async () => ({ jobId: 'j1' }) });
  assert.match(minus!.text, /หักยอดขายร้านเอออกแล้วครับ/);
  assert.equal((fix.saved[0].record as Record<string, unknown>).value, 291);
  const tooMuch = await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ -100,000', { keep, now, db: fakeDb([job('j1', 291)]).db, confirm: async () => ({ jobId: 'j1' }) });
  assert.match(tooMuch!.text, /หักไม่ได้ครับ/);

  // The job deleted in the app meanwhile: a new one for the month.
  const gone = fakeDb([]);
  await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ 10,000', { keep, now: new Date('2026-12-18T12:00:00Z'), db: gone.db, confirm: async () => ({ jobId: 'j2' }) });
  assert.equal(gone.saved[0].kind, 'add_job');
  assert.equal((gone.saved[0].record as Record<string, unknown>).value, 351);

  // A summary to send the shop; the first sales of January bring December's summary.
  const summary = await lineCommissionTurn(owner(kept.at(-1)), 'สรุปค่าคอม', { keep, now: new Date('2026-12-31T12:00:00Z') });
  assert.equal(summary!.text, 'สรุปยอดขายร้านเอ ธ.ค. 2569\nยอดขายรวม: ฿58,500 (3 วัน)\nค่าคอม 0.6%: ฿351');
  const january = fakeDb();
  const jan = await lineCommissionTurn(owner(kept.at(-1)), 'ร้านเอ 20,000', { keep, now: new Date('2027-01-02T12:00:00Z'), db: january.db, confirm: async () => ({ jobId: 'j3' }) });
  assert.equal((january.saved[0].record as Record<string, unknown>).name, 'ค่าคอมร้านเอ ม.ค. 2570');
  assert.match(jan!.text, /สรุปเดือน ธ\.ค\. 2569\nยอดขายรวม: ฿58,500 \(3 วัน\)\nค่าคอม 0\.6%: ฿351/);
  assert.deepEqual(Object.keys(readShops(kept.at(-1))['ร้านเอ'].months), ['2026-12', '2027-01']);
});
