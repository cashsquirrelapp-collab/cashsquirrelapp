import { maskPersonalText } from '../../../shared/privacyMask.js';
import { costUsd } from './cost.js';
import type { AiConfig } from './config.js';

// The short guess (owner, 2026-12-03: "พรีเซตมันจะไม่รู้ว่ามันเป็นของอะไร แต่ ... ใช้ความฉลาดในส่วนนั้น ... เป็นการคาดเดา"): when
// the rules cannot tell which category an expense belongs to ("ไปออกงานอีเวนต์ขายสินค้า"), the light model picks one from
// the account's own list, with a one-word answer and nothing else. About USD 0.0002 a guess; a failure leaves อื่นๆ and the
// card can be changed before it is confirmed. Never the whole เลขา, never Sonnet.

const SYSTEM = 'You sort one Thai bookkeeping entry into one of the given categories. Answer only with JSON {"category": "<one of the list, exactly>"}; use the last option when none fits.';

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
        generationConfig: { temperature: 0, maxOutputTokens: 40, responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { category: { type: 'STRING', enum: [...options] } }, required: ['category'] } },
      }),
    });
    const result = await response.json().catch(() => null) as any;
    const usage = result?.usageMetadata;
    const spent = usage ? costUsd('gemini', model, { inputTokens: Number(usage.promptTokenCount) || 0, cachedInputTokens: Number(usage.cachedContentTokenCount) || 0,
      outputTokens: Number(usage.candidatesTokenCount) || 0, thinkingTokens: Number(usage.thoughtsTokenCount) || 0 }) : 0;
    if (!response.ok) return { choice: null, costUsd: spent, model: spent ? model : null };
    const text = (result?.candidates?.[0]?.content?.parts ?? []).filter((part: any) => typeof part.text === 'string' && !part.thought).map((part: any) => part.text).join('');
    let picked: unknown = null;
    try { picked = JSON.parse(text)?.category; } catch { /* unreadable: no guess */ }
    return { choice: typeof picked === 'string' && options.includes(picked) ? picked : null, costUsd: spent, model };
  } catch {
    return { choice: null, costUsd: 0, model: null };
  }
}
