import { createHash } from 'node:crypto';
import type { ExpenseDraft, JobDraft } from './lineAssistant.js';
import { lineCard, lineValueRow, LINE_CARD_COLORS } from './lineCards.js';
import { formatCurrency } from './monthlySummary.js';
import { roundMoney, whtAmountFor } from '../../../shared/wht.js';
import { OTHER_INCOME_TYPE } from '../../../shared/jobTypes.js';
import { addDays, thaiDayText } from './lineJobQuestions.js';
import type { LineMessage } from './line.js';

export type DraftKind = 'job' | 'expense';
export type StoredLineDraft = { createdAt: string; draft: JobDraft | ExpenseDraft; operationKey?: string };
const commands = { job: 'ยืนยันบันทึกงาน', expense: 'ยืนยันบันทึกรายจ่าย' };

export function lineDraftEditLink(kind: DraftKind, stored: StoredLineDraft): string | undefined {
  const liffId = process.env.LIFF_ID;
  if (!liffId || !/^[A-Za-z0-9-]+$/.test(liffId)) return undefined;
  return `https://liff.line.me/${liffId}?draftKind=${kind}&draftKey=${lineDraftKey(kind, stored)}`;
}

// JSONB may reorder keys; derive the same identity before and after storage.
export function lineDraftKey(kind: DraftKind, stored: StoredLineDraft): string {
  const values = Object.entries(stored.draft).filter(([, value]) => value !== undefined).sort(([a], [b]) => a.localeCompare(b));
  return createHash('sha256').update(JSON.stringify([kind, stored.createdAt, values])).digest('hex').slice(0, 16);
}

export function lineDraftOperationId(kind: DraftKind, stored: StoredLineDraft): string {
  return `line-draft:${kind}:${stored.operationKey || lineDraftKey(kind, stored)}`;
}

export function decodeLineDraftAction(data: string): string | null {
  const match = /^draft:(confirm|cancel):(job|expense):([a-f0-9]{16})$/.exec(data);
  if (!match) return null;
  return match[1] === 'confirm' ? `${commands[match[2] as DraftKind]} ${match[3]}` : `ยกเลิกบันทึก ${match[2]} ${match[3]}`;
}

export function buildLineDraftReview(kind: DraftKind, stored: StoredLineDraft): LineMessage {
  const key = lineDraftKey(kind, stored);
  const draft = stored.draft;
  const job = draft as JobDraft;
  const expense = draft as ExpenseDraft;
  const amount = kind === 'job' ? job.value || 0 : expense.amount || 0;
  // A job with no payment said is one not paid yet (owner, 2026-10-30: the card had no confirm button); it can be changed.
  const complete = !!draft.name && amount > 0;
  const editUrl = lineDraftEditLink(kind, stored);
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const day = (value: string | null | undefined) => (value ? thaiDayText(value, today) : 'ยังไม่กำหนด');
  // What the chat's questions filled in (lineJobQuestions.ts), as the app's job form shows it.
  const net = Math.max(0, roundMoney((job.value || 0) - whtAmountFor(job.value || 0, job.whtRate || 0)));
  const count = job.installmentCount || 0;
  const payment = job.paymentStatus === 'paid' ? `รับเงินครบแล้ว${job.paidDate ? ` · ${day(job.paidDate)}` : ''}`
    : job.paymentStatus === 'partial' ? `รับแล้ว ${formatCurrency(job.receivedAmount || 0)}`
    : job.paymentStatus === 'installment' && count ? `แบ่ง ${count} งวด งวดละ ${formatCurrency(Math.floor((net / count) * 100) / 100)}`
    : 'ยังไม่ได้รับเงิน';
  // When the money is due: the day said, or the credit days counted from delivery (today, or the planned day).
  const deliveredOn = job.workStatus === 'wip' ? job.deliveryDate : today;
  const due = job.dueDate ? day(job.dueDate)
    : job.creditTerm ? deliveredOn ? `${day(addDays(deliveredOn, job.creditTerm))} (เครดิต ${job.creditTerm} วัน)` : `เครดิต ${job.creditTerm} วัน หลังส่งงาน`
    : job.dueDate === null ? 'ยังไม่กำหนด' : '';
  const jobRows = kind !== 'job' ? [] : [
    ...(job.client ? [lineValueRow(job.type === OTHER_INCOME_TYPE ? 'ได้จาก' : 'ลูกค้า', job.client, { bold: false })] : []),
    ...(job.type === OTHER_INCOME_TYPE ? [lineValueRow('ประเภท', 'รายรับอื่น (ไม่ใช่ค่างาน)', { bold: false })] : []),
    ...(job.whtRate ? [lineValueRow(`หัก ณ ที่จ่าย ${job.whtRate}%`, `−${formatCurrency(whtAmountFor(job.value || 0, job.whtRate))}`, { bold: false }),
      lineValueRow('รับสุทธิ', formatCurrency(net), { bold: false })] : []),
    lineValueRow('การรับเงิน', payment, { bold: false }),
    ...(job.paymentStatus === 'partial' ? [lineValueRow('ยอดที่เหลือ', `${formatCurrency(roundMoney(net - (job.receivedAmount || 0)))}${due ? ` · ${due}` : ''}`, { bold: false })] : []),
    ...(job.paymentStatus === 'installment' && count ? [lineValueRow('งวดแรก', job.installmentFirstPaid ? 'รับแล้ววันนี้' : day(job.installmentFirstDue), { bold: false })] : []),
    ...(!job.paymentStatus || job.paymentStatus === 'pending' ? [
      ...(job.workStatus ? [lineValueRow('สถานะงาน', job.workStatus === 'wip' ? `กำลังทำ · ส่ง ${day(job.deliveryDate)}` : 'ส่งงานแล้ว', { bold: false })] : []),
      ...(due ? [lineValueRow('จะได้รับเงิน', due, { bold: false })] : []),
    ] : []),
  ];
  // Design B (owner, 2026-11-15): the record's own colour and squirrel (a job CI orange, an expense peach with its amount in
  // red), รอยืนยัน as the pill.
  const card = lineCard({
    title: kind === 'job' ? 'งาน' : 'รายจ่าย', tag: 'รอยืนยัน',
    character: kind === 'job' ? 'working' : 'spent', compact: true,
    subtitle: 'ตรวจรายการก่อนบันทึก',
    metric: { label: draft.name || 'ยังไม่ได้ระบุชื่อ', value: amount > 0 ? formatCurrency(amount) : 'เพิ่มจำนวนเงิน' },
    body: [lineValueRow(kind === 'job' ? 'ชื่องาน' : 'รายการ', draft.name || '—', { bold: false }),
      ...(kind === 'job' ? jobRows : [lineValueRow('หมวด', expense.category || 'อื่นๆ (เปลี่ยนได้)', { bold: false }),
        lineValueRow('วันที่', day(expense.date || today), { bold: false })]),
    ],
    note: editUrl ? 'ยังไม่บันทึก · แก้รายละเอียดได้ก่อนยืนยันภายใน 15 นาที' : 'ยังไม่บันทึก · พิมพ์ “ชื่อ …” หรือ “ยอด …” เพื่อแก้ไขก่อนยืนยัน',
    altText: `รอยืนยัน${kind === 'job' ? 'งาน' : 'รายจ่าย'} ${draft.name} ${formatCurrency(amount)}`,
  });
  (card as Extract<LineMessage, { type: 'flex' }>).contents = {
    ...(card as any).contents,
    // ยืนยันบันทึก is always there (owner: "ปุ่มเสร็จสิ้นมันยังไม่มี"): first when the record is complete; when something is
    // still missing the form comes first, and ยืนยันบันทึก says what is missing instead of saving.
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
      complete
        ? { type: 'button', style: 'primary', color: LINE_CARD_COLORS.accent, height: 'sm',
          action: { type: 'postback', label: 'ยืนยันบันทึก', data: `draft:confirm:${kind}:${key}`, displayText: commands[kind] } }
        : editUrl ? { type: 'button', style: 'primary', color: LINE_CARD_COLORS.accent, height: 'sm', action: { type: 'uri', label: 'เติมข้อมูล / แก้ไข', uri: editUrl } } : null,
      { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
        complete
          ? editUrl ? { type: 'button', style: 'secondary', height: 'sm', flex: 2, action: { type: 'uri', label: 'แก้ไขรายการ', uri: editUrl } } : null
          : { type: 'button', style: 'secondary', height: 'sm', flex: 2, action: { type: 'postback', label: 'ยืนยันบันทึก', data: `draft:confirm:${kind}:${key}`, displayText: commands[kind] } },
        { type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', flex: 1,
          action: { type: 'postback', label: 'ยกเลิก', data: `draft:cancel:${kind}:${key}`, displayText: 'ยกเลิกรายการ' } },
      ].filter(Boolean) },
    ].filter(Boolean) },
  };
  return card;
}
