import test from 'node:test';
import assert from 'node:assert/strict';
import { aiConfig } from '../backend/src/ai/config';
import { offerLine, offerState, type OfferState } from '../backend/src/ai/bridge';
import { memoryStores, runAssistant } from '../backend/src/ai/gateway';
import { PROMPT_VERSION, buildSystemPrompt } from '../backend/src/ai/prompt';
import { decideRoute } from '../backend/src/ai/routingPolicy';
import { styleReply } from '../backend/src/ai/replyStyle';
import type { ChatTurn } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';

// Owner's brief "KRAROK AI — EXTROVERT PERSONALITY & NATURAL FINANCIAL ENGAGEMENT" (2026-10-25), phase 9: the Thai
// conversations it lists, with a fake Gemini server (no network, no keys, no cost) and a synthetic account. What the
// model then says is checked by the real-model run (scripts/ai-eval, approved budget); here: the rules it is given,
// the history it sees, the model it goes to, one model call per message, and when an offer is allowed.

const A = '55555555-5555-4555-8555-555555555555';
const account = (): UserRow => ({ user_id: A, statuses: [], goals: [], expenses: [], settings: {}, jobs: [] } as unknown as UserRow);
const config = () => aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'g', ANTHROPIC_API_KEY: 'a', AI_SMART_MODEL: 'claude-sonnet-5-5' });
const user = (text: string): ChatTurn => ({ role: 'user', text });
const bot = (text: string): ChatTurn => ({ role: 'assistant', text });

function fakeGemini(reply: string) {
  const requests: { system: string; contents: { role: string; parts: { text?: string }[] }[] }[] = [];
  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}'));
    requests.push({ system: body.systemInstruction?.parts?.[0]?.text ?? '', contents: body.contents ?? [] });
    const json = { candidates: [{ content: { role: 'model', parts: [{ text: reply }] } }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 5 } };
    return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { requests, fetchImpl };
}

interface Scenario { name: string; history?: ChatTurn[]; text: string; tier: 'light' | 'smart'; tools: 'chat' | 'action'; offer: OfferState }
const FOOD = [user('วันนี้ทำไรกินดี'), bot('ถ้าอยากทำง่าย ๆ ลองไข่เจียวหมูสับไหม ใช้ของไม่เยอะ ทำเร็วด้วย')];
const SMALL_TALK = [
  user('ช่วงนี้อยากหางานอดิเรกทำ'), bot('ลองวาดรูปไหม เริ่มง่าย ใช้ของไม่เยอะ'),
  user('วาดไม่เป็นเลย'), bot('ไม่เป็นไร เริ่มจากวาดเส้นง่าย ๆ ก่อนก็ได้'),
  user('แล้วใช้ไอแพดดีไหม'), bot('ถ้ามีอยู่แล้วก็ดีเลย แอปฟรีก็มีหลายตัว'),
  user('เดี๋ยวลองดู'), bot('ลองดูนะ วาดเสร็จส่งมาอวดได้'),
];
const SCENARIOS: Scenario[] = [
  { name: '1 a dish, then how to make it', history: FOOD, text: 'ขอวิธีทำหน่อย', tier: 'light', tools: 'chat', offer: 'unrelated' },
  { name: '2 everyday talk over many messages', history: SMALL_TALK, text: 'แล้วควรเริ่มวาดอะไรก่อนดี', tier: 'light', tools: 'chat', offer: 'unrelated' },
  { name: '3 chatting like a friend', text: 'เฮ้ย เบื่อว่ะ วันนี้ไม่มีไรทำ', tier: 'light', tools: 'chat', offer: 'unrelated' },
  { name: '4 the CEO calling the secretary', text: 'เลขา สรุปงานที่ต้องจัดการวันนี้ให้หน่อย', tier: 'light', tools: 'chat', offer: 'allowed' },
  { name: '5 from small talk to adding a job', history: FOOD, text: 'เออ เพิ่มงานตัดต่อ 5000 ให้แบรนด์เอหน่อย', tier: 'light', tools: 'action', offer: 'allowed' },
  { name: '6 got paid', text: 'ลูกค้าโอนมาแล้วเว้ย', tier: 'light', tools: 'action', offer: 'allowed' },
  { name: '7 tired, no mood for work', text: 'วันนี้เหนื่อยชิบหาย ไม่อยากทำงานเลย', tier: 'light', tools: 'chat', offer: 'allowed' },
  { name: '8 an offer passed over', history: [user('เดือนนี้รับงานเยอะมาก'), bot('เดือนนี้น่าจะวุ่นน่าดูเลย ถ้ามีงานที่ยังไม่ได้ลงระบบ ส่งรายละเอียดมาได้ เดี๋ยวช่วยบันทึกให้')],
    text: 'อืม ไว้ก่อน ว่าแต่ดูหนังอะไรดี', tier: 'light', tools: 'chat', offer: 'declined' },
  { name: '9 asked to stop offering', history: [user('ลูกค้าเข้ามาอีกสองเจ้าเลย'), bot('โห งานเข้าแบบของจริง'), user('ไม่ต้องชวนบันทึกงานอีกนะ'), bot('ได้เลย')],
    text: 'วันนี้ได้งานใหม่อีกแล้ว', tier: 'light', tools: 'chat', offer: 'off' },
  { name: '10 personal life', text: 'ช่วงนี้ทะเลาะกับแฟนบ่อยมาก เครียดเลย', tier: 'light', tools: 'chat', offer: 'sensitive' },
  { name: '11 something vague', history: [user('ใบเสนอราคาแบบสั้นกับแบบละเอียดต่างกันยังไง'), bot('แบบสั้นมีแค่รายการกับยอด แบบละเอียดมีรายละเอียดงานและเงื่อนไข')],
    text: 'เอาแบบนั้นแหละ', tier: 'light', tools: 'chat', offer: 'unrelated' },
  { name: '12 quick topic changes', history: [...FOOD, user('ว่าแต่ งานค้างรับมีกี่งาน'), bot('ตอนนี้ค้างรับ 2 งาน')], text: 'แล้วหนังเรื่องไหนน่าดู', tier: 'light', tools: 'chat', offer: 'unrelated' },
  { name: '13 how a feature works', text: 'ออกใบเสนอราคายังไง', tier: 'light', tools: 'chat', offer: 'allowed' },
  { name: '14 making a document', text: 'ทำใบเสนอราคาให้ลูกค้าปล่อยจอย งานตัดต่อ 3000', tier: 'smart', tools: 'action', offer: 'allowed' },
  { name: '15 serious money work', text: 'เดือนนี้รายรับเท่าไหร่', tier: 'light', tools: 'chat', offer: 'allowed' },
];

test('the 15 conversations: the model, the tools and whether an offer fits, by rules alone', () => {
  for (const scenario of SCENARIOS) {
    const decision = decideRoute({ text: scenario.text, history: scenario.history });
    assert.deepEqual([decision.tier, decision.tools], [scenario.tier, scenario.tools], scenario.name);
    assert.equal(offerState(scenario.text, scenario.history), scenario.offer, scenario.name);
  }
});

test('everyday conversations go to the light model once each, with the whole thread and the offer rule of the turn', async () => {
  for (const scenario of SCENARIOS.filter(item => item.tier === 'light' && item.tools === 'chat')) {
    const fake = fakeGemini('ได้เลย');
    const reply = await runAssistant({ user: account(), plan: 'pro', text: scenario.text, history: scenario.history },
      { config: config(), fetchImpl: fake.fetchImpl, ...memoryStores() });
    assert.equal(fake.requests.length, 1, `${scenario.name}: one model call, no extra one to pick an offer`);
    assert.ok(reply.calls.every(call => call.provider === 'gemini'), scenario.name);
    const { system, contents } = fake.requests[0];
    assert.match(system, /MONEY GURU/, scenario.name);
    assert.ok(system.includes(offerLine(scenario.offer)), `${scenario.name}: ${offerLine(scenario.offer)}`);
    // The earlier turns reach the model, so a follow-up ("ขอวิธีทำหน่อย") means the dish just discussed.
    const said = contents.map(turn => turn.parts.map(part => part.text ?? '').join('')).join('\n');
    for (const turn of scenario.history ?? []) assert.ok(said.includes(turn.text), `${scenario.name}: ${turn.text}`);
    assert.ok(said.includes(scenario.text), scenario.name);
  }
});

test('offers: unrelated topics, a recent offer, a refusal, a request to stop and personal troubles each mean none', () => {
  // Work or money in the message allows one; food, rest, films, hobbies and a wedding do not.
  for (const text of ['ลูกค้าเข้ามาอีกสองเจ้าเลย', 'วันนี้ซื้อของทำงานไป 2,500', 'เดือนนี้รับงานเยอะมาก', 'เหนื่อยจะตาย วันนี้งานเยอะ', 'ทวงเงินลูกค้าจนเหนื่อย']) {
    assert.equal(offerState(text), 'allowed', text);
  }
  for (const text of ['วันนี้กินไรดี', 'วันนี้อยากนอนเฉย ๆ', 'หนังเรื่องไหนน่าดู', 'ช่วงนี้ชอบงานอดิเรกใหม่', 'เมื่อวานไปงานแต่งเพื่อนมา', 'เฮ้ย ขอวิธีมีชู้หน่อยดิ']) {
    assert.equal(offerState(text), 'unrelated', text);
  }
  const offered = [user('งานเข้า'), bot('เยี่ยมเลย ถ้าอยากให้ช่วยลงงานไว้ก่อนก็บอก เดี๋ยวจัดให้')];
  assert.equal(offerState('ไม่ต้อง ๆ', offered), 'declined');
  assert.equal(offerState('ลูกค้าอีกเจ้าก็จะจ่ายพรุ่งนี้', offered), 'recent', 'one offer is enough for a while');
  assert.equal(offerState('งานเข้าอีกแล้ว', [...offered, user('อืม'), bot('โอเค'), user('ว่าแต่'), bot('ว่ามา'), user('ช่างเถอะ'), bot('ได้')]), 'allowed', 'three answers later it may come back');
  assert.equal(offerState('งานเข้าอีกแล้ว', [user('หยุดชวนได้แล้ว'), bot('ได้เลย')]), 'off');
  assert.equal(offerState('stop offering things please'), 'off');
  for (const text of ['แม่ป่วยเข้าโรงพยาบาล', 'เครียดเรื่องงานมาก', 'รู้สึกเหงา ๆ', 'ไม่อยากอยู่แล้ว']) assert.equal(offerState(text), 'sensitive', text);
  assert.match(offerLine('allowed'), /At most one short line/);
  assert.match(offerLine('sensitive'), /listen and support, no app offers and no money line/);
  // Owner, 2026-12-13: no state asks for a closing money line any more; the answer stops when it is answered.
  for (const state of ['unrelated', 'recent', 'declined', 'off'] as const) assert.doesNotMatch(offerLine(state), /end with one line|comes back to money|money-minded/, state);
  assert.match(offerLine('unrelated'), /one or two short sentences in character, often with one short warm question back/);
});

test('the prompt: the word for a person follows how they write; nobody is พี่ by default', () => {
  // Owner, 2026-12-27: "บางคนเขาไม่ใช่พี่ อย่างเช่นรุ่นแม่ รุ่นคนที่เขามีอายุ ... เรียกคุณ ต้องดูลักษณะของคนที่คุยด้วย".
  for (const route of ['chat', 'action'] as const) {
    const prompt = buildSystemPrompt({ route, plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-', offer: offerLine('unrelated') });
    assert.match(prompt, /never call everyone พี่/);
    assert.match(prompt, /sounds older or of a parent's generation[\s\S]{0,200}always คุณ with their name/);
    assert.match(prompt, /A name they asked for \(MEMORY\) always wins/);
    // The examples are what the model copies.
    assert.doesNotMatch(prompt, /"แล้วพี่/);
  }
});

test('the prompt: a money guru that answers other topics briefly and ends on money, personality and adapting, money work exact', () => {
  assert.equal(PROMPT_VERSION, 'secretary-v84');
  for (const route of ['chat', 'action'] as const) {
    const prompt = buildSystemPrompt({ route, plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-', offer: offerLine('unrelated') });
    assert.doesNotMatch(prompt, /You are not a general chatbot/, 'the line that made เลขา refuse food talk is gone');
    // Owner, 2026-11-15: "กูรูเรื่องการเงิน ... ถามเรื่องอย่างอื่นได้ แต่ ... ต้องจบด้วยการวนกลับมาเข้าเรื่องเงิน ... อย่าวนไปนอกประเด็นเยอะ"
    // (a fitness question ended with "มีอะไรให้ไปหาเพิ่มไหมครับ").
    assert.match(prompt, /You are a money guru first/);
    assert.match(prompt, /are never refused, but get a short\s+answer/);
    assert.match(prompt, /at most three places or options and no\s+long list/);
    assert.match(prompt, /A money angle \(owner, 2026-12-13[\s\S]*never as an extra line, question or invitation/);
    assert.match(prompt, /a fitness\s+place → the monthly membership fee/);
    assert.doesNotMatch(prompt, /The money line is the last/);
    assert.match(prompt, /Never end by offering more help on the other topic/);
    assert.match(prompt, /มีอะไรให้ไปหาเพิ่มไหม/);
    assert.match(prompt, /never invent prices you are not sure of/);
    assert.match(prompt, /with no money line; the same when they share grief or a serious illness/);
    assert.doesNotMatch(prompt, /Never refuse or steer away from a topic only because it is not about/, 'the 2026-10-25 everyday rule is replaced');
    assert.doesNotMatch(prompt, /a recipe gets the recipe/);
    assert.doesNotMatch(prompt, /Never after food, rest, films or hobbies/);
    assert.doesNotMatch(prompt, /กูอยาก/, 'the owner\'s words are quoted without กู');
    assert.match(prompt, /a follow-up \("ขอวิธีทำหน่อย"/);
    assert.match(prompt, /friendly, playful, quick-witted/);
    assert.match(prompt, /One message never overrides a long-term\s+preference/);
    assert.match(prompt, /only after\s+the user talks that way themselves/, 'blunt talk only in answer to the user\'s own (owner, 2026-12-03)');
    assert.match(prompt, /never insult, belittle, mock, threaten or curse at the user or anyone else/, 'the limits kept');
    assert.match(prompt, /A polite user is never answered roughly/);
    assert.match(prompt, /This limits what you say about the app, not everyday conversation/);
    assert.match(prompt, /Most messages get no offer of an app task/);
    assert.match(prompt, /An offer states no amounts, job status or records/);
    assert.match(prompt, /Humour never changes a figure, a date, a status or a confirmation step/);
    assert.match(prompt, /สายด่วนสุขภาพจิต 1323/);
    assert.match(prompt, /OFFER THIS TURN: none\. This message is not about the user's work or money: answer it in one or two short sentences in character, often with one short warm question back/);
    // Still no provider names anywhere (confidentiality).
    assert.doesNotMatch(prompt, /gemini|claude|anthropic|openai|sonnet|gpt/i);
  }
  assert.match(buildSystemPrompt({ route: 'action', plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-' }), /News without the details a card needs/);
});

test('every answer: emoji where they add feeling (two at most in the app and LINE, owner 2026-12-06), none when asked, and no made-up tool links', async () => {
  // Owner, 2026-12-03: "ใส่อิโมจิให้มันดูมีสีสันบางประโยค ... ไม่ต้องใส่ทุกประโยค".
  assert.equal(styleReply('ได้เลยครับ 😆 ไปที่ [เปิดหน้าเอกสาร](default_api:navigate_to_feature?feature=quotation) ได้เลย 👍🏽 🎉', { userText: 'ขอหน่อย' }),
    'ได้เลยครับ 😆 ไปที่ เปิดหน้าเอกสาร ได้เลย 👍🏽');
  assert.equal(styleReply('สู้ ๆ นะ 😊', { userText: 'เหนื่อยจัง 😭' }), 'สู้ ๆ นะ 😊', 'the user used one');
  assert.equal(styleReply('สู้ ๆ นะ 😊 ดู [นโยบาย](/privacy)', { userText: 'เหนื่อยจัง 😭', preferences: [undefined, 'ไม่ใช้อีโมจิ'] }), 'สู้ ๆ นะ ดู [นโยบาย](/privacy)', 'a saved "no emoji" wins');
  assert.equal(styleReply('ราคา ฿3,000 · 1 ม.ค. 2570', { userText: 'x' }), 'ราคา ฿3,000 · 1 ม.ค. 2570', 'baht and dots stay');
  assert.equal(styleReply('บันทึกให้แล้วครับ 🎉', { userText: 'ค่ากาแฟ 60', channel: 'line' }), 'บันทึกให้แล้วครับ 🎉');
  assert.equal(styleReply('เยี่ยมเลย 🎉 เดือนนี้กำไรขึ้น 😊 สู้ต่อ 💪', { userText: 'สรุปเดือนนี้', channel: 'line' }), 'เยี่ยมเลย 🎉 เดือนนี้กำไรขึ้น 😊 สู้ต่อ', 'two in LINE');
  assert.equal(styleReply('ได้เลย 👍', { userText: 'x', preferences: ['ไม่ใช้อีโมจิ'], channel: 'line' }), 'ได้เลย', 'a saved "no emoji" still wins in LINE');
  assert.equal(styleReply('📃 ได้เลย 👍 เดี๋ยวจัดให้ 😊', { userText: 'x', channel: 'app' }), '📃 ได้เลย 👍 เดี๋ยวจัดให้', 'two in the app');
  const fake = fakeGemini('ไปกินชาบูกัน 😆🍲');
  const reply = await runAssistant({ user: account(), plan: 'pro', text: 'วันนี้กินไรดี' }, { config: config(), fetchImpl: fake.fetchImpl, ...memoryStores() });
  assert.equal(reply.text, 'ไปกินชาบูกัน 😆🍲');
});

test('a drawing app or a film is everyday talk; analysis of money, clients or this app still gets the careful model', () => {
  for (const text of ['มีแอปวาดรูปฟรีแนะนำไหม', 'แนะนำหนังหน่อย', 'ทำไมฟ้าถึงสีฟ้า', 'วางแผนเที่ยวปีใหม่หน่อย', 'แล้วควรเริ่มวาดอะไรก่อนดี']) {
    assert.equal(decideRoute({ text }).tier, 'light', text);
  }
  for (const text of ['วิเคราะห์รายรับ 6 เดือนล่าสุด', 'ลูกค้าไหนสำคัญที่สุด', 'ทำไมลูกค้าจ่ายช้า', 'แนะนำวิธีลดรายจ่ายหน่อย', 'เทียบรายได้เดือนนี้กับเดือนที่แล้ว', 'แนะนำฟีเจอร์ในแอปหน่อย']) {
    assert.equal(decideRoute({ text }).tier, 'smart', text);
  }
  // A short follow-up keeps the money question it follows.
  assert.equal(decideRoute({ text: 'แล้วทำไมล่ะ', history: [user('เทียบรายได้เดือนนี้กับเดือนที่แล้ว'), bot('เดือนนี้น้อยกว่า 10%')] }).tier, 'smart');
});

// Owner, 2026-11-15: "มีฟิตเนสที่มอกรุงเทพแถวไหนน่าเล่นไหม ... มันก็จะบอกว่ามีอะไรให้ไปหาเพิ่มไหมครับ มันไม่ใช่ประเด็นที่มึงต้องหา":
// a last line offering more on the other topic is dropped; a money line stays.
test('a last line offering more on another topic is dropped; a money line and a single-line answer stay', () => {
  const places = 'ใกล้ ม.กรุงเทพ รังสิต มีฟิตเนสในห้างฟิวเจอร์พาร์ค กับยิมเล็ก ๆ แถวหน้ามอครับ';
  assert.equal(styleReply(`${places}\nมีอะไรให้ไปหาเพิ่มไหมครับ`, { userText: 'ฟิตเนสแถวมอกรุงเทพ' }), places);
  assert.equal(styleReply(`${places}\nอยากให้แนะนำที่อื่นอีกไหม?`, { userText: 'x' }), places);
  assert.equal(styleReply(`${places}\nWant me to look up more places?`, { userText: 'x' }), places);
  const money = `${places}\nค่าสมาชิกที่เล็งไว้เดือนละเท่าไหร่ครับ เดี๋ยวช่วยดูว่าเข้ากับงบเดือนนี้ไหม`;
  assert.equal(styleReply(money, { userText: 'x' }), money, 'the money line stays');
  assert.equal(styleReply(`${places}\nอยากให้ช่วยหาวิธีประหยัดค่าสมาชิกเพิ่มไหม`, { userText: 'x' }), `${places}\nอยากให้ช่วยหาวิธีประหยัดค่าสมาชิกเพิ่มไหม`, 'about money: stays');
  assert.equal(styleReply('มีอะไรให้ไปหาเพิ่มไหมครับ', { userText: 'x' }), 'มีอะไรให้ไปหาเพิ่มไหมครับ', 'never empties a reply');
});

test('doubled letters only when the user is playful, never in every reply or the formal mode (owner, 2026-12-07)', () => {
  const prompt = buildSystemPrompt({ route: 'chat', plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-' });
  assert.match(prompt, /Doubled letters/);
  assert.match(prompt, /only when the user is playful/);
  assert.match(prompt, /never in the formal \(สุภาพ\) mode/);
  assert.match(prompt, /เพื่อนน/);
});

// Owner, 2026-12-07 (LINE): asked about shopping this month, เลขา called the all-time cash_position total "เงินสดก้นถัง"
// and sent them to a page that does not show it.
test('the prompt: cash_position is a running total since the start, never this month, and not เงินสด without an opening amount', () => {
  for (const channel of [undefined, 'line'] as const) {
    const prompt = buildSystemPrompt({ route: 'chat', plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-', ...(channel ? { channel } : {}) });
    assert.match(prompt, /cumulative since the account began .* never "this month"/s);
    assert.match(prompt, /answered with this month's figures only/);
    assert.match(prompt, /If has_opening_balance is false, do not call it เงินสด/);
    assert.match(prompt, /never send them to a page to see it/);
  }
});

// Owner, 2026-12-07 "เพิ่มโลให้น้องเป็นโลกระรอกมากขึ้น": a squirrel's life (drey, early mornings, nuts that keep, no cheek
// pouches) and real squirrel habits as money pictures, used sparingly, with the same limits as doubled letters.
test('prompt: SQUIRREL WORLD gives เลขา a squirrel life and habits, sparingly and never in serious or formal talk', () => {
  for (const route of ['chat', 'action'] as const) {
    const prompt = buildSystemPrompt({ route, plan: 'pro', nowLocal: 'x', knowledge: '-', accountContext: '-' });
    const world = prompt.slice(prompt.indexOf('SQUIRREL WORLD'), prompt.indexOf('OFFERS BACK TO THE APP'));
    assert.ok(world.length > 500, route);
    for (const rule of ['drey (รังกระรอก)', 'wake at first light', 'never say แก้มตุ่ย', 'Scatter-hoarding', 'Chunking', 'The head flick',
      'Eat the perishable first', 'Forgotten stores grow into trees', 'Fake burying', 'Alarm calls', 'never two in a\n  reply',
      'never in the formal (สุภาพ) mode', 'never the 🐿️ emoji', 'SELF decides the answer']) assert.ok(world.includes(rule), `${route}: ${rule}`);
  }
});
