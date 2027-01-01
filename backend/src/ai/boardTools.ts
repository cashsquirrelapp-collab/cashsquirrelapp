// The work board for เลขา (owner, 2026-12-19: "เผื่อคนใช้ไม่เป็น ... ให้น้องกระรอกสามารถสร้างได้เลย ... เข้าใจโปรเจกต์เราว่าเราทำอะไร คุยทั้งใน
// LINE แล้วก็ในเลขากระรอกได้เลย"). work_board reads it; propose_setup_board sets it up for the person's own trade (statuses in order,
// sets of งานย่อย, what they do) as an edit_settings card, the same no-SQL path as appointments; work_status and pieces on
// propose_add_job / propose_edit_job put jobs on it. Offered only when the board is talked about (gateway.ts BOARD_WORDS), so
// no other message pays for it. Set-ups and moves are saved at once (service.ts). Neither touches the delivery, and money only
// where the person put an amount on a status, or asks for one on a job (extra_charges, shared/jobExtras.ts).

import { addParts, editPart, partsCalled, partsOf, partClosed, partStagePatch, partTickPatch, PART_FILES_MAX, PART_NAME_MAX, PART_NOTE_MAX, PARTS_MAX } from '../../../shared/jobParts.js';
import { PIECE_TIMES_MAX, addExtra, addPieceExtra, basePrice, countPiece, dropPieces, editExtra, extraAmount, extrasEdit, extrasOf, pieceAmount, pieceTimes, stageExtras, tidyTerms } from '../../../shared/jobExtras.js';
import { backToWork, takesUpAgain } from '../../../shared/jobStage.js';
import { deliveryDayOf } from '../../../shared/deliveryDay.js';
import { groupNamesOf, ownStageOf, stagePatch, NO_STAGE, workStagesOf, type WorkStage } from '../../../shared/workStages.js';
import { piecesWords, setUpBoard, stageNamed, workAboutOf, workTemplatesOf, type BoardSetup } from '../../../shared/workBoard.js';
import { roundMoney } from '../../../shared/wht.js';
import type { AppSettings, Job, JobExtra, JobPart } from '../../../shared/types.js';
import type { ToolContext } from './tools.js';
import { fileInBrief, type Filed } from './briefLinks.js';
import { jobNow, pieceNow } from '../services/lineJobNow.js';
import type { BoardCardInfo, ToolOutcome, ToolSpec, TouchedPiece } from './types.js';
import { prepareProposal, type Proposal } from './proposals.js';

const str = (description: string) => ({ type: 'string', description });
const fail = (error: string): ToolOutcome => ({ result: { ok: false, error } });

export const BOARD_READ_TOOL: ToolSpec = { name: 'work_board', description: 'The user\'s work board (ตารางงาน): what they do, its statuses in order with how many jobs are in each, their saved sets of งานย่อย, and the jobs in progress with status, delivery day and pieces delivered.', parameters: { type: 'object', properties: {} } };
export const BOARD_SETUP_TOOL: ToolSpec = { name: 'propose_setup_board', description: 'Set up or change the work board for what the user does: statuses in order, sets of งานย่อย (templates). Statuses and sets they already have are kept; one with the same name is the same one. Saved at once.', parameters: { type: 'object', properties: {
  about_work: str('What they do, short, in their words ("นายหน้าขายบ้าน", "รับจัดอีเวนต์องค์กร")'),
  statuses: { type: 'array', maxItems: 30, items: { type: 'string' }, description: 'In order, from the job coming in to handed over; at most 30 characters each. To add one, pass where it goes: the statuses around it and the new one, in order' },
  start_over: { type: 'boolean', description: 'true only when they ask to clear or replace the board: statuses not in this call are removed (the jobs stay)' },
  templates: { type: 'array', maxItems: 6, description: 'Sets of งานย่อย this work repeats on every job', items: { type: 'object', properties: { name: str('e.g. "งานเปิดตัวสินค้า"'), pieces: { type: 'array', maxItems: 40, items: { type: 'string' }, description: 'The steps or pieces, in order' } }, required: ['name', 'pieces'] } },
  remove_templates: { type: 'array', maxItems: 12, items: { type: 'string' }, description: 'Names of saved sets they ask to delete' },
} } };
/** On propose_add_job and propose_edit_job, only with the board's other tools. */
export const BOARD_JOB_FIELDS = {
  work_status: str('Its status on the board, by name (from work_board or propose_setup_board); empty string for none. Always given when they say one for the job ("ขึ้นสถานะว่ากำลังทำ"), กำลังทำ too: delivered and payment_status do not set it'),
  pieces: { type: 'array', maxItems: 40, description: 'งานย่อย to add inside this one job (a lot sold together, or its steps); their money stays on the job', items: { type: 'object', properties: {
    name: str('e.g. "คลิป"'), count: { type: 'integer', minimum: 1, maximum: PARTS_MAX, description: 'How many of it: คลิป × 30 (default 1)' },
    first_date: str('YYYY-MM-DD the first is due, if said'), every_days: { type: 'integer', minimum: 0, maximum: 365, description: 'Days between them, if said' } }, required: ['name'] } },
  piece_changes: { type: 'array', maxItems: 60, description: 'Changes to the job\'s งานย่อย, one entry per piece or per group that changes the same way. Pieces added by `pieces` in this same call count too', items: { type: 'object', properties: {
    piece: str('Which: its name ("คลิป 3"), its place in the list ("3"), a run ("1-5") or "all"'),
    add_to_brief: str('Put under its brief, what is there stays: what they told you about this piece, in their words, a line each. A link goes on its own line after what it is ("ดราฟต์ 2: LINK1", "ไฟล์เสียง: LINK2"); the app puts each under its own heading, drafts in order'),
    status: str('Its status, by name; empty string for none'), date: str('YYYY-MM-DD it is planned for; empty string takes the day off'),
    delivered: { type: 'boolean', description: 'true: it went out to the client at the status it has now, for a check or for good; its status stays what it is. Each status keeps its own tick, so a piece given another status is not sent there until said so. false: not sent after all' },
    files: { type: 'array', maxItems: PART_FILES_MAX, items: { type: 'string' }, description: 'Files waiting in this chat, as FILE1' },
    name: str('A new name'), new_brief: str('Only when they ask to rewrite or clear the brief: replaces all of it'), remove: { type: 'boolean', description: 'Only when they ask to delete the piece' },
  }, required: ['piece'] } },
  add_to_brief: str('Put under the job\'s own brief (บันทึก), what is there stays: what is about the whole job, not one piece; links as in a piece\'s brief ("ดราฟต์ 1: LINK1")'),
  files: { type: 'array', maxItems: PART_FILES_MAX, items: { type: 'string' }, description: 'Files waiting in this chat to keep with the whole job, as FILE1' },
  extra_charges: { type: 'array', maxItems: 10, description: 'Money on top of the job\'s own price, by a condition or as one amount. "ฟรี 4 ดราฟ เกินคิดดราฟละ 300 ตอนนี้ดราฟ 6" = {name "ดราฟ", price 300, included 4, times 6}; "ค่าเดินทาง 500" = {name, price 500}. The app adds it to value: never add it yourself. One with the same name on the job is changed. In a lot it counts on each งานย่อย by itself: "คลิป 1 แก้ไป 5 ดราฟแล้ว" = {name "ดราฟ", piece "คลิป 1", times 5}', items: { type: 'object', properties: {
    name: str('What it is for; as saved, when it is there already'), price: { type: 'number', minimum: 0, description: 'Baht each time; 0 removes it. Leave out to keep the saved one' },
    piece: str('For a job with งานย่อย: the piece this count is for, as in piece_changes ("คลิป 1", "1-3"), or "all" for a condition every piece has before any is counted. Leave out only for money of the job as a whole (ค่าเดินทาง)'), included: { type: 'integer', minimum: 0, description: 'Times the price already covers (default 0)' },
    times: { type: 'integer', minimum: 0, description: 'Times done in all so far, the included ones too (default: 1, or 0 when some are included)' },
    more_times: { type: 'integer', minimum: 1, description: 'Instead of times: done again since what is saved ("แก้อีกดราฟ" = 1)' } }, required: ['name'] } },
} as const;
export const BOARD_JOB_TOOLS: ReadonlySet<string> = new Set(['propose_add_job', 'propose_edit_job']);
export const isBoardTool = (name: string) => name === BOARD_READ_TOOL.name || name === BOARD_SETUP_TOOL.name;
/** A tool without the board's fields, for a message that is not about the board. */
export function withoutBoard(tool: ToolSpec): ToolSpec {
  if (!BOARD_JOB_TOOLS.has(tool.name)) return tool;
  return { ...tool, parameters: { ...tool.parameters, properties: Object.fromEntries(Object.entries(tool.parameters.properties).filter(([field]) => !(field in BOARD_JOB_FIELDS))) } };
}

/** Kept with the prepared card: what was asked, with the ids it was given, so it can be put on settings changed since. */
export const BOARD_CHANGE_KEY = '__board';
/** The rows of a job card that only moves it on the board, saved at once. */
export const STATUS_ROW = 'สถานะบนบอร์ด';
export const PIECES_ROW = 'งานย่อย';
/** Money on top of the job's price: such a card waits for the person, as every change of a saved job's money does. */
export const EXTRA_ROW = 'คิดเงินเพิ่ม';
/** Words put under the job's own brief, and files kept with it. */
export const BRIEF_ROW = 'เพิ่มในบรีฟ';
export const FILES_ROW = 'ไฟล์งาน';
/** A brief written over or a piece taken away cannot be brought back, so such a card waits too. */
export const PIECE_LOSS_ROW = 'แก้งานย่อย';
const BOARD_ONLY_ROWS = new Set(['งาน', 'ลูกค้า', STATUS_ROW, PIECES_ROW, BRIEF_ROW, FILES_ROW]);
/** A job's own brief holds this much (the app's field, frontend calendar/JobWorkArea.tsx). */
const JOB_BRIEF_MAX = 10000;

/** The board as this answer has it so far: a set-up just prepared counts before it is saved. */
export interface BoardNow { settings: AppSettings }
export const boardNow = (context: ToolContext): BoardNow => ({ settings: { ...((context.user.settings as AppSettings | null) ?? {}) } as AppSettings });

const day = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);

export async function executeBoardTool(name: string, args: Record<string, unknown>, context: ToolContext, board: BoardNow): Promise<ToolOutcome> {
  const stages = workStagesOf(board.settings);
  if (name === BOARD_READ_TOOL.name) {
    const open = ((context.user.jobs ?? []) as unknown as Job[]).filter(job => job.isPosted === false);
    const count = (stage: WorkStage) => open.filter(job => ownStageOf(job, stages)?.id === stage.id).length;
    return { result: { ok: true, about_work: workAboutOf(board.settings) || null, statuses: stages.map(stage => ({ name: stage.label, jobs: count(stage), ...(stage.charge ? { adds_baht_to_a_job_moved_here: stage.charge } : {}) })),
      jobs_without_status: open.filter(job => !ownStageOf(job, stages)).length, templates: workTemplatesOf(board.settings).map(({ name: label, pieces }) => ({ name: label, pieces })),
      jobs_in_progress: open.length, jobs: open.slice(0, 40).map(job => ({ job_id: job.id, name: job.name, client: job.client || '', status: ownStageOf(job, stages)?.label ?? null,
        delivery: deliveryDayOf(job) || null, ...(job.parts?.length ? { pieces: piecesWords(job) } : {}) })) } };
  }
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []);
  const templates = (Array.isArray(args.templates) ? args.templates : []).filter((item): item is { name: string; pieces: unknown } => Boolean(item) && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string')
    .map(item => ({ name: item.name, pieces: list(item.pieces) }));
  const asked: BoardSetup = { ...(typeof args.about_work === 'string' ? { about: args.about_work } : {}), stages: list(args.statuses), replace: args.start_over === true, templates, dropTemplates: list(args.remove_templates) };
  const before = workTemplatesOf(board.settings), made = setUpBoard(board.settings, asked);
  const moved = asked.stages!.length > 0 && made.stages.map(stage => stage.id).join() !== stages.map(stage => stage.id).join();
  const gone = before.filter(item => !made.templates.some(entry => entry.id === item.id));
  if (!moved && !made.changedTemplates.length && !gone.length && made.about === workAboutOf(board.settings)) return fail('บอร์ดเป็นแบบนี้อยู่แล้ว ไม่มีอะไรให้เปลี่ยน');
  const changes: Proposal['changes'] = [
    ...(made.about ? [{ label: 'สายงาน', value: made.about }] : []),
    ...(made.stages.length ? [{ label: 'สถานะ', value: made.stages.map(stage => stage.label).join(' → ') }] : []),
    ...(made.removed.length ? [{ label: 'เอาออก', value: made.removed.map(stage => stage.label).join(', ') }] : []),
    ...made.changedTemplates.map(item => ({ label: `ชุดงานย่อย ${item.name}`, value: item.pieces.join(', ') })),
    ...(gone.length ? [{ label: 'ลบชุดงานย่อย', value: gone.map(item => item.name).join(', ') }] : []),
  ];
  // With the ids given here, so a job put on a new status in this same answer finds it whichever is saved first.
  const change: BoardSetup = { ...asked, stages: asked.stages!.length ? made.stages.filter(stage => asked.stages!.some(label => stageNamed([stage], label as string))) : [], templates: made.changedTemplates };
  const outcome = await prepareProposal(context, { kind: 'edit_settings', id: 'settings', title: 'จัดบอร์ดงาน', changes,
    record: { ...board.settings, ...made.patch, [BOARD_CHANGE_KEY]: change } });
  if (outcome.card?.kind !== 'confirm') return outcome;
  board.settings = { ...board.settings, ...made.patch };
  const info: BoardCardInfo = { about: made.about, stages: made.stages.map(({ label, tone }) => ({ label, tone })), removed: made.removed.map(stage => stage.label), templates: made.changedTemplates.map(({ name: label, pieces }) => ({ name: label, pieces })) };
  outcome.card.board = info;
  return { ...outcome, result: { ...(outcome.result as object), statuses_now: made.stages.map(stage => stage.label), ...(made.left.length ? { did_not_fit: made.left } : {}),
    note: 'Saved at once after this answer; the card lists all of it, so do not list it again. Jobs named in this message can go on it now with work_status.' } };
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortDay = (key: string) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const unknownStatus = (stages: readonly WorkStage[], typed: string) => `บอร์ดยังไม่มีสถานะ "${typed}"${stages.length ? ` ที่มีคือ ${stages.map(item => item.label).join(', ')}` : ''} ถ้าผู้ใช้ต้องการสถานะนี้ เรียก propose_setup_board เพิ่มก่อน แล้วเรียกอีกครั้ง`;
/** What the app itself calls work that is not sent yet. */
const WORKING = 'กำลังทำ';
// After the name of a status: the end, a mark, or a word that goes on with the sentence ("กำลังทำอยู่นะ"); "กำลังทำสี" is another status.
const STATUS_END = /^(?:$|[\s,.;:/|()"'“”]|อยู่|แล้ว|นะ|ครับ|ค่ะ|คะ|คับ|จ้า|ไว้|ไป|ก่อน|เลย|ด้วย|หน่อย|ให้|ลูกค้า|ยัง|และ|ยอด|ราคา)/u;
/** Money said in a message, a part of the same job's money (มัดจำ, งวด) left out. */
const amountsIn = (text: string) => (text.replace(/(?:มัดจำ|งวด\S*)\s*[\d,]+/gu, ' ').match(/\d[\d,]*(?:\.\d+)?\s*(?:บาท|฿|พัน|หมื่น|แสน|k\b)|(?<![\d,.:/-])\d{1,3}(?:,\d{3})+|(?<![\d,.:/-])(?!25[67]\d(?!\d)|202\d(?!\d))\d{3,}/giu) ?? []).length;
/**
 * The status a message names for its one new job ("ขึ้นสถานะว่ากำลังทำ แล้วก็ยังไม่จ่าย"), for a call that left it out (owner, 2027-01-01, a LINE
 * screenshot: the job was saved right but stood under ยังไม่มีสถานะ: "บอกว่าให้ขึ้นสถานะว่ากำลังทำมันไม่ยอมขึ้นให้"). One of the account's own, or กำลังทำ,
 * the one everybody says. Anything less plain (two statuses, two amounts, other words) is the model's to read.
 */
export function statusSaid(text: string | undefined, stages: readonly WorkStage[]): string | null {
  const said = (text ?? '').normalize('NFC').replace(/\s+/g, ' ').toLowerCase(), at = said.split('สถานะ');
  if (at.length !== 2 || amountsIn(said) > 1) return null;
  const labels = [...stages.map(stage => stage.label), WORKING].sort((one, other) => other.length - one.length);
  // "สถานะว่า…", "สถานะงานเป็น…": a word before the name is stepped over, unless the name begins with it ("งานเข้า").
  for (let rest = at[1], before = ''; rest !== before; before = rest, rest = rest.replace(/^(?:\s+|ของ|งาน|ว่า|เป็น|คือ|ไว้|ที่|[:="'“])/u, '')) {
    const named = labels.find(label => rest.startsWith(label.toLowerCase()) && STATUS_END.test(rest.slice(label.length)));
    if (named) return named;
  }
  return null;
}
/** Statuses said in a list of records that the board does not have yet: added first, so no record is left out for one. */
export function statusesMissing(records: readonly Record<string, unknown>[], board: BoardNow): string | null {
  const stages = workStagesOf(board.settings), typed = records.map(item => (item.kind === 'job' && typeof item.work_status === 'string' ? item.work_status.trim() : '')).filter(Boolean);
  const missing = [...new Set(typed)].filter(name => !stageNamed(stages, name) && !isNoStatus(name, board, true));
  return missing.length ? unknownStatus(stages, missing.join('", "')) : null;
}
/** The board's own name for work with no status; on an account with no status of its own, กำลังทำ is what every unsent job already says. */
const isNoStatus = (typed: string, board: BoardNow, fresh: boolean) => typed === groupNamesOf(board.settings).none || (fresh && typed === WORKING && !workStagesOf(board.settings).length);
/** A file sent in LINE and not kept yet (gateway.ts reads FILE1 into its id). */
export interface HeldFile { id: string; name: string; /** When, in words for the model. */ sent?: string }
const heldOf = (value: unknown, held: readonly HeldFile[]) => (Array.isArray(value) ? [...new Set(value.map(String))] : []).map(id => held.find(file => file.id === id) ?? null);
const NO_FILE = 'ไม่พบไฟล์นี้ในแชท ใช้ได้เฉพาะไฟล์ที่อยู่ในรายการ FILES WAITING ถ้าไม่มี ให้ผู้ใช้ส่งไฟล์เข้ามาใหม่';

/** What went into a brief, for the row: a link by its heading, the words as they are. */
const filedWords = (filed: readonly Filed[]) => {
  const words = filed.flatMap(item => (item.text ? [item.text] : [])).join('\n');
  return [...(words ? [`บรีฟ ${words}`] : []), ...filed.flatMap(item => (item.link ? [`${item.heading}: ${item.link}`] : []))];
};
/** piece_changes put on the job's pieces (owner, 2026-12-19: "น้องยังไม่สามารถลงงานให้เราได้ ... เก็บไฟล์หรือลิ้งไว้ให้หน่อย"), a row of the card for each. */
function applyPieceChanges(list: readonly Record<string, unknown>[], record: Record<string, unknown>, changes: Proposal['changes'], stages: readonly WorkStage[], held: readonly HeldFile[], today: string, board: BoardNow, touched?: TouchedPiece[]): string | null {
  let parts = partsOf(record as unknown as Job);
  const rows: { names: string[]; words: string; loss: boolean; ids: string[]; own: string[] }[] = [], jobName = String(record.name ?? '');
  for (const item of list) {
    const called = partsCalled(parts, String(item?.piece ?? ''));
    if (!called.length) return `ไม่พบงานย่อย "${String(item?.piece ?? '')}" ในงานนี้ ${parts.length ? `ที่มีคือ ${parts.slice(0, 40).map((part, index) => `${index + 1}. ${part.name}`).join(', ')}` : 'งานนี้ยังไม่มีงานย่อย เพิ่มด้วย pieces ในครั้งเดียวกันได้'}`;
    if (item.remove === true) { parts = parts.filter(part => !called.includes(part)); rows.push({ names: called.map(part => part.name), words: 'ลบออก', loss: true, ids: [], own: ['ลบออก'] }); continue; }
    const status = typeof item.status === 'string' ? item.status.trim() : undefined, stage = status ? stageNamed(stages, status) : undefined;
    if (status && !stage) return unknownStatus(stages, status);
    if (typeof item.date === 'string' && item.date && !day(item.date)) return 'วันของงานย่อยต้องเป็น YYYY-MM-DD';
    const files = heldOf(item.files, held);
    if (files.includes(null)) return NO_FILE;
    const added = typeof item.add_to_brief === 'string' ? item.add_to_brief.trim() : '', renamed = typeof item.name === 'string' && called.length === 1 ? item.name.replace(/\s+/g, ' ').trim().slice(0, PART_NAME_MAX) : '';
    for (const part of called) {
      const patch: Partial<JobPart> = {}, words: string[] = [], own: string[] = [];
      /** Said on the row, and on LINE's card too, where the status, the tick and the day are drawn. */
      const say = (line: string) => { words.push(line); own.push(line); };
      let loss = false;
      if (renamed && renamed !== part.name) { patch.name = renamed; say(`เปลี่ยนชื่อเป็น ${renamed}`); }
      if (status !== undefined && (partClosed(part) || (part.stage ?? null) !== (stage?.id ?? null))) { Object.assign(patch, partStagePatch(part, stage?.id ?? NO_STAGE, today)); words.push(stage ? `สถานะ ${stage.label}` : 'ไม่มีสถานะ'); }
      // The tick is the status's own (shared/jobParts.ts): it is read after the status has moved, and said when the move alone changed it.
      const moved: JobPart = { ...part, ...patch };
      if (item.delivered === true && !moved.sent) { Object.assign(patch, partTickPatch(moved, today)); words.push('ส่งแล้ว'); }
      else if (item.delivered === false && moved.sent) { Object.assign(patch, partTickPatch(moved, today)); words.push('กลับมาทำต่อ'); }
      else if (item.delivered === undefined && !partClosed(moved) && Boolean(moved.sent) !== Boolean(part.sent)) words.push(moved.sent ? `ส่งแล้ว ${shortDay(moved.sentDate ?? today)}` : 'ยังไม่ได้ส่ง');
      if (typeof item.date === 'string' && (item.date || null) !== (part.date ?? null)) { patch.date = item.date || null; words.push(item.date ? `วันที่ ${shortDay(item.date)}` : 'เอาวันออก'); }
      if (typeof item.new_brief === 'string' && item.new_brief.trim() !== (part.note ?? '').trim()) { patch.note = item.new_brief.trim(); loss = Boolean(part.note?.trim()); say(patch.note ? `บรีฟใหม่: ${patch.note}` : 'ล้างบรีฟ'); }
      if (added) {
        const stands = stages.find(entry => entry.id === ({ ...part, ...patch }).stage)?.label, put = fileInBrief(patch.note ?? part.note, added, { own: [part.name, jobName], known: stands });
        if (put.filed.length) { patch.note = put.note; filedWords(put.filed).forEach(say); }
      }
      if ((patch.note ?? '').length > PART_NOTE_MAX) return `บรีฟของ ${part.name} ยาวได้ไม่เกิน ${PART_NOTE_MAX.toLocaleString('en-US')} ตัวอักษร`;
      const fresh = files.filter((file): file is HeldFile => Boolean(file) && !part.files?.includes(file!.id));
      if ((part.files?.length ?? 0) + fresh.length > PART_FILES_MAX) return `งานย่อยหนึ่งชิ้นเก็บไฟล์ได้ไม่เกิน ${PART_FILES_MAX} ไฟล์`;
      if (fresh.length) { patch.files = [...(part.files ?? []), ...fresh.map(file => file.id)]; say(`ไฟล์ ${fresh.map(file => file.name).join(', ')}`); }
      if (!words.length) continue;
      parts = editPart(parts, part.id, patch);
      const said = words.join(' · '), last = rows.at(-1);
      if (last && last.words === said && last.loss === loss) { last.names.push(part.name); last.ids.push(part.id); } else rows.push({ names: [part.name], words: said, loss, ids: [part.id], own });
    }
  }
  record.parts = parts;
  for (const row of rows) {
    const names = row.names.length > 3 ? `${row.names[0]} ถึง ${row.names.at(-1)} (${row.names.length} ชิ้น)` : row.names.join(', ');
    const line = `${names}: ${row.words}`;
    changes.push({ label: row.loss ? PIECE_LOSS_ROW : PIECES_ROW, value: line });
    // How they stand once saved, when they all stand alike.
    const now = row.ids.map(id => pieceNow(parts.find(part => part.id === id)!, board.settings, today)), alike = now.length > 0 && new Set(now.map(({ name: _, ...rest }) => JSON.stringify(rest))).size === 1;
    touched?.push({ line, ids: row.ids, name: names, ...(alike ? { now: now[0] } : {}), words: alike ? row.own : [row.words] });
  }
  return null;
}

const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const moreTimes = (item: Record<string, unknown>) => Math.max(0, Math.trunc(Number(item?.more_times)) || 0);
const firstTo = (names: readonly string[]) => (names.length > 3 ? `${names[0]} ถึง ${names.at(-1)} (${names.length} ชิ้น)` : names.join(', '));
/**
 * An entry of extra_charges that names a piece (owner, 2026-12-19: "คลิป 1 มันเกินดราฟที่ 3 แล้ว"): the condition is the job's, the count is the
 * piece's. `there`: the line that already counts piece by piece; `alike`: one of the same name counted on the whole job, for its price.
 * Without a count, a condition is only put there and an amount is added once.
 */
function chargePieces(item: Record<string, unknown>, called: string, extras: JobExtra[], parts: readonly JobPart[], there: JobExtra | undefined, alike: JobExtra | undefined): { extras: JobExtra[]; words: string } | string {
  const pieces = partsCalled(parts, called), ids = pieces.map(part => part.id), from = there ?? alike;
  if (!pieces.length) return `ไม่พบงานย่อย "${called}" ในงานนี้ ${parts.length ? `ที่มีคือ ${parts.slice(0, 40).map(part => part.name).join(', ')}` : 'งานนี้ยังไม่มีงานย่อย ถ้าคิดกับทั้งงานไม่ต้องใส่ piece'}`;
  if (item.price === 0) return there ? { extras: ids.length === parts.length ? extras.filter(extra => extra !== there) : dropPieces(extras, ids, there.id), words: `เอา ${there.name} ของ ${firstTo(pieces.map(part => part.name))} ออก` } : 'ไม่มีรายการคิดเงินเพิ่มนี้ให้เอาออก';
  const terms = tidyTerms({ name: from?.name ?? String(item.name ?? ''), price: Number(item.price ?? from?.price), free: Math.min(PIECE_TIMES_MAX, Number(item.included ?? from?.free ?? 0)), count: 0 });
  if (!terms) return 'ยอดคิดเพิ่มต้องมีชื่อและราคาต่อครั้งมากกว่า 0';
  const { count: _, ...rule } = terms, list = there ? editExtra(extras, there.id, rule) : addPieceExtra(extras, terms, []);
  if (!there && list.length === extras.length) return 'งานนี้มีรายการคิดเงินเพิ่มครบจำนวนแล้ว';
  const id = there?.id ?? list.at(-1)!.id, said = item.times === undefined ? null : Number(item.times), more = moreTimes(item) || (terms.free ? 0 : 1);
  const next = said === null && !more ? list : pieces.reduce((all, part) => countPiece(all, id, part.id, said ?? pieceTimes(all.find(extra => extra.id === id)!, part.id) + more), list);
  const line = next.find(extra => extra.id === id)!, ruleWords = `${line.name} ครั้งละ ${baht(line.price)}${line.free ? ` หลังครบ ${line.free} ครั้ง` : ''}`;
  if (next === list) return { extras: next, words: `${ruleWords} · นับแยกแต่ละชิ้น` };
  const times = [...new Set(pieces.map(part => pieceTimes(line, part.id)))], added = pieces.reduce((sum, part) => sum + pieceAmount(line, part.id), 0);
  return { extras: next, words: `${firstTo(pieces.map(part => part.name))}: ${ruleWords}${times.length === 1 ? ` · ทำแล้ว${pieces.length > 1 ? 'ชิ้นละ' : ''} ${times[0]} ครั้ง` : ''} = ${added ? `+${baht(added)}` : 'ยังไม่คิดเพิ่ม'}` };
}

/** work_status, pieces and extra_charges put on a job being prepared (`fresh`: a new one); says what is wrong, or null. */
export function applyBoardFields(args: Record<string, unknown>, record: Record<string, unknown>, changes: Proposal['changes'], board: BoardNow, { today, fresh = false, held = [], touched }: { today: string; fresh?: boolean; held?: readonly HeldFile[]; touched?: TouchedPiece[] }): string | null {
  const stages = workStagesOf(board.settings), priced = Number(record.value) || 0;
  let made: string[] = [];
  const charge = (extras: JobExtra[]): string | null => {
    const job = record as unknown as Job, edit = extrasEdit(job, extras, today);
    if (!edit.patch) return 'รับเงินส่วนนี้ไว้แล้ว ลดยอดต่ำกว่าที่รับไว้ไม่ได้';
    // Said to be paid as it is added: paid with its extra lines.
    const whole = fresh && job.paymentStatus === 'paid' && edit.patch.value !== undefined ? roundMoney(edit.patch.value - (edit.patch.whtAmount ?? 0)) : null;
    Object.assign(record, whole === null ? edit.patch : { extras, value: edit.patch.value, whtAmount: edit.patch.whtAmount, received: whole, pending: 0 });
    return null;
  };
  if (typeof args.work_status === 'string') {
    const typed = args.work_status.trim(), stage = typed ? stageNamed(stages, typed) : undefined;
    if (typed && !stage && !isNoStatus(typed, board, fresh)) return unknownStatus(stages, typed);
    const now = ownStageOf(record as unknown as Job, stages);
    // Said to be delivered in the same breath, it stays delivered; else a status of the work takes a delivered job up again.
    const again = !fresh && args.delivered !== true && takesUpAgain(record as unknown as Job, stage);
    Object.assign(record, stagePatch(record as unknown as Job, stage?.id ?? NO_STAGE), again ? backToWork(record as unknown as Job) : {});
    if (now?.id !== stage?.id) {
      changes.push({ label: STATUS_ROW, value: now ? `${now.label} → ${stage?.label ?? 'ไม่มีสถานะ'}` : stage?.label ?? 'ไม่มีสถานะ' });
      // A status the person gave an amount: the same line the board adds when the job is moved there.
      const extras = fresh ? null : stageExtras(record as unknown as Job, stage);
      if (extras) {
        const refused = charge(extras);
        if (refused) return refused;
        changes.push({ label: EXTRA_ROW, value: `${stage!.label} +${baht(stage!.charge!)}` });
      }
    }
  }
  if (Array.isArray(args.pieces) && args.pieces.length) {
    const before = partsOf(record as unknown as Job);
    let parts: JobPart[] = before;
    for (const item of args.pieces as Record<string, unknown>[]) {
      if (!item || typeof item.name !== 'string' || !item.name.trim()) return 'งานย่อยต้องมีชื่อ';
      const count = Math.max(1, Math.trunc(Number(item.count)) || 1);
      if (parts.length + count > PARTS_MAX) return `งานหนึ่งมีงานย่อยได้ไม่เกิน ${PARTS_MAX} ชิ้น ตอนนี้มี ${before.length} ชิ้น`;
      parts = addParts(parts, { name: item.name, count, first: day(item.first_date), every: Number(item.every_days) || 0 });
    }
    record.parts = parts;
    const added = parts.slice(before.length);
    made = added.map(part => part.id);
    changes.push({ label: PIECES_ROW, value: added.length > 6 ? `เพิ่ม ${added.length} ชิ้น: ${added[0].name} ถึง ${added[added.length - 1].name}` : `เพิ่ม ${added.map(part => part.name).join(', ')}` });
  }
  if (Array.isArray(args.piece_changes) && args.piece_changes.length) {
    const before = partsOf(record as unknown as Job);
    const refused = applyPieceChanges((args.piece_changes as unknown[]).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'), record, changes, stages, held, today, board, touched);
    if (refused) return refused;
    // A piece deleted takes the money it added with it; what was already received for it stays.
    const left = new Set(partsOf(record as unknown as Job).map(part => part.id)), gone = before.filter(part => !left.has(part.id)).map(part => part.id);
    if (gone.length && extrasOf(record as unknown as Job).some(extra => gone.some(id => pieceAmount(extra, id) || pieceTimes(extra, id)))) charge(dropPieces(extrasOf(record as unknown as Job), gone));
  }
  // Pieces just added, as they stand once everything said of them is on: what LINE's card says of them. Those also changed by name have a line of their own.
  const row = made.length ? changes.find(change => change.label === PIECES_ROW && change.value.startsWith('เพิ่ม ')) : undefined, newOnes = partsOf(record as unknown as Job).filter(part => made.includes(part.id));
  if (row && touched && newOnes.length && !touched.some(piece => piece.ids?.some(id => made.includes(id)))) {
    const now = newOnes.map(part => pieceNow(part, board.settings, today)), one = now.every(piece => JSON.stringify(piece.due) === JSON.stringify(now[0].due));
    touched.unshift({ line: row.value, ids: made, name: firstTo(newOnes.map(part => part.name)), now: one ? now[0] : { name: now[0].name, status: now[0].status, sent: now[0].sent }, words: ['เพิ่มใหม่ในงานนี้'] });
  }
  if (typeof args.add_to_brief === 'string' && args.add_to_brief.trim()) {
    const { note, filed } = fileInBrief(String(record.note ?? ''), args.add_to_brief, { own: [String(record.name ?? '')], known: ownStageOf(record as unknown as Job, stages)?.label });
    if (note.length > JOB_BRIEF_MAX) return `บรีฟของงานยาวได้ไม่เกิน ${JOB_BRIEF_MAX.toLocaleString('en-US')} ตัวอักษร`;
    if (filed.length) { record.note = note; changes.push({ label: BRIEF_ROW, value: filed.map(item => (item.link ? `${item.heading}: ${item.link}` : item.text)).join(' · ') }); }
  }
  if (Array.isArray(args.files) && args.files.length) {
    const files = heldOf(args.files, held);
    if (files.includes(null)) return NO_FILE;
    changes.push({ label: FILES_ROW, value: files.map(file => file!.name).join(', ') });
  }
  if (Array.isArray(args.extra_charges) && args.extra_charges.length) {
    let extras = extrasOf(record as unknown as Job);
    for (const item of args.extra_charges as Record<string, unknown>[]) {
      const named = String(item?.name ?? '').replace(/\s+/g, ' ').trim(), called = typeof item?.piece === 'string' && item.piece.trim();
      const same = extras.filter(extra => extra.name.toLowerCase() === named.toLowerCase()), there = same.find(extra => Boolean(extra.each) === Boolean(called)) ?? (called ? undefined : same[0]);
      if (item?.price === 0 && there && !called) { extras = extras.filter(extra => extra !== there); changes.push({ label: EXTRA_ROW, value: `เอา ${there.name} ออก` }); continue; }
      if (called) {
        const made = chargePieces(item, called, extras, partsOf(record as unknown as Job), there, same[0]);
        if (typeof made === 'string') return made;
        extras = made.extras;
        changes.push({ label: EXTRA_ROW, value: made.words });
        continue;
      }
      const more = moreTimes(item), price = item?.price ?? there?.price;
      const free = item?.included ?? there?.free ?? 0, terms = tidyTerms({ name: there?.name ?? named, price: Number(price), free: Number(free), count: more && there ? there.count + more : Number(item?.times ?? there?.count ?? (Number(free) ? 0 : 1)) });
      if (!terms) return 'ยอดคิดเพิ่มต้องมีชื่อและราคาต่อครั้งมากกว่า 0';
      const next = there ? editExtra(extras, there.id, terms) : addExtra(extras, terms);
      if (!there && next.length === extras.length) return 'งานนี้มีรายการคิดเงินเพิ่มครบจำนวนแล้ว';
      extras = next;
      changes.push({ label: EXTRA_ROW, value: `${terms.name} ครั้งละ ${baht(terms.price)}${terms.free ? ` หลังครบ ${terms.free} ครั้ง` : ''} · ทำแล้ว ${terms.count} ครั้ง = ${extraAmount(terms) ? `+${baht(extraAmount(terms))}` : 'ยังไม่คิดเพิ่ม'}` });
    }
    const refused = charge(extras);
    if (refused) return refused;
  }
  const value = Number(record.value) || 0;
  if (value !== priced) changes.push({ label: 'มูลค่างานรวม', value: `${baht(value)} (ราคางาน ${baht(basePrice(record as unknown as Job))})` });
  return null;
}

/** The files of the chat a prepared job card keeps once it is saved (service.ts). */
export function filesOfCard(args: Record<string, unknown> | undefined): string[] {
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);
  return [...new Set([...list(args?.files), ...(Array.isArray(args?.piece_changes) ? args.piece_changes as { files?: unknown }[] : []).flatMap(item => list(item?.files))])];
}

/** A job card that only moves the job on the board, or gives it pieces, briefs or files: what LINE's card says of it, or null. `as`: the job as it will be saved. */
export function boardMoveOf(changes: Proposal['changes'], name: string, board: BoardNow, id?: string, as?: { record: Record<string, unknown>; today: string; touched?: TouchedPiece[] }): BoardCardInfo | null {
  const rows = changes.filter(row => row.label !== 'งาน' && row.label !== 'ลูกค้า');
  if (!rows.length || !changes.every(row => BOARD_ONLY_ROWS.has(row.label))) return null;
  const now = rows.find(row => row.label === STATUS_ROW)?.value.split(' → ').at(-1);
  const added = rows.find(row => row.label === PIECES_ROW && row.value.startsWith('เพิ่ม '));
  const lines = rows.filter(row => row !== added && row.label !== STATUS_ROW).map(row => (row.label === PIECES_ROW ? row.value : `${row.label}: ${row.value}`));
  return { move: { ...(id ? { id } : {}), name, ...(now ? { status: { label: now, tone: stageNamed(workStagesOf(board.settings), now)?.tone } } : {}), ...(added ? { pieces: added.value } : {}), ...(lines.length ? { lines } : {}),
    ...(as ? { now: jobNow(as.record as unknown as Job, board.settings, as.today), ...(typeof as.record.client === 'string' && as.record.client.trim() ? { client: as.record.client.trim() } : {}), ...(as.touched?.length ? { touched: as.touched } : {}) } : {}) } };
}

/** What the model added after a board change: a line worth knowing, never one about a card to check, since it is saved already. */
export function boardAfterword(text: string): string {
  const line = text.split('\n').map(item => item.trim()).filter(item => item && !/(ยืนยัน|ตรวจ|การ์ด|เตรียม|ยังไม่ได้บันทึก|confirm|card)/i.test(item)).slice(0, 2).join('\n');
  return line.length <= 300 ? line : '';
}

/** What was set up, in the line above its card. */
export function boardSavedText(done: readonly BoardCardInfo[], hasJobs: boolean): string {
  const setups = done.filter(info => !info.move), moves = done.filter(info => info.move);
  const last = setups.at(-1);
  if (!last) return moves.length > 1 ? `อัปเดตในตารางงานให้แล้วครับ ${moves.length} งาน` : `อัปเดต ${moves[0]?.move?.name ?? 'งาน'} ในตารางงานให้แล้วครับ`;
  const line = `จัดบอร์ด${last.about ? `สำหรับงาน${last.about.replace(/^(?:งาน|รับ(?=จ้าง))/, '')}` : ''}ให้แล้วครับ${moves.length ? ` พร้อมวางงานลงไป ${moves.length} งาน` : ''}`;
  return `${line}\n${hasJobs ? 'อยากปรับคำไหนพิมพ์บอกได้เลยครับ' : 'ตอนนี้มีงานอะไรอยู่บ้าง พิมพ์มาได้เลย เดี๋ยวลงบอร์ดให้ครับ'}`;
}
