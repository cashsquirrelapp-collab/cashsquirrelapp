import { costUsd } from '../ai/cost.js';
import { isRememberable, type MemoryRow } from '../ai/memory.js';
import { geminiProvider } from '../ai/providers/gemini.js';
import type { Provider } from '../ai/types.js';

// เลขาทักก่อน, in the person's own way (owner, 2026-12-07: "น้อง AI ประมวลผลเอง ... รู้ลักษณะนิสัยเขา" and "คุมต้นทุนให้
// น้อยที่สุด"). The line is chosen and written by rules first (shared/reengage.ts, ฿0). Only when เลขา already remembers
// something about the person (the name they like, how they talk, their work: cashflow_ai_memories, kept only for people
// who chat with เลขา) does the cheapest model rewrite that one line to sound like them: one call, no tools, minimal
// thinking, at most ~120 words out; about ฿0.02 a message, once a week at most. Any doubt (no key, an error, a figure
// changed, too long, a forbidden word) and the rule-written line goes out unchanged.

export const REENGAGE_MODEL = 'gemini-3.5-flash-lite';
const PROFILE_KINDS: Record<string, string> = {
  preferred_name: 'ชื่อที่ให้เรียก', tone: 'วิธีพูดที่ชอบ', formality: 'ความเป็นกันเอง', emoji: 'อีโมจิ', role: 'อาชีพ/บทบาท', business: 'งานที่ทำ', routine: 'วิธีทำงานประจำ',
};
const MAX_PROFILE_CHARS = 400;
export const REENGAGE_MAX_CHARS = 220;

/** What เลขา remembers that helps the wording; null when there is nothing (then no model call at all). */
export function reengageProfile(rows: readonly MemoryRow[]): string | null {
  const lines: string[] = [];
  let used = 0;
  for (const row of rows) {
    const label = PROFILE_KINDS[row.kind];
    const value = String(row.value ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!label || !value || !isRememberable(value)) continue;
    const line = `- ${label}: ${value}`;
    if (used + line.length > MAX_PROFILE_CHARS) break;
    lines.push(line); used += line.length;
  }
  return lines.length ? lines.join('\n') : null;
}

const SYSTEM = `คุณคือ "เลขากระรอก" ผู้ช่วยจดเงินใน LINE ของคนทำงานอิสระ งานเดียวของคุณ: เขียนข้อความทักทายสั้น ๆ ที่ได้รับมา ใหม่ให้เข้ากับนิสัยของคนนี้
กฎ:
- ตอบเป็นข้อความที่จะส่งเท่านั้น ภาษาไทย ไม่เกิน 180 ตัวอักษร 1-2 ประโยค ไม่มีหัวข้อ ไม่มีเครื่องหมายคำพูด
- ความหมายเดิมทั้งหมด ตัวเลข จำนวนเงิน วันที่ และชื่อ ต้องเหมือนเดิมทุกตัว ห้ามเพิ่มตัวเลขหรือข้อเท็จจริงใหม่
- ใช้ชื่อที่เขาชอบให้เรียกถ้ามี โดยเรียก คุณ นำหน้าชื่อ ไม่เรียก พี่ เว้นแต่เขาขอไว้ พูดสุภาพลงท้าย "ครับ" อบอุ่นแบบเพื่อนที่เป็นเลขา
- ห้ามถามเรื่องส่วนตัว (ความรัก ครอบครัว สุขภาพ อายุ รายได้) ห้ามทำให้รู้สึกผิดที่หายไป ห้ามใส่ลิงก์
- ห้ามพูดถึง AI โมเดล หรือชื่อบริษัทเทคโนโลยี ห้ามใช้อีโมจิกระรอก อีโมจิได้ไม่เกิน 1 ตัว และใช้เฉพาะถ้าเขาชอบอีโมจิ`;

export const REENGAGE_FORBIDDEN = /🐿|https?:|www\.|แฟน|โสด|เหงา|แต่งงาน|อายุ|เงินเดือน|\bAI\b|เอไอ|Gemini|Claude|GPT|OpenAI|Google|Anthropic|โมเดล|ปัญญาประดิษฐ์/i;
const figures = (text: string) => text.match(/฿[\d,]+|\d+/g) ?? [];

/** The model's line, or null when it must not go out. */
export function acceptRewrite(base: string, written: string): string | null {
  const text = written.replace(/^["'“”\s]+|["'“”\s]+$/g, '').replace(/\n{2,}/g, '\n').trim();
  if (!text || text.length > REENGAGE_MAX_CHARS || REENGAGE_FORBIDDEN.test(text) || !/ครับ/.test(text)) return null;
  const before = figures(base); const after = figures(text);
  if (before.some(figure => !text.includes(figure))) return null;
  if (after.some(figure => !base.includes(figure))) return null;
  return text;
}

/** text null: keep the rule-written line (the call, if made, is still counted in costUsd). */
export interface RewriteResult { text: string | null; costUsd: number }

export async function rewriteReengage(base: string, profile: string, options: { apiKey?: string; provider?: Provider; fetchImpl?: typeof fetch }): Promise<RewriteResult | null> {
  if (!options.apiKey) return null;
  try {
    const result = await (options.provider ?? geminiProvider).run({
      apiKey: options.apiKey, model: REENGAGE_MODEL, system: SYSTEM,
      turns: [{ role: 'user', text: `สิ่งที่รู้เกี่ยวกับคนนี้:\n${profile}\n\nข้อความเดิม:\n${base}` }],
      tools: [], maxOutputTokens: 200, effort: 'minimal', maxSteps: 1, stallMs: 8000,
      execute: async () => ({ ok: false, error: 'no tools' }) as never, fetchImpl: options.fetchImpl,
    });
    const cost = costUsd('gemini', REENGAGE_MODEL, result.usage);
    return { text: acceptRewrite(base, result.text || ''), costUsd: cost };
  } catch {
    return null;
  }
}
