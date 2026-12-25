import { deliveryDayOf, dueDay } from '../../../shared/deliveryDay.js';
import { partClosed } from '../../../shared/jobParts.js';
import type { AppSettings, Job, JobPart } from '../../../shared/types.js';
import { groupNamesOf, NO_STAGE, paidInFull, SENT_STAGE, stageIdOf, workStagesOf } from '../../../shared/workStages.js';
import { LINE_CARD_COLORS, lineValueRow } from './lineCards.js';

// How a job stands, on every LINE card that saves or updates it (owner, 2026-12-24, of a card that said only the job's name and what had
// changed: "ช่องของสถานะมันไม่เห็นคล้ายๆบนคอม ... 1 เลยก็คือชื่องาน 2 สถานะ 3 วันกำหนดส่ง 4 จำนวนเงิน รับเงินหรือยัง ... กูอยากให้มันเห็นแบบนี้ด้วย จะได้รู้ว่ามันอยู่ดราฟต์ 1"):
// the four columns of the computer's table, in its words (frontend calendar/WorkBoard.tsx) and the status in its own colour.

const C = LINE_CARD_COLORS;
/** The status colours as they are on the page (frontend calendar/stageTones.css, light): the fill and the words on it. Twelve in a row, a shade a row. */
export const TONE_COLORS: readonly (readonly [string, string])[] = [
  ['#FBEBB5', '#6B4A00'], ['#FFDDC6', '#8F3A0F'], ['#FBD3D0', '#932722'], ['#EBDACD', '#5E3F2A'], ['#F9D5E6', '#8C2A5C'], ['#E3E1DD', '#45423C'], ['#CBEBD8', '#145A38'], ['#CFE3FA', '#17497A'], ['#E4D7F7', '#553088'], ['#C5EAE8', '#0B5251'], ['#DDEFB7', '#384602'], ['#CCD8FE', '#283380'],
  ['#F6CF78', '#382900'], ['#FEB487', '#471E00'], ['#FEB0A8', '#4A1917'], ['#E2BFAB', '#38271D'], ['#FFABC9', '#47192C'], ['#C9C7C3', '#2C2B29'], ['#87DEA6', '#01351B'], ['#9ECCFF', '#092C4F'], ['#D5B7FF', '#33204A'], ['#79DADA', '#023333'], ['#C7E18A', '#263001'], ['#B4C5FE', '#1F2750'],
  ['#ECB40D', '#241901'], ['#FB7C05', '#2C1303'], ['#C92228', '#FFFFFF'], ['#925D3C', '#FFFFFF'], ['#C02272', '#FFFFFF'], ['#6F6B65', '#FFFFFF'], ['#05844B', '#FFFFFF'], ['#046FC7', '#FFFFFF'], ['#8845CB', '#FFFFFF'], ['#017F7F', '#FFFFFF'], ['#9EC202', '#171E02'], ['#4A5CE0', '#FFFFFF'],
  ['#513C01', '#FFFFFF'], ['#652E00', '#FFFFFF'], ['#741919', '#FFFFFF'], ['#563825', '#FFFFFF'], ['#6F1942', '#FFFFFF'], ['#413F3D', '#FFFFFF'], ['#014D29', '#FFFFFF'], ['#024077', '#FFFFFF'], ['#4E2975', '#FFFFFF'], ['#034A4A', '#FFFFFF'], ['#384601', '#FFFFFF'], ['#2B3680', '#FFFFFF'],
];
export const SENT_COLOR = ['#CBEBD8', '#145A38'] as const, PAID_COLOR = ['#17703F', '#FFFFFF'] as const;
const PLAIN_COLOR = ['#EFEDEA', '#45423C'] as const;
export const toneColor = (tone: number | undefined) => TONE_COLORS[tone ?? 5] ?? TONE_COLORS[5];

const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortDay = (key: string) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** One fact, in words; `color`: the fill and the ink of a status, `tone`: how the words are said. */
export interface JobNowFact { text: string; color?: readonly [string, string]; tone?: 'good' | 'late' | 'none' }
export interface JobNow { status: JobNowFact; due: JobNowFact; amount: string; paid: JobNowFact }
/** The account's settings, as any reader of the account has them. */
type Settings = object | null | undefined;
type JobLike = Partial<Pick<Job, 'isPosted' | 'workStage' | 'workStageSent' | 'postDate' | 'value' | 'received' | 'pending' | 'paymentStatus' | 'parts'>> & { sentBefore?: string | null; stageByHand?: boolean };

const FIELDS = ['type', 'isPosted', 'workStage', 'workStageSent', 'postDate', 'sentBefore', 'stageByHand', 'value', 'received', 'pending', 'paymentStatus'] as const;
/** Of a saved job, only what `jobNow` reads. */
export const jobFields = (record: Record<string, unknown>): Record<string, unknown> => ({ ...Object.fromEntries(FIELDS.filter(field => record[field] !== undefined).map(field => [field, record[field]])),
  ...(Array.isArray(record.parts) ? { parts: record.parts.map(part => ({ sent: part?.sent === true })) } : {}) });

/** "20 ม.ค.", and how near or late it is. */
function dayWords(key: string, late: string, today: string): JobNowFact {
  const left = late ? Math.round((Date.parse(`${late}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  const near = left === null ? '' : left < 0 ? `เลย ${-left} วัน` : left === 0 ? 'วันนี้' : left === 1 ? 'พรุ่งนี้' : '';
  return { text: [shortDay(key), near].filter(Boolean).join(' · '), ...(left !== null && left < 0 ? { tone: 'late' as const } : {}) };
}

export function jobNow(job: JobLike, account: Settings, today: string): JobNow {
  const settings = account as Pick<AppSettings, 'workStages' | 'stageNames'> | null | undefined, stages = workStagesOf(settings), names = groupNamesOf(settings), sent = job.isPosted !== false;
  const id = stageIdOf(job as Job, stages), own = stages.find(stage => stage.id === id), day = deliveryDayOf(job as Job), paid = paidInFull(job as Job);
  return {
    status: own ? { text: own.label, color: toneColor(own.tone) } : id === SENT_STAGE ? { text: names.sent, color: SENT_COLOR } : id !== NO_STAGE ? { text: names.paid, color: PAID_COLOR }
      // An account with no status of its own only tells work to do from work done.
      : stages.length ? { text: names.none, tone: 'none' } : { text: 'กำลังทำ', color: PLAIN_COLOR },
    due: sent ? { text: day ? `ส่งแล้ว ${shortDay(day)}` : 'ส่งแล้ว' } : day ? dayWords(day, dueDay(job as Job), today) : { text: 'ยังไม่กำหนด', tone: 'none' },
    amount: baht(Number(job.value) || 0),
    paid: paid ? { text: '✓ รับเงินครบ', tone: 'good' } : (job.received || 0) > 0 ? { text: `รับแล้ว ${baht(job.received || 0)}` } : { text: 'ยังไม่รับเงิน' },
  };
}

/** A งานย่อย the same way: its own status, said too when it has none (owner, 2026-12-25: "ทำให้กูไม่รู้ว่าคลิปนี้ระบุสถานะยัง"), whether it went out, and its day. */
export interface PieceNow { name: string; status: JobNowFact; sent: string; due?: JobNowFact }
export function pieceNow(part: JobPart, account: Settings, today: string): PieceNow {
  const settings = account as Pick<AppSettings, 'workStages' | 'stageNames'> | null | undefined, stages = workStagesOf(settings), own = stages.find(stage => stage.id === part.stage), closed = partClosed(part);
  return { name: part.name, status: closed ? { text: groupNamesOf(settings).sent, color: SENT_COLOR } : own ? { text: own.label, color: toneColor(own.tone) } : { text: groupNamesOf(settings).none, tone: 'none' },
    sent: part.sent ? `ส่งแล้ว${part.sentDate ? ` ${shortDay(part.sentDate)}` : ''}` : 'ยังไม่ส่ง', ...(part.date && !part.sent ? { due: dayWords(part.date, part.date, today) } : {}) };
}

/** A status as the board shows it: its word on its own colour. */
export function stagePill(text: string, [fill, ink]: readonly [string, string], size = 30) {
  return { type: 'box', layout: 'vertical', flex: 0, backgroundColor: fill, cornerRadius: '6px', paddingTop: '2px', paddingBottom: '2px', paddingStart: '8px', paddingEnd: '8px',
    contents: [{ type: 'text', text: clip(text, size), size: 'sm', color: ink, flex: 0 }] };
}
const inkOf = (fact: JobNowFact) => (fact.tone === 'good' ? C.positive : fact.tone === 'late' ? C.negative : fact.tone === 'none' ? C.muted : C.text);
/** A label and what stands beside it, a status on its colour. */
export function factRow(label: string, fact: JobNowFact): Record<string, unknown> {
  if (!fact.color) return lineValueRow(label, fact.text, { bold: fact.tone !== 'none', color: inkOf(fact) });
  return { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', alignItems: 'center', contents: [
    { type: 'text', text: label, size: 'xs', color: C.muted, flex: 0 }, { type: 'filler' }, stagePill(fact.text, fact.color, 24)] };
}
/** The four with their labels, in the table's order. */
export const jobNowFacts = (now: JobNow, status = 'สถานะ'): { label: string; fact: JobNowFact }[] =>
  [{ label: status, fact: now.status }, { label: 'กำหนดส่ง', fact: now.due }, { label: 'จำนวนเงิน', fact: { text: now.amount } }, { label: 'การรับเงิน', fact: now.paid }];
/** A piece's own lines, named like the job's. */
export const pieceNowRows = (now: PieceNow): Record<string, unknown>[] => [factRow('สถานะ', now.status), factRow('การส่งงาน', /^ส่งแล้ว/.test(now.sent) ? { text: `✓ ${now.sent}`, tone: 'good' } : { text: now.sent }),
  ...(now.due ? [factRow('กำหนดส่ง', now.due)] : [])];
/** The four, a line each. `whole`: a งานย่อย is on the card too, so the status says whose it is. */
export const jobNowRows = (now: JobNow, whole = false): Record<string, unknown>[] => jobNowFacts(now, whole ? 'สถานะของงาน' : 'สถานะ').map(({ label, fact }) => factRow(label, fact));
