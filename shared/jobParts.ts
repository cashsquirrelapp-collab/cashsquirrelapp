import type { Job, JobPart } from './types.js';
import { NO_STAGE, SENT_STAGE } from './workStages.js';

// งานย่อย (owner, 2026-12-19: "เขาเหมา 30 คลิป ... มันต้องแยกเป็นแต่ละโปรเจกต์ แต่ว่ามันเป็นเงินก้อนเดียวกัน ... 30 คลิปนั้นมันก็จะมีดราฟที่ต้องส่ง
// ของแต่ละอัน", and "ไม่ว่าจะงานอะไรก็แล้วแต่"): the pieces of a job sold as one lot. The money, the client and the tax stay on the
// job, once; a piece has none, so no total ever counts it. Each piece has its own name, status (the account's own words,
// workStages.ts), planned day, brief and files, and is delivered on its own. Delivering every piece never delivers the job.

export const PARTS_MAX = 100;
export const PART_NAME_MAX = 120;
/** Short enough that a full job still saves in one request. */
export const PART_NOTE_MAX = 2000;
export const PART_FILES_MAX = 20;

const clean = (typed: string) => typed.replace(/\s+/g, ' ').trim().slice(0, PART_NAME_MAX).trim();
const dayOk = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const addDays = (day: string, days: number) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
};

export function partsOf(job: Pick<Job, 'parts'> | null | undefined): JobPart[] {
  return Array.isArray(job?.parts) ? job.parts : [];
}

/** "คลิป" × 3 is คลิป 1, คลิป 2, คลิป 3, and goes on from the last number that name already has; a single one keeps the name as typed. */
export function partNames(parts: readonly JobPart[], typed: string, count: number): string[] {
  const base = clean(typed).slice(0, PART_NAME_MAX - 4).trim();
  if (!base || count < 1) return [];
  const last = Math.max(0, ...parts.map(part => (part.name.startsWith(`${base} `) && /^\d{1,4}$/.test(part.name.slice(base.length + 1)) ? Number(part.name.slice(base.length + 1)) : 0)));
  return count === 1 && !last ? [base] : Array.from({ length: count }, (_, index) => `${base} ${last + index + 1}`);
}

export interface NewParts { name: string; count: number; /** The first piece's day, and how many days apart the others are. */ first?: string; every?: number; stage?: string | null }
export function addParts(parts: readonly JobPart[], plan: NewParts, random: () => number = Math.random): JobPart[] {
  const names = partNames(parts, plan.name, Math.min(Math.trunc(plan.count), PARTS_MAX - parts.length));
  const taken = new Set(parts.map(part => part.id));
  const every = Math.max(0, Math.min(365, Math.trunc(plan.every ?? 0) || 0));
  const made = names.map((name, index): JobPart => {
    let id = '';
    do id = `p-${Math.floor(random() * 36 ** 8).toString(36).padStart(8, '0')}`; while (taken.has(id));
    taken.add(id);
    return { id, name, ...(plan.stage ? { stage: plan.stage } : {}), ...(dayOk(plan.first) ? { date: addDays(plan.first, index * every) } : {}) };
  });
  return [...parts, ...made];
}

export function editPart(parts: readonly JobPart[], id: string, patch: Partial<Omit<JobPart, 'id'>>): JobPart[] {
  const name = patch.name === undefined ? undefined : clean(patch.name);
  return parts.map(part => (part.id !== id ? part : { ...part, ...patch, name: name || part.name }));
}

const plainName = (typed: string) => typed.toLowerCase().replace(/(?<=\D)ที่(?=\s*\d)/g, ' ').replace(/\s+/g, '');
/**
 * The pieces a few words point at, in the list's order (owner, 2026-12-19, in LINE: "เอาไปใส่ในบรีฟ 2 คลิปแรก"): "3" and "2-5" count in the
 * list, "all" is every one, a name is that piece ("คลิป 3", "คลิปที่ 3"); part of a name counts when only one piece has it. None: [].
 */
export function partsCalled(parts: readonly JobPart[], typed: string): JobPart[] {
  const said = clean(typed);
  if (!said) return [];
  if (/^(?:all|ทั้งหมด|ทุกชิ้น|ทุกอัน)$/i.test(said)) return [...parts];
  const exact = parts.filter(part => plainName(part.name) === plainName(said));
  if (exact.length) return exact.slice(0, 1);
  const range = /^(?:(\D+?)\s*(?:ที่\s*)?)?(\d{1,3})(?:\s*(?:-|–|ถึง|to)\s*(?:\1\s*(?:ที่\s*)?)?(\d{1,3}))?$/i.exec(said);
  if (range) {
    const from = Number(range[2]), to = range[3] ? Number(range[3]) : from;
    // With a word before it, the number is the one in the names ("คลิป 2-5"), wherever those stand in the list.
    if (range[1]) return parts.filter(part => { const at = /^(.*?)\s*(\d{1,4})$/.exec(part.name); return at && plainName(at[1]) === plainName(range[1]) && Number(at[2]) >= from && Number(at[2]) <= to; });
    return from >= 1 && to >= from ? parts.slice(from - 1, to) : [];
  }
  const inside = parts.filter(part => plainName(part.name).includes(plainName(said)));
  return inside.length === 1 ? inside : [];
}

/** More words under a brief, what is there untouched; the same words (a link sent again) are not written twice. */
export function addToBrief(note: string | null | undefined, lines: readonly string[]): string {
  const there = (note ?? '').trimEnd(), fresh = lines.map(line => line.trim()).filter((line, index, all) => line && all.indexOf(line) === index && !there.includes(line));
  return [there, ...fresh].filter(Boolean).join('\n');
}

/** One piece put at another place in the list. */
export function movePart(parts: readonly JobPart[], id: string, to: number): JobPart[] {
  const part = parts.find(item => item.id === id);
  if (!part) return [...parts];
  const rest = parts.filter(item => item.id !== id);
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, part);
  return rest;
}

/** What putting a piece in a column changes. Unlike a job it holds no money, so it goes back to work as easily as it was delivered. */
export function partStagePatch(stageId: string, todayKey: string): Partial<JobPart> {
  if (stageId === SENT_STAGE) return { sent: true, sentDate: todayKey };
  return { sent: false, sentDate: null, stage: stageId === NO_STAGE ? null : stageId };
}

/** How many are delivered, and the undelivered piece whose day comes first. */
export function partsProgress(parts: readonly JobPart[]): { total: number; sent: number; next: JobPart | null } {
  const open = parts.filter(part => !part.sent && dayOk(part.date));
  return {
    total: parts.length, sent: parts.filter(part => part.sent).length,
    next: open.reduce<JobPart | null>((first, part) => (!first || part.date! < first.date! ? part : first), null),
  };
}

/** How many pieces still to do a long list shows before all of it is asked for; two more than that are simply shown. */
export const PARTS_SHOWN = 10;
export const partsShown = (count: number) => (count > PARTS_SHOWN + 2 ? PARTS_SHOWN : count);

/** The list's two groups: what is still to do, and what was already out when the list was opened. One ticked off since then stays where it was pressed. */
export function partsGroups(parts: readonly JobPart[], settled: ReadonlySet<string>): { todo: JobPart[]; done: JobPart[] } {
  const out = (part: JobPart) => part.sent === true && settled.has(part.id);
  return { todo: parts.filter(part => !out(part)), done: parts.filter(out) };
}

/** A piece in the shape of a job, for the board, the status field and the brief, which already know how to draw one. */
export function partAsJob(part: JobPart): Job {
  return {
    id: part.id, name: part.name, type: '', client: '', value: 0, received: 0, pending: 0, status: 'pending', creditTerm: 0, payDate: null, note: part.note ?? '',
    isPosted: part.sent === true, postDate: (part.sent ? part.sentDate : part.date) || undefined, workStage: part.sent ? null : part.stage ?? null,
  };
}
