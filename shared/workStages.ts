import type { AppSettings, Job } from './types.js';
import { roundMoney } from './wht.js';

// สถานะงาน (owner, 2026-12-18, with their own Notion "Flow Board"; then: "เริ่มจากที่ไม่มีอะไรก่อน ให้เขา add on สถานะของเขาเอง ...
// คล้ายๆ Notion", and: "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด ให้มันเป็นช่องสถานะเลย แล้วแต่ว่าจะเพิ่มไม่เพิ่ม เผื่อเขาเขียนสถานะขนส่ง"): an empty field on
// a job that takes the person's own words. The list starts empty; a name typed anywhere is added to it and stays for
// every job. It never changes whether a job is paid (Job.status), and money only where the person gave it
// an amount (charge). A delivered job given a word of the work is in progress again (jobStage.ts); one about after the delivery
// (isAfterDelivery) leaves it delivered: a delivered job can be กำลังจัดส่ง. A status left from before the delivery is not shown after it; one chosen after it is (workStageSent).

export interface WorkStage { id: string; label: string; /** Its colour, 0 to STAGE_TONES - 1: given once, changed only by the person, so it never moves with the order. */ tone?: number;
  /** Money a job gets once when it is moved here (owner, 2026-12-19; shared/jobExtras.ts). None unless the person sets one. */ charge?: number }

/**
 * The board's own groups for jobs without a status: in progress, delivered, and delivered with all its money in (owner, 2026-12-19:
 * "สถานะส่งงาน รับเงินแล้ว มันต้องมีสถานะต่างหาก"). Never taken out. Money alone moves no job: one paid for while the work goes on
 * stays in the person's own status ("ถึงจะรับเงินแล้ว บางอันก็ยังทำไม่เสร็จ").
 */
export const NO_STAGE = 'none';
export const SENT_STAGE = 'sent';
export const PAID_STAGE = 'paid';
export const isGroup = (id: string): boolean => id === NO_STAGE || id === SENT_STAGE || id === PAID_STAGE;
/** The two where the work is over. */
export const isEnd = (id: string): boolean => id === SENT_STAGE || id === PAID_STAGE;
export const NO_STAGE_LABEL = 'ยังไม่มีสถานะ';
export const SENT_LABEL = 'ส่งงานแล้ว';
export const PAID_LABEL = 'รับเงินแล้ว';
export const STAGE_LABEL_MAX = 30;
/** The person's own names for those (owner, 2026-12-18: "ตรงหัวข้อแบบรับบรีฟ ส่งงานแล้ว ให้กูสามารถแก้หัวข้อได้"). What each group means stays. */
export interface GroupNames { none: string; sent: string; paid: string }
export const STAGES_MAX = 30;
/**
 * Twelve colours in four shades (owner, 2026-12-18: "เพิ่มสถานะอะไรให้มันหลากหลายสีกว่านี้"; 2026-12-19: "สีเฉด อยากให้มันหลายกว่านี้"):
 * เหลือง ส้ม แดง น้ำตาล ชมพู เทา เขียว ฟ้า ม่วง เขียวอมฟ้า เขียวมะนาว น้ำเงิน soft (0 to 11), then the same twelve medium, bright and deep.
 * A number is saved with the account, so it never comes to mean another colour.
 */
export const TONE_HUES = 12;
export const TONE_SHADES = 4;
export const STAGE_TONES = TONE_HUES * TONE_SHADES;
const HUE_ORDER = [7, 0, 8, 6, 1, 4, 9, 2, 3, 5, 10, 11];
/** The order new statuses take them in: neighbours on the board are far apart in colour, the soft ones first. */
export const TONE_ORDER: readonly number[] = Array.from({ length: TONE_SHADES }, (_, shade) => HUE_ORDER.map(hue => hue + shade * TONE_HUES)).flat();
export const STAGE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

const clean = (label: unknown) => String(label ?? '').replace(/\s+/g, ' ').trim().slice(0, STAGE_LABEL_MAX).trim();
const chargeOk = (charge: unknown): charge is number => typeof charge === 'number' && Number.isFinite(charge) && charge > 0 && charge <= 1e12;
const toneOk = (tone: unknown): tone is number => Number.isInteger(tone) && (tone as number) >= 0 && (tone as number) < STAGE_TONES;

/** The colour a new status gets: the one used least so far. */
export function nextTone(stages: readonly WorkStage[]): number {
  const used = TONE_ORDER.map(tone => stages.filter(stage => stage.tone === tone).length);
  return TONE_ORDER[used.indexOf(Math.min(...used))];
}

/** A list safe to show and save: known shape, no repeated ids, no empty names. */
export function tidyStages(list: readonly Partial<WorkStage>[]): WorkStage[] {
  const seen = new Set<string>([NO_STAGE, SENT_STAGE, PAID_STAGE]);
  const kept: WorkStage[] = [];
  for (const item of list) {
    const id = String(item?.id ?? ''), label = clean(item?.label);
    if (!STAGE_ID.test(id) || !label || seen.has(id)) continue;
    seen.add(id);
    kept.push({ id, label, tone: toneOk(item.tone) ? item.tone : nextTone(kept), ...(chargeOk(item.charge) ? { charge: roundMoney(item.charge) } : {}) });
    if (kept.length === STAGES_MAX) break;
  }
  return kept;
}

/** The account's own statuses in order; none until it adds some. */
export function workStagesOf(settings: Pick<AppSettings, 'workStages'> | null | undefined): WorkStage[] {
  return Array.isArray(settings?.workStages) ? tidyStages(settings.workStages) : [];
}

/** What those groups are called on this account: the person's own name, or the usual one. */
export function groupNamesOf(settings: Pick<AppSettings, 'stageNames'> | null | undefined): GroupNames {
  return { none: clean(settings?.stageNames?.none) || NO_STAGE_LABEL, sent: clean(settings?.stageNames?.sent) || SENT_LABEL, paid: clean(settings?.stageNames?.paid) || PAID_LABEL };
}
/** One of them renamed, as it is saved: an empty name, or the usual one, goes back to the usual one. */
export function renameGroup(now: AppSettings['stageNames'], id: string, typed: string): NonNullable<AppSettings['stageNames']> {
  const [key, usual] = id === SENT_STAGE ? ['sent', SENT_LABEL] as const : id === PAID_STAGE ? ['paid', PAID_LABEL] as const : ['none', NO_STAGE_LABEL] as const;
  const name = clean(typed), next = { ...now };
  delete next[key];
  return !name || name === usual ? next : { ...next, [key]: name };
}

/** A new status's id: short, unused, safe in a class name or a query. */
export function newStageId(stages: readonly WorkStage[], random: () => number = Math.random): string {
  for (;;) {
    const id = `st-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
    if (!stages.some(stage => stage.id === id)) return id;
  }
}

/** A typed name as a status: the one already called that, or a new one at the end. Null when empty or the list is full. */
export function withStage(stages: readonly WorkStage[], typed: string): { stages: readonly WorkStage[]; stage: WorkStage } | null {
  const label = clean(typed), same = (other: string) => other.toLowerCase() === label.toLowerCase();
  if (!label) return null;
  const there = stages.find(stage => same(stage.label));
  if (there) return { stages, stage: there };
  if (stages.length >= STAGES_MAX) return null;
  const stage = { id: newStageId(stages), label, tone: nextTone(stages) };
  return { stages: [...stages, stage], stage };
}

type MoneyOf = Partial<Pick<Job, 'pending' | 'received' | 'paymentStatus'>>;
/** Every baht of the job is in. */
export const paidInFull = (job: MoneyOf): boolean => (job.pending || 0) <= 0 && ((job.received || 0) > 0 || job.paymentStatus === 'paid');

/** The group a job is in: its status's id, or one of the board's own. */
export function stageIdOf(job: Pick<Job, 'isPosted' | 'workStage' | 'workStageSent'> & MoneyOf, stages: readonly WorkStage[]): string {
  const sent = job.isPosted !== false;
  if (job.workStage && (!sent || job.workStageSent) && stages.some(stage => stage.id === job.workStage)) return job.workStage;
  return !sent ? NO_STAGE : paidInFull(job) ? PAID_STAGE : SENT_STAGE;
}
/** The job's own status, or null when its field is empty. */
export function ownStageOf(job: Pick<Job, 'isPosted' | 'workStage' | 'workStageSent'>, stages: readonly WorkStage[]): WorkStage | null {
  const id = stageIdOf(job, stages);
  return stages.find(stage => stage.id === id) ?? null;
}

/** One status renamed, given another colour or an amount (0 for none); a name already used by another is left as it was. */
export function editStage(stages: readonly WorkStage[], id: string, change: { label?: string; tone?: number; charge?: number }): WorkStage[] {
  const label = change.label === undefined ? '' : clean(change.label);
  const taken = stages.some(stage => stage.id !== id && stage.label.toLowerCase() === label.toLowerCase());
  return stages.map(stage => {
    if (stage.id !== id) return stage;
    const { charge, ...rest } = { ...stage, ...(label && !taken ? { label } : {}), ...(toneOk(change.tone) ? { tone: change.tone } : {}) };
    const amount = change.charge === undefined ? charge : change.charge;
    return chargeOk(amount) ? { ...rest, charge: roundMoney(amount) } : rest;
  });
}
/**
 * The board's columns from left to right, by id, its own groups among them (owner, 2026-12-19: "โยกช่องสี่เหลี่ยมมาไว้ด้านหน้า
 * ด้านหลัง สามารถโยกได้หมดเลย"). The statuses' own order is the list's; `kept` (settings.stageOrder) says where the groups stand
 * among them. Until something is moved ยังไม่มีสถานะ is first, ส่งงานแล้ว then รับเงินแล้ว last, and a status added later comes before
 * those. An order kept from before there was a รับเงินแล้ว has it right after ส่งงานแล้ว.
 */
export function groupOrder(stages: readonly WorkStage[], kept?: readonly string[] | null): string[] {
  const own = stages.map(stage => stage.id), known = new Set([NO_STAGE, SENT_STAGE, PAID_STAGE, ...own]);
  const slots = [...new Set(kept ?? [])].filter(id => known.has(id));
  if (!slots.includes(NO_STAGE)) slots.unshift(NO_STAGE);
  if (!slots.includes(SENT_STAGE)) slots.push(SENT_STAGE);
  if (!slots.includes(PAID_STAGE)) slots.splice(slots.indexOf(SENT_STAGE) + 1, 0, PAID_STAGE);
  slots.splice(beforeEnds(slots), 0, ...own.filter(id => !slots.includes(id)));
  return slots.map(id => (isGroup(id) ? id : own.shift()!));
}
/** Where a new status goes in a row of columns: last, but before ส่งงานแล้ว and รับเงินแล้ว while those are. */
export function beforeEnds(ids: readonly string[]): number {
  let at = ids.length;
  while (at > 0 && isEnd(ids[at - 1])) at -= 1;
  return at;
}
/** The columns in the order `ids` asks for; one that is not in it (an empty ยังไม่มีสถานะ is not on the board) keeps its place. */
export function reorderGroups(stages: readonly WorkStage[], kept: readonly string[] | null | undefined, ids: readonly string[]): { stages: WorkStage[]; order: string[] } {
  const full = groupOrder(stages, kept), queue = [...new Set(ids)].filter(id => full.includes(id)), asked = new Set(queue);
  const order = full.map(id => (asked.has(id) ? queue.shift()! : id));
  return { stages: order.flatMap(id => stages.find(stage => stage.id === id) ?? []), order };
}

/** One status a place earlier or later. */
export function shiftStage(stages: readonly WorkStage[], id: string, by: -1 | 1): WorkStage[] {
  const next = [...stages], at = next.findIndex(stage => stage.id === id), to = at + by;
  if (at < 0 || to < 0 || to >= next.length) return next;
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

/** What choosing a status (or NO_STAGE, to empty the field) changes in the field itself; for a delivered job see also backToWork (jobStage.ts). */
export function stagePatch(job: Pick<Job, 'isPosted'>, stageId: string): Partial<Job> {
  const own = !isGroup(stageId);
  return { workStage: own ? stageId : null, workStageSent: own && job.isPosted !== false };
}
/** The same fields as they were, for เลิกทำ. */
export function stageBefore(job: Pick<Job, 'workStage' | 'workStageSent'>): Partial<Job> {
  return { workStage: job.workStage ?? null, workStageSent: job.workStageSent === true };
}

/**
 * Names that speak of the time after the delivery: finished, on its way to the customer, or waiting for the money. Any other status of the
 * person's own put on a delivered job says the work goes on again (owner, 2026-12-23, jobStage.ts).
 */
const AFTER_DELIVERY = /^(งาน|ทำ)?(เสร็จ|เรียบร้อย|สำเร็จ)|^(จบ|ปิด)(งาน|จ๊อบ|โปรเจ|แล้ว|$)|จัดส่ง|ขนส่ง|กำลังส่ง|ส่งของ|ส่งมอบ|ส่ง(งาน|ครบ)?แล้ว|(โพสต์|ลง(งาน|คลิป)?|เผยแพร่)แล้ว|วางบิล|เก็บเงิน|รับเงิน|(รอ|ค้าง)(เงิน|โอน|จ่าย|ชำระ)|(จ่าย|โอน|ชำระ)(เงิน)?แล้ว|^(done|completed?|finished|closed|delivered|shipp(ed|ing)|posted|published|paid|invoiced?|archived?)\b/i;
const BEFORE_DELIVERY = /^(ยัง|ใกล้|เกือบ|ก่อน|เตรียม|รอ(จัด)?ส่ง)/;
export const isAfterDelivery = (stage: Pick<WorkStage, 'label'>): boolean => { const label = stage.label.trim(); return AFTER_DELIVERY.test(label) && !BEFORE_DELIVERY.test(label); };

/** The colour of a status as a class name: none, sent, paid, or t0 to t47. */
export function stageTone(stage: { id: string; tone?: number }): string {
  return isGroup(stage.id) ? stage.id : `t${toneOk(stage.tone) ? stage.tone : 0}`;
}
