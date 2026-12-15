import type { GoogleRecord } from '../../../shared/googleSheets.js';
import type { LineMessage } from './line.js';
import { lineAppLink, lineCard, LINE_CARD_COLORS } from './lineCards.js';

// The person's own Google Sheet under an answer that asked for a table (owner, 2026-12-11, a LINE chat where "ตารางใช้จ่าย"
// got only the summary card: "ขอตารางค่าใช้จ่าย ... มึงส่ง Google Sheet ที่เป็นไฟล์ของเขา ... ถ้าเขาสร้างอ่ะนะ"). The summary
// stays; this card comes after it. Without a sheet yet, the card offers to make one. Replies go only to the person's own
// chat (line-webhook answers 1:1 chats only), and the file sits in their own Drive, so the link opens for them alone.
// Both buttons open outside LINE: Google does not sign in inside LINE's own browser.

export const TABLE_WORDS = /ตาราง|ชีต|ชีท|สเปรดชีต|เอ็กเซล|เอกเซล|spreadsheet|\bsheets?\b|\bexcel\b|\bxlsx\b/i;
// A schedule is not a spreadsheet (owner, 2026-12-15, a LINE screenshot: "แล้วตารางนัดประชุมอ่ะ" got the Google Sheet card,
// "กูไม่ได้ถามหานะเว้ย"): ตารางนัด / ตารางงาน / ตารางเวลา and the like are about the calendar.
const SCHEDULE_WORDS = /ตาราง\s*(?:นัด|งาน|เวลา|ประชุม|สอน|เรียน|ชีวิต|วันนี้|พรุ่งนี้|ออกกำลัง)/g;
export const asksForTable = (text: string) => TABLE_WORDS.test(text.replace(SCHEDULE_WORDS, ' '));

const FILE_ID = /^[A-Za-z0-9_-]{10,200}$/;

/** "an***@gmail.com": enough to tell which Google account, without the whole address. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return '';
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`.slice(0, 80);
}

/** Opens in the phone's own browser (or the Google Sheets app) instead of LINE's: LINE reads openExternalBrowser=1. */
export function outsideLine(uri: string): string {
  const url = new URL(uri);
  url.searchParams.set('openExternalBrowser', '1');
  return url.href;
}

/** The Google Sheets logo (the same file the app shows beside Google Sheets) beside the file's name and the word Google Sheets,
 *  the way a shared file looks (owner, 2026-12-11: "เอาให้ใส่โลโก้ กูเกิ้ลชีตเลย"). */
export const SHEETS_LOGO_PATH = '/brand/partners/google-sheets.png';
function sheetChip(name: string, under: string): Record<string, unknown> | null {
  const C = LINE_CARD_COLORS;
  const logo = lineAppLink(SHEETS_LOGO_PATH)?.uri;
  if (!logo || !logo.endsWith(SHEETS_LOGO_PATH)) return null;
  return { type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center', backgroundColor: C.subtle, cornerRadius: '12px',
    paddingAll: '12px', contents: [
      { type: 'image', url: logo, size: '36px', aspectRatio: '1:1', aspectMode: 'fit', flex: 0 },
      { type: 'box', layout: 'vertical', flex: 1, spacing: 'xs', contents: [
        { type: 'text', text: name, size: 'sm', weight: 'bold', color: C.text, wrap: true, maxLines: 2 },
        { type: 'text', text: under, size: 'xxs', color: C.muted, wrap: true },
      ] },
    ] };
}

export function lineSheetCard(record: GoogleRecord | null): LineMessage | null {
  const C = LINE_CARD_COLORS;
  const file = record?.file;
  if (record && file) {
    if (!FILE_ID.test(file.id)) return null;
    const name = (file.name || 'Google Sheet').slice(0, 60);
    const syncing = record.map?.fileId === file.id;
    const email = maskEmail(record.email);
    const chip = sheetChip(name, 'Google Sheets');
    return lineCard({
      title: 'Google Sheet ของคุณ', ...(chip ? {} : { subtitle: name }), character: 'report', compact: true,
      altText: `Google Sheet ของคุณ: ${name}`,
      body: [
        ...(chip ? [chip] : []),
        { type: 'text', ...(chip ? { margin: 'lg' } : {}), text: syncing ? 'ตารางรายรับรายจ่ายในบัญชี Google ของคุณ รายการที่บันทึกในแอปและ LINE จะลงในชีตนี้ด้วย'
          : 'ตารางรายรับรายจ่ายในบัญชี Google ของคุณ', size: 'sm', color: C.text, wrap: true },
        ...(email ? [{ type: 'text', text: `เปิดด้วยบัญชี Google ที่เชื่อมไว้ (${email})`, size: 'xs', color: C.muted, wrap: true, margin: 'md' }] : []),
      ],
      footer: { label: 'เปิด Google Sheet', uri: outsideLine(`https://docs.google.com/spreadsheets/d/${file.id}/edit`) },
    });
  }
  // Not connected, or connected with no sheet chosen yet: the same page picks or makes one.
  const link = lineAppLink('/connect-sheets', 'สร้าง Google Sheet');
  if (!link) return null;
  const status = record ? 'ยังไม่ได้เลือกชีต' : 'ยังไม่ได้เชื่อม';
  const chip = sheetChip('Google Sheets', status);
  return lineCard({
    title: 'Google Sheet', ...(chip ? {} : { subtitle: status }), character: 'report', compact: true,
    altText: 'สร้าง Google Sheet ตารางรายรับรายจ่ายของคุณ',
    body: [
      ...(chip ? [chip] : []),
      { type: 'text', ...(chip ? { margin: 'lg' } : {}), text: 'สร้างตารางรายรับรายจ่ายใน Google Sheet ของคุณได้ รายการที่บันทึกในแอปและ LINE จะลงในชีตให้เอง', size: 'sm', color: C.text, wrap: true },
    ],
    footer: { label: link.label, uri: outsideLine(link.uri) },
  });
}
