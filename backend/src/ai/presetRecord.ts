import { guessExpenseCategory } from '../../../shared/expenseCategory.js';
import { parseLineJobRequest, parseLineQuickDraft } from '../services/lineQuickDraft.js';
import type { AssistantCard, ToolCall, ToolOutcome } from './types.js';

// One clear record typed in the app's chat ("บันทึกงานตัดต่อ 3000", "ค่ากาแฟ 60", "รายรับ สอนพิเศษ 1500 รับแล้ว"): the
// same rule reader LINE uses and เลขา's own tool, so the card is the one เลขา would make, with no model and no tokens
// (owner, 2026-12-03: "เวลาพิมพ์ขอบันทึกงาน ... รายรับรายจ่าย ... ให้มันเป็น preset ... เปลืองโทเค็นน้อยที่สุด"). What the
// message did not say is filled the LINE way (no client, no withholding, not paid yet, still being worked on); the card
// can be edited before it is confirmed. Anything the rules are unsure of goes to เลขา as before.

const todayBangkok = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const baht = (value: number) => value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

export function presetRecordCall(text: string, today = todayBangkok()): ToolCall | null {
  const said = text.trim();
  if (!said || said.includes('\n') || [...said].length > 120 || /[?？]|ไหม|มั้ย|หรือเปล่า|ยังไง|อย่างไร|เท่าไร|เท่าไหร่/.test(said)) return null;
  const read = parseLineQuickDraft(said, { today }) ?? parseLineJobRequest(said);
  if (!read) return null;
  if (read.intent === 'add_expense' && read.expenseName && Number(read.expenseAmount) > 0) {
    const category = read.expenseCategory || guessExpenseCategory(read.expenseName) || 'อื่นๆ';
    return { id: 'preset-record', name: 'propose_add_expense', args: { name: read.expenseName, amount: Number(read.expenseAmount), category, date: read.expenseDate || today } };
  }
  if (read.intent !== 'add_job' || !read.jobName || !(Number(read.jobValue) > 0)) return null;
  // Instalments need a due date for each part: เลขา asks.
  if (read.jobPaymentStatus === 'installment' || read.jobInstallmentCount) return null;
  if (read.jobPaymentStatus === 'partial' && !(Number(read.jobReceivedAmount) > 0)) return null;
  const paid = read.jobPaymentStatus === 'paid';
  const partial = read.jobPaymentStatus === 'partial';
  return { id: 'preset-record', name: 'propose_add_job', args: {
    name: read.jobName, value: Number(read.jobValue), client: read.jobClient || 'ไม่ระบุ', wht_rate: read.jobWhtRate ?? 0,
    ...(read.jobType ? { type: read.jobType } : {}),
    delivered: paid, ...(paid ? { delivery_date: today, paid_date: today } : {}),
    payment_status: paid ? 'paid' : partial ? 'partial' : 'unpaid',
    ...(partial ? { received_amount: Number(read.jobReceivedAmount), paid_date: today } : {}),
    ...(!paid ? { credit_term_days: read.jobCreditTerm ?? 0 } : {}),
    start_date: today,
  } };
}

/** The card and a one-line note, or null when the rules did not prepare it (เลขา then answers as before). */
export async function presetRecord(text: string, execute: (call: ToolCall) => Promise<ToolOutcome>, today?: string): Promise<{ text: string; card: AssistantCard } | null> {
  const call = presetRecordCall(text, today);
  if (!call) return null;
  const outcome = await execute(call).catch(() => null);
  const card = outcome?.card as AssistantCard | undefined;
  if (!card || card.kind !== 'confirm') return null;
  const args = call.args as Record<string, unknown>;
  const note = call.name === 'propose_add_expense'
    ? `เตรียมรายจ่าย “${args.name}” ${baht(Number(args.amount))} บาท ให้แล้วครับ กดยืนยันได้เลย`
    : `เตรียมงาน “${args.name}” ${baht(Number(args.value))} บาท ให้แล้วครับ กดยืนยันได้เลย`;
  return { text: `${note}\nลูกค้า วันส่งงาน หรือหัก ณ ที่จ่าย แก้ในการ์ดหรือบอกเพิ่มทีหลังได้`, card };
}
