import { aiQuestionMessage, pendingAiQuestions } from '../services/lineAiQuestions.js';
import { documentCharacter, lineAppLink, lineCard, lineKindWords, lineMoneyCard, lineValueRow, LINE_CARD_COLORS, type DoneKind, type LineCardCharacter } from '../services/lineCards.js';
import type { LineMessage } from '../services/line.js';
import type { AssistantCard } from './types.js';
import { formatTHB } from './moneyChart.js';
import { featureNavigation, NAVIGATION_TOOLS } from './navigation.js';
import { OFFICIAL_LINKS, isOfficialUrl } from './accounting/officialLinks.js';

// เลขากระรอก answers in LINE (owner, 2026-10-24: "ส่วนของ LINE AI ยังไม่เชื่อม ทำให้มันเชื่อมด้วย"). LINE shows
// neither Markdown nor tables, so an answer becomes short plain lines, and the chat's cards become the app's own
// formal LINE cards. A confirmation card gets ยืนยัน / ยกเลิก buttons that come back as `ai:confirm:<id>` /
// `ai:cancel:<id>` postbacks; nothing is saved before the user presses ยืนยัน.

const LINE_MAX_MESSAGES = 5;
const LINE_TEXT_MAX = 4800;
// A Flex bubble is limited to 30 KB. Stay below it and keep a single review readable on a phone.
// https://developers.line.biz/en/reference/messaging-api/#bubble
const CONFIRM_MAX_BYTES = 24_000;
const CONFIRM_MAX_ROWS = 24;
const CONFIRM_MAX_TEXT = 2000;

const MONEY_CELL = /฿\s*-?[\d,]|-?[\d,]+(\.\d+)?\s*บาท$/;
const MAX_LIST_ITEMS = 5;

/** One table row as a LINE item, "• name · amount · the other cells" (itemLines lays it out for a phone). */
function rowItem(cells: string[]): string {
  const [name, ...rest] = cells;
  const moneyAt = rest.findIndex(cell => MONEY_CELL.test(cell));
  const money = moneyAt >= 0 ? rest.splice(moneyAt, 1)[0] : '';
  return `• ${[name, money, ...rest].filter(Boolean).join(' · ')}`;
}

// A list item laid out for a phone's LINE bubble (owner, 2026-11-06: "ฝากเรียงคำพูดในไลน์หน่อย ข้อความแต่ละอันบางทีแอบ
// อ่านยากมาก": "• ตัดคลิปคุณหมอ คลิป 2 · ฿1,000 · 7 พ.ย. 2569" wrapped in the middle of its date). The name stays on
// the item's own line; the amount and the rest go on indented lines below, as many to a line as fit; this year's
// dates drop the year. A LINE bubble holds about 30 Thai characters a line; 27 leaves room for the indent.
const ITEM_WIDTH = 27;
const ITEM_SEPARATOR = /\s+[·—–]\s+/;
const THAI_MONTH_DATE = /(\d{1,2}\s(?:ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)\.)\s?(25\d{2})/g;
/** How wide a line looks: Thai vowel and tone marks above or below a letter take no room of their own. */
const visibleLength = (text: string) => text.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
const itemMarker = (line: string) => /^(•|\d{1,2}[.)])\s/.exec(line)?.[0] ?? null;

function itemLines(line: string, continuation: string[], buddhistYear: number, split: boolean): string[] {
  const marker = itemMarker(line)!;
  const [name, ...details] = line.slice(marker.length).split(ITEM_SEPARATOR).map(part => part.trim()).filter(Boolean);
  const rest = [...details, ...continuation.map(text => text.trim())]
    .map(text => text.replace(THAI_MONTH_DATE, (whole, day: string, year: string) => (Number(year) === buddhistYear ? day : whole)));
  if (!rest.length || (!split && visibleLength(`${marker}${[name, ...rest].join(' · ')}`) <= ITEM_WIDTH)) {
    return [`${marker}${[name, ...rest].join(' · ')}`];
  }
  const packed: string[] = [];
  for (const part of rest) {
    const last = packed[packed.length - 1];
    if (last && visibleLength(`${last} · ${part}`) <= ITEM_WIDTH) packed[packed.length - 1] = `${last} · ${part}`;
    else packed.push(part);
  }
  return [`${marker}${name}`, ...packed.map(text => `   ${text}`)];
}

/** Lays out every list item. When one item of a list needs two lines, every item of it takes the same shape, with a
 *  blank line between them, so a list never mixes one-line and two-line items. */
function layoutItems(lines: string[], now: Date): string[] {
  const buddhistYear = new Date(now.getTime() + 7 * 3600_000).getUTCFullYear() + 543;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!itemMarker(lines[i])) { out.push(lines[i]); continue; }
    const raw: { head: string; continuation: string[] }[] = [];
    while (i < lines.length && itemMarker(lines[i])) {
      const head = lines[i];
      const continuation: string[] = [];
      while (i + 1 < lines.length && isContinuation(lines[i + 1])) { continuation.push(lines[i + 1]); i += 1; }
      raw.push({ head, continuation });
      i += 1;
    }
    i -= 1;
    // "• …และอีก 3 รายการ ดูต่อในแอป" is the count of the rest, not an item to lay out.
    const shape = (split: boolean) => raw.map(item => (item.head.startsWith('• …') ? [item.head] : itemLines(item.head, item.continuation, buddhistYear, split)));
    const natural = shape(false);
    const spaced = natural.some(item => item.length > 1);
    const items = spaced ? shape(true) : natural;
    items.forEach((item, at) => { if (spaced && at > 0) out.push(''); out.push(...item); });
  }
  return out;
}

/** "1. ลูกค้าคือใคร  2. ส่งงานแล้วหรือยัง" written on one line becomes one question per line. */
function splitInlineList(line: string): string[] {
  if (!/(^|\s)1[.)]\s/.test(line) || !/\s2[.)]\s/.test(line)) return [line];
  // Split only where the numbering continues (2, 3, 4…), so "เครดิต 15, 30) วัน" stays whole.
  const parts: string[] = [];
  let expected = 2;
  let from = 0;
  for (const match of line.matchAll(/\s+(\d{1,2})[.)]\s/g)) {
    if (Number(match[1]) !== expected) continue;
    parts.push(line.slice(from, match.index));
    from = match.index! + match[0].length - match[0].trimStart().length;
    expected += 1;
  }
  parts.push(line.slice(from));
  // "ขอรายละเอียดครับ 1. ลูกค้า": the lead-in keeps its own line.
  const lead = /^(.*?\S)\s+(1[.)]\s.*)$/.exec(parts[0]);
  if (lead && !/^1[.)]\s/.test(parts[0])) parts.splice(0, 1, lead[1], lead[2]);
  return parts.map(part => part.trim()).filter(Boolean);
}

/** A long paragraph becomes one sentence per line (Thai has no full stop: split after ครับ/ค่ะ, ! or ?). */
function sentenceLines(line: string): string[] {
  if (line.length <= 90 || /^\s*(•|\d{1,2}[.)]\s)/.test(line)) return [line];
  return line.split(/(?<=ครับ|ค่ะ|คะ|[!?])\s+(?=\S)|(?<=[a-z0-9)]\.)\s+(?=[A-Z])/u).map(part => part.trim()).filter(Boolean);
}

const isItem = (line: string) => line.startsWith('• ');
const isContinuation = (line: string) => /^ {2,}\S/.test(line);

/** At most five items in a row (the rest is in the app), with a blank line around every list. */
function shapeLists(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!isItem(lines[i])) { out.push(lines[i]); continue; }
    const items: string[][] = [];
    while (i < lines.length && (isItem(lines[i]) || (items.length && isContinuation(lines[i])))) {
      if (isItem(lines[i])) items.push([lines[i]]); else items[items.length - 1].push(lines[i]);
      i += 1;
    }
    i -= 1;
    if (out.length && out[out.length - 1] !== '') out.push('');
    const shown = items.length > MAX_LIST_ITEMS + 1 ? items.slice(0, MAX_LIST_ITEMS) : items;
    out.push(...shown.flat());
    if (shown.length < items.length) out.push(`• …และอีก ${items.length - shown.length} รายการ ดูต่อในแอป`);
    if (i + 1 < lines.length && lines[i + 1] !== '') out.push('');
  }
  return out;
}

/** Plain LINE text from the model's Markdown, shaped for a phone (owner, 2026-10-24: "ยาวเหยียด ตัวหนังสือติดกัน"). */
export function markdownToLineText(markdown: string, now = new Date()): string {
  return layoutItems(shapedLines(markdown), now).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, LINE_TEXT_MAX);
}

/** The answer as plain LINE lines (tables and Markdown gone, long lines split, lists capped), before items are laid out. */
function shapedLines(markdown: string): string[] {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const isRow = /^\s*\|.*\|\s*$/.test(line);
    if (isRow) {
      const next = lines[i + 1] ?? '';
      // The header row (followed by |---|) only names the columns; the rows say enough on their own.
      if (/^\s*\|?\s*:?-{3,}/.test(next)) { i += 1; continue; }
      if (/^\s*\|?\s*:?-{3,}/.test(line)) continue;
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim().replace(/\*\*([^*]+)\*\*/g, '$1')).filter(cell => cell && cell !== '-');
      if (cells.length) out.push(...rowItem(cells).split('\n'));
      continue;
    }
    const plain = line
      .replace(/^\s*#{1,6}\s+/, '')
      .replace(/^\s*[-*]\s+/, '• ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trimEnd();
    for (const part of splitInlineList(plain)) out.push(...sentenceLines(part));
  }
  return shapeLists(out);
}

/** The postback a confirmation card's buttons send, or null. Ids are checked again when the proposal is claimed. */
export function decodeAssistantAction(data: string): { action: 'confirm' | 'cancel'; proposalId: string } | null {
  const match = /^ai:(confirm|cancel):(p_[0-9a-f-]{36})$/.exec(data);
  return match ? { action: match[1] as 'confirm' | 'cancel', proposalId: match[2] } : null;
}
/** The text command a postback turns into (what the chat shows as the user's tap), and back. */
export const assistantCommand = (action: 'confirm' | 'cancel', proposalId: string) => `${action === 'confirm' ? 'ยืนยันรายการเลขา' : 'ยกเลิกรายการเลขา'} ${proposalId}`;
export function parseAssistantCommand(text: string): { action: 'confirm' | 'cancel'; proposalId: string } | null {
  const match = /^(ยืนยัน|ยกเลิก)รายการเลขา (p_[0-9a-f-]{36})$/.exec(text.trim());
  return match ? { action: match[1] === 'ยืนยัน' ? 'confirm' : 'cancel', proposalId: match[2] } : null;
}

type ConfirmationCard = Extract<AssistantCard, { kind: 'confirm' }>;
/**
 * ทำต่อในแอป (owner's plan, item 4, 2026-11-14): the link that opens this LINE conversation as a chat in the app, with the
 * same cards (ai/lineContinue.ts). `oversized` is set when a confirmation card was too long for LINE.
 */
export interface ReplyContext { continueLink?: { label: string; uri: string }; oversized?: boolean }
function confirmationPreview(card: ConfirmationCard, context: ReplyContext): LineMessage {
  context.oversized = true;
  return lineCard({
    title: card.title.length > 160 ? `${card.title.slice(0, 159)}…` : card.title,
    subtitle: 'รายละเอียดแสดงไม่ครบ · ยังไม่บันทึก', character: 'review', compact: true,
    body: card.changes.slice(0, 4).map(row => lineValueRow(row.label.slice(0, 120), row.value, { bold: false })),
    // With ทำต่อในแอป the same card opens in the app's chat, complete, and is confirmed there.
    note: context.continueLink
      ? 'รายการนี้ยาวเกินกว่าจะแสดงครบใน LINE กด “ทำต่อในแอป” เพื่อเปิดแชทนี้ในแอป ตรวจรายละเอียดครบ แล้วยืนยันได้ที่นั่น'
      : 'รายการนี้ยาวเกินกว่าจะแสดงครบใน LINE จึงไม่มีปุ่มยืนยัน เปิดเลขาในแอปแล้วขอให้เตรียมรายการใหม่ เพื่อตรวจรายละเอียดครบก่อนยืนยัน',
    footer: context.continueLink ?? lineAppLink('/assistant', 'เปิดเลขาในแอป'),
    altText: `ยังไม่บันทึก: ${card.title} · ต้องตรวจรายละเอียดครบในแอป`,
  });
}

/**
 * What kind of record a card is about, read from its title (the tools name it: เพิ่มงาน…, บันทึกรายจ่าย…, บันทึกรับเงิน…,
 * ออกใบเสนอราคา…): its colour and squirrel in LINE (owner, 2026-11-15, design B: "สีตามประเภท").
 */
export function cardKind(card: { title: string }): DoneKind | 'other' {
  const title = card.title;
  if (/ใบเสนอราคา|ใบแจ้งหนี้|ใบวางบิล|ใบเสร็จ|ใบกำกับ|เอกสาร/.test(title)) return 'document';
  if (/รายจ่าย|ค่าใช้จ่าย/.test(title)) return 'expense';
  if (/รับเงิน|รายรับ/.test(title)) return 'income';
  if (/งาน/.test(title)) return 'job';
  return 'other';
}
function kindCharacter(card: { title: string }): LineCardCharacter {
  const kind = cardKind(card);
  if (kind === 'document') return documentCharacter(/ใบเสร็จ.*ใบกำกับ|ใบกำกับ.*ใบเสร็จ/.test(card.title) ? 'receiptTaxInvoice' : /ใบกำกับ/.test(card.title) ? 'taxInvoice'
    : /ใบเสร็จ/.test(card.title) ? 'receipt' : /ใบแจ้งหนี้|ใบวางบิล/.test(card.title) ? 'invoice' : /ใบเสนอราคา/.test(card.title) ? 'quotation' : 'document');
  return kind === 'expense' ? 'spent' : kind === 'income' ? 'received' : kind === 'job' ? 'working' : 'review';
}
const NAME_LABELS = ['งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ'];
const AMOUNT_LABELS = ['จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน', 'รับครั้งนี้', 'รับแล้ว'];

function confirmationMessage(card: ConfirmationCard, context: ReplyContext): LineMessage {
  if (!card.changes.length || card.changes.length > CONFIRM_MAX_ROWS || card.title.length > CONFIRM_MAX_TEXT
    || card.changes.some(row => row.label.length > CONFIRM_MAX_TEXT || row.value.length > CONFIRM_MAX_TEXT)) {
    return confirmationPreview(card, context);
  }
  // Design B (owner, 2026-11-15): the card in the record's own colour and squirrel, รอยืนยัน as its pill, what it does
  // under the kind ("แก้ไขงาน"), the record's name and client first, then every other row, complete.
  const kind = cardKind(card);
  const name = card.changes.find(row => NAME_LABELS.includes(row.label));
  const client = card.changes.find(row => row.label === 'ลูกค้า');
  const amount = kind === 'expense' || kind === 'income' ? card.changes.find(row => AMOUNT_LABELS.includes(row.label)) : undefined;
  // Owner, 2026-12-06 (a screenshot: "วันที่ 2026-12-06", "หมายเหตุ —"): dates read the Thai way, empty rows are left off.
  const others = card.changes.filter(row => row !== name && row !== client && row !== amount && !/^\s*[—–-]?\s*$/.test(row.value || ''))
    .map(row => ({ ...row, value: /^\d{4}-\d{2}-\d{2}$/.test(row.value.trim()) ? fullThaiDate(row.value) : row.value }));
  const C = LINE_CARD_COLORS;
  // Money in or out (owner, 2026-12-07, design B): a short header saying บันทึกรายรับ / บันทึกรายจ่าย, every detail, and
  // แก้ไข beside ยืนยัน: it opens the card in the app's chat when there is a link, otherwise asks เลขา to change it.
  if (kind === 'expense' || kind === 'income') {
    const label = name?.value || card.title;
    const money = lineMoneyCard({
      kind, tag: 'รอยืนยัน', altText: `รอยืนยัน: ${kind === 'income' ? 'บันทึกรายรับ' : 'บันทึกรายจ่าย'} ${label}${amount ? ` ${amount.value}` : ''}`,
      ...(amount ? { amount: { label: amount.label, value: amount.value } } : {}),
      name: name?.value, client: client?.value && client.value !== '-' ? client.value : undefined,
      rows: [{ label: 'ประเภท', value: card.title }, ...others],
      note: 'ยืนยันภายใน 30 นาที ถ้ารายการถูกแก้จากที่อื่นก่อน ระบบจะไม่เขียนทับ',
      buttons: [
        { label: 'ยกเลิก', style: 'secondary', action: { type: 'postback', data: `ai:cancel:${card.id}`, displayText: 'ยกเลิกรายการ' } },
        { label: 'แก้ไข', style: 'secondary', action: context.continueLink
          ? { type: 'uri', uri: context.continueLink.uri }
          : { type: 'message', text: `ขอแก้ไขรายการ “${label.slice(0, 80)}”` } },
        { label: 'ยืนยัน', style: 'primary', flex: 2, action: { type: 'postback', data: `ai:confirm:${card.id}`, displayText: 'ยืนยันรายการ' } },
      ],
    }) as Extract<LineMessage, { type: 'flex' }>;
    return new TextEncoder().encode(JSON.stringify(money.contents)).length <= CONFIRM_MAX_BYTES ? money : confirmationPreview(card, context);
  }
  const character = kindCharacter(card);
  const message = lineCard({
    title: lineKindWords(character), subtitle: card.title, tag: 'รอยืนยัน', character, compact: true,
    ...(amount ? { metric: { label: amount.label, value: amount.value } } : {}),
    // The general statement-row helper truncates values at 240 characters. A confirmation must preserve
    // the exact complete proposed details, including line items, tax totals and recurring-list replacements.
    body: [
      ...(name ? [{ type: 'text', text: name.value || '—', size: 'md', weight: 'bold', color: C.text, wrap: true }] : []),
      ...(client ? [{ type: 'text', text: client.value || '—', size: 'xs', color: C.muted, wrap: true }] : []),
      ...((name || client) && others.length ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      ...others.map(row => ({ type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: [
        { type: 'text', text: row.label || 'รายละเอียด', size: 'xs', color: C.muted, wrap: true },
        { type: 'text', text: row.value || '—', size: 'sm', color: C.text, wrap: true },
      ] })),
    ],
    note: 'ยืนยันภายใน 30 นาที ถ้ารายการถูกแก้จากที่อื่นก่อน ระบบจะไม่เขียนทับ',
    altText: `รอยืนยัน: ${card.title}${name ? ` ${name.value}` : ''}`,
  }) as Extract<LineMessage, { type: 'flex' }>;
  message.contents = {
    ...(message.contents as object),
    footer: { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
      { type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', flex: 1,
        action: { type: 'postback', label: 'ยกเลิก', data: `ai:cancel:${card.id}`, displayText: 'ยกเลิกรายการ' } },
      { type: 'button', style: 'primary', color: LINE_CARD_COLORS.accent, height: 'sm', flex: 2,
        action: { type: 'postback', label: 'ยืนยัน', data: `ai:confirm:${card.id}`, displayText: 'ยืนยันรายการ' } },
    ] },
  };
  return new TextEncoder().encode(JSON.stringify(message.contents)).length <= CONFIRM_MAX_BYTES
    ? message : confirmationPreview(card, context);
}

function cardMessage(card: AssistantCard, context: ReplyContext): LineMessage | null {
  if (card.kind === 'official_link') {
    // An official website from the fixed list, looked up again by id: LINE shows it as text it links by itself.
    const site = OFFICIAL_LINKS[card.id];
    if (!site || !isOfficialUrl(site.url)) return null;
    return { type: 'text', text: `${site.title} (${site.org})\n${site.description}\nทำอะไร: ${site.todo}\n${site.url}` } as LineMessage;
  }
  if (card.kind === 'message_draft') {
    // The message by itself (no heading), so a long press copies or forwards exactly what the client should read.
    const text = card.text.trim().slice(0, 4800);
    return text ? { type: 'text', text } as LineMessage : null;
  }
  if (card.kind === 'sources') {
    // The pages a web answer cited (the provider's citations, checked in gateway.webSources): LINE links them by itself.
    const pages = card.items.filter(page => /^https?:\/\//i.test(page.url)).slice(0, 5);
    if (!pages.length) return null;
    return { type: 'text', text: ['แหล่งอ้างอิง', ...pages.map((page, at) => `${at + 1}. ${page.title}\n${page.url}`)].join('\n') } as LineMessage;
  }
  if (card.kind === 'navigation') {
    // The issuing navigation tool already checked the account's feature rights. Resolve the exact path
    // again against that server-owned catalog; neither model-provided labels nor arbitrary URLs are trusted.
    const choices = NAVIGATION_TOOLS[0]?.parameters.properties.feature as { enum?: unknown[] } | undefined;
    const destination = (choices?.enum || []).filter((feature): feature is string => typeof feature === 'string')
      .map(feature => featureNavigation(feature, { isAdmin: true }))
      .find(candidate => candidate?.kind === 'navigation' && candidate.path === card.path);
    if (!destination || destination.kind !== 'navigation') return null;
    const footer = lineAppLink(destination.path, `เปิด${destination.label}`);
    if (!footer) return null;
    return lineCard({ title: destination.label, subtitle: 'เปิดหน้าในแอป', character: 'guide', compact: true,
      body: [{ type: 'text', text: `กดปุ่มเพื่อเปิด${destination.label} แอปจะตรวจสิทธิ์บัญชีที่เข้าสู่ระบบ`, size: 'sm', color: LINE_CARD_COLORS.text, wrap: true }],
      altText: `เปิด${destination.label}ในแอป`, footer });
  }
  if (card.kind === 'money_chart') {
    // LINE draws no chart: each month as a row (the latest six), the totals for the whole period on top.
    const months = card.months.slice(-6);
    return lineCard({
      title: card.title, subtitle: card.period, character: 'report', compact: true,
      metric: { label: 'คงเหลือทั้งช่วง', value: formatTHB(card.totals.net) },
      body: [
        lineValueRow('รายรับรวม', formatTHB(card.totals.income), { color: LINE_CARD_COLORS.positive }),
        lineValueRow('รายจ่ายรวม', formatTHB(card.totals.expense), { color: LINE_CARD_COLORS.negative }),
        ...months.map(month => lineValueRow(`${month.label}${month.partial ? ' (ถึงวันนี้)' : ''}`, `รับ ${formatTHB(month.income)} · จ่าย ${formatTHB(month.expense)}`, { bold: false, size: 'xs' })),
      ],
      altText: `${card.title} ${card.period} รายรับ ${formatTHB(card.totals.income)} รายจ่าย ${formatTHB(card.totals.expense)} คงเหลือ ${formatTHB(card.totals.net)}`,
      footer: lineAppLink('/dashboard', 'ดูภาพรวมในแอป'),
    });
  }
  if (card.kind === 'summary') {
    return lineCard({
      title: 'สรุปการเงิน', subtitle: card.period, character: 'report', compact: true,
      metric: { label: 'เงินคงเหลือ', value: card.balance },
      body: [lineValueRow('รายรับ', card.income, { color: LINE_CARD_COLORS.positive }), lineValueRow('รายจ่าย', card.expense, { color: LINE_CARD_COLORS.negative })],
      altText: `สรุปการเงิน ${card.period} รายรับ ${card.income} รายจ่าย ${card.expense} คงเหลือ ${card.balance}`,
      footer: lineAppLink('/dashboard', 'ดูภาพรวมในแอป'),
    });
  }
  if (card.kind === 'document') {
    const link = `${card.path}${card.path.includes('?') ? '&' : '?'}from=line`;
    return lineCard({
      title: card.docType, subtitle: card.number, character: 'document', compact: true,
      body: [lineValueRow('ลูกค้า', card.client, { bold: false }), lineValueRow('ยอดเงิน', card.amount),
        ...(card.status ? [lineValueRow('สถานะ', card.status, { bold: false, ...(card.status.startsWith('ลูกค้า') && !card.status.includes('แก้ไข') ? { color: LINE_CARD_COLORS.positive } : {}) })] : [])],
      altText: `${card.docType} ${card.number} · ${card.client} · ${card.amount}${card.status ? ` · ${card.status}` : ''}`,
      footer: lineAppLink(link, 'เปิดเอกสาร / PDF'),
    });
  }
  if (card.kind === 'confirm') {
    return confirmationMessage(card, context);
  }
  if (card.kind === 'vault_delete') return vaultDeleteMessage(card);
  if (card.kind === 'questions') {
    // One question at a time with taps (owner, 2026-11-14), never a numbered list: the first here, the rest asked by the
    // LINE chat as each is answered (services/lineAiQuestions.ts, kept by lineBridge.ts).
    return aiQuestionMessage(pendingAiQuestions(card.questions), new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10));
  }
  return null;
}

const CAROUSEL_MAX_BUBBLES = 12;
const CAROUSEL_MAX_BYTES = 48_000; // LINE takes a carousel of up to 50 KB.
// Measured as LINE does (owner's log 2026-12-17: a carousel we counted under 48 KB was refused as over 50 KB): every
// character outside ASCII as an escaped \uXXXX, six bytes, not its three in UTF-8.
const jsonBytes = (value: unknown) => { const json = JSON.stringify(value); let bytes = 0; for (let at = 0; at < json.length; at += 1) bytes += json.charCodeAt(at) < 128 ? 1 : 6; return bytes; };

/**
 * The cards as LINE messages: one card alone, several in swipeable carousels (up to 12 bubbles and 50 KB each), so
 * none is lost to LINE's five-message limit (owner, 2026-10-24: one card per job for a request about many jobs).
 * Every bubble keeps its own buttons. Returns how many did not fit.
 */
type ChoiceCard = Extract<AssistantCard, { kind: 'confirm' }> & { choice: NonNullable<Extract<AssistantCard, { kind: 'confirm' }>['choice']> };
const isChoice = (card: AssistantCard): card is ChoiceCard => card.kind === 'confirm' && Boolean(card.choice?.group);
const baht = (amount: number) => `฿${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const clipLabel = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);

/**
 * The jobs a money-in slip may pay, as ONE short card (owner, 2026-12-08: "เอามาถามเราก่อนว่าเป็นเงินของโปรเจกต์ไหน"):
 * the slip's amount, then a button for each job; the question itself is the line above. Tapping one saves that job's
 * payment and withdraws the others; typing what the income is saves it as new income (slipIncomeAnswer.ts).
 */
export function choiceMessage(cards: ChoiceCard[]): LineMessage {
  const total = cards[0].choice.total;
  const names = cards.map(card => card.choice.label || card.changes.find(row => NAME_LABELS.includes(row.label))?.value || card.title);
  return lineMoneyCard({
    kind: 'income', tag: 'เลือกงาน', altText: `เงินเข้า${total ? ` ${baht(total)}` : ''} เป็นเงินของงานไหน: ${names.join(' · ')}`,
    ...(total ? { amount: { label: 'ยอดในสลิป', value: baht(total) } } : {}),
    name: cards.length >= 2 ? 'เป็นเงินของงานไหน' : 'ใช่งานนี้ไหม',
    rows: cards.map((card, at) => ({ label: names[at], value: card.choice.detail || '' })),
    note: 'กดงานที่ใช่ได้งานเดียว ถ้าไม่ใช่งานไหน พิมพ์บอกว่าเป็นรายรับของอะไร',
    stack: true,
    buttons: cards.map((card, at) => ({ label: clipLabel(names[at], 40), style: 'primary' as const,
      action: { type: 'postback' as const, data: `ai:confirm:${card.id}`, displayText: `งาน “${clipLabel(names[at], 60)}”` } })),
  });
}

/** A saved document's client link (owner, 2026-12-10): the line saying which link it is and for whom, then the link alone, as
 * a document เลขา makes gets it (lineDocumentDraft.ts buildDocumentLinkMessages). Only the app's own /q/ address is sent. */
function clientLinkMessages(card: Extract<AssistantCard, { kind: 'client_link' }>): LineMessage[] {
  if (!/^https:\/\/[^/\s]+\/q\/[A-Za-z0-9]{12}$/.test(card.url)) return [];
  const intro = [card.intro, ...(card.client && card.client !== '-' ? [`ลูกค้า: ${card.client}`] : [])].join('\n').slice(0, LINE_TEXT_MAX);
  return [{ type: 'text', text: intro }, { type: 'text', text: card.url }];
}

function cardMessages(cards: AssistantCard[], room: number, context: ReplyContext): { messages: LineMessage[]; left: number } {
  // A slip's jobs to pick from go together as one card, where the first of them was.
  const seen = new Set<string>();
  const all = cards.flatMap(card => {
    if (card.kind === 'client_link') return clientLinkMessages(card);
    // The payment QR เลขา made (payment_qr): the picture alone, under the answer that says it. Only the app's own address.
    if (card.kind === 'payment_qr') return /^https:\/\/[^/\s]+\/api\/qr-picture\?t=[\w-]+$/.test(card.imageUrl) ? [{ type: 'image' as const, originalContentUrl: card.imageUrl, previewImageUrl: card.imageUrl }] : [];
    if (!isChoice(card)) return [cardMessage(card, context)];
    if (seen.has(card.choice.group)) return [];
    seen.add(card.choice.group);
    return [choiceMessage(cards.filter((item): item is ChoiceCard => isChoice(item) && item.choice.group === card.choice.group))];
  }).filter((message): message is LineMessage => Boolean(message));
  if (all.length <= 1) return { messages: all.slice(0, room), left: Math.max(0, all.length - room) };
  const messages: LineMessage[] = [];
  let group: Extract<LineMessage, { type: 'flex' }>[] = [];
  let used = 0;
  const close = () => {
    if (!group.length) return;
    messages.push(group.length === 1 ? group[0] : {
      type: 'flex', altText: `${group.length} รายการ · ${group.map(message => message.altText).join(' · ')}`.slice(0, 400),
      contents: { type: 'carousel', contents: group.map(message => message.contents) },
    } as LineMessage);
    group = []; used = 0;
  };
  let placed = 0;
  for (const message of all) {
    if (message.type !== 'flex') { close(); if (messages.length >= room) break; messages.push(message); placed += 1; continue; }
    const size = jsonBytes(message.contents);
    if (group.length >= CAROUSEL_MAX_BUBBLES || (group.length && used + size > CAROUSEL_MAX_BYTES)) close();
    if (messages.length >= room) break;
    group.push(message); used += size; placed += 1;
  }
  close();
  return { messages: messages.slice(0, room), left: all.length - placed };
}

/** One LINE reply: the answer in at most two text bubbles, then the cards (carousels when there are several). */
// One LINE reply the way people text (owner, 2026-11-06: "ถ้าเป็นคำถามธรรมดา ... ส่งทีละประโยค ... เพื่อความเป็นธรรมชาติ
// ... ถ้าเป็นข้อมูลอ่ะส่งเป็นการ์ด ... ไม่ส่งเป็นข้อมูลแบบเยอะๆพูดๆไป"); since 2026-12-05 everyday talk is one bubble (and a
// closing question in a second one) instead of one sentence to a bubble;
// a list of records (items with an amount or details) becomes one CI card, between the sentence before it and the
// line after it. LINE takes at most five messages in one reply.

type ListItem = { name: string; amount?: string; meta?: string };
type Segment = { kind: 'text'; lines: string[] } | { kind: 'list'; items: ListItem[]; more?: string; raw: string[] };
const MONEY_TOKEN = /^(?:[+\-−]?฿\s*-?[\d,]+(?:\.\d+)?|[+\-−]?[\d,]+(?:\.\d+)?\s*บาท)$/;

function parseListItem(head: string, continuation: string[], buddhistYear: number): ListItem {
  const marker = itemMarker(head)!;
  const [name, ...rest] = [head.slice(marker.length), ...continuation.map(text => text.trim())].join(' · ')
    .split(ITEM_SEPARATOR).map(part => part.trim()).filter(Boolean);
  const details = rest.map(text => text.replace(THAI_MONTH_DATE, (whole, day: string, year: string) => (Number(year) === buddhistYear ? day : whole)));
  const moneyAt = details.findIndex(part => MONEY_TOKEN.test(part));
  const amount = moneyAt >= 0 ? details.splice(moneyAt, 1)[0] : undefined;
  return { name: name || '—', ...(amount ? { amount } : {}), ...(details.length ? { meta: details.join(' · ') } : {}) };
}

/** The answer's lines as text runs and lists. */
function segmentsOf(lines: string[], buddhistYear: number): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!itemMarker(lines[i])) {
      const last = out[out.length - 1];
      if (last?.kind === 'text') last.lines.push(lines[i]); else out.push({ kind: 'text', lines: [lines[i]] });
      continue;
    }
    const items: ListItem[] = [];
    const raw: string[] = [];
    let more: string | undefined;
    while (i < lines.length && itemMarker(lines[i])) {
      const head = lines[i];
      raw.push(head);
      const continuation: string[] = [];
      while (i + 1 < lines.length && isContinuation(lines[i + 1])) { continuation.push(lines[i + 1]); raw.push(lines[i + 1]); i += 1; }
      if (head.startsWith('• …')) more = head.slice(3).trim();
      else items.push(parseListItem(head, continuation, buddhistYear));
      i += 1;
    }
    i -= 1;
    out.push({ kind: 'list', items, raw, ...(more ? { more } : {}) });
  }
  return out;
}

/** A list of records: two or more items, most of them with an amount or details (steps and questions are not). */
const isRecordList = (segment: Segment): segment is Extract<Segment, { kind: 'list' }> =>
  segment.kind === 'list' && segment.items.length >= 2 && segment.items.filter(item => item.amount || item.meta).length * 2 >= segment.items.length;

const LIST_KINDS: { test: RegExp; title: string; character: Parameters<typeof lineCard>[0]['character']; total: string; path: string; link: string }[] = [
  { test: /ค้าง|ยังไม่(ได้)?(จ่าย|รับ|โอน)|รอรับ|เลยกำหนด|ครบกำหนด/, title: 'รอรับเงิน', character: 'reminder', total: 'ยอดค้างรับรวม', path: '/receivables', link: 'ดูเงินรอรับในแอป' },
  { test: /กำลัง(ทำ|ดำเนินการ)|ระหว่าง(ทำ|ดำเนินการ)|ยังไม่ส่ง/, title: 'งานที่กำลังทำ', character: 'working', total: 'มูลค่ารวม', path: '/jobs', link: 'ดูงานในแอป' },
  { test: /รายจ่าย|ค่าใช้จ่าย|จ่ายไป/, title: 'รายจ่าย', character: 'spent', total: 'รายจ่ายรวม', path: '/incomeExpense', link: 'ดูรายจ่ายในแอป' },
  { test: /รับเงิน|ได้รับ|เงินเข้า|รายรับ/, title: 'รับเงิน', character: 'received', total: 'รับเงินรวม', path: '/incomeExpense', link: 'ดูรายรับในแอป' },
  { test: /เอกสาร|ใบเสนอราคา|ใบแจ้งหนี้|ใบเสร็จ/, title: 'เอกสาร', character: 'document', total: 'ยอดรวม', path: '/invoice', link: 'ดูเอกสารในแอป' },
  { test: /งาน/, title: 'งาน', character: 'working', total: 'มูลค่ารวม', path: '/jobs', link: 'ดูงานในแอป' },
];
const TOTAL_IN_TEXT = /รวม(?:ทั้งหมด)?\s*(฿\s*-?[\d,]+(?:\.\d+)?|-?[\d,]+(?:\.\d+)?\s*บาท)/;

/**
 * What the question is about, so that part of each row stands out (owner, 2026-11-15: "ถ้ากูถามเดดไลน์ชำระเงิน เดดไลน์ต้อง
 * เด่น ... ถามเดดไลน์ส่งงาน ... ก็ต้องเด่น กูถามยอดเงินก็ต้องเด่น"): the delivery date, the payment date, or the amount.
 */
export type ListFocus = 'delivery' | 'payment' | 'amount';
const DELIVERY_WORDS = /ส่งงาน|กำหนดส่ง|วันส่ง|ส่งเมื่อ|ส่งวัน|ต้องส่ง|เดดไลน์ส่ง|deadline\s*ส่ง|deliver/i;
const PAYMENT_WORDS = /ชำระ|ครบกำหนด|กำหนดรับ|กำหนดจ่าย|รับเงิน|จ่ายเงิน|โอนเงิน|วันโอน|ค้างจ่าย|ค้างรับ|เลยกำหนด|due|pay/i;
const AMOUNT_WORDS = /ยอด|เท่าไหร่|เท่าไร|กี่บาท|มูลค่า|ราคา|รวมเงิน|how much|amount/i;
export function listFocus(question: string): ListFocus | undefined {
  const asksDate = /เดดไลน์|deadline|วันไหน|เมื่อไหร่|เมื่อไร|วันที่|กำหนด|เลยกำหนด|due|when/i.test(question);
  if (DELIVERY_WORDS.test(question) && (asksDate || !AMOUNT_WORDS.test(question))) return 'delivery';
  if (asksDate && PAYMENT_WORDS.test(question)) return 'payment';
  // "ใครค้างจ่ายบ้าง", "ยอดค้างรับเท่าไหร่": the money is what is asked.
  if (AMOUNT_WORDS.test(question) || /ค้าง/.test(question)) return 'amount';
  return undefined;
}
const DATE_TOKEN = /(\d{1,2}\s?(?:ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)\.(?:\s?25\d{2})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|วันนี้|พรุ่งนี้|มะรืน(?:นี้)?|เมื่อวาน)/;

/** The part of a row the question is about, split into its words and its date ("ส่ง" / "17 พ.ย."); null when none. */
function focusPart(item: ListItem, focus: ListFocus | undefined): { label: string; value: string; rest: string[] } | null {
  if (!focus || focus === 'amount' || !item.meta) return null;
  const parts = item.meta.split(ITEM_SEPARATOR).map(part => part.trim()).filter(Boolean);
  const words = focus === 'delivery' ? /ส่ง|deliver/i : PAYMENT_WORDS;
  const dated = parts.map((part, at) => ({ part, at, date: DATE_TOKEN.exec(part)?.[0] })).filter(entry => entry.date);
  const pick = dated.find(entry => words.test(entry.part)) ?? (dated.length === 1 && !(focus === 'payment' ? /ส่ง/ : PAYMENT_WORDS).test(dated[0].part) ? dated[0] : undefined);
  if (!pick) return null;
  const label = pick.part.replace(pick.date!, '').replace(/[:：]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 18) || (focus === 'delivery' ? 'ส่งงาน' : 'ชำระ');
  return { label, value: pick.date!, rest: parts.filter((_, at) => at !== pick.at) };
}

function listCard(list: Extract<Segment, { kind: 'list' }>, lead: string, focus?: ListFocus): LineMessage {
  const kind = LIST_KINDS.find(entry => entry.test.test(lead)) ?? { title: 'รายการ', character: 'report' as const, total: 'ยอดรวม', path: '/', link: 'เปิดแอป' };
  const moreCount = Number(/(\d+)/.exec(list.more ?? '')?.[1] ?? 0);
  const count = list.items.length + moreCount;
  const totalText = TOTAL_IN_TEXT.exec(lead)?.[1];
  const total = totalText ? (totalText.startsWith('฿') ? totalText.replace(/\s+/g, '') : `฿${totalText.replace(/\s*บาท$/, '')}`) : undefined;
  const C = LINE_CARD_COLORS;
  const rows = list.items.flatMap((item, at) => {
    // The date the question is about stands on the right, large and in the CI colour, with its words above it ("ส่ง");
    // the amount then joins the details under the name. Asked about money, the amount itself is larger.
    const date = focusPart(item, focus);
    // The client (which project) first, then the amount.
    const meta = date ? [...date.rest, item.amount].filter(Boolean).join(' · ') : item.meta;
    const side = date
      ? [{ type: 'box', layout: 'vertical', flex: 0, contents: [
        { type: 'text', text: date.label, size: 'xxs', color: C.muted, align: 'end', wrap: true },
        { type: 'text', text: date.value.slice(0, 24), size: 'lg', weight: 'bold', color: C.accent, align: 'end', wrap: true },
      ] }]
      : item.amount ? [{ type: 'text', text: item.amount.slice(0, 40), size: focus === 'amount' ? 'lg' : 'sm', weight: 'bold', color: focus === 'amount' ? C.accent : C.text, align: 'end', flex: 0, wrap: true }] : [];
    return [
      ...(at > 0 ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
      { type: 'box', layout: 'vertical', margin: 'lg', spacing: 'xs', contents: [
        { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
          { type: 'text', text: item.name.slice(0, 120), size: 'sm', color: C.text, wrap: true, maxLines: 2, flex: 1, gravity: 'center' },
          ...side,
        ] },
        ...(meta ? [{ type: 'text', text: meta.slice(0, 160), size: 'xs', color: C.muted, wrap: true }] : []),
      ] },
    ];
  });
  return lineCard({
    title: kind.title, subtitle: `${count} รายการ`, character: kind.character,
    altText: lead || `${kind.title} ${count} รายการ${total ? ` รวม ${total}` : ''}`,
    ...(total ? { metric: { label: kind.total, value: total } } : {}),
    body: rows,
    ...(list.more ? { note: list.more } : {}),
    ...(lineAppLink(kind.path, kind.link) ? { footer: lineAppLink(kind.path, kind.link)! } : {}),
  });
}

/**
 * The answer the way a person texts (owner, 2026-12-05, from a LINE reply that came as five bubbles: "อยากให้มันเป็นระเบียบ
 * มากกว่านี้ ... ไม่ให้มาเป็นก้อนๆแบบหลายก้อน"): the whole answer in one bubble, its paragraphs kept apart by a blank line and
 * a list kept whole with the line before it; a short question or offer at the very end goes in a second bubble, the way
 * someone sends the answer and then asks. Never more than `max` bubbles.
 */
function talkBubbles(lines: string[], now: Date, max: number): string[] {
  const units: string[] = [];
  const paragraphs = layoutItems(lines, now).join('\n').replace(/\n{3,}/g, '\n\n').trim().split(/\n{2,}/).filter(part => part.trim());
  for (const paragraph of paragraphs) {
    const rows = paragraph.split('\n');
    if (rows.some(row => itemMarker(row) || isContinuation(row))) {
      // The sentence that introduces a list goes with it.
      const last = units.length && !itemMarker(rows[0]) ? null : units.pop();
      // A blank line between them, as in the owner's example (2026-12-06); still one bubble.
      units.push([...(last ? [last] : []), paragraph].join(last && !itemMarker(last.split('\n').pop() ?? '') ? '\n\n' : '\n'));
    } else {
      const text = rows.map(row => row.trim()).filter(Boolean).join('\n');
      if (text) units.push(text);
    }
  }
  if (!units.length) return [];
  const last = units[units.length - 1];
  const closing = units.length > 1 && max > 1 && last.length <= 120 && !last.includes('\n') && !itemMarker(last);
  return closing ? [units.slice(0, -1).join('\n\n'), last] : [units.join('\n\n')];
}

// Several pictures read at once (owner, 2026-11-06: "ส่งหลายรูปพร้อมกันให้รวมเป็นการ์ดเดียว", then "การ์ดเดียว + บันทึก
// ทั้งหมด"): one CI card with a row per card เลขา prepared (name, amount, what it is and its date), the total when they are
// all the same kind, and three buttons: บันทึกทั้งหมด, ดูทีละใบ (the separate cards, to change one) and ยกเลิกทั้งหมด.
type ConfirmCardLike = Extract<AssistantCard, { kind: 'confirm' }>;
const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** "2026-12-06" → "6 ธ.ค. 2569". */
export function fullThaiDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  return match ? `${Number(match[3])} ${THAI_MONTHS[Number(match[2]) - 1] ?? ''} ${Number(match[1]) + 543}` : value;
}
function shortThaiDate(value: string, now: Date): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return value;
  const year = Number(match[1]) + 543;
  const thisYear = new Date(now.getTime() + 7 * 3600_000).getUTCFullYear() + 543;
  return `${Number(match[3])} ${THAI_MONTHS[Number(match[2]) - 1] ?? ''}${year === thisYear ? '' : ` ${year}`}`;
}
const changeOf = (card: ConfirmCardLike, labels: string[]) => card.changes.find(change => labels.includes(change.label))?.value;

export function cardGroupMessage(groupId: string, cards: AssistantCard[], files: number, now = new Date()): LineMessage {
  const C = LINE_CARD_COLORS;
  const confirms = cards.filter((card): card is ConfirmCardLike => card.kind === 'confirm');
  const items = confirms.map(card => {
    const amount = changeOf(card, ['จำนวนเงิน', 'ยอดรับ', 'ยอดเงิน', 'มูลค่า', 'มูลค่างาน']) ?? card.changes.find(change => /฿/.test(change.value))?.value;
    const date = changeOf(card, ['วันที่', 'วันที่รับเงิน', 'วันรับเงิน']);
    return { name: changeOf(card, ['รายการ', 'งาน', 'ชื่องาน', 'ชื่อรายการ']) ?? card.title, amount, meta: [card.title, date ? shortThaiDate(date, now) : ''].filter(Boolean).join(' · ') };
  });
  const amounts = items.map(item => Number(String(item.amount ?? '').replace(/[^\d.-]/g, '')));
  const total = new Set(confirms.map(card => card.title)).size === 1 && amounts.every(Number.isFinite) && amounts.length ? formatTHB(amounts.reduce((sum, value) => sum + value, 0)) : undefined;
  const rows = items.flatMap((item, at) => [
    ...(at > 0 ? [{ type: 'separator', color: C.border, margin: 'lg' }] : []),
    { type: 'box', layout: 'vertical', margin: 'lg', spacing: 'xs', contents: [
      { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
        { type: 'text', text: item.name.slice(0, 120), size: 'sm', color: C.text, wrap: true, maxLines: 2, flex: 1 },
        ...(item.amount ? [{ type: 'text', text: item.amount.slice(0, 40), size: 'sm', weight: 'bold', color: C.text, align: 'end', flex: 0, wrap: true }] : []),
      ] },
      ...(item.meta ? [{ type: 'text', text: item.meta.slice(0, 160), size: 'xs', color: C.muted, wrap: true }] : []),
    ] },
  ]);
  const message = lineCard({
    title: `บันทึก ${confirms.length} รายการ`, subtitle: `จากรูปที่ส่งมา ${files} รูป`, character: 'review',
    altText: `บันทึก ${confirms.length} รายการจากรูปที่ส่งมา${total ? ` รวม ${total}` : ''} · กดบันทึกทั้งหมด หรือดูทีละใบ`,
    ...(total ? { metric: { label: 'ยอดรวม', value: total } } : {}),
    body: rows, note: 'รูปทั้งหมดเก็บไว้ในคลังเอกสารแล้ว',
  }) as LineMessage & { contents: Record<string, unknown> };
  const button = (label: string, action: string, primary = false) => ({ type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm',
    color: primary ? C.accent : C.subtle, action: { type: 'postback', label, data: `ai:${action}:${groupId}`, displayText: label } });
  message.contents.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
    button('บันทึกทั้งหมด', 'confirmall', true),
    { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [button('ดูทีละใบ', 'showall'), button('ยกเลิกทั้งหมด', 'cancelall')] },
  ] };
  return message;
}

/** One card's line in a list of several: its record's name, and what it does (the change, or the amount). */
export function cardLine(card: ConfirmCardLike): { name: string; detail: string } {
  const NAME = ['งาน', 'ชื่องาน', 'รายการ', 'ชื่อรายการ'];
  // The record's name with its client, so a name such as "คลิปที่ 1" still says which project (owner, 2026-11-15).
  const client = changeOf(card, ['ลูกค้า']);
  const name = changeOf(card, NAME) ?? card.title;
  const first = card.changes.find(change => !NAME.includes(change.label) && change.label !== 'ลูกค้า');
  const detail = first ? `${first.label} ${first.value}` : card.title;
  return { name: (client && client !== '-' && name !== card.title ? `${name} · ${client}` : name).slice(0, 120), detail: detail.slice(0, 160) };
}

/** Rows naming each card's record, the line under it saying what it does (at most `max`, then how many more). */
export function cardRows(cards: ConfirmCardLike[], max = 10, marks?: Map<string, { text: string; bad?: boolean }>): unknown[] {
  const C = LINE_CARD_COLORS;
  const shown = cards.slice(0, max);
  return [
    ...shown.flatMap((card, at) => {
      const line = cardLine(card);
      const mark = marks?.get(card.id);
      return [
        ...(at > 0 ? [{ type: 'separator', color: C.border, margin: 'md' }] : []),
        { type: 'box', layout: 'vertical', margin: 'md', spacing: 'xs', contents: [
          { type: 'text', text: line.name, size: 'sm', weight: 'bold', color: C.text, wrap: true, maxLines: 2 },
          { type: 'text', text: mark ? `${mark.text} · ${line.detail}` : line.detail, size: 'xs', color: mark?.bad ? C.negative : C.muted, wrap: true, maxLines: 2 },
        ] },
      ];
    }),
    ...(cards.length > shown.length ? [{ type: 'text', text: `และอีก ${cards.length - shown.length} รายการ`, size: 'xs', color: C.muted, margin: 'md', wrap: true }] : []),
  ];
}

/**
 * ยืนยันทั้งหมด under several cards in LINE (owner, 2026-11-15: "แก้ ... 3 โปรเจกต์ ... ต้องมากดยืนยัน 3 รอบ ... อยากให้มีปุ่ม
 * ยืนยันทั้งหมด ปุ่มเดียว ... เอาปุ่มกดทั้งหมดเอาไว้ใส่ในไลน์ด้วย"); since 2026-12-17 it is the only card for several records
 * (one list, no carousel): it names each record and confirms them all, or cancels them all. Each is still confirmed on its own, with the app's checks.
 */
export const LIST_CARD_ROWS = 25;
export function confirmAllMessage(groupId: string, cards: AssistantCard[]): LineMessage {
  const C = LINE_CARD_COLORS;
  const confirms = cards.filter((card): card is ConfirmCardLike => card.kind === 'confirm');
  const message = lineCard({
    title: 'ยืนยันทั้งหมด', subtitle: 'กดครั้งเดียว บันทึกทุกรายการในการ์ดนี้', tag: 'รอยืนยัน', character: 'review', compact: true,
    metric: { label: 'จำนวนที่จะบันทึก', value: `${confirms.length} รายการ` },
    altText: `ยืนยันทั้งหมด ${confirms.length} รายการ: ${confirms.map(card => cardLine(card).name).join(', ')}`.slice(0, 400),
    // The whole list in this one card (owner, 2026-12-17): no card a record above it any more.
    body: cardRows(confirms, LIST_CARD_ROWS), note: 'แก้ไขรายการได้ในแอปหลังบันทึก การ์ดหมดเวลาใน 30 นาที',
  }) as LineMessage & { contents: Record<string, unknown> };
  const button = (label: string, action: string, primary: boolean) => ({ type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm',
    color: primary ? C.accent : C.subtle, flex: 1, action: { type: 'postback', label, data: `ai:${action}:${groupId}`, displayText: label } });
  // Two buttons of the same width: "ยกเลิกทั้งหมด" fits on one line on a phone.
  message.contents.footer = { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
    button('ยกเลิกทั้งหมด', 'cancelall', false), button('ยืนยันทั้งหมด', 'confirmall', true),
  ] };
  return message;
}

const VAULT_KIND_NAMES: Record<string, string> = { wht50: 'ใบ 50 ทวิ', contract: 'สัญญา / PO', expense: 'สลิปรายจ่าย', other: 'อื่น ๆ' };
/**
 * เลขา's ลบไฟล์ card in LINE (owner, 2026-12-05): the files, then ไม่ลบ / ลบ N ไฟล์. The ids wait in the account's private
 * state under the card's id for a day (lineBridge.ts); the button sends only that id.
 */
export function vaultDeleteMessage(card: Extract<AssistantCard, { kind: 'vault_delete' }>): LineMessage {
  const C = LINE_CARD_COLORS;
  const shown = card.files.slice(0, 8);
  const message = lineCard({
    title: 'ลบไฟล์จากคลังเอกสาร', subtitle: 'ลบเฉพาะไฟล์ งานและรายจ่ายยังอยู่ครบ', tag: 'รอยืนยัน', character: 'review', compact: true,
    metric: { label: 'จำนวนที่จะลบ', value: `${card.total} ไฟล์` },
    altText: `ลบ ${card.total} ไฟล์จากคลังเอกสาร: ${card.files.map(file => file.fileName).join(', ')}`.slice(0, 400),
    body: [
      ...shown.map(file => ({ type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', contents: [
        { type: 'text', text: (file.fileName || 'ไฟล์').slice(0, 80), size: 'sm', weight: 'bold', color: C.text, wrap: true },
        { type: 'text', text: [VAULT_KIND_NAMES[file.fileKind] ?? 'ไฟล์', file.recordName].filter(Boolean).join(' · ').slice(0, 120), size: 'xs', color: C.muted, wrap: true },
      ] })),
      ...(card.files.length > shown.length ? [{ type: 'text', text: `และอีก ${card.files.length - shown.length} ไฟล์`, size: 'xs', color: C.muted, margin: 'md', wrap: true }] : []),
    ],
    note: 'ไฟล์ที่ลบแล้วกู้คืนไม่ได้ การ์ดหมดเวลาใน 1 วัน',
  }) as LineMessage & { contents: Record<string, unknown> };
  const button = (label: string, action: string, primary: boolean) => ({ type: 'button', style: primary ? 'primary' : 'secondary', height: 'sm',
    color: primary ? C.accent : C.subtle, flex: 1, action: { type: 'postback', label, data: `ai:${action}:${card.id}`, displayText: label } });
  message.contents.footer = { type: 'box', layout: 'horizontal', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: [
    button('ไม่ลบ', 'vaultkeep', false), button(`ลบ ${card.total} ไฟล์`, 'vaultdel', true),
  ] };
  return message;
}

export function lineAssistantReply(text: string, cards: AssistantCard[], now = new Date()): LineMessage[] {
  return shapeLineReply(text, cards, now).messages;
}

/** The card under a LINE answer that opens the conversation in the app's chat: what is there and one button. */
export function continueCard(link: { label: string; uri: string }, why: 'cards' | 'detail', left = 0): LineMessage {
  const said = why === 'detail'
    ? 'เปิดแชทนี้ต่อในแอป พร้อมเรื่องที่คุยไว้ ดูแบบละเอียด มีกราฟและตารางครบ'
    : left > 0 ? `อีก ${left} รายการอยู่ในแชทเดียวกันในแอป ตรวจรายละเอียดและยืนยันได้ครบที่นั่น` : 'เปิดแชทนี้ต่อในแอป ตรวจรายละเอียดครบ แล้วยืนยันได้ที่นั่น';
  return lineCard({ title: 'ทำต่อในแอป', subtitle: 'บทสนทนาเดิมเปิดต่อในเลขาในแอป', character: 'guide', compact: true,
    body: [{ type: 'text', text: said, size: 'sm', color: LINE_CARD_COLORS.text, wrap: true }],
    altText: why === 'detail' ? 'ทำต่อในแอป: ดูแบบละเอียดในเลขาในแอป' : `ทำต่อในแอป: ตรวจและยืนยัน${left > 0 ? `อีก ${left} รายการ` : 'รายการ'}ในเลขาในแอป`, footer: link });
}

/**
 * The LINE answer, and what did not fit: `left` cards LINE had no room for, `oversized` when a confirmation card was too
 * long to confirm in LINE. With `options.continueLink`, those (or `options.why` 'detail') end with ทำต่อในแอป instead.
 */
export function shapeLineReply(text: string, cards: AssistantCard[], now = new Date(), options: { continueLink?: { label: string; uri: string }; why?: 'cards' | 'detail'; focus?: ListFocus } = {}):
  { messages: LineMessage[]; left: number; oversized: boolean } {
  const context: ReplyContext = { continueLink: options.continueLink };
  const buddhistYear = new Date(now.getTime() + 7 * 3600_000).getUTCFullYear() + 543;
  const segments = segmentsOf(shapedLines(text), buddhistYear);
  const recordAt = segments.findIndex(isRecordList);
  const textOf = (part: Segment[]) => part.flatMap(segment => (segment.kind === 'text' ? segment.lines : segment.raw));
  const out: LineMessage[] = [];
  if (recordAt >= 0) {
    const before = textOf(segments.slice(0, recordAt));
    const after = textOf(segments.slice(recordAt + 1));
    const lead = before.join(' ').trim();
    out.push(...talkBubbles(before, now, 1).map(part => ({ type: 'text' as const, text: part })));
    out.push(listCard(segments[recordAt] as Extract<Segment, { kind: 'list' }>, lead, options.focus ?? listFocus(lead)));
    const tail = talkBubbles(after, now, 1);
    out.push(...tail.map(part => ({ type: 'text' as const, text: part })));
  } else {
    out.push(...talkBubbles(textOf(segments), now, 2).map(part => ({ type: 'text' as const, text: part.slice(0, LINE_TEXT_MAX) })));
  }
  const { messages: cardsOut, left } = cardMessages(cards, LINE_MAX_MESSAGES - out.length - 1, context);
  const messages: LineMessage[] = [...out, ...cardsOut];
  const link = context.continueLink;
  // The last place is kept for this line: more cards than LINE shows, or ทำต่อในแอป when the answer goes on in the app (a
  // card too long for LINE already carries the button in its own footer).
  if (link && (left > 0 || (options.why === 'detail' && !context.oversized))) messages.push(continueCard(link, left > 0 ? 'cards' : 'detail', left));
  else if (left > 0) messages.push({ type: 'text', text: `มีอีก ${left} รายการ เปิดดูในเลขาในแอปได้ครับ` });
  return {
    messages: messages.length ? messages.slice(0, LINE_MAX_MESSAGES) : [{ type: 'text', text: 'ขออภัยครับ ตอนนี้ยังตอบไม่ได้ ลองพิมพ์ใหม่อีกครั้งนะครับ' }],
    left, oversized: Boolean(context.oversized),
  };
}
