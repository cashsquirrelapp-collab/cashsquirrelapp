import type { SheetMapColumn } from './googleSheets.js';
import type { Wht50Status } from './vaultStatus.js';

// The withholding columns of a รายรับ tab, filled by the app (owner, 2026-12-17: "อันไหนได้ใบทวี50แล้วกูไม่เห็นจดเลย จด
// อัตโนมัติด้วยดิ มึงดูทุกช่องเลย"): ได้ 50 ทวิ แล้ว from the certificates kept with the job, หลักฐานการหัก from its rate,
// เลขผู้เสียภาษีผู้จ่าย from the client's tax id on a document the person made for them. The sheet map keeps these columns
// as "keep" (the importer has no field for them), so they are known by their header, like ประเภทเงินได้.

export type DocColumn = 'wht50Got' | 'whtEvidence' | 'payerTaxId';

/** Facts the server adds to a job before its row is written: they live outside the job record. */
export interface DocFacts { wht50Status?: Wht50Status; clientTaxId?: string }

export function docColumnOf(column: SheetMapColumn): DocColumn | null {
  if (column.formula || (column.target !== 'keep' && column.target !== 'ignore')) return null;
  const header = column.header.replace(/\s+/g, ' ').trim();
  if (/ได้\s*(?:ใบ\s*)?50\s*ทวิ/.test(header)) return 'wht50Got';
  if (/หลักฐาน(?:การ)?หัก/.test(header)) return 'whtEvidence';
  // The payer's (or buyer's) id: never a seller's or the person's own.
  if (/เลข(?:ประจำตัว)?ผู้เสียภาษี/.test(header) && !/ผู้ขาย|ของเรา|ตัวเอง|ผู้รับเงิน/.test(header)) return 'payerTaxId';
  return null;
}

const GOT = ['ได้แล้ว', 'ยังไม่ได้', 'ไม่ต้องใช้'] as const;
const EVIDENCE = ['50 ทวิ', 'e-WHT', 'ไม่ถูกหัก'] as const;
/** The column's own word for one of ours (its drop-down may say it a little differently). */
function inChoices(word: string, choices: string[] | undefined): string {
  const squash = (text: string) => text.replace(/[\s-]+/g, '').toLowerCase();
  return choices?.find(choice => squash(choice) === squash(word)) ?? word;
}

/** What this column should say for the job; null when the app knows nothing for it. */
export function docValueFor(kind: DocColumn, column: SheetMapColumn, facts: DocFacts): string | null {
  const status = facts.wht50Status;
  if (kind === 'wht50Got') {
    if (!status) return null;
    const word = status === 'have' ? GOT[0] : status === 'none' || status === 'eWht' || status === 'notNeeded' ? GOT[2] : GOT[1];
    return inChoices(word, column.choices);
  }
  if (kind === 'whtEvidence') {
    if (!status) return null;
    const word = status === 'none' ? EVIDENCE[2] : status === 'eWht' ? EVIDENCE[1] : EVIDENCE[0];
    return inChoices(word, column.choices);
  }
  const id = (facts.clientTaxId ?? '').replace(/\D/g, '');
  // Typed with a leading apostrophe, so a tax id that starts with 0 keeps its 0 (the sheet would make it a number).
  return id.length === 13 ? `'${id}` : null;
}

const same = (a: string, b: string) => a.replace(/[\s-]+/g, '').toLowerCase() === b.replace(/^'/, '').replace(/[\s-]+/g, '').toLowerCase();

/**
 * Whether the cell gets the app's word, given what it holds now. Empty cells are always filled. ได้แล้ว from a kept
 * certificate always wins; otherwise a word the person chose stays, except one the job's rate now contradicts (a ยังไม่ได้
 * on a job with nothing withheld, ไม่ถูกหัก on a job with tax withheld, and the other way round). A tax id typed is kept.
 */
export function docShouldWrite(kind: DocColumn, current: string, wanted: string, column: SheetMapColumn): boolean {
  const now = current.trim();
  if (!now) return true;
  if (same(now, wanted)) return false;
  if (kind === 'payerTaxId') return false;
  if (kind === 'wht50Got') {
    if (same(wanted, inChoices(GOT[0], column.choices))) return true;
    return same(wanted, inChoices(GOT[2], column.choices)) && same(now, inChoices(GOT[1], column.choices));
  }
  const none = inChoices(EVIDENCE[2], column.choices);
  return same(now, none) !== same(wanted, none);
}
