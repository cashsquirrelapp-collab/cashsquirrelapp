import type { Expense } from './types.js';

// ใบรับรองแทนใบเสร็จรับเงิน (owner, 2026-12-06: "ไม่มีใบเสร็จอะก็ต้องมีใบรับรองแทนใบเสร็จ ... มีผู้เบิกจ่ายแล้วก็ผู้อนุมัติ
// ... แนบไปในการ์ดด้วยทุกอัน ... ทำยังไงก็ได้ให้มันสะดวกมากที่สุด"). A spending with no receipt (a street vendor, a
// motorbike taxi, a fare) still counts as a business cost when a substitute receipt states the date, what was paid for,
// to whom, how much, why no receipt could be had, and is signed by the one who paid (ผู้เบิกจ่าย) and the one who approved
// (ผู้อนุมัติ). The form is made from the expense, kept as a PDF with it in the vault (kind 'expense', the expense's id).
// The names of the business and both signers are remembered per account (settings.receiptSigners).
// Round 2 (owner, 2026-12-06: "ต้องทำให้เขาอัตโนมัติ ... สร้างให้ทุกเอกสาร ... แนบให้เขาเลย ... ผู้เบิกจ่ายกับผู้อนุมัติสามารถเป็น
// ชื่อเราเองได้ ... จะให้พี่วินเซ็นให้เหรอ"): every expense has its substitute receipt made by itself from the saved record (no AI,
// no typing): one person may be both payer and approver (the account's own name unless changed), the payee does not sign,
// and the page is plain black on white. Every date on it is the expense's own date, the signature dates too (owner: "วันที่มึง
// เขียนให้เขาเลย"): only the signatures are left to do by hand.

export interface ReceiptSigners {
  /** The business (or person) that paid, at the top of the form. */
  business?: string;
  /** ผู้เบิกจ่าย: the one who paid and certifies it. */
  payer?: string;
  /** ผู้อนุมัติ: the one who approved the spending. */
  approver?: string;
}

export interface SubstituteReceipt {
  business: string;
  /** Who received the money (ผู้รับเงิน), e.g. "ร้านป้าแดง ตลาดนัด". */
  payee: string;
  /** Their address or phone, if known. */
  payeeAddress: string;
  /** YYYY-MM-DD the money was paid. */
  date: string;
  /** What was paid for. */
  detail: string;
  amount: number;
  payer: string;
  approver: string;
  /** YYYY-MM-DD the form was made. */
  madeOn: string;
}

export const SUBSTITUTE_RECEIPT_TITLE = 'ใบรับรองแทนใบเสร็จรับเงิน';
export const SUBSTITUTE_RECEIPT_FILE_PREFIX = 'ใบรับรองแทนใบเสร็จ';
export const SUBSTITUTE_RECEIPT_STATEMENT = 'ข้าพเจ้าขอรับรองว่า รายจ่ายข้างต้นได้จ่ายไปเพื่อกิจการโดยแท้ แต่ไม่สามารถเรียกใบเสร็จรับเงินจากผู้รับเงินได้';
export const SIGNER_MAX = 120;

const clean = (value: unknown, max = SIGNER_MAX) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The form for one expense: its date, name (and note), amount; the business and signers as last used, else the account's
 *  own name (`ownName`: the business profile's name, the real one documents are issued under) at the top and as both payer
 *  and approver (owner, 2026-12-06: "ชื่อด้านบนก็เป็นชื่อจริง ... ถ้ามีบริษัทอยากจะเปลี่ยนก็ค่อยให้เปลี่ยน"). */
export function substituteReceiptFromExpense(expense: Pick<Expense, 'name' | 'amount' | 'date' | 'note'>, signers: ReceiptSigners | undefined, today: string, ownName = ''): SubstituteReceipt {
  const note = clean(expense.note, 200);
  const own = clean(ownName);
  const payer = clean(signers?.payer) || own;
  return {
    business: clean(signers?.business) || own,
    payee: '',
    payeeAddress: '',
    date: /^\d{4}-\d{2}-\d{2}$/.test(expense.date || '') ? expense.date : today,
    detail: note && note !== expense.name ? `${clean(expense.name, 200)} (${note})` : clean(expense.name, 200),
    amount: Math.max(0, Number(expense.amount) || 0),
    payer,
    approver: clean(signers?.approver) || payer,
    madeOn: today,
  };
}

/** What a form is still missing (the payee is optional: a motorbike taxi does not sign). */
export function substituteReceiptMissing(receipt: SubstituteReceipt): ('detail' | 'amount' | 'payer' | 'approver')[] {
  const missing: ('detail' | 'amount' | 'payer' | 'approver')[] = [];
  if (!clean(receipt.detail, 200)) missing.push('detail');
  if (!(receipt.amount > 0)) missing.push('amount');
  if (!clean(receipt.payer)) missing.push('payer');
  if (!clean(receipt.approver)) missing.push('approver');
  return missing;
}

/** The expenses a month's receipts cover: every expense with an amount, oldest first. */
export const receiptExpenses = <T extends Pick<Expense, 'amount' | 'date'>>(expenses: T[]): T[] =>
  expenses.filter(item => Number(item.amount) > 0).sort((a, b) => (a.date || '').localeCompare(b.date || ''));

/** The names to remember for next time. */
export const signersOf = (receipt: SubstituteReceipt): ReceiptSigners => ({
  business: clean(receipt.business) || undefined, payer: clean(receipt.payer) || undefined, approver: clean(receipt.approver) || undefined,
});

/** "ใบรับรองแทนใบเสร็จ-ค่าวินมอเตอร์ไซค์-2026-12-06.pdf" */
export function substituteReceiptFileName(receipt: Pick<SubstituteReceipt, 'detail' | 'date'>): string {
  const what = clean(receipt.detail, 60).replace(/[<>&"'/\\:*?|()]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return `${SUBSTITUTE_RECEIPT_FILE_PREFIX}${what ? `-${what}` : ''}-${receipt.date}.pdf`;
}

/** A file in the vault made by this form. */
export const isSubstituteReceiptFile = (fileName: string | null | undefined) => typeof fileName === 'string' && fileName.startsWith(SUBSTITUTE_RECEIPT_FILE_PREFIX);

// Round 3 (owner, 2026-12-06: "ให้มันเก็บลงคลังเอกสารด้วย แนบไปกับรายจ่าย ... อันไหนที่มันมีใบเสร็จอยู่แล้วไม่ต้องทำ"): the app keeps
// each receipt as a PDF with its expense in the vault (kind 'expense', the expense's id), by itself. An expense that already
// has a receipt is left alone: a file kept with it that is not a substitute receipt. A transfer slip kept with its expense
// counts too (owner, 2026-12-07: "มันมีใบเสร็จอยู่แล้วไม่ต้องให้ใบรับรองก็ได้ เพราะมันเปลืองพื้นที่เก็บ"); one can still be
// opened and downloaded by hand. When a receipt is attached later, the kept substitute goes. The kept file's name ends in a short mark of its contents, so an edited expense (or new signer names) gets a
// fresh one in place of the old.

type KeptFile = { id: string; kind: string; jobId: string | null; fileName: string };
type ReceiptExpense = Pick<Expense, 'id' | 'name' | 'amount' | 'date' | 'note' | 'slipRef'>;

const mark = (text: string) => {
  let hash = 2166136261;
  for (let at = 0; at < text.length; at += 1) { hash ^= text.charCodeAt(at); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36).slice(-5).padStart(5, '0');
};

/** The kept file's name: what it is, its date and a mark of everything printed on it. */
export function storedReceiptFileName(receipt: SubstituteReceipt): string {
  const base = substituteReceiptFileName(receipt).replace(/\.pdf$/, '');
  return `${base}-${mark([receipt.business, receipt.payee, receipt.payeeAddress, receipt.date, receipt.detail, receipt.amount.toFixed(2), receipt.payer, receipt.approver].join('|'))}.pdf`;
}

/** The expense already has a receipt of its own (so no substitute is needed). */
export function expenseHasReceipt(expense: Pick<Expense, 'id' | 'slipRef'>, files: KeptFile[]): boolean {
  return files.some(file => file.kind === 'expense' && file.jobId === expense.id && !isSubstituteReceiptFile(file.fileName));
}

export interface StoredReceiptPlan<E, F> {
  /** Receipts to make and keep, newest expenses first; `replace` are the expense's older kept ones. */
  make: { expense: E; receipt: SubstituteReceipt; fileName: string; replace: F[] }[];
  /** Kept substitutes no longer wanted (the expense has its own receipt now). */
  drop: F[];
}

/** What the vault should hold: one current substitute receipt for every expense since `since` that has no receipt. */
export function planStoredReceipts<E extends ReceiptExpense, F extends KeptFile>(expenses: E[], files: F[], signers: ReceiptSigners | undefined, ownName: string, since: string): StoredReceiptPlan<E, F> {
  const plan: StoredReceiptPlan<E, F> = { make: [], drop: [] };
  const sorted = [...expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  for (const expense of sorted) {
    const kept = files.filter(file => file.kind === 'expense' && file.jobId === expense.id && isSubstituteReceiptFile(file.fileName));
    if (expenseHasReceipt(expense, files)) { plan.drop.push(...kept); continue; }
    if (!(Number(expense.amount) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(expense.date || '') || expense.date < since) continue;
    const receipt = substituteReceiptFromExpense(expense, signers, expense.date, ownName);
    if (substituteReceiptMissing(receipt).length) continue;
    const fileName = storedReceiptFileName(receipt);
    // One per expense (owner, 2026-12-06: "แนบแค่อันเดียวก็พอ"): the current one stays, every other copy goes.
    const current = kept.find(file => file.fileName === fileName);
    if (current) { plan.drop.push(...kept.filter(file => file !== current)); continue; }
    plan.make.push({ expense, receipt, fileName, replace: kept });
  }
  return plan;
}

/** From the first of January last year: the year being filed and this one. */
export const storedReceiptsSince = (today: string) => `${Number(today.slice(0, 4)) - 1}-01-01`;
