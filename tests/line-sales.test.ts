import test from 'node:test';
import assert from 'node:assert/strict';
import { closedInLine, PRO_ONLY_LINE_TEXT, type LineSalesDeps } from '../backend/src/services/lineSales';
import { LINE_IS_PRO_TEXT, buildLineNotice } from '../backend/src/services/lineLinkCards';

// LINE in the sales system (owner, 2027-01-03): LINE is Pro's, said at once; an account made since 3 January whose week of Pro has
// ended is told so in place of เลขา (shared/salesSystem.ts, backend/src/services/lineSales.ts). Older accounts keep it.

process.env.APP_URL = 'https://krarok.com';
process.env.LIFF_ID = '1234567890-abcdEFGH';
const NOW = new Date('2027-01-20T12:00:00+07:00');

function fixture({ open = false, fail = false }: { open?: boolean; fail?: boolean } = {}): LineSalesDeps {
  const marks = new Set<string>();
  return {
    open: async () => { if (fail) throw new Error('down'); return open; },
    claim: async key => (marks.has(key) ? false : (marks.add(key), true)),
  };
}

test('an account that has LINE goes on; one without it reads what LINE needs, with the plan cards once a day', async () => {
  assert.equal(await closedInLine('u', NOW, fixture({ open: true })), null);
  const deps = fixture();
  const first = (await closedInLine('u', NOW, deps))!;
  assert.deepEqual(first.map(message => message.type), ['text', 'flex']);
  assert.equal((first[0] as { text: string }).text, PRO_ONLY_LINE_TEXT);
  for (const part of [/ครบแล้ว/, /แพ็กเกจ Pro/, /บนเว็บใช้งานต่อได้ฟรี/, /ข้อมูลเดิมของคุณยังอยู่ครบ/]) assert.match(PRO_ONLY_LINE_TEXT, part);
  assert.deepEqual((await closedInLine('u', new Date(NOW.getTime() + 3600_000), deps))!.map(message => message.type), ['text'], 'the same day: the words alone');
  assert.equal((await closedInLine('u', new Date(NOW.getTime() + 86_400_000), deps))!.length, 2, 'the next day: with the cards');
});

test('a plan that cannot be read never turns anyone away', async () => {
  const log = console.error; console.error = () => undefined;
  try { assert.equal(await closedInLine('u', NOW, fixture({ fail: true })), null); } finally { console.error = log; }
});

test('whoever adds LINE reads at once that it is Pro\'s and that the first week is free; someone with an account, who may keep it free, does not', () => {
  assert.match(JSON.stringify(buildLineNotice({ liffId: 'L' })), new RegExp(`${LINE_IS_PRO_TEXT} สมาชิกใหม่ใช้ Pro ได้ฟรี 7 วัน`));
  assert.match(LINE_IS_PRO_TEXT, /บนเว็บใช้งานได้ฟรี/);
  assert.ok(!JSON.stringify(buildLineNotice({ liffId: 'L', linked: true })).includes(LINE_IS_PRO_TEXT));
});
