import test from 'node:test';
process.env.LIFF_ID ||= '1234567890-abcdEFGH';
process.env.APP_URL ||= 'https://krarok.com';
import assert from 'node:assert/strict';
import { parseDelivered, closestJobs, jobCloseness, lineDeliveredTurn } from '../backend/src/ai/lineDelivered';

// Owner, 2026-12-13: "ส่ง behind พี่คิดแล้วนะ" took three messages and a tap; find the closest name and mark it delivered.
test('the words that say a job was delivered, and the name in them', () => {
  assert.equal(parseDelivered('ส่ง behind พี่คิดแล้วนะ'), 'behind พี่คิด');
  assert.equal(parseDelivered('คลิป behind พี่คิดร้องเพลงส่งแล้ว'), 'คลิป behind พี่คิดร้องเพลง');
  assert.equal(parseDelivered('ส่งงานแล้วนะ งาน behind'), 'behind');
  assert.equal(parseDelivered('ส่งงาน รีวิวครีม ให้ลูกค้าแล้วครับ'), 'รีวิวครีม');
  assert.equal(parseDelivered('ลงว่าส่งงานโลโก้ร้านกาแฟแล้ว'), 'โลโก้ร้านกาแฟ');
  for (const not of ['ส่งบิลแล้ว', 'ส่งใบแจ้งหนี้ behind แล้ว', 'ลูกค้าโอนเงินแล้ว', 'ส่งงาน behind แล้วหรือยัง', 'ยังไม่ได้ส่ง behind', 'ส่งงานแล้ว',
    'ส่งให้แล้ว', 'เตือนส่งงานตอน 19:00', 'ส่งงานสุขะ 14 ธ.ค.', 'ส่ง behind แล้ว ได้ 5000 บาท', 'พรุ่งนี้ส่ง behind', 'ส่งงาน behind\nแล้ว'])
    assert.equal(parseDelivered(not), null, not);
});

const job = (id: string, name: string, client = '', isPosted = false, extra: Record<string, unknown> = {}): never & { id: string } =>
  ({ id, name, client, isPosted, value: 5000, received: 0, pending: 5000, status: 'pending', type: 'Other', postDate: '2026-12-20', payDate: '2027-01-19', creditTerm: 30, ...extra }) as never;

test('the closest work by name and client; one that stands out, or the close ones to ask', () => {
  const jobs = [job('a', 'ตัดต่อ Behind พี่คิดร้องเพลง', 'พี่คิด'), job('b', 'โลโก้ร้านกาแฟ', 'คุณเอ'), job('c', 'คลิปรีวิวครีม', 'แบรนด์บี')];
  assert.equal(closestJobs('behind พี่คิด', jobs).pick?.id, 'a');
  assert.equal(closestJobs('คลิป behind พี่คิดร้องเพลง', jobs).pick?.id, 'a');
  assert.equal(closestJobs('ร้านกาแฟ', jobs).pick?.id, 'b');
  assert.equal(closestJobs('ถ่ายพรีเวดดิ้ง', jobs).pick, null);
  assert.ok(jobCloseness('behind', jobs[0]) >= 0.9);
  const twins = [job('x', 'คลิป Behind ตอน 1'), job('y', 'คลิป Behind ตอน 2'), job('z', 'โลโก้')];
  const both = closestJobs('behind', twins);
  assert.equal(both.pick, null);
  assert.deepEqual(both.close.map(item => (item as { id: string }).id).sort(), ['x', 'y']);
});

const owner = { user_id: '11111111-1111-4111-8111-111111111111', notif_settings: {} } as never;
const NOW = new Date('2026-12-13T15:00:00Z');
function fakeDb(jobs: { id: string }[]) {
  const versions = Object.fromEntries(jobs.map(item => [item.id, 1]));
  const saved: Record<string, unknown>[] = [];
  return { saved, db: {
    loadAccount: async () => ({ user: { user_id: '11111111-1111-4111-8111-111111111111', jobs, expenses: [], statuses: [], settings: {} }, versions, absentRecords: new Set() }),
    saveProposal: async (proposal: Record<string, unknown>) => { saved.push(proposal); return { id: `p${saved.length}`, ...proposal }; },
  } as never };
}

test('LINE: one close job is marked delivered at once, with a done card; several are asked with a tap each', async () => {
  const one = fakeDb([job('a', 'ตัดต่อ Behind พี่คิดร้องเพลง', 'พี่คิด'), job('b', 'โลโก้ร้านกาแฟ')]);
  const confirmed: string[] = [];
  const done = await lineDeliveredTurn(owner, 'ส่ง behind พี่คิดแล้วนะ', { db: one.db, now: NOW, confirm: async id => { confirmed.push(id); return { path: '/jobs?job=a' }; } });
  assert.ok(done);
  assert.equal(confirmed.length, 1, 'saved at once, no tap');
  const record = (one.saved[0] as { record?: Record<string, unknown> }).record ?? {};
  assert.equal(record.isPosted, true);
  assert.equal(record.postDate, '2026-12-13', 'delivered today: the planned day was later');
  assert.match(done!.text, /ลงว่าส่งงาน ตัดต่อ Behind พี่คิดร้องเพลง แล้วครับ/);
  assert.match(JSON.stringify(done!.messages), /ส่งงานแล้ว/);
  assert.match(JSON.stringify(done!.messages), /"label":"แก้ไข"/);
  assert.match(JSON.stringify(done!.messages), /ครบกำหนดรับเงิน: 12 ม\.ค\. 2570/, 'pay date counted from the real delivery day (30 days)');

  const two = fakeDb([job('x', 'คลิป Behind ตอน 1'), job('y', 'คลิป Behind ตอน 2')]);
  const asked = await lineDeliveredTurn(owner, 'ส่ง behind แล้ว', { db: two.db, now: NOW, confirm: async () => { throw new Error('never without a pick'); } });
  const quick = (asked!.messages[0] as { quickReply?: { items: { action: { text: string } }[] } }).quickReply!.items.map(item => item.action.text);
  assert.deepEqual(quick, ['ส่งงานแล้ว: คลิป Behind ตอน 1', 'ส่งงานแล้ว: คลิป Behind ตอน 2']);
  const picked: string[] = [];
  const after = await lineDeliveredTurn(owner, 'ส่งงานแล้ว: คลิป Behind ตอน 2', { db: two.db, now: NOW, confirm: async id => { picked.push(id); return {}; } });
  assert.equal(picked.length, 1);
  assert.match(after!.text, /คลิป Behind ตอน 2/);

  const none = fakeDb([job('b', 'โลโก้ร้านกาแฟ')]);
  assert.equal(await lineDeliveredTurn(owner, 'ส่ง behind แล้ว', { db: none.db, now: NOW }), null, 'no close name: เลขา answers as before');
  const already = fakeDb([job('a', 'ตัดต่อ Behind', '', true, { postDate: '2026-12-10' })]);
  assert.match((await lineDeliveredTurn(owner, 'ส่ง behind แล้ว', { db: already.db, now: NOW }))!.text, /ลงว่าส่งงานแล้วตั้งแต่/);
});
