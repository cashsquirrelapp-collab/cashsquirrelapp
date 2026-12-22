import type { LineMessage } from './line.js';
import { afterReply } from './afterReply.js';
import { lineCard, lineJobItem, lineValueRow, LINE_CARD_COLORS } from './lineCards.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { LINE_PENDING, type VaultFile } from '../../../shared/vault.js';
import { jobWhtAmount } from '../../../shared/wht.js';
import { matchCert, type CertJob, type CertMatch, type CertRead } from '../ai/wht50Match.js';

// A ใบ 50 ทวิ sent in LINE (owner, 2026-12-15: "ฝากทำให้น้องกระรอกเก็บไฟล์ทวิ 50 ด้วยนะ ... พอส่งไฟล์ pdf ไปน้องไม่ยอมเก็บ แต่อ่าน
// บันทึกงานเฉย"; "ถ้ามีอันไหนที่ใกล้เคียงกันแค่อันเดียวก็จับคู่เลย หรือถ้ามี 2 อันก็จะเอามาถามว่าอันไหน"). The short read copies what
// the certificate says (ai/slipFast.ts), code finds its job (ai/wht50Match.ts), and here the file is kept as that job's
// certificate at once, or the jobs it may belong to are offered to tap. No model decides the job.

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(0, 4)) + 543}`;
const baht = (amount: number) => `฿${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const clip = (text: string, size: number) => ([...text].length > size ? `${[...text].slice(0, size - 1).join('')}…` : text);
const TARGET = /^[A-Za-z0-9_-]{1,120}$/;
// LINE refuses a card with an empty text or a button label over 20 characters (and then says nothing at all), so a job
// with a blank name still has a word, and a label is cut by what LINE counts.
const nameOf = (job: CertJob) => (job.name ?? '').trim() || 'งาน';
const label20 = (text: string) => {
  if (text.length <= 20) return text;
  let out = '';
  for (const char of text) { if (out.length + char.length > 19) break; out += char; }
  return `${out}…`;
};

/** งานอื่น / เปลี่ยนงาน: the list of jobs to choose from, without the ones this card already shows (lineVaultChat.ts
 *  `vault:more`); ids LINE's button cannot carry fall back to the plain list. */
const otherJobs = (fileId: string, shown: CertJob[]) => {
  const ids = shown.map(job => job.id).filter(id => /^[A-Za-z0-9_-]{1,40}$/.test(id));
  return ids.length && ids.length === shown.length && ids.length <= 5 ? `vault:more:wht50:${fileId}:${ids.join(':')}` : `vault:choose:wht50:${fileId}`;
};

/** What the certificate says, a row each. */
const factRows = (cert: CertRead) => [
  ...(cert.payer.trim() ? [lineValueRow('ผู้จ่ายเงิน', clip(cert.payer.trim(), 80), { bold: false })] : []),
  ...(cert.paid !== null ? [lineValueRow('ยอดที่จ่าย', baht(cert.paid), { bold: false })] : []),
  ...(cert.tax !== null ? [lineValueRow('ภาษีที่หักไว้', baht(cert.tax), { bold: false })] : []),
  ...(cert.date ? [lineValueRow('วันที่จ่าย', day(cert.date), { bold: false })] : []),
];

/** The certificate kept with its job: what was kept and with which job, then a way to move it to another job. */
export function certKeptCard(fileId: string, fileName: string, job: CertJob, cert: CertRead, near = false): LineMessage {
  return lineCard({
    compact: true, title: 'แนบเอกสารเรียบร้อย', character: 'document', scene: 'wht50',
    altText: `เก็บใบ 50 ทวิ ${fileName} แนบกับงาน ${nameOf(job)} แล้ว`,
    body: [
      { type: 'text', text: `ใบ 50 ทวิ · ${clip(nameOf(job), 80)}`, size: 'sm', weight: 'bold', color: LINE_CARD_COLORS.text, wrap: true },
      ...factRows(cert),
      { type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', margin: 'lg',
        action: { type: 'postback', label: 'เปลี่ยนงาน', data: otherJobs(fileId, [job]), displayText: 'เปลี่ยนงานของใบ 50 ทวิ' } },
    ],
    note: near ? 'ยอดในใบใกล้เคียงกับงานนี้ แต่ไม่ตรงทุกบาท ถ้าไม่ใช่งานนี้ กดเปลี่ยนงาน' : 'ดูและดาวน์โหลดใบ 50 ทวิ ทั้งปีได้ที่หน้าติดตามใบ 50 ทวิ ในแอป',
  });
}

/** Several certificates of one message kept at once: one card, a line each. */
export function certsKeptCard(kept: { job: CertJob; cert: CertRead }[]): LineMessage {
  return lineCard({
    compact: true, title: 'แนบเอกสารเรียบร้อย', character: 'document', scene: 'wht50',
    altText: `เก็บใบ 50 ทวิ ${kept.length} ใบ แนบกับงานแล้ว`,
    body: kept.map(({ job, cert }) => lineValueRow(clip(`ใบ 50 ทวิ · ${nameOf(job)}`, 60), cert.paid !== null ? baht(cert.paid) : cert.tax !== null ? `หัก ${baht(cert.tax)}` : 'แนบแล้ว', { bold: false })),
    note: 'ดูและดาวน์โหลดใบ 50 ทวิ ทั้งปีได้ที่หน้าติดตามใบ 50 ทวิ ในแอป',
  });
}

/** The question above the jobs to tap. */
export function certAskText(cert: CertRead, match: Extract<CertMatch, { how: 'ask' }>): string {
  const amount = cert.paid !== null ? ` ยอด ${baht(cert.paid)}` : '';
  if (match.reason === 'several') return match.jobs.length === 1 ? `ใบ 50 ทวิ${amount} น่าจะเป็นของงาน “${clip(nameOf(match.jobs[0]), 60)}” กดงานนี้เพื่อเก็บครับ`
    : `ใบ 50 ทวิ${amount} ตรงกับ ${match.jobs.length} งาน เป็นของงานไหนครับ`;
  if (match.reason === 'has') return `งาน “${clip(nameOf(match.jobs[0]), 60)}” มีใบ 50 ทวิแล้ว ใบนี้${amount} เป็นของงานไหนครับ`;
  return `ยังไม่พบงานที่ยอดตรงกับใบ 50 ทวิ นี้${amount} เป็นของงานไหนครับ`;
}

/** The jobs offered on the card: every job that fits; when none fits, the three most likely (with withholding and no
 *  certificate yet, the payer's own first), so the card stays short. งานอื่น opens the rest. */
export const askJobs = (ask: Extract<CertMatch, { how: 'ask' }>): CertJob[] => (ask.reason === 'none' ? ask.jobs.slice(0, 3) : ask.jobs);

/** The jobs a certificate may belong to, a button each; งานอื่น opens the vault's own list, ไม่เก็บ drops the file. */
export function certAskCard(fileId: string, fileName: string, cert: CertRead, jobs: CertJob[]): LineMessage {
  const offered = jobs.filter(job => TARGET.test(job.id));
  return lineCard({
    compact: true, title: 'ใบ 50 ทวิ นี้ของงานไหน', subtitle: 'ยังไม่ได้เก็บในคลังเอกสาร', character: 'document', scene: 'wht50',
    altText: `ใบ 50 ทวิ ${fileName} เป็นของงานไหน: ${offered.map(nameOf).join(' · ')}`,
    body: [
      ...factRows(cert),
      { type: 'separator', color: LINE_CARD_COLORS.border, margin: 'lg' },
      // Each job as the app's other LINE cards list jobs: its name and value, its client, the tax withheld on it.
      ...offered.map(job => lineJobItem({ name: nameOf(job), amount: baht(job.value || 0), ...(job.client && job.client !== 'ไม่ระบุ' ? { client: job.client } : {}),
        ...(jobWhtAmount(job) > 0 ? { meta: `หัก ณ ที่จ่าย ${baht(jobWhtAmount(job))}` } : {}) })),
      ...offered.map((job, at) => ({ type: 'button', style: 'primary', color: LINE_CARD_COLORS.accent, height: 'sm', margin: at ? 'sm' : 'lg',
        action: { type: 'postback', label: label20(nameOf(job)), data: `vault:attach:wht50:${fileId}:${job.id}`, displayText: `งาน “${clip(nameOf(job), 60)}”` } })),
      { type: 'button', style: 'secondary', color: LINE_CARD_COLORS.subtle, height: 'sm', margin: 'sm',
        action: { type: 'postback', label: 'งานอื่น', data: otherJobs(fileId, offered), displayText: 'งานอื่น' } },
      { type: 'button', style: 'link', height: 'sm', margin: 'sm', color: LINE_CARD_COLORS.muted, action: { type: 'postback', label: 'ไม่เก็บ', data: `vault:drop:other:${fileId}` } },
    ],
    note: 'กดงานที่ใช่ เลขาจะเก็บใบนี้ไว้กับงานนั้น ถ้าไม่เลือก ไฟล์จะไม่ถูกเก็บ',
  });
}

/** The file as this job's certificate, in one write: only the account's own file. */
export async function attachCertToJob(userId: string, fileId: string, job: CertJob): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files')
    .update({ kind: 'wht50', job_id: job.id, job_name: job.name?.slice(0, 200) ?? null, client: job.client?.slice(0, 200) ?? null })
    .eq('id', fileId).eq('user_id', userId).select('id');
  const kept = !error && Boolean((data as unknown[] | null)?.length);
  // The job's row in the connected sheet: ได้ 50 ทวิ แล้ว, right after LINE's answer (services/afterReply.ts).
  if (kept) afterReply(async () => (await import('./sheetWrite.js')).syncSheetDocsIfOn(userId, [job.id]));
  return kept;
}

/** A held file known to be a certificate, while it waits for the card made from it (a new job): kept as ใบ 50 ทวิ when
 *  that card is confirmed (lineFileLinks.ts leaves a job file's kind as it is). Still held, still hidden. */
export async function markHeldCert(userId: string, fileId: string): Promise<void> {
  const { error } = await getSupabaseAdmin().from('cashflow_vault_files').update({ kind: 'wht50' }).eq('id', fileId).eq('user_id', userId).eq('job_id', LINE_PENDING);
  if (error) throw error;
}

export interface CertDeps {
  /** The account's vault, to know which jobs hold a certificate already. */
  vaultFiles?: (userId: string) => Promise<VaultFile[]>;
  attachCert?: typeof attachCertToJob;
}
export type CertOutcome = { cert: CertRead; fileId: string; fileName: string } & ({ kept: CertJob; near: boolean } | { ask: Extract<CertMatch, { how: 'ask' }> });

/**
 * Each certificate with its job: kept at once when one job fits, asked otherwise. Null when the account has no job to
 * offer at all (เลขา prepares one from the certificate, as before). A certificate kept counts for the next one of the
 * same message, so two of the same amount go to two jobs.
 */
export async function settleCerts(userId: string, jobs: CertJob[], items: { cert: CertRead; fileId: string; fileName: string }[], deps: CertDeps = {}): Promise<CertOutcome[] | null> {
  if (!jobs.some(job => job.id)) return null;
  const load = deps.vaultFiles ?? (async (id: string) => (await import('./vault.js')).listVaultFiles({ kind: 'user', id }));
  // Not read: every job counts as without a certificate (a second one on a job is asked about less often, never lost).
  const files = [...await load(userId).catch(() => { console.error('line-certs: the vault was not read'); return [] as VaultFile[]; })];
  const out: CertOutcome[] = [];
  for (const item of items) {
    const match = matchCert(item.cert, jobs, files);
    if (match.how === 'sure') {
      const attached = await (deps.attachCert ?? attachCertToJob)(userId, item.fileId, match.job).catch(() => false);
      if (attached) {
        files.push({ id: item.fileId, kind: 'wht50', jobId: match.job.id, jobName: match.job.name ?? null, client: match.job.client ?? null,
          fileName: item.fileName, mimeType: 'application/pdf', sizeBytes: 0, createdAt: new Date().toISOString() });
        out.push({ ...item, kept: match.job, near: match.near });
        continue;
      }
      console.error('line-certs: a certificate was not attached');
      out.push({ ...item, ask: { how: 'ask', jobs: [match.job], reason: 'several' } });
      continue;
    }
    out.push({ ...item, ask: match });
  }
  return out;
}

/** What the chat history keeps of a certificate: saved (and with which job) or still asked. */
export function certHistoryText(outcome: CertOutcome): string {
  const facts = [outcome.cert.payer ? `จาก ${outcome.cert.payer}` : '', outcome.cert.paid !== null ? `ยอด ${baht(outcome.cert.paid)}` : '', outcome.cert.tax !== null ? `ภาษีที่หักไว้ ${baht(outcome.cert.tax)}` : ''].filter(Boolean).join(' ');
  return 'kept' in outcome
    ? `[เก็บใบ 50 ทวิแล้ว: ${facts} · แนบกับงาน ${nameOf(outcome.kept)}]`
    : `ใบ 50 ทวิ ${facts}: ${certAskText(outcome.cert, outcome.ask)} [รอเลือกงานบนการ์ด ยังไม่ได้เก็บ]`;
}
