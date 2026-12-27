import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

// A picture or PDF sent in LINE (owner, 2026-11-06: "ในไลน์สามารถทำให้อ่านไฟล์ PDF อ่านรูปภาพได้ไหม แล้วก็แกะออกมาเพื่อบันทึก
// รายจ่ายหรือรายรับ ... เหมือนแบบในเลขากระรอกเลยในแอป", then "อ่านทันที แล้วเสนอการ์ดบันทึก"): kept in คลังเอกสาร first, read
// by เลขา into confirmation cards that remember the file; the earlier "what is this file" card when nothing is prepared.

Object.assign(process.env, { SUPABASE_URL: 'https://linefile.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test-admin' });
const { handleLineFileMessage, LINE_FILE_REQUEST, UNREAD_FILE_TEXT, fileSavedCard, decodeVaultAction } = await import('../backend/src/services/lineVaultChat');
const { lineAssistantAnswer } = await import('../backend/src/ai/lineBridge');
const links = await import('../backend/src/services/lineFileLinks');
const { HttpError } = await import('../backend/src/http/guard');

const USER = '00000000-0000-4000-8000-000000000042';
const FILE = '11111111-2222-4333-8444-555555555555';
const PROPOSAL = 'p_aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const jpeg = (size = 64) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size)]);
const isKeepCard = (message: any) => message.type === 'flex' && JSON.stringify(message).includes('เก็บไฟล์นี้ไว้ไหม');

function deps(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const base = {
    owner: async () => ({ user: { user_id: USER, notif_settings: {} }, auth: { id: USER } }),
    read: async () => jpeg(),
    store: async (_scope: unknown, _auth: unknown, _bytes: Buffer, meta: { fileName: string }) => { calls.push(`store:${meta.fileName}`); return { id: FILE, fileName: 'ใบเสร็จ.jpg' }; },
    answer: async (_user: unknown, text: string, _history: unknown, files: { mimeType: string; name: string }[]) => {
      calls.push(`answer:${text}:${files.map(file => `${file.name}|${file.mimeType}`).join(',')}`);
      return { messages: [{ type: 'text', text: 'ใบเสร็จค่าเน็ต ฿599 ครับ' }, { type: 'flex', altText: 'บันทึกรายจ่าย', contents: {} }], text: 'ใบเสร็จค่าเน็ต ฿599', proposalIds: [PROPOSAL] };
    },
    remember: async (userId: string, fileId: string, ids: string[]) => { calls.push(`remember:${userId}:${fileId}:${ids.join(',')}`); },
    saveHistory: async (_user: unknown, said: string) => { calls.push(`history:${said}`); },
    rateLimit: async (scope: string) => { calls.push(`limit:${scope}`); },
    ...over,
  };
  return { deps: base as any, calls };
}

test('a receipt photo: kept in the vault, read by เลขา with the same words a person would type, its card remembers the file', async () => {
  const { deps: d, calls } = deps();
  const reply = await handleLineFileMessage('Uline', { id: '123456', type: 'image' }, 'token', d) as any[];
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex', 'text']);
  assert.match(reply[2].text, /กดยืนยันแล้วผมเก็บไฟล์นี้ในคลังเอกสารและแนบกับรายการให้ ถ้าไม่ยืนยัน ไฟล์จะไม่ถูกเก็บ/);
  // The file is held out of คลังเอกสาร under its own clean-up link until a card is confirmed (owner, 2026-12-06).
  assert.deepEqual(calls, ['store:รูปจาก LINE', `remember:${USER}:${FILE}:p_${FILE}`, 'limit:assistant-file', `answer:${LINE_FILE_REQUEST}:ใบเสร็จ.jpg|image/jpeg`,
    'history:[ส่งไฟล์] ใบเสร็จ.jpg', `remember:${USER}:${FILE}:${PROPOSAL}`]);
});

test('nothing prepared (a contract, a ใบ 50 ทวิ): เลขา\'s words, then the card asking what the file is', async () => {
  const { deps: d } = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'ไฟล์นี้เป็นสัญญาจ้างครับ' }], text: 'สัญญา' }) });
  const reply = await handleLineFileMessage('Uline', { id: '1', type: 'file', fileName: 'contract.pdf' }, 'token', d) as any[];
  assert.equal(reply[0].text, 'ไฟล์นี้เป็นสัญญาจ้างครับ');
  assert.ok(isKeepCard(reply[1]));
});

test('เลขา not on for the account, a file it cannot read, or one over 4 MB: kept, one line why, and the earlier card', async () => {
  // Never the card on its own (owner, 2026-12-21, a LINE screenshot of "เก็บไฟล์นี้ไว้ไหม" and nothing else).
  const off = deps({ answer: async () => null });
  const offReply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', off.deps) as any[];
  assert.equal(offReply[0].text, UNREAD_FILE_TEXT);
  assert.ok(isKeepCard(offReply[1]));
  const blank = deps({ answer: async () => ({ messages: [], text: '' }) });
  const blankReply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', blank.deps) as any[];
  assert.equal(blankReply[0].text, UNREAD_FILE_TEXT);
  assert.ok(isKeepCard(blankReply[1]));
  const odd = deps({ read: async () => Buffer.from('not a picture at all') });
  const oddReply = await handleLineFileMessage('U', { id: '1', type: 'file' }, 't', odd.deps) as any[];
  assert.equal(oddReply.length, 2);
  assert.equal(oddReply[0].text, UNREAD_FILE_TEXT);
  assert.ok(!odd.calls.some(call => call.startsWith('answer')));
  const big = deps({ read: async () => jpeg(4 * 1024 * 1024 + 10) });
  const bigReply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', big.deps) as any[];
  assert.match(bigReply[0].text, /ไฟล์ใหญ่เกิน 4 MB/);
  assert.ok(isKeepCard(bigReply[1]));
  assert.ok(!big.calls.some(call => call.startsWith('answer')));
});

// Owner, 2026-12-21, a LINE screenshot of "ทำรายการบ่อยเกินไป กรุณารอสักครู่ครับ" then "เก็บไฟล์นี้ไว้ไหม": "หน้านี้เอาออก ... ใครที่ส่ง
// เกินโคต้าอ่ะ ส่วนสลิปก็แจ้งเตือนแนะนำให้เขาเติมโปร จบๆ ละไม่ต้องขึ้นการ์ดนี้".
const isPlans = (message: any) => message?.type === 'flex' && message.contents?.type === 'carousel';
test('out of tokens or too many files: said as it is, the plans below Pro, and nothing kept: no keep card', async () => {
  for (const [status, words] of [[402, 'โทเคนเลขารอบนี้หมดแล้ว'], [429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่']] as const) {
    const dropped: string[] = [];
    const { deps: d } = deps({ answer: async () => { throw new HttpError(status, words); }, dropFile: async (_u: string, id: string) => { dropped.push(id); } });
    const reply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', d) as any[];
    assert.equal(reply[0].text, `${words}ครับ`);
    assert.ok(isPlans(reply[1]), `plans after ${status}`);
    assert.equal(reply.length, 2);
    assert.ok(!reply.some(isKeepCard));
    assert.deepEqual(dropped, [FILE]);
  }
  // The first week (owner, 2026-12-27): too many at once is not the plan's limit, so it is said alone; a real limit keeps the plans.
  for (const [status, shown] of [[402, true], [429, false]] as const) {
    const { deps: d } = deps({ owner: async () => ({ user: { user_id: USER, notif_settings: {} }, auth: { id: USER, created_at: new Date().toISOString() }, tier: 'free' }),
      answer: async () => { throw new HttpError(status, 'ข้อความ'); }, dropFile: async () => {} });
    const reply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', d) as any[];
    assert.equal(reply.some(isPlans), shown, String(status));
  }
  const pro = deps({ owner: async () => ({ user: { user_id: USER, notif_settings: {} }, auth: { id: USER }, tier: 'pro' }), rateLimit: async () => { throw new HttpError(429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่'); }, dropFile: async () => {} });
  assert.deepEqual([...await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', pro.deps)], [{ type: 'text', text: 'ทำรายการบ่อยเกินไป กรุณารอสักครู่ครับ' }]);
});

test('pictures sent together over a limit: said once with the plans, the others quiet; none kept', async () => {
  const won = new Set<string>();
  const dropped: string[] = [];
  const { deps: d } = deps({ rateLimit: async () => { throw new HttpError(429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่'); }, dropFile: async (_u: string, id: string) => { dropped.push(id); },
    once: async (key: string) => (won.has(key) ? false : (won.add(key), true)) });
  const set = (index: number) => handleLineFileMessage('U', { id: String(index), type: 'image', imageSet: { id: 'set-1', index, total: 3 } }, 't', d) as Promise<any[]>;
  const replies = [await set(1), await set(2), await set(3)];
  assert.equal(replies[0][0].text, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่ครับ');
  assert.ok(isPlans(replies[0][1]));
  assert.deepEqual([[...replies[1]], [...replies[2]]], [[], []]);
  assert.equal(dropped.length, 3);
  assert.ok(!replies.flat().some(isKeepCard));
});

test('past the month\'s bills with one picture: the limit and its plans only, and the picture is not kept', async () => {
  const dropped: string[] = [];
  const limitText = 'เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ 10 ใบแล้ว อัปเกรดเป็น Plus เพื่อส่งได้มากขึ้น';
  const { deps: d } = deps({ dropFile: async (_u: string, id: string) => { dropped.push(id); },
    answer: async () => ({ messages: [{ type: 'text', text: limitText }, { type: 'flex', altText: 'แพ็กเกจ', contents: { type: 'carousel', contents: [] } }], text: limitText, reply: { text: limitText, cards: [] } }) });
  const reply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', d) as any[];
  assert.equal(reply[0].text, limitText);
  assert.ok(isPlans(reply[1]));
  assert.ok(!reply.some(isKeepCard));
  assert.deepEqual(dropped, [FILE]);
});

test('an account LINE cannot keep files for gets the reason, and nothing is read', async () => {
  const { deps: d, calls } = deps({ owner: async () => ({ type: 'text', text: 'เชื่อมบัญชี Krarok กับ LINE ก่อน' }) });
  assert.deepEqual(await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', d), [{ type: 'text', text: 'เชื่อมบัญชี Krarok กับ LINE ก่อน' }]);
  assert.deepEqual(calls, []);
});

test('lineAssistantAnswer: the file goes to เลขา as in the app, and the confirmation cards come back by id', async () => {
  let input: any;
  const answer = await lineAssistantAnswer({ user_id: USER } as any, LINE_FILE_REQUEST, [], {
    env: { AI_ENABLED: 'true', AI_ADMINS_ONLY: 'false', GEMINI_API_KEY: 'test-gemini' },
    plan: async () => ({ plan: 'pro' as const, email: null }), consented: async () => true, rateLimit: async () => undefined,
    run: (async (_db: unknown, _deps: unknown, _user: unknown, _plan: unknown, given: unknown) => {
      input = given;
      return { text: 'ใบเสร็จค่าเน็ต ฿599 ครับ', cards: [{ kind: 'confirm', id: PROPOSAL, title: 'บันทึกรายจ่าย', changes: [] }], tokensLeft: 900 };
    }) as any,
  }, [{ name: 'ใบเสร็จ.jpg', mimeType: 'image/jpeg', data: jpeg().toString('base64') }]);
  assert.equal(input.channel, 'line');
  assert.deepEqual(input.attachments.map((file: { name: string }) => file.name), ['ใบเสร็จ.jpg']);
  assert.deepEqual(answer?.proposalIds, [PROPOSAL]);
});

// The links between a file and its cards, against a stand-in private state.
const realFetch = globalThis.fetch;
let stored: Record<string, unknown> = {};
let requests: string[] = [];
beforeEach(() => {
  stored = {};
  requests = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.origin !== process.env.SUPABASE_URL) return realFetch(input, init);
    requests.push(`${init?.method ?? 'GET'} ${url.pathname.split('/').pop()}`);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    // Records and vault rows for attaching (synthetic).
    if (url.pathname.endsWith('/cashflow_expenses')) return json([{ id: 'exp-1', data: { name: 'ค่าน้ำมัน' } }, { id: 'exp-2', data: { name: 'ค่าที่จอดรถ' } }]);
    if (url.pathname.endsWith('/cashflow_jobs')) return json([{ id: 'job-1', data: { name: 'รีวิวสินค้า', client: 'บริษัท บี' } }]);
    if (url.pathname.endsWith('/cashflow_vault_files')) return json(url.searchParams.get('id') === `eq.${FILE}` ? [] : [{ id: 'x' }]);
    if (url.pathname.endsWith('/rpc/cashflow_patch_private')) {
      const body = JSON.parse(String(init?.body));
      Object.assign(stored, body.p_patch);
      for (const key of body.p_remove ?? []) delete stored[key];
      return new Response(null, { status: 204 });
    }
    if (url.pathname.endsWith('/cashflow_private_state')) return json(url.searchParams.get('select') === 'data' ? { data: stored } : { links: stored.lineFileProposals ?? null });
    return new Response('{}', { status: 500 });
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

test('file links: every card of a file finds it once; the first confirmed takes it off them all; a day at most', async () => {
  const second = 'p_aaaaaaaa-bbbb-4ccc-8ddd-ffffffffffff';
  const now = new Date('2026-11-06T08:00:00Z');
  await links.rememberFileProposals(USER, FILE, [PROPOSAL, second, 'not-a-card'], now);
  assert.deepEqual(Object.keys(stored.lineFileProposals as object).sort(), [PROPOSAL, second].sort());
  assert.equal(await links.takeFileForProposal(USER, second, now), FILE);
  assert.equal(await links.takeFileForProposal(USER, PROPOSAL, now), null, 'attached once');
  await links.rememberFileProposals(USER, FILE, [PROPOSAL], now);
  assert.equal(await links.takeFileForProposal(USER, PROPOSAL, new Date(now.getTime() + 25 * 3600_000)), null, 'gone after a day');
});

// Several pictures sent at once (owner, 2026-11-06: "ส่งหลายรูปพร้อมกันให้รวมเป็นการ์ดเดียว", then "การ์ดเดียว + บันทึกทั้งหมด").
const { handleLineImageSetPart, lineFilesRequest } = await import('../backend/src/services/lineVaultChat');
const { cardGroupMessage } = await import('../backend/src/ai/lineFormat');
const { lineGroupCommand } = await import('../backend/src/ai/lineBridge');
const card = (n: number, title = 'เพิ่มรายจ่าย') => ({ kind: 'confirm', id: `p_aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`, title,
  changes: [{ label: 'รายการ', value: `ใบเสร็จ ${n}` }, { label: 'จำนวนเงิน', value: `฿${n}00.00` }, { label: 'วันที่', value: '2026-11-05' }] });

function setDeps(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const parts = new Map<number, unknown>();
  let claimed = false;
  const base = deps({
    store: async (_s: unknown, _a: unknown, _b: Buffer, meta: { fileName: string }) => ({ id: FILE, fileName: meta.fileName }),
    answer: async (_u: unknown, text: string, _h: unknown, files: unknown[]) => {
      calls.push(`answer:${text}:${files.length}`);
      const cards = [card(1), card(2), card(3)];
      return { messages: [], text: 'อ่านครบ 3 ใบ', proposalIds: cards.map(c => c.id), reply: { text: 'อ่านครบ 3 ใบครับ', cards } };
    },
    ...over,
  }).deps;
  return {
    calls,
    deps: {
      ...base,
      note: async (_user: string, group: string, index: number, part: unknown) => { calls.push(`note:${group}:${index}`); parts.set(index, part); return new Map(parts); },
      claim: async () => { const first = !claimed; claimed = true; calls.push(`claim:${first}`); return first; },
      finish: async (key: string) => { calls.push(`finish:${key}`); },
      drop: async (_u: string, _g: string, indexes: number[]) => { calls.push(`drop:${indexes.join(',')}`); },
      saveGroup: async (_u: string, group: string, saved: { cards: unknown[]; files: number }) => { calls.push(`group:${group}:${saved.cards.length}:${saved.files}`); },
    } as any,
  };
}
const setEvent = (index: number, total = 3) => ({ id: String(100 + index), type: 'image', imageSet: { id: 'E005D41A7288F41B6559', index, total } });

test('a picture set: nothing said until it is complete, then one read of every picture and one card with บันทึกทั้งหมด', async () => {
  const { deps: d, calls } = setDeps();
  assert.deepEqual(await handleLineImageSetPart('U', setEvent(2), 't', d), []);
  assert.deepEqual(await handleLineImageSetPart('U', setEvent(1), 't', d), []);
  const reply = await handleLineImageSetPart('U', setEvent(3), 't', d) as any[];
  assert.deepEqual(reply.map(message => message.type), ['text', 'flex', 'text']);
  assert.equal(reply[0].text, 'อ่านครบ 3 ใบครับ');
  const json = JSON.stringify(reply[1]);
  for (const text of ['บันทึก 3 รายการ', 'จากรูปที่ส่งมา 3 รูป', 'ใบเสร็จ 1', '฿100.00', '5 พ.ย.', 'ยอดรวม', 'บันทึกทั้งหมด', 'ดูทีละใบ', 'ยกเลิกทั้งหมด',
    'ai:confirmall:gE005D41A7288F41B6559', 'ai:showall:gE005D41A7288F41B6559', 'ai:cancelall:gE005D41A7288F41B6559']) assert.ok(json.includes(text), text);
  assert.match(reply[2].text, /ได้รับรูปแล้ว 3 รูป/);
  assert.ok(calls.includes(`answer:${lineFilesRequest(3)}:3`));
  assert.ok(calls.includes('group:gE005D41A7288F41B6559:3:3'));
  assert.ok(calls.includes('drop:1,2,3') && calls.includes('finish:imageset:gE005D41A7288F41B6559'));
  // A late duplicate of the last picture finds the set already read.
  assert.deepEqual(await handleLineImageSetPart('U', setEvent(3), 't', d), []);
});

test('a picture set: an account LINE cannot keep files for hears it once, not once a picture', async () => {
  const { deps: d } = setDeps({ owner: async () => ({ type: 'text', text: 'ใช้ได้ในแพ็กเกจ Pro ครับ' }) });
  assert.equal((await handleLineImageSetPart('U', setEvent(1), 't', d)).length, 1);
  assert.equal((await handleLineImageSetPart('U', setEvent(2), 't', d)).length, 0);
});

test('a picture set with one card or none: เลขา\'s answer as it is, with the line that the pictures are kept', async () => {
  const { deps: d } = setDeps({ answer: async () => ({ messages: [{ type: 'text', text: 'เป็นสัญญา 2 ฉบับครับ' }], text: 'สัญญา', reply: { text: 'เป็นสัญญา 2 ฉบับครับ', cards: [] } }) });
  await handleLineImageSetPart('U', setEvent(1, 2), 't', d);
  const reply = await handleLineImageSetPart('U', setEvent(2, 2), 't', d) as any[];
  assert.deepEqual(reply.map(message => message.text), ['เป็นสัญญา 2 ฉบับครับ', 'ได้รับรูปแล้ว 2 รูปครับ\nรูปที่ไม่ได้บันทึกเป็นรายการจะไม่ถูกเก็บ']);
});

test('the group card: no total when the cards are of different kinds', () => {
  const mixed = JSON.stringify(cardGroupMessage('gabcdef12', [card(1), card(2, 'บันทึกรับเงิน')] as any, 2));
  assert.ok(!mixed.includes('ยอดรวม'));
  assert.ok(mixed.includes('บันทึกรับเงิน · 5 พ.ย.'));
});

test('บันทึกทั้งหมด confirms every card on its own; one confirmed before is counted, not saved twice; ดูทีละใบ and ยกเลิกทั้งหมด', async () => {
  const group = { cards: [card(1), card(2), card(3)], files: 3, at: new Date().toISOString() };
  const user = { user_id: USER, notif_settings: { 'lineCardGroup:gabcdef12': group } } as any;
  const confirmed: string[] = [];
  let dropped = 0;
  const reply = await lineGroupCommand(user, { action: 'confirm', groupId: 'gabcdef12' }, {
    confirm: async (_u, id) => { if (id.endsWith('2')) throw new HttpError(409, 'ยืนยันไปแล้ว'); confirmed.push(id); return { kind: 'add_expense', path: '/incomeExpense' }; },
    drop: async () => { dropped += 1; },
  });
  assert.equal(confirmed.length, 2);
  assert.equal(dropped, 1);
  const json = JSON.stringify(reply);
  assert.ok(json.includes('บันทึกแล้ว 3 รายการ') && json.includes('ยืนยันไว้ก่อนแล้ว'));
  const shown = await lineGroupCommand(user, { action: 'show', groupId: 'gabcdef12' }) as any[];
  assert.ok(JSON.stringify(shown).includes('ai:confirm:p_aaaaaaaa-bbbb-4ccc-8ddd-000000000001'), 'the separate cards with their own buttons');
  const cancelled: string[] = [];
  const gone = await lineGroupCommand(user, { action: 'cancel', groupId: 'gabcdef12' }, { cancel: async (_u, id) => { cancelled.push(id); return true; }, drop: async () => undefined });
  assert.equal(cancelled.length, 3);
  assert.ok(JSON.stringify(gone).includes('ยกเลิกทั้งหมดแล้ว'));
  assert.match(JSON.stringify(await lineGroupCommand({ user_id: USER, notif_settings: {} } as any, { action: 'confirm', groupId: 'gabcdef12' })), /หมดเวลา/);
});

test('picture parts: each picture under its own key, so two at once never overwrite each other; stale ones dropped', async () => {
  const now = new Date('2026-11-06T08:00:00Z');
  stored['lineImagePart:gold000000:1'] = { messageId: '9', at: '2026-11-06T07:00:00Z' };
  const [first, second] = await Promise.all([
    links.noteImagePart(USER, 'gabcdef12', 1, { messageId: '1', fileId: FILE, at: now.toISOString() }, now),
    links.noteImagePart(USER, 'gabcdef12', 2, { messageId: '2', fileId: FILE, at: now.toISOString() }, now),
  ]);
  assert.equal(Math.max(first.size, second.size), 2);
  assert.ok(!('lineImagePart:gold000000:1' in stored), 'a stale picture is dropped');
  await links.dropImageParts(USER, 'gabcdef12', [1, 2]);
  assert.deepEqual(Object.keys(stored).filter(key => key.startsWith('lineImagePart:')), []);
  assert.equal(links.groupIdFor('E005D41A-7288'), 'gE005D41A7288');
  assert.equal(links.groupIdFor('../x'), null);
});

// Several pictures, each attached to its own record (owner, 2026-11-06: "ทำให้ส่งหลายรูปแล้วผูกบิลอัตโนมัติด้วย").
const fileId = (n: number) => `11111111-2222-4333-8444-00000000000${n}`;
const attachCard = (fileName: string, name: string, fileKind = 'expense') => ({ kind: 'attach', id: `at_${fileName}`, fileKind, fileName,
  ...(fileKind === 'expense' ? { expenseName: name } : { jobName: name }) });
const named = (n: number, title: string, label: string, value: string) => ({ kind: 'confirm', id: `p_aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`, title,
  changes: [{ label, value }, { label: 'จำนวนเงิน', value: '฿100.00' }] });

test('which picture goes with which card: by the record each attach card names, never a guess', () => {
  const files = [1, 2, 3, 4, 5].map(n => ({ name: `รูปจาก LINE ${n}.jpg`, fileId: fileId(n) }));
  const cards = [
    named(1, 'เพิ่มรายจ่าย', 'รายการ', 'ค่าน้ำมัน PTT'), named(2, 'เพิ่มรายจ่าย', 'รายการ', 'ค่าน้ำมัน PTT'), named(3, 'บันทึกรับเงินครบ', 'งาน', 'รีวิวสินค้า'),
    named(4, 'เพิ่มรายจ่าย', 'รายการ', 'ค่าที่จอดรถ'),
    attachCard('รูปจาก LINE 2.jpg', 'ค่าน้ำมัน PTT'), attachCard('รูปจาก LINE 1.jpg', 'ค่าน้ำมัน ptt'), attachCard('รูปจาก LINE 3.jpg', 'รีวิวสินค้า', 'other'),
    attachCard('รูปจาก LINE 4.jpg', 'รีวิวสินค้า', 'wht50'), attachCard('ไม่มีไฟล์นี้.jpg', 'ค่าที่จอดรถ'), attachCard('รูปจาก LINE 5.jpg', 'รีวิวสินค้า'),
  ] as any;
  assert.deepEqual(links.linkCardsToFiles(cards, files), [
    { proposalId: cards[0].id, fileId: fileId(2) }, { proposalId: cards[1].id, fileId: fileId(1) }, { proposalId: cards[2].id, fileId: fileId(3) },
  ], 'same names in order; a slip received goes with a job card; a ใบ 50 ทวิ, an unknown file and a kind that does not fit stay unlinked');
  assert.deepEqual(links.linkCardsToFiles([named(1, 'เพิ่มรายจ่าย', 'รายการ', 'ค่าน้ำมัน')] as any, files), [], 'no attach card, no link');
});

test('a picture set with attach cards: each picture remembered with its card, and the reply says they will be attached', async () => {
  let stores = 0;
  const pairs: unknown[] = [];
  const { deps: d } = setDeps({
    store: async (_s: unknown, _a: unknown, _b: Buffer, meta: { fileName: string }) => ({ id: fileId(++stores), fileName: `${meta.fileName}.jpg` }),
    answer: async () => {
      const cards = [card(1), card(2), card(3), ...[1, 2, 3].map(n => attachCard(`รูปจาก LINE ${n}.jpg`, `ใบเสร็จ ${n}`))];
      return { messages: [], text: 'อ่านครบ 3 ใบ', proposalIds: cards.slice(0, 3).map(c => c.id), reply: { text: '', cards } };
    },
  });
  d.link = async (_u: string, given: unknown[]) => { pairs.push(...given); };
  for (const n of [1, 2]) await handleLineImageSetPart('U', setEvent(n), 't', d);
  const reply = await handleLineImageSetPart('U', setEvent(3), 't', d) as any[];
  assert.deepEqual(reply.map(message => message.type), ['flex', 'text'], 'no words and no attach card shown, never the fallback line');
  assert.match(reply[1].text, /กดบันทึกแล้วผมเก็บรูปในคลังเอกสารและแนบกับรายการให้ครบทุกรูปครับ/);
  assert.equal(pairs.length, 3);
  for (const n of [1, 2, 3]) assert.ok(pairs.some((pair: any) => pair.proposalId === card(n).id), `card ${n}`);
});

test('บันทึกทั้งหมด attaches each saved record\'s picture in one batch; one confirmed before keeps what it had', async () => {
  const group = { cards: [card(1), card(2), card(3)], files: 3, at: new Date().toISOString() };
  const fromFiles = { [card(1).id]: { fileId: fileId(1) }, [card(2).id]: { fileId: fileId(2) }, [card(3).id]: { fileId: fileId(3) } };
  const user = { user_id: USER, notif_settings: { 'lineCardGroup:gabcdef12': group, lineFileProposals: fromFiles } } as any;
  const asked: string[][] = [];
  const attachedItems: unknown[] = [];
  const reply = await lineGroupCommand(user, { action: 'confirm', groupId: 'gabcdef12' }, {
    confirm: async (_u, id) => { if (id.endsWith('2')) throw new HttpError(409, 'ยืนยันไปแล้ว'); return { kind: 'add_expense', recordId: `exp-${id.slice(-1)}`, path: '/incomeExpense' }; },
    drop: async () => undefined,
    take: async (_u, ids) => { asked.push(ids); return new Map(ids.map(id => [id, fromFiles[id].fileId])); },
    attach: async (_u, items) => { attachedItems.push(...items); return items.map(() => 'ใบเสร็จ'); },
  });
  assert.deepEqual(asked, [[card(1).id, card(3).id]], 'only the cards saved now, in one take');
  assert.deepEqual(attachedItems, [{ fileId: fileId(1), done: { kind: 'add_expense', recordId: 'exp-1', path: '/incomeExpense' } },
    { fileId: fileId(3), done: { kind: 'add_expense', recordId: 'exp-3', path: '/incomeExpense' } }]);
  const json = JSON.stringify(reply);
  assert.ok(json.includes('แนบรูปกับรายการ') && json.includes('2 รูป'), json);
  // Attaching that fails never costs the saved records.
  const failed = await lineGroupCommand(user, { action: 'confirm', groupId: 'gabcdef12' }, {
    confirm: async () => ({ kind: 'add_expense', recordId: 'exp-1' }), drop: async () => undefined,
    take: async () => { throw new Error('offline'); },
  });
  assert.ok(JSON.stringify(failed).includes('บันทึกแล้ว 3 รายการ') && !JSON.stringify(failed).includes('แนบรูปกับรายการ'));
});

test('file links for a set: one write to remember them all, one read and one write to take them; attaching is batched', async () => {
  const now = new Date('2026-11-06T08:00:00Z');
  await links.rememberFileLinks(USER, [{ proposalId: card(1).id, fileId: fileId(1) }, { proposalId: card(2).id, fileId: fileId(2) }, { proposalId: 'bad', fileId: fileId(3) }], now);
  assert.deepEqual(Object.keys(stored.lineFileProposals as object).sort(), [card(1).id, card(2).id].sort());
  requests = [];
  const taken = await links.takeFilesForProposals(USER, [card(1).id, card(2).id], now);
  assert.deepEqual([...taken.entries()], [[card(1).id, fileId(1)], [card(2).id, fileId(2)]]);
  assert.deepEqual(stored.lineFileProposals, {});
  assert.equal(requests.length, 2, requests.join(' | '));

  // Two expenses and a job: one read a table, one write a file (the server allows about 50 calls per message).
  requests = [];
  const names = await links.attachFilesToRecords(USER, [
    { fileId: fileId(1), done: { kind: 'add_expense', recordId: 'exp-1' } }, { fileId: fileId(2), done: { kind: 'add_expense', recordId: 'exp-2' } },
    { fileId: fileId(3), done: { kind: 'record_payment', jobId: 'job-1' } }, { fileId: fileId(4), done: { kind: 'delete_job', jobId: 'job-1' } },
  ]);
  assert.deepEqual(names, ['ค่าน้ำมัน', 'ค่าที่จอดรถ', 'รีวิวสินค้า', null]);
  assert.deepEqual(requests, ['GET cashflow_expenses', 'GET cashflow_jobs', 'PATCH cashflow_vault_files', 'PATCH cashflow_vault_files', 'PATCH cashflow_vault_files']);
  // A file that is not the account's: nothing attached, and said so.
  assert.deepEqual(await links.attachFilesToRecords(USER, [{ fileId: FILE, done: { kind: 'add_expense', recordId: 'exp-1' } }]), [null]);
});

// Owner, 2026-12-03: a slip is saved at once, with แก้ไข; nothing is asked and no card waits for ยืนยัน. The picture is
// attached after the answer is out, so the answer never waits on it.
test('a slip photo: saved at once, "บันทึกเรียบร้อย" and its card with แก้ไข, no waiting card and no keep card', async () => {
  process.env.APP_URL = 'https://krarok.com';
  const card = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มรายจ่าย', changes: [{ label: 'รายการ', value: 'แกร็บแท็กซี่' }, { label: 'จำนวนเงิน', value: '฿82.00' }, { label: 'หมวดหมู่', value: 'เดินทาง' }] };
  const { deps: d, calls } = deps({
    answer: async () => ({ messages: [{ type: 'flex', altText: 'รอยืนยัน', contents: {} }], text: 'เตรียมรายจ่ายให้แล้ว', proposalIds: [PROPOSAL], reply: { text: 'เตรียมรายจ่ายให้แล้ว', cards: [card] } }),
    saveSlips: async (userId: string, cards: any[], fileId: string) => { calls.push(`slips:${userId}:${cards.length}:${fileId}`);
      return { saved: [{ card, done: { status: 'applied', kind: 'add_expense', recordId: 'e1', path: '/incomeExpense?expense=e1', name: 'แกร็บแท็กซี่' }, attached: null }], rest: [], after: async () => { calls.push('attached'); } }; },
  });
  const reply = await handleLineFileMessage('Uline', { id: '123456', type: 'image', imageSet: { id: 'SET1', index: 2, total: 5 } }, 'token', d) as any;
  assert.deepEqual(reply.map((message: any) => message.type), ['flex']);
  const text = JSON.stringify(reply[0]);
  assert.match(text, /บันทึกรายจ่ายแล้ว/); assert.match(text, /"label":"แก้ไข"/); assert.match(text, /฿82\.00 · เดินทาง/);
  assert.doesNotMatch(text, /ยืนยัน/);
  assert.ok(calls.includes(`slips:${USER}:1:${FILE}`));
  assert.ok(!calls.some(call => call.startsWith('remember') && !call.endsWith(`p_${FILE}`)), 'nothing waits, so no card needs to remember the file');
  assert.ok(!calls.includes('attached'), 'not before the answer');
  await reply.after();
  assert.ok(calls.includes('attached'));
});

// Owner, 2026-12-07 (Paypers screenshot): the answer quotes the slip itself, so with several slips each answer sits on its own picture.
test('the answer quotes the slip: "บันทึกเรียบร้อย" when saved, a check line when a card waits', async () => {
  process.env.APP_URL = 'https://krarok.com';
  const card = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มรายจ่าย', changes: [{ label: 'รายการ', value: 'แกร็บแท็กซี่' }, { label: 'จำนวนเงิน', value: '฿82.00' }] };
  const answer = async () => ({ messages: [{ type: 'flex', altText: 'รอยืนยัน', contents: {} }], text: 'เตรียมแล้ว', proposalIds: [PROPOSAL], reply: { text: 'เตรียมแล้ว', cards: [card] } });
  const saved = deps({ answer, saveSlips: async () => ({ saved: [{ card, done: { status: 'applied', kind: 'add_expense', recordId: 'e1', path: '/incomeExpense?expense=e1', name: 'แกร็บแท็กซี่' }, attached: null }], rest: [], after: async () => {} }) });
  const one = await handleLineFileMessage('Uline', { id: '123456', type: 'image', quoteToken: 'QuoteTok_123' }, 'token', saved.deps) as any[];
  assert.deepEqual(one[0], { type: 'text', text: '✅ บันทึกเรียบร้อย!', quoteToken: 'QuoteTok_123' });
  assert.equal(one[1].type, 'flex');
  const waiting = deps({ answer, saveSlips: async () => ({ saved: [], rest: [card] }) });
  const two = await handleLineFileMessage('Uline', { id: '123456', type: 'image', quoteToken: 'QuoteTok_123' }, 'token', waiting.deps) as any[];
  assert.deepEqual(two[0], { type: 'text', text: 'ขอให้ช่วยตรวจรายการนี้ก่อนบันทึกครับ', quoteToken: 'QuoteTok_123' });
  assert.ok(two.length <= 5);
  // A token that is not LINE's shape is never sent back.
  const three = await handleLineFileMessage('Uline', { id: '123456', type: 'image', quoteToken: 'bad token!' }, 'token', saved.deps) as any[];
  assert.equal(three[0].type, 'flex');
});

test('a slip sent again: one short card that it is already recorded, no words around it and nothing to confirm', async () => {
  process.env.APP_URL = 'https://krarok.com';
  const card = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มรายจ่าย', changes: [{ label: 'สลิปซ้ำ', value: 'สลิปนี้บันทึกไว้แล้ว' }, { label: 'รายการ', value: 'ค่าเน็ต' }, { label: 'จำนวนเงิน', value: '฿40.00' }] };
  const { deps: d } = deps({
    answer: async () => ({ messages: [{ type: 'text', text: 'สลิปใบนี้บันทึกไปแล้วครับ' }, { type: 'text', text: 'เลขาเตรียมการ์ดไว้อีกใบ' }, { type: 'flex', altText: 'รอยืนยัน', contents: {} }], text: 'ซ้ำ', proposalIds: [PROPOSAL], reply: { text: 'ซ้ำ', cards: [card] } }),
    saveSlips: async () => ({ saved: [], rest: [], repeats: [card] }),
  });
  const reply = await handleLineFileMessage('Uline', { id: '123456', type: 'image' }, 'token', d) as any[];
  assert.equal(reply.length, 1);
  const text = JSON.stringify(reply[0]);
  assert.match(text, /สลิปนี้บันทึกไว้แล้ว/); assert.match(text, /ค่าเน็ต/); assert.match(text, /฿40\.00/);
  assert.doesNotMatch(text, /"label":"ยืนยัน"/);
});

// Owner, 2026-12-04: when a slip cannot be saved (a breakdown, the upload or the read failing), the answer points to
// ส่งสลิป in the menu, เลขา's chat in the app, with its own button; a plan limit is said as it is, without it.
test('a slip that cannot be saved points to เลขา\'s chat: the menu\'s ส่งสลิป and a button to it', async () => {
  process.env.LIFF_ID = '1234567890-abcdefgh';
  const hasFallback = (reply: any[]) => reply.some(message => JSON.stringify(message).includes('ส่งในแชทเลขา') && JSON.stringify(message).includes(encodeURIComponent('/assistant?attach=slips')));
  const broken = deps({ answer: async () => { throw new Error('upstream down'); } });
  assert.ok(hasFallback(await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', broken.deps) as any[]));
  const upload = deps({ store: async () => { throw new Error('storage down'); } });
  assert.ok(hasFallback(await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', upload.deps) as any[]));
  const limited = deps({ answer: async () => { throw new HttpError(402, 'สลิปเดือนนี้ครบโควตาแล้ว'); } });
  const limitReply = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', limited.deps) as any[];
  assert.match(limitReply[0].text, /ครบโควตา/);
  assert.ok(!hasFallback(limitReply));
});

// Owner, 2026-12-05: "ถ้าสมมุติไม่ใช่สลิปเราก็จะไม่บันทึก". A picture with nothing about money: said so, and the copy kept a
// moment ago leaves คลังเอกสาร again; no card to keep it.
test('a picture that is not about money: the answer only, and the kept copy is deleted', async () => {
  const dropped: string[] = [];
  const { deps: d, calls } = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'รูปนี้ไม่ใช่สลิปหรือเอกสารการเงินครับ' }], text: 'ไม่ใช่สลิป', notMoney: true }),
    dropFile: async (userId: string, fileId: string) => { dropped.push(`${userId}:${fileId}`); } });
  const reply = await handleLineFileMessage('Uline', { id: '9', type: 'image' }, 'token', d) as any[];
  assert.deepEqual(reply.map(message => message.text), ['รูปนี้ไม่ใช่สลิปหรือเอกสารการเงินครับ']);
  assert.deepEqual(dropped, [`${USER}:${FILE}`]);
  assert.ok(!calls.some(call => call.startsWith('remember') && !call.endsWith(`p_${FILE}`)));
});

test('a held file: its card asks to keep it, with ไม่เก็บ; the drop button decodes, other shapes do not', async () => {
  const card = JSON.stringify(fileSavedCard(FILE, 'สัญญา.pdf'));
  assert.match(card, /เก็บไฟล์นี้ไว้ไหม/);
  assert.match(card, new RegExp(`vault:drop:other:${FILE}`));
  assert.match(card, /ถ้าไม่เลือก ไฟล์จะไม่ถูกเก็บ/);
  assert.deepEqual(decodeVaultAction(`vault:drop:other:${FILE}`), { step: 'drop', kind: 'other', fileId: FILE });
  assert.equal(decodeVaultAction(`vault:drop:wht50:${FILE}`), null);
  assert.equal(decodeVaultAction(`vault:drop:other:${FILE}:job-1`), null);
});

// Owner, 2026-12-06: "มีการส่งการ์ดมาถามทั้งๆที่รู้ว่าเป็นใบ 50 ทวิ". What เลขา read decides the card.
test('a file เลขา already knows: one button on its own to keep it as that, with its job when found; no card, no types', async () => {
  const withJob = JSON.stringify(fileSavedCard(FILE, 'ทวิ.pdf', { fileKind: 'wht50', jobId: 'job-1', jobName: 'รีวิวสินค้า' }));
  assert.match(withJob, new RegExp(`vault:attach:wht50:${FILE}:job-1`));
  assert.match(withJob, /เก็บและแนบกับงานนี้/);
  assert.equal((withJob.match(/"type":"button"/g) ?? []).length, 1);
  assert.ok(!withJob.includes('สัญญา / PO') && !withJob.includes('vault:choose'));
  const noJob = JSON.stringify(fileSavedCard(FILE, 'ทวิ.pdf', { fileKind: 'wht50' }));
  assert.match(noJob, new RegExp(`vault:choose:wht50:${FILE}`));
  assert.match(noJob, /เก็บเป็นใบ 50 ทวิ/);
  for (const card of [withJob, noJob]) assert.ok(!card.includes('เก็บไฟล์นี้ไว้ไหม') && !card.includes('vault:drop'));
  const { deps: d } = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'ใบ 50 ทวิของงานรีวิวสินค้าครับ' }], text: 'ใบ 50 ทวิ',
    reply: { cards: [{ kind: 'attach', id: 'at_1', fileKind: 'wht50', fileName: 'ทวิ.pdf', jobId: 'job-1', jobName: 'รีวิวสินค้า' }] } }) });
  const reply = await handleLineFileMessage('Uline', { id: '77', type: 'file', fileName: 'ทวิ.pdf' }, 'token', d) as any[];
  assert.match(JSON.stringify(reply[1]), new RegExp(`vault:attach:wht50:${FILE}:job-1`));
});

// Owner, 2026-12-21, a LINE screenshot of seven slips sent together: three "สลิปนี้บันทึกไว้แล้ว" cards came before the set's
// card ("ไม่ยอมทำเป็นการ์ดรวม ... บันทึกอะไรก็ไม่รู้แทนที่จะขึ้นแค่การ์ดเดียว"). What saved nothing and needs nothing waits for the
// set's one card; by itself a picture still answers as before.
test('a slip recorded before, a picture not about money, one not read: each waits for the set\'s card, saying what it is', async () => {
  process.env.APP_URL = 'https://krarok.com';
  const repeat = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มรายจ่าย', changes: [{ label: 'สลิปซ้ำ', value: 'สลิปนี้บันทึกไว้แล้ว' }, { label: 'รายการ', value: 'ร้านตัวอย่าง' }, { label: 'จำนวนเงิน', value: '฿124.00' }] };
  const again = deps({ answer: async () => ({ messages: [], text: '', proposalIds: [PROPOSAL], reply: { text: '', cards: [repeat] } }), saveSlips: async () => ({ saved: [], rest: [], repeats: [repeat] }) });
  const one = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', again.deps) as any;
  assert.match(JSON.stringify(one[0]), /สลิปนี้บันทึกไว้แล้ว/, 'by itself: the short card as before');
  assert.deepEqual(one.slipPart, { rows: [], quiet: true, pending: [], pendingOnly: true, repeats: [{ name: 'ร้านตัวอย่าง', amount: 124, expense: true }] });

  const stray = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'รูปนี้ไม่ใช่สลิปครับ' }], text: 'รูปนี้ไม่ใช่สลิปครับ', notMoney: true }), dropFile: async () => {} });
  assert.deepEqual((await handleLineFileMessage('U', { id: '2', type: 'image' }, 't', stray.deps) as any).slipPart, { rows: [], quiet: true, skipped: 'notMoney' });

  const blank = deps({ answer: async () => null });
  const unread = await handleLineFileMessage('U', { id: '3', type: 'image' }, 't', blank.deps) as any;
  assert.equal(unread[0].text, UNREAD_FILE_TEXT);
  assert.deepEqual(unread.slipPart, { rows: [], quiet: true, skipped: 'unread' });

  const broken = deps({ answer: async () => { throw new HttpError(503, 'เลขากระรอกตอบไม่ทันในตอนนี้'); } });
  const failed = await handleLineFileMessage('U', { id: '4', type: 'image' }, 't', broken.deps) as any;
  assert.equal(failed[0].text, 'เลขาอ่านไฟล์นี้ไม่สำเร็จครับ');
  assert.deepEqual(failed.slipPart, { rows: [], quiet: true, skipped: 'unread' });

  // A limit still says itself (once a set, with the plans): it never waits for the card.
  const limited = deps({ rateLimit: async () => { throw new HttpError(429, 'ทำรายการบ่อยเกินไป กรุณารอสักครู่'); }, dropFile: async () => {} });
  assert.equal((await handleLineFileMessage('U', { id: '5', type: 'image' }, 't', limited.deps) as any).slipPart, undefined);
});

// Owner, 2026-12-21, ten slips: transfers to his own accounts, a slip recorded in a job and "ใช้เวลานานกว่าปกติ" each answered with
// the keep card before the set's card ("รายการไหนที่มันซ้ำหรือรายการที่โอนให้กู ... ไม่ต้องนับ ... ไม่ต้องไปบอกไปเตือนอะไร").
test('an answer with nothing to save waits for the set quietly; one that ran out of time is said there as not read; alone, as before', async () => {
  const transfer = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'สลิปนี้โอน ฿300 ระหว่างบัญชีของคุณเอง เลยไม่บันทึกเป็นรายรับหรือรายจ่ายครับ' }], text: 'สลิปนี้โอน ฿300' }) });
  const told = await handleLineFileMessage('U', { id: '1', type: 'image' }, 't', transfer.deps) as any;
  assert.match(JSON.stringify(told), /ระหว่างบัญชีของคุณเอง/, 'by itself: said as before');
  assert.deepEqual(told.slipPart, { rows: [], quiet: true, skipped: 'nothing' });
  const slow = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'ขอโทษครับ รอบนี้เลขาใช้เวลานานกว่าปกติ' }], text: 'ขอโทษครับ', tooSlow: true as const }) });
  assert.deepEqual((await handleLineFileMessage('U', { id: '2', type: 'image' }, 't', slow.deps) as any).slipPart, { rows: [], quiet: true, skipped: 'unread' });
});

// Owner, 2026-12-21: "บันทึกขึ้นการ์ดมาแบบที่กูไม่ต้องรอนาน". The step timings of eight slips showed the reads waiting in line for
// the month's bill count; the count's lease is now waited for in short steps, the read starts ahead of it while the count has
// room, and the chat history is written after the answer.
test('speed: read ahead of the count with room to spare, short waits for the count, history after the answer', async () => {
  const { readFileSync } = await import('node:fs');
  const service = readFileSync('backend/src/ai/service.ts', 'utf8');
  assert.match(service, /const earlyReads = roomy \? readSlips\(\) : null;/);
  assert.match(service, /await \(earlyReads \?\? readSlips\(\)\)/);
  assert.match(readFileSync('backend/src/ai/supabaseDb.ts', 'utf8'), /15_000, \{ first: 40, most: 250 \}/);
  const said: string[] = [];
  const { deps: d } = deps({ answer: async () => ({ messages: [{ type: 'text', text: 'สลิปนี้โอน ฿300 ระหว่างบัญชีของคุณเอง' }], text: 'สลิปนี้โอน ฿300' }) });
  const reply = await handleLineFileMessage('U', { id: '3', type: 'image' }, 't', { ...d, saveHistory: async (_u: unknown, _s: string, text: string) => { said.push(text); } }) as any;
  assert.deepEqual(said, [], 'not before the answer');
  await reply.after();
  assert.deepEqual(said, ['สลิปนี้โอน ฿300']);
});
