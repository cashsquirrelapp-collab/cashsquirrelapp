// The work board for เลขา (owner, 2026-12-19: "เผื่อคนใช้ไม่เป็น ... ให้น้องกระรอกสามารถสร้างได้เลย ... เข้าใจโปรเจกต์เราว่าเราทำอะไร คุยทั้งใน
// LINE แล้วก็ในเลขากระรอกได้เลย"). work_board reads it; propose_setup_board sets it up for the person's own trade (statuses in order,
// sets of งานย่อย, what they do) as an edit_settings card, the same no-SQL path as appointments; work_status and pieces on
// propose_add_job / propose_edit_job put jobs on it. Offered only when the board is talked about (gateway.ts BOARD_WORDS), so
// no other message pays for it. Set-ups and moves are saved at once (service.ts). Neither touches the delivery, and money only
// where the person put an amount on a status, or asks for one on a job (extra_charges, shared/jobExtras.ts).

import { addParts, partsOf, PARTS_MAX } from '../../../shared/jobParts.js';
import { addExtra, basePrice, editExtra, extraAmount, extrasEdit, extrasOf, stageExtras, tidyTerms } from '../../../shared/jobExtras.js';
import { ownStageOf, stagePatch, NO_STAGE, workStagesOf, type WorkStage } from '../../../shared/workStages.js';
import { piecesWords, setUpBoard, stageNamed, workAboutOf, workTemplatesOf, type BoardSetup } from '../../../shared/workBoard.js';
import { roundMoney } from '../../../shared/wht.js';
import type { AppSettings, Job, JobExtra, JobPart } from '../../../shared/types.js';
import type { ToolContext } from './tools.js';
import type { BoardCardInfo, ToolOutcome, ToolSpec } from './types.js';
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
  work_status: str('Its status on the board, by name (from work_board or propose_setup_board); empty string for none. Not its delivery or payment'),
  pieces: { type: 'array', maxItems: 40, description: 'งานย่อย to add inside this one job (a lot sold together, or its steps); their money stays on the job', items: { type: 'object', properties: {
    name: str('e.g. "คลิป"'), count: { type: 'integer', minimum: 1, maximum: PARTS_MAX, description: 'How many of it: คลิป × 30 (default 1)' },
    first_date: str('YYYY-MM-DD the first is due, if said'), every_days: { type: 'integer', minimum: 0, maximum: 365, description: 'Days between them, if said' } }, required: ['name'] } },
  extra_charges: { type: 'array', maxItems: 10, description: 'Money on top of the job\'s own price, by a condition or as one amount. "ฟรี 4 ดราฟ เกินคิดดราฟละ 300 ตอนนี้ดราฟ 6" = {name "ดราฟ", price 300, included 4, times 6}; "ค่าเดินทาง 500" = {name, price 500}. The app adds it to value: never add it yourself. One with the same name on the job is changed', items: { type: 'object', properties: {
    name: str('What it is for'), price: { type: 'number', minimum: 0, description: 'Baht each time; 0 removes it' }, included: { type: 'integer', minimum: 0, description: 'Times the price already covers (default 0)' },
    times: { type: 'integer', minimum: 0, description: 'Times done in all so far, the included ones too (default: 1, or 0 when some are included)' } }, required: ['name', 'price'] } },
} as const;
export const BOARD_JOB_TOOLS: ReadonlySet<string> = new Set(['propose_add_job', 'propose_edit_job']);
export const isBoardTool = (name: string) => name === BOARD_READ_TOOL.name || name === BOARD_SETUP_TOOL.name;
/** A tool without the board's fields, for a message that is not about the board. */
export function withoutBoard(tool: ToolSpec): ToolSpec {
  if (!BOARD_JOB_TOOLS.has(tool.name)) return tool;
  const { work_status, pieces, extra_charges, ...properties } = tool.parameters.properties;
  void work_status; void pieces; void extra_charges;
  return { ...tool, parameters: { ...tool.parameters, properties } };
}

/** Kept with the prepared card: what was asked, with the ids it was given, so it can be put on settings changed since. */
export const BOARD_CHANGE_KEY = '__board';
/** The rows of a job card that only moves it on the board, saved at once. */
export const STATUS_ROW = 'สถานะบนบอร์ด';
export const PIECES_ROW = 'งานย่อย';
/** Money on top of the job's price: such a card waits for the person, as every change of a saved job's money does. */
export const EXTRA_ROW = 'คิดเงินเพิ่ม';
const BOARD_ONLY_ROWS = new Set(['งาน', 'ลูกค้า', STATUS_ROW, PIECES_ROW]);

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
        delivery: job.postDate || null, ...(job.parts?.length ? { pieces: piecesWords(job) } : {}) })) } };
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

const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/** work_status, pieces and extra_charges put on a job being prepared (`fresh`: a new one); says what is wrong, or null. */
export function applyBoardFields(args: Record<string, unknown>, record: Record<string, unknown>, changes: Proposal['changes'], board: BoardNow, { today, fresh = false }: { today: string; fresh?: boolean }): string | null {
  const stages = workStagesOf(board.settings), priced = Number(record.value) || 0;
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
    if (typed && !stage) return `บอร์ดยังไม่มีสถานะ "${typed}"${stages.length ? ` ที่มีคือ ${stages.map(item => item.label).join(', ')}` : ''} ถ้าผู้ใช้ต้องการสถานะนี้ เรียก propose_setup_board เพิ่มก่อน แล้วเรียกอีกครั้ง`;
    const now = ownStageOf(record as unknown as Job, stages);
    Object.assign(record, stagePatch(record as unknown as Job, stage?.id ?? NO_STAGE));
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
    changes.push({ label: PIECES_ROW, value: added.length > 6 ? `เพิ่ม ${added.length} ชิ้น: ${added[0].name} ถึง ${added[added.length - 1].name}` : `เพิ่ม ${added.map(part => part.name).join(', ')}` });
  }
  if (Array.isArray(args.extra_charges) && args.extra_charges.length) {
    let extras = extrasOf(record as unknown as Job);
    for (const item of args.extra_charges as Record<string, unknown>[]) {
      const named = String(item?.name ?? '').replace(/\s+/g, ' ').trim(), there = extras.find(extra => extra.name.toLowerCase() === named.toLowerCase());
      if (item?.price === 0 && there) { extras = extras.filter(extra => extra !== there); changes.push({ label: EXTRA_ROW, value: `เอา ${there.name} ออก` }); continue; }
      const free = item?.included ?? there?.free ?? 0, terms = tidyTerms({ name: there?.name ?? named, price: Number(item?.price), free: Number(free), count: Number(item?.times ?? there?.count ?? (Number(free) ? 0 : 1)) });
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

/** A job card that only moves the job on the board or gives it pieces: what LINE's card says of it, or null. */
export function boardMoveOf(changes: Proposal['changes'], name: string, board: BoardNow): BoardCardInfo | null {
  if (!changes.some(row => row.label === STATUS_ROW || row.label === PIECES_ROW) || !changes.every(row => BOARD_ONLY_ROWS.has(row.label))) return null;
  const value = (label: string) => changes.find(row => row.label === label)?.value;
  const now = value(STATUS_ROW)?.split(' → ').at(-1);
  return { move: { name, ...(now ? { status: { label: now, tone: stageNamed(workStagesOf(board.settings), now)?.tone } } : {}), ...(value(PIECES_ROW) ? { pieces: value(PIECES_ROW)! } : {}) } };
}

/** What was set up, in the line above its card. */
export function boardSavedText(done: readonly BoardCardInfo[], hasJobs: boolean): string {
  const setups = done.filter(info => !info.move), moves = done.filter(info => info.move);
  const last = setups.at(-1);
  if (!last) return moves.length > 1 ? `อัปเดตบนบอร์ดให้แล้วครับ ${moves.length} งาน` : `อัปเดต ${moves[0]?.move?.name ?? 'งาน'} บนบอร์ดให้แล้วครับ`;
  const line = `จัดบอร์ด${last.about ? `สำหรับงาน${last.about.replace(/^(?:งาน|รับ(?=จ้าง))/, '')}` : ''}ให้แล้วครับ${moves.length ? ` พร้อมวางงานลงไป ${moves.length} งาน` : ''}`;
  return `${line}\n${hasJobs ? 'อยากปรับคำไหนพิมพ์บอกได้เลยครับ' : 'ตอนนี้มีงานอะไรอยู่บ้าง พิมพ์มาได้เลย เดี๋ยวลงบอร์ดให้ครับ'}`;
}
