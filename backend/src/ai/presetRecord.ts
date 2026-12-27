import { fitCategory, guessExpenseCategory } from '../../../shared/expenseCategory.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import { parseLineJobRequest, parseLineQuickDraft, parseOtherIncome } from '../services/lineQuickDraft.js';
import type { AssistantCard, ToolCall, ToolOutcome } from './types.js';
import { looselyIncludes } from '../../../shared/looseName.js';
import { notReceivedNow, PAY_DAY_UNSAID } from './moneyAhead.js';

// One clear record typed in the app's chat ("บันทึกงานตัดต่อ 3000", "ค่ากาแฟ 60", "รายรับ สอนพิเศษ 1500 รับแล้ว"): the
// same rule reader LINE uses and เลขา's own tool, so the card is the one เลขา would make, with no model and no tokens
// (owner, 2026-12-03: "เวลาพิมพ์ขอบันทึกงาน ... รายรับรายจ่าย ... ให้มันเป็น preset ... เปลืองโทเค็นน้อยที่สุด"). What the
// message did not say is filled the LINE way (no client, no withholding, not paid yet, sent: owner, 2026-12-24); the card
// can be edited before it is confirmed. Anything the rules are unsure of goes to เลขา as before.

const todayBangkok = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const baht = (value: number) => value.toLocaleString('th-TH', { maximumFractionDigits: 2 });

export function presetRecordCall(text: string, today = todayBangkok()): ToolCall | null {
  const said = text.trim();
  if (!said || said.includes('\n') || [...said].length > 120 || /[?？]|ไหม|มั้ย|หรือเปล่า|ยังไง|อย่างไร|เท่าไร|เท่าไหร่/.test(said)) return null;
  const read = parseLineQuickDraft(said, { today }) ?? parseLineJobRequest(said, today);
  if (!read) return null;
  if (read.intent === 'add_expense' && read.expenseName && Number(read.expenseAmount) > 0) {
    const category = read.expenseCategory || fitCategory(guessExpenseCategory(read.expenseName), String(read.expenseName ?? '')) || 'อื่นๆ';
    return { id: 'preset-record', name: 'propose_add_expense', args: { name: read.expenseName, amount: Number(read.expenseAmount), category, date: read.expenseDate || today } };
  }
  if (read.intent !== 'add_job' || !read.jobName || !(Number(read.jobValue) > 0)) return null;
  // Instalments need a due date for each part: เลขา asks.
  if (read.jobPaymentStatus === 'installment' || read.jobInstallmentCount) return null;
  if (read.jobPaymentStatus === 'partial' && !(Number(read.jobReceivedAmount) > 0)) return null;
  const paid = read.jobPaymentStatus === 'paid';
  const partial = read.jobPaymentStatus === 'partial';
  // Money in that is not work ("แม่โอนให้ 3000 เมื่อวาน") is dated the day it came.
  const paidOn = read.jobPaidDate || today;
  // "ส่ง 8 ม.ค.": still to be sent, even with the money in; the tool sets its reminder for that morning.
  const sendOn = read.jobDeliveryDate;
  // A deposit is work still to do; anything else is sent unless the message says it is not.
  const sent = !sendOn && (read.jobWorkStatus ? read.jobWorkStatus === 'delivered' : !partial);
  return { id: 'preset-record', name: 'propose_add_job', args: {
    name: read.jobName, value: Number(read.jobValue), client: read.jobClient || 'ไม่ระบุ', wht_rate: read.jobWhtRate ?? 0,
    ...(read.jobType ? { type: read.jobType } : {}),
    delivered: sent, ...(sendOn ? { delivery_date: sendOn } : sent ? { delivery_date: paid ? paidOn : today } : {}), ...(paid ? { paid_date: paidOn } : {}),
    payment_status: paid ? 'paid' : partial ? 'partial' : 'unpaid',
    ...(partial ? { received_amount: Number(read.jobReceivedAmount), paid_date: today } : {}),
    ...(!paid ? { credit_term_days: read.jobCreditTerm ?? 0, ...(read.jobCreditTerm === undefined ? { [PAY_DAY_UNSAID]: true } : {}) } : {}),
    start_date: paid ? paidOn : today,
  } };
}

/** The card and a one-line note, or null when the rules did not prepare it (เลขา then answers as before). */
export async function presetRecord(text: string, execute: (call: ToolCall) => Promise<ToolOutcome>, today?: string,
  /** The short guess for an expense the rules could not sort (guessCategory.ts); absent or failing leaves อื่นๆ. */
  guess?: (name: string) => Promise<string | null>): Promise<{ text: string; card: AssistantCard } | null> {
  const call = presetRecordCall(text, today);
  if (!call) return null;
  const expense = call.args as Record<string, unknown>;
  if (guess && call.name === 'propose_add_expense' && expense.category === 'อื่นๆ') {
    const picked = await guess(String(expense.name)).catch(() => null);
    if (picked) call.args = { ...expense, category: picked };
  }
  const outcome = await execute(call).catch(() => null);
  const card = outcome?.card as AssistantCard | undefined;
  if (!card || card.kind !== 'confirm') return null;
  const args = call.args as Record<string, unknown>;
  const note = call.name === 'propose_add_expense'
    ? `เตรียมรายจ่าย “${args.name}” ${baht(Number(args.amount))} บาท ให้แล้วครับ กดยืนยันได้เลย`
    : args.type === OTHER_INCOME_TYPE ? `เตรียมรายรับ “${args.name}” ${baht(Number(args.value))} บาท ให้แล้วครับ กดยืนยันได้เลย`
    : `เตรียมงาน “${args.name}” ${baht(Number(args.value))} บาท ให้แล้วครับ กดยืนยันได้เลย`;
  if (args.type === OTHER_INCOME_TYPE) return { text: `${note}\nบันทึกเป็นรายรับอื่นที่ไม่ใช่ค่างาน แก้ชื่อหรือวันที่ในการ์ดได้`, card };
  return { text: `${note}\nลูกค้า วันส่งงาน หรือหัก ณ ที่จ่าย แก้ในการ์ดหรือบอกเพิ่มทีหลังได้`, card };
}

// "ยอด 600 ลูกค้าชำระแล้วนะ", "ปล่อยจอยโอนมา 600", "งานตัดต่อรับเงินแล้ว": money from a client for a job already in the account,
// matched by rules (owner, 2026-12-03: "ทำให้มันประหยัดโทเค็นได้ไหม หรือไม่เสียโทเค็นเลย"): a name that shares a word with an
// unpaid job or its client, else the one job still owed exactly that amount. One match becomes เลขา's own payment card; a
// few matches are listed back to say which one; none (or anything unclear) goes to เลขา as before.
const PAID_WORDS = /ลูกค้า.{0,12}(?:ชำระ|จ่าย|โอน)|ชำระ(?:แล้ว|ละ|เงิน|มา|ครบ)?|โอน(?:มา|แล้ว|ละ|เข้า)|จ่าย(?:มา|แล้ว|ละ|ครบ)|ได้รับ(?:เงิน|แล้ว|ละ)?|รับเงิน|เงินเข้า|เข้าแล้ว|ได้เงิน/;
const NOT_PAYMENT = /จ่ายค่า|ซื้อ|เติม|ค่าใช้จ่าย|รายจ่าย|ไหม|มั้ย|หรือยัง|หรือเปล่า|เท่าไร|เท่าไหร่|ยังไง|[?？]/;
// A new record ("บันทึกงานออกอีเว้น 1000 บาท ชำระวันนี้") or one with a reminder asked is never money for a job already here
// (owner, 2026-12-11, a LINE screenshot: that message became ฿1,000 received on another job owed ฿1,000: "กูบอกว่าบันทึก
// งานอิเวนต์ มันดันขึ้นงาน… ทำไม แค่ยอดเหมือนกันงี้หรอ"). เลขา reads those.
const NEW_RECORD = /^(?:ช่วย|ขอ|กู|ผม|หนู|ฉัน|เรา)?\s*(?:บันทึก|เพิ่ม|จด|ลง|สร้าง)\s*(?:งาน|รายรับ|รายได้|รายการ)|งานใหม่|รับงาน|เตือน/;
// Words that say when or how, not which job: left out before the rest is read as a name.
const NOT_A_NAME = /ยอด|เงิน|แล้ว|ละ|นะ|ครับ|ค่ะ|คะ|จ้า|งาน|ลูกค้า|ทั้งหมด|ครบ|วันนี้|เมื่อวานนี้|เมื่อวาน|เมื่อกี้|เมื่อกี๊|ตะกี้|เมื่อเช้า|เช้านี้|บ่ายนี้|เย็นนี้|คืนนี้|เพิ่ง|พึ่ง|เรียบร้อย|ขอบคุณ/g;
// Short words that only join the sentence ("โอนมาให้แล้ว"): a word made of nothing else is not a name.
const FILLER_ONLY = /^(?:มา|ให้|ด้วย|เลย|หน่อย|จาก|ของ|ไป|ที่|นี้|น้า|นะ|จ้ะ|ค่ะ|ครับ)+$/;
const AMOUNT = /(?:฿\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:บาท|บ\.)?/;

/** The same person with or without what they are called by: "น้องเอ" and "เอ". */
const bareName = (name = '') => name.normalize('NFC').replace(/\s+/g, '').replace(/^(?:คุณ|พี่|น้อง|ป้า|ลุง|น้า)/, '').toLowerCase();
const samePerson = (client: string | undefined, said: string) => Boolean(bareName(client)) && bareName(client) === bareName(said);

/** The open tabs of the person who sent this money ("น้องเอโอนมา 10"); none when it is not money from a person, or they owe nothing. */
export function tabsPaidBy<T extends { client?: string; pending?: number }>(text: string, jobs: readonly T[], today = todayBangkok()): T[] {
  const giver = parseOtherIncome(text, today)?.jobClient;
  return giver ? jobs.filter(job => Number(job.pending) > 0 && samePerson(job.client, giver)) : [];
}

export interface OpenJobLike { id: string; name: string; client?: string; pending: number }
export type PaymentMatch = { call: ToolCall; job: OpenJobLike; mode: 'full' | 'partial'; amount: number } | { choices: OpenJobLike[]; amount: number } | null;

export function matchPayment(text: string, jobs: OpenJobLike[], today = todayBangkok()): PaymentMatch {
  const said = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!said || said.includes('\n') || [...said].length > 120 || !(PAID_WORDS.test(said) || /คืนเงิน/.test(said)) || NOT_PAYMENT.test(said) || NEW_RECORD.test(said)) return null;
  // "ตัดต่อ 3000 รับเงินวันที่ 27", "ลูกค้าจะโอน 3000": not received today (owner, 2026-12-24); เลขา reads the day.
  if (notReceivedNow(said)) return null;
  // "แม่โอนมา 3000" is money from family, not a client paying a job that happens to owe 3,000.
  // It is a payment when that very person has an open tab here ("น้องเอโอนมา 10", owner, 2026-12-27: a café's customers).
  const tabs = tabsPaidBy(said, jobs, today);
  if (!tabs.length && parseOtherIncome(said, today)) return null;
  const found = AMOUNT.exec(said);
  if (!found) return null;
  const amount = Number(found[1].replace(/,/g, '')) + (found[2] ? Number(`0.${found[2]}`) : 0);
  if (!(amount > 0)) return null;
  // The words left once the amount and the payment words are gone: a job's or a client's name, if any was said.
  const rest = said.replace(found[0], ' ').replace(PAID_WORDS, ' ').replace(/\d{1,2}[:.]\d{2}/g, ' ').replace(NOT_A_NAME, ' ');
  const left = rest.split(/[\s,()/]+/).filter(word => word && !FILLER_ONLY.test(word));
  const words = left.filter(word => [...word].length >= 3);
  // A name of one or two letters ("เอจ่ายแล้ว 10") is a name too: it closed another customer's tab of the same amount.
  const short = left.filter(word => /^[ก-๛a-z]{2}$/iu.test(word));
  const owed = jobs.filter(job => job.pending > 0);
  const named = tabs.length ? tabs : !words.length && short.length ? owed.filter(job => short.some(word => samePerson(job.client, word)))
    : words.length ? owed.filter(job => words.some(word => looselyIncludes(`${job.name} ${job.client ?? ''}`, word))) : [];
  // A name was said and it is none of these jobs: not one of them, whatever it owes (เลขา reads it).
  if ((words.length || short.length) && !named.length) return null;
  const exact = (list: OpenJobLike[]) => list.filter(job => Math.abs(job.pending - amount) < 0.01);
  let pool = named.length ? (exact(named).length ? exact(named) : named) : exact(owed);
  pool = pool.filter(job => amount <= job.pending + 0.01);
  if (!pool.length) return null;
  if (pool.length > 1) return { choices: pool.slice(0, 3), amount };
  const job = pool[0];
  const mode = Math.abs(job.pending - amount) < 0.01 ? 'full' as const : 'partial' as const;
  return { job, mode, amount, call: { id: 'preset-payment', name: 'propose_record_payment', args: { job_id: job.id, mode, ...(mode === 'partial' ? { amount } : {}), date: today } } };
}

/** The payment card (or the jobs to choose from) and its line, or null for เลขา. */
export async function presetPayment(text: string, jobs: OpenJobLike[], execute: (call: ToolCall) => Promise<ToolOutcome>, today?: string): Promise<{ text: string; card?: AssistantCard } | null> {
  const match = matchPayment(text, jobs, today);
  if (!match) return null;
  if ('choices' in match) {
    const list = match.choices.map(job => `• ${job.name}${job.client ? ` (${job.client})` : ''} ค้าง ${baht(job.pending)} บาท`).join('\n');
    return { text: `ยอด ${baht(match.amount)} บาท ตรงกับงานค้างรับ ${match.choices.length} งานครับ\n${list}\n\nพิมพ์อีกครั้งพร้อมชื่องาน เช่น “ยอด ${baht(match.amount)} ${match.choices[0].name.split(' ')[0]} ชำระแล้ว”` };
  }
  const outcome = await execute(match.call).catch(() => null);
  const card = outcome?.card as AssistantCard | undefined;
  if (!card || card.kind !== 'confirm') return null;
  const what = match.mode === 'full' ? `รับเงินครบ ${baht(match.amount)} บาท` : `รับเงิน ${baht(match.amount)} บาท (ยังค้าง ${baht(match.job.pending - match.amount)} บาท)`;
  return { text: `${what} งาน “${match.job.name}” เตรียมให้แล้วครับ กดยืนยันได้เลย`, card };
}
