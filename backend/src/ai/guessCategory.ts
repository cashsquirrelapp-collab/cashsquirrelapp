import { madeUpCategory } from '../../../shared/expenseCategory.js';
import { maskPersonalText } from '../../../shared/privacyMask.js';
import { costUsd } from './cost.js';
import type { AiConfig } from './config.js';

// The short guess (owner, 2026-12-03: "พรีเซตมันจะไม่รู้ว่ามันเป็นของอะไร แต่ ... ใช้ความฉลาดในส่วนนั้น ... เป็นการคาดเดา"): when
// the rules cannot tell which category an expense belongs to ("ไปออกงานอีเวนต์ขายสินค้า"), the light model picks one from
// the account's own list, with a one-word answer and nothing else. About USD 0.0002 a guess; a failure leaves อื่นๆ and the
// card can be changed before it is confirmed. Never the whole เลขา, never Sonnet.
// Common sense and a category of its own (owner, 2026-12-10: "ไปเที่ยวที่ประเทศจีนมามึงก็คงจะรู้แล้วว่ามันคือหมวดหมู่ท่องเที่ยว ...
// มึงสามารถสร้างหมวดหมู่ขึ้นมาได้เอง"): when nothing on the list fits but the purpose is clear, a short new name instead of อื่นๆ.

const SYSTEM = 'You sort one Thai bookkeeping entry into a category with common sense (noodles or coffee are food, a taxi or a fare is travel). '
  + 'Answer only with JSON {"category": "<one of the list, exactly>", "new": "<optional>"}. Pick the list item that fits. '
  + 'When none fits but the purpose is clear, set category to the last option and "new" to a short Thai name of 1 to 3 words for that kind of spending or work (for example ท่องเที่ยว, คอร์สเรียน, สปอนเซอร์), never a shop or person name, an amount or a date. '
  + 'When the purpose is unclear, the last option and no "new".';

export interface Guess { choice: string | null; costUsd: number; model: string | null }

export async function guessCategory(config: AiConfig, name: string, options: readonly string[], deps: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {}): Promise<Guess> {
  if (!config.geminiKey || !name.trim() || options.length < 2) return { choice: null, costUsd: 0, model: null };
  const model = /^gemini/i.test(config.actionModel) ? config.actionModel : 'gemini-3.5-flash-lite';
  try {
    const response = await (deps.fetchImpl ?? fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal: deps.signal ?? AbortSignal.timeout(Math.min(config.timeoutMs, 8_000)),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ entry: maskPersonalText(name).slice(0, 120), categories: options }) }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 60, responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { category: { type: 'STRING', enum: [...options] }, new: { type: 'STRING' } }, required: ['category'] } },
      }),
    });
    const result = await response.json().catch(() => null) as any;
    const usage = result?.usageMetadata;
    const spent = usage ? costUsd('gemini', model, { inputTokens: Number(usage.promptTokenCount) || 0, cachedInputTokens: Number(usage.cachedContentTokenCount) || 0,
      outputTokens: Number(usage.candidatesTokenCount) || 0, thinkingTokens: Number(usage.thoughtsTokenCount) || 0 }) : 0;
    if (!response.ok) return { choice: null, costUsd: spent, model: spent ? model : null };
    const text = (result?.candidates?.[0]?.content?.parts ?? []).filter((part: any) => typeof part.text === 'string' && !part.thought).map((part: any) => part.text).join('');
    let read: { category?: unknown; new?: unknown } | null = null;
    try { read = JSON.parse(text); } catch { /* unreadable: no guess */ }
    const picked = typeof read?.category === 'string' && options.includes(read.category) ? read.category : null;
    // A name of its own only in place of the last option (อื่นๆ); one the list already has is that item.
    const made = picked === options.at(-1) ? madeUpCategory(read?.new, options) : null;
    return { choice: made ?? picked, costUsd: spent, model };
  } catch {
    return { choice: null, costUsd: 0, model: null };
  }
}
