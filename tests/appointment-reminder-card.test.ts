import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { AppointmentCardInfo, AssistantCard } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-12 (a LINE chat where a student's "ส่งงานสุขะ 14 ธ.ค." was asked its price and client three times, then
// refused at 0 บาท): "ถ้าเขาไม่ได้บอกเวลาเอา 10 โมงเลย ... ถ้ามีการ์ดขึ้นมาเกี่ยวกับพวกเวลา ก็สามารถที่จะเข้าไปแก้ไขเรื่องเวลาได้
// ... ทำการ์ดเวลาตั้งเตือนขึ้นมาต่างหาก". Something with a day and no pay goes on the calendar at once, and LINE shows its own
// reminder card whose แก้ไขเวลา is LINE's date-and-time picker, saved by rules.

const saved = { APP_URL: process.env.APP_URL, LIFF_ID: process.env.LIFF_ID };
process.env.APP_URL = 'https://krarok.example';
process.env.LIFF_ID = '2012039027-test';
after(() => { for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });

const info = (over: Partial<AppointmentCardInfo> = {}): AppointmentCardInfo => ({
  id: 'apt-abc12345', title: 'ส่งงานสุขะ เรื่องระบบสืบพันธุ์', date: '2026-12-14', start: '10:00', remindAt: '2026-12-14', remindTime: '10:00', ...over });

// Owner, 2026-12-23: "เอาหัวการ์ดด้านบนออก ให้เหลือแค่เวลาด้านซ้าย ชื่อโปรเจกต์งาน ปุ่มแก้ไข และปุ่มเปิดตารางงาน แค่นั้น".
test('the reminder card: only the day and time, the name, แก้ไขเวลา as LINE\'s own picker and เปิดตารางงาน; no header', async () => {
  const { appointmentSetMessage } = await import('../backend/src/ai/lineAppointmentCard');
  const message = appointmentSetMessage([info({ timeSetForYou: true })]) as { type: string; altText: string; contents: Record<string, unknown> };
  const all = JSON.stringify(message);
  assert.equal(message.type, 'flex');
  assert.equal((message.contents as { type: string }).type, 'bubble');
  assert.match(message.altText, /^ตั้งเตือนแล้ว: ส่งงานสุขะ/);
  // Design B, the ticket (owner, 2026-12-16, "B"): small and white, the day and the time large on a brick-red stub, no icon.
  assert.equal((message.contents as { size: string }).size, 'kilo');
  assert.match(all, /"backgroundColor":"#A63F1B"/);
  assert.doesNotMatch(all, /reminder-clock|"cornerRadius":"999px"/, 'no clock icon, no pills');
  assert.ok(!('header' in message.contents) && !('hero' in message.contents), 'no band on top');
  assert.match(all, /"text":"10:00","size":"xl"/);
  assert.match(all, /"text":"จ\. 14 ธ\.ค\."/);
  assert.doesNotMatch(all, /"text":"เตือน /, 'reminded at the time shown, so no second time');
  const texts = (node: unknown): string[] => (Array.isArray(node) ? node.flatMap(texts) : node && typeof node === 'object'
    ? [...((node as { type?: string; text?: string }).type === 'text' ? [(node as { text: string }).text] : []), ...texts((node as { contents?: unknown }).contents)] : []);
  const words = (over: Partial<AppointmentCardInfo> = {}) => texts([(appointmentSetMessage([info(over)]) as { contents: { body: unknown } }).contents.body]);
  assert.deepEqual(words({ timeSetForYou: true }), ['จ. 14 ธ.ค.', '10:00', 'ส่งงานสุขะ เรื่องระบบสืบพันธุ์', 'แก้ไขเวลา', 'เปิดตารางงาน'], 'nothing else on the card');
  assert.deepEqual(words({ jobId: 'job-1', about: 'ส่งงาน', title: 'ถ่ายเมนูคาเฟ่' }), ['จ. 14 ธ.ค.', '10:00', 'ถ่ายเมนูคาเฟ่', 'แก้ไขเวลา', 'เปิดตารางงาน'], 'a job\'s reminder: its name alone, the same two taps');
  // What else there is about time stands with the time at the left.
  assert.deepEqual(words({ start: '14:30', remindTime: '14:00' }).slice(0, 3), ['จ. 14 ธ.ค.', '14:30', 'เตือน 14:00']);
  assert.deepEqual(words({ start: null, remindAt: '2026-12-13', remindTime: '08:00' }).slice(0, 3), ['จ. 14 ธ.ค.', 'ทั้งวัน', 'เตือน 13 ธ.ค.\n08:00']);
  assert.deepEqual(words({ repeat: 'ทุกวันจันทร์' }).slice(0, 3), ['จ. 14 ธ.ค.', '10:00', 'ทุกวันจันทร์']);
  assert.match(all, /"type":"datetimepicker","label":"แก้ไขเวลา","data":"apt:time:apt-abc12345","mode":"datetime","initial":"2026-12-14T10:00"/);
  assert.match(all, /เปิดตารางงาน/);
  assert.doesNotMatch(all, /ai:confirm|ราคา|ลูกค้า/, 'no confirm button, no price or client');
  // Without a reminder it says why; several are one list.
  const off = JSON.stringify(appointmentSetMessage([info({ remindAt: null, remindTime: null, noReminder: 'บัญชีฟรีเตือนได้เดือนละ 5 ครั้ง เดือนนี้ครบแล้ว' })]));
  assert.match(off, /"altText":"ลงตารางงานแล้ว/);
  assert.match(off, /ยังไม่ได้ตั้งเตือน: บัญชีฟรี/);
  const two = appointmentSetMessage([info(), info({ id: 'apt-def67890', title: 'ไลฟ์สด', date: '2026-12-15', start: '00:00', remindAt: '2026-12-15', remindTime: '00:00' })]) as { altText: string; contents: { type: string } };
  assert.equal(two.contents.type, 'bubble', 'several are one list card (owner, 2026-12-15; appointments-several.test.ts)');
  assert.equal(two.altText, 'ตั้งเตือนแล้ว 2 รายการ');
});

test('the picker\'s answer becomes a command; anything else is ignored', async () => {
  const { lineEventCommand } = await import('../backend/src/handlers/line-webhook');
  const tap = (data: string, datetime?: string) => lineEventCommand({ type: 'postback', source: { type: 'user', userId: 'U1' }, postback: { data, params: datetime ? { datetime } : {} } } as never);
  assert.equal(tap('apt:time:apt-abc12345', '2026-12-14T15:30'), 'เปลี่ยนเวลานัดเลขา apt-abc12345 2026-12-14T15:30');
  assert.equal(tap('apt:time:apt-abc12345'), null, 'no moment picked');
  assert.equal(tap('apt:time:apt-abc12345', 'tomorrow'), null);
  assert.equal(tap('apt:time:../x', '2026-12-14T15:30'), null);
});

test('แก้ไขเวลา: the new time comes back as the card; a refusal is one plain line', async () => {
  const { lineAppointmentTimeCommand } = await import('../backend/src/ai/lineAppointmentCard');
  const user = { user_id: 'u1' } as UserRow;
  const asked: unknown[] = [];
  const moved = await lineAppointmentTimeCommand(user, { id: 'apt-abc12345', date: '2026-12-14', time: '15:30' }, {
    move: async (...args) => { asked.push(args.slice(1)); return info({ start: '15:30', remindTime: '15:30', timeSetForYou: true }); } });
  assert.deepEqual(asked, [['apt-abc12345', '2026-12-14', '15:30']]);
  const all = JSON.stringify(moved);
  assert.match(all, /เปลี่ยนเวลาแล้ว/);
  assert.match(all, /"text":"15:30","size":"xl"/);
  assert.doesNotMatch(all, /ไม่ได้ระบุเวลา/, 'the time is the person\'s own now');
  const refused = await lineAppointmentTimeCommand(user, { id: 'apt-abc12345', date: '2026-12-01', time: '09:00' }, { move: async () => ({ error: 'เวลานี้ผ่านไปแล้วครับ' }) });
  assert.deepEqual(refused, { type: 'text', text: 'เวลานี้ผ่านไปแล้วครับ' });
});

test('LINE: an appointment saved at once shows the reminder card, not a money slip, and the history says it was set', async () => {
  const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
  const card = { kind: 'confirm', id: 'p_00000001-0000-4000-8000-000000000000', title: 'เพิ่มนัด 1 นัด',
    changes: [{ label: 'นัด', value: 'ส่งงานสุขะ' }, { label: 'วัน', value: 'จันทร์ 14 ธ.ค. 2569' }, { label: 'เวลา', value: '10:00 น.' }],
    status: 'applied', path: '/calendar', saved: { kind: 'appointment', name: 'ส่งงานสุขะ', ref: null }, appointment: info({ title: 'ส่งงานสุขะ', timeSetForYou: true }) } as AssistantCard;
  const answer = (await lineAssistantAnswer({ user_id: 'u1' } as UserRow, 'ส่งงานสุขะ 14 ธ.ค.', [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never,
    plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: 'ตั้งเตือนให้แล้วครับ', cards: [card], route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async () => 'Abcdefghijklmnopqrstuv', saveGroup: async () => undefined,
  }))!;
  const all = JSON.stringify(answer.messages);
  assert.equal(answer.messages[0].type, 'text');
  assert.match(all, /apt:time:apt-abc12345/);
  assert.doesNotMatch(all, /บันทึกรายรับแล้ว|ai:confirm/);
  assert.equal(answer.proposalIds, undefined, 'nothing waits');
  assert.match(answer.text, /ตั้งเตือนแล้ว · ส่งงานสุขะ/);
});

test('what เลขา says after saving one: the 10 o\'clock it chose, a missing reminder and its reason, a change', async () => {
  const { appointmentSavedText } = await import('../backend/src/ai/autoSave');
  assert.match(appointmentSavedText([{ timeSetForYou: true }]), /ไม่ได้บอกเวลาไว้ เลยตั้งเป็น 10 โมงเช้าก่อน ถ้าอยากเปลี่ยน กดแก้ไขเวลาที่การ์ดได้เลย/);
  assert.equal(appointmentSavedText([{}]), 'ตั้งเตือนให้แล้วครับ ถ้าต้องเปลี่ยนเวลา กดแก้ไขเวลาที่การ์ดได้เลย');
  assert.match(appointmentSavedText([{ noReminder: 'บัญชียังไม่ได้เชื่อม LINE' }]), /ลงตารางงานให้แล้วครับ แต่ยังไม่ได้ตั้งเตือน เพราะบัญชียังไม่ได้เชื่อม LINE/);
  assert.match(appointmentSavedText([{}, {}]), /2 รายการ/);
  assert.match(appointmentSavedText([{ edited: true }]), /เปลี่ยนให้แล้ว/);
});

test('ตั้งเตือน… goes straight to the route that can write it', async () => {
  const { routeMessage } = await import('../backend/src/ai/router');
  const { decideRoute } = await import('../backend/src/ai/routingPolicy');
  assert.equal(routeMessage({ text: 'ตั้งเตือนส่งงานสุขะวันที่ 14 ให้หน่อย' }), 'action');
  assert.equal(decideRoute({ text: 'ตั้งเตือนส่งงานสุขะวันที่ 14 ให้หน่อย' }).tools, 'action');
  assert.equal(decideRoute({ text: 'ตั้งเตือนยังไง' }).tools, 'chat', 'a how-to question stays on chat');
});

// Owner, 2026-12-13: "วันจันทร์มีนัดไปเที่ยวกับเพื่อน บ่าย 2" got "จัดลงปฏิทินเรียบร้อยแล้วจ้า" and "แจ้งเตือนกูด้วย" got "จะสะบัดหาง
// เตือนให้ก่อนถึงเวลานัดแน่นอน", with nothing saved: "อันนี้คือคำโกหก".
test('routing: a stated appointment and "เตือน…ด้วย" go to the route that can save them; questions stay on chat', async () => {
  const { decideRoute } = await import('../backend/src/ai/routingPolicy');
  const { routeMessage } = await import('../backend/src/ai/router');
  for (const text of ['วันจันทร์มีนัดไปเที่ยวกับเพื่อน บ่าย 2', 'แจ้งเตือนกูด้วย', 'ฝากเตือนส่งงานด้วยนะ', 'เตือนให้หน่อยพรุ่งนี้ 10 โมงประชุม']) {
    assert.equal(decideRoute({ text }).tools, 'action', text);
    assert.equal(routeMessage({ text }), 'action', text);
  }
  for (const text of ['พรุ่งนี้มีนัดไหม', 'วันที่ 29 ว่างไหม', 'แจ้งเตือนตั้งยังไง', 'สวัสดี']) assert.equal(decideRoute({ text }).tools, 'chat', text);
});

// Owner, 2026-12-16, LINE screenshots: two confirmations with the amount, client, day and time in them went out with no card.
test('a long confirmation with the details inside is still a claim; a question back with "…มาให้แล้ว เลขา…" is not', async () => {
  const { claimsDone } = await import('../backend/src/ai/gateway');
  for (const text of ['ตั้งเตือนรับเงิน 11,800 บาท พรุ่งนี้บ่ายสามให้เรียบร้อยแล้วจ้าา 💸', 'จดนัดแก้ดราฟ ORN Thongthai พรุ่งนี้บ่ายสามให้เรียบร้อยแล้วจ้าา 😆 ตั้งใจทำนะ',
    'เพิ่มงานค่าคอมร้านกระเป๋าบี ฿6,000 กำหนดรับ 30 ธ.ค. ให้แล้วครับ', 'จดค่าคอมร้านเสื้อผ้าเอ เดือนธันวา ฿6,000 รับวันที่ 28 ธ.ค. ไว้ให้เรียบร้อยครับ'])
    assert.equal(claimsDone(text), true, text);
  for (const text of ['บอกยอดมาให้แล้วเดี๋ยวจดให้นะครับ', 'อยากให้เพิ่มงานไหนครับ ส่งชื่องานกับยอดมาให้แล้วเลขาทำต่อได้เลย', 'เดือนนี้รับมาแล้ว ฿3,600 แต่รายจ่ายแซงไปที่ ฿16,040 แล้ว'])
    assert.equal(claimsDone(text), false, text);
});

// Owner, 2026-12-16, LINE: "ลบออก" got "จัดให้ ลบรายการนี้ออกให้แล้วน้าา 😆" with nothing deleted.
test('a delete, an edit, a move or a cancel said done is a claim too; asking which one to delete is not', async () => {
  const { claimsDone } = await import('../backend/src/ai/gateway');
  for (const text of ['จัดให้ ลบรายการนี้ออกให้แล้วน้าา 😆', 'ลบงาน ORN Thngthai ออกแล้วครับ', 'แก้ยอดเป็น ฿1,200 ให้เรียบร้อยแล้วครับ', 'ย้ายนัดไปวันศุกร์บ่ายสองให้แล้วนะ',
    'ยกเลิกนัดกับลูกค้าให้เรียบร้อยครับ', 'เอารายจ่ายค่ากาแฟออกให้แล้วจ้า'])
    assert.equal(claimsDone(text), true, text);
  for (const text of ['อยากให้ลบรายการไหนครับ', 'ถ้าลบแล้วจะกู้คืนไม่ได้นะครับ', 'แก้ได้ก่อนยืนยัน', 'จะเอาออกจากรายการไหนดีครับ', 'เปลี่ยนใจเมื่อไหร่บอกเลขาได้เลย'])
    assert.equal(claimsDone(text), false, text);
});

test('the conversation route never claims a save: words that say it was put on the calendar or will be reminded are caught', async () => {
  const { claimsDone } = await import('../backend/src/ai/gateway');
  for (const text of ['นัดเที่ยวกับเพื่อนวันจันทร์ บ่ายสอง จัดลงปฏิทินเรียบร้อยแล้วจ้า 😆', 'ลงตารางงานให้เรียบร้อยแล้วครับ', 'ลงตารางให้แล้วนะ', 'จัดไปจ้า จะสะบัดหางเตือนให้ก่อนถึงเวลานัดแน่นอน', 'ตั้งเตือนให้แล้วครับ', 'บันทึกให้แล้วครับ', 'ลงนัดไว้เรียบร้อย'])
    assert.equal(claimsDone(text), true, text);
  for (const text of ['สวัสดีครับ วันนี้มีอะไรให้ช่วยไหม', 'เดือนนี้มีงานรอรับเงิน 3 งาน', 'วันที่ 29 ว่างครับ']) assert.equal(claimsDone(text), false, text);
});

test('gateway: a conversation answer that claims a save is replaced by the action model\'s real card', async () => {
  const { memoryStores, runAssistant } = await import('../backend/src/ai/gateway');
  const { aiConfig } = await import('../backend/src/ai/config');
  const { emptyUsage } = await import('../backend/src/ai/types');
  const routes: string[] = [];
  const provider = (name: 'gemini' | 'anthropic' | 'openai') => ({ name, async run(request: any) {
    const canSave = request.tools.some((tool: { name: string }) => tool.name === 'propose_add_appointment');
    routes.push(canSave ? 'action' : 'chat');
    const cards: unknown[] = [];
    if (canSave) {
      const outcome = await request.execute({ id: 'a1', name: 'propose_add_appointment', args: { title: 'เที่ยวกับเพื่อน', date: '2026-12-14', start: '14:00' } });
      assert.equal(outcome.result.ok, true, JSON.stringify(outcome.result));
      if (outcome.card) cards.push(outcome.card);
    }
    return { provider: name, model: request.model, text: canSave ? 'ลงปฏิทินให้แล้วครับ' : 'จัดลงปฏิทินเรียบร้อยแล้วจ้า', usage: emptyUsage(), toolCalls: [], cards, steps: 1 };
  } });
  const user = { user_id: '77777777-7777-4777-8777-777777777777', statuses: [], goals: [], expenses: [], jobs: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } } as unknown as UserRow;
  const reply = await runAssistant({ user, plan: 'pro', text: 'ไปเที่ยวกับเพื่อนวันจันทร์บ่ายสองนะ', channel: 'line' } as never, {
    config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite' }),
    ...memoryStores(), now: new Date('2026-12-12T20:00:00Z'),
    providers: { gemini: provider('gemini'), anthropic: provider('anthropic'), openai: provider('openai') } as never,
    fetchImpl: async () => { throw new Error('network access forbidden'); },
  });
  assert.deepEqual(routes, ['chat', 'action']);
  assert.ok(reply.cards.some(card => card.kind === 'confirm'), 'a real appointment card');
  assert.doesNotMatch(reply.text, /จัดลงปฏิทินเรียบร้อย/);
});

// Owner, 2026-12-13: "บอกว่านัด 9 โมงครับ มึงก็บันทึกให้ 9 โมงเลย ... ลูกค้าชื่อสมชาย มึงก็บันทึกสมชาย มึงห้ามหลอน": the answer to
// เลขา's own question about something to save goes where it can be saved, not to talk.
test('routing: a short answer to เลขา\'s question about a job, an appointment or a reminder goes to the route that saves', async () => {
  const { decideRoute } = await import('../backend/src/ai/routingPolicy');
  const after = (user: string, assistant: string, text: string) =>
    decideRoute({ text, history: [{ role: 'user', text: user }, { role: 'assistant', text: assistant }] as never }).tools;
  assert.equal(after('จดนัดคุยงานพรุ่งนี้', 'นัดกี่โมงดีครับ', '9 โมงครับ'), 'action');
  // The page is called ตารางงาน since 2026-12-14; asking to put something there is a save as well.
  assert.equal(decideRoute({ text: 'ลงตารางงานให้หน่อย ประชุมพรุ่งนี้ 10 โมง', history: [] as never }).tools, 'action');
  assert.equal(after('เพิ่มงานตัดคลิป 3000', 'ลูกค้าชื่ออะไรครับ', 'สมชาย'), 'action');
  assert.equal(after('พรุ่งนี้มีอะไรบ้าง', 'พรุ่งนี้มีส่งงานตัดต่อครับ ถ้ามีนัดอื่นบอกเวลาได้เลย จะลงปฏิทินให้ไหม', 'พรุ่งนี้ 9 โมง ประชุม'), 'action');
  assert.equal(after('สวัสดี', 'สวัสดีครับ วันนี้เป็นไงบ้าง', 'เหนื่อยมาก'), 'chat');
  assert.equal(after('หิวข้าว', 'กินอะไรดีล่ะ ข้าวมันไก่ไหม', 'ก็ดีนะ'), 'chat');
});

test('prompt: short replies, no money line after a question about one\'s own schedule, and every offer kept', async () => {
  const { buildSystemPrompt } = await import('../backend/src/ai/prompt');
  const system = buildSystemPrompt({} as never);
  assert.match(system, /At most 4 short lines in at most 2 messages/);
  assert.match(system, /never after small talk, a greeting, a\s+feeling or a question about the user's own schedule, records or the app/);
  assert.match(system, /use exactly that and prepare or save\s+the card in the same turn/);
  assert.match(system, /NEW USERS/);
  assert.match(system, /Never push them to check or plan their money/);
  assert.doesNotMatch(system, /The money line is the last/);
});

// Owner, 2026-12-13 (a LINE screenshot): the second paragraph of "ทำไร" and "ทำรายได้" only invited more and was "ไร้ค่า".
test('a closing paragraph that only invites more is dropped; the answer and its figures stay', async () => {
  const { dropInvitation } = await import('../backend/src/ai/replyStyle');
  assert.equal(dropInvitation('นั่งนับถั่วรอรับทรัพย์อยู่จ้า 😆\n\nว่าแต่ช่วงนี้งานเข้าเยอะไหม หรือกำลังแพลนจะช้อปอะไรอยู่ ปรึกษาเรื่องกระเป๋าเงินกับเลขาได้ตลอดนะ'),
    'นั่งนับถั่วรอรับทรัพย์อยู่จ้า 😆');
  assert.equal(dropInvitation('เดือนนี้รับมาแล้ว ฿3,600 จ้า แต่รายจ่ายแซงไปอยู่ที่ ฿16,040 ซะแล้ว 😅\n\nช่วงนี้รายจ่ายนำโด่งเลย ลองเช็กดูหน่อยไหมว่าเงินรั่วไหลไปกับค่าอะไรบ้าง'),
    'เดือนนี้รับมาแล้ว ฿3,600 จ้า แต่รายจ่ายแซงไปอยู่ที่ ฿16,040 ซะแล้ว 😅');
  const kept = 'เดือนนี้รับมาแล้ว ฿3,600\n\nรายจ่าย ฿16,040 ลองเช็กดูไหม';
  assert.equal(dropInvitation(kept), kept, 'a paragraph with a figure stays');
  assert.equal(dropInvitation('ง่วงตอนตีสี่ ไปพักก่อนนะครับ'), 'ง่วงตอนตีสี่ ไปพักก่อนนะครับ');
});

// Owner, later on 2026-12-13: "ถามกลับ ... แล้วพี่ปาร์คกินหรือยัง ... วันนี้มีอะไรให้เลขากระรอกช่วยไหม ... อ้อนเขาบ้าง".
test('a short warm question back stays; a push to check money still goes', async () => {
  const { dropInvitation } = await import('../backend/src/ai/replyStyle');
  const { buildSystemPrompt } = await import('../backend/src/ai/prompt');
  const { offerLine } = await import('../backend/src/ai/bridge');
  for (const text of ['กินเกาลัดตุนไว้เต็มโพรงแล้วล่ะ 🌰\n\nแล้วพี่ปาร์คกินอะไรยังครับ', 'ยังไม่นอนเลยครับ\n\nวันนี้มีอะไรให้เลขาช่วยไหมครับ', 'ดึกแล้วนะ\n\nให้เลขาตั้งเตือนให้ไหม'])
    assert.equal(dropInvitation(text), text, text);
  assert.equal(dropInvitation('ยังไม่นอนเลยครับ\n\nลองเช็กดูไหมว่าเงินรั่วไปไหน'), 'ยังไม่นอนเลยครับ');
  const system = buildSystemPrompt({} as never);
  assert.match(system, /ASK BACK \(owner, 2026-12-13/);
  assert.match(system, /ONE short warm question about them/);
  assert.match(offerLine('unrelated'), /warm question back/);
});

// Owner, 2026-12-13 (a LINE screenshot: ตั้งแจ้งเตือน, then "พรุ่งนี้มีตัดคลิป…", answered "เตรียมการ์ดนัดหมายไว้ให้แล้ว" twice
// with no card): "บั๊กอีกแล้วไม่ขึ้นการ์ดแจ้งเตือนให้". The action route that answers in words with no tool runs once more.
test('gateway: an action answer that says a card is ready with no tool called runs again and makes the card', async () => {
  const { memoryStores, runAssistant, claimsDone, NO_CARD_YET } = await import('../backend/src/ai/gateway');
  const { aiConfig } = await import('../backend/src/ai/config');
  const { emptyUsage } = await import('../backend/src/ai/types');
  const { REMINDER_ASK_TEXT } = await import('../backend/src/services/lineFeatureShortcuts');
  for (const text of ['เตรียมการ์ดนัดหมายไว้ให้แล้ว กดบันทึกในแอปได้เลยน้าา', 'นี่ไง การ์ดนัดหมายตัดคลิปพรุ่งนี้ จัดการให้เรียบร้อยแล้ว'])
    assert.equal(claimsDone(text), true, text);
  const seen: boolean[] = [];
  const provider = (name: 'gemini' | 'anthropic' | 'openai') => ({ name, async run(request: any) {
    const told = JSON.stringify(request).includes('SYSTEM CHECK');
    seen.push(told);
    const cards: unknown[] = [];
    if (told) {
      const outcome = await request.execute({ id: 'a1', name: 'propose_add_appointment', args: { title: 'ตัดคลิปช่องพี่ปาร์ค 2 คลิป', date: '2026-12-14' } });
      if (outcome.card) cards.push(outcome.card);
    }
    return { provider: name, model: request.model, text: told ? 'ตั้งเตือนพรุ่งนี้ 10:00 ให้แล้วครับ' : 'จัดให้เลยจ้าา\n\nเตรียมการ์ดนัดหมายไว้ให้แล้ว กดบันทึกในแอปได้เลยน้าา', usage: emptyUsage(), toolCalls: [], cards, steps: 1 };
  } });
  const user = { user_id: '77777777-7777-4777-8777-777777777778', statuses: [], goals: [], expenses: [], jobs: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } } as unknown as UserRow;
  const reply = await runAssistant({ user, plan: 'pro', text: 'พรุ่งนี้มีตัดคลิปช่องพี่ปาร์คเอง ต้องตัดให้ได้อย่างน้อยสองคลิปอ่ะ', channel: 'line',
    history: [{ role: 'user', text: 'ตั้งแจ้งเตือน' }, { role: 'assistant', text: REMINDER_ASK_TEXT }] } as never, {
    config: aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite' }),
    ...memoryStores(), now: new Date('2026-12-13T21:00:00Z'),
    providers: { gemini: provider('gemini'), anthropic: provider('anthropic'), openai: provider('openai') } as never,
    fetchImpl: async () => { throw new Error('network access forbidden'); },
  });
  assert.deepEqual(seen, [false, true]);
  assert.ok(reply.cards.some(card => card.kind === 'confirm'), 'a real appointment card');
  assert.doesNotMatch(reply.text, /เตรียมการ์ด/);
  assert.match(NO_CARD_YET, /propose_add_appointment/);
});

// Owner, 2026-12-13 (LINE, Sun 13 Dec): "มีไปออกงานวันจันทร์บ่ายสอง" was set for Tue 15 Dec: "กูบอกว่าวันจันทร์ทำไมมันเตือนให้กู
// วันอังคาร". A day said by its weekday is counted by rules, and the prompt lists the next two weeks.
test('a day said by its weekday is the right day, whatever the model counted', async () => {
  const { spokenWeekdayDate } = await import('../shared/spokenWeekday');
  const sunday = '2026-12-13';
  assert.equal(spokenWeekdayDate('มีไปออกงานวันจันทร์บ่ายสอง', sunday), '2026-12-14');
  assert.equal(spokenWeekdayDate('ประชุมวันศุกร์', sunday), '2026-12-18');
  assert.equal(spokenWeekdayDate('วันพฤหัสบดี 10 โมง', sunday), '2026-12-17');
  assert.equal(spokenWeekdayDate('จันทร์นี้', '2026-12-14'), '2026-12-14');
  assert.equal(spokenWeekdayDate('วันจันทร์', '2026-12-14'), '2026-12-21');
  assert.equal(spokenWeekdayDate('ศุกร์หน้า', '2026-12-16'), '2026-12-25');
  for (const text of ['อาทิตย์หน้ามีประชุม', 'ประชุมวันจันทร์ ส่งงานวันศุกร์', 'พรุ่งนี้วันจันทร์', 'ทุกวันจันทร์', 'สวัสดี'])
    assert.equal(spokenWeekdayDate(text, sunday), null, text);

  const { createToolbox } = await import('../backend/src/ai/tools');
  const { memoryStores } = await import('../backend/src/ai/gateway');
  const user = { user_id: '77777777-7777-4777-8777-777777777779', statuses: [], goals: [], expenses: [], jobs: [],
    settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U1' } } as unknown as UserRow;
  const execute = createToolbox({ user, ...memoryStores(), now: new Date('2026-12-12T22:13:00Z'), requestText: 'มีไปออกงานวันจันทร์บ่ายสอง', channel: 'line' } as never);
  const outcome = await execute({ id: 'a1', name: 'propose_add_appointment', args: { title: 'ไปออกงาน', date: '2026-12-15', start: '14:00' } });
  const card = outcome.card as { appointment?: { date: string } } | undefined;
  assert.equal(card?.appointment?.date, '2026-12-14', JSON.stringify(card?.appointment));

  const { daysAheadLine, buildSystemPrompt } = await import('../backend/src/ai/prompt');
  const line = daysAheadLine(new Date('2026-12-12T22:13:00Z'));
  assert.match(line, /^อา\. 13 ธ\.ค\. 2026-12-13 \(today\); จ\. 14 ธ\.ค\. 2026-12-14; อ\. 15 ธ\.ค\./);
  assert.match(buildSystemPrompt({ nowLocal: 'x', daysAhead: line } as never), /DAYS AHEAD \(use these for a day said by its weekday/);
});
