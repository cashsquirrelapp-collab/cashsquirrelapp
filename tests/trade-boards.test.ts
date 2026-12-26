import assert from 'node:assert/strict';
import test from 'node:test';
import { TRADE_BOARDS, TRADE_GROUPS, endsUnder, putTradeBoard, tradeBoard, tradeBoardUse, tradeOfWords, tradesFor, unusedReady } from '../shared/tradeBoards.ts';
import { STAGE_LABEL_MAX, groupNamesOf, isAfterDelivery, workStagesOf } from '../shared/workStages.ts';
import { COLUMN_LABEL_MAX, formulaValue, jobColumnsOf } from '../shared/jobColumns.ts';
import { TEMPLATE_NAME_MAX, workTemplatesOf } from '../shared/workBoard.ts';
import { PART_NAME_MAX } from '../shared/jobParts.ts';
import { OCCUPATIONS, onboardingRecord, EMPTY_ANSWERS, type OccupationId } from '../shared/onboarding.ts';
import { buildQuestion } from '../backend/src/services/lineNudges.ts';
import { validateChanges } from '../shared/validation.ts';
import { EN } from '../frontend/src/i18n/en/index.ts';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { BOARD_COVERS } from '../shared/boardLook.ts';
import type { AppSettings, Job } from '../shared/types.ts';

// Owner, 2026-12-26: "ทำบอร์ดที่เอาไว้สำหรับแท็กกิ้งงาน ... จะได้แนะนำให้กับเขาถูกและเขาสามารถเปลี่ยนเองได้ด้วย".
const board = (id: string) => tradeBoard(id)!;
const job = (patch: Partial<Job> = {}) => ({ id: 'job-1', name: 'งาน', client: '', type: 'ยังไม่ระบุ', value: 100000, received: 0, pending: 100000, isPosted: false, ...patch }) as Job;
const english = (thai: string) => EN[`trade|${thai}`] ?? thai;
const signedUp = (occupations: OccupationId[], occupationOther = '') => ({ onboarding: onboardingRecord({ ...EMPTY_ANSWERS, occupations, occupationOther }, 'COMPLETED', new Date('2026-12-26T00:00:00Z')) }) as Pick<AppSettings, 'onboarding'>;
const wordsOf = (one: (typeof TRADE_BOARDS)[number]) => [one.label, ...one.stages, ...Object.values(one.ends ?? {}), ...one.columns.map(column => column.label), ...one.sets.flatMap(set => [set.name, ...set.pieces]), ...one.examples.map(([, name]) => name)];

test('every board has its own steps, in words that fit, never one that means the work is over', () => {
  assert.equal(new Set(TRADE_BOARDS.map(one => one.id)).size, TRADE_BOARDS.length);
  for (const group of TRADE_GROUPS) assert.ok(TRADE_BOARDS.some(one => one.group === group.id), group.id);
  for (const one of TRADE_BOARDS) {
    assert.ok(one.stages.length >= 5 && one.stages.length <= 8, `${one.id} has ${one.stages.length} steps`);
    assert.equal(new Set(one.stages).size, one.stages.length, one.id);
    assert.deepEqual(one.stages.filter(label => isAfterDelivery({ label })), [], `${one.id}: a step before the delivery must take a job up again`);
    assert.ok(one.columns.length <= 4 && one.sets.length >= 1 && one.examples.length === 3, one.id);
    for (const [stage] of one.examples) assert.ok(one.stages[stage], `${one.id}: an example stands on no step`);
    for (const say of [(thai: string) => thai, english]) {
      for (const label of [...one.stages, ...Object.values(one.ends ?? {})]) assert.ok(say(label).length <= STAGE_LABEL_MAX, say(label));
      for (const column of one.columns) assert.ok(say(column.label).length <= COLUMN_LABEL_MAX, say(column.label));
      for (const set of one.sets) { assert.ok(say(set.name).length <= TEMPLATE_NAME_MAX); for (const piece of set.pieces) assert.ok(say(piece).length <= PART_NAME_MAX); }
      assert.equal(new Set(one.stages.map(say)).size, one.stages.length, `${one.id}: two steps read the same`);
    }
  }
});

test('every word of every board has English', () => {
  const missing = [...new Set([...TRADE_GROUPS.map(group => group.label), ...TRADE_BOARDS.flatMap(wordsOf)])].filter(word => EN[`trade|${word}`] === undefined);
  assert.deepEqual(missing, []);
});

// Owner, 2026-12-26: "ภาพที่โชว์ควรจะเป็นอาชีพนั้นๆ", "รูปที่เอามาต้องไม่ติดลิขสิทธิ์นะ".
test('every template shows three photographs of its own trade, each there to load, none shown twice, and each source noted', () => {
  const code = readFileSync('frontend/src/features/calendar/TradeArt.tsx', 'utf8');
  const own = [...code.matchAll(/(\w+): own\('(\w+)'\)/g)].map(([, id, name]) => [id, [1, 2, 3].map(at => `${name}-${at}`)] as const);
  const mixed = [...code.matchAll(/(\w+): \[('[^\]]+)\]/g)].map(([, id, names]) => [id, [...names.matchAll(/'([\w-]+)'/g)].map(([, name]) => name)] as const);
  const pictures = new Map([...own, ...mixed]);
  assert.deepEqual([...pictures.keys()].sort(), TRADE_BOARDS.map(one => one.id).sort());
  const all = [...pictures.values()].flat(), files = all.filter(name => !(BOARD_COVERS as readonly string[]).includes(name));
  assert.equal(all.length, 48); assert.equal(new Set(all).size, 48);
  for (const name of files) assert.ok(existsSync(`frontend/public/trade-covers/${name}.webp`), name);
  assert.equal(readdirSync('frontend/public/trade-covers').length, files.length, 'no picture left behind that no template shows');
  // One Unsplash page a picture: 11 letters, digits, - or _.
  assert.equal(new Set(code.match(/(?<= )[\w-]{11}(?=[,;.]| ?\n)/g)?.filter(id => /[A-Z0-9_]/.test(id.slice(1)))).size, files.length);
});

test('put on an empty account it is a whole board, and every part of it is the person\'s own', () => {
  const { patch, before, added, left } = putTradeBoard({}, board('property'));
  assert.deepEqual(workStagesOf(patch).map(stage => stage.label), [...board('property').stages]);
  assert.equal(new Set(workStagesOf(patch).map(stage => stage.tone)).size, 6, 'neighbours never share a colour');
  assert.deepEqual(groupNamesOf(patch), { none: 'ยังไม่มีสถานะ', sent: 'โอนหรือส่งมอบแล้ว', paid: 'รับค่านายหน้าแล้ว' });
  assert.deepEqual(jobColumnsOf(patch).map(column => column.label), ['ราคาทรัพย์', 'อัตราค่านายหน้า (%)', 'ค่านายหน้าโดยประมาณ', 'วันโอนกรรมสิทธิ์']);
  assert.deepEqual(workTemplatesOf(patch).map(set => set.name), ['งานขายทรัพย์ 1 รายการ', 'งานเช่าทรัพย์ 1 รายการ']);
  assert.equal(patch.workAbout, 'นายหน้าอสังหาริมทรัพย์');
  assert.deepEqual([added, left], [{ stages: 6, columns: 4, sets: 2 }, []]);
  // 3% of a 3,200,000 home is 96,000.
  const [price, rate, fee] = jobColumnsOf(patch);
  assert.equal(formulaValue(job({ fields: { [price.id]: 3_200_000, [rate.id]: 3 } }), fee.formula), 96_000);
  // เลิกทำ leaves nothing behind.
  assert.deepEqual(JSON.parse(JSON.stringify({ ...patch, ...before })), {});
});

test('every board can be saved, and two of them on one account still fit', () => {
  for (const one of TRADE_BOARDS) for (const say of [undefined, english]) {
    const first = putTradeBoard({}, one, { say }), second = putTradeBoard(first.patch, one, { say });
    assert.deepEqual(first.left, [], one.id);
    assert.deepEqual(second.added, { stages: 0, columns: 0, sets: 0 }, `${one.id} put on twice adds nothing`);
    const settings = { monthlyExpense: 0, monthlyRevenueGoal: 0, savingsPercentage: 0, ...first.patch };
    assert.doesNotThrow(() => validateChanges([{ table: 'cashflow_documents', id: 'settings', op: 'set', version: null, data: settings }]), one.id);
  }
});

test('what the person has is never lost: same name, same status; their own words, columns, sets and names stay', () => {
  const mine = {
    workStages: [{ id: 'st-brief', label: 'รับบรีฟ', tone: 5 }, { id: 'st-own', label: 'รอเจ้าของที่ตอบ', tone: 7 }], stageNames: { sent: 'ปิดจ๊อบ' }, workAbout: 'รับจัดงานเลี้ยงรุ่น',
    jobColumns: [{ id: 'cf-place1', label: 'สถานที่จัดงาน', kind: 'text' as const }], workTemplates: [{ id: 'wt-mine1', name: 'งานอีเวนต์ 1 โครงการ', pieces: ['ของเรา'] }],
  };
  const { patch } = putTradeBoard(mine, board('event'), { clear: true });
  assert.deepEqual(workStagesOf(patch)[0], { id: 'st-brief', label: 'รับบรีฟ', tone: 5 });
  assert.equal(workStagesOf(patch).at(-1)!.label, 'รอเจ้าของที่ตอบ');
  assert.equal(patch.workAbout, 'รับจัดงานเลี้ยงรุ่น');
  assert.equal(patch.stageNames, undefined, 'their own name for ส่งงานแล้ว is not touched');
  assert.equal(jobColumnsOf(patch)[0].id, 'cf-place1');
  assert.equal(jobColumnsOf(patch).filter(column => column.label === 'สถานที่จัดงาน').length, 1);
  assert.deepEqual(workTemplatesOf(patch), mine.workTemplates.map(set => ({ ...set })));
});

test('what was taken out of it first is left out, and a formula goes with the column it counts with', () => {
  const { patch } = putTradeBoard({}, board('contractor'), { leave: ['เตรียมวัสดุและทีมงาน', 'ค่าแรง', 'งานซ่อมหรือติดตั้ง'] });
  assert.equal(workStagesOf(patch).some(stage => stage.label === 'เตรียมวัสดุและทีมงาน'), false);
  assert.deepEqual(jobColumnsOf(patch).map(column => column.label), ['ที่ตั้งหน้างาน', 'ค่าวัสดุ']);
  assert.deepEqual(workTemplatesOf(patch).map(set => set.name), ['งานรับเหมา 1 โครงการ']);
});

test('a second board clears only what the first one brought and nothing uses', () => {
  const first = putTradeBoard({}, board('event')).patch, [brief, plan] = workStagesOf(first), [place] = jobColumnsOf(first);
  const settings = { ...first, workStages: [...workStagesOf(first), { id: 'st-own', label: 'รอสปอนเซอร์ตอบ', tone: 3 }] };
  const jobs = [job({ workStage: plan.id, fields: { [place.id]: 'ไบเทค' } })];
  const unused = unusedReady(settings, board('design'), jobs);
  assert.deepEqual(unused.stages.map(stage => stage.label), ['ยืนยันสถานที่และทีมงาน', 'เตรียมงาน', 'ติดตั้งและซักซ้อม', 'วันจัดงาน', 'รื้อถอนและสรุปผล']);
  assert.deepEqual(unused.columns.map(column => column.label), ['จำนวนผู้ร่วมงาน', 'ต้นทุนจัดงาน', 'กำไรโดยประมาณ']);
  const { patch, before } = putTradeBoard(settings, board('design'), { clear: true, jobs });
  assert.deepEqual(workStagesOf(patch).map(stage => stage.label), [...board('design').stages, 'เสนอแผนงานและราคา', 'รอสปอนเซอร์ตอบ']);
  assert.equal(workStagesOf(patch)[0].id, brief.id, 'รับบรีฟ is in both, so it is the same status');
  assert.deepEqual(jobColumnsOf(patch).map(column => column.label), ['สถานที่จัดงาน', 'ขนาดหรือจำนวนชิ้นงาน', 'จำนวนรอบแก้ไข', 'ลิงก์ไฟล์งาน']);
  assert.deepEqual(workTemplatesOf(patch).map(set => set.name), ['ออกแบบโลโก้ 1 แบรนด์']);
  assert.equal(groupNamesOf(patch).sent, 'ส่งงานแล้ว', 'เสร็จสิ้นงานแล้ว came with the event board');
  assert.equal(patch.workAbout, 'กราฟิกและงานออกแบบ');
  assert.deepEqual(patch.tradeBoards, ['event', 'design']);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...settings, ...patch, ...before })), JSON.parse(JSON.stringify(settings)));
  // Kept unless asked: without `clear` nothing goes.
  assert.equal(workStagesOf(putTradeBoard(settings, board('design'), { jobs }).patch).length, 8 - 1 + 6);
});

// Owner, 2026-12-27: "ทุกอาชีพทุกอะไรใช้ภาษาทางการ". Boards already in use keep every job and value: the same status, under today's name.
test('a board put on before the words became formal is renamed in place when its template is chosen again', () => {
  const old = {
    tradeBoards: ['property'], workAbout: 'นายหน้าอสังหา', stageNames: { sent: 'โอนหรือเข้าอยู่แล้ว', paid: 'รับค่านายหน้าแล้ว' },
    workStages: [{ id: 'st-1', label: 'รับฝากทรัพย์', tone: 1 }, { id: 'st-2', label: 'ถ่ายรูปและลงประกาศ', tone: 2 }, { id: 'st-3', label: 'นัดชมทรัพย์', tone: 3 }, { id: 'st-own', label: 'รอเจ้าของบ้าน', tone: 4 }],
    jobColumns: [{ id: 'cf-price', label: 'ราคาทรัพย์', kind: 'money' as const }, { id: 'cf-rate1', label: 'ค่านายหน้า (%)', kind: 'number' as const }],
  };
  const { patch, before } = putTradeBoard(old, board('property'));
  const stages = workStagesOf(patch);
  assert.deepEqual(['st-1', 'st-2', 'st-3', 'st-own'].map(id => stages.find(stage => stage.id === id)?.label), ['รับฝากทรัพย์', 'จัดทำและลงประกาศ', 'นำชมทรัพย์', 'รอเจ้าของบ้าน']);
  assert.deepEqual([stages.length, new Set(stages.map(stage => stage.label)).size], [7, 7], 'no step stands twice, once in each wording');
  assert.equal(jobColumnsOf(patch).find(column => column.id === 'cf-rate1')?.label, 'อัตราค่านายหน้า (%)');
  assert.equal(jobColumnsOf(patch).length, 4);
  assert.equal(groupNamesOf(patch).sent, 'โอนหรือส่งมอบแล้ว');
  assert.equal(patch.workAbout, 'นายหน้าอสังหาริมทรัพย์');
  assert.deepEqual(JSON.parse(JSON.stringify({ ...old, ...patch, ...before })), old, 'เลิกทำ brings the board back as it was');
  // Another trade clears what the first one brought, under its former words too.
  assert.deepEqual(unusedReady(old, board('design'), []).stages.map(stage => stage.id), ['st-1', 'st-2', 'st-3']);
  // The same word typed by the person, with no template behind it, is theirs.
  const typed = putTradeBoard({ workStages: [{ id: 'st-9', label: 'กำลังทำ', tone: 1 }] }, board('general')).patch;
  assert.equal(workStagesOf(typed).find(stage => stage.id === 'st-9')?.label, 'กำลังทำ');
});

test('the words of a job or an answer name the trade: what is done before what it is for', () => {
  const says: [string, string | undefined][] = [
    ['ถ่ายรูปงานแต่ง', 'photo'], ['ตัดต่อคลิปรีวิวคอนโด', 'editing'], ['แต่งหน้าเจ้าสาว', 'booking'], ['งานแต่งคุณเอ', 'wedding'], ['งานเปิดตัวสินค้า', 'event'], ['อีเว้นท์บริษัท', 'event'],
    ['ช่างไฟฟ้าและรับเหมา', 'contractor'], ['ต่อเติมบ้านเดี่ยว', 'contractor'], ['นายหน้าขายบ้าน', 'property'], ['คอนโดย่านอารีย์', 'property'], ['ออกแบบเว็บไซต์', 'software'], ['ออกแบบโลโก้', 'design'],
    ['ช่างตัดผม นักร้อง', 'booking'], ['ครูสอนร้องเพลง', 'booking'], ['สอนพิเศษ ม.6', 'teaching'], ['ปิดบัญชีประจำเดือน', 'consulting'], ['พรีออเดอร์เสื้อ', 'made_to_order'], ['นายหน้าประกัน', undefined], ['ไรเดอร์', undefined], ['', undefined],
  ];
  assert.deepEqual(says.map(([typed]) => [typed, tradeOfWords(typed)?.id]), says);
});

test('the board recommended follows what they said, then sign-up, and their jobs once there are a few', () => {
  const first = (settings: Parameters<typeof tradesFor>[0], jobs: Parameters<typeof tradesFor>[1] = []) => { const [match] = tradesFor(settings, jobs); return match && [match.board.id, match.from]; };
  assert.equal(first({}), undefined);
  assert.deepEqual(first(signedUp(['event'])), ['event', 'signup']);
  assert.deepEqual(first(signedUp(['real_estate'])), ['property', 'signup']);
  assert.deepEqual(tradesFor(signedUp(['construction'])).map(match => match.board.id), ['contractor', 'interior']);
  assert.deepEqual(first(signedUp(['other'], 'รับจัดงานแต่ง')), ['wedding', 'signup']);
  const clips = [1, 2, 3].map(at => ({ name: `ตัดต่อคลิป ${at}`, type: 'ยังไม่ระบุ' }));
  assert.deepEqual(first(signedUp(['content_creator']), clips.slice(0, 1)), ['creator', 'signup']);
  assert.deepEqual(first(signedUp(['content_creator']), clips), ['editing', 'jobs']);
  assert.deepEqual(first({ ...signedUp(['content_creator']), workAbout: 'นายหน้าอสังหาฯ' }, clips), ['property', 'about']);
  // Every answer at sign-up but อื่น ๆ has a board, and LINE can still ask it (13 quick replies at most, 20 letters each).
  for (const { id } of OCCUPATIONS) if (id !== 'other') assert.ok(tradesFor(signedUp([id])).length, id);
  const items = (buildQuestion('occupation', true) as { quickReply: { items: { action: { label: string } }[] } }).quickReply.items;
  assert.ok(items.length <= 13 && items.every(item => item.action.label.length <= 20));
});

test('the admin sees which boards suit and which are used, as numbers', () => {
  const event = putTradeBoard({}, board('event')).patch;
  const use = tradeBoardUse([{ settings: event, jobs: 2 }, { settings: { ...event }, jobs: 0 }, { settings: signedUp(['photo_video']), jobs: 0 }, { settings: { workStages: [{ id: 'st-1', label: 'ของเรา' }] }, jobs: 4 }, { settings: null, jobs: 0 }]);
  assert.deepEqual(use.boards.find(one => one.id === 'event'), { id: 'event', suits: 2, chosen: 2, working: 1 });
  assert.deepEqual(use.boards.find(one => one.id === 'photo'), { id: 'photo', suits: 1, chosen: 0, working: 0 });
  assert.deepEqual([use.chosen, use.ownBoard, use.unknown], [2, 1, 2]);
});

test('the names under it are the trade\'s own, or the usual ones', () => {
  assert.deepEqual(endsUnder(board('event')), { sent: 'เสร็จสิ้นงานแล้ว', paid: 'รับเงินแล้ว' });
  assert.deepEqual(endsUnder(board('photo')), { sent: 'ส่งงานแล้ว', paid: 'รับเงินแล้ว' });
});

// The small squares on the button and on the landing (2026-12-27): one for every trade, none left over.
test('every trade has its small photograph, and the landing shows every trade once', () => {
  assert.deepEqual(readdirSync('frontend/public/trade-faces').sort(), TRADE_BOARDS.map(board => `${board.id}.webp`).sort());
  const order = readFileSync('frontend/src/features/marketing/v7/TemplatesStage.tsx', 'utf8').match(/const ORDER = \[([^\]]+)\]/)![1].match(/[a-z_]+/g)!;
  assert.deepEqual([...order].sort(), TRADE_BOARDS.map(board => board.id).sort());
});
