import type { LineMessage } from './line.js';
import { lineAppLink, lineCard, LINE_CARD_COLORS } from './lineCards.js';
import { findUserByLineId, lineMemoryTurns, linePlanTier, saveChatHistory, type UserRow } from './lineAssistant.js';
import { checkLinkedAccountWriteAccess } from './linkedAccountAccess.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { deleteVaultFile, listVaultFiles, storeVaultFile, updateVaultFile } from './vault.js';
import { LINE_PENDING, VAULT_KIND_LABEL, VAULT_MAX_BYTES, sniffVaultMime, type VaultKind } from '../../../shared/vault.js';
import { PLAN_LIMITS, type PlanTier } from '../../../shared/plans.js';
import { buildLineUpgradeMessages } from './lineUpgrade.js';
import { inFirstWeek } from '../../../shared/firstWeek.js';
import { lineSignupOn } from './lineFirst.js';
import { buildConnectFirst } from './lineLinkCards.js';
import { ATTACHMENT_MAX_BYTES, FILE_READS_PER_10_MIN, MAX_FILES, checkAttachment, checkAttachments } from '../ai/attachment.js';
import type { AssistantCard, ChatFile } from '../ai/types.js';
import type { SavedSlip } from '../ai/lineSlipSave.js';
import type { LineAnswer } from '../ai/lineBridge.js';
import { dropImageParts, groupIdFor, linkCardsToFiles, noteImagePart, rememberFileLinks, rememberFileProposals, saveCardGroup, type ImagePart } from './lineFileLinks.js';
import { cardGroupMessage, lineAssistantReply } from '../ai/lineFormat.js';
import { lineSavedHistoryText, recordRef, type ChannelTurn } from '../ai/crossChannel.js';
import { isChoiceCard } from '../ai/choices.js';
import { rateLimit } from '../security/rateLimit.js';
import { lineAreaOpen } from './lineLaunch.js';
import { SheetFileError, sheetFileKind, spreadsheetText } from '../../../shared/sheetFileText.js';
import { DocumentFileError, documentFileKind, documentText } from '../../../shared/documentFileText.js';
import { sheetConvertTap } from './lineSheetConvert.js';
import { sheetsOpenFor } from './lineSheetCards.js';
import { askJobs, certAskCard, certAskText, certHistoryText, certKeptCard, certsKeptCard, markHeldCert, settleCerts, type CertDeps } from './lineCerts.js';
import type { CertJob } from '../ai/wht50Match.js';
import { repeatRows, slipRows, type SkipKind, type SlipPart } from './lineSlipSet.js';
import { isBillLimitText } from '../ai/fileReads.js';
import { askWorkJob, openWorkJobs, settlePiece, settleWorkSet, workFileAnswer, type WorkFileDeps, type WorkJob } from './lineWorkFiles.js';

/** `work`: ไฟล์งาน / บรีฟ (owner, 2026-12-18), kept as the vault's `other` with its job on it (lineWorkFiles.ts). */
type AttachKind = 'wht50' | 'contract' | 'expense' | 'other' | 'work';
const vaultKind = (kind: AttachKind): VaultKind => (kind === 'work' ? 'other' : kind);
const kindWords = (kind: AttachKind) => (kind === 'work' ? 'ไฟล์งาน' : VAULT_KIND_LABEL[kind]);
/** The clean-up link a held file keeps for itself (lineFileLinks.ts finds proposals by `p_` + an id of this shape). */
const selfLink = (fileId: string) => `p_${fileId}`;
export type VaultAction = { step: 'choose'; kind: AttachKind; fileId: string; /** Jobs the card before already showed: left out of the list. */ skip?: string[] }
  | { step: 'attach'; kind: Exclude<AttachKind, 'other'>; fileId: string; targetId: string }
  | { step: 'drop'; kind: 'other'; fileId: string }
  /** Pictures sent together (lineWorkFiles.ts): the job they all go to, or null for ไม่เก็บ. */
  | { step: 'workset'; groupId: string; targetId: string | null }
  /** Which งานย่อย of the job they are for. */
  | { step: 'piece'; target: { fileId: string } | { groupId: string }; jobId: string; partId: string };
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const actionPattern = new RegExp(`^vault:(choose|attach|drop):(wht50|contract|expense|other|work):(${uuid})(?::([A-Za-z0-9_-]{1,120}))?$`, 'i');

// งานอื่น / เปลี่ยนงาน on a ใบ 50 ทวิ card (lineCerts.ts): the jobs to choose from, without the ones that card showed.
const morePattern = new RegExp(`^vault:more:wht50:(${uuid})((?::[A-Za-z0-9_-]{1,40}){1,5})$`, 'i');

const worksetPattern = /^vault:(?:workset:(g[A-Za-z0-9]{6,40}):([A-Za-z0-9_-]{1,120})|worksetdrop:(g[A-Za-z0-9]{6,40}))$/;

const piecePattern = new RegExp(`^vault:piece:(?:f:(${uuid})|g:(g[A-Za-z0-9]{6,40})):([A-Za-z0-9_-]{1,120}):([a-z0-9][a-z0-9-]{0,39})$`, 'i');

export function decodeVaultAction(data: string): VaultAction | null {
  const piece = piecePattern.exec(data);
  if (piece) return { step: 'piece', target: piece[1] ? { fileId: piece[1] } : { groupId: piece[2] }, jobId: piece[3], partId: piece[4] };
  const set = worksetPattern.exec(data);
  if (set) return { step: 'workset', groupId: set[1] ?? set[3], targetId: set[2] ?? null };
  const more = morePattern.exec(data);
  if (more) return { step: 'choose', kind: 'wht50', fileId: more[1], skip: more[2].split(':').filter(Boolean) };
  const match = actionPattern.exec(data);
  if (!match) return null;
  const [, step, kind, fileId, targetId] = match;
  if (step === 'choose' && !targetId) return { step, kind: kind as AttachKind, fileId };
  if (step === 'drop' && kind === 'other' && !targetId) return { step, kind, fileId };
  if (step === 'attach' && kind !== 'other' && targetId) return { step, kind: kind as Exclude<AttachKind, 'other'>, fileId, targetId };
  return null;
}

export interface LineFileEvent { id?: string; type: string; fileName?: string; fileSize?: number; quoteToken?: string; imageSet?: { id?: string; index?: number; total?: number } }

async function owner(lineUserId: string): Promise<{ user: UserRow; auth: NonNullable<Awaited<ReturnType<ReturnType<typeof getSupabaseAdmin>['auth']['admin']['getUserById']>>['data']['user']>; maxFiles?: number; tier?: PlanTier } | LineMessage | LineMessage[]> {
  const user = await findUserByLineId(lineUserId);
  // A picture or file from a chat without an account: connect first, like anything else it sends (owner, 2026-11-15).
  if (!user) return buildConnectFirst({ liffId: process.env.LIFF_ID, signup: lineSignupOn() });
  const access = await checkLinkedAccountWriteAccess(user.user_id);
  if (!access.allowed) return { type: 'text', text: access.error };
  // The document vault is not on the website for ordinary accounts yet, so LINE does not keep files for them either.
  if (!await lineAreaOpen('vault', user.user_id)) return { type: 'text', text: 'ตอนนี้ LINE ยังรับไฟล์และรูปภาพไม่ได้ครับ' };
  const account = await getSupabaseAdmin().auth.admin.getUserById(user.user_id);
  // Files follow the LINE chat (owner, 2026-11-13: "ปลดให้หมด"): every account while the free allowance is on, with the
  // free vault's file count as on the website (vault-upload.ts); Pro only while it is off, as production is today.
  // Each plan keeps its own number of files (shared/plans.ts: Free 5, Plus 50, Pro without limit).
  const tier = account.error || !account.data.user ? 'free' : await linePlanTier(user.user_id);
  if (account.error || !account.data.user) {
    return { type: 'text', text: 'การแนบไฟล์ผ่าน LINE ใช้ได้ในช่วงทดลองหรือแพ็กเกจ Plus และ Pro ครับ' };
  }
  return { user, auth: account.data.user, maxFiles: PLAN_LIMITS[tier].vaultBytes, tier };
}

/** Limit the bytes while streaming; LINE may omit or misstate the Content-Length. */
export async function readLineFile(id: string, token: string, fetcher: typeof fetch = fetch): Promise<Buffer> {
  if (!/^\d{1,40}$/.test(id)) throw new Error('Invalid LINE message ID');
  const response = await fetcher(`https://api-data.line.me/v2/bot/message/${id}/content`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || !response.body) throw new Error('LINE content unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > VAULT_MAX_BYTES) throw new Error('LINE file exceeds vault limit');
      chunks.push(value);
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  return Buffer.concat(chunks, size);
}

const choice = (label: string, kind: AttachKind, fileId: string) => ({
  type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', margin: 'sm',
  action: { type: 'postback', label, data: `vault:choose:${kind}:${fileId}` },
});

/**
 * When a slip or file sent in LINE cannot be saved, or not all of it (owner, 2026-12-04: "ถ้าบันทึกไม่ได้หรือไม่ครบหรือระบบ
 * ขัดข้อง ... บอกให้ลูกค้ากดที่เมนูส่งสลิป ... ไปบันทึกในแชทเลขาที่เราเตรียมไว้"): the way that takes five files at once,
 * เลขา's chat in the app, which the menu's ส่งสลิป opens; with its own button too.
 */
export function slipFallbackCard(reason = 'ยังบันทึกจากรูปนี้ไม่สำเร็จครับ', liffId: string | undefined = process.env.LIFF_ID): LineMessage {
  const text = `${reason}\nกดปุ่ม "ส่งสลิป" ในเมนูด้านล่าง หรือปุ่มนี้ แล้วส่งสลิปในแชทเลขา ส่งได้ครั้งละ 5 ไฟล์ เลขาบันทึกให้ครบ`;
  if (!liffId) return { type: 'text', text };
  return { type: 'flex', altText: text, contents: { type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'sm', contents: [
      { type: 'text', text: reason, size: 'sm', weight: 'bold', color: LINE_CARD_COLORS.text, wrap: true },
      { type: 'text', text: 'กดปุ่ม "ส่งสลิป" ในเมนูด้านล่าง หรือปุ่มนี้ แล้วส่งสลิปในแชทเลขา ส่งได้ครั้งละ 5 ไฟล์ เลขาบันทึกให้ครบ', size: 'xs', color: LINE_CARD_COLORS.muted, wrap: true },
    ] },
    footer: { type: 'box', layout: 'vertical', paddingAll: '16px', paddingTop: '0px', contents: [
      { type: 'button', style: 'primary', height: 'sm', color: LINE_CARD_COLORS.accent,
        action: { type: 'uri', label: 'ส่งในแชทเลขา', uri: `https://liff.line.me/${liffId}?openPath=${encodeURIComponent('/assistant?attach=slips')}` } },
    ] },
  } } as LineMessage;
}

/** A file sent in LINE is kept only when asked (owner, 2026-12-06: "ยังไม่ได้บอกให้บันทึกเลย ... มันก็ดันบันทึกเข้าคลังกู"): a type
 *  keeps it in คลังเอกสาร, ไม่เก็บ removes it, and nothing tapped leaves it out (the morning clean-up, lineFileLinks.ts). */
/** `known`: what เลขา already read the file to be (its attach card). Then the card does not ask the type again (owner,
 *  2026-12-06: "ส่งการ์ดมาถามทั้งๆที่รู้ว่าเป็นใบ 50 ทวิ"): one button keeps it as that, with its record when there is one. */
export function fileSavedCard(fileId: string, fileName: string, known?: { fileKind: AttachKind; jobId?: string; jobName?: string; expenseId?: string; expenseName?: string }): LineMessage {
  const drop = { type: 'button', style: 'link', height: 'sm', margin: 'sm', color: LINE_CARD_COLORS.muted, action: { type: 'postback', label: 'ไม่เก็บ', data: `vault:drop:other:${fileId}` } };
  if (known && (known.fileKind !== 'other' || known.jobId)) {
    const kind = known.fileKind === 'other' ? 'work' : known.fileKind;
    const targetId = kind === 'expense' ? known.expenseId : known.jobId;
    const target = (kind === 'expense' ? known.expenseName : known.jobName) || '';
    const attach = targetId && /^[A-Za-z0-9_-]{1,120}$/.test(targetId);
    const label = kindWords(kind);
    // One button on its own, like เริ่มใช้งาน (owner, 2026-12-06: "ทำแค่ช่องยืนยันอันเดียวอยู่ด้านล่าง ... ไม่ต้องให้มาเป็นการ์ด"):
    // เลขา's words above say what the file is; not tapped, the file is not kept.
    // LINE cuts a button's words at 20 characters: fixed short ones; the record's name is in เลขา's words and the alt text.
    const text = attach ? (kind === 'expense' ? 'เก็บและแนบกับรายจ่าย' : 'เก็บและแนบกับงานนี้') : `เก็บเป็น${label}`;
    return { type: 'flex', altText: `${text}${attach && target ? ` ${target}` : ''} · ${fileName}`.slice(0, 300), contents: {
      type: 'bubble', size: 'kilo',
      body: { type: 'box', layout: 'vertical', paddingAll: '12px', contents: [
        { type: 'button', style: 'primary', color: LINE_CARD_COLORS.accent, height: 'sm',
          action: { type: 'postback', label: text.slice(0, 20), data: attach ? `vault:attach:${kind}:${fileId}:${targetId}` : `vault:choose:${kind}:${fileId}` } },
      ] },
    } } as LineMessage;
  }
  return lineCard({
    compact: true, title: 'เก็บไฟล์นี้ไว้ไหม', subtitle: 'ยังไม่ได้เก็บในคลังเอกสาร', character: 'document',
    altText: `เก็บ ${fileName} ไว้ในคลังเอกสารไหม`,
    body: [
      { type: 'text', text: fileName.slice(0, 100), size: 'sm', weight: 'bold', color: LINE_CARD_COLORS.text, wrap: true },
      { type: 'text', text: 'เลือกประเภทเพื่อเก็บไฟล์และผูกกับงานหรือรายจ่าย', size: 'xs', color: LINE_CARD_COLORS.muted, wrap: true, margin: 'md' },
      choice('ไฟล์งาน / บรีฟ', 'work', fileId), choice('ใบ 50 ทวิ', 'wht50', fileId), choice('สัญญา / PO', 'contract', fileId),
      choice('บิล / สลิป', 'expense', fileId), choice('เก็บเป็นไฟล์อื่น', 'other', fileId),
      drop,
    ],
    note: 'ถ้าไม่เลือก ไฟล์จะไม่ถูกเก็บ',
  });
}

/** Said above the keep card when เลขา read nothing from the file. */
export const UNREAD_FILE_TEXT = 'เลขายังอ่านรายการจากไฟล์นี้ไม่ได้ครับ ถ้าเป็นสลิปหรือบิล ลองส่งใหม่อีกครั้ง ถ้าต้องการเก็บไฟล์ไว้ เลือกประเภทด้านล่าง';

/** What a person sending a picture or PDF in LINE asks of เลขา, in their words. */
// Slips are recorded without questions (owner, 2026-12-03: "มันถามเยอะจนเกินไป ... ถ้ามันเป็นสลิปมันก็น่าจะมีอย่างเดียว ก็สลิป
// จ่าย ... กับสลิปรับเงินแค่นั้นแหละ"); only a file that is not a slip is asked about. The cards made from slips are then
// saved at once (ai/lineSlipSave.ts).
const SLIP_RULE = 'ถ้าเป็นสลิปโอนเงิน ไม่ต้องถามอะไรเลย ให้เตรียมรายการทันที: เงินออกจากบัญชีของฉันเป็นรายจ่าย ตั้งชื่อจากผู้รับเงิน เลือกหมวดจากชื่อผู้รับและข้อความในสลิป ถ้าไม่แน่ใจใช้หมวด อื่นๆ; เงินเข้าบัญชีของฉันเป็นรับเงินของงานที่ยอดตรงกัน ถ้าไม่มีงานที่ตรงให้เพิ่มเป็นงานใหม่ที่รับเงินแล้ว ชื่อลูกค้าเป็นชื่อผู้โอน ห้ามถามว่าเป็นสลิปไหม ห้ามถามหมวดหมู่ ห้ามถามเรื่องใบ 50 ทวิ ถ้าไฟล์ไม่ใช่สลิป ให้เตรียมการ์ดจากเอกสารนั้นทันทีถ้าเตรียมได้ ไม่ต้องขออนุญาตก่อน ตอบสั้นไม่เกิน 2 บรรทัด ถามเฉพาะเมื่ออ่านไม่ออกว่าเป็นเอกสารอะไร';
export const LINE_FILE_REQUEST = `ช่วยอ่านไฟล์นี้ แล้วเตรียมบันทึกรายรับหรือรายจ่ายให้หน่อย ${SLIP_RULE}`;
/** A spreadsheet in LINE: เลขา prepares a card for each record row (at most LINE_SHEET_ROWS of them). */
export const LINE_SHEET_REQUEST = 'ช่วยอ่านตารางในไฟล์นี้ แล้วเตรียมบันทึกรายรับหรือรายจ่ายให้ทุกแถวที่เป็นรายการ แถวหัวตารางและแถวรวมไม่ต้องบันทึก';
/** More rows than this go to the app's import (one go, columns matched there) instead of a card per row in the chat. */
export const LINE_SHEET_ROWS = 20;

/** A long spreadsheet: the app's นำเข้าจาก Excel takes the whole file at once. */
export function sheetImportCard(fileName: string, rows: number, tabs: number): LineMessage {
  return lineCard({
    title: `ไฟล์นี้มี ${rows.toLocaleString('en-US')} แถว`, subtitle: fileName, character: 'document', compact: true,
    altText: `ไฟล์ ${fileName} มี ${rows} แถว นำเข้าทีเดียวได้ที่ เมนู งาน › นำเข้าจาก Excel`,
    body: [
      { type: 'text', text: `ในแชท เลขาเตรียมให้ครั้งละไม่เกิน ${LINE_SHEET_ROWS} แถว ไฟล์ยาวแบบนี้${tabs > 1 ? ` (${tabs} แท็บ)` : ''} นำเข้าทีเดียวได้ที่ เมนู งาน › นำเข้าจาก Excel ระบบจับคอลัมน์ให้ และให้ตรวจก่อนบันทึก`, size: 'sm', color: LINE_CARD_COLORS.muted, wrap: true },
    ],
    ...(lineAppLink('/jobs', 'เปิดหน้างาน') ? { footer: lineAppLink('/jobs', 'เปิดหน้างาน')! } : {}),
  });
}

const SHEET_ERRORS: Record<SheetFileError['code'], string> = {
  type: 'เปิดไฟล์นี้ไม่ได้ครับ ไฟล์อาจเสียหายหรือมีรหัสผ่าน ลองบันทึกเป็น .xlsx หรือ .csv แล้วส่งใหม่',
  empty: 'ไม่พบข้อมูลในไฟล์นี้ครับ',
  big: 'ไฟล์ตารางนี้ใหญ่เกินไปครับ นำเข้าได้ที่ เมนู งาน › นำเข้าจาก Excel ในแอป',
};

/**
 * A spreadsheet sent in LINE (owner, 2026-11-13: "รับไฟล์ Excel ทางแชท"): read on the server into the text the app's chat
 * makes (shared/sheetFileText.ts, personal data masked), then เลขา prepares its confirmation cards, as for a PDF. A long
 * file goes to the app's import instead (no tokens spent); an .xls / .ods / Numbers file is asked to be saved as .xlsx.
 * The document vault keeps pictures and PDFs only, so the spreadsheet itself is not kept.
 */
async function handleLineSheetFile(user: UserRow, event: LineFileEvent, token: string, deps: LineFileDeps): Promise<LineMessage[]> {
  const name = (event.fileName || 'ตาราง.xlsx').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
  if (sheetFileKind(name) === 'old') {
    // The app's import reads .xls, .ods and the rest (frontend/src/features/import/readWorkbook.ts): send it there, no re-saving.
    return [{ type: 'text', text: 'ไฟล์นี้นำเข้าในแอปได้เลยครับ เปิด เมนู งาน › นำเข้าจาก Excel แล้วเลือกไฟล์นี้ ระบบจับคอลัมน์ให้และให้ตรวจก่อนบันทึก' }];
  }
  let bytes: Buffer;
  try { bytes = await (deps.read ?? readLineFile)(event.id!, token); }
  catch { return [{ type: 'text', text: 'ยังรับไฟล์ไม่สำเร็จครับ กรุณาส่งใหม่อีกครั้ง' }]; }
  let read: ReturnType<typeof spreadsheetText>;
  try { read = spreadsheetText(name, new Uint8Array(bytes)); }
  catch (error) { return [{ type: 'text', text: SHEET_ERRORS[error instanceof SheetFileError ? error.code : 'type'] }]; }
  const messages = read.dataRows > LINE_SHEET_ROWS ? [sheetImportCard(name, read.dataRows, read.tabs)] : await askAboutText(user, name, read.text, LINE_SHEET_REQUEST, deps, {
    none: 'อ่านตารางได้แล้ว แต่ตอนนี้เลขายังเตรียมรายการให้ไม่ได้ครับ ลองส่งใหม่อีกครั้ง หรือนำเข้าที่ เมนู งาน › นำเข้าจาก Excel',
    failed: 'เลขาอ่านตารางนี้ไม่สำเร็จครับ ลองส่งใหม่อีกครั้ง', log: 'line-sheet',
  });
  return withGoogleTap(messages, user, event, name, deps);
}

/** เปิดใน Google Sheets / Docs / Slides under the answer to a file, where the Sheets test feature (which holds the Google
 *  connection) is open to the account (lineSheetConvert.ts). */
async function withGoogleTap(messages: LineMessage[], user: UserRow, event: LineFileEvent, name: string, deps: LineFileDeps): Promise<LineMessage[]> {
  const open = await (deps.sheetsOpen ?? sheetsOpenFor)(user.user_id).catch(() => false);
  if (!open || !messages.length || !event.id) return messages;
  const last = messages[messages.length - 1] as LineMessage & { quickReply?: unknown };
  return [...messages.slice(0, -1), { ...last, quickReply: { items: [sheetConvertTap(event.id, name)] } } as LineMessage];
}

/**
 * A file read into text on the server (a spreadsheet or a document), given to เลขา like a file in the app's chat: its
 * answer and confirmation cards come back, the chat history keeps "[ส่งไฟล์] name". The same file allowance as pictures.
 */
async function askAboutText(user: UserRow, name: string, text: string, request: string, deps: LineFileDeps, words: { none: string; failed: string; log: string }): Promise<LineMessage[]> {
  try {
    await (deps.rateLimit ?? rateLimit)('assistant-file', user.user_id, FILE_READS_PER_10_MIN, 600);
    const file = checkAttachment({ name, mimeType: 'text/plain', data: Buffer.from(text, 'utf8').toString('base64') });
    const answer = deps.answer ?? (async (account, said, history, files) => (await import('../ai/lineBridge.js')).lineAssistantAnswer(account, said, history, {}, files));
    const answered = await answer(user, request, lineMemoryTurns(user.notif_settings), [file]);
    if (!answered) return [{ type: 'text', text: words.none }];
    try { await (deps.saveHistory ?? saveChatHistory)(user, `[ส่งไฟล์] ${name}`.slice(0, 200), answered.text.slice(0, 1000)); }
    catch { console.error(`${words.log}: chat history not saved`); }
    return answered.messages.slice(0, 5);
  } catch (error) {
    const failure = error as { status?: number; message?: string } | null;
    console.error(`${words.log}: reading the file failed`, { status: failure?.status ?? null });
    return [{ type: 'text', text: failure?.status && failure.status < 500 && failure.message ? failure.message : words.failed }];
  }
}

/** A Word or PowerPoint file: เลขา prepares a card for any money it holds, or says in a line what the file is about. */
export const LINE_DOC_REQUEST = 'ช่วยอ่านเอกสารนี้ ถ้ามีรายรับหรือรายจ่าย เช่น ใบเสนอราคา ใบแจ้งหนี้ หรือใบเสร็จ ให้เตรียมบันทึกให้ ถ้าไม่มีรายการเงิน ให้บอกสั้น ๆ ว่าเอกสารนี้เกี่ยวกับอะไร';
const DOC_ERRORS: Record<DocumentFileError['code'], string> = {
  type: 'เปิดไฟล์นี้ไม่ได้ครับ ไฟล์อาจเสียหายหรือมีรหัสผ่าน ลองบันทึกเป็น PDF แล้วส่งใหม่',
  empty: 'ไม่พบข้อความในไฟล์นี้ครับ ถ้าเป็นรูปสแกน ให้ส่งเป็นรูปหรือ PDF แทน',
  big: 'ไฟล์นี้ใหญ่เกินไปครับ ลองบันทึกเป็น PDF แล้วส่งใหม่',
};

/**
 * A Word or PowerPoint file sent in LINE (owner, 2026-11-13: "ส่งไฟล์ Word / PowerPoint ใน LINE"): its words read on the
 * server as the app's chat reads them (shared/documentFileText.ts, personal data masked), then เลขา prepares its cards,
 * as for a spreadsheet. A .doc / .ppt / Pages / Keynote file is asked to be saved as .docx / .pptx or PDF. The document
 * vault keeps pictures and PDFs only, so the file itself is not kept.
 */
async function handleLineDocFile(user: UserRow, event: LineFileEvent, token: string, deps: LineFileDeps): Promise<LineMessage[]> {
  const name = (event.fileName || 'เอกสาร.docx').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
  if (documentFileKind(name) === 'old') {
    return [{ type: 'text', text: 'ตอนนี้ในแชท LINE เลขาอ่านไฟล์ Word แบบ .docx และ PowerPoint แบบ .pptx ได้ครับ ไฟล์นี้ให้เปิดแล้วบันทึกเป็น .docx / .pptx หรือ PDF ก่อนส่ง' }];
  }
  let bytes: Buffer;
  try { bytes = await (deps.read ?? readLineFile)(event.id!, token); }
  catch { return [{ type: 'text', text: 'ยังรับไฟล์ไม่สำเร็จครับ กรุณาส่งใหม่อีกครั้ง' }]; }
  let read: ReturnType<typeof documentText>;
  try { read = documentText(name, new Uint8Array(bytes)); }
  catch (error) { return [{ type: 'text', text: DOC_ERRORS[error instanceof DocumentFileError ? error.code : 'type'] }]; }
  const messages = await askAboutText(user, name, read.text, LINE_DOC_REQUEST, deps, {
    none: 'อ่านเอกสารได้แล้ว แต่ตอนนี้เลขายังเตรียมรายการให้ไม่ได้ครับ ลองส่งใหม่อีกครั้ง', failed: 'เลขาอ่านเอกสารนี้ไม่สำเร็จครับ ลองส่งใหม่อีกครั้ง', log: 'line-doc',
  });
  return withGoogleTap(messages, user, event, name, deps);
}

/** Replaceable parts, for tests. */
export interface LineFileDeps {
  owner?: typeof owner;
  read?: typeof readLineFile;
  store?: typeof storeVaultFile;
  /** Takes a kept picture out of the vault (one that is not about money). */
  dropFile?: (userId: string, fileId: string) => Promise<void>;
  answer?: (user: UserRow, text: string, history: { role: 'user' | 'assistant'; text: string }[], files: ChatFile[]) => Promise<LineAnswer | null>;
  remember?: typeof rememberFileProposals;
  saveHistory?: typeof saveChatHistory;
  rateLimit?: typeof rateLimit;
  /** Whether the Sheets test feature is open to the account (the เปิดใน Google … tap). */
  sheetsOpen?: (userId: string) => Promise<boolean>;
  /** ใบ 50 ทวิ (lineCerts.ts): the vault's files, the write that keeps one with its job, the mark on one still held. */
  vaultFiles?: CertDeps['vaultFiles'];
  attachCert?: CertDeps['attachCert'];
  markCert?: typeof markHeldCert;
  /** Saves the cards made from slips at once (ai/lineSlipSave.ts). */
  saveSlips?: (userId: string, cards: AssistantCard[], fileId?: string) => Promise<{ saved: SavedSlip[]; rest: AssistantCard[]; repeats?: Extract<AssistantCard, { kind: 'confirm' }>[]; after?: () => Promise<void> }>;
  /** ไฟล์งาน of a picture set (lineWorkFiles.ts). */
  work?: WorkFileDeps;
  /** Once per key (the month's limit said once for pictures sent together). */
  once?: (key: string) => Promise<boolean>;
}

/** A quote token LINE gave this message (an opaque string; anything odd is left out rather than refused by LINE). */
export const validQuote = (token: unknown): token is string => typeof token === 'string' && /^[A-Za-z0-9_\-+/=.]{8,200}$/.test(token);
const saveSlipsNow = async (userId: string, cards: AssistantCard[], fileId?: string) => (await import('../ai/lineSlipSave.js')).saveSlipCards(userId, cards, fileId ? { fileId } : {});
const slipMessages = async (saved: SavedSlip[], repeats: Extract<AssistantCard, { kind: 'confirm' }>[] = []) => { const made = await import('../ai/lineSlipSave.js'); return [...made.savedSlipMessages(saved), ...made.repeatSlipMessages(repeats)]; };

/**
 * A picture or PDF sent in LINE (owner, 2026-11-06: "อ่านไฟล์ PDF อ่านรูปภาพ ... แกะออกมาเพื่อบันทึกรายจ่ายหรือรายรับ ...
 * เหมือนแบบในเลขากระรอกเลยในแอป", then "อ่านทันที แล้วเสนอการ์ดบันทึก"). The file goes into คลังเอกสาร first, as before;
 * then เลขา reads it like a file in the app's chat and answers with its confirmation cards, which remember the file so
 * the one confirmed gets it attached (lineFileLinks.ts). When nothing is prepared from it (a contract),
 * when เลขา is not on for the account, or when it cannot be read, the earlier card asks what the file is.
 * A ใบ 50 ทวิ (owner, 2026-12-15) is kept with its job at once when one job fits its amount, and asked about otherwise
 * (lineCerts.ts): never a card that only records a job while the certificate itself is left out.
 */
export async function handleLineFileMessage(lineUserId: string, event: LineFileEvent, token: string, deps: LineFileDeps = {}): Promise<LineMessage[]> {
  if (event.type !== 'image' && event.type !== 'file') throw new Error('Not a file event');
  if (!event.id || !/^\d{1,40}$/.test(event.id)) return [{ type: 'text', text: 'อ่านรหัสไฟล์จาก LINE ไม่ได้ กรุณาส่งใหม่ครับ' }];
  if (event.fileSize && event.fileSize > VAULT_MAX_BYTES) return [{ type: 'text', text: 'ไฟล์ใหญ่เกิน 10 MB กรุณาลดขนาดแล้วส่งใหม่ครับ' }];
  const access = await (deps.owner ?? owner)(lineUserId);
  if (Array.isArray(access)) return access;
  if ('type' in access) return [access];
  // Which account answered, for a picture of several sent at once (lineSlipSet.ts gathers them into one card).
  return Object.assign(await answerLineFile(access, event, token, deps), { userId: access.user.user_id });
}

type FileAccess = Exclude<Awaited<ReturnType<typeof owner>>, LineMessage | LineMessage[]>;
/** A picture that saved nothing and needs nothing (not money, not read): in a set of two or more it waits for the set's
 *  one card, which says so (lineSlipSet.ts); by itself, or late, it answers with `messages` as before. */
const skipped = (messages: LineMessage[], kind: SkipKind): LineMessage[] => Object.assign(messages, { slipPart: { rows: [], quiet: true, skipped: kind } satisfies SlipPart });
async function answerLineFile(access: FileAccess, event: LineFileEvent, token: string, deps: LineFileDeps): Promise<LineMessage[]> {
  // A spreadsheet is read into text for เลขา (the vault keeps pictures and PDFs only).
  if (event.type === 'file' && sheetFileKind(event.fileName || '')) return handleLineSheetFile(access.user, event, token, deps);
  // So is a Word or PowerPoint file.
  if (event.type === 'file' && documentFileKind(event.fileName || '')) return handleLineDocFile(access.user, event, token, deps);
  let bytes: Buffer;
  let saved: { id: string; fileName: string };
  const begun = Date.now();
  try {
    bytes = await (deps.read ?? readLineFile)(event.id!, token);
    saved = await (deps.store ?? storeVaultFile)({ kind: 'user', id: access.user.user_id }, access.auth, bytes, {
      kind: 'other', jobId: LINE_PENDING, fileName: event.fileName || (event.type === 'image' ? 'รูปจาก LINE' : 'ไฟล์จาก LINE'),
    }, access.maxFiles);
  } catch (error) {
    // A free vault at its file count says so, as the website does; pictures sent together say it once.
    if ((error as { code?: string } | null)?.code === 'vault_free_full') {
      if (event.imageSet?.id && !(await onceInSet(`vault-full:${access.user.user_id}:${groupIdFor(event.imageSet.id)}`, deps))) return [];
      return [{ type: 'text', text: (error as Error).message }];
    }
    console.error('line-vault: upload failed', { type: error instanceof Error ? error.message : 'unknown' });
    return skipped([{ type: 'text', text: 'ยังเก็บไฟล์ไม่สำเร็จครับ รองรับ PDF, JPG, PNG, WEBP ไม่เกิน 10 MB' }, slipFallbackCard('ส่งในแชทนี้ยังไม่สำเร็จครับ')], 'unread');
  }
  // Held out of sight until the person agrees; the morning clean-up finds it by this link if nothing is tapped.
  await (deps.remember ?? rememberFileProposals)(access.user.user_id, saved.id, [selfLink(saved.id)]).catch(() => console.error('line-vault: a held file has no clean-up link'));
  const keep = fileSavedCard(saved.id, saved.fileName);
  // Never the keep card on its own (owner, 2026-12-21, a LINE screenshot: a picture answered by "เก็บไฟล์นี้ไว้ไหม" and nothing
  // else): when เลขา read nothing from it, one line says so first.
  const unread = (): LineMessage[] => skipped([{ type: 'text', text: UNREAD_FILE_TEXT }, keep], 'unread');
  const drop = (why: string) => (deps.dropFile ?? ((userId: string, id: string) => deleteVaultFile({ kind: 'user', id: userId }, id)))(access.user.user_id, saved.id)
    .catch(() => console.error(`line-vault: ${why} stayed in the vault`));
  const firstInSet = (key: string) => onceInSet(key, deps);
  const mime = sniffVaultMime(bytes.subarray(0, 16));
  if (!mime) return unread();
  if (bytes.length > ATTACHMENT_MAX_BYTES) return skipped([{ type: 'text', text: 'ไฟล์ใหญ่เกิน 4 MB เลขาอ่านให้ไม่ได้ครับ' }, keep], 'unread');
  try {
    await (deps.rateLimit ?? rateLimit)('assistant-file', access.user.user_id, FILE_READS_PER_10_MIN, 600);
    const file = checkAttachment({ name: saved.fileName, mimeType: mime, data: bytes.toString('base64') });
    const answer = deps.answer ?? (async (user, text, history, files) => (await import('../ai/lineBridge.js')).lineAssistantAnswer(user, text, history, {}, files, { slipFast: true, limited: true }));
    const reading = Date.now();
    const answered = await answer(access.user, LINE_FILE_REQUEST, lineMemoryTurns(access.user.notif_settings), [file]);
    console.info('line-vault: read', { fileMs: reading - begun, ms: Date.now() - reading, cards: answered?.proposalIds?.length ?? 0 });
    if (!answered) return unread();
    // Past the month's bills with several pictures sent together (owner, 2026-12-17: thirty slips on Free still read ten, the
    // rule as it was): the limit and the plans are said once, by the first picture past it; the others are not kept and say
    // nothing, instead of the same answer twenty times.
    if (event.imageSet?.id && isBillLimitText(answered.reply?.text ?? answered.text) && !answered.proposalIds?.length) {
      const key = `bills-over:${access.user.user_id}:${groupIdFor(event.imageSet.id)}`;
      if (!(await firstInSet(key))) {
        await drop('a picture past the limit');
        return [];
      }
    }
    // Past the month's bills: the limit and the plans, and nothing kept (owner, 2026-12-21, a LINE screenshot of
    // "เก็บไฟล์นี้ไว้ไหม" under a limit: "ใครที่ส่งเกินโคต้า ... แจ้งเตือนแนะนำให้เขาเติมโปร จบๆ ละไม่ต้องขึ้นการ์ดนี้").
    if (isBillLimitText(answered.reply?.text ?? answered.text) && !answered.proposalIds?.length) {
      await drop('a picture past the limit');
      return answered.messages.slice(0, 5);
    }
    // Not a slip nor anything about money (owner, 2026-12-05: "ถ้าสมมุติไม่ใช่สลิปเราก็จะไม่บันทึก"): said so, and the copy kept a
    // moment ago leaves คลังเอกสาร again. With work in progress it may be that work's brief or file (owner, 2026-12-18):
    // which job is asked first, and the copy stays held until one is tapped.
    if (answered.notMoney) {
      const jobs = openWorkJobs(access.user.jobs);
      if (jobs.length) {
        const groupId = groupIdFor(event.imageSet?.id), total = Number(event.imageSet?.total);
        const asked = await askWorkJob(access.user.user_id, saved.id, jobs, groupId && total > 1 ? { groupId, total } : null, deps.work)
          .catch(() => { console.error('line-vault: a work file was not asked about'); return null; });
        if (asked) {
          const quote = !event.imageSet && asked.length && validQuote(event.quoteToken) ? [{ type: 'text' as const, text: 'รูปนี้ไม่ใช่เรื่องเงินครับ ถ้าเป็นไฟล์งานหรือบรีฟ เลือกงานได้เลย', quoteToken: event.quoteToken }] : [];
          return [...quote, ...asked];
        }
      }
      await (deps.dropFile ?? ((userId: string, id: string) => deleteVaultFile({ kind: 'user', id: userId }, id)))(access.user.user_id, saved.id).catch(() => console.error('line-vault: a picture that is not a slip stayed in the vault'));
      return skipped(answered.messages.slice(0, 5), 'notMoney');
    }
    // Kept once what happened to its cards is known: a slip saved at once is marked saved, not waiting (crossChannel.ts).
    const keepHistory = async (text: string) => {
      try { await (deps.saveHistory ?? saveChatHistory)(access.user, `[ส่งไฟล์] ${saved.fileName}`.slice(0, 200), text.slice(0, 1000)); }
      catch { console.error('line-vault: chat history not saved'); }
    };
    if (answered.certs?.length) {
      const settled = await settleCerts(access.user.user_id, (access.user.jobs ?? []) as CertJob[], [{ cert: answered.certs[0], fileId: saved.id, fileName: saved.fileName }], deps)
        .catch(() => { console.error('line-vault: a certificate was not settled'); return null; });
      const outcome = settled?.[0];
      if (outcome) {
        await keepHistory(certHistoryText(outcome));
        const quote = validQuote(event.quoteToken) ? { quoteToken: event.quoteToken } : {};
        // Kept: said on the file itself, as a saved slip is; asked: the question on the file, then the jobs to tap.
        if ('kept' in outcome) return [...('quoteToken' in quote ? [{ type: 'text' as const, text: '✅ เก็บใบ 50 ทวิเรียบร้อย!', ...quote }] : []), certKeptCard(saved.id, saved.fileName, outcome.kept, outcome.cert, outcome.near)];
        return [{ type: 'text' as const, text: certAskText(outcome.cert, outcome.ask), ...quote }, certAskCard(saved.id, saved.fileName, outcome.cert, askJobs(outcome.ask))];
      }
      // No job to offer: the card below adds one from the certificate, and the file stays a ใบ 50 ทวิ once it is confirmed.
      await (deps.markCert ?? markHeldCert)(access.user.user_id, saved.id).catch(() => console.error('line-vault: a held certificate was not marked'));
    }
    if (!answered.proposalIds?.length) {
      // The chat history is written once the answer is out (line-webhook.ts runs `after`): one wait less before a set's card.
      const later = <T extends LineMessage[]>(messages: T) => Object.assign(messages, { after: () => keepHistory(answered.text) });
      // What เลขา read the file to be decides the card: no asking the type it already knows.
      const read = answered.reply?.cards.find(card => card.kind === 'attach');
      const card = read?.kind === 'attach' ? fileSavedCard(saved.id, saved.fileName, read) : answered.certs?.length ? fileSavedCard(saved.id, saved.fileName, { fileKind: 'wht50' }) : keep;
      if (card !== keep) return later([...answered.messages.slice(0, 4), card]);
      // One of several pictures sent together with nothing to save (a slip recorded before, money moved between the person's
      // own accounts): not said, not counted on the set's card (owner, 2026-12-21: "รายการไหนที่มันซ้ำหรือรายการที่โอนให้กู ...
      // ไม่ต้องนับ ... ไม่ต้องไปบอกไปเตือนอะไร"); one that ran out of time is said there as not read. By itself, as before.
      if (!answered.messages.length || answered.tooSlow) return later(answered.messages.length ? skipped([...answered.messages.slice(0, 4), keep], 'unread') : unread());
      return later(skipped([...answered.messages.slice(0, 4), keep], 'nothing'));
    }
    // A slip: saved now with this file attached, and แก้ไข under it; anything else keeps its card and remembers the file.
    if (answered.reply?.cards.length) {
      const { saved: done, rest, repeats = [], after } = await (deps.saveSlips ?? saveSlipsNow)(access.user.user_id, answered.reply.cards, saved.id).catch(() => ({ saved: [] as SavedSlip[], rest: answered.reply!.cards, repeats: [], after: undefined }));
      if (done.length || repeats.length) {
        const left = rest.filter(card => card.kind !== 'attach');
        // With the amount and category the card showed, so เลขา asked "ตามที่เห็น" later knows the figure (owner, 2026-12-10).
        const shown = (card: AssistantCard, label: string) => (card.kind === 'confirm' ? card.changes.find(change => change.label === label)?.value : undefined);
        const history = () => keepHistory(lineSavedHistoryText(answered.reply!.text, left as ChannelTurn['cards'], done.map(({ card, done: result }) => ({
          title: card.title, name: [result.name, result.client, /expense/.test(result.kind) ? shown(card, 'จำนวนเงิน') : undefined,
            /expense/.test(result.kind) ? shown(card, 'หมวดหมู่') : undefined].filter(Boolean).join(' · ') || null, ref: recordRef(result) })),
          repeats.flatMap(card => (card.repeatOf ? [card.repeatOf] : []))));
        const waiting = left.flatMap(card => (card.kind === 'confirm' ? [card.id] : []));
        if (waiting.length) {
          try { await (deps.remember ?? rememberFileProposals)(access.user.user_id, saved.id, waiting); }
          catch { console.error('line-vault: file not linked to its cards'); }
        }
        // `after`: the file is attached once the answer is out (line-webhook.ts runs it after the reply).
        // The slip itself quoted above "บันทึกเรียบร้อย!" (owner, 2026-12-07, from another LINE app): with several slips sent at
        // once, each answer shows which slip it is about.
        const quoted: LineMessage[] = done.length && validQuote(event.quoteToken) ? [{ type: 'text', text: '✅ บันทึกเรียบร้อย!', quoteToken: event.quoteToken }] : [];
        // Saved, or recorded before, and nothing left to ask: one of several pictures sent at once waits for the set's one card
        // (lineSlipSet.ts), which lists slips recorded before too (owner, 2026-12-21: "ขึ้นแค่การ์ดเดียว"); so do cards left
        // waiting for ยืนยัน when that is all there is, in a set of two or more.
        const quiet = !left.length;
        const waitingCards = left.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm' && !isChoiceCard(card));
        const slipPart: SlipPart = { rows: slipRows(done), quiet, pending: waitingCards, pendingOnly: !answered.certs?.length && waitingCards.length === left.length,
          ...(repeats.length ? { repeats: repeatRows(repeats) } : {}) };
        // The history once the answer is out, then the picture attached to its record (both after the reply, line-webhook.ts).
        const afterAnswer = async () => { await history(); await after?.(); };
        return Object.assign([...quoted, ...await slipMessages(done, repeats), ...(left.length ? lineAssistantReply('', left).slice(0, 3) : [])].slice(0, 5), { after: afterAnswer }, { slipPart });
      }
    }
    await keepHistory(answered.text);
    try { await (deps.remember ?? rememberFileProposals)(access.user.user_id, saved.id, answered.proposalIds); }
    catch { console.error('line-vault: file not linked to its cards'); }
    // A money-in slip with jobs to pick (owner, 2026-12-08: "ถ้ามี 2 ตัวก็จะเอา 2 ตัวมาเสนอเรา"): the question quoted on the slip,
    // then the one card of its jobs; the picture is attached to the job picked.
    if (answered.reply?.cards.some(card => isChoiceCard(card))) {
      const [first, ...rest] = answered.messages;
      const quoted = first?.type === 'text' && validQuote(event.quoteToken) ? [{ ...first, quoteToken: event.quoteToken }, ...rest] : answered.messages;
      return quoted.slice(0, 5);
    }
    const note = { type: 'text' as const, text: 'กดยืนยันแล้วผมเก็บไฟล์นี้ในคลังเอกสารและแนบกับรายการให้ ถ้าไม่ยืนยัน ไฟล์จะไม่ถูกเก็บครับ' };
    // A card that waits (not sure enough to save): the slip is quoted too, so the question shows which slip it is about.
    const asked: LineMessage[] = validQuote(event.quoteToken) ? [{ type: 'text', text: 'ขอให้ช่วยตรวจรายการนี้ก่อนบันทึกครับ', quoteToken: event.quoteToken }] : [];
    // Only cards waiting for ยืนยัน: in a set of two or more they go on the set's one card instead (lineSlipSet.ts).
    const cards = answered.reply?.cards ?? [];
    const waitingCards = cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm' && !isChoiceCard(card));
    const slipPart: SlipPart = { rows: [], quiet: false, pending: waitingCards,
      pendingOnly: !answered.certs?.length && waitingCards.length > 0 && cards.every(card => card.kind === 'attach' || waitingCards.includes(card as never)) };
    return Object.assign([...asked, ...answered.messages, ...(answered.messages.length + asked.length < 5 ? [note] : [])].slice(0, 5), { slipPart });
  } catch (error) {
    const failure = error as { status?: number; message?: string } | null;
    console.error('line-vault: reading the file failed', { status: failure?.status ?? null });
    // A limit or a file the checks refuse is said as it is; anything else plainly. The file is kept either way.
    const said = failure?.status && failure.status < 500 && failure.message ? failure.message : 'เลขาอ่านไฟล์นี้ไม่สำเร็จ';
    // A plan limit is said as it is; a breakdown points to เลขา's chat, where the same file can be sent again.
    const limit = failure?.status === 402 || failure?.status === 429;
    // A breakdown: by itself the words, the keep card and the way to send it again; in a set, said on the set's card.
    if (!limit) return skipped([{ type: 'text', text: `${said}ครับ` }, keep, slipFallbackCard('ยังบันทึกจากรูปนี้ไม่สำเร็จครับ')], 'unread');
    // Over a limit ("ทำรายการบ่อยเกินไป", out of tokens): said once, with the plans below Pro, and the picture is not kept, so
    // no "เก็บไฟล์นี้ไว้ไหม" (owner, 2026-12-21: "หน้านี้เอาออก ... ใครที่ส่งเกินโคต้า ... แนะนำให้เขาเติมโปร จบๆ").
    await drop('a picture over a limit');
    if (event.imageSet?.id && !(await firstInSet(`limit:${access.user.user_id}:${groupIdFor(event.imageSet.id)}`))) return [];
    // Too many at once (429) is not the plan's limit: in the first week it is said alone (owner, 2026-12-27; shared/firstWeek.ts).
    const plans = access.tier !== 'pro' && !(failure?.status === 429 && inFirstWeek(access.auth.created_at));
    return [{ type: 'text', text: `${said}ครับ` }, ...(plans ? buildLineUpgradeMessages('weekly', new Date(), 1) : [])];
  }
}

/** What a person sending several pictures at once asks of เลขา: each picture is kept with its own record. */
export const lineFilesRequest = (count: number) => `ช่วยอ่านรูปทั้ง ${count} รูปนี้ แล้วเตรียมบันทึกรายรับหรือรายจ่ายให้ครบทุกใบ ใบละหนึ่งรายการ และแนบแต่ละรูปกับรายการของรูปนั้น ${SLIP_RULE}`;

/** Replaceable parts of a picture set, for tests. */
export interface LineImageSetDeps extends LineFileDeps {
  note?: typeof noteImagePart;
  drop?: typeof dropImageParts;
  claim?: (key: string) => Promise<boolean>;
  finish?: (key: string) => Promise<void>;
  saveGroup?: typeof saveCardGroup;
  link?: typeof rememberFileLinks;
}

/** One event of all the pictures of a set reads them: the one that wins this claim (an event id, once), marked done after
 *  so the claim's 90-second lease never lets a late picture read the set again. */
/** Pictures sent together say a limit once: the first to claim the key wins, the others say nothing; if the claim cannot be
 *  reached, each says it. */
async function onceInSet(key: string, deps: Pick<LineFileDeps, 'once'>): Promise<boolean> {
  return (deps.once ?? (async (claimKey: string) => {
    const won = await claimOnce(claimKey);
    if (won) await finishClaim(claimKey).catch(() => undefined);
    return won;
  }))(key).catch(() => true);
}

async function claimOnce(key: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().rpc('cashflow_claim_webhook', { p_key: key });
  if (error) throw error;
  return data === 'claimed';
}
async function finishClaim(key: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from('cashflow_webhook_events').update({ status: 'done' }).eq('key', key);
  if (error) throw error;
}

/**
 * One picture of several sent at once (owner, 2026-11-06: "ส่งหลายรูปพร้อมกันให้รวมเป็นการ์ดเดียว", then "การ์ดเดียว +
 * บันทึกทั้งหมด"). Each picture is kept in คลังเอกสาร as it arrives and noted with its set; nothing is said until the set
 * is complete, then the event that completes it reads up to five of them in one message to เลขา and answers once: two
 * or more cards become one card with บันทึกทั้งหมด (lineFormat.ts cardGroupMessage); one card or none, เลขา's answer.
 * Not a set: the single-picture path (handleLineFileMessage).
 */
export async function handleLineImageSetPart(lineUserId: string, event: LineFileEvent, token: string, deps: LineImageSetDeps = {}): Promise<LineMessage[]> {
  const groupId = groupIdFor(event.imageSet?.id);
  const index = Number(event.imageSet?.index);
  const total = Number(event.imageSet?.total);
  if (!groupId || !Number.isInteger(index) || !Number.isInteger(total) || total < 2 || total > 20 || index < 1 || index > total) {
    return handleLineFileMessage(lineUserId, event, token, deps);
  }
  if (!event.id || !/^\d{1,40}$/.test(event.id)) return index === 1 ? [{ type: 'text', text: 'อ่านรหัสไฟล์จาก LINE ไม่ได้ กรุณาส่งใหม่ครับ' }] : [];
  const access = await (deps.owner ?? owner)(lineUserId);
  // Said once for the whole set, not once a picture.
  if (Array.isArray(access)) return index === 1 ? access : [];
  if ('type' in access) return index === 1 ? [access] : [];
  const user = access.user;
  const read = deps.read ?? readLineFile;
  const part: ImagePart = { messageId: event.id, at: new Date().toISOString() };
  let bytes: Buffer | null = null;
  try {
    if (event.fileSize && event.fileSize > VAULT_MAX_BYTES) throw new Error('too large');
    bytes = await read(event.id, token);
    const saved = await (deps.store ?? storeVaultFile)({ kind: 'user', id: user.user_id }, access.auth, bytes, { kind: 'other', jobId: LINE_PENDING, fileName: event.fileName || `รูปจาก LINE ${index}` }, access.maxFiles);
    await (deps.remember ?? rememberFileProposals)(user.user_id, saved.id, [selfLink(saved.id)]).catch(() => console.error('line-vault: a held picture has no clean-up link'));
    part.fileId = saved.id;
    part.fileName = saved.fileName;
  } catch (error) {
    console.error('line-vault: a picture of a set was not kept', { type: error instanceof Error ? error.message : 'unknown' });
    part.failed = true;
  }
  const parts = await (deps.note ?? noteImagePart)(user.user_id, groupId, index, part);
  if (parts.size < total) return [];
  const claimKey = `imageset:${groupId}`;
  if (!(await (deps.claim ?? claimOnce)(claimKey))) return [];
  try { return await readImageSet(user, groupId, index, bytes, parts, token, deps); }
  finally { await (deps.finish ?? finishClaim)(claimKey).catch(() => console.error('line-vault: a picture set claim was not finished')); }
}

async function readImageSet(user: UserRow, groupId: string, index: number, bytes: Buffer | null, parts: Map<number, ImagePart>, token: string, deps: LineImageSetDeps): Promise<LineMessage[]> {
  const read = deps.read ?? readLineFile;
  const ordered = [...parts.entries()].sort((a, b) => a[0] - b[0]);
  await (deps.drop ?? dropImageParts)(user.user_id, groupId, ordered.map(([at]) => at)).catch(() => undefined);
  const kept = ordered.filter(([, item]) => !item.failed && item.fileId);
  // How many pictures will be attached by themselves when their records are confirmed (0 until เลขา has read them).
  const notesWith = (linked: number) => [
    `ได้รับรูปแล้ว ${kept.length} รูปครับ`,
    ...(linked ? [linked >= kept.length ? 'กดบันทึกแล้วผมเก็บรูปในคลังเอกสารและแนบกับรายการให้ครบทุกรูปครับ' : `กดบันทึกแล้วผมเก็บรูปในคลังเอกสารและแนบกับรายการให้ ${linked} รูป`] : []),
    'รูปที่ไม่ได้บันทึกเป็นรายการจะไม่ถูกเก็บ',
    ...(kept.length > MAX_FILES ? [`เลขาอ่านได้ครั้งละ ${MAX_FILES} รูป อีก ${kept.length - MAX_FILES} รูปส่งมาใหม่ได้เลย`] : []),
    ...(ordered.length > kept.length ? [`${ordered.length - kept.length} รูปเก็บไม่สำเร็จ กรุณาส่งรูปนั้นใหม่`] : []),
  ].join('\n');
  const notes = notesWith(0);
  const files: ChatFile[] = [];
  const fileIds: string[] = [];
  for (const [at, item] of kept.slice(0, MAX_FILES)) {
    try {
      const content = at === index && bytes ? bytes : await read(item.messageId, token);
      const mime = sniffVaultMime(content.subarray(0, 16));
      if (mime && content.length <= ATTACHMENT_MAX_BYTES) {
        files.push({ name: item.fileName || `รูป ${at}`, mimeType: mime, data: content.toString('base64') });
        fileIds.push(item.fileId as string);
      }
    } catch { console.error('line-vault: a picture of a set could not be read again'); }
  }
  if (!files.length) return [{ type: 'text', text: `${notes}\nแต่เลขาอ่านรูปเหล่านี้ให้ไม่ได้` }];
  try {
    for (let at = 0; at < files.length; at += 1) await (deps.rateLimit ?? rateLimit)('assistant-file', user.user_id, FILE_READS_PER_10_MIN, 600);
    const checked = checkAttachments(files);
    // Each slip of the set is read the short way (owner, 2026-12-08: a client's slip finds its job in LINE too); a set the
    // short read does not take (not slips, a PDF, a read that fails) goes to เลขา with the request below, as before.
    const answer = deps.answer ?? (async (who, text, history, list) => (await import('../ai/lineBridge.js')).lineAssistantAnswer(who, text, history, {}, list, { slipFast: true }));
    const answered = await answer(user, lineFilesRequest(checked.length), lineMemoryTurns(user.notif_settings), checked);
    if (!answered) return [{ type: 'text', text: notes }];
    // ใบ 50 ทวิ among them (owner, 2026-12-15): each kept with its job when one job fits, asked about otherwise; the
    // slips of the same set go on as before, under them.
    const certs = (answered.certs ?? []).filter(cert => fileIds[cert.at]);
    const settled = certs.length ? await settleCerts(user.user_id, (user.jobs ?? []) as CertJob[], certs.map(cert => ({ cert, fileId: fileIds[cert.at], fileName: checked[cert.at].name })), deps)
      .catch(() => { console.error('line-vault: certificates of a set were not settled'); return null; }) : null;
    const certsKept = (settled ?? []).flatMap(outcome => ('kept' in outcome ? [outcome] : []));
    const certsAsked = (settled ?? []).flatMap(outcome => ('ask' in outcome ? [outcome] : []));
    const certMessages: LineMessage[] = [
      ...(certsKept.length === 1 ? [certKeptCard(certsKept[0].fileId, certsKept[0].fileName, certsKept[0].kept, certsKept[0].cert, certsKept[0].near)]
        : certsKept.length ? [certsKeptCard(certsKept.map(outcome => ({ job: outcome.kept, cert: outcome.cert })))] : []),
      ...certsAsked.slice(0, 3).map(outcome => certAskCard(outcome.fileId, outcome.fileName, outcome.cert, askJobs(outcome.ask))),
    ];
    const withCerts = (messages: LineMessage[]) => (certMessages.length ? [...certMessages, ...messages].slice(0, 5) : messages);
    try { await (deps.saveHistory ?? saveChatHistory)(user, `[ส่งรูป ${checked.length} รูป]`, [answered.text, ...(settled ?? []).map(certHistoryText)].join('\n').slice(0, 1000)); }
    catch { console.error('line-vault: chat history not saved'); }
    // Every picture a certificate: their cards are the whole answer.
    if (settled && settled.length === checked.length) {
      const more = [
        ...(ordered.length > kept.length ? [`${ordered.length - kept.length} รูปเก็บไม่สำเร็จ กรุณาส่งรูปนั้นใหม่`] : []),
        ...(kept.length > MAX_FILES ? [`เลขาอ่านได้ครั้งละ ${MAX_FILES} รูป อีก ${kept.length - MAX_FILES} รูปส่งมาใหม่ได้เลย`] : []),
      ];
      return [...certMessages, ...(more.length ? [{ type: 'text' as const, text: more.join('\n') }] : [])].slice(0, 5);
    }
    const cards = answered.reply?.cards ?? [];
    // Each picture with the card เลขา said it belongs to (owner, 2026-11-06: "ทำให้ส่งหลายรูปแล้วผูกบิลอัตโนมัติด้วย"):
    // attached when that card is confirmed, by บันทึกทั้งหมด or on its own (lineBridge.ts).
    // Cards the slip reader made say which picture they came from (all the jobs a slip may pay share its picture).
    const bySlip = cards.flatMap(card => {
      const at = (card as { slipFileAt?: unknown }).slipFileAt;
      return card.kind === 'confirm' && typeof at === 'number' && fileIds[at] ? [{ proposalId: card.id, fileId: fileIds[at] }] : [];
    });
    const pairs = bySlip.length ? bySlip : linkCardsToFiles(cards, checked.map((file, at) => ({ name: file.name, fileId: fileIds[at] })));
    // A money-in slip that waits: its jobs to pick (one card a slip) under the question, never inside บันทึกทั้งหมด.
    const ask = answered.reply?.slipAsk;
    const asking = (picks: AssistantCard[]) => (ask || picks.length ? lineAssistantReply(ask ?? '', picks).slice(0, 2) : []);
    let linked = 0;
    if (pairs.length) {
      try { await (deps.link ?? rememberFileLinks)(user.user_id, pairs); linked = pairs.length; }
      catch { console.error('line-vault: pictures not linked to their cards'); }
    }
    // Slips: saved now, one card each with แก้ไข; what is left (not a slip, a slip already recorded) is shown as before.
    const slips = await (deps.saveSlips ?? saveSlipsNow)(user.user_id, cards).catch(() => ({ saved: [] as SavedSlip[], rest: cards, repeats: [] }));
    if (slips.saved.length || slips.repeats?.length) {
      const left = slips.rest.filter(card => card.kind !== 'attach');
      const picks = left.filter(card => isChoiceCard(card));
      const others = left.filter(card => !isChoiceCard(card));
      const leftConfirms = others.filter(card => card.kind === 'confirm');
      const extra = [
        ...(ordered.length > kept.length ? [`${ordered.length - kept.length} รูปเก็บไม่สำเร็จ กรุณาส่งรูปนั้นใหม่`] : []),
        ...(kept.length > MAX_FILES ? [`เลขาอ่านได้ครั้งละ ${MAX_FILES} รูป อีก ${kept.length - MAX_FILES} รูปส่งมาใหม่ได้เลย`] : []),
      ];
      let after: LineMessage[] = [];
      if (leftConfirms.length >= 2) {
        await (deps.saveGroup ?? saveCardGroup)(user.user_id, groupId, { cards: leftConfirms, files: checked.length });
        after = [cardGroupMessage(groupId, leftConfirms, checked.length)];
      } else if (others.length) after = lineAssistantReply(!ask && answered.reply?.text && leftConfirms.length === 0 ? answered.reply.text : '', others).slice(0, 2);
      return withCerts([...await slipMessages(slips.saved, slips.repeats ?? []), ...after, ...asking(picks), ...(extra.length ? [{ type: 'text' as const, text: extra.join('\n') }] : [])].slice(0, 5));
    }
    const said = { type: 'text' as const, text: notesWith(linked) };
    const picks = cards.filter(card => isChoiceCard(card));
    const confirms = cards.filter(card => card.kind === 'confirm' && !isChoiceCard(card));
    if (confirms.length >= 2) {
      await (deps.saveGroup ?? saveCardGroup)(user.user_id, groupId, { cards: confirms, files: checked.length });
      // Attach cards are not shown in LINE: their pictures are linked above.
      const others = cards.filter(card => card.kind !== 'confirm' && card.kind !== 'attach');
      const words = !picks.length && (answered.reply?.text.trim() || others.length) ? lineAssistantReply(answered.reply?.text ?? '', others) : [];
      return withCerts([...words.slice(0, 2), cardGroupMessage(groupId, confirms, checked.length), ...asking(picks), said].slice(0, 5));
    }
    // Only slips that wait for a pick or a name: the answer is the question and its jobs; the picture goes with what is picked.
    if (ask || picks.length) return withCerts([...answered.messages.slice(0, 4), ...(ordered.length > kept.length ? [{ type: 'text' as const, text: `${ordered.length - kept.length} รูปเก็บไม่สำเร็จ กรุณาส่งรูปนั้นใหม่` }] : [])].slice(0, 5));
    return withCerts([...answered.messages.slice(0, 4), said]);
  } catch (error) {
    const failure = error as { status?: number; message?: string } | null;
    console.error('line-vault: reading a picture set failed', { status: failure?.status ?? null });
    const said = failure?.status && failure.status < 500 && failure.message ? failure.message : 'เลขาอ่านรูปชุดนี้ไม่สำเร็จ';
    return [{ type: 'text', text: `${said}\n${notes}` }];
  }
}

/** The jobs (or expenses) to attach a kept file to: the five newest, a button each, and the page with all of them.
 *  `skip`: the jobs the card before already showed (งานอื่น / เปลี่ยนงาน on a ใบ 50 ทวิ card), left out here. */
export function vaultChooseCard(file: { id: string; fileName: string }, kind: AttachKind, targets: Array<{ id?: string; name?: string; client?: string }>, skip?: string[]): LineMessage {
  const skipped = new Set(skip ?? []);
  const usable = targets.filter(target => target.id && /^[A-Za-z0-9_-]{1,120}$/.test(target.id) && !skipped.has(target.id)).reverse();
  // A work file most likely belongs to work in progress: those first, the nearest delivery on top.
  const open = kind === 'work' ? openWorkJobs(usable) : [];
  const candidates = [...open, ...usable.filter(target => !open.some(job => job.id === target.id))].slice(0, 5);
  // Every job was on the card before: the file is kept as its type, and the job it belongs to is added first.
  if (!candidates.length && skipped.size) return lineCard({ compact: true, title: 'ยังไม่มีงานอื่นให้เลือก', character: 'document',
    altText: `เก็บ ${file.fileName} เป็น${kindWords(kind)}แล้ว ยังไม่ได้แนบกับงาน`,
    body: [{ type: 'text', text: `เก็บเป็น${kindWords(kind)}แล้ว ยังไม่ได้แนบกับงาน`, size: 'sm', color: LINE_CARD_COLORS.text, wrap: true }],
    footer: lineAppLink(`/line-documents?file=${file.id}&kind=${vaultKind(kind)}`, 'แนบไฟล์กับรายการ'),
    note: 'ถ้าเป็นของงานที่ยังไม่ได้บันทึก บันทึกงานนั้นก่อน แล้วกลับมาแนบได้ที่คลังเอกสาร',
  });
  if (!candidates.length) return lineCard({ compact: true, title: 'ยังไม่มีรายการให้แนบ', character: 'document',
    altText: 'เก็บไฟล์แล้ว แต่ยังไม่มีงานหรือรายจ่ายให้แนบ', body: [],
    footer: lineAppLink(`/line-documents?file=${file.id}&kind=${vaultKind(kind)}`, 'แนบไฟล์กับรายการ'),
  });
  return lineCard({ compact: true, title: `เลือก${kind === 'expense' ? 'รายจ่าย' : 'งาน'}ที่เกี่ยวข้อง`, character: 'document',
    altText: `เลือกงานเพื่อแนบ ${file.fileName}`, body: candidates.map(target => ({
      type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', margin: 'sm',
      action: { type: 'postback', label: String(target.name || 'รายการ').slice(0, 20),
        data: `vault:attach:${kind}:${file.id}:${target.id}` },
    })),
    footer: lineAppLink(`/line-documents?file=${file.id}&kind=${vaultKind(kind)}`, 'เลือกงานจากทั้งหมด'),
    note: 'รายการอื่นเลือกได้ในคลังเอกสาร',
  });
}

export async function handleLineVaultAction(lineUserId: string, action: VaultAction): Promise<LineMessage> {
  const access = await owner(lineUserId);
  // A chat without an account: its sign-up button (vault buttons only reach linked chats, so this is rare).
  if (Array.isArray(access)) return access[access.length - 1];
  if ('type' in access) return access;
  const scope = { kind: 'user' as const, id: access.user.user_id };
  if (action.step === 'piece') return settlePiece(access.user.user_id, action.target, action.jobId, action.partId);
  if (action.step === 'workset') {
    const job = action.targetId ? ((access.user.jobs || []) as WorkJob[]).find(item => item.id === action.targetId) : null;
    if (action.targetId && !job) return { type: 'text', text: 'ไม่พบงานนี้ในบัญชีของคุณครับ' };
    return settleWorkSet(access.user.user_id, action.groupId, job ?? null);
  }
  const file = (await listVaultFiles(scope, { pending: true })).find(item => item.id === action.fileId);
  if (!file) return { type: 'text', text: action.step === 'drop' ? 'ไฟล์นี้ไม่ได้ถูกเก็บไว้ครับ' : 'ไม่พบไฟล์นี้ในบัญชีของคุณครับ' };
  if (action.step === 'drop') {
    if (file.jobId !== LINE_PENDING) return { type: 'text', text: 'ไฟล์นี้เก็บไว้ในคลังเอกสารแล้วครับ ลบได้ที่คลังเอกสาร' };
    await deleteVaultFile(scope, file.id);
    return { type: 'text', text: 'ไม่เก็บไฟล์นี้แล้วครับ' };
  }
  if (action.step === 'choose' && action.kind === 'other') {
    await updateVaultFile(scope, { action: 'update', id: file.id, kind: 'other', jobId: null, jobName: null, client: null });
    return { type: 'text', text: 'เก็บไว้ใน “เอกสารอื่น ๆ” แล้วครับ เปิดคลังเอกสารในเว็บเพื่อจัดการภายหลังได้' };
  }
  const kind = action.kind;
  // A type chosen is the go-ahead to keep the file: out of hiding now, under that type, before a record is picked.
  if (file.jobId === LINE_PENDING) await updateVaultFile(scope, { action: 'update', id: file.id, kind: vaultKind(kind), jobId: null, jobName: null, client: null });
  const targets = (kind === 'expense' ? access.user.expenses || [] : access.user.jobs || []) as Array<{ id?: string; name?: string; client?: string }>;
  if (action.step === 'attach') {
    const target = targets.find(item => item.id === action.targetId);
    if (!target?.id) return { type: 'text', text: 'ไม่พบงานหรือรายจ่ายนี้ในบัญชีของคุณครับ' };
    const label = 'name' in target && typeof target.name === 'string' ? target.name : 'รายการ';
    const client = 'client' in target && typeof target.client === 'string' ? target.client : null;
    await updateVaultFile(scope, { action: 'update', id: file.id, kind: vaultKind(kind), jobId: target.id, jobName: label, client });
    if (kind === 'work') return workFileAnswer({ ...(target as WorkJob), id: target.id, name: label }, { fileId: file.id }, 1);
    return lineCard({ compact: true, title: 'แนบเอกสารเรียบร้อย', character: 'document',
      altText: `แนบ ${file.fileName} กับ ${label} แล้ว`,
      body: [{ type: 'text', text: `${kindWords(kind)} · ${label}`, size: 'sm', color: LINE_CARD_COLORS.text, wrap: true }],
      note: 'ตรวจประเภทและความถูกต้องของเอกสารได้ในคลังเอกสาร',
    });
  }
  return vaultChooseCard(file, kind, targets, action.skip);
}
