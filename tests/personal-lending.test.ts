import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LineAssistantDependencies, UserRow } from '../backend/src/services/lineAssistant';
import { isPersonalLending, PERSONAL_LENDING_REPLY } from '../backend/src/ai/personalLending';
import { roomAnswerTurns } from '../backend/src/services/lineRoom';
import type { LineMessage } from '../backend/src/services/line';

// Personal lending is not looked after (owner, 2026-12-15, option ค). Made-up names and amounts only.

const LOAN_LIST = `ยอดเงินกู้เดือนนี้
น้องเอ
ต้น2,000ดอก400คืน31/12=2,400

พี่บี
ต้น5,000ดอก1,500คืน31/12=6,500
ต้น1,000ดอก300คืน31/12=1,300
รวมคืน31/12=7,800`;

test('lending is caught by clear words with an amount; work, costs and the person\'s own installments are not', () => {
  for (const text of [
    LOAN_LIST,
    'ยอดกู้\nน้องซี 3,000',
    'ปล่อยกู้ไป 10,000 ดอก 10%',
    'น้องดียืม 500 คืนสิ้นเดือน',
    'ให้พี่อียืมไป 1,200',
    'ยืมเงินแม่มา 2,000',
    'ต้น 3,000 ดอก 900 คืน 31/12',
    'เพื่อนคืนเงินยืม 800',
  ]) assert.equal(isPersonalLending(text), true, text);
  for (const text of [
    'ค่ากาแฟ 60',
    'งานตัดต่อ 3,000 ลูกค้าร้านเอ',
    'ต้นทุนค่ากล้อง 2,000',
    'ซื้อดอกไม้ 300',
    'ดอกเบี้ยเงินฝาก 52 บาท',
    'จ่ายค่างวดรถ ต้น 3,000 ดอก 500',
    'ผ่อนบัตร 1,500',
    'จ่ายธนาคาร เงินต้น 4,000 ดอกเบี้ย 700',
    'ยืมกล้องเพื่อนไปถ่ายงาน ค่าน้ำมัน 200',
    'ควรยืมเงินใครดีไหม',
    'ลูกค้ายังไม่จ่ายค่างาน 5,000 ตามยังไงดี',
  ]) assert.equal(isPersonalLending(text), false, text);
  assert.match(PERSONAL_LENDING_REPLY, /ครับ/);
  assert.doesNotMatch(PERSONAL_LENDING_REPLY, /AI|Claude|Gemini|model/i);
});

const account = (): UserRow => ({ user_id: '77777777-7777-4777-8777-777777777777', statuses: [], goals: [], expenses: [], jobs: [],
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0 }, notif_settings: { lineUserId: 'U7' } }) as unknown as UserRow;

test('LINE: a loan list gets one polite line; nothing reads it as records and เลขา is not asked (฿0)', async () => {
  const { handleAssistantMessage } = await import('../backend/src/services/lineAssistant');
  const calls: string[] = [];
  const deps: LineAssistantDependencies = {
    async findUserByLineId() { return account(); },
    async checkLinkedAccountWriteAccess() { return { allowed: true as const }; },
    async isProUser() { return true; },
    async assistantAnswer() { calls.push('ai'); return { messages: [{ type: 'text', text: 'ai' }], text: 'ai' }; },
    async entryTurn() { calls.push('rules'); return { messages: [{ type: 'text', text: 'rules' }], text: 'rules' }; },
  } as LineAssistantDependencies;
  const error = console.error; console.error = () => undefined;
  try {
    for (const text of [LOAN_LIST, 'น้องดียืม 500 คืนสิ้นเดือน']) {
      const reply = await handleAssistantMessage('U7', text, `op-${text.length}`, deps);
      assert.equal(reply?.length, 1);
      assert.equal((reply![0] as { text?: string }).text, PERSONAL_LENDING_REPLY);
    }
    assert.deepEqual(calls, []);
    // Work money is untouched.
    const work = await handleAssistantMessage('U7', 'ลูกค้ายังไม่จ่ายค่างาน 5,000 ตามยังไงดี', 'op-work', deps);
    assert.ok(!(work ?? []).some(message => (message as { text?: string }).text === PERSONAL_LENDING_REPLY), 'work money is never turned away');
  } finally { console.error = error; }
});

test('the app\'s LINE room shows เลขา\'s answer as its own even after LINE adds the quick-reply buttons to it', () => {
  const said: LineMessage = { type: 'text', text: 'เตรียมการ์ดให้แล้วครับ' };
  const sentWithButtons = { ...said, quickReply: { items: [] } } as LineMessage;
  const cards = [{ kind: 'note', text: 'การ์ดตัวอย่าง' }] as never[];
  const turns = roomAnswerTurns({ sent: [sentWithButtons], answers: [{ messages: [said], text: 'เตรียมการ์ดให้แล้วครับ', cards }] });
  assert.deepEqual(turns, [{ role: 'assistant', text: 'เตรียมการ์ดให้แล้วครับ', cards }]);
});
