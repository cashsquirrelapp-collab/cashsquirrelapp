import { fitCategory, guessExpenseCategory } from '../../../shared/expenseCategory.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import { validateChanges } from '../../../shared/validation.js';
import { roundMoney, whtAmountFor } from '../../../shared/wht.js';
import type { ClassifyResult, ExpenseDraft, JobDraft } from './lineAssistant.js';
import { AMOUNT_WORD, COMPANY, LINE_MONEY, PERSON, normalizeLineText, readMoney, splitClientWork } from './lineDocumentDraft.js';
import { jobWords, namesADay, namesATime, takeDelivery, workTypeOf } from './jobLine.js';
import { everydayName, parseThaiDate } from './lineJobQuestions.js';

export interface LineQuickDraftContext {
  // The caller supplies only drafts that have passed its existing expiry/access checks.
  pendingJob?: JobDraft;
  pendingExpense?: ExpenseDraft;
  /** Today in Bangkok (YYYY-MM-DD), for a day said in the message; the clock when not given. */
  today?: string;
}
export type LineQuickDraftResult = ClassifyResult & { freshDraft: boolean };

const MONEY = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
// An expense in everyday words (owner, 2026-10-30: "ทั้งหมดเลยที่เป็นคำสั่งให้เพิ่ม ต้องเพิ่มการ์ดมา"): บันทึก / เพิ่ม / จด /
// ลง / มี + รายจ่าย or ค่าใช้จ่าย, or จ่าย…; "ซื้อ…" and "เสียค่า…" only with an amount. The bare request is the empty card.
const expensePrefix = /^(?:(?:ช่วย|รบกวน|ขอ)\s*)?(?:(?:(?:บันทึก|เพิ่ม|จด|ลง|มี)\s*)?(?:รายจ่าย|ค่าใช้จ่าย)(?:ใหม่)?|จ่าย)\s*/;
const boughtPrefix = /^(?:(?:ช่วย|รบกวน|ขอ)\s*)?(?:(?:บันทึก|จด|ลง)\s*)?(?:เสีย(?=ค่า)|(?=ซื้อ))/;
const REQUEST_FILLER = /^(?:ให้\s*)?(?:หน่อย|ด้วย|ที|นะ|ครับ|ค่ะ|คะ)?$/;
/** "รายจ่ายเดือนนี้", "ค่าใช้จ่ายประจำ", "รายจ่ายทั้งหมด": a question or a setting, not an expense to record. */
const EXPENSE_LOOKUP = /^(?:เดือน|วันนี้|ปีนี้|ปี|สัปดาห์|อาทิตย์|ล่าสุด|ทั้งหมด|สรุป|ดู|บ้าง|ของ(?:เดือน|ปี|วัน)|ประจำ|รวม|ย้อนหลัง|เก่า|ที่ผ่านมา|แล้ว)/;
const jobPrefix = /^(?:บันทึกงาน|เพิ่มงาน|รายรับ|รายได้)\s*/;
const namedAmount = new RegExp(`^(.+?)\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?$`);
const jobAmount = new RegExp(`^(.+?)\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?\\s*(.*)$`);
const jobNamedAmount = new RegExp(`^(.+?)\\s*ยอด\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?\\s*(.*)$`);
const amountOnly = new RegExp(`^(?:ยอด\\s*)?(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?$`);
// "ค่าจ้าง 5000", "มูลค่างาน 5000" too (owner, 2026-11-13, answering เลขา's question).
const amountField = new RegExp(`^(?:ยอด|จำนวน|จำนวนเงิน|ค่าจ้าง|ค่างาน|มูลค่า(?:งาน)?|ราคา)\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?$`);
/** Words that start a command or a chat line, never the answer "งานนี้ชื่ออะไร" is asking for. */
const NOT_A_NAME = /^(?:รอรับเงิน|สรุป|งานเดือนนี้|กำลังดำเนิน|เมนู|เพิ่ม|บันทึก|สวัสดี|หวัดดี|ขอบคุณ|ยืนยัน|ยกเลิก|ช่วย|ทำ|ออก|สร้าง|ขอ|ดู|เปิด|แก้|ลบ|โอเค|ok|ได้|ครับ|ค่ะ)/i;
const depositStatus = new RegExp(`^(?:ได้รับมัดจำ|รับมัดจำ|ได้มัดจำ)\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท)?(?:แล้ว)?$`);
const unsupported = /[?？\r\n%=$€¥]|ไหม|มั้ย|หรือ|เท่าไหร่|เท่าไร|กี่|อะไร|ทำไม|อย่างไร|ยังไง|ถ้า|หาก|สมมติ|ตัวอย่าง|พรุ่งนี้|มะรืน|เมื่อวาน|เมื่อคืน|วานนี้|วันที่|สัปดาห์หน้า|อาทิตย์หน้า|เดือนหน้า|ปีหน้า|เดือนที่แล้ว|ไม่ต้อง|ไม่ใช่|ไม่เคย|อย่า|ยกเลิก|ยังไม่จ่าย|ยังไม่ได้จ่าย|ไม่ได้จ่าย|จะจ่าย|กำลังจะ|ต้องจ่าย|คืนเงิน|ขอคืน|ประมาณ|ราวๆ|เกือบ|อย่างน้อย|ไม่เกิน|มากกว่า|น้อยกว่า|คนละ|ต่อคน|เครดิต|กำหนด|ภาษี|หัก\s*ณ|ก่อนหัก|หลังหัก|ทวิ|ดอลลาร์|(?:\b(?:USD|USDT|EUR|AUD|SGD|JPY|VAT|WHT)(?=\s*\d|\b))/i;

// Suggested categories use the app's existing vocabulary. Only these exact common
// expense names can omit an intent prefix; unfamiliar bare names never imply a write type.
const categoryNames = ['ค่าอุปกรณ์/ซอฟต์แวร์', 'ค่าโฆษณา/ยิงแอด', 'ค่าเดินทาง/น้ำมัน', 'อาหาร/รับรองลูกค้า', 'จ้างงานต่อ (Outsource)', 'ภาษี/ธรรมเนียม', 'ค่าบริการ/สาธารณูปโภค', 'อื่นๆ'];
const expenseKeywords: Record<string, string> = Object.fromEntries([
  [['กาแฟ', 'ค่ากาแฟ', 'อาหาร', 'ค่าอาหาร', 'ข้าว', 'ค่าข้าว', 'ขนม', 'ค่าขนม'], 'อาหาร/รับรองลูกค้า'],
  [['เดินทาง', 'ค่าเดินทาง', 'ค่ารถ', 'แท็กซี่', 'ค่าแท็กซี่', 'รถไฟฟ้า', 'ค่ารถไฟฟ้า', 'น้ำมัน', 'ค่าน้ำมัน'], 'ค่าเดินทาง/น้ำมัน'],
  [['อุปกรณ์', 'ค่าอุปกรณ์', 'ซอฟต์แวร์', 'ค่าซอฟต์แวร์'], 'ค่าอุปกรณ์/ซอฟต์แวร์'],
  [['โฆษณา', 'ค่าโฆษณา', 'ยิงแอด', 'ค่ายิงแอด'], 'ค่าโฆษณา/ยิงแอด'],
  [['ค่าไฟ', 'ค่าน้ำ', 'ค่าเน็ต', 'ค่าอินเทอร์เน็ต', 'ค่าโทรศัพท์'], 'ค่าบริการ/สาธารณูปโภค'],
  [['จ้างงานต่อ'], 'จ้างงานต่อ (Outsource)'],
].flatMap(([names, category]) => (names as string[]).map(name => [name, category as string])));

/** Words of work, so "รีวิวร้านอาหาร 3000" or "ถ่ายเมนูกาแฟ 5000" (a job about food) is not read as spending. */
const WORK_WORDS = /ถ่าย|รีวิว|ออกแบบ|ตัดต่อ|งาน|สอน|โปรเจ|คลิป|ลูกค้า|ให้|ทำ|เขียน|แต่ง|ไลฟ์|โพสต์|ป้าย|เมนู|โลโก้|ร้าน|แบรนด์|คอนเทนต์|content|วิดีโอ|วีดีโอ|ภาพ|รูป|จ้าง|ขาย|รับ/i;

function safeName(name: string): boolean {
  return name.length > 0 && name.length <= 500 && !/[\d.,+\-−*/฿]|ไม่|ยัง|รับเงิน|มัดจำ|จะ|รวม|เหลือ|บาท|ยอด/.test(name);
}

function expenseResult(name: string, value: number | undefined, context: LineQuickDraftContext): LineQuickDraftResult | null {
  if (!safeName(name)) return null;
  // An everyday name says its category ("กะเพรา" is food, owner 2026-11-15); a name no rule knows is still asked about.
  // Everyday food is อาหาร, food for a client อาหาร/รับรองลูกค้า (fitCategory, owner 2026-12-10).
  const category = fitCategory((Object.prototype.hasOwnProperty.call(expenseKeywords, name) ? expenseKeywords[name] : undefined) ?? guessExpenseCategory(name), name) ?? undefined;
  return validated({ intent: 'add_expense', expenseName: name,
    ...(value !== undefined ? { expenseAmount: value } : {}),
    ...(category ? { expenseCategory: category } : {}), freshDraft: true }, context);
}

function amount(text: string): number | null {
  const value = Number(text.replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 && value <= 1_000_000_000_000 ? value : null;
}

function payment(text: string, value?: number): Pick<ClassifyResult, 'jobPaymentStatus' | 'jobReceivedAmount'> | null {
  if (/^(?:ยังไม่ได้รับเงิน|ยังไม่รับเงิน|ยังไม่ได้เงิน|รอรับเงิน|ยังไม่ได้)$/.test(text)) return { jobPaymentStatus: 'pending' };
  if (/^(?:รับเงินครบแล้ว|ได้รับเงินครบแล้ว|รับครบแล้ว|จ่ายครบแล้ว)$/.test(text)) return { jobPaymentStatus: 'paid' };
  const match = text.match(depositStatus);
  if (!match) return null;
  const received = amount(match[1]);
  // A deposit needs a known contract value; equality is full payment, so ask for
  // clearer wording rather than silently changing the user's stated payment type.
  return received !== null && value !== undefined && received < value
    ? { jobPaymentStatus: 'partial', jobReceivedAmount: received }
    : null;
}

function validated(result: LineQuickDraftResult, context: LineQuickDraftContext): LineQuickDraftResult | null {
  // Reuse the write boundary's field/range validation. These zero/date/id values
  // are validation scaffolding only: they never enter the returned draft or storage.
  try {
    if (result.intent === 'add_expense') {
      const previous = result.freshDraft ? undefined : context.pendingExpense;
      validateChanges([{ table: 'cashflow_expenses', id: 'line-draft-check', op: 'set', version: null, data: {
        id: 'line-draft-check', name: result.expenseName ?? previous?.name ?? '',
        amount: result.expenseAmount ?? previous?.amount ?? 0,
        category: '', date: '',
      } }]);
    } else {
      const previous = result.freshDraft ? undefined : context.pendingJob;
      const value = result.jobValue ?? previous?.value;
      const received = result.jobReceivedAmount ?? previous?.receivedAmount;
      const status = result.jobPaymentStatus ?? previous?.paymentStatus;
      if (status === 'partial' && value !== undefined && received !== undefined
        && received >= roundMoney(value - whtAmountFor(value, previous?.whtRate || 0))) return null;
      // A job's value must be above 0 (6b8e474); a card whose amount is not said yet asks for it in the form,
      // so an unknown amount is checked with a stand-in of 1. A said amount of 0 is still refused.
      validateChanges([{ table: 'cashflow_jobs', id: 'line-draft-check', op: 'set', version: null, data: {
        id: 'line-draft-check', name: result.jobName ?? previous?.name ?? '',
        value: result.jobValue ?? previous?.value ?? 1, received: 0, pending: 0,
        client: result.jobClient ?? previous?.client ?? '', type: '', status: '',
        creditTerm: previous?.creditTerm ?? 0, note: '', payDate: null,
      } }]);
    }
    return result;
  } catch { return null; }
}

/** Recognizes a small, explicit Thai command grammar without AI or side effects.
 * Null means unsupported/ambiguous, never permission to guess. The caller must
 * display a draft and require its existing explicit confirmation before writing.
 */
/**
 * "บันทึกงานตัดคลิป 3000 สถานะกำลังทำ" (owner, 2027-01-01): the statuses are the account's own, which these rules do not know; the job was named
 * "ตัดคลิป สถานะ" and stood under none. เลขา reads it.
 */
const namesAStatus = (text: string) => text.normalize('NFC').includes('สถานะ');

export function parseLineQuickDraft(input: string, context: LineQuickDraftContext = {}): LineQuickDraftResult | null {
  if (input.length > 1500 || /[\r\n]/.test(input)) return null;
  const other = parseOtherIncome(input, context.today) ?? parseDaySales(input, context.today);
  if (other) return other;
  const parsed = parseUndated(input, context);
  if (parsed) return parsed.intent === 'add_job' && parsed.freshDraft && namesAStatus(input) ? null : parsed;
  // An expense with its day before or after it: "เมื่อวาน ค่ากาแฟ 60", "ค่าแท็กซี่ 120 วันที่ 3". A bare number is never the
  // day (it is the amount).
  const today = context.today ?? new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const words = input.trim().split(/\s+/);
  for (const size of [1, 2]) {
    for (const head of [true, false]) {
      if (words.length <= size) continue;
      const phrase = (head ? words.slice(0, size) : words.slice(-size)).join(' ');
      if (!/[^\d\s]/.test(phrase)) continue;
      const day = parseThaiDate(phrase, today);
      if (!day) continue;
      const rest = parseUndated((head ? words.slice(size) : words.slice(0, -size)).join(' '), context);
      if (rest?.intent === 'add_expense' && rest.freshDraft) return { ...rest, expenseDate: day };
    }
  }
  return null;
}

function parseUndated(input: string, context: LineQuickDraftContext): LineQuickDraftResult | null {
  const text = input.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0e50))
    .trim().replace(/\s*(?:ครับ|ค่ะ|คะ)$/, '').trim();
  // An exact category selection is safe even when the category itself names tax.
  const category = /^หมวด\s*(.+)$/.exec(text)?.[1];
  if (context.pendingExpense && !context.pendingJob && category && categoryNames.includes(category)) {
    return validated({ intent: 'add_expense', expenseCategory: category, freshDraft: false }, context);
  }
  // Details typed for the job being recorded (owner, 2026-10-30: "ถ้าเขาอยากพิมพ์ลงในแชทเอง ข้อมูลในส่วนนั้นมึงก็เอาไป
  // กรอกให้เขาโดยอัตโนมัติ"): credit days, withholding, the client, a deposit. Read before the general refusals below,
  // which keep tax and credit words away from new records.
  if (context.pendingJob && !context.pendingExpense) {
    const credit = /^(?:เครดิต|เครดิตเทอม)\s*(\d{1,4})\s*วัน$/.exec(text);
    if (credit) return validated({ intent: 'add_job', jobCreditTerm: Math.min(3650, Number(credit[1])), freshDraft: false }, context);
    if (/^ไม่มีเครดิต(?:เทอม)?$/.test(text)) return validated({ intent: 'add_job', jobCreditTerm: 0, freshDraft: false }, context);
    const wht = /^หัก\s*(?:ณ\s*ที่\s*จ่าย)?\s*([1-5])\s*%$/.exec(text);
    if (wht && [1, 2, 3, 5].includes(Number(wht[1]))) return validated({ intent: 'add_job', jobWhtRate: Number(wht[1]), freshDraft: false }, context);
    if (/^ไม่(?:มี)?หัก(?:\s*ณ\s*ที่\s*จ่าย)?$/.test(text)) return validated({ intent: 'add_job', jobWhtRate: 0, freshDraft: false }, context);
    const client = /^(?:ให้|ลูกค้า(?:คือ|ชื่อ)?)\s*(.{1,200})$/.exec(text);
    if (client && !/\d/.test(client[1])) return validated({ intent: 'add_job', jobClient: client[1].trim(), freshDraft: false }, context);
    // "ยอด 6000 ยังไม่ได้รับเงิน": the amount and the payment in one line.
    const both = new RegExp(`^(?:ยอด|ราคา|มูลค่า)?\\s*(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท)?\\s+(.+)$`).exec(text);
    const bothValue = both ? amount(both[1]) : null;
    const bothStatus = both && bothValue !== null ? payment(both[2].trim(), bothValue) : null;
    if (bothValue !== null && bothStatus) return validated({ intent: 'add_job', jobValue: bothValue, ...bothStatus, freshDraft: false }, context);
    const deposit = new RegExp(`^(?:ได้|รับ)?มัดจำ(?:มา)?\\s*(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท)?(?:แล้ว)?$`).exec(text);
    const received = deposit ? amount(deposit[1]) : null;
    if (received !== null && context.pendingJob.value && received < context.pendingJob.value) {
      return validated({ intent: 'add_job', jobPaymentStatus: 'partial', jobReceivedAmount: received, freshDraft: false }, context);
    }
  }
  if (unsupported.test(text)) return null;
  if (expensePrefix.test(text)) {
    const body = text.replace(expensePrefix, '').replace(/\s*(?:ให้หน่อย|หน่อย|ด้วย)$/, '').trim();
    // "บันทึกรายจ่าย" / "เพิ่มรายจ่ายหน่อย" alone: the empty card and its form, never an expense named หน่อย.
    if (REQUEST_FILLER.test(body)) return { intent: 'add_expense', freshDraft: true };
    if (EXPENSE_LOOKUP.test(body)) return null;
    const match = body.match(namedAmount);
    if (!match) return safeName(body) ? expenseResult(body, undefined, context) : null;
    const value = amount(match[2]);
    return value === null ? null : expenseResult(match[1].trim(), value, context);
  }
  if (boughtPrefix.test(text)) {
    const match = text.replace(boughtPrefix, '').match(namedAmount);
    const value = match ? amount(match[2]) : null;
    if (match && value !== null) return expenseResult(match[1].trim(), value, context);
  }
  if (jobPrefix.test(text)) {
    const body = text.replace(jobPrefix, '').replace(/^(?:ให้\s*)?(?:หน่อย|ด้วย|ที)$/, '');
    // "บันทึกงาน" alone: the empty draft card, its form for everything (never questions).
    if (!body) return { intent: 'add_job', freshDraft: true };
    const explicitTotal = body.includes('ยอด');
    const job = body.match(explicitTotal ? jobNamedAmount : jobAmount);
    if (!job) return safeName(body) ? validated({ intent: 'add_job', jobName: body, freshDraft: true }, context) : null;
    const value = amount(job[2]);
    if (value === null || /ส่ง$/.test(job[1]) || /ยอด|[+*/฿]|บาท|\b\d+(?:[,.]\d+)*\b/.test(job[1]) || (!explicitTotal && /[\d.,\-−]/.test(job[1]))) return null;
    const parties = job[1].trim().split(/\s+ให้\s*/);
    if (parties.length > 2 || !parties[0] || (parties.length === 2 && !parties[1])) return null;
    const status = job[3] ? payment(job[3].trim(), value) : {};
    if (!status) return null;
    return validated({ intent: 'add_job', jobName: parties[0].trim(),
      ...(parties[1] ? { jobClient: parties[1].trim() } : {}), jobValue: value, ...status, freshDraft: true }, context);
  }
  const bare = text.match(namedAmount);
  if (bare && Object.prototype.hasOwnProperty.call(expenseKeywords, bare[1].trim())) {
    const value = amount(bare[2]);
    return value === null ? null : expenseResult(bare[1].trim(), value, context);
  }
  // Food and fares said bare with an amount ("กะเพรา 50 บาท", "ข้าวมันไก่ 50", "แท็กซี่ 120") are spending, never a job
  // (owner, 2026-12-06, a screenshot: "กระเพราะ 50 บาท" was chatted about, then asked "เก็บเป็นรายจ่ายไหม", then an empty
  // card). The common misspellings of กะเพรา are written the usual way.
  if (bare && !context.pendingJob) {
    const name = everydayName(bare[1].trim());
    const category = guessExpenseCategory(name);
    const value = amount(bare[2]);
    if (value !== null && (category === 'อาหาร/รับรองลูกค้า' || category === 'ค่าเดินทาง/น้ำมัน') && [...name].length <= 40 && !NOT_A_NAME.test(name) && !WORK_WORDS.test(name) && value <= 50_000) {
      return expenseResult(name, value, context);
    }
  }
  if (Object.prototype.hasOwnProperty.call(expenseKeywords, text)) return expenseResult(text, undefined, context);
  // A short answer is meaningful only with one active draft of the matching type.
  if (context.pendingJob && !context.pendingExpense) {
    const status = payment(text, context.pendingJob.value);
    if (status) return validated({ intent: 'add_job', ...status, freshDraft: false }, context);
    const field = /^(ชื่อ|ชื่องาน|ลูกค้า)\s+(.+)$/.exec(text);
    if (field && safeName(field[2])) return validated({ intent: 'add_job',
      ...(field[1] === 'ลูกค้า' ? { jobClient: field[2] } : { jobName: field[2] }), freshDraft: false }, context);
    const match = text.match(amountField) || (!context.pendingJob.value && text.match(amountOnly));
    const value = match ? amount(match[1]) : null;
    if (value !== null) return validated({ intent: 'add_job', jobValue: value, freshDraft: false }, context);
    // The answer to "งานนี้ชื่ออะไรครับ" (asked when the card has no name): a short plain name.
    if (!context.pendingJob.name && text.length <= 80 && safeName(text) && !NOT_A_NAME.test(text)) {
      return validated({ intent: 'add_job', jobName: text, freshDraft: false }, context);
    }
  }
  if (context.pendingExpense && !context.pendingJob) {
    const name = /^(?:ชื่อ|ชื่อรายการ)\s+(.+)$/.exec(text)?.[1];
    if (name && safeName(name)) return validated({ intent: 'add_expense', expenseName: name, freshDraft: false }, context);
    const match = text.match(amountField) || (!context.pendingExpense.amount && text.match(amountOnly));
    const value = match ? amount(match[1]) : null;
    if (value !== null) return validated({ intent: 'add_expense', expenseAmount: value, freshDraft: false }, context);
    // The answer to "จ่ายค่าอะไรครับ".
    if (!context.pendingExpense.name && text.length <= 80 && safeName(text) && !NOT_A_NAME.test(text)) {
      return validated({ intent: 'add_expense', expenseName: text, freshDraft: false }, context);
    }
  }
  return null;
}

// Recording a job in everyday words (owner, 2026-10-30: "เวลาบันทึกงานก็ให้การ์ดมาเหมือนกัน ... ถ้าไม่ครบ ... ไม่ต้องถาม
// ให้เขากรอกให้ครบ"): "บันทึกงาน ถ่ายรูปให้ร้านบี 8,000 เครดิต 30 วัน หัก 3%", "มีงานใหม่ ตัดต่อวิดีโอ ให้คุณบี",
// "รับงาน ออกแบบโลโก้ 5 ชิ้น ชิ้นละ 1,500 ยังไม่ได้รับเงิน". It always becomes the draft card (ยืนยันบันทึก even when
// everything is there; the form for whatever is missing), never questions. Several jobs in one message stay with เลขา, which
// can record them all. A day stays with เลขา too, unless it is plainly the day the work is sent (owner, 2026-12-23:
// "รับงานถ่ายเมนูคาเฟ่ 6,000 ส่ง 8 ม.ค." was saved at ฿8): that one is read here (jobLine.ts), with or without "รับงาน" in front,
// and becomes the same card เลขา makes, its reminder set (presetRecord.ts).
const JOB_START = /^(?:(?:ช่วย|รบกวน|ขอ)\s*)?(?:(?:บันทึก|เพิ่ม|จด|ลง)\s*(?:งาน|โปรเจกต์|โปรเจ็กต์|โปรเจค)(?:ใหม่)?|(?:มี|รับ|ได้)\s*(?:งาน|โปรเจกต์|โปรเจ็กต์|โปรเจค)(?:ใหม่)?|งานใหม่)\s*(?:ให้หน่อย|หน่อย)?\s*/u;
const SEVERAL_OR_DATED = /งานละ|กับงาน|และงาน|อีกงาน|\d+\s*งาน(?:\s|$)|พรุ่งนี้|มะรืน|เมื่อวาน|วันนี้|วันที่|สัปดาห์|อาทิตย์|เดือนหน้า|ปีหน้า|เมื่อไร|เมื่อไหร่|[?？]|ไหม|มั้ย|เท่าไร|เท่าไหร่/u;
/** With a sending day: words that change or ask about a job already here, or that a rule cannot weigh ("อัลบั้ม" is no ลบ). */
const DATED_UNSURE = /เลื่อน|แก้|เปลี่ยน|ลบ(?!ั)|ยกเลิก|เตือน|นัด|ใบ(?:เสนอ|แจ้ง|วาง|เสร็จ|กำกับ)|บิล|ถ้า|หาก|หรือ|อาจ|ประมาณ|ราวๆ|ยังไม่แน่|สมมติ|ลืม|ทวง|ไม่ต้อง|งวด|แถม/u;
const NOT_PAID_WORK = /^(?:ค่า|ซื้อ|จ่าย|โอน|เสีย|เติม|ผ่อน|ยืม|กู้|ส่ง|พัสดุ|ของ|รายจ่าย|รายรับ)/u;
/** A figure left beside the amount that reads as money too ("5,000 … 3,000"): which is which is not for a rule to say. */
const MORE_MONEY = /(?:^|\s)(?:฿\s*)?(?:\d{1,3}(?:,\d{3})+|(?!(?:25|20)\d{2}(?!\d))\d{4,})(?:\.\d{1,2})?(?=\s|$|บาท)|฿\s*\d|\d\s*บาท/u;
const JOB_FILLER = /(?:\s*(?:ให้หน่อย|หน่อย|ด้วย|นะ|น้า|จ้า|ครับ|คับ|ค่ะ|คะ))+$/u;

const NOT_SENT = /(?:ตอนนี้)?\s*(?:ยังไม่(?:ได้)?(?:ส่ง(?:งาน|มอบ)?|เสร็จ|เริ่ม(?:ทำ)?)|ยัง(?:ทำ)?ไม่เสร็จ|(?:ยัง|กำลัง)ทำ(?:อยู่)?)/u;
const SENT = /(?:ส่ง(?:งาน|ไฟล์|มอบ)?(?:ให้ลูกค้า)?(?:ไป)?|(?:ทำ)?เสร็จ|ปิดงาน)(?:เรียบร้อย)?แล้ว/u;

export function parseLineJobRequest(input: string, today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)): LineQuickDraftResult | null {
  if (input.length > 600) return null;
  const whole = normalizeLineText(input).replace(JOB_FILLER, '').trim();
  if (namesAStatus(whole)) return null;
  const sending = takeDelivery(whole, today);
  if (sending && (!sending.day || takeDelivery(sending.rest, today) || DATED_UNSURE.test(whole) || namesATime(sending.rest))) return null;
  const text = sending ? sending.rest.replace(JOB_FILLER, '').trim() : whole;
  const start = JOB_START.exec(text);
  // "ได้เงินค่าตัดต่อ 3000": money in for a job, paid. "งานตัดต่อ 3000 บาท": a job named by its work with an amount (owner,
  // 2026-11-14: it went to เลขา, which asked a numbered list); "งานเดือนนี้" and other lookups stay commands.
  const paidFor = /^(?:ได้|รับ)เงินค่า(?=\S)/u.exec(text);
  const hasAmount = new RegExp(`(?:^|\\s)(?:฿\\s*)?${LINE_MONEY}\\s*(?:บาท|\\.-)?(?:\\s|$)`, 'u').test(text);
  const bare = !start && !paidFor && hasAmount && /^งาน(?=[^\s\d])/u.test(text)
    && !/^งาน(?:เดือน|ที่|ทั้งหมด|ค้าง|รอ|ล่าสุด|วันนี้|นี้|ของ|ใน|เก่า|สรุป)/u.test(text);
  // "ถ่ายเมนูคาเฟ่ ให้คาเฟ่ริมคลอง 6,000 ส่ง 8 ม.ค.": words of work, an amount and the day it is sent.
  // Or who it is for ("อัลบั้มงานหมั้น คุณบีม 5,000 ส่ง 20 ม.ค.").
  const dated = Boolean(sending) && hasAmount && !NOT_PAID_WORK.test(text) && (WORK_WORDS.test(text) || text.split(' ').slice(1).some(word => COMPANY.test(word) || PERSON.test(word)));
  if (!start && !(paidFor && hasAmount) && !bare && !dated) return null;
  let rest = start ? text.slice(start[0].length).trim() : paidFor ? text.slice(paidFor[0].length).trim() : text.replace(/^งาน/u, '').trim();
  if (SEVERAL_OR_DATED.test(rest) || namesADay(rest)) return null;
  const said = rest;
  const result: LineQuickDraftResult = { intent: 'add_job', freshDraft: true, ...(paidFor ? { jobPaymentStatus: 'paid' as const } : {}) };
  // Payment first, so "ยังไม่ได้รับเงิน" or "มัดจำ 2,000" never becomes part of the work's name or its amount.
  const deposit = new RegExp(`(?:ได้|รับ)?มัดจำ(?:มา)?\\s*(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท)?(?:แล้ว)?`, 'u').exec(rest);
  if (deposit) { result.jobReceivedAmount = readMoney(deposit[1]) ?? undefined; rest = rest.replace(deposit[0], ' '); }
  // Whether the work went out, never part of its name; unsaid, it is sent (owner, 2026-12-24).
  const unsent = NOT_SENT.exec(rest), sent = unsent ? null : SENT.exec(rest);
  if (unsent) { result.jobWorkStatus = 'wip'; rest = rest.replace(unsent[0], ' '); }
  else if (sent) { result.jobWorkStatus = 'delivered'; rest = rest.replace(sent[0], ' '); }
  const pending = /ยังไม่(?:ได้)?(?:รับ|ได้)(?:เงิน)?|ยังไม่จ่าย|ยังไม่โอน|รอรับ(?:เงิน)?|ค้าง(?:จ่าย|รับ)(?:อยู่)?/u.exec(rest);
  const paid = /(?:ได้รับ(?:เงิน)?|รับเงิน|ได้เงิน|ลูกค้าโอน(?:มา)?|โอน(?:มา)?|จ่าย(?:มา)?)(?:ครบ)?แล้ว|รับครบแล้ว/u.exec(rest);
  if (pending) { result.jobPaymentStatus = 'pending'; rest = rest.replace(pending[0], ' '); }
  else if (paid) { result.jobPaymentStatus = 'paid'; rest = rest.replace(paid[0], ' '); }
  // Said without an amount, so the one question asked is how much (owner, 2026-12-03: saved at once, only the essential asked):
  // "รับบางส่วน", "ได้มัดจำแล้ว"; and "แบ่ง 3 งวด", whose number is never the job's value.
  const instalments = /(?:แบ่ง(?:จ่าย|ชำระ)?(?:เป็น)?\s*)?(\d{1,2})\s*งวด|แบ่ง(?:จ่าย|ชำระ)?(?:เป็น)?งวด|ผ่อน(?:จ่าย)?/u.exec(rest);
  if (!pending && !paid && result.jobReceivedAmount === undefined && instalments) {
    result.jobPaymentStatus = 'installment';
    const count = instalments[1] ? Number(instalments[1]) : 0;
    if (count >= 2 && count <= 36) result.jobInstallmentCount = count;
    rest = rest.replace(instalments[0], ' ');
  }
  const partialWords = /(?:รับ|ได้|จ่าย|โอน)(?:เงิน)?(?:มา)?บางส่วน(?:แล้ว)?|(?:ได้|รับ)?มัดจำ(?:มา)?(?:แล้ว)?/u.exec(rest);
  if (!pending && !paid && result.jobReceivedAmount === undefined && !result.jobPaymentStatus && partialWords) {
    result.jobPaymentStatus = 'partial';
    rest = rest.replace(partialWords[0], ' ');
  }
  const credit = /(?:(?:ชำระ(?:เงิน)?|จ่าย(?:เงิน)?)\s*)?(?:แบบ|เป็น)?\s*เครดิต(?:เทอม)?\s*(\d{1,4})\s*วัน/u.exec(rest);
  if (credit) { result.jobCreditTerm = Math.min(3650, Number(credit[1])); rest = rest.replace(credit[0], ' '); }
  const wht = /หัก\s*(?:ณ\s*ที่\s*จ่าย)?\s*([1-5])\s*%/u.exec(rest);
  if (wht && [1, 2, 3, 5].includes(Number(wht[1]))) { result.jobWhtRate = Number(wht[1]); rest = rest.replace(wht[0], ' '); }
  // "5 ชิ้น ชิ้นละ 1,500": the job's value is the whole, the units stay in its name.
  const each = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*([ก-๛A-Za-z]{1,12}?)\\s*(?:\\2)?\\s*ละ\\s*(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท)?`, 'u').exec(rest);
  if (each) {
    const unitPrice = readMoney(each[3]);
    if (unitPrice !== null) result.jobValue = Math.round(Number(each[1]) * unitPrice * 100) / 100;
    rest = rest.replace(each[0], ` ${each[1]} ${each[2]} `);
  } else {
    const named = new RegExp(`${AMOUNT_WORD}\\s*(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท|\\.-)?`, 'u').exec(rest);
    const plain = [...rest.matchAll(new RegExp(`(?:^|\\s)(?:฿\\s*)?(${LINE_MONEY})\\s*(?:บาท|\\.-)?(?=\\s|$)`, 'gu'))].at(-1);
    const found = named ?? plain;
    if (found) { result.jobValue = readMoney(found[1]) ?? undefined; rest = rest.replace(found[0], ' '); }
  }
  if (result.jobReceivedAmount !== undefined) {
    // A deposit is part paid only when it is less than the whole; otherwise the words are unclear: ask through the card.
    if (result.jobValue && result.jobReceivedAmount < result.jobValue) result.jobPaymentStatus = 'partial';
    else delete result.jobReceivedAmount;
  }
  if (MORE_MONEY.test(rest)) return null;
  if (sending) {
    // Without its amount เลขา asks for it, keeping the day.
    if (!result.jobValue) return null;
    const words = jobWords(said, rest.replace(/\s+/g, ' ').trim());
    if (!words.name) return null;
    return validated({ ...result, jobName: words.name.replace(/^งาน\s+/u, '').slice(0, 500), ...(words.client ? { jobClient: words.client.slice(0, 500) } : {}), jobDeliveryDate: sending.day!, ...(result.jobType || !workTypeOf(words.name) ? {} : { jobType: workTypeOf(words.name) }) }, {});
  }
  const { client, work } = splitClientWork(rest);
  if (work) result.jobName = work.replace(/^งาน\s+/u, '').slice(0, 500);
  if (client) result.jobClient = client.slice(0, 500);
  return validated(result, {});
}

// Money in that is not pay for work (owner, 2026-12-04: "บันทึกเงินแม่โอนให้ 3,000 บาทวันนี้" was refused as not a job):
// "แม่โอนให้ 3000", "ได้เงินจากพ่อ 2,000 เมื่อวาน", "พี่ให้เงินมา 500", "เพื่อนคืนเงิน 300", "ดอกเบี้ยเงินฝาก 120". It becomes a
// paid record of type รายรับอื่น, dated the day said (today when none), with no client or withholding questions. A client,
// a company or a fee ("ค่า…") in the words is pay for work, so it stays with the job rules and เลขา.
const OTHER_PREFIX = /^(?:(?:ช่วย|รบกวน|ขอ)\s*)?(?:(?:บันทึก|จด|ลง|เพิ่ม)\s*)?(?:(?:รายรับ|รายได้)(?:อื่น(?:ๆ)?)?\s*)?/u;
const OTHER_FILLER = /(?:\s*(?:ให้หน่อย|หน่อย|ด้วย|นะ|น้า|จ้า|ครับ|คับ|ค่ะ|คะ))+$/u;
const OTHER_DAY = /(วันนี้|เมื่อวานซืน|เมื่อวานนี้|เมื่อวาน|วานนี้|วันที่\s*\d{1,2}(?:\s*(?:[ก-๛]{1,9}\.?){1,2}(?:\s*\d{4})?)?)/u;
const OTHER_MONEY = new RegExp(`(?:฿\\s*)?(${MONEY})\\s*(?:บาท|\\.-)?`, 'gu');
const ME = '(?:ฉัน|เรา|หนู|ผม|กู|เค้า|ตัวเอง)?';
const WORK_GIVER = /ลูกค้า|บริษัท|บจก|หจก|จำกัด|ร้าน|แบรนด์|เอเจนซี|agency|ค่า|งาน|เงินเดือน|โบนัส|คอม(?:มิชชั่น)?|ลูกจ้าง|นายจ้าง/iu;

// A shop's takings for the day (owner, 2026-12-27, a café owner trying the app: "บันทึกรายรับในแต่ละวัน"): "วันนี้ขายได้ 3,250",
// "ยอดขายเมื่อวาน 2,900", "รายรับวันนี้ 3,250" (which became an unpaid job named วันนี้). Money already in, on the day said, with
// nothing to ask. Only these plain words with one amount; anything more is read by เลขา.
const SALES_DAY = '(วันนี้|เมื่อวานนี้|เมื่อวาน)';
const DAY_SALES = new RegExp(`^(?:(?:ช่วย|ขอ)?\\s*(?:บันทึก|จด|ลง|เพิ่ม)\\s*)?(?:${SALES_DAY}\\s*(?:ร้าน)?(?:ยอดขาย|ขาย(?:ของ)?ได้|รายรับ|รายได้)|(?:ยอดขาย|ขาย(?:ของ)?ได้|รายรับ|รายได้)(?:ของ|ประจำ)?\\s*${SALES_DAY}|(?:ยอดขาย|ขาย(?:ของ)?ได้))\\s*(?:ได้|รวม|ทั้งหมด)?\\s*(?:฿\\s*)?(${MONEY})\\s*(?:บาท|\\.-)?$`, 'u');
export function parseDaySales(input: string, today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)): LineQuickDraftResult | null {
  if (input.length > 80 || /[\r\n?？]/.test(input)) return null;
  const said = DAY_SALES.exec(normalizeLineText(input).replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0e50)).replace(OTHER_FILLER, '').trim());
  const value = said ? amount(said[3]) : null;
  if (!said || value === null) return null;
  const day = (said[1] ?? said[2] ?? '').startsWith('เมื่อวาน') ? new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : today;
  return validated({ intent: 'add_job', jobName: 'ยอดขาย', jobType: OTHER_INCOME_TYPE, jobValue: value,
    jobPaymentStatus: 'paid', jobWhtRate: 0, jobPaidDate: day, freshDraft: true }, {});
}

export function parseOtherIncome(input: string, today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)): LineQuickDraftResult | null {
  if (input.length > 200 || /[\r\n?？]|ไหม|มั้ย|หรือ|เท่าไร|เท่าไหร่|ยัง|จะ|ถ้า|หาก|ไม่/u.test(input)) return null;
  let text = normalizeLineText(input).replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0e50)).replace(OTHER_FILLER, '').trim();
  text = text.replace(OTHER_PREFIX, '').trim();
  let day = today;
  const said = OTHER_DAY.exec(text);
  if (said) {
    const parsed = parseThaiDate(said[1].replace(/\s+/g, ' '), today);
    if (!parsed || parsed > today) return null;
    day = parsed;
    text = text.replace(said[0], ' ');
  }
  const amounts = [...text.matchAll(OTHER_MONEY)];
  if (amounts.length !== 1) return null;
  const value = amount(amounts[0][1]);
  if (value === null) return null;
  const rest = text.replace(amounts[0][0], ' ').replace(/\s+/g, ' ').trim().replace(/^เงิน\s*/u, '');
  if (!rest || /\d/.test(rest)) return null;
  const giverOk = (giver: string) => giver.length > 0 && giver.length <= 40 && !WORK_GIVER.test(giver) && safeName(giver);
  let name: string | null = null;
  let client = '';
  let match: RegExpExecArray | null;
  if ((match = new RegExp(`^(.+?)\\s*โอน(?:เงิน)?(?:มา)?(?:ให้)?${ME}(?:มา)?$`, 'u').exec(rest)) && giverOk(match[1].trim())) {
    client = match[1].trim(); name = `เงินจาก${client}`;
  } else if ((match = new RegExp(`^(.+?)\\s*ให้(?:เงิน)?(?:มา)?${ME}(?:มา)?$`, 'u').exec(rest)) && giverOk(match[1].trim()) && /เงิน|มา/u.test(rest)) {
    client = match[1].trim(); name = `เงินจาก${client}`;
  } else if ((match = /^ได้(?:รับ)?เงิน(?:มา)?จาก\s*(.+)$/u.exec(rest)) && giverOk(match[1].trim())) {
    client = match[1].trim(); name = `เงินจาก${client}`;
  } else if ((match = new RegExp(`^(.+?)\\s*คืนเงิน(?:มา)?(?:ให้)?${ME}(?:มา)?$`, 'u').exec(rest)) && giverOk(match[1].trim())) {
    client = match[1].trim(); name = `เงินคืนจาก${client}`;
  } else if ((match = /^ได้(?:รับ)?เงินคืน(?:มา)?(?:จาก\s*(.+))?$/u.exec(rest)) && (!match[1] || giverOk(match[1].trim()))) {
    client = match[1]?.trim() ?? ''; name = client ? `เงินคืนจาก${client}` : 'เงินคืน';
  } else if ((match = /^(?:ได้(?:รับ)?)?(ดอกเบี้ย(?:เงินฝาก|ออมทรัพย์|ฝากประจำ)?)(?:\s*(?:จาก)?\s*(.{1,40}))?$/u.exec(rest)) && (!match[2] || safeName(match[2].trim()))) {
    name = match[1]; client = match[2]?.trim() ?? '';
  }
  if (!name) return null;
  return validated({ intent: 'add_job', jobName: name, jobClient: client, jobType: OTHER_INCOME_TYPE, jobValue: value,
    jobPaymentStatus: 'paid', jobWhtRate: 0, jobPaidDate: day, freshDraft: true }, {});
}
