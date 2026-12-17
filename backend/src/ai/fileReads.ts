import { bangkokMonthKey } from '../../../shared/flexStats.js';
import { billReadCeiling, PLAN_LIMITS, type PlanTier } from '../../../shared/plans.js';
import type { PlanInfo } from './service.js';
import { pdfPageCount } from './pdfPages.js';
import { isTextFile, type ChatFile } from './types.js';

// Files read by เลขา in a month, counted the way plans are now told (owner, 2026-12-03: "ฟังก์ชันฟรีสามารถเก็บได้ 10 ใบ"):
// bills, slips and receipts (any picture or PDF) against billReadsPerMonth, Excel/CSV/Word files against
// excelImportsPerMonth. Kept in the account's private state, one write per turn with files; nothing else changes.

export const FILE_READS_KEY = 'fileReads';
export interface FileReads { month: string; bills: number; excel: number; /** Short keys of the Excel files already counted this month. */ files?: string[] }

/** The plan เลขา's own plan record stands for: Free on the free allowance, Plus by its tier, everything else paid counts as Pro. */
export function tierOfPlanInfo(info: PlanInfo): PlanTier {
  if (info.free || info.signup || info.granted || info.plan === 'lapsed' || info.plan === 'none') return 'free';
  return info.tier === 'plus' ? 'plus' : 'pro';
}

export function fileReadsOf(state: unknown, now = new Date()): FileReads {
  const month = bangkokMonthKey(now);
  const stored = (state as Record<string, unknown> | null | undefined)?.[FILE_READS_KEY] as Partial<FileReads> | undefined;
  if (!stored || stored.month !== month) return { month, bills: 0, excel: 0 };
  const count = (value: unknown) => (Number.isInteger(value) && Number(value) > 0 ? Number(value) : 0);
  const files = Array.isArray(stored.files) ? stored.files.filter((key): key is string => typeof key === 'string').slice(-40) : [];
  return { month, bills: count(stored.bills), excel: count(stored.excel), files };
}

/** What the month allows, for the plans page and the chat (null limit: Pro, no count shown). */
export function billUsage(tier: PlanTier, reads: FileReads): { used: number; limit: number | null } {
  return { used: reads.bills, limit: PLAN_LIMITS[tier].billReadsPerMonth };
}

/** The line under an answer that read bills when 2 or fewer are left this month (owner, 2026-12-04); null otherwise and on Pro. */
export function billsLeftLine(tier: PlanTier, usedAfter: number): string | null {
  const limit = PLAN_LIMITS[tier].billReadsPerMonth;
  if (limit === null) return null;
  const left = Math.max(0, limit - usedAfter);
  if (left > 2) return null;
  return left === 0 ? `เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ ${limit} ใบแล้ว` : `เดือนนี้เหลืออีก ${left} ใบ`;
}

/** Whether an answer is the month's bill limit (fileReadsRefusal's words), for LINE to say it once per set of pictures. */
export const isBillLimitText = (text: string) => /^เดือนนี้ส่งบิล(?:หรือ|และ)สลิปให้เลขาอ่าน(?:ครบ|ได้อีก|เยอะเป็นพิเศษ)/.test(text.trim());

/** Why this turn's files cannot be read (in the customer's words), or null when they fit the month. */
export function fileReadsRefusal(tier: PlanTier, used: FileReads, add: { bills: number; excel: number }, withPdf = false): string | null {
  const limits = PLAN_LIMITS[tier];
  if (add.bills > 0 && used.bills + add.bills > billReadCeiling(tier)) {
    if (tier === 'pro') return 'เดือนนี้ส่งบิลและสลิปให้เลขาอ่านเยอะเป็นพิเศษ ระบบพักการอ่านไฟล์ไว้ก่อนเพื่อความปลอดภัยของบัญชี จดเป็นข้อความได้ตามปกติ หรือติดต่อทีมงานที่เมนู แจ้งปัญหา';
    const left = Math.max(0, billReadCeiling(tier) - used.bills);
    const next = tier === 'free' ? `อัปเกรดเป็น Plus เพื่อส่งได้ ${PLAN_LIMITS.plus.billReadsPerMonth} ใบต่อเดือน หรือ Pro ส่งได้ไม่จำกัด` : 'อัปเกรดเป็น Pro เพื่อส่งได้ไม่จำกัด';
    return left > 0
      ? `เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านได้อีก ${left} ใบ แต่ส่งมา ${add.bills} ${withPdf ? 'ใบ (PDF นับหน้าละ 1 ใบ)' : 'ไฟล์'} ลองส่งทีละน้อยลง หรือ${next}`
      : `เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ ${billReadCeiling(tier)} ใบแล้ว ${next} ส่วนการจดด้วยข้อความ เช่น “ค่ากาแฟ 60” ยังใช้ได้ตามปกติ`;
  }
  if (add.excel > 0 && used.excel + add.excel > limits.excelImportsPerMonth) {
    const next = tier === 'free' ? `อัปเกรดเป็น Plus เพื่อนำเข้าได้ ${PLAN_LIMITS.plus.excelImportsPerMonth} ไฟล์ต่อเดือน หรือ Pro ${PLAN_LIMITS.pro.excelImportsPerMonth} ไฟล์`
      : tier === 'plus' ? `อัปเกรดเป็น Pro เพื่อนำเข้าได้ ${PLAN_LIMITS.pro.excelImportsPerMonth} ไฟล์ต่อเดือน` : 'เดือนหน้าจะนำเข้าได้อีกครั้ง';
    return `เดือนนี้นำเข้าไฟล์ Excel ครบ ${limits.excelImportsPerMonth} ไฟล์แล้ว ${next}`;
  }
  return null;
}

/** What a turn's files count (owner, 2026-12-04, PDFs): a picture is one bill, a PDF one bill per page, a spreadsheet's
 *  text one Excel file; and the longest PDF, for its plan's page limit. */
export function countTurnFiles(files: ChatFile[]): { bills: number; excel: number; longestPdf: { name: string; pages: number } | null } {
  let bills = 0; let excel = 0; let longestPdf: { name: string; pages: number } | null = null;
  for (const file of files) {
    if (isTextFile(file)) { excel += 1; continue; }
    if (file.mimeType !== 'application/pdf') { bills += 1; continue; }
    const pages = pdfPageCount(file.data);
    bills += pages;
    if (!longestPdf || pages > longestPdf.pages) longestPdf = { name: file.name, pages };
  }
  return { bills, excel, longestPdf };
}

/** Why a PDF is too long for the plan (in the customer's words), or null. */
export function pdfPagesRefusal(tier: PlanTier, longest: { name: string; pages: number } | null): string | null {
  const limit = PLAN_LIMITS[tier].pdfPagesPerFile;
  if (!longest || longest.pages <= limit) return null;
  const next = tier === 'free' ? `อัปเกรดเป็น Plus อ่านได้ไฟล์ละ ${PLAN_LIMITS.plus.pdfPagesPerFile} หน้า หรือ Pro ${PLAN_LIMITS.pro.pdfPagesPerFile} หน้า`
    : tier === 'plus' ? `อัปเกรดเป็น Pro อ่านได้ไฟล์ละ ${PLAN_LIMITS.pro.pdfPagesPerFile} หน้า` : 'แบ่งไฟล์เป็นหลายส่วนแล้วส่งทีละส่วน';
  return `ไฟล์ PDF “${longest.name}” มี ${longest.pages} หน้า เลขาอ่านบิลหรือเอกสาร PDF ได้ไฟล์ละไม่เกิน ${limit} หน้า (นับหน้าละ 1 ใบ) ส่งเฉพาะหน้าที่ต้องการ หรือ${next}`;
}
