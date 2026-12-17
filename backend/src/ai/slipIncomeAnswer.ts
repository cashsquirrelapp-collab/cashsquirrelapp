import { roundMoney } from '../../../shared/wht.js';
import type { AssistantCard, ToolCall, ToolOutcome } from './types.js';

// The question after a slip of money in that matched no job to the baht (owner, 2026-12-08: "ถ้ามีเงินโอนมาแต่ไม่พบว่าเป็น
// ของโปรเจกต์ไหน ... ถามว่าบันทึกรายรับฟิลนั้นเป็นรายรับของอะไรครับ ฟิลนี้สั้นๆ"), or matched several (which job, with a tap
// each; a typed answer is new income too). What the person types back is saved by code as income already received, with
// no model and no tokens, in the app and in LINE. Kept in the account's private state for 30 minutes, one slip at a time.

export const SLIP_INCOME_KEY = 'pendingSlipIncome';
// The same as tools.ts baht (kept here: the LINE handler imports this file, and tools.ts imports the LINE handler).
const baht = (amount: number) => `฿${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const LIFETIME_MS = 30 * 60_000;

export interface SlipIncomeItem {
  /** The group of the cards to tap for this slip (choices.ts), when it has any. */
  group: string;
  amount: number;
  date: string;
  /** The payer, as a client name (title left out). */
  client: string;
  slip: Record<string, unknown>;
  /** Nothing matched to the baht: the closest job offered, as “name · client” (ค้างรับ ฿…), named in the question. */
  nearest?: string;
  /** The slip's own note: offered as the name ("ใช้ชื่อนี้ไหม"). */
  memo?: string;
  /** How many jobs were offered to tap, and whether they matched to the baht (several jobs) or only came close. */
  offered: number;
  exact: boolean;
}
export interface PendingSlipIncome { at: string; items: SlipIncomeItem[] }

export function activeSlipIncome(state: unknown, now = Date.now()): PendingSlipIncome | null {
  const value = state as PendingSlipIncome | undefined;
  if (!value || !Array.isArray(value.items) || !value.items.length) return null;
  const at = Date.parse(value.at);
  return Number.isFinite(at) && now - at >= 0 && now - at < LIFETIME_MS ? value : null;
}

/** The short question for one slip. */
export function askIncomeText(item: Pick<SlipIncomeItem, 'amount' | 'memo' | 'offered' | 'exact' | 'nearest'>): string {
  const money = baht(item.amount);
  if (item.offered >= 2 && item.exact) return `ยอด ${money} ตรงกับ ${item.offered} งาน เป็นเงินของงานไหนครับ`;
  if (item.nearest) {
    const pick = item.offered >= 2 ? 'ถ้าใช่งานนี้หรืองานอื่นด้านล่าง' : 'ถ้าใช่';
    return `เงินเข้า ${money} งานที่ยอดใกล้ที่สุดคือ ${item.nearest} ${pick} กดเลือกที่การ์ดได้เลย ถ้าไม่ใช่ พิมพ์บอกว่าเป็นรายรับของอะไรครับ`;
  }
  const near = item.offered ? ' ถ้าเป็นงานด้านล่างกดเลือกได้เลย' : '';
  const hint = item.memo ? ` ในสลิปเขียนว่า “${item.memo}” ใช้ชื่อนี้พิมพ์ ใช่ หรือพิมพ์ชื่ออื่นได้เลย` : ' พิมพ์สั้น ๆ ได้เลย เช่น ค่าตัดต่อ';
  return `เงินเข้า ${money} เป็นรายรับของอะไรครับ${near}${hint}`;
}

const SKIP = /^(?:ไม่ต้อง(?:บันทึก)?|ไม่บันทึก|ยกเลิก|ข้าม|ไม่ใช่รายรับ)(?:ครับ|ค่ะ|คะ|นะ|จ้า)?$/u;
const YES = /^(?:ใช่|ใช่เลย|ได้|ได้เลย|โอเค|ok|okay|ตามนั้น|ใช้ชื่อนี้|ชื่อนี้)(?:ครับ|ค่ะ|คะ|นะ|จ้า)?$/iu;
// A question or a request of its own is answered as it is, never saved as a name.
const NOT_A_NAME = /[?？]|ไหม|มั้ย|หรือเปล่า|อะไร|ยังไง|อย่างไร|เท่าไ|กี่|ทำไม|ที่ไหน|เมื่อไ|^(?:สรุป|ดู|ขอ|ช่วย|เปิด|ลบ|แก้|ยืนยัน|ส่ง|ตั้ง|เพิ่ม|บันทึกรายจ่าย|รายงาน|เมนู|แพ็กเกจ|สวัสดี|หวัดดี|ขอบคุณ|ทำ|ออก|จ่าย)/iu;
const FILLER = /^(?:บันทึก(?:เป็น)?|เป็น|คือ|รายรับ(?:ของ|จาก)?|เงิน(?:ของ|จาก)?|ของ)\s*/u;
const POLITE = /\s*(?:ครับ|ค่ะ|คะ|นะ|จ้า|จ้ะ)+$/u;

/** What a reply to the question means: a name for the income, the slip's note accepted, skip, or not an answer. */
export function incomeAnswer(input: string, item: Pick<SlipIncomeItem, 'amount' | 'memo'>): { name: string } | { skip: true } | null {
  const text = input.trim();
  if (!text || [...text].length > 60 || /[\r\n]/.test(text)) return null;
  if (SKIP.test(text)) return { skip: true };
  if (YES.test(text)) return item.memo ? { name: item.memo.slice(0, 120) } : null;
  if (NOT_A_NAME.test(text)) return null;
  // A number that is not this slip's amount is another record ("ค่ากาแฟ 60"), not the name of this one.
  const numbers = [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(match => Number(match[0].replace(/,/g, '')));
  if (numbers.some(value => value >= 10 && Math.abs(value - roundMoney(item.amount)) > 1)) return null;
  const name = text.replace(/\s*(?:฿\s*)?\d[\d,]*(?:\.\d+)?\s*(?:บาท|฿)?\s*$/u, '').replace(FILLER, '').replace(POLITE, '').trim();
  return [...name].length >= 2 ? { name: name.slice(0, 120) } : null;
}

export interface SlipIncomeAnswerDeps {
  execute: (call: ToolCall) => Promise<ToolOutcome>;
  confirm: (proposalId: string) => Promise<{ path?: string }>;
  /** Withdraws the slip's cards still waiting, except the one given. */
  cancelGroup: (group: string, exceptId: string) => Promise<unknown>;
  /** A job of this slip was already tapped: the question is over. */
  taken: (group: string) => Promise<boolean>;
}
export interface SlipIncomeAnswered { text: string; cards: AssistantCard[]; state: PendingSlipIncome | null; savedId?: string }

/**
 * The reply typed to the question waiting. Null when it is not an answer (the question is dropped and the message is
 * answered as it is) or when the slip was already settled by a tap.
 */
export async function answerSlipIncome(state: PendingSlipIncome, input: string, deps: SlipIncomeAnswerDeps): Promise<SlipIncomeAnswered | null> {
  const items = [...state.items];
  while (items.length && await deps.taken(items[0].group).catch(() => false)) items.shift();
  const item = items[0];
  if (!item) return null;
  const answer = incomeAnswer(input, item);
  if (!answer) return null;
  const rest = items.slice(1);
  const next = rest.length ? { ...state, items: rest } : null;
  const then = rest.length ? `\n\n${askIncomeText(rest[0])}` : '';
  if ('skip' in answer) {
    await deps.cancelGroup(item.group, '').catch(() => undefined);
    return { text: `ไม่บันทึกสลิป ${baht(item.amount)} นี้ครับ${then}`, cards: [], state: next };
  }
  const outcome = await deps.execute({ id: 'slip-in-named', name: 'propose_add_job', args: {
    name: answer.name, value: item.amount, client: item.client || 'ไม่ระบุ', delivered: true, delivery_date: item.date,
    payment_status: 'paid', paid_date: item.date, wht_rate: 0, slip: item.slip,
  } });
  const card = outcome.card as AssistantCard | undefined;
  if (card?.kind !== 'confirm') return null;
  const applied = await deps.confirm(card.id);
  await deps.cancelGroup(item.group, card.id).catch(() => undefined);
  return {
    text: `บันทึกรายรับ “${answer.name}” ${baht(item.amount)} แล้วครับ${then}`,
    cards: [{ ...card, status: 'applied', ...(applied.path ? { path: applied.path } : {}) }],
    state: next, savedId: card.id,
  };
}
