import type { Invoice } from '../../../shared/types.js';
import { documentLinkIntro, documentLinkKind, documentLinkRecord, type DocumentLinkKind } from '../../../shared/quoteApproval.js';
import { validateChanges } from '../../../shared/validation.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { LineMessage } from './line.js';
import { documentClientLink } from './lineDocumentDraft.js';
import { findLineDocuments, type LineDocumentRequest } from './lineDocuments.js';

// The client's link of a document already saved (owner, 2026-12-10, after เลขา in LINE answered "ส่งลิงก์หน้าเว็บให้ตรงๆ
// ไม่ได้": "ถ้ากูขอต้องทำให้กูได้นะ ไอ้ส่งลิงก์ไว้เสนอราคามา"). Until then only a document เลขา had just made came with its
// link; any other one needed the documents page's แชร์ให้ลูกค้า. This is that button on the server: the code the document
// keeps while its version is unchanged (shared/quoteApproval.ts documentLinkRecord), else a new one stamped on it.
// approvalRequestedAt stays unset, as for a document เลขา makes: the user sends the link on themselves.

export interface DocumentLinkReply {
  url: string;
  /** The line telling the user which link it is (documentLinkIntro). */
  intro: string;
  kind: DocumentLinkKind;
  documentNo: string;
  client: string;
}

/** Documents that have a client page (all five kinds the documents page makes). */
const LINKABLE = new Set(['quotation', 'invoice', 'receipt', 'taxInvoice', 'receiptTaxInvoice']);

type Database = ReturnType<typeof getSupabaseAdmin>;

/**
 * The document's client link, stamped on it when it has none that still works. null when the account has no such
 * document or the site's address is unknown. The owner is the verified account (the LINE link or the signed-in user),
 * never a value a model or a message supplied. Changing the link is not a new document, so no document quota is used.
 */
export async function ensureDocumentClientLink(ownerId: string, documentId: string, options: { database?: Database; now?: Date } = {}): Promise<DocumentLinkReply | null> {
  if (!ownerId || ownerId.includes(':') || !documentId || documentId.length > 128) return null;
  const database = options.database ?? getSupabaseAdmin();
  // Two tries: the document may be saved from another device between the read and the write.
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await database.from('cashflow_invoices').select('data,version').eq('user_id', ownerId).eq('id', documentId).maybeSingle();
    if (error) throw error;
    const invoice = (data as { data?: Invoice } | null)?.data;
    const version = (data as { version?: unknown } | null)?.version;
    if (!invoice || !LINKABLE.has(invoice.documentType) || typeof version !== 'number') return null;
    const link = documentLinkRecord(invoice, options.now);
    const stamped: Invoice = link === invoice.approvalLink ? invoice : { ...invoice, approvalLink: link };
    if (stamped !== invoice) {
      const changes = validateChanges([{ table: 'cashflow_invoices', id: documentId, op: 'set', version, data: stamped }]);
      const { data: applied, error: writeError } = await database.rpc('cashflow_apply_changes', { p_user_id: ownerId, p_changes: changes });
      if (writeError?.code === '40001' || applied === false) continue;
      if (writeError) throw writeError;
    }
    const url = documentClientLink(stamped);
    if (!url) return null;
    return { url, intro: documentLinkIntro(stamped), kind: documentLinkKind(stamped.documentType), documentNo: stamped.documentNo || '', client: stamped.client?.name || '' };
  }
  throw Object.assign(new Error('document changed while its link was made'), { code: '40001' });
}

// LINE, with no model (฿0): "ลิงก์ใบเสนอราคา", "ขอลิงก์ใบแจ้งหนี้ QT-2569-005", "ส่งลิงก์ใบเสนอราคา คุณเอ", "ลิงก์ให้ลูกค้าเซ็น".

type LinkType = LineDocumentRequest['type'];
const TYPES: Record<string, LinkType> = {
  ใบเสนอราคา: 'quotation', ใบแจ้งหนี้: 'invoice', ใบวางบิล: 'invoice', บิล: 'invoice',
  ใบเสร็จรับเงิน: 'receipt', ใบเสร็จ: 'receipt', ใบกำกับภาษี: 'taxInvoice',
};
const NAMES: Record<LinkType, string> = { quotation: 'ใบเสนอราคา', invoice: 'ใบแจ้งหนี้', receipt: 'ใบเสร็จ', taxInvoice: 'ใบกำกับภาษี' };

const LINK_HEAD = /^(?:ขอ|ส่ง|เอา)?\s*(?:ลิงก์|ลิ้งก์|ลิงค์|ลิ้งค์|link)\s*/iu;
const FOR_CLIENT = /^(?:(?:ให้|ส่ง)ลูกค้า(เซ็น(?:ยืนยัน)?|กดรับทราบ|เปิดดู)?|ของ)\s*/u;
const TYPE_WORD = /^(ใบเสนอราคา|ใบแจ้งหนี้|ใบวางบิล|ใบเสร็จรับเงิน|ใบเสร็จ|ใบกำกับภาษี|บิล)\s*/u;
const ASKING = /^(?:มาให้หน่อย|ให้หน่อย|มาหน่อย|หน่อย|ด้วย|มา)(?=\s|$)\s*/u;
const POLITE_END = /\s*(?:หน่อย|ด้วย|ครับ|ค่ะ|คะ|นะ|จ้า)+$/u;

/** A request for a saved document's client link; null when the message is something else. */
export function parseDocumentLinkRequest(text: string): LineDocumentRequest | null {
  const normalized = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (normalized.length > 160 || !LINK_HEAD.test(normalized)) return null;
  let rest = normalized.replace(LINK_HEAD, '');
  let signed = false;
  for (let step = 0; step < 2; step++) {
    const filler = FOR_CLIENT.exec(rest);
    if (!filler) break;
    if (filler[1]?.startsWith('เซ็น')) signed = true;
    rest = rest.slice(filler[0].length);
  }
  const named = TYPE_WORD.exec(rest);
  // "ลิงก์ให้ลูกค้าเซ็น" with no document named is a quotation's (only a quotation is signed). Otherwise a document must be named.
  const type: LinkType | null = named ? TYPES[named[1]] : signed ? 'quotation' : null;
  if (!type) return null;
  if (named) rest = rest.slice(named[0].length);
  const query = rest.replace(ASKING, '').replace(POLITE_END, '').replace(/^(?:ของ|ลูกค้า|เลขที่|เลข)\s*/u, '').trim();
  return query.length > 120 ? null : { type, query };
}

/** The intro, the client on its own line, a way to pick another when several matched; then the link alone (one tap to copy). */
export function documentLinkMessages(reply: DocumentLinkReply, request: LineDocumentRequest, others: boolean): LineMessage[] {
  const lines = [reply.intro, ...(reply.client ? [`ลูกค้า: ${reply.client}`] : []),
    ...(others ? [`ถ้าไม่ใช่ใบนี้ พิมพ์ “ลิงก์${NAMES[request.type]}” ตามด้วยเลขที่เอกสารหรือชื่อลูกค้า`] : [])];
  return [{ type: 'text', text: lines.join('\n') }, { type: 'text', text: reply.url }];
}

export interface DocumentLinkDeps {
  find?: typeof findLineDocuments;
  ensure?: typeof ensureDocumentClientLink;
}

/**
 * The LINE answer to a link request, or null to let เลขา answer it: with no document named and several of that kind saved,
 * the conversation decides which one (the model has it; these rules do not).
 */
export async function lineDocumentLinkReply(ownerId: string, request: LineDocumentRequest, deps: DocumentLinkDeps = {}): Promise<LineMessage[] | null> {
  const name = NAMES[request.type];
  const found = await (deps.find ?? findLineDocuments)(ownerId, request);
  if (!found.documents.length) {
    return [{ type: 'text', text: request.query
      ? `ไม่พบ${name}ที่ตรงกับ “${request.query}” ในบัญชีที่เชื่อม LINE ครับ ลองพิมพ์เลขที่เอกสารหรือชื่อลูกค้าอีกครั้ง`
      : `ยังไม่มี${name}ในบัญชีที่เชื่อม LINE ครับ พิมพ์ “ทำ${name}” ตามด้วยชื่อลูกค้า รายการ และยอดเงิน แล้วเลขาส่งลิงก์ให้พร้อมเอกสาร` }];
  }
  const several = found.documents.length > 1 || found.hasMore;
  if (several && !request.query) return null;
  const reply = await (deps.ensure ?? ensureDocumentClientLink)(ownerId, found.documents[0].id);
  if (!reply) return [{ type: 'text', text: `ตอนนี้ทำลิงก์${name}ไม่สำเร็จครับ เปิดเอกสารในแอปแล้วกด แชร์ให้ลูกค้า ได้เลย` }];
  return documentLinkMessages(reply, request, several);
}
