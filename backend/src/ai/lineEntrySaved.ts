import { LINE_CARD_COLORS, lineAppLink } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { EntryKind } from './batchEntries.js';

// Pasted records saved at once, as one card (owner, 2026-12-13, after a competitor's LINE card: "ตอบไวมากทำดีดีมาก ...
// ทำไมไม่ทำเหมือน"): each record its kind tag and category, its name with the amount signed and coloured, its day, and
// แก้ไข under it to open that record. Then (same day) "คล้ายๆป้านวลเลย มีดินสอแก้ไข ช่องลบ ... ด้านหน้าเป็นรายรับรายจ่าย
// ไม่ต้องมีไอคอน ... ด้านล่างเป็นลบทั้งหมด ... น้องกระรอกกับเงินเยอะๆ": the CI header with the official squirrel holding its
// stack of coins, each record a kind pill and category, the name and signed amount, the day with ✏️ and 🗑 beside it, the
// total, then ลบทั้งหมด. 🗑 and ลบทั้งหมด only ask first (lineEntryDelete.ts); nothing is deleted by one tap.

const C = LINE_CARD_COLORS;
export interface SavedEntryRow { kind: EntryKind; name: string; amount: number; date: string; category?: string | null; client?: string; path?: string;
  /** A record of its own made by this paste (not a payment on older work): 🗑 may remove it. */ deletable?: boolean }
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

/** A small square button with one sign in it (✏️ opens the record, 🗑 asks before removing it). */
function iconButton(sign: string, action: Record<string, unknown>) {
  return { type: 'box', layout: 'vertical', width: '34px', height: '30px', flex: 0, cornerRadius: '8px', backgroundColor: C.subtle,
    justifyContent: 'center', alignItems: 'center', action, contents: [{ type: 'text', text: sign, size: 'sm', align: 'center' }] };
}

/** One record the way the owner showed: pill + category; name and signed amount; day with ✏️ 🗑. */
function recordRow(row: SavedEntryRow, at: number, today: string, groupId?: string) {
  const tag = TAG[row.kind];
  const label = row.kind === 'expense' ? row.category || 'อื่นๆ' : row.client && row.client !== 'ไม่ระบุ' ? row.client : '';
  const sign = row.kind === 'expense' ? '−' : row.kind === 'income' ? '+' : '';
  const edit = row.path ? lineAppLink(row.path, 'แก้ไข') : undefined;
  const buttons = [
    ...(edit ? [iconButton('✏️', { type: 'uri', label: 'แก้ไข', uri: edit.uri })] : []),
    ...(groupId && row.deletable ? [iconButton('🗑', { type: 'postback', label: 'ลบ', data: `ai:del:${groupId}:${at}`, displayText: `ลบ ${row.name}`.slice(0, 60) })] : []),
  ];
  return [
    ...(at ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
    { type: 'box', layout: 'vertical', spacing: 'sm', margin: at ? 'lg' : 'none', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: tag.fill, paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px',
          contents: [{ type: 'text', text: tag.word, size: 'xxs', weight: 'bold', color: tag.color, wrap: false }] },
        ...(label ? [{ type: 'text', text: label.slice(0, 40), size: 'xs', color: C.muted, flex: 1, wrap: false }] : [{ type: 'filler' }]),
      ] },
      { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [
        { type: 'text', text: row.name.slice(0, 60), size: 'md', weight: 'bold', color: C.text, flex: 1, wrap: true, maxLines: 2 },
        { type: 'text', text: `${sign}${baht(row.amount)}`, size: 'md', weight: 'bold', color: tag.color, flex: 0, align: 'end', wrap: false },
      ] },
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        { type: 'text', text: entryDay(row.date, today), size: 'xs', color: C.muted, flex: 1, wrap: false },
        ...buttons,
      ] },
    ] },
  ];
}

/** `groupId`: where the records are kept for 🗑 and ลบทั้งหมด (a day, like every card group); absent, no delete buttons. */
export function savedEntriesMessage(rows: SavedEntryRow[], today: string, groupId?: string): LineMessage {
  const shown = rows.slice(0, MAX_ROWS);
  const cash = sum(rows, 'income'), out = sum(rows, 'expense'), owed = sum(rows, 'job');
  const totals = [cash ? `+${baht(cash)}` : '', out ? `−${baht(out)}` : '', owed ? `รอรับ ${baht(owed)}` : ''].filter(Boolean).join(' · ');
  const mascot = lineAppLink('/line/mascot-v6-received.png')?.uri;
  const all = lineAppLink('/incomeExpense', 'ดูในแอป');
  const canDelete = Boolean(groupId) && rows.some(row => row.deletable);
  const figure = (text: string, color: string) => ({ type: 'text', text, size: 'md', weight: 'bold', color, align: 'end', wrap: false });
  return { type: 'flex', altText: `บันทึกแล้ว ${rows.length} รายการ${totals ? ` ${totals}` : ''}`.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    // The CI header (lineCards.ts) with the official squirrel and its stack of coins, larger than on other cards.
    header: { type: 'box', layout: 'horizontal', paddingStart: '20px', paddingEnd: '14px', paddingTop: '12px', paddingBottom: '12px', backgroundColor: HEAD, alignItems: 'center', contents: [
      { type: 'box', layout: 'vertical', flex: 1, spacing: 'sm', justifyContent: 'center', contents: [
        { type: 'text', text: 'จดให้เรียบร้อย', size: 'lg', weight: 'bold', color: C.white, wrap: false },
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: '#FFD166', paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px',
            contents: [{ type: 'text', text: `บันทึกแล้ว ${rows.length} รายการ`, size: 'xxs', weight: 'bold', color: '#5A3A00', wrap: false }] },
        ] },
      ] },
      ...(mascot ? [{ type: 'image', url: mascot, size: '72px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
    ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '18px', contents: [
      ...shown.flatMap((row, at) => recordRow(row, at, today, groupId)),
      ...(rows.length > shown.length ? [{ type: 'text', text: `อีก ${rows.length - shown.length} รายการ ดูในแอป`, size: 'xs', color: C.muted, margin: 'lg' }] : []),
      { type: 'separator', color: C.text, margin: 'xl' },
      { type: 'box', layout: 'horizontal', margin: 'lg', alignItems: 'center', contents: [
        { type: 'text', text: `รวม ${rows.length} รายการ`, size: 'sm', weight: 'bold', color: C.text, flex: 1 },
        { type: 'box', layout: 'vertical', flex: 0, spacing: 'xs', contents: [
          ...(cash ? [figure(`+${baht(cash)}`, C.positive)] : []),
          ...(out ? [figure(`−${baht(out)}`, C.negative)] : []),
          ...(owed ? [figure(`รอรับ ${baht(owed)}`, C.accent)] : []),
        ] },
      ] },
    ] },
    footer: { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
      ...(canDelete ? [{ type: 'button', style: 'secondary', color: C.subtle, height: 'sm', flex: 1,
        action: { type: 'postback', label: 'ลบทั้งหมด', data: `ai:del:${groupId}:all`, displayText: 'ลบทั้งหมด' } }] : []),
      ...(all ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm', flex: 1, action: { type: 'uri', ...all } }] : []),
    ] },
    styles: { header: { backgroundColor: HEAD }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } } as LineMessage;
}
