import type { Expense } from '../../../shared/types.js';
import {
  SUBSTITUTE_RECEIPT_STATEMENT, SUBSTITUTE_RECEIPT_TITLE, substituteReceiptFromExpense, type ReceiptSigners,
} from '../../../shared/substituteReceipt.js';
import { thaiBahtText } from '../../../shared/thaiBahtText.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { LineMessage } from './line.js';
import { lineReceiptLink } from './lineCards.js';

// The substitute receipt in LINE, beside the saved expense's card (owner, 2026-12-06: "แนบลงการ์ดในไลน์ให้ด้วย"): the same
// form the app keeps in the vault (shared/substituteReceipt.ts), drawn as a plain white paper card, black on white like the
// PDF, with ดาวน์โหลด PDF opening it in the app. An expense with a receipt of its own (a bill picture, not a transfer slip)
// gets none, as in the app. Made from the saved record: no AI.

export interface ReceiptNames { signers?: ReceiptSigners; ownName?: string }

type ReceiptExpense = Pick<Expense, 'id' | 'name' | 'amount' | 'date' | 'note'>;

const INK = '#000000';
const SOFT = '#333333';
const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const longDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  return match ? `${Number(match[3])} ${THAI_MONTHS[Number(match[2]) - 1] ?? ''} ${Number(match[1]) + 543}` : value;
};
const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The names on the receipt: those set in the app, else the account's own name as payer and approver. */
export async function receiptNamesFor(user: { user_id: string; settings?: unknown }): Promise<ReceiptNames> {
  const signers = (user.settings as { receiptSigners?: ReceiptSigners } | undefined)?.receiptSigners;
  if (signers?.payer) return { signers };
  try {
    const { data } = await getSupabaseAdmin().from('cashflow_profiles').select('display_name').eq('user_id', user.user_id).maybeSingle();
    return { signers, ownName: String((data as { display_name?: unknown } | null)?.display_name ?? '').trim() };
  } catch { return { signers }; }
}

const row = (label: string, value: string, opts: { bold?: boolean } = {}) => ({
  type: 'box', layout: 'baseline', spacing: 'md', margin: 'sm', contents: [
    { type: 'text', text: label, size: 'xs', color: SOFT, flex: 3 },
    { type: 'text', text: value || '-', size: 'xs', color: INK, flex: 7, wrap: true, weight: opts.bold ? 'bold' : 'regular' },
  ],
});
const sign = (role: string, name: string, date: string) => ({
  type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', contents: [
    { type: 'text', text: '..................', size: 'xs', color: INK, align: 'center' },
    { type: 'text', text: `(${name || ' '})`, size: 'xxs', color: INK, align: 'center', wrap: true },
    { type: 'text', text: role, size: 'xxs', color: INK, align: 'center', weight: 'bold' },
    { type: 'text', text: `วันที่ ${date}`, size: 'xxs', color: SOFT, align: 'center', wrap: true },
  ],
});

/** The receipt as a Flex bubble, or null when it cannot be signed for (no name anywhere). */
export function lineReceiptBubble(expense: ReceiptExpense, names: ReceiptNames | undefined): Record<string, unknown> | null {
  const receipt = substituteReceiptFromExpense(expense, names?.signers, expense.date, names?.ownName ?? '');
  if (!receipt.payer || !(receipt.amount > 0)) return null;
  const date = longDate(receipt.date);
  const link = lineReceiptLink(expense.id);
  return {
    type: 'bubble', size: 'mega',
    body: { type: 'box', layout: 'vertical', paddingAll: '14px', backgroundColor: '#FFFFFF', contents: [
      { type: 'box', layout: 'vertical', borderWidth: '1px', borderColor: INK, cornerRadius: '0px', paddingAll: '14px', contents: [
        { type: 'text', text: SUBSTITUTE_RECEIPT_TITLE, size: 'md', weight: 'bold', color: INK, align: 'center', wrap: true },
        { type: 'text', text: 'ใช้เป็นหลักฐานรายจ่าย กรณีไม่สามารถเรียกใบเสร็จรับเงินได้', size: 'xxs', color: SOFT, align: 'center', wrap: true, margin: 'xs' },
        { type: 'separator', margin: 'md', color: INK },
        ...(receipt.business ? [row('ผู้จ่ายเงิน', receipt.business)] : []),
        row('วันที่', date),
        row('รายการ', receipt.detail),
        row('ผู้รับเงิน', receipt.payee || '-'),
        row('จำนวนเงิน', `${money(receipt.amount)} บาท`, { bold: true }),
        row('ตัวอักษร', `(${thaiBahtText(receipt.amount)})`),
        { type: 'separator', margin: 'md', color: INK },
        { type: 'text', text: `ข้าพเจ้า ${receipt.payer} (ผู้เบิกจ่าย) ${SUBSTITUTE_RECEIPT_STATEMENT.replace(/^ข้าพเจ้า/, '').trim()}`, size: 'xxs', color: INK, wrap: true, margin: 'md' },
        { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'xl', contents: [sign('ผู้เบิกจ่าย', receipt.payer, date), sign('ผู้อนุมัติ', receipt.approver, date)] },
      ] },
    ] },
    ...(link ? { footer: { type: 'box', layout: 'vertical', paddingTop: '0px', contents: [
      { type: 'button', style: 'link', height: 'sm', color: '#C24A16', action: { type: 'uri', label: 'ดาวน์โหลด PDF', uri: link.uri } },
    ] } } : {}),
    styles: { body: { backgroundColor: '#FFFFFF' }, footer: { backgroundColor: '#FFFFFF' } },
  };
}

/** The saved expense's card with its receipt beside it (swipe), or the card alone when no receipt is made. */
export function withLineReceipt(card: LineMessage, expense: ReceiptExpense | null | undefined, names: ReceiptNames | undefined): LineMessage {
  if (!expense || card.type !== 'flex') return card;
  const bubble = lineReceiptBubble(expense, names);
  if (!bubble) return card;
  const flex = card as Extract<LineMessage, { type: 'flex' }>;
  const contents = flex.contents as { type?: string; contents?: unknown[] };
  if (contents.type !== 'bubble') return card;
  return { type: 'flex', altText: `${flex.altText} · ใบรับรองแทนใบเสร็จ`.slice(0, 400), contents: { type: 'carousel', contents: [withoutReceiptButton(contents), bubble] } } as LineMessage;
}

/** The card's own ดูใบรับรองแทนใบเสร็จ button is not needed once the receipt is beside it. */
function withoutReceiptButton(bubble: Record<string, any>): Record<string, any> {
  const strip = (node: any): any => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node.contents)) return { ...node, contents: node.contents.filter((child: any) => child?.action?.label !== 'ดูใบรับรองแทนใบเสร็จ').map(strip) };
    if (node.body) return { ...node, body: strip(node.body) };
    return node;
  };
  return strip(bubble);
}
