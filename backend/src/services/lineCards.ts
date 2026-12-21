import { safeLineDestination } from '../../../shared/lineDestination.js';
import type { LineMessage } from './line.js';
import { LINE_TITLE_IMAGES, type LineTitleKey } from './lineTitleImages.js';

// Formal statement cards (owner, 2026-10-22: "clean แล้วก็ดูเป็นทางการ ... ไม่เอาน่ารักแล้ว", then "เพิ่ม
// ลิควิดการ์ด ... เกรเดียนต์ ... สีสันแบบทางการ", "รายจ่ายควรเป็นสีแดง", "มาสคอต ... ใช้ให้มันดูแบบคิวท์
// ทางการ"): a CI gradient header with the brand symbol, a category chip with an icon, the mascot as a
// standing free on the band (no frame), and the key amount, then white label/value rows.
// accent is the brand's deep orange, so white button text stays readable (about 4.9:1).
export const LINE_CARD_COLORS = {
  text: '#1C1917', muted: '#6B6560', accent: '#C24A16', positive: '#1D7347',
  negative: '#B42318', warning: '#A15C07', border: '#E7E5E4', subtle: '#F5F5F4', white: '#FFFFFF',
};
export type LineCardCharacter = 'expense' | 'income' | 'guide' | 'review' | 'working' | 'received' | 'spent' | 'cancelled' | 'saving' | 'withdraw' | 'report' | 'reminder' | 'urgent' | 'document' | 'welcome' | 'disconnected'
  | 'quotation' | 'invoice' | 'taxInvoice' | 'receipt' | 'receiptTaxInvoice';
export const MAX_LINE_ITEMS = 5;
const C = LINE_CARD_COLORS;
function excerpt(value: string, limit = 120): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

export function lineDivider() { return { type: 'separator', color: C.border, margin: 'lg' }; }
/** Colours outside the card palette (older cards picked their own) fall back to the text colour. */
export function lineTone(color?: string): string {
  return color && [C.text, C.muted, C.positive, C.negative, C.warning, C.accent].includes(color) ? color : C.text;
}
export function lineSection(text: string) {
  return { type: 'text', text, size: 'xs', weight: 'bold', color: C.muted, wrap: true, margin: 'xl' };
}

/**
 * The size for a headline amount: large, never so large that it breaks across lines beside the mascot
 * on a phone (owner, 2026-10-22: "−฿ 1,810.91" split in two at 3xl). LINE sizes: xxl 29, xl 22, lg 19.
 */
export function lineAmountSize(value: string): string {
  return value.length <= 9 ? 'xxl' : value.length <= 13 ? 'xl' : 'lg';
}

export function lineValueRow(label: string, value: string, opts?: { color?: string; bold?: boolean; size?: string; caption?: string }) {
  // Statement rows: label left, value right on one line. Amounts keep their natural width; names and
  // other text get two thirds and wrap there (never clipped). Only very long text goes under its label.
  const amount = /^[+\-−฿\d]/.test(value);
  const stacked = value.length > 40;
  return {
    type: 'box', layout: stacked ? 'vertical' : 'horizontal', spacing: 'md', margin: 'md',
    contents: [
      // A caption explains the label under it, inside the row, so every row keeps one left edge.
      opts?.caption
        ? { type: 'box', layout: 'vertical', flex: 1, contents: [
          { type: 'text', text: label, size: 'xs', color: C.muted, wrap: true },
          { type: 'text', text: opts.caption, size: 'xxs', color: C.muted, wrap: true },
        ] }
        : { type: 'text', text: label, size: 'xs', color: C.muted, flex: 1, wrap: true },
      { type: 'text', text: excerpt(value || '—', 240), size: opts?.size || 'sm', color: lineTone(opts?.color),
        weight: opts?.bold === false ? 'regular' : 'bold', flex: stacked ? 1 : amount ? 0 : 2,
        align: stacked ? 'start' : 'end', wrap: true },
    ],
  };
}

export function lineJobItem(item: { name: string; client?: string; amount: string; meta?: string; metaColor?: string }) {
  return {
    type: 'box', layout: 'vertical', margin: 'lg', spacing: 'xs',
    contents: [
      { type: 'box', layout: item.amount.length > 14 ? 'vertical' : 'horizontal', spacing: 'sm', contents: [
        { type: 'text', text: excerpt(item.name || 'ไม่ระบุชื่องาน'), size: 'sm', weight: 'regular', color: C.text, wrap: true, maxLines: 2, flex: 1 },
        { type: 'text', text: item.amount, size: 'sm', weight: 'bold', color: C.text, align: item.amount.length > 14 ? 'start' : 'end', flex: 0, wrap: true },
      ] },
      ...(item.client ? [{ type: 'text', text: excerpt(item.client), size: 'xs', color: C.muted, wrap: true, maxLines: 1 }] : []),
      ...(item.meta ? [{ type: 'text', text: excerpt(item.meta), size: 'xs', color: item.metaColor ? lineTone(item.metaColor) : C.muted, wrap: true }] : []),
    ],
  };
}

export function lineAppLink(path: string, label = 'ดูรายละเอียดในแอป'): { label: string; uri: string } | undefined {
  try {
    if (!process.env.APP_URL) return undefined;
    const origin = new URL(process.env.APP_URL);
    if (origin.protocol !== 'https:') return undefined;
    const target = new URL(path, origin.origin);
    if (target.origin !== origin.origin) return undefined;
    const destination = safeLineDestination(path);
    const liffId = process.env.LIFF_ID;
    if (destination && liffId && /^[A-Za-z0-9-]+$/.test(liffId)) {
      return { label, uri: `https://liff.line.me/${liffId}?openPath=${encodeURIComponent(destination)}` };
    }
    return { label, uri: target.href };
  } catch { return undefined; }
}

/** ดูใบรับรองแทนใบเสร็จ on a saved expense's card (owner, 2026-12-06: "แนบไปในการ์ดด้วยทุกอัน"): every expense has one, made by itself; opens the expense's
 *  substitute receipt form in the app, filled from the expense. `expense` is its id, or the path that opens it. */
export function lineReceiptLink(expense: string | undefined | null): { label: string; uri: string } | undefined {
  if (!expense) return undefined;
  const id = expense.startsWith('/') ? new URLSearchParams(expense.split('?')[1] ?? '').get('expense') : expense;
  if (!id || !/^[A-Za-z0-9_.-]{1,128}$/.test(id)) return undefined;
  return lineAppLink(`/incomeExpense?expense=${encodeURIComponent(id)}&receipt=1`, 'ดูใบรับรองแทนใบเสร็จ');
}

// One header per kind of event, all in the warm CI family (owner, 2026-11-14, after a first family in brick, caramel and green:
// "หลากสีจนไม่คุมธีม"): documents and notices on a deep header that steps from CI orange to rust to espresso
// (quotation → invoice → receipt), money in and out on a warm pastel. Flat, no gradients (2026-11-12). `amount` colours the
// key amount in the body; `tag` is the small status pill under the title. Every main button is CI orange (lineTone.ts).
export const LINE_CARD_THEMES = {
  brand: { center: '#C24A16', amount: '#C24A16', tagBg: '#FFD166', tagText: '#5A3A00' },
  // Rust: invoices and overdue notices.
  alert: { center: '#8A3315', amount: '#8A3315', tagBg: '#FFF1E8', tagText: '#8A3315' },
  // Espresso: receipts, money already in hand; the amount is the app's income green.
  espresso: { center: '#4E2A1C', amount: '#12804F', tagBg: '#FFD166', tagText: '#4E2A1C' },
  neutral: { center: '#3A302B', amount: '#1C1917', tagBg: '#FFFFFF', tagText: '#3A302B' },
  // Money out: a peach-pink header, a red pill and a red amount (owner: "รายจ่ายควรเป็นสีแดง", style A 2026-11-14).
  expense: { center: '#FCE1D9', amount: '#B3261E', tagBg: '#B3261E', tagText: '#FFFFFF' },
  // Money in: a warm pale green, a green pill and a green amount.
  positive: { center: '#E7EFD8', amount: '#12804F', tagBg: '#12804F', tagText: '#FFFFFF' },
} as const;
export type LineCardTheme = keyof typeof LINE_CARD_THEMES;
/** The brick the greeting band (with its office buildings) and the monthly report email were approved in; they keep it. */
export const LINE_BRICK = '#B8481A';
const PASTEL: ReadonlySet<LineCardTheme> = new Set(['expense', 'positive']);
// One category per card: its theme, its title picture in the CI typeface (lineTitleImages.ts, made by
// scripts/render-line-titles.mjs), and `pose`, the official mascot picture when it differs from the card type. `same`
// lists titles that only repeat the title picture, so they are not written again under it.
type Category = { theme: LineCardTheme; title: LineTitleKey; pose?: string; same?: string[] };
const CATEGORIES: Record<Exclude<LineCardCharacter, 'income' | 'expense'>, Category> = {
  guide: { theme: 'brand', title: 'assistant', pose: 'review' },
  welcome: { theme: 'brand', title: 'line', pose: 'review' },
  disconnected: { theme: 'neutral', title: 'line', pose: 'cancelled' },
  review: { theme: 'brand', title: 'review' },
  working: { theme: 'brand', title: 'work', same: ['งาน'] },
  // Money in: the squirrel in sunglasses with a coin, the liveliest official picture (owner: "น้องหน้านิ่งเกิน").
  received: { theme: 'positive', title: 'income', pose: 'guide', same: ['รับเงิน', 'รายรับ'] },
  spent: { theme: 'expense', title: 'expense', same: ['รายจ่าย'] },
  cancelled: { theme: 'neutral', title: 'update' },
  saving: { theme: 'positive', title: 'saving' },
  withdraw: { theme: 'expense', title: 'withdraw' },
  report: { theme: 'brand', title: 'report', same: ['รายงาน'] },
  reminder: { theme: 'brand', title: 'reminder', same: ['แจ้งเตือน'] },
  urgent: { theme: 'alert', title: 'reminder', same: ['แจ้งเตือน'] },
  document: { theme: 'brand', title: 'document', same: ['เอกสาร'] },
  // Each document reads apart at a glance (owner, 2026-11-14: "ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ... ควรทำให้มันต่างกัน").
  quotation: { theme: 'brand', title: 'quotation', pose: 'document', same: ['ใบเสนอราคา'] },
  invoice: { theme: 'alert', title: 'invoice', pose: 'reminder', same: ['ใบแจ้งหนี้'] },
  taxInvoice: { theme: 'alert', title: 'tax-invoice', pose: 'document', same: ['ใบกำกับภาษี'] },
  receipt: { theme: 'espresso', title: 'receipt', pose: 'received', same: ['ใบเสร็จรับเงิน', 'ใบเสร็จ'] },
  receiptTaxInvoice: { theme: 'espresso', title: 'receipt-tax-invoice', pose: 'received', same: ['ใบเสร็จรับเงิน/ใบกำกับภาษี', 'ใบเสร็จ / ใบกำกับภาษี'] },
};
/** The words of a card kind's title picture ("งาน", "รายจ่าย"): a title of exactly these is not written again under it. */
export function lineKindWords(character: LineCardCharacter): string {
  const requested = character === 'income' || character === 'expense' ? 'review' : character;
  return LINE_TITLE_IMAGES[CATEGORIES[requested].title].words;
}
/** The card kind for an app document type. */
export function documentCharacter(type: string): LineCardCharacter {
  return type === 'quotation' || type === 'invoice' || type === 'taxInvoice' || type === 'receipt' || type === 'receiptTaxInvoice' ? type : 'document';
}
// Titles that are a status of the kind already shown by the title picture: they become the pill, not a second heading.
const STATUS_TAGS: Record<string, string> = {
  'รายจ่ายใหม่': 'บันทึกแล้ว', 'บันทึกรายจ่ายแล้ว': 'บันทึกแล้ว', 'รับเงินแล้ว': 'รับเงินแล้ว',
  'บันทึกรับเงินแล้ว': 'บันทึกแล้ว', 'บันทึกรับเงินบางส่วนแล้ว': 'รับบางส่วนแล้ว',
};
const ON_DARK = { text: '#FFFFFF', soft: '#FFFFFFD9', ring: '#FFFFFF14', dot: '#FFFFFF10' };
const ON_LIGHT = { text: LINE_CARD_COLORS.text, soft: LINE_CARD_COLORS.muted };

/**
 * A finished record as a slim slip (owner, 2026-11-15, design B: "เอาแบบ B เลย"): no big header, a colour strip on the left
 * saying the kind (CI orange a job, red an expense, green money in, grey cancelled), a ✓ with what happened, then each
 * record by name with a line or two under it. Cards still waiting for a tap keep the full header, so the chat shows at a
 * glance what is done and what is not.
 */
export type DoneKind = 'job' | 'expense' | 'income' | 'document' | 'goal' | 'cancelled';
const DONE_COLOR: Record<DoneKind, string> = { job: LINE_CARD_THEMES.brand.center, expense: LINE_CARD_THEMES.expense.amount, income: LINE_CARD_THEMES.positive.amount, document: LINE_CARD_THEMES.brand.center, goal: LINE_CARD_THEMES.brand.center, cancelled: C.muted };
const DONE_WORD: Record<DoneKind, string> = { job: 'งาน', expense: 'รายจ่าย', income: 'รายรับ', document: 'เอกสาร', goal: 'เป้าหมาย', cancelled: 'ยกเลิก' };

/** A goal's progress bar (goals open to every plan, 2026-12-07): CI orange on a hairline track, green once reached. */
export function lineProgressBar(percent: number, margin = 'sm'): Record<string, unknown> {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  return { type: 'box', layout: 'vertical', height: '6px', cornerRadius: '3px', backgroundColor: '#EFEDEA', margin, contents: [
    { type: 'box', layout: 'vertical', height: '6px', cornerRadius: '3px', width: `${Math.max(pct > 0 ? 3 : 0, pct)}%`, backgroundColor: pct >= 100 ? C.positive : '#E65F2B', contents: [] },
  ] };
}
export function lineDoneCard(opts: {
  kind: DoneKind; status: string; altText: string;
  rows: { name: string; lines?: (string | null | undefined | false)[]; bad?: boolean;
    /** A last line with a tap at its right (a saved job's reminder with แก้ไขเวลา, owner 2026-12-22). */
    tail?: { text: string; link: { label: string; action: Record<string, unknown> } } }[];
  /** Figures under the records ("คงเหลือเดือนนี้"). */ extra?: { label: string; value: string; color?: string }[];
  /** Label-value lines right under the records: a saved job's client, value and pay day (owner, 2026-12-21). */
  facts?: { label: string; value: string; bold?: boolean; muted?: boolean }[];
  /** A LINE action of its own above the links: a saved job's แก้ไขเวลาเตือน (LINE's date-and-time picker). */
  picker?: Record<string, unknown>;
  more?: string; note?: string; footer?: { label: string; uri: string };
  /** A second button above the footer (a saved expense's ดูใบรับรองแทนใบเสร็จ). */
  action?: { label: string; uri: string };
  /** A saved goal's progress, a bar under its row. */
  progress?: number;
}): LineMessage {
  const color = DONE_COLOR[opts.kind];
  const buttons = [...(opts.picker ? [opts.picker] : []), ...[opts.action, opts.footer]
    .filter((item): item is { label: string; uri: string } => Boolean(item)).map(item => ({ type: 'uri', ...item }))];
  const mark = opts.kind === 'cancelled' ? '✕' : '✓';
  const rows = opts.rows.flatMap((row, at) => [
    ...(at > 0 ? [{ type: 'separator', color: C.border, margin: 'md' }] : []),
    { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: [
      { type: 'text', text: excerpt(row.name, 160), size: 'sm', weight: 'bold', color: C.text, wrap: true },
      ...(row.lines ?? []).filter((line): line is string => typeof line === 'string' && line.length > 0)
        .map(line => ({ type: 'text', text: excerpt(line, 200), size: 'xs', color: row.bad ? C.negative : C.muted, wrap: true })),
      ...(row.tail ? [{ type: 'box', layout: 'horizontal', spacing: 'md', contents: [
        { type: 'text', text: excerpt(row.tail.text, 120), size: 'xs', color: C.muted, flex: 1, wrap: true },
        { type: 'text', text: row.tail.link.label, size: 'xs', weight: 'bold', color: C.accent, flex: 0, action: row.tail.link.action },
      ] }] : []),
    ] },
  ]);
  return { type: 'flex', altText: opts.altText.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    body: { type: 'box', layout: 'horizontal', paddingAll: '0px', contents: [
      { type: 'box', layout: 'vertical', width: '6px', flex: 0, backgroundColor: color, contents: [] },
      { type: 'box', layout: 'vertical', flex: 1, paddingAll: '18px', paddingBottom: buttons.length ? '6px' : '18px', contents: [
        { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
          { type: 'box', layout: 'vertical', width: '22px', height: '22px', flex: 0, cornerRadius: '999px', backgroundColor: color, justifyContent: 'center', alignItems: 'center',
            contents: [{ type: 'text', text: mark, size: 'xs', weight: 'bold', color: C.white, align: 'center' }] },
          { type: 'text', text: excerpt(opts.status, 80), size: 'sm', weight: 'bold', color, flex: 1, wrap: true },
          { type: 'text', text: DONE_WORD[opts.kind], size: 'xs', color: C.muted, flex: 0, wrap: false },
        ] },
        ...rows,
        ...(opts.facts ?? []).map(fact => lineValueRow(fact.label, fact.value, { bold: fact.bold ?? false, color: fact.muted ? C.muted : undefined })),
        ...(opts.progress !== undefined ? [lineProgressBar(opts.progress, 'md')] : []),
        ...(opts.more ? [{ type: 'text', text: opts.more, size: 'xs', color: C.muted, margin: 'md', wrap: true }] : []),
        ...(opts.extra?.length ? [{ type: 'separator', color: C.border, margin: 'lg' },
          ...opts.extra.map(item => lineValueRow(item.label, item.value, { bold: true, color: item.color }))] : []),
        ...(opts.note ? [{ type: 'text', text: opts.note, size: 'xs', color: C.muted, margin: 'md', wrap: true }] : []),
        ...buttons.map((action, at) => ({ type: 'button', style: 'link', height: 'sm', color: C.accent, margin: at ? 'none' : 'sm', action })),
      ] },
    ] },
    styles: { body: { backgroundColor: C.white } },
  } };
}

export function lineCard(opts: {
  title: string; subtitle?: string; altText: string; body: any[];
  character?: LineCardCharacter;
  compact?: boolean;
  metric?: { label: string; value: string; note?: string; color?: string };
  footer?: { label: string; uri: string }; note?: string;
  /** The status pill under the title, e.g. แบบร่าง, สร้างแล้ว, บันทึกแล้ว. */
  tag?: string;
  /** 'secondary' when the card already has its own primary buttons (the 08:00 reminder). */
  footerStyle?: 'primary' | 'secondary';
  /** A look outside the card kinds (the greeting tour): one of the themes, a title picture and an official pose. */
  look?: { theme: LineCardTheme; title: LineTitleKey; pose: string };
}): LineMessage {
  const requested = opts.character || 'guide';
  // Legacy draft kinds do not imply that money has already changed hands.
  const character = requested === 'income' || requested === 'expense' ? 'review' : requested;
  const category: Category = opts.look ?? CATEGORIES[character];
  const themeKey = category.theme;
  const theme = LINE_CARD_THEMES[themeKey];
  const pastel = PASTEL.has(themeKey);
  const ink = pastel ? ON_LIGHT : ON_DARK;
  // The official mascot in the pose made for this event (/line/mascot-v6-*.png, never redrawn), small on the header's right.
  const mascot = lineAppLink(`/line/mascot-v6-${category.pose || character}.png`)?.uri;
  const picture = LINE_TITLE_IMAGES[category.title];
  // A title that only repeats the kind is not written again; a status title becomes the pill.
  const statusTag = STATUS_TAGS[opts.title];
  const tag = opts.tag || statusTag;
  const repeats = !!statusTag || category.same?.includes(opts.title) || picture.words === opts.title
    || (!!opts.tag && opts.title.includes(picture.words));
  // Every card's header is short (owner, 2026-12-07: "ปรับการ์ดทุกการ์ด ... เอาการ์ดอันเล็กๆ"), the way the รายรับ/รายจ่าย
  // cards are: the kind in words with its status pill, the title and one quiet line under it, the squirrel small on the right.
  const words = { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
    { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
      { type: 'text', text: picture.words, size: 'md', weight: 'bold', color: ink.text, flex: 0, wrap: false },
      ...(tag ? [{ type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: theme.tagBg, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
        contents: [{ type: 'text', text: tag, size: 'xxs', weight: 'bold', color: theme.tagText, wrap: false }] }] : []),
    ] },
    ...(repeats ? [] : [{ type: 'text', text: opts.title, size: 'sm', weight: 'bold', color: ink.text, wrap: true }]),
    ...(opts.subtitle ? [{ type: 'text', text: opts.subtitle, size: 'xxs', color: ink.soft, wrap: true }] : []),
  ] };
  const metric = opts.metric ? [
    { type: 'box', layout: 'vertical', spacing: 'xs', contents: [
      { type: 'text', text: opts.metric.label, size: 'xs', color: C.muted, wrap: true },
      // The key amount in the card's own colour; its sign tells in or out.
      { type: 'text', text: opts.metric.value, size: lineAmountSize(opts.metric.value), weight: 'bold', color: opts.metric.color ? lineTone(opts.metric.color) : theme.amount, wrap: true },
      ...(opts.metric.note ? [{ type: 'text', text: opts.metric.note, size: 'xs', color: C.muted, wrap: true }] : []),
    ] },
    { type: 'separator', color: C.border, margin: 'lg' },
  ] : [];
  const rest = opts.body[0]?.type === 'separator' ? opts.body.slice(1) : opts.body;
  return { type: 'flex', altText: opts.altText.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'horizontal', paddingStart: '18px', paddingEnd: '12px', paddingTop: '10px', paddingBottom: '10px', backgroundColor: theme.center, alignItems: 'center', contents: [
      words,
      ...(mascot ? [{ type: 'image', url: mascot, size: '44px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
    ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '16px', contents: [
      ...metric,
      ...rest,
      ...(opts.note ? [{ type: 'separator', color: C.border, margin: 'xl' }, { type: 'text', text: opts.note, size: 'xs', color: C.muted, wrap: true, margin: 'lg' }] : []),
    ] },
    ...(opts.footer ? { footer: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '0px', contents: [
      opts.footerStyle === 'secondary'
        ? { type: 'button', style: 'secondary', color: C.subtle, height: 'sm', action: { type: 'uri', ...opts.footer } }
        : { type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', ...opts.footer } },
    ] } } : {}),
    styles: { header: { backgroundColor: theme.center }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } };
}

/**
 * A card for money in or out (owner, 2026-12-07, design B: "ชอบแบบ B"): a short header in the record's colour (green money in,
 * red money out) that says what it records in words, บันทึกรายรับ / บันทึกรายจ่าย, with its status pill and the official
 * squirrel small on the right; then the amount, the name and client, and every other detail as label · value rows ("มันต้อง
 * รายงานทุกๆอย่าง ... หมวดหมู่"); then its buttons. The header stays small ("ไม่ต้องขอบใหญ่").
 */
export type MoneyKind = 'income' | 'expense';
const MONEY = {
  income: { color: '#12804F', words: 'บันทึกรายรับ', under: 'เงินเข้าบัญชี', pose: 'received' },
  expense: { color: '#B3261E', words: 'บันทึกรายจ่าย', under: 'เงินออกจากบัญชี', pose: 'spent' },
} as const;
export type LineButton = { label: string; style: 'primary' | 'secondary'; flex?: number;
  action: { type: 'postback'; data: string; displayText?: string } | { type: 'uri'; uri: string } | { type: 'message'; text: string } };
export function lineMoneyCard(opts: {
  kind: MoneyKind; tag: string; altText: string;
  amount?: { label: string; value: string };
  name?: string; client?: string;
  rows: { label: string; value: string }[];
  note?: string; buttons: LineButton[];
  /** Buttons one under another (long labels such as ดูใบรับรองแทนใบเสร็จ). */ stack?: boolean;
}): LineMessage {
  const look = MONEY[opts.kind];
  const mascot = lineAppLink(`/line/mascot-v6-${look.pose}.png`)?.uri;
  const head = { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', justifyContent: 'center', contents: [
    { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
      { type: 'text', text: look.words, size: 'md', weight: 'bold', color: C.white, flex: 0, wrap: false },
      { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: C.white, paddingStart: '8px', paddingEnd: '8px', paddingTop: '2px', paddingBottom: '2px',
        contents: [{ type: 'text', text: opts.tag, size: 'xxs', weight: 'bold', color: look.color, wrap: false }] },
    ] },
    { type: 'text', text: look.under, size: 'xxs', color: ON_DARK.soft, wrap: false },
  ] };
  const rows = opts.rows.map(row => lineValueRow(row.label || 'รายละเอียด', row.value || '—', { bold: false }));
  const named = opts.name || opts.client;
  return { type: 'flex', altText: opts.altText.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'horizontal', paddingStart: '18px', paddingEnd: '12px', paddingTop: '10px', paddingBottom: '10px', backgroundColor: look.color, alignItems: 'center', contents: [
      head,
      ...(mascot ? [{ type: 'image', url: mascot, size: '44px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
    ] },
    body: { type: 'box', layout: 'vertical', paddingAll: '18px', paddingTop: '14px', contents: [
      ...(opts.amount ? [
        { type: 'text', text: opts.amount.label, size: 'xs', color: C.muted, wrap: true },
        { type: 'text', text: opts.amount.value, size: lineAmountSize(opts.amount.value), weight: 'bold', color: look.color, wrap: true },
      ] : []),
      ...(opts.name ? [{ type: 'text', text: excerpt(opts.name, 200), size: 'md', weight: 'bold', color: C.text, wrap: true, margin: opts.amount ? 'md' : 'none' }] : []),
      ...(opts.client ? [{ type: 'text', text: excerpt(opts.client, 200), size: 'xs', color: C.muted, wrap: true }] : []),
      ...((opts.amount || named) && rows.length ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      ...rows,
      ...(opts.note ? [{ type: 'separator', color: C.border, margin: 'lg' }, { type: 'text', text: opts.note, size: 'xxs', color: C.muted, wrap: true, margin: 'md' }] : []),
    ] },
    ...(opts.buttons.length ? { footer: { type: 'box', layout: opts.stack ? 'vertical' : 'horizontal', spacing: 'sm', paddingAll: '18px', paddingTop: '0px', contents: opts.buttons.map(button => ({
      type: 'button', style: button.style, color: button.style === 'primary' ? C.accent : C.subtle, height: 'sm', ...(opts.stack ? {} : { flex: button.flex ?? 1 }),
      action: { ...button.action, label: button.label },
    })) } } : {}),
    styles: { header: { backgroundColor: look.color }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } };
}
