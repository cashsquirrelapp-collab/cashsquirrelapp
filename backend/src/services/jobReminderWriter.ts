import { costUsd } from '../ai/cost.js';
import { geminiProvider } from '../ai/providers/gemini.js';
import type { Provider } from '../ai/types.js';
import { maskPersonalText } from '../../../shared/privacyMask.js';
import { reminderNoteWords, type ReminderWordsJob } from '../../../shared/jobReminderWords.js';
import { reminderKindOf } from '../../../shared/jobReminders.js';
import { REENGAGE_FORBIDDEN, REENGAGE_MODEL } from './reengageWriter.js';

// เลขา writes the reminder in its own words (owner, 2026-12-11: "ต้องตอบเป็นธรรมชาติสิ ... 6 โมงแล้วนะครับ อย่าลืมส่งงาน
// โปรเจกต์ A นะครับ แล้วก็เล่นมุกกับหยอดอะไรไปก็ว่ากันไปตามเนื้องาน ... ไปพิชชิ่งที่ต่างประเทศ ... ขอให้เที่ยวให้สนุกด้วยนะครับ").
// One call to the cheapest model per account and run (every job due for them in one call), no tools, minimal thinking;
// about ฿0.02. Sent: the job's name, its type, whether it is delivered, what the reminder is about
// (ส่งงาน / ตามเงิน / the person's own words), and its note,
// each masked (shared/privacyMask.ts); never the client, the amount or the person's name. A job whose name the mask would
// change is not sent at all. Any doubt about a line (no key, an error, too long, the job's name missing, a number that was
// not given, a forbidden word) and that job gets shared/jobReminderWords.ts's plain line instead.

export interface WriterJob extends ReminderWordsJob { type?: string; note?: string }
export const JOB_REMINDER_LINE_MAX = 200;
const MAX_NAME = 80;
const MAX_NOTE = 120;

const SYSTEM = `คุณคือ "เลขากระรอก" เลขาใน LINE ของคนทำงานอิสระ งานเดียวของคุณ: เขียนข้อความเตือนงานที่เขาตั้งเวลาไว้ ให้เหมือนเลขาตัวจริงทักมาเตือนตอนถึงเวลา
กฎ:
- ตอบบรรทัดละงาน ขึ้นต้นด้วยเลขงานตามด้วย | เช่น "1| ข้อความ" ไม่มีอย่างอื่น
- งานละ 1-2 ประโยค ไม่เกิน 150 ตัวอักษร ภาษาไทยพูดเป็นธรรมชาติ สุภาพ ลงท้ายด้วย "ครับ" ไม่มีหัวข้อ ไม่มีรายการ
- ห้ามบอกเวลา ชั่วโมง นาที หรือวันที่ (ข้อความส่งตรงเวลาที่เขาตั้งไว้อยู่แล้ว) ขึ้นต้นด้วย "ถึงเวลา…แล้วนะครับ" บอกว่าถึงเวลาทำอะไร ใส่ชื่องานตรงตามที่ให้มาทุกตัวอักษร ในเครื่องหมาย “ ”
- ทำตาม "เรื่องที่ให้เตือน": ส่งงาน = ถึงเวลาส่งงานให้ลูกค้าแล้ว; ตามเงินจากลูกค้า = ถึงเวลาที่ลูกค้าต้องชำระค่างานแล้ว (ไม่ต้องบอกยอด); เรื่องอื่น = ถึงเวลาทำตามคำที่เขาเขียนไว้ตรงตัว ถ้าไม่มีคำ บอกว่าถึงเวลาที่ให้เตือนงานนี้แล้ว อ่านจากชื่องานว่าต้องทำอะไร เช่น เดินทาง ประชุม ถ่ายงาน
- หยอดมุกเบาๆ หรืออวยพรสั้นๆ ให้เข้ากับเนื้องาน เช่น เดินทางไปคุยงานต่างประเทศ: ขอให้เดินทางปลอดภัย เที่ยวให้สนุก งานตัดต่อ: ขอให้เรนเดอร์ไม่ค้าง งานถ่าย: ขอให้แสงสวย ถ้าไม่แน่ใจไม่ต้องมีมุก
- ห้ามแต่งข้อเท็จจริงที่ไม่ได้ให้มา (ชื่อคน สถานที่ จำนวนเงิน วันที่) ห้ามใส่ตัวเลขอื่นนอกจากที่อยู่ในข้อมูล
- ห้ามคำหยาบ ห้ามใช้ กู มึง ห้ามพูดถึง AI โมเดล หรือชื่อบริษัทเทคโนโลยี ห้ามลิงก์ อีโมจิได้ไม่เกิน 1 ตัว ห้ามอีโมจิกระรอก
ตัวอย่าง:
1| ถึงเวลาส่งงาน “โปรเจกต์ A” ให้ลูกค้าแล้วนะครับ ส่งเสร็จแล้วพักสายตาหน่อยนะครับ
2| ถึงเวลาเดินทางไปคุยงาน “พิชชิ่งงานที่ต่างประเทศ” แล้วนะครับ ขอให้เดินทางปลอดภัย เที่ยวให้สนุกด้วยนะครับ`;

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/** What the model is told about one job; null when the job must not be sent (no name, a long one, or one the mask changes). */
export function writerFacts(job: WriterJob): string | null {
  const name = oneLine(job.name ?? '');
  if (!name || name.length > MAX_NAME || maskPersonalText(name) !== name || !job.remindTime) return null;
  const status = job.isPosted === true ? 'ส่งงานแล้ว' : 'ยังไม่ส่ง';
  const type = oneLine(maskPersonalText(job.type ?? '')).slice(0, 40);
  const note = clip(oneLine(maskPersonalText(job.note ?? '')), MAX_NOTE);
  const kind = reminderKindOf(job);
  const said = kind === 'other' ? oneLine(maskPersonalText(reminderNoteWords(job.remindNote))) : '';
  const about = kind === 'deliver' ? 'ส่งงาน' : kind === 'payment' ? 'ตามเงินจากลูกค้า' : said ? `เรื่องอื่น: ${said}` : 'เรื่องอื่น';
  return [`ชื่องาน: ${name}`, `เรื่องที่ให้เตือน: ${about}`, ...(type ? [`ประเภทงาน: ${type}`] : []), `สถานะ: ${status}`, ...(note ? [`โน้ต: ${note}`] : [])].join('\n');
}

/** The person's own reminder words, for 'other'. */
const ownWords = (job: WriterJob) => (reminderKindOf(job) === 'other' ? reminderNoteWords(job.remindNote) : '');

/** The numbers a line may carry: those of the name and the person's own reminder words; nothing of the time, the note or a date. */
function allowedFigures(job: WriterJob): Set<string> {
  return new Set(`${job.name ?? ''} ${ownWords(job)}`.match(/\d+/g) ?? []);
}

/** The clock said in words or figures (owner, 2026-12-11: "ไม่ต้องรายงานเวลา"). */
const CLOCK_WORDS = /\d{1,2}\s*[:.]\s*\d{2}|โมง|ทุ่ม|เที่ยงคืน|เที่ยงวัน|เที่ยงแล้ว|ตี\s*\d|นาฬิกา/;

/** The model's line for a job, or null when it must not go out. */
export function acceptReminderLine(written: string, job: WriterJob): string | null {
  const text = oneLine(written.replace(/^["'\s]+|["'\s]+$/g, ''));
  const name = oneLine(job.name ?? '');
  if (!text || !name || text.length > JOB_REMINDER_LINE_MAX || !/ครับ/.test(text) || !text.includes(name)) return null;
  if (REENGAGE_FORBIDDEN.test(text) || /กู|มึง|\[/.test(text)) return null;
  // The job's name and the person's own words may say a time ("ประชุม 10 โมง"); the rest may not.
  const rest = [name, ownWords(job)].filter(Boolean).reduce((left, given) => left.split(given).join(' '), text);
  if (CLOCK_WORDS.test(rest)) return null;
  const allowed = allowedFigures(job);
  return (text.match(/\d+/g) ?? []).every(figure => allowed.has(figure)) ? text : null;
}

/** "1| ...", one per line, in order; a single job may come back without its number. */
export function parseReminderLines(text: string, count: number): (string | null)[] {
  const out: (string | null)[] = Array.from({ length: count }, () => null);
  for (const line of text.split('\n')) {
    const match = /^\s*(?:งาน\s*)?(\d{1,2})\s*[|)]\s*(.+)$/.exec(line);
    if (!match) continue;
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < count && out[index] === null) out[index] = match[2].trim();
  }
  if (count === 1 && out[0] === null && text.trim() && !text.trim().includes('\n')) out[0] = text.trim();
  return out;
}

/** lines[i] null: that job gets the plain line. null: no call made, or it failed (every job gets the plain line). */
export interface WrittenReminders { lines: (string | null)[]; costUsd: number }

export async function writeReminderLines(jobs: WriterJob[], options: { apiKey?: string; provider?: Provider; fetchImpl?: typeof fetch }): Promise<WrittenReminders | null> {
  const facts = jobs.map(writerFacts);
  const asked = facts.flatMap((fact, index) => (fact ? [index] : []));
  if (!options.apiKey || !asked.length) return null;
  try {
    const result = await (options.provider ?? geminiProvider).run({
      apiKey: options.apiKey, model: REENGAGE_MODEL, system: SYSTEM,
      turns: [{ role: 'user', text: asked.map((index, n) => `งาน ${n + 1}\n${facts[index]}`).join('\n\n') }],
      tools: [], maxOutputTokens: 120 + 160 * asked.length, effort: 'minimal', maxSteps: 1, stallMs: 8000,
      execute: async () => ({ ok: false, error: 'no tools' }) as never, fetchImpl: options.fetchImpl,
    });
    const parsed = parseReminderLines(result.text || '', asked.length);
    const lines: (string | null)[] = jobs.map(() => null);
    asked.forEach((index, n) => { const line = parsed[n]; lines[index] = line ? acceptReminderLine(line, jobs[index]) : null; });
    return { lines, costUsd: costUsd('gemini', REENGAGE_MODEL, result.usage) };
  } catch {
    return null;
  }
}
