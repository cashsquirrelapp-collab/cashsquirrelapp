import type { BoardCoverId } from '../../../shared/boardLook.js';
import { LINE_CARD_COLORS, lineAmountSize, lineAppLink, lineJobSquare, lineValueRow } from './lineCards.js';
import { JOB_PICTURE, jobPictureUrl } from './lineJobPicture.js';
import { BAND_EDGE } from './lineScenes.js';
import type { LineMessage } from './line.js';
import { factRow, type JobNow, type JobNowFact } from './lineJobNow.js';

// A record saved at once, said in LINE (owner, 2026-12-22, after the plain slips: "การ์ดในการเพิ่มงานกูอยากให้มันดูมีสีสันมากกว่านี้หน่อย
// มันไม่มีสีสันไม่มีเอกลักษณ์เหมือนรายจ่าย ถ้ารายจ่าย 1 รายการก็ไม่ค่อยมีสีสันเหมือนกัน กูอยากให้ออกแบบ UI ใหม่ให้หน่อย"). The card of
// many records saved at once (ai/lineEntrySaved.ts) is the one he likes: a picture head on the CI band with a prop and the
// official squirrel, then each record with its kind pill and its amount signed and coloured. One job, one expense and one
// payment now come the same way, each with a head of its own (scripts/render-line-saved-card.mts): บันทึกงานแล้ว with a job
// sheet and the squirrel at work, จดรายจ่ายแล้ว with a receipt, รับเงินเข้าแล้ว with banknotes. The record stays text, since LINE
// writes text in the phone's own font: the kind pill, the amount large in its colour, the name and client, then every saved
// fact as a label-value line, a job's delivery reminder in a cream box with แก้ไขเวลา, and the buttons.
// Since 2026-12-23 ("การ์ดในไลน์ ... ให้มันสมูทมากกว่านี้แล้วก็มีรูปภาพ") saved work wears the job's own photograph, the one it has on the board
// (lineJobPicture.ts), its name and client written on it, and under it the two things asked first: how much, and when it comes.

const C = LINE_CARD_COLORS;
export type SavedCardKind = 'job' | 'expense' | 'income';
/** Pictures drawn by scripts/render-line-saved-card.mts; a new name (-vN) whenever their look changes, since LINE keeps pictures by address. */
export const SAVED_HEADS = {
  job: { file: '/line/saved-card/job-v1.png', width: 900, height: 336 },
  expense: { file: '/line/saved-card/expense-v1.png', width: 900, height: 336 },
  income: { file: '/line/saved-card/income-v1.png', width: 900, height: 336 },
} as const;
/** The head of a card of several records of more than one kind (the picture of ai/lineEntrySaved.ts). */
const MIXED_HEAD = { file: '/line/saved-card/head-v1.png', width: 900, height: 336 };
const CLOCK = '/line/reminder-clock-v1.png';
/** Each kind's colour for its amount and pill: CI orange work, red money out, green money in (the many-records card's pills). */
export const SAVED_TONE: Record<SavedCardKind, { color: string; fill: string; words: string; pill: string }> = {
  job: { color: C.accent, fill: '#FBEDE6', words: 'บันทึกงานแล้ว', pill: 'งานใหม่' },
  expense: { color: C.negative, fill: '#FBEAE8', words: 'จดรายจ่ายแล้ว', pill: 'รายจ่าย' },
  income: { color: C.positive, fill: '#E7F2EB', words: 'รับเงินเข้าแล้ว', pill: 'รายรับ' },
};
const REMINDER_FILL = '#FFF4EC';
const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);
/** "฿ 800" (the app's formatCurrency) and "฿800" read the same on every card. */
const tight = (amount: string) => amount.replace(/฿\s+/g, '฿');

/** `day`: when the money comes, beside the amount on a card with the job's photograph. */
export interface SavedFact { label: string; value: string; bold?: boolean; muted?: boolean; color?: string; day?: boolean;
  /** Drawn as it is on the board: a status on its own colour (lineJobNow.ts). */ as?: JobNowFact }
/** A saved job's status and day, and whether the money came where the card does not say it otherwise (owner, 2026-12-24: the four columns of the computer's table). */
export const savedJobNow = (now: JobNow, paid = true): SavedFact[] => [['สถานะ', now.status] as const, ['กำหนดส่ง', now.due] as const, ...(paid ? [['การรับเงิน', now.paid] as const] : [])]
  .map(([label, fact]) => ({ label, value: fact.text, as: fact }));
export interface SavedReminder { label: string; when: string; action?: Record<string, unknown> }
export interface SavedButton { label: string; action: Record<string, unknown>; primary?: boolean }

function pill(text: string, tone: { color: string; fill: string }) {
  return { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '999px', backgroundColor: tone.fill, paddingAll: '3px', paddingStart: '10px', paddingEnd: '10px',
    contents: [{ type: 'text', text: clip(text, 24), size: 'xxs', weight: 'bold', color: tone.color }] };
}

/** The job's delivery reminder: a cream box, the clock, when it comes, and แก้ไขเวลา (the whole box opens LINE's picker). */
function reminderBox(reminder: SavedReminder, margin = 'lg', compact = false) {
  // In a list, one line in the cream box (a card holds more records that way): "เตือนส่งงาน พ. 23 ธ.ค. 09:00 น.  แก้ไขเวลา".
  if (compact) return { type: 'box', layout: 'vertical', margin, cornerRadius: '10px', backgroundColor: REMINDER_FILL, paddingAll: '8px', paddingStart: '12px',
    ...(reminder.action ? { action: reminder.action } : {}), contents: [{ type: 'text', size: 'xs', wrap: true, contents: [
      { type: 'span', text: `${clip(reminder.label, 40)} `, color: C.muted },
      { type: 'span', text: clip(reminder.when, 60), weight: 'bold', color: C.text },
      ...(reminder.action ? [{ type: 'span', text: '  แก้ไขเวลา', weight: 'bold', color: C.accent }] : []),
    ] }] };
  const clock = lineAppLink(CLOCK)?.uri;
  return { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', margin, cornerRadius: '12px', backgroundColor: REMINDER_FILL,
    paddingAll: '12px', ...(reminder.action ? { action: reminder.action } : {}), contents: [
      ...(clock ? [{ type: 'image', url: clock, size: '28px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 }] : []),
      { type: 'box', layout: 'vertical', flex: 1, contents: [
        { type: 'text', text: clip(reminder.label, 40), size: 'xxs', color: C.muted, wrap: true },
        { type: 'text', text: clip(reminder.when, 60), size: 'sm', weight: 'bold', color: C.text, wrap: true },
      ] },
      ...(reminder.action ? [{ type: 'text', text: 'แก้ไขเวลา', size: 'xs', weight: 'bold', color: C.accent, flex: 0, wrap: false }] : []),
    ] };
}

/** The picture head; without pictures (no app address), the CI band written in text. */
function head(picture: { file: string; width: number; height: number }, words: string) {
  const url = lineAppLink(picture.file)?.uri;
  if (url) return { hero: { type: 'image', url, size: 'full', aspectRatio: `${picture.width}:${picture.height}`, aspectMode: 'cover' } };
  return { header: { type: 'box', layout: 'vertical', paddingAll: '18px', backgroundColor: C.accent, contents: [
    { type: 'text', text: words, size: 'lg', weight: 'bold', color: C.white, wrap: true },
  ] } };
}

/** How much of a name the photograph holds (two lines); a longer one is written in full under it as well. */
const NAME_ON_PHOTO = 42;
/** The top of a saved job's card: its photograph, what happened, the squirrel at work, and the name and client at the foot of it. */
function photoHead(url: string, words: string, name: string, under?: { text: string; muted?: boolean } | null) {
  const mascot = lineAppLink('/line/mascot-v6-working.png')?.uri, edge = lineAppLink(BAND_EDGE.file)?.uri;
  return { hero: { type: 'box', layout: 'vertical', paddingAll: '0px', contents: [
    { type: 'image', url, size: 'full', aspectRatio: `${JOB_PICTURE.width}:${JOB_PICTURE.height + 54}`, aspectMode: 'cover' },
    { type: 'box', layout: 'vertical', position: 'absolute', offsetTop: '0px', offsetBottom: '0px', offsetStart: '0px', offsetEnd: '0px', justifyContent: 'flex-end',
      paddingStart: '20px', paddingEnd: mascot ? '72px' : '20px', paddingBottom: '15px',
      background: { type: 'linearGradient', angle: '0deg', startColor: '#0C0A09D9', centerColor: '#0C0A0999', centerPosition: '55%', endColor: '#0C0A091A' }, contents: [
        { type: 'text', text: clip(name, 160), size: 'lg', weight: 'bold', color: C.white, wrap: true, maxLines: 2 },
        ...(under?.text ? [{ type: 'text', text: clip(under.text, 120), size: 'xs', color: '#FFFFFFE6', wrap: false }] : []),
      ] },
    { type: 'box', layout: 'vertical', position: 'absolute', offsetTop: '12px', offsetStart: '20px', cornerRadius: '999px', backgroundColor: '#FFD166', paddingAll: '3px', paddingStart: '10px', paddingEnd: '10px',
      contents: [{ type: 'text', text: `✓ ${words}`, size: 'xxs', weight: 'bold', color: '#5A3A00' }] },
    ...(edge ? [{ type: 'box', layout: 'vertical', position: 'absolute', offsetBottom: '0px', offsetStart: '0px', offsetEnd: '0px', contents: [
      { type: 'image', url: edge, size: 'full', aspectRatio: `${BAND_EDGE.width}:${BAND_EDGE.height}`, aspectMode: 'cover' }] }] : []),
    ...(mascot ? [{ type: 'box', layout: 'vertical', position: 'absolute', offsetBottom: '5px', offsetEnd: '12px', width: '56px', contents: [
      { type: 'image', url: mascot, size: '56px', aspectRatio: '1:1', aspectMode: 'fit' }] }] : []),
  ] } };
}

function footer(buttons: SavedButton[]) {
  if (!buttons.length) return {};
  // Short labels side by side; a long one (ดูใบรับรองแทนใบเสร็จ) puts them one under another. The main one is CI orange.
  const stacked = buttons.length > 1 && buttons.some(button => [...button.label].length > 10);
  return { footer: { type: 'box', layout: stacked ? 'vertical' : 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '4px', contents: buttons.map(button => ({
    type: 'button', style: button.primary ? 'primary' : 'secondary', color: button.primary ? C.accent : C.subtle, height: 'sm', ...(stacked ? {} : { flex: 1 }),
    action: { ...button.action, label: clip(button.label, 20) },
  })) } };
}

/** One record saved at once: its head, the kind pill, the amount, the name and client, the facts, the reminder, the buttons. */
export function lineSavedCard(opts: {
  kind: SavedCardKind; altText: string;
  /** The job's own photograph (lineJobPicture.ts); without one, the kind's drawn head. */
  cover?: BoardCoverId | null;
  /** The pill's word and colour when it differs from the kind's (a job already paid: รับเงินแล้ว in green). */
  tag?: { text: string; tone?: SavedCardKind };
  /** Beside the pill, quiet: the category of an expense, the kind of work. */
  label?: string | null;
  amount: string; name: string;
  /** Under the name: the client, or "ไม่มีชื่อลูกค้า" greyed. */
  under?: { text: string; muted?: boolean } | null;
  facts?: SavedFact[];
  reminder?: SavedReminder | null;
  /** A note in its own quiet line (a reminder that could not be set). */
  note?: string | null;
  /** Figures under a line ("คงเหลือเดือนนี้"). */
  extra?: { label: string; value: string; color?: string }[];
  buttons: SavedButton[];
}): LineMessage {
  const tone = SAVED_TONE[opts.kind];
  const tagTone = SAVED_TONE[opts.tag?.tone ?? opts.kind];
  const photo = opts.cover ? jobPictureUrl(opts.cover) : undefined;
  const day = photo ? (opts.facts ?? []).find(fact => fact.day && fact.value) : undefined;
  const facts = (opts.facts ?? []).filter(fact => fact.value && fact !== day);
  const amount = tight(opts.amount);
  // On a photograph: the kind of work, then the amount and the day side by side. On a drawn head: the pill, the amount, the name.
  const lead = photo ? [
    ...([...opts.name].length > NAME_ON_PHOTO ? [{ type: 'text', text: clip(opts.name, 160), size: 'sm', weight: 'bold', color: C.text, wrap: true, margin: 'sm' }] : []),
    { type: 'box', layout: 'horizontal', spacing: 'lg', margin: 'sm', contents: [
      { type: 'box', layout: 'vertical', flex: day ? 5 : 1, contents: [
        { type: 'text', text: 'มูลค่างาน', size: 'xs', color: C.muted },
        { type: 'text', text: clip(amount, 24), size: day && [...amount].length > 9 ? 'lg' : 'xl', weight: 'bold', color: tone.color, wrap: false },
      ] },
      ...(day ? [{ type: 'separator', color: C.border }, { type: 'box', layout: 'vertical', flex: 5, contents: [
        { type: 'text', text: day.label, size: 'xs', color: C.muted },
        { type: 'text', text: clip(day.value, 60), size: 'sm', weight: 'bold', color: C.text, wrap: true, margin: 'sm' },
      ] }] : []),
    ] },
  ] : [
    { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
      pill(opts.tag?.text ?? tone.pill, tagTone),
      ...(opts.label ? [{ type: 'text', text: clip(opts.label, 40), size: 'xs', color: C.muted, flex: 1, wrap: false }] : [{ type: 'filler' }]),
    ] },
    { type: 'text', text: clip(amount, 24), size: lineAmountSize(amount), weight: 'bold', color: tone.color, margin: 'md', wrap: false },
    { type: 'text', text: clip(opts.name, 160), size: 'md', weight: 'bold', color: C.text, wrap: true, margin: 'xs' },
    ...(opts.under?.text ? [{ type: 'text', text: clip(opts.under.text, 120), size: 'xs', color: opts.under.muted ? '#A8A29E' : C.muted, wrap: true }] : []),
  ];
  const rows = photo && opts.label ? [{ label: 'ประเภทงาน', value: opts.label }, ...facts] : facts;
  return { type: 'flex', altText: opts.altText.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    ...(photo ? photoHead(photo, tone.words, opts.name, opts.under) : head(SAVED_HEADS[opts.kind], tone.words)),
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '8px', paddingBottom: opts.buttons.length ? '12px' : '20px', contents: [
      ...lead,
      ...(rows.length ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      ...rows.map((fact: SavedFact) => fact.as ? factRow(fact.label, fact.as) : lineValueRow(fact.label, fact.value, { bold: fact.bold ?? false, color: fact.muted ? C.muted : fact.color })),
      ...(opts.reminder ? [reminderBox(opts.reminder)] : []),
      ...(opts.note ? [{ type: 'text', text: clip(opts.note, 200), size: 'xs', color: C.muted, margin: 'md', wrap: true }] : []),
      ...(opts.extra?.length ? [{ type: 'separator', color: C.border, margin: 'lg' },
        ...opts.extra.map(item => lineValueRow(item.label, item.value, { bold: true, color: item.color }))] : []),
    ] },
    ...footer(opts.buttons),
    styles: { header: { backgroundColor: C.accent }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } } as LineMessage;
}

export interface SavedListRow {
  kind: SavedCardKind; name: string; amount: string;
  /** Beside the pill, quiet: the category, the client. */ label?: string | null;
  /** Quiet lines under the name: when the money comes, the day. */ lines?: (string | null | undefined)[];
  reminder?: SavedReminder | null;
  /** The job's small photograph; null when it has none but others here do. */ picture?: string | null;
}

/** Several records saved at once, as one card (owner, 2026-12-17 and 2026-12-21): the kind's head (the many-records head when
 *  the kinds are mixed), each record as on the many-records card, short lines under it, a job's reminder in its cream box. */
export function lineSavedListCard(opts: ListOptions): LineMessage {
  // As many records as one card holds (LINE refuses a card past its size outright, 2026-12-21); the rest are counted and open
  // in the app.
  for (let count = opts.rows.length; count > 1; count -= 1) {
    const card = savedListCard(opts, count);
    if (lineBytes((card as { contents?: unknown }).contents) <= BUBBLE_BYTES) return card;
  }
  return savedListCard(opts, 1);
}
/** Measured as LINE does: every character outside ASCII as an escaped \uXXXX, six bytes (ai/lineEntrySaved.ts). */
export const BUBBLE_BYTES = 28_000;
export const lineBytes = (value: unknown) => { const json = JSON.stringify(value); let bytes = 0; for (let at = 0; at < json.length; at += 1) bytes += json.charCodeAt(at) < 128 ? 1 : 6; return bytes; };

/** `head`: the kind whose head the card wears (a list of jobs, some paid already, is still the work head); otherwise the rows'
 *  one kind, or the many-records head when they differ. */
interface ListOptions { altText: string; rows: SavedListRow[]; totals?: { text: string; kind: SavedCardKind }[]; buttons: SavedButton[]; head?: SavedCardKind }
function savedListCard(opts: ListOptions, count: number): LineMessage {
  const kinds = new Set(opts.rows.map(row => row.kind));
  const only = opts.head ?? (kinds.size === 1 ? [...kinds][0] : null);
  const more = opts.rows.length > count ? `อีก ${opts.rows.length - count} รายการ ดูในแอป` : undefined;
  const rows = opts.rows.slice(0, count).flatMap((row, at) => {
    const tone = SAVED_TONE[row.kind];
    const lines = (row.lines ?? []).filter((line): line is string => typeof line === 'string' && line.length > 0);
    const words = [
      { type: 'box', layout: 'horizontal', spacing: 'sm', alignItems: 'center', contents: [
        pill(tone.pill, tone),
        ...(row.label ? [{ type: 'text', text: clip(row.label, 40), size: 'xs', color: C.muted }] : []),
      ] },
      { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [
        { type: 'text', text: clip(`${at + 1}. ${row.name}`, 70), size: 'md', weight: 'bold', color: C.text, wrap: true, maxLines: 2 },
        { type: 'text', text: clip(tight(row.amount), 20), size: 'md', weight: 'bold', color: tone.color, flex: 0, align: 'end' },
      ] },
    ];
    return [
      ...(at ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      { type: 'box', layout: 'vertical', spacing: 'sm', margin: at ? 'lg' : 'none', contents: [
        ...(row.picture === undefined ? words : [{ type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', contents: [
          lineJobSquare(row.picture, row.name, 48), { type: 'box', layout: 'vertical', spacing: 'sm', flex: 1, contents: words }] }]),
        ...lines.map(line => ({ type: 'text', text: clip(line, 120), size: 'xs', color: C.muted, wrap: true })),
        ...(row.reminder ? [reminderBox(row.reminder, 'sm', true)] : []),
      ] },
    ];
  });
  return { type: 'flex', altText: opts.altText.slice(0, 400), contents: {
    type: 'bubble', size: 'mega',
    ...head(only ? SAVED_HEADS[only] : MIXED_HEAD, only ? SAVED_TONE[only].words : 'จดให้เรียบร้อย'),
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '8px', paddingBottom: opts.buttons.length ? '12px' : '20px', contents: [
      ...rows,
      ...(more ? [{ type: 'text', text: more, size: 'xs', color: C.muted, margin: 'lg', wrap: true }] : []),
      ...(opts.totals?.length ? [{ type: 'separator', color: C.text, margin: 'xl' },
        { type: 'box', layout: 'horizontal', margin: 'lg', alignItems: 'center', contents: [
          { type: 'text', text: `รวม ${opts.rows.length} รายการ`, size: 'sm', weight: 'bold', color: C.text, flex: 1 },
          { type: 'box', layout: 'vertical', flex: 0, spacing: 'xs', contents: opts.totals.map(total =>
            ({ type: 'text', text: total.text, size: 'md', weight: 'bold', color: SAVED_TONE[total.kind].color, align: 'end', wrap: false })) },
        ] }] : []),
    ] },
    ...footer(opts.buttons),
    styles: { header: { backgroundColor: C.accent }, body: { backgroundColor: C.white }, footer: { backgroundColor: C.white } },
  } } as LineMessage;
}

/** "฿1,250.50" → 1250.5; anything else → null (the totals line leaves it out). */
export function amountOf(text: string | null | undefined): number | null {
  const figure = String(text ?? '').match(/-?[\d,]+(?:\.\d+)?/);
  if (!figure) return null;
  const value = Number(figure[0].replace(/,/g, ''));
  return Number.isFinite(value) ? Math.abs(value) : null;
}
export const bahtText = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
