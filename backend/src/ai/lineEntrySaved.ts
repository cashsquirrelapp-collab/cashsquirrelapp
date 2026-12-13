import { LINE_CARD_COLORS, lineAppLink } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { EntryKind } from './batchEntries.js';

// Pasted records saved at once, as one card (owner, 2026-12-13, after a competitor's LINE card: "ตอบไวมากทำดีดีมาก ...
// ทำไมไม่ทำเหมือน"): each record its kind tag and category, its name with the amount signed and coloured, its day, and
// แก้ไข under it to open that record. Then "ขอ UI สวยๆหน่อย" (same day): the CI header with the official squirrel, what
// came in and went out as two figures on top, each record with a round mark in its colour, and the net under them.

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
/** The brand header (LINE_CARD_THEMES.brand). */
const HEAD = '#C24A16';

const sum = (rows: SavedEntryRow[], kind: EntryKind) => rows.filter(row => row.kind === kind).reduce((total, row) => total + row.amount, 0);

/** A figure at the top: what came in, what went out, what is still owed (only those there are). */
function figure(label: string, value: string, color: string, fill: string) {
  return { type: 'box', layout: 'vertical', flex: 1, cornerRadius: '12px', backgroundColor: fill, paddingAll: '10px', paddingStart: '12px', spacing: 'xs', contents: [
    { type: 'text', text: label, size: 'xxs', color: C.muted },
    { type: 'text', text: value, size: 'md', weight: 'bold', color, wrap: false, adjustMode: 'shrink-to-fit' },
  ] };
}

/** One record: a round mark in its colour, the name with its category and day, the signed amount with แก้ไข under it. */
function recordRow(row: SavedEntryRow, at: number, today: string) {
  const tag = TAG[row.kind];
  const label = row.kind === 'expense' ? row.category || 'อื่นๆ' : row.kind === 'job' ? 'งานรอรับเงิน' : row.client && row.client !== 'ไม่ระบุ' ? row.client : 'รายรับ';
  const sign = row.kind === 'expense' ? '−' : row.kind === 'income' ? '+' : '';
  const edit = row.path ? lineAppLink(row.path, 'แก้ไข') : undefined;
  return { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', margin: at ? 'lg' : 'xl', contents: [
    { type: 'box', layout: 'vertical', width: '34px', height: '34px', flex: 0, cornerRadius: '999px', backgroundColor: tag.fill, justifyContent: 'center', alignItems: 'center',
      contents: [{ type: 'text', text: row.kind === 'job' ? '฿' : sign, size: 'md', weight: 'bold', color: tag.color, align: 'center' }] },
    { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', contents: [
      { type: 'text', text: row.name.slice(0, 60), size: 'sm', weight: 'bold', color: C.text, wrap: true, maxLines: 2 },
      { type: 'text', text: `${entryDay(row.date, today)} · ${label.slice(0, 30)}`, size: 'xxs', color: C.muted, wrap: false },
    ] },
    { type: 'box', layout: 'vertical', flex: 0, spacing: 'xs', alignItems: 'flex-end', contents: [
      { type: 'text', text: `${sign}${baht(row.amount)}`, size: 'sm', weight: 'bold', color: tag.color, align: 'end' },
      ...(edit ? [{ type: 'text', text: 'แก้ไข', size: 'xxs', weight: 'bold', color: C.accent, align: 'end', decoration: 'underline', action: { type: 'uri', label: 'แก้ไข', uri: edit.uri } }] : []),
    ] },
  ] };
}

export function savedEntriesMessage(rows: SavedEntryRow[], today: string): LineMessage {
  const shown = rows.slice(0, MAX_ROWS);
  const cash = sum(rows, 'income'), out = sum(rows, 'expense'), owed = sum(rows, 'job');
  const figures = [
    cash ? figure('รับเข้า', `+${baht(cash)}`, C.positive, TAG.income.fill) : null,
    out ? figure('จ่ายออก', `−${baht(out)}`, C.negative, TAG.expense.fill) : null,
    owed ? figure('รอรับเงิน', baht(owed), C.accent, TAG.job.fill) : null,
  ].filter(Boolean);
  const net = cash - out;
  const totals = [cash ? `+${baht(cash)}` : '', out ? `−${baht(out)}` : '', owed ? `รอรับ ${baht(owed)}` : ''].filter(Boolean).join(' · ');
  const mascot = lineAppLink('/line/mascot-v6-guide.png')?.uri;
  const all = lineAppLink('/incomeExpense', 'ดูทั้งหมดในแอป');
  return { type: 'flex', altText: `บันทึกแล้ว ${rows.length} รายการ${totals ? ` ${totals}` : ''}`.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    // The CI header every LINE card has (lineCards.ts): the words, a yellow pill and the official squirrel, never redrawn.
    header: { type: 'box', layout: 'horizontal', paddingStart: '18px', paddingEnd: '12px', paddingTop: '10px', paddingBottom: '10px', backgroundColor: HEAD, alignItems: 'center', contents: [
      { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
        { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
          { type: 'text', text: 'บันทึกแล้ว', size: 'md', weight: 'bold', color: C.white, flex: 0, wrap: false },
          { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: '#FFD166', paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
            contents: [{ type: 'text', text: `${rows.length} รายการ`, size: 'xxs', weight: 'bold', color: '#5A3A00', wrap: false }] },
        ] },
        { type: 'text', text: 'ลงบัญชีครบทุกรายการแล้ว', size: 'xxs', color: '#FFFFFFD9', wrap: false },
      ] },
      ...(mascot ? [{ type: 'image', url: mascot, size: '44px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
    ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '18px', paddingTop: '16px', contents: [
      ...(figures.length ? [{ type: 'box', layout: 'horizontal', spacing: 'sm', contents: figures }] : []),
      ...shown.map((row, at) => recordRow(row, at, today)),
      ...(rows.length > shown.length ? [{ type: 'text', text: `อีก ${rows.length - shown.length} รายการ ดูในแอป`, size: 'xs', color: C.muted, margin: 'lg' }] : []),
      ...(cash && out ? [
        { type: 'separator', color: C.border, margin: 'xl' },
        { type: 'box', layout: 'horizontal', margin: 'lg', alignItems: 'center', contents: [
          { type: 'text', text: `สุทธิ ${rows.length} รายการ`, size: 'sm', color: C.muted, flex: 1 },
          { type: 'text', text: `${net >= 0 ? '+' : '−'}${baht(Math.abs(net))}`, size: 'lg', weight: 'bold', color: net >= 0 ? C.positive : C.negative, flex: 0, align: 'end' },
        ] }] : []),
    ] },
    ...(all ? { footer: { type: 'box', layout: 'vertical', paddingAll: '18px', paddingTop: '0px', contents: [
      { type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', ...all } },
    ] } } : {}),
    styles: { header: { backgroundColor: HEAD }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } } as LineMessage;
}
