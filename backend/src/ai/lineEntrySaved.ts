import { LINE_CARD_COLORS, lineAppLink } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { EntryKind } from './batchEntries.js';

// Pasted records saved at once, as one card (owner, 2026-12-13, after a competitor's LINE card: "ตอบไวมากทำดีดีมาก ...
// ทำไมไม่ทำเหมือน"): each record its kind tag and category, its name with the amount signed and coloured, its day, and
// แก้ไข beside it to open that record; a total under them. Our own CI: white, hairlines, green in and red out, CI orange
// for work; no mascot, no picture, so it opens fast and stays well under LINE's size limit.

const C = LINE_CARD_COLORS;
export interface SavedEntryRow { kind: EntryKind; name: string; amount: number; date: string; category?: string | null; client?: string; path?: string }
const TAG: Record<EntryKind, { word: string; color: string; fill: string }> = {
  income: { word: 'รายรับ', color: C.positive, fill: '#E7F2EB' },
  expense: { word: 'รายจ่าย', color: C.negative, fill: '#FBEAE8' },
  job: { word: 'งานรอรับเงิน', color: C.accent, fill: '#FBEDE6' },
};
const SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** "วันนี้", "เมื่อวาน", "12 ธ.ค." this year, "20 ธ.ค. 2568" another. */
export function entryDay(day: string, today: string): string {
  if (day === today) return 'วันนี้';
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  if (day === yesterday) return 'เมื่อวาน';
  const text = `${Number(day.slice(8, 10))} ${SHORT[Number(day.slice(5, 7)) - 1]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${Number(day.slice(0, 4)) + 543}`;
}
const baht = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const MAX_ROWS = 10;

export function savedEntriesMessage(rows: SavedEntryRow[], today: string): LineMessage {
  const shown = rows.slice(0, MAX_ROWS);
  const out = rows.filter(row => row.kind === 'expense').reduce((sum, row) => sum + row.amount, 0);
  const cash = rows.filter(row => row.kind === 'income').reduce((sum, row) => sum + row.amount, 0);
  const owed = rows.filter(row => row.kind === 'job').reduce((sum, row) => sum + row.amount, 0);
  const body = shown.flatMap((row, at) => {
    const tag = TAG[row.kind];
    const label = row.kind === 'expense' ? row.category || 'อื่นๆ' : row.client && row.client !== 'ไม่ระบุ' ? row.client : '';
    const sign = row.kind === 'expense' ? '−' : row.kind === 'income' ? '+' : '';
    const edit = row.path ? lineAppLink(row.path, 'แก้ไข') : undefined;
    return [
      ...(at > 0 ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', margin: 'lg', contents: [
        { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: tag.fill, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
          contents: [{ type: 'text', text: tag.word, size: 'xxs', color: tag.color, weight: 'bold' }] },
        ...(label ? [{ type: 'text', text: label.slice(0, 40), size: 'xs', weight: 'bold', color: C.text, flex: 1, wrap: false }] : [{ type: 'filler' }]),
      ] },
      { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', margin: 'sm', contents: [
        { type: 'box', layout: 'vertical', flex: 1, contents: [
          { type: 'text', text: `${at + 1}. ${row.name}`.slice(0, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true },
          { type: 'text', text: entryDay(row.date, today), size: 'xs', color: C.muted, margin: 'xs' },
        ] },
        { type: 'text', text: `${sign}${baht(row.amount)}`, size: 'sm', weight: 'bold', color: tag.color, flex: 0, align: 'end' },
        ...(edit ? [{ type: 'box', layout: 'vertical', flex: 0, cornerRadius: '8px', backgroundColor: C.subtle, paddingAll: '6px', paddingStart: '10px', paddingEnd: '10px',
          action: { type: 'uri', label: 'แก้ไข', uri: edit.uri }, contents: [{ type: 'text', text: 'แก้ไข', size: 'xs', color: C.text, align: 'center' }] }] : []),
      ] },
    ];
  });
  const totals = [cash ? `+${baht(cash)}` : '', out ? `−${baht(out)}` : '', owed ? `รอรับ ${baht(owed)}` : ''].filter(Boolean).join(' · ');
  const all = lineAppLink('/incomeExpense', 'ดูทั้งหมดในแอป');
  return { type: 'flex', altText: `บันทึกแล้ว ${rows.length} รายการ${totals ? ` ${totals}` : ''}`.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    body: { type: 'box', layout: 'vertical', paddingAll: '18px', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        { type: 'box', layout: 'vertical', width: '22px', height: '22px', flex: 0, cornerRadius: '999px', backgroundColor: C.positive, justifyContent: 'center', alignItems: 'center',
          contents: [{ type: 'text', text: '✓', size: 'xs', weight: 'bold', color: C.white, align: 'center' }] },
        { type: 'text', text: `บันทึกแล้ว ${rows.length} รายการ`, size: 'md', weight: 'bold', color: C.positive, flex: 1 },
      ] },
      ...body,
      ...(rows.length > shown.length ? [{ type: 'text', text: `อีก ${rows.length - shown.length} รายการ ดูในแอป`, size: 'xs', color: C.muted, margin: 'lg' }] : []),
      { type: 'separator', color: C.text, margin: 'xl' },
      { type: 'box', layout: 'horizontal', margin: 'lg', contents: [
        { type: 'text', text: `รวม ${rows.length} รายการ`, size: 'sm', color: C.muted, flex: 0 },
        { type: 'text', text: totals || '฿0', size: 'sm', weight: 'bold', color: C.text, align: 'end', flex: 1, wrap: true },
      ] },
      ...(all ? [{ type: 'button', style: 'secondary', height: 'sm', color: C.subtle, margin: 'lg', action: { type: 'uri', ...all } }] : []),
    ] },
    styles: { body: { backgroundColor: C.white } },
  } } as LineMessage;
}
