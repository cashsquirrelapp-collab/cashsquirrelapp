import { LINE_CARD_COLORS, lineAppLink } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { EntryKind } from './batchEntries.js';

// Pasted records saved at once, as one card (owner, 2026-12-13, after a competitor's LINE card: "ตอบไวมากทำดีดีมาก ...
// ทำไมไม่ทำเหมือน"): each record its kind tag and category, its name with the amount signed and coloured, its day, and
// แก้ไข under it to open that record. Then (same day) "คล้ายๆป้านวลเลย มีดินสอแก้ไข ช่องลบ ... ด้านหน้าเป็นรายรับรายจ่าย
// ไม่ต้องมีไอคอน ... ด้านล่างเป็นลบทั้งหมด ... น้องกระรอกกับเงินเยอะๆ": the CI header with the official squirrel holding its
// stack of coins, each record a kind pill and category, the name and signed amount, the day with ✏️ and 🗑 beside it, the
// total, then ลบทั้งหมด. 🗑 and ลบทั้งหมด only ask first (lineEntryDelete.ts); nothing is deleted by one tap.
// 2026-12-14 ("เอาเป็นฟอนต์เดียวกัน ... มินิมอล ... พร็อพที่เป็นบิลใบเสร็จ ไว้ข้างบน ... ธีมสี CI"): the head is one picture in
// Prompt (scripts/render-line-saved-card.mts): the CI band, a receipt and the official squirrel; แก้ไข and ลบ are thin grey line
// icons. The records stay text (LINE writes them in the phone's font), each with its รายรับ / รายจ่าย / รอรับเงิน tag.
// 2026-12-21, on a set's card with a slip waiting ("ตรงนี้เอาให้เห็นแค่ปุ่มเดียวพอก็คือยืนยันรายการไม่ต้องมีหลายปุ่ม"): with records
// waiting, the card has one button, ยืนยันที่รอ; ✏️ and 🗑 stay on each record. Nothing waiting keeps ลบทั้งหมด and ดูในแอป.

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
/** Many records (owner, 2026-12-17: "ส่งการ์ดแจ้งเตือนมา 30 ฉบับเป็นการ์ดเดียว"): past ten, each is one slim row, as many as one
 *  card holds, up to this. */
const MOST_ROWS = 50;
/** LINE takes a bubble of up to 30 KB, counting every character outside ASCII as an escaped \uXXXX (six bytes). */
const BUBBLE_BYTES = 28_000;
const lineBytes = (value: unknown) => { const json = JSON.stringify(value); let bytes = 0; for (let at = 0; at < json.length; at += 1) bytes += json.charCodeAt(at) < 128 ? 1 : 6; return bytes; };

/** One slim row of a long list: name and signed amount, then the day and category, small. */
function slimRow(row: SavedEntryRow, at: number, today: string): unknown[] {
  const tag = TAG[row.kind];
  const label = row.kind === 'expense' ? row.category || 'อื่นๆ' : row.client && row.client !== 'ไม่ระบุ' ? row.client : tag.word;
  const sign = row.kind === 'expense' ? '−' : row.kind === 'income' ? '+' : '';
  return [
    ...(at ? [{ type: 'separator', color: C.border, margin: 'md' }] : []),
    { type: 'box', layout: 'vertical', margin: at ? 'md' : 'none', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
        { type: 'text', text: `${at + 1}. ${row.name.slice(0, 50)}`, size: 'sm', weight: 'bold', color: C.text, flex: 1, wrap: false },
        { type: 'text', text: `${sign}${baht(row.amount)}`, size: 'sm', weight: 'bold', color: tag.color, flex: 0, align: 'end', wrap: false },
      ] },
      { type: 'text', text: `${entryDay(row.date, today)} · ${label.slice(0, 30)}`, size: 'xxs', color: C.muted, wrap: false },
    ] },
  ];
}
/** The brand header (LINE_CARD_THEMES.brand). */
const HEAD = '#C24A16';
/** Pictures drawn by scripts/render-line-saved-card.mts; a new name (-vN) whenever their look changes, since LINE keeps pictures by address. */
export const SAVED_CARD_PICTURES = {
  head: { file: '/line/saved-card/head-v1.png', width: 900, height: 336 },
  edit: '/line/saved-card/edit-v1.png',
  remove: '/line/saved-card/remove-v1.png',
} as const;

const sum = (rows: SavedEntryRow[], kind: EntryKind) => rows.filter(row => row.kind === kind).reduce((total, row) => total + row.amount, 0);

/** A small tap area with one thin grey icon (✏️ opens the record, 🗑 asks before removing it); the sign itself if pictures cannot load. */
function iconButton(picture: string, sign: string, action: Record<string, unknown>) {
  const url = lineAppLink(picture)?.uri;
  return { type: 'box', layout: 'vertical', width: '34px', height: '30px', flex: 0, justifyContent: 'center', alignItems: 'center', action,
    contents: [url ? { type: 'image', url, size: '16px', aspectRatio: '1:1', aspectMode: 'fit' } : { type: 'text', text: sign, size: 'sm', align: 'center' }] };
}

/** One record the way the owner showed: pill + category; name and signed amount; day with ✏️ 🗑. */
function recordRow(row: SavedEntryRow, at: number, today: string, groupId?: string): unknown[] {
  const tag = TAG[row.kind];
  const label = row.kind === 'expense' ? row.category || 'อื่นๆ' : row.client && row.client !== 'ไม่ระบุ' ? row.client : '';
  const sign = row.kind === 'expense' ? '−' : row.kind === 'income' ? '+' : '';
  const edit = row.path ? lineAppLink(row.path, 'แก้ไข') : undefined;
  const buttons = [
    ...(edit ? [iconButton(SAVED_CARD_PICTURES.edit, '✏️', { type: 'uri', label: 'แก้ไข', uri: edit.uri })] : []),
    ...(groupId && row.deletable ? [iconButton(SAVED_CARD_PICTURES.remove, '🗑', { type: 'postback', label: 'ลบ', data: `ai:del:${groupId}:${at}`, displayText: `ลบ ${row.name}`.slice(0, 60) })] : []),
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

/** Records read but not saved, waiting for the person (receipts sent together, owner 2026-12-16: "มันควรที่จะขึ้นบันทึกการ์ด
 *  หลายรายการอันเดียว ถ้าหากมี 3 บิลขึ้นไป"): listed under the saved ones on the same card, with ยืนยันที่รอ for
 *  their card group (lineBridge.ts lineGroupCommand), the card's one button. */
export interface WaitingEntries { groupId: string; items: { name: string; amount: string; expense: boolean; note?: string }[] }
const WAITING = { word: 'รอยืนยัน', color: C.warning, fill: '#FDF6EC' };
function waitingRow(item: WaitingEntries['items'][number], at: number) {
  return [
    ...(at ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
    { type: 'box', layout: 'vertical', spacing: 'sm', margin: at ? 'lg' : 'md', contents: [
      { type: 'box', layout: 'horizontal', contents: [
        { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: WAITING.fill, paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px',
          contents: [{ type: 'text', text: WAITING.word, size: 'xxs', weight: 'bold', color: WAITING.color, wrap: false }] },
        { type: 'filler' },
      ] },
      { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [
        { type: 'text', text: item.name.slice(0, 60), size: 'md', weight: 'bold', color: C.text, flex: 1, wrap: true, maxLines: 2 },
        { type: 'text', text: `${item.expense ? '−' : ''}${item.amount}`.slice(0, 30), size: 'md', weight: 'bold', color: C.muted, flex: 0, align: 'end', wrap: false },
      ] },
      ...(item.note ? [{ type: 'text', text: item.note.slice(0, 120), size: 'xs', color: C.warning, wrap: true }] : []),
    ] },
  ];
}

/** Pictures of a set that saved nothing (owner, 2026-12-21, a LINE screenshot of seven slips answered by three "สลิปนี้บันทึก
 *  ไว้แล้ว" cards and then the set's card: "ไม่ยอมทำเป็นการ์ดรวม ... บันทึกอะไรก็ไม่รู้แทนที่จะขึ้นแค่การ์ดเดียว"): said on the
 *  same card, under the records. `repeats`: slips the account recorded before; the rest by the picture's place in the set. */
export interface SetExtras { repeats: { name: string; amount: number | null; expense: boolean }[]; notMoney: number[]; unread: number[] }
const MAX_REPEATS = 5;
const places = (list: number[]) => `รูปที่ ${[...list].sort((a, b) => a - b).join(', ')}`;
/** The lines for the pictures that saved nothing; `names` false keeps only the line that counts the repeats (a card near LINE's size). */
function extrasBlock(extras: SetExtras | undefined, first: boolean, names = true): unknown[] {
  if (!extras) return [];
  const out: unknown[] = [];
  const margin = () => (first && !out.length ? 'none' : 'xxl');
  if (extras.repeats.length) {
    out.push({ type: 'text', text: `บันทึกไว้แล้ว ${extras.repeats.length} ใบ ไม่บันทึกซ้ำ`, size: 'sm', weight: 'bold', color: C.text, margin: margin(), wrap: true });
    if (names) {
      for (const item of extras.repeats.slice(0, MAX_REPEATS)) {
        out.push({ type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', contents: [
          { type: 'text', text: item.name.slice(0, 60) || 'รายการ', size: 'sm', color: C.muted, flex: 1, wrap: false },
          ...(item.amount !== null ? [{ type: 'text', text: `${item.expense ? '−' : '+'}${baht(item.amount)}`, size: 'sm', color: C.muted, flex: 0, align: 'end', wrap: false }] : []),
        ] });
      }
      if (extras.repeats.length > MAX_REPEATS) out.push({ type: 'text', text: `อีก ${extras.repeats.length - MAX_REPEATS} ใบ`, size: 'xs', color: C.muted, margin: 'md' });
    }
  }
  if (extras.notMoney.length) out.push({ type: 'text', text: `ไม่ใช่สลิปหรือบิล ไม่ได้บันทึก: ${places(extras.notMoney)}`, size: 'xs', color: C.muted, margin: margin(), wrap: true });
  if (extras.unread.length) out.push({ type: 'text', text: `อ่านไม่สำเร็จ: ${places(extras.unread)} กรุณาส่งรูปนั้นใหม่อีกครั้ง`, size: 'xs', color: C.warning, margin: margin(), wrap: true });
  return out;
}
const hasExtras = (extras?: SetExtras) => Boolean(extras && (extras.repeats.length || extras.notMoney.length || extras.unread.length));

/** `groupId`: where the records are kept for 🗑 and ลบทั้งหมด (a day, like every card group); absent, no delete buttons.
 *  `extras`: the pictures of a set that saved nothing (a set's one card, lineSlipSet.ts). */
export function savedEntriesMessage(rows: SavedEntryRow[], today: string, groupId?: string, waiting?: WaitingEntries, extras?: SetExtras): LineMessage {
  const fits = (card: LineMessage) => lineBytes((card as { contents?: unknown }).contents) <= BUBBLE_BYTES;
  const card = (look: Look) => entriesCard(rows, today, groupId, waiting, extras, look);
  // Ten or fewer: each record full size, when the card fits.
  if (rows.length <= MAX_ROWS) {
    for (const names of [true, false]) {
      const full = card({ count: rows.length, slim: false, waits: MAX_ROWS, names });
      if (fits(full)) return full;
    }
  }
  // Otherwise as many slim rows as one card holds; the rest are counted and open in the app. LINE refuses a card past its
  // size outright (2026-12-21: ten records and ten waiting were 31.9 KB, and nothing arrived), so the card always fits.
  for (const [waits, names] of [[MAX_ROWS, true], [MAX_ROWS, false], [3, false]] as const) {
    for (let count = Math.min(rows.length, MOST_ROWS); count >= Math.min(rows.length, 1); count -= 1) {
      const slim = card({ count, slim: true, waits, names });
      if (fits(slim)) return slim;
      if (!count) break;
    }
  }
  return card({ count: Math.min(rows.length, 3), slim: true, waits: 3, names: false });
}

/** How a card is drawn: `count` records shown, slim rows or full ones, at most `waits` waiting rows, repeats named or counted. */
interface Look { count: number; slim: boolean; waits: number; names: boolean }
function entriesCard(rows: SavedEntryRow[], today: string, groupId: string | undefined, waiting: WaitingEntries | undefined, extras: SetExtras | undefined, look: Look): LineMessage {
  const { count, names } = look;
  const shown = rows.slice(0, count);
  const slim = look.slim;
  const cash = sum(rows, 'income'), out = sum(rows, 'expense'), owed = sum(rows, 'job');
  const totals = [cash ? `+${baht(cash)}` : '', out ? `−${baht(out)}` : '', owed ? `รอรับ ${baht(owed)}` : ''].filter(Boolean).join(' · ');
  const head = lineAppLink(SAVED_CARD_PICTURES.head.file)?.uri;
  const mascot = lineAppLink('/line/mascot-v6-received.png')?.uri;
  const all = lineAppLink('/incomeExpense', 'ดูในแอป');
  const canDelete = Boolean(groupId) && rows.some(row => row.deletable);
  const figure = (text: string, color: string) => ({ type: 'text', text, size: 'md', weight: 'bold', color, align: 'end', wrap: false });
  const wait = waiting?.items.length ? waiting : undefined;
  const waitShown = wait ? wait.items.slice(0, look.waits) : [];
  const said = [rows.length ? `บันทึกแล้ว ${rows.length} รายการ${totals ? ` ${totals}` : ''}` : '', wait ? `รอยืนยัน ${wait.items.length} รายการ` : '',
    extras?.repeats.length ? `บันทึกไว้แล้ว ${extras.repeats.length} ใบ ไม่บันทึกซ้ำ` : '', extras?.notMoney.length ? `ไม่ใช่สลิป ${extras.notMoney.length} รูป` : '',
    extras?.unread.length ? `อ่านไม่สำเร็จ ${extras.unread.length} รูป` : ''].filter(Boolean).join(' · ');
  // Records waiting: the one button confirms them all (owner, 2026-12-21). Nothing waiting: ลบทั้งหมด and ดูในแอป.
  const confirm = wait ? `ยืนยันที่รอ ${wait.items.length} รายการ`.slice(0, 40) : '';
  const buttons = wait ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm', flex: 1,
    action: { type: 'postback', label: confirm, data: `ai:confirmall:${wait.groupId}`, displayText: confirm } }] : [
    ...(canDelete ? [{ type: 'button', style: 'secondary', color: C.subtle, height: 'sm', flex: 1,
      action: { type: 'postback', label: 'ลบทั้งหมด', data: `ai:del:${groupId}:all`, displayText: 'ลบทั้งหมด' } }] : []),
    ...(all ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm', flex: 1, action: { type: 'uri', ...all } }] : []),
  ];
  return { type: 'flex', altText: said.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    // The head picture in Prompt; without pictures (no app address), the CI header written in text with the squirrel.
    ...(head ? { hero: { type: 'image', url: head, size: 'full', aspectRatio: `${SAVED_CARD_PICTURES.head.width}:${SAVED_CARD_PICTURES.head.height}`, aspectMode: 'cover' } } : { header: { type: 'box', layout: 'horizontal', paddingStart: '20px', paddingEnd: '14px', paddingTop: '12px', paddingBottom: '12px', backgroundColor: HEAD, alignItems: 'center', contents: [
      { type: 'box', layout: 'vertical', flex: 1, spacing: 'sm', justifyContent: 'center', contents: [
        { type: 'text', text: 'จดให้เรียบร้อย', size: 'lg', weight: 'bold', color: C.white, wrap: false },
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: '#FFD166', paddingStart: '10px', paddingEnd: '10px', paddingTop: '3px', paddingBottom: '3px',
            contents: [{ type: 'text', text: rows.length ? `บันทึกแล้ว ${rows.length} รายการ` : wait ? `รอยืนยัน ${wait.items.length} รายการ` : `บันทึกไว้แล้ว ${extras?.repeats.length ?? 0} ใบ`, size: 'xxs', weight: 'bold', color: '#5A3A00', wrap: false }] },
        ] },
      ] },
      ...(mascot ? [{ type: 'image', url: mascot, size: '72px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
    ] } }),
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: head ? '6px' : '18px', contents: [
      ...shown.flatMap((row, at) => (slim ? slimRow(row, at, today) : recordRow(row, at, today, groupId))),
      // The rest open in the app by this line itself: a card with records waiting has no ดูในแอป button.
      ...(rows.length > shown.length ? [{ type: 'text', text: `อีก ${rows.length - shown.length} รายการ ดูในแอป`, size: 'xs', color: C.muted, margin: 'lg', ...(all ? { action: { type: 'uri', ...all } } : {}) }] : []),
      ...(rows.length ? [{ type: 'separator', color: C.text, margin: 'xl' },
      { type: 'box', layout: 'horizontal', margin: 'lg', alignItems: 'center', contents: [
        { type: 'text', text: `รวม ${rows.length} รายการ`, size: 'sm', weight: 'bold', color: C.text, flex: 1 },
        { type: 'box', layout: 'vertical', flex: 0, spacing: 'xs', contents: [
          ...(cash ? [figure(`+${baht(cash)}`, C.positive)] : []),
          ...(out ? [figure(`−${baht(out)}`, C.negative)] : []),
          ...(owed ? [figure(`รอรับ ${baht(owed)}`, C.accent)] : []),
        ] },
      ] }] : []),
      // Not saved yet: what to check, then ยืนยันที่รอ below, which confirms every one of them.
      ...(wait ? [
        { type: 'text', text: `ยังไม่บันทึก ${wait.items.length} รายการ ตรวจก่อนกดยืนยัน`, size: 'sm', weight: 'bold', color: C.text, margin: rows.length ? 'xxl' : 'none', wrap: true },
        ...waitShown.flatMap((item, at) => waitingRow(item, at)),
        ...(wait.items.length > waitShown.length ? [{ type: 'text', text: `และอีก ${wait.items.length - waitShown.length} รายการ`, size: 'xs', color: C.muted, margin: 'lg' }] : []),
      ] : []),
      // Pictures that saved nothing: one line each kind, on this card instead of cards of their own.
      ...extrasBlock(extras, !rows.length && !wait, names),
    ] },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
      ...(buttons.length ? [{ type: 'box', layout: 'horizontal', spacing: 'sm', contents: buttons }] : []),
    ] },
    styles: { header: { backgroundColor: HEAD }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } } as LineMessage;
}
