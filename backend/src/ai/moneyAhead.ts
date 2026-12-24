import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import { namesADay } from '../services/jobLine.js';

// Money is received on the day it comes, never before (owner, 2026-12-24, a LINE screenshot: a job said with "รับเงินวันที่ 27" on the
// 24th was saved as received on the 27th: "กูหมายถึงว่ากูจะรับเงินวันที่ 27 ยังไม่ใช่ว่ารับเงินแล้ว"). A day still to come is the day the
// client pays. The model is told so (prompt.ts); this holds whatever it, a list or an edited card writes.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isAhead = (day: unknown, today: string): day is string => typeof day === 'string' && DAY.test(day) && day > today;
const given = (value: unknown) => value !== undefined && value !== null && value !== '';

const SENDING = /ส่ง/u;

/**
 * Whether a new job's work is sent (owner, 2026-12-24, of "บันทึกงานออกอีเวนต์ 3000 เครดิตเทอม 30 วัน" saved as unfinished: "แจ้งสถานะว่าส่งแล้ว
 * เพราะกูไม่ได้บอกว่ายังไม่ส่ง … ถ้าไม่ส่งก็ไม่ส่ง ถ้ากูไม่ได้พูดเลยหรือบอกแล้ว"): sent unless something said says otherwise. A day ahead to send
 * it, to begin it or to be reminded of it, a deposit or installments, a status or pieces of the board all say it is still to do.
 */
export function sentUnlessSaid(args: Record<string, unknown>, today: string): void {
  if (isAhead(args.delivery_date, today)) { args.delivered = false; return; }
  if (typeof args.delivered === 'boolean') return;
  const reminded = args.remind_kind === 'deliver' || ((given(args.remind_date) || given(args.remind_time)) && args.remind_kind !== 'payment' && !given(args.pay_date) && !(Number(args.credit_term_days) > 0));
  const stillToDo = isAhead(args.start_date, today) || args.payment_status === 'partial' || (Array.isArray(args.installments) && args.installments.length > 0)
    || given(args.work_status) || (Array.isArray(args.pieces) && args.pieces.length > 0) || reminded;
  args.delivered = args.payment_status === 'paid' || !stillToDo;
}

/** Set on a job whose message named no pay day and no credit: its money has no day yet, rather than the day it was sent. */
export const PAY_DAY_UNSAID = 'pay_day_unsaid';
export const payDayUnsaid = (args: Record<string, unknown>): boolean => args[PAY_DAY_UNSAID] === true && !given(args.pay_date) && !(Number(args.credit_term_days) > 0);

/**
 * A new job's arguments (propose_add_job) with money dated ahead put right, in place: paid on a day ahead is unpaid with that
 * pay day; a deposit ahead is the first of two parts, still to come; an installment ticked ahead is due that day. That day is
 * the money's, not a day to send the work, unless sending is spoken of. A reminder on it is about the money.
 * `rest`: the second part of such a deposit has no day of its own yet.
 */
export function moneyStillToCome(args: Record<string, unknown>, today: string, said?: string): { day: string | null; rest: boolean } {
  let day: string | null = null;
  let rest = false;
  if (Array.isArray(args.installments) && args.installments.length > 0) {
    args.installments = args.installments.map((row: Record<string, unknown>) => {
      if (!row || row.paid !== true || !isAhead(row.paid_date, today)) return row;
      day = day ?? (row.paid_date as string);
      return { ...(given(row.amount) ? { amount: row.amount } : {}), due_date: row.paid_date };
    });
  } else if (args.payment_status === 'paid') {
    day = isAhead(args.paid_date, today) ? args.paid_date : !given(args.paid_date) && isAhead(args.pay_date, today) ? args.pay_date : null;
    if (day) { args.payment_status = 'unpaid'; args.pay_date = day; delete args.paid_date; delete args.received_amount; }
  } else if (args.payment_status === 'partial' && isAhead(args.paid_date, today) && Number(args.received_amount) > 0) {
    day = args.paid_date;
    const later = isAhead(args.pay_date, day) ? args.pay_date : null;
    args.installments = [{ amount: Number(args.received_amount), due_date: day }, later ? { due_date: later } : {}];
    rest = !later;
    for (const field of ['payment_status', 'received_amount', 'paid_date', 'pay_date', 'credit_term_days']) delete args[field];
  }
  if (day && args.type === OTHER_INCOME_TYPE) Object.assign(args, { delivered: true, delivery_date: today }); // no work to finish
  else if (day && args.delivery_date === day && said !== undefined && !SENDING.test(said)) delete args.delivery_date;
  const due = day ?? (args.payment_status === 'unpaid' && isAhead(args.pay_date, today) ? args.pay_date : null);
  if (due && !isAhead(args.delivery_date, today)) {
    if (given(args.remind_time) && !given(args.remind_date)) args.remind_date = due;
    if (args.remind_date === due && !given(args.remind_kind) && !given(args.remind_note)) args.remind_kind = 'payment';
  }
  return { day, rest };
}

const LATER = /พรุ่งนี้|มะรืน|(?:เดือน|อาทิตย์|สัปดาห์|ปี)หน้า|จะ(?:ได้|มา)?\s*(?:โอน|จ่าย|ชำระ|เข้า|ได้|รับ|ให้)/u;
/** Words of money with a day in them, or money that will come: not received now, so never a payment a rule records today. */
export const notReceivedNow = (text: string) => LATER.test(text) || /วันที่\s*\d/u.test(text) || namesADay(text);

const PAY_DAY = /(?:รับเงิน|ได้เงิน|เงินเข้า|เข้า|โอน(?:มา)?|จ่าย|ชำระ)\s*วันที่\s*(\d{1,2})(?!\d)/u;
/** A line of money in whose day is still to come: the day read from it, or "ได้เงินวันที่ 30" said on the 24th. */
export function incomeStillToCome(text: string, date: string | null, today: string): boolean {
  const day = PAY_DAY.exec(text);
  return LATER.test(text) || isAhead(date, today) || Boolean(day && Number(day[1]) > Number(today.slice(8)));
}
