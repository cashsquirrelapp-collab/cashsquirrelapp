import { costUsd } from '../ai/cost.js';
import { geminiProvider } from '../ai/providers/gemini.js';
import type { Provider } from '../ai/types.js';
import { maskPersonalText } from '../../../shared/privacyMask.js';
import { plainReminderLine, type ReminderWordsJob } from '../../../shared/jobReminderWords.js';
import { REENGAGE_FORBIDDEN, REENGAGE_MODEL } from './reengageWriter.js';

// เลขา's reminder = the plain line, exactly what it was set for (shared/jobReminderWords.ts plainReminderLine), then a short
// friendly joke that fits it (owner, 2026-12-11: "ถึงเวลาทิ้งขยะแล้วนะครับ ... ต้องสั้นๆ อย่ายาว แล้วก็เป็นกันเองกวนๆ ด้วย").
// Before, the model wrote the whole line and it came out long and off ("ถึงเวลาทำตามคำขอที่ให้เตือนงานแล้ว ... ขอให้เรนเดอร์
// ไม่มีงานค้าง"); now it writes only the joke, so what to do is always said right. One call to the cheapest model per
// account and run (every job due for them in one call), no tools, minimal thinking; about ฿0.01. Sent: the plain line
// without the money, and the job's type, masked (shared/privacyMask.ts); never the client, the amount or the person's
// name. A line the mask would change is not sent at all. Any doubt about a joke (no key, an error, too long, a number, the
// clock, a forbidden word) and that job gets the plain line alone.

export interface WriterJob extends ReminderWordsJob { type?: string; note?: string }
export const JOB_REMINDER_JOKE_MAX = 36;

const SYSTEM = `คุณคือ "เลขากระรอก" เลขาใน LINE ข้อความเตือนหลักเขียนไว้แล้ว งานของคุณ: ต่อท้ายด้วยคำแซวสั้นๆ แบบเป็นกันเอง กวนๆ ขำๆ ให้เข้ากับเรื่องที่เตือน
กฎ:
- ตอบบรรทัดละเรื่อง ขึ้นต้นด้วยเลขตามด้วย | เช่น "1| คำแซว" ไม่มีอย่างอื่น ถ้านึกไม่ออกตอบ "1| -"
- คำแซวสั้นมาก ไม่เกิน 30 ตัวอักษร วลีเดียว ห้ามพูดซ้ำข้อความหลัก ห้ามขึ้นต้นด้วย "ถึงเวลา"
- เป็นกันเองแต่สุภาพ ลงท้าย "ครับ" ได้ อีโมจิได้ไม่เกิน 1 ตัว ห้ามอีโมจิกระรอก
- ห้ามตัวเลข เวลา วันที่ ชื่อคน สถานที่ จำนวนเงิน ห้ามแต่งเรื่องที่ไม่ได้ให้มา ห้ามใช้คำว่า ทวง
- ห้ามคำหยาบ ห้ามใช้ กู มึง ห้ามพูดถึง AI โมเดล หรือชื่อบริษัทเทคโนโลยี ห้ามลิงก์
ตัวอย่าง (เรื่องที่ 1-3):
ข้อความหลัก: ถึงเวลาส่งงานตัดต่อคลิปให้ลูกค้าแล้วนะครับ → 1| เรนเดอร์ทันใช่ไหมครับ 😏
ข้อความหลัก: ถึงเวลาตามเงินค่างานถ่ายรูปแล้วนะครับ → 2| เงินไม่เดินมาเองนะครับ 😆
ข้อความหลัก: ถึงเวลาทิ้งขยะแล้วนะครับ → 3| ก่อนรถขยะจะไม่รอครับ`;

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/** What the model is told about one job; null when the job must not be sent (no time set, or a line the mask changes). */
export function writerFacts(job: WriterJob): string | null {
  if (!job.remindTime) return null;
  const line = plainReminderLine(job, false);
  if (maskPersonalText(line) !== line) return null;
  const type = oneLine(maskPersonalText(job.type ?? '')).slice(0, 40);
  return [`ข้อความหลัก: ${line}`, ...(type ? [`ประเภทงาน: ${type}`] : [])].join('\n');
}

/** The clock said in words or figures (owner, 2026-12-11: "ไม่ต้องรายงานเวลา"). */
const CLOCK_WORDS = /โมง|ทุ่ม|เที่ยงคืน|เที่ยงวัน|เที่ยงแล้ว|ตี\s*\d|นาฬิกา|นาที/;
const EMOJI = /\p{Extended_Pictographic}/gu;

/** The model's joke, or null when it must not go out: short, no figures, no clock, nothing forbidden, never the main line again. */
export function acceptReminderJoke(written: string): string | null {
  const text = oneLine(written.replace(/^["'“”\s]+|["'“”\s]+$/g, ''));
  if (!text || text === '-' || text.length > JOB_REMINDER_JOKE_MAX || /^ถึงเวลา/.test(text)) return null;
  if (/[0-9๐-๙]/.test(text) || CLOCK_WORDS.test(text) || (text.match(EMOJI) ?? []).length > 1) return null;
  if (REENGAGE_FORBIDDEN.test(text) || /กู|มึง|ทวง|\[|\n/.test(text)) return null;
  return text;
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

/** lines[i]: the plain line and its joke; null: that job gets the plain line alone. null: no call made, or it failed (every job gets the plain line). */
export interface WrittenReminders { lines: (string | null)[]; costUsd: number }

export async function writeReminderLines(jobs: WriterJob[], options: { apiKey?: string; provider?: Provider; fetchImpl?: typeof fetch }): Promise<WrittenReminders | null> {
  const facts = jobs.map(writerFacts);
  const asked = facts.flatMap((fact, index) => (fact ? [index] : []));
  if (!options.apiKey || !asked.length) return null;
  try {
    const result = await (options.provider ?? geminiProvider).run({
      apiKey: options.apiKey, model: REENGAGE_MODEL, system: SYSTEM,
      turns: [{ role: 'user', text: asked.map((index, n) => `งาน ${n + 1}\n${facts[index]}`).join('\n\n') }],
      tools: [], maxOutputTokens: 80 + 60 * asked.length, effort: 'minimal', maxSteps: 1, stallMs: 8000,
      execute: async () => ({ ok: false, error: 'no tools' }) as never, fetchImpl: options.fetchImpl,
    });
    const parsed = parseReminderLines(result.text || '', asked.length);
    const lines: (string | null)[] = jobs.map(() => null);
    asked.forEach((index, n) => {
      const joke = parsed[n] ? acceptReminderJoke(parsed[n]!) : null;
      lines[index] = joke ? `${plainReminderLine(jobs[index])} ${joke}` : null;
    });
    return { lines, costUsd: costUsd('gemini', REENGAGE_MODEL, result.usage) };
  } catch {
    return null;
  }
}
