import assert from 'node:assert/strict';
import test from 'node:test';
import { fileInBrief, linkHeading } from '../backend/src/ai/briefLinks.ts';
import { boardMessages, boardPath } from '../backend/src/ai/lineBoardCard.ts';
import { lineAssistantAnswer } from '../backend/src/ai/lineBridge.ts';
import type { Proposal } from '../backend/src/ai/proposals.ts';
import { createToolbox, type ToolContext } from '../backend/src/ai/tools.ts';
import type { UserRow } from '../backend/src/services/lineAssistant.ts';
import { safeAssistantPath } from '../frontend/src/features/assistant/assistantNavigation.ts';
import { partsOf } from '../shared/jobParts.ts';
import { safeLineDestination } from '../shared/lineDestination.ts';
import type { Job } from '../shared/types.ts';

// Owner, 2026-12-24, after sending a draft's link in LINE: "จัดระเบียบไฟล์ด้วยว่าอันนี้คือลิงก์ดราฟหนึ่ง อันนี้ลิงก์สอง เขียนหัวข้อไว้ดีๆ" and, of เปิดบอร์ด,
// "กูอยากให้มึงพาไปโปรเจคนั้นเลย ตอนนี้มันไม่พาไปโปรเจคไหนเลย". Everything below is made up.
const A = 'https://drive.google.com/file/d/1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/view?usp=drivesdk';
const B = 'https://drive.google.com/file/d/1BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB/view?usp=drivesdk';
const C = 'https://drive.google.com/file/d/1CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC/view?usp=drivesdk';
const put = (note: string, ...lines: string[]) => lines.reduce((text, line) => fileInBrief(text, line).note, note);

test('a link\'s heading: drafts are written one way however they are typed, other names stay as they are', () => {
  for (const typed of ['draft 2', 'Draft2', 'ดราฟ 2:', 'ดราฟต์ที่ 2', 'ดราฟท์ 2', 'ดาฟ 2', 'ลิงก์ draft 02', 'ลิ้งค์ดราฟ 2', 'อันนี้คือ draft 2', 'draft 2 คลิปเที่ยวทะเล']) assert.equal(linkHeading(typed, ['คลิปเที่ยวทะเล']), 'ลิงก์ดราฟต์ 2', typed);
  assert.equal(linkHeading('ดราฟต์ 3 ฉบับแก้สี'), 'ลิงก์ดราฟต์ 3 ฉบับแก้สี');
  assert.equal(linkHeading('ไฟล์เสียง:'), 'ไฟล์เสียง');
  assert.equal(linkHeading('อันนี้'), '');
});

test('each draft\'s link stands under its own heading, in order, whichever came first; what was written stays', () => {
  assert.equal(put('โทนสนุก เปิดด้วยเสียงหัวเราะ', `draft 2: ${B}`, `draft 1 ${A}`, `ดราฟ 3\n${C}\nลูกค้าขอเพิ่มโลโก้`, 'อย่าลืมซับไทย'),
    `โทนสนุก เปิดด้วยเสียงหัวเราะ\n\nลิงก์ดราฟต์ 1\n${A}\n\nลิงก์ดราฟต์ 2\n${B}\n\nลิงก์ดราฟต์ 3\n${C}\nลูกค้าขอเพิ่มโลโก้\n\nอย่าลืมซับไทย`);
  // Typed by the person on one line: left as typed, and the next one finds its place.
  assert.equal(put(`draft 1 ${A}\ndraft 3 ${C}`, `draft 2 ${B}`), `draft 1 ${A}\n\nลิงก์ดราฟต์ 2\n${B}\n\ndraft 3 ${C}`);
});

test('sent again: never twice under one heading; a loose one is taken under its name, and nothing is lost', () => {
  const one = `ลิงก์ดราฟต์ 1\n${A}`;
  assert.deepEqual(fileInBrief(one, `draft 1 ${A}`), { note: one, filed: [] });
  assert.equal(put(one, `draft 1 ${C}`), `${one}\n${C}`);
  assert.equal(put(`โทนสนุก\n${A}`, `draft 1 ${A}`), `โทนสนุก\n\n${one}`);
  assert.equal(put('', A), `ลิงก์\n${A}`);
  assert.equal(put(`ลิงก์\n${A}`, `draft 1 ${A}`), one);
  // The same file sent for the next draft: both headings have it.
  assert.equal(put(one, `draft 2 ${A}`), `${one}\n\nลิงก์ดราฟต์ 2\n${A}`);
  // A link that only begins like another is another link.
  assert.equal(put('', 'https://youtu.be/abcdeX', 'https://youtu.be/abcde'), 'ลิงก์\nhttps://youtu.be/abcdeX\nhttps://youtu.be/abcde');
  const sentence = `ลูกค้าส่งมาให้แก้ตามไฟล์นี้นะ ช่วงนาทีที่สองเสียงเบาไปหน่อย ต้องเพิ่มเสียงขึ้นอีกนิด ${A}`;
  assert.equal(put('', sentence), sentence);
});

test('with no name said, a link takes the draft the piece stands at; a status that is no number names nothing', () => {
  assert.equal(fileInBrief('', B, { known: 'Draft2' }).note, `ลิงก์ดราฟต์ 2\n${B}`);
  assert.equal(fileInBrief('', B, { known: 'กำลังตัด' }).note, `ลิงก์\n${B}`);
});

const NOW = new Date('2026-12-24T03:00:00Z');
const account = (): UserRow => ({ user_id: '22222222-2222-4222-8222-222222222222', goals: [], expenses: [], statuses: [{ id: 'pending', label: 'รอ', behavior: 'pending' }], notif_settings: {},
  settings: { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, workStages: [{ id: 'd1', label: 'Draft1', tone: 3 }, { id: 'd2', label: 'Draft2', tone: 7 }] },
  jobs: ['lot', 'other'].map(id => ({ id, name: id === 'lot' ? 'เหมาตัดต่อ 3 คลิป' : 'ถ่ายภาพสินค้า', client: 'ร้านตัวอย่าง', type: 'ยังไม่ระบุ', value: 9000, received: 0, pending: 9000, status: 'pending', creditTerm: 0, payDate: null, postDate: '2026-12-30', isPosted: false, note: '', whtRate: 0,
    parts: [1, 2, 3].map(at => ({ id: `p-${at}`, name: at === 1 ? 'คลิปเที่ยวทะเล' : `คลิป ${at}`, ...(at === 1 ? { note: `ลิงก์ดราฟต์ 1\n${A}`, stage: 'd1' } : {}) })) })) }) as unknown as UserRow;
async function card(args: Record<string, unknown>) {
  const saved: Proposal[] = [];
  const run = createToolbox({ user: account(), proposals: { async save(proposal: Proposal) { saved.push(proposal); } }, memory: { async remember() {} }, now: NOW, channel: 'line', reminderTier: async () => 'pro' } as unknown as ToolContext);
  const reply = await run({ id: 'call', name: 'propose_edit_job', args: { job_id: 'lot', ...args } });
  assert.ok(reply.card?.kind === 'confirm' && reply.card.board, JSON.stringify(reply.result));
  return { board: reply.card.board, card: reply.card, record: saved[0].record as unknown as Job };
}
const uris = (message: unknown) => [...JSON.stringify(message).matchAll(/"uri":"((?:[^"\\]|\\.)*)"/g)].map(match => match[1]);
const withApp = async <T>(run: () => T | Promise<T>) => {
  const kept = [process.env.APP_URL, process.env.LIFF_ID] as const;
  process.env.APP_URL = 'https://krarok.test'; process.env.LIFF_ID = '1234-abcd';
  try { return await run(); } finally {
    if (kept[0] === undefined) delete process.env.APP_URL; else process.env.APP_URL = kept[0];
    if (kept[1] === undefined) delete process.env.LIFF_ID; else process.env.LIFF_ID = kept[1];
  }
};

test('the owner\'s case: "อันนี้ draft 2" files the link under ลิงก์ดราฟต์ 2, the card says so, and เปิดบอร์ด opens that very piece', async () => {
  const { board, record } = await card({ piece_changes: [{ piece: 'คลิปเที่ยวทะเล', status: 'Draft2', add_to_brief: B }] });
  assert.equal(partsOf(record)[0].note, `ลิงก์ดราฟต์ 1\n${A}\n\nลิงก์ดราฟต์ 2\n${B}`);
  await withApp(() => {
    const message = JSON.stringify(boardMessages([board]));
    assert.ok(message.includes('"text":"ลิงก์ดราฟต์ 2"') && message.includes(`"uri":"${B}"`));
    const opens = uris(boardMessages([board])).filter(uri => uri.startsWith('https://liff.line.me/')).map(uri => new URL(uri).searchParams.get('openPath'));
    assert.deepEqual([...new Set(opens)], ['/calendar?job=lot&part=p-1&view=board&from=line']);
  });
});

test('เปิดบอร์ด: one piece is opened by itself, several open their job, several jobs each open their own', async () => {
  const one = await card({ piece_changes: [{ piece: '2', delivered: true }] }), two = await card({ piece_changes: [{ piece: '1-2', delivered: true }] }), other = await card({ job_id: 'other', work_status: 'Draft1' });
  assert.equal(boardPath(one.board.move), '/calendar?view=board&job=lot&part=p-2');
  assert.equal(boardPath(two.board.move), '/calendar?view=board&job=lot');
  assert.equal(boardPath(other.board.move), '/calendar?view=board&job=other');
  assert.equal(boardPath(), '/calendar?view=board');
  await withApp(() => {
    const opens = uris(boardMessages([one.board, other.board])).map(uri => new URL(uri).searchParams.get('openPath'));
    assert.deepEqual(opens, ['/calendar?job=lot&part=p-2&view=board&from=line', '/calendar?job=other&view=board&from=line', '/calendar?view=board&from=line']);
  });
});

test('the app takes the same address, from LINE and from its own chat, and nothing odd in it', () => {
  const context = { accountId: 'a', workspaceSlug: 'me' };
  assert.equal(safeAssistantPath('/calendar?view=board&job=lot&part=p-1', context), '/calendar/me?view=board&job=lot&part=p-1');
  assert.equal(safeAssistantPath('/calendar?view=board&part=p-1', context), null);
  assert.equal(safeAssistantPath('/calendar?view=board&job=<b>', context), null);
  assert.equal(safeLineDestination('/calendar?view=board&part=p-1'), '/calendar?view=board&from=line');
  assert.equal(safeLineDestination('/calendar?view=board&job=lot&part=../x'), '/calendar?job=lot&view=board&from=line');
});

test('an update saved in full has no second card sending the person to the app', async () => {
  const { card: done } = await card({ piece_changes: [{ piece: '1', status: 'Draft2', add_to_brief: B }] });
  const saved = { ...done, status: 'applied', saved: { kind: 'board', name: 'x', ref: null } };
  const kept: string[] = [];
  const deps = { env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' }, db: {} as never, plan: async () => ({ plan: 'pro' as const, email: null }), rateLimit: async () => undefined, consented: async () => true,
    run: (async () => ({ text: 'อัปเดต เหมาตัดต่อ 3 คลิป ในตารางงานให้แล้วครับ', cards: [saved], route: 'action', tokens: 20, tokensLeft: 900, trialLeft: null })) as never,
    keepForApp: async (_user: string, why: string) => { kept.push(why); return 'Abcdefghijklmnopqrstuv'; } };
  const answer = await withApp(() => lineAssistantAnswer(account(), `อันนี้ draft 2 คลิปเที่ยวทะเล ${B}`, [], deps));
  assert.deepEqual(kept, []);
  assert.doesNotMatch(JSON.stringify(answer!.messages), /ทำต่อในแอป/);
  assert.match(JSON.stringify(answer!.messages), /อัปเดตตารางงานแล้ว/);
});
