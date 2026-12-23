import { daySchedule, appointmentsOf } from '../../../shared/appointments.js';
import { looseName } from '../../../shared/looseName.js';
import { dueDay, oldDelivery } from '../../../shared/deliveryDay.js';
import { extraAmount, extrasOf, pieceAmount, pieceTimes } from '../../../shared/jobExtras.js';
import { partClosed, partsOf } from '../../../shared/jobParts.js';
import { groupNamesOf, ownStageOf, paidInFull, workStagesOf, type WorkStage } from '../../../shared/workStages.js';
import { workTemplatesOf } from '../../../shared/workBoard.js';
import type { AppSettings, Job, JobExtra, JobPart } from '../../../shared/types.js';
import type { UserRow } from '../services/lineAssistant.js';
import { linksIn, type LinkBook } from './exactLinks.js';
import type { ChatTurn } from './types.js';

// เลขา keeps up with ตารางงาน (owner, 2026-12-19: "น้องเหมือนยังตามพวกแพลนเนอร์ ปฏิทิน บอร์ด ยังไม่ทัน ... รู้ทุกซอกทุกมุม ... จัดสรรปันส่วนเอาข้อมูลที่
// เราให้ไปใส่"). "คลิป 3 เสร็จแล้ว" or "ฝากเอาใส่ให้หน่อย" holds no word of a board, so it was read as small talk and answered without the board and
// without a tool that changes it. Whether a message is about the work is told here from the person's own data: the names of their jobs,
// clients, pieces and statuses. What to do about it is left to the model, which gets the planner itself to look at. Pure.

/** Words about planning itself, beside the board's own (gateway.ts BOARD_WORDS). */
const PLAN_WORDS = /(บรีฟ|\bbrief|ไฟล์งาน|ปฏิทิน|แพลน|\bplanner|\bplan\b|วางแผน|ไทม์ไลน์|\btimeline|\bdeadline|เดดไลน์|คิวงาน|จัดคิว|คิวว่าง|เหมา(?!ะ)|แพ็กเกจงาน|งานไหน|รับงานเพิ่ม|แบ่งเวลา|ทำอะไรก่อน|งานค้าง|ยังไม่(?:ได้)?ส่ง|ส่งงาน[^\n]{0,14}(?:อะไร|ไหน|กี่|บ้าง|หรือยัง|รึยัง))/i;
/** What to think through rather than look up: an order, a plan, whether more work fits. */
const THINK = /(แพลน|วางแผน|\bplan\b|จัดคิว|จัดตาราง|จัดสรร|จัดลำดับ|ก่อนดี|อะไรก่อน|งานไหนก่อน|ลำดับ|ทันไหม|ทันมั้ย|ไหวไหม|ไหวมั้ย|รับงานเพิ่ม|รับเพิ่ม|รับงาน\S{0,12}(?:ได้ไหม|ได้มั้ย|ไหวไหม)|แบ่งเวลา|ควรทำ)/i;
/** The plans Krarok sells, not a plan of work ("แพลน Pro ราคาเท่าไหร่"). */
const SOLD = /(?:แพลน|\bplan)[^\n]{0,12}(?:\bpro\b|\bplus\b|\bfree\b|โปร|พลัส|ฟรี|ราคา)|(?:\bpro\b|\bplus\b|ราคา|สมัคร|อัปเกรด|ต่ออายุ|ยกเลิก)[^\n]{0,12}(?:แพลน|\bplan\b)/i;
/** Work spread over days, to lay out piece by piece. */
const SPREAD = /((?:อาทิตย์|สัปดาห์|เดือน|วัน)ละ|ทุก\s*(?:วัน|อาทิตย์|สัปดาห์|เดือน|\d)|เหมา\s*\d)/;
/** The days: what is on, what to hand over, whether there is room. */
const DAYS = /(?:วันนี้|พรุ่งนี้|มะรืน|อาทิตย์นี้|สัปดาห์นี้|อาทิตย์หน้า|สัปดาห์หน้า|เดือนนี้|เดือนหน้า|วัน(?:จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|อาทิตย์)|วันที่\s*\d)/;
const DAY_ASK = /(มีอะไร|ต้องทำ|ต้องส่ง|ส่งอะไร|ทำอะไร|มีงาน|งานอะไร|มีคิว|ว่างไหม|ว่างมั้ย|รับงาน|ยุ่ง)/;
/** Asked to do it: what goes on with the turn before ("ฝากเอาใส่ให้หน่อย"). */
const DO_IT = /(ฝาก|ใส่|เอา|ทำ|ลง|จัด|แปะ|แนบ|เก็บ|เพิ่ม|ให้หน่อย|ให้ที|ให้ด้วย|ต่อ|เลย|ตาม(?:นี้|นั้น)|เปลี่ยน|แก้|ย้าย|เลื่อน)/;
const ASKS = /(ไหน|อะไร|ไหม|มั้ย|หรือยัง|รึยัง|หรือเปล่า|รึเปล่า|เท่าไ[หร]|กี่|ใคร|เมื่อไ[หร]|ยังไง|อย่างไร|[?？])/;
/** A question that still hands over something to keep ("เอาลิงก์นี้ใส่คลิป 1 ได้ไหม"). */
const POLITE = /(?:ช่วย|ฝาก|รบกวน|ใส่|เอา|เพิ่ม|เลื่อน|ย้าย|แปะ|แนบ)[\s\S]*(?:ได้ไหม|ได้มั้ย|ได้ปะ|ได้ป่าว|หน่อย)/;
const LOOK = /(ขอ(?:ดู|ลิงก์|ลิ้ง|ลิงค์|บรีฟ|ไฟล์|รายละเอียด)|ดูให้|เช็[คก]|สรุป|เล่า|บอกหน่อย|\bshow\b)/i;

const open = (job: Job) => job.isPosted === false;
const loose = (value: unknown) => looseName(String(value ?? ''));
/** "คลิป 3" without its number: the word a piece is called by. */
const baseOf = (part: JobPart) => part.name.replace(/\s*\d{1,4}\s*$/, '').trim();

/** A piece called by its word and a number, or "2 คลิปแรก". */
function namesPiece(text: string, bases: readonly string[]): boolean {
  return bases.some(base => {
    for (let at = text.indexOf(base); at >= 0; at = text.indexOf(base, at + 1)) {
      if (/^\s*(?:ที่|ที|#|no\.?)?\s*\d/i.test(text.slice(at + base.length)) || /^\s*(?:แรก|สุดท้าย|ต่อไป|ถัดไป|ล่าสุด|ไหน|นี้|นั้น|พวกนี้|ทั้งหมด|ที่เหลือ)/.test(text.slice(at + base.length)) || /\d\s*$/.test(text.slice(0, at))) return true;
    }
    return false;
  });
}

export interface PlannerRead {
  /** A change to make on it, something to think through, or a question to look up. */
  want: 'change' | 'think' | 'look';
  /** Several things to sort into their places (links, a list of pieces): the smart model's work. */
  sort: boolean;
  /** The jobs it names, or that hold the pieces it names. */
  jobs: Job[];
}

function aboutWork(text: string, jobs: readonly Job[], stages: readonly WorkStage[], boardWords: RegExp): { hit: boolean; jobs: Job[] } {
  const plain = text.toLowerCase().replace(/\s+/g, ' '), flat = loose(text);
  const inText = (name: unknown, least: number) => { const word = loose(name); return word.length >= least && flat.includes(word); };
  const called = jobs.filter(job => inText(job.name, 4) || inText(job.client, 3));
  const holding = jobs.filter(job => { const bases = [...new Set(partsOf(job).map(baseOf))].filter(base => base.length >= 2).map(base => base.toLowerCase()); return namesPiece(plain, bases) || partsOf(job).some(part => inText(part.name, 5)); });
  const status = stages.some(stage => stage.label.length > 2 && plain.includes(stage.label.toLowerCase()));
  const both = called.filter(job => holding.includes(job));
  return { hit: called.length > 0 || holding.length > 0 || status || boardWords.test(text) || PLAN_WORDS.test(text) || (DAYS.test(text) && DAY_ASK.test(text)), jobs: both.length ? both : called.length ? called : holding };
}

/** Whether this message is about the person's work on ตารางงาน, and what it wants; null when it is about something else. */
export function readPlanner(user: Pick<UserRow, 'jobs' | 'settings'>, text: string, history: readonly ChatTurn[], boardWords: RegExp): PlannerRead | null {
  const all = (user.jobs ?? []) as unknown as Job[], jobs = all.filter(open);
  const stages = workStagesOf(user.settings as AppSettings | null);
  const said = text.replace(/https?:\/\/\S+/gi, ' ').trim(), links = linksIn(text).length;
  if (SOLD.test(said)) return null;
  const now = aboutWork(said, jobs, stages, boardWords);
  const before = history.slice(-4).map(turn => ({ turn, read: aboutWork(turn.text.replace(/https?:\/\/\S+/gi, ' '), jobs, stages, boardWords) }));
  const earlier = [...before].reverse().find(item => item.read.hit);
  const asked = [...before].reverse().find(item => item.turn.role === 'user');
  // A link on its own, or "ฝากเอาใส่ให้หน่อย" after the links: the turn before says what it is for.
  const goesOn = !now.hit && Boolean(earlier) && (links > 0 || (said.length <= 80 && DO_IT.test(said)));
  if (!now.hit && !goesOn) return null;
  const named = now.jobs.length ? now.jobs : earlier?.read.jobs ?? [];
  const lines = text.split(/\r?\n/).filter(line => line.trim()).length;
  const question = ASKS.test(said) && !POLITE.test(said);
  const want = THINK.test(said) ? 'think' : (question || (LOOK.test(said) && !links)) ? 'look' : 'change';
  const sort = links > 0 || lines >= 4 || (want === 'change' && SPREAD.test(said)) || (goesOn && Boolean(asked && linksIn(asked.turn.text).length));
  return { want, sort, jobs: named.slice(0, 4) };
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// The planner as the model sees it.

const PLANNER_MAX = 5600;
const JOBS_LISTED = 25;
const BRIEF_SHOWN = 260;
const one = (value: unknown, most: number) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > most ? `${text.slice(0, most - 1)}…` : text; };
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value);
const daysTo = (day: string, today: string) => Math.round((Date.parse(`${day.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
const dayWords = (day: string, today: string) => { const left = daysTo(day, today); return `${day.slice(0, 10)} (${left === 0 ? 'today' : left > 0 ? `in ${left}d` : `${-left}d late`})`; };

/** What one piece holds, without its name; pieces with nothing to tell apart are listed together. */
function pieceFacts(part: JobPart, stages: readonly WorkStage[], today: string): string {
  const stage = partClosed(part) ? '' : stages.find(item => item.id === part.stage)?.label ?? '';
  return [stage, part.sent ? `sent${isDay(part.sentDate) ? ` ${part.sentDate}` : ''}` : '', !part.sent && isDay(part.date) ? `due ${dayWords(part.date, today)}` : '', part.note?.trim() ? 'has brief' : '', part.files?.length ? `${part.files.length} files` : ''].filter(Boolean).join(', ') || 'nothing yet';
}
function pieceLine(job: Job, stages: readonly WorkStage[], today: string): string {
  const groups: { from: number; to: number; first: string; last: string; facts: string }[] = [];
  partsOf(job).forEach((part, index) => {
    const facts = pieceFacts(part, stages, today), last = groups.at(-1);
    if (last && last.facts === facts) { last.to = index + 1; last.last = one(part.name, 60); }
    else groups.push({ from: index + 1, to: index + 1, first: one(part.name, 60), last: one(part.name, 60), facts });
  });
  return groups.map(group => `${group.from === group.to ? `#${group.from} ${group.first}` : `#${group.from}-${group.to} ${group.first} to ${group.last}`}: ${group.facts}`).join('; ');
}

/** "ดราฟ 300 baht each after 3 included, counted on each piece (คลิป 1: 5 times, +600)" */
function chargeFacts(job: Job, extra: JobExtra): string {
  const rule = `${one(extra.name, 60)} ${extra.price} baht each${extra.free ? ` after ${extra.free} included` : ''}`;
  if (!extra.each) return `${rule}, ${extra.count} times, +${extraAmount(extra)}`;
  const counted = partsOf(job).filter(part => pieceTimes(extra, part.id)).slice(0, 30);
  return `${rule}, counted on each piece (${counted.length ? counted.map(part => `${one(part.name, 60)}: ${pieceTimes(extra, part.id)} times, +${pieceAmount(extra, part.id)}`).join(', ') : 'none counted yet'})`;
}

/** The board, the jobs in progress and the next days, short enough to go with one message. The jobs talked about come whole, briefs too. */
export function plannerBlock(user: Pick<UserRow, 'jobs' | 'settings'>, read: PlannerRead, today: string, links: LinkBook): string {
  const settings = user.settings as AppSettings | null, stages = workStagesOf(settings), names = groupNamesOf(settings);
  const all = (user.jobs ?? []) as unknown as Job[];
  const nextDay = (job: Job) => [dueDay(job), ...partsOf(job).filter(part => !part.sent).map(part => part.date)].filter(isDay).map(day => day.slice(0, 10)).sort()[0] ?? '9999';
  const jobs = all.filter(open).sort((a, b) => Number(read.jobs.includes(b)) - Number(read.jobs.includes(a)) || nextDay(a).localeCompare(nextDay(b)));
  const lines = [
    `today ${today}; statuses in order: ${stages.length ? stages.map(stage => stage.label).join(' > ') : 'none yet'}; delivered jobs stand under "${names.sent}"`,
    ...(workTemplatesOf(settings).length ? [`saved sets of งานย่อย: ${workTemplatesOf(settings).map(set => `${one(set.name, 40)} (${set.pieces.length})`).join(', ')}`] : []),
    `jobs in progress: ${jobs.length}`,
  ];
  // Cut after the links are words, and never inside one: LINK12 cut to LINK1 would be another link.
  const brief = (text: unknown) => { const full = links.hide(String(text ?? '')).replace(/\s+/g, ' ').trim(); return full.length > BRIEF_SHOWN ? `${full.slice(0, BRIEF_SHOWN).replace(/\S*$/, '')}…` : full; };
  for (const job of jobs.slice(0, JOBS_LISTED)) {
    const parts = partsOf(job), sent = parts.filter(part => part.sent).length, about = read.jobs.includes(job);
    lines.push(`- job_id ${job.id} | ${one(job.name, 90)} | client ${one(job.client, 50) || '-'} | status ${ownStageOf(job, stages)?.label ?? '-'} | deliver ${dueDay(job) ? dayWords(dueDay(job), today) : oldDelivery(job) ? `no day (went out once on ${job.postDate!.slice(0, 10)})` : 'no day'} | ${paidInFull(job) ? 'paid in full' : (job.received || 0) > 0 ? 'part paid' : 'not paid'}${job.note?.trim() ? ' | has brief' : ''}${parts.length ? ` | pieces ${sent}/${parts.length} delivered` : ''}`);
    if (about && job.note?.trim()) lines.push(`  brief: ${brief(job.note)}`);
    if (about && extrasOf(job).length) lines.push(`  extra charges, in its value already: ${extrasOf(job).map(extra => chargeFacts(job, extra)).join('; ')}`);
    if (parts.length && (about || parts.length <= 6)) lines.push(`  pieces: ${pieceLine(job, stages, today)}`);
    if (about) for (const part of parts.filter(item => item.note?.trim()).slice(0, 30)) lines.push(`  brief of ${one(part.name, 60)}: ${brief(part.note)}`);
  }
  if (jobs.length > JOBS_LISTED) lines.push(`and ${jobs.length - JOBS_LISTED} more (search_jobs)`);
  const coming = Array.from({ length: 14 }, (_, index) => new Date(Date.parse(`${today}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10))
    .map(day => daySchedule(day, jobs as never, appointmentsOf(settings), 0)).filter(day => !day.free);
  if (coming.length) lines.push('next 14 days:', ...coming.map(day => `  ${day.date}: ${[...day.appointments.map(item => `${item.time} ${one(item.title, 60)}`), ...day.deliveries.map(item => `deliver ${one(item.name, 70)}`)].join('; ')}`));
  let text = '';
  for (const line of lines) { if (text.length + line.length > PLANNER_MAX) { text += '\n(cut here; work_board, get_job and check_schedule have the rest)'; break; } text += `${text ? '\n' : ''}${line}`; }
  return text;
}
