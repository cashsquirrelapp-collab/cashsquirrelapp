import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';

// Owner, 2026-12-23: "การ์ดในไลน์ต่อเลย ให้มันสมูทมากกว่านี้แล้วก็มีรูปภาพ … การ์ดทุกการ์ด". Every card says what it is with a picture; a
// saved job wears the photograph it has on the board, and one whose pictures were taken away keeps the drawn head.
process.env.APP_URL = 'https://cards.example.com';
const { savedMoneyMessage } = await import('../backend/src/ai/lineBridge.js');
const { savedEntriesMessage } = await import('../backend/src/ai/lineEntrySaved.js');
const { jobPictureOf, jobPicturesOf, jobPictureUrl } = await import('../backend/src/services/lineJobPicture.js');
const { BAND_EDGE, LINE_SCENES, sceneFile } = await import('../backend/src/services/lineScenes.js');
const { boardMessages } = await import('../backend/src/ai/lineBoardCard.js');
const { appointmentSetMessage } = await import('../backend/src/ai/lineAppointmentCard.js');
const A = await import('../backend/src/services/lineAssistant.js');
const { BOARD_COVERS, NO_PICTURE } = await import('../shared/boardLook.js');

const pub = (url: string) => `frontend/public${url.replace('https://cards.example.com', '')}`;
const saved = (id: string, name: string, value = '฿5,000', more: { label: string; value: string }[] = []) => ({ kind: 'confirm', id: `p_${id}`, title: 'เพิ่มงานใหม่ 1 งาน', path: `/jobs?job=${id}`,
  saved: { kind: 'add_job', name, client: 'ร้านตัวอย่าง', startDate: '2026-12-23', ref: `job_id=${id}` },
  changes: [{ label: 'งาน', value: name }, { label: 'ลูกค้า', value: 'ร้านตัวอย่าง' }, { label: 'มูลค่า', value }, { label: 'การชำระ', value: 'ยังไม่จ่าย' }, { label: 'ครบกำหนดรับเงิน', value: '15 ม.ค. 2570' }, ...more] }) as any;
const old = { id: 'old', name: 'โลโก้ร้านกาแฟ', client: 'คุณเอ', value: 6000, pending: 6000, status: 'pending', startDate: '2026-12-20', payDate: '2026-12-25' };
const user = { user_id: 'u1', jobs: [old], settings: {} } as any;
const bare = { ...user, settings: { boardLook: { noPictures: true } } } as any;

test('every picture a card can ask for is in the site, small enough for a phone', () => {
  for (const scene of Object.keys(LINE_SCENES)) assert.ok(existsSync(pub(sceneFile(scene as keyof typeof LINE_SCENES))), scene);
  assert.ok(existsSync(pub(BAND_EDGE.file)));
  for (const cover of BOARD_COVERS) for (const small of [false, true]) {
    const file = pub(jobPictureUrl(cover, small)!);
    assert.ok(existsSync(file), file);
    assert.ok(statSync(file).size < 90_000, `${file} is heavy`);
  }
});

test('a saved job wears its own photograph, the one it has on the board, with its name, value and pay day', () => {
  const card = savedMoneyMessage([saved('n1', 'ถ่ายภาพสินค้า')], user) as any;
  const cover = jobPictureOf(user, { id: 'n1', name: 'ถ่ายภาพสินค้า', type: '', startDate: '2026-12-23' })!;
  assert.ok(cover);
  const hero = JSON.stringify(card.contents.hero);
  assert.ok(hero.includes(jobPictureUrl(cover)!));
  for (const words of ['✓ บันทึกงานแล้ว', 'ถ่ายภาพสินค้า', 'ร้านตัวอย่าง']) assert.ok(hero.includes(`"text":"${words}"`), words);
  const body = JSON.stringify(card.contents.body);
  assert.match(body, /"text":"มูลค่างาน".*"text":"฿5,000".*"text":"วันรับเงิน".*"text":"15 ม.ค. 2570"/);
  assert.equal(body.match(/วันรับเงิน/g)?.length, 1, 'the pay day is said once');
});

test('a name longer than the photograph holds is written in full under it', () => {
  const name = 'ถ่ายภาพนิ่งและวิดีโอสั้นสำหรับแคมเปญปีใหม่ของร้านอาหารครอบครัวสาขาเชียงใหม่';
  assert.ok(JSON.stringify((savedMoneyMessage([saved('n1', name)], user) as any).contents.body).includes(`"text":"${name}"`));
});

test('pictures taken away on the board stay away in LINE: the drawn head, and lists of words', () => {
  assert.equal(jobPicturesOf(bare).size, 0);
  const one = JSON.stringify(savedMoneyMessage([saved('n1', 'ถ่ายภาพสินค้า')], bare));
  assert.ok(one.includes('/line/saved-card/job-v1.png') && !one.includes('/line/job-cover/'));
  assert.ok(!JSON.stringify(savedMoneyMessage([saved('n1', 'ก'), saved('n2', 'ข')], bare)).includes('/line/job-cover/'));
  assert.equal(jobPictureOf(user, { id: 'n1', name: 'ถ่ายภาพสินค้า', cover: NO_PICTURE }), null);
});

test('lists show each job\'s small photograph: several saved, รอรับเงิน, the board\'s moves', () => {
  const several = JSON.stringify(savedMoneyMessage([saved('n1', 'ถ่ายภาพสินค้า'), saved('n2', 'ตัดต่อคลิป')], user));
  assert.equal(several.match(/\/line\/job-cover\/[a-z0-9-]+-s-v1\.jpg/gi)?.length, 2);
  const unpaid = JSON.stringify(A.buildUnpaidJobsMessage(A.buildDataSnapshot(user)));
  assert.ok(unpaid.includes(jobPictureUrl(jobPicturesOf(user).get('old')!, true)!));
  const moved = JSON.stringify(boardMessages([{ move: { id: 'old', name: 'โลโก้ร้านกาแฟ' } }], () => 'https://cards.example.com/line/job-cover/coffee-s-v1.jpg'));
  assert.match(moved, /coffee-s-v1\.jpg/);
});

test('reminders and pasted records carry a picture of what they are', () => {
  const info = { id: 'a1', title: 'ประชุมลูกค้า', date: '2026-12-24', start: '14:00', remindAt: '2026-12-24', remindTime: '13:00' };
  // One reminder has no band and no picture (owner, 2026-12-23: "เอาหัวการ์ดด้านบนออก"); several keep theirs ("หลายรายการเอาแบบนี้").
  assert.doesNotMatch(JSON.stringify(appointmentSetMessage([info] as never)), /\/line\/scene\/|"header"/);
  assert.match(JSON.stringify(appointmentSetMessage([info, { ...info, id: 'a2' }] as never)), /\/line\/scene\/calendar-v1\.png/);
  const rows = savedEntriesMessage([{ kind: 'job', name: 'ตัดต่อคลิป', amount: 2000, date: '2026-12-23', picture: null }], '2026-12-23');
  assert.match(JSON.stringify(rows), /"text":"ต","size":"md"/, 'the first letter where the others have a photograph');
});
