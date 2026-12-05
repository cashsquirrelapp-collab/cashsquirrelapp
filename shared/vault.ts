// Document vault: shared types and rules for files kept with jobs (50 ทวิ, contracts / POs, other)
// and with expenses (slips / receipts). For kind 'expense' the link fields point at the expense:
// jobId is the expense's id and jobName its name.

export type VaultKind = 'wht50' | 'contract' | 'expense' | 'other';
export const VAULT_KINDS = ['wht50', 'contract', 'expense', 'other'] as const;
export type VaultMime = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

export interface VaultFile {
  id: string;
  kind: VaultKind;
  jobId: string | null;
  jobName: string | null;
  client: string | null;
  fileName: string;
  mimeType: VaultMime;
  sizeBytes: number;
  createdAt: string;
}

export const VAULT_MAX_BYTES = 10 * 1024 * 1024;
export const VAULT_MAX_FILES = 1000; // per personal account or group workspace
/** The most files one ลบไฟล์ card from เลขา deletes (owner, 2026-12-05). */
export const VAULT_DELETE_MAX = 50;
/** A file sent in LINE that the person has not agreed to keep yet (owner, 2026-12-06: "ยังไม่ได้บอกให้บันทึกเลย ... มันก็ดันบันทึก
 *  เข้าคลังกู"): held under this job id, hidden from คลังเอกสาร, until a card made from it is confirmed or เก็บ is tapped; the
 *  morning clean-up removes it otherwise (backend/src/services/lineFileLinks.ts). */
export const LINE_PENDING = 'line-pending';
/** Free accounts keep this many files in the vault; Pro has no limit (owner, 2026-10-31). */
export const VAULT_FREE_FILES = 5;
// HEIC (iPhone photos) is listed so pickers show it; the app turns it into a JPEG before upload (frontend/src/utils/heic.ts),
// so the server still stores only PDF, JPEG, PNG and WebP.
export const VAULT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

export const VAULT_KIND_LABEL: Record<VaultKind, string> = {
  wht50: 'ใบ 50 ทวิ',
  contract: 'สัญญา / PO',
  expense: 'สลิปรายจ่าย',
  other: 'อื่น ๆ',
};

export const VAULT_EXT: Record<VaultMime, 'pdf' | 'jpg' | 'png' | 'webp'> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** The real type of a file from its first bytes; null for anything that isn't a supported PDF or image. */
export function sniffVaultMime(head: Uint8Array): VaultMime | null {
  const at = (i: number) => head[i];
  if (head.length >= 5 && at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46 && at(4) === 0x2d) return 'application/pdf'; // %PDF-
  if (head.length >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (head.length >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) return 'image/png';
  if (head.length >= 12 && at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46 && at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50) return 'image/webp'; // RIFF....WEBP
  return null;
}

/** A display-safe file name: no paths, control characters or characters that break headers. */
export function cleanVaultFileName(name: string, mime: VaultMime): string {
  const base = name.split(/[\\/]/).pop() || '';
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const ext = VAULT_EXT[mime];
  const stem = cleaned.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'document';
  return `${stem}.${ext}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A fixed monthly cost's slips are kept under "fixed-<item id>@<YYYY-MM>" (2026-10-31); "fixed-legacy" is the old lump. */
export const FIXED_SLIP_ID = /^fixed-(.+)@(\d{4}-\d{2})$/;
export type FixedSlipStep = { fileId: string; relink?: { jobId: string; jobName: string } };
const sameName = (a: unknown, b: unknown) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase() && a.trim() !== '';

/**
 * What happens to slips of fixed costs no longer in the list (owner, 2026-12-05: "ลบสลิปรายจ่ายประจำตอนลบรายการด้วย"):
 * a cost still listed under the same name (its id was made again) keeps them under its new id; a month already recorded
 * as paid moves them to that expense, which still exists; anything else is deleted. The slip's jobName ("<name> · <month>")
 * tells the cost's name, since the removed item is gone from the settings.
 */
export function fixedSlipSteps(files: Pick<VaultFile, 'id' | 'kind' | 'jobId' | 'jobName'>[], items: { id: string; name: string }[],
  expenses: { id?: string; name?: string; date?: string | null }[]): FixedSlipStep[] {
  const kept = new Set(items.map(item => item.id));
  const steps: FixedSlipStep[] = [];
  for (const file of files) {
    const match = file.kind === 'expense' && file.jobId ? FIXED_SLIP_ID.exec(file.jobId) : null;
    if (!match || match[1] === 'legacy' || kept.has(match[1])) continue;
    const [name] = String(file.jobName || '').split(' · ');
    const month = match[2];
    const item = items.find(row => sameName(row.name, name));
    if (item) { steps.push({ fileId: file.id, relink: { jobId: `fixed-${item.id}@${month}`, jobName: file.jobName || item.name } }); continue; }
    const paid = expenses.find(row => row.id && String(row.date || '').startsWith(month) && sameName(row.name, name));
    steps.push(paid ? { fileId: file.id, relink: { jobId: paid.id!, jobName: paid.name! } } : { fileId: file.id });
  }
  return steps;
}
