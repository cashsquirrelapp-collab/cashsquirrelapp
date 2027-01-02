// What the free website and Pro give, told as a sale (owner, 2027-01-03: shared/salesSystem.ts; the sale wording since
// 2026-12-05: "เขียนลงไปในโปรด้วยว่าได้อะไรขนาดไหน"). One list for the LINE plan cards, the app's plan cards and the landing, so all
// say the same. Each line is a Thai template ({0}) with its figures from shared/plans.ts; the app runs it through tr(), LINE
// fills it in. Every promise is a feature the plan really has (shared/plans.ts PLAN_LIMITS). What the free website does not
// have is said on it in words (owner, 2027-01-02: LINE is a separate function, in Pro).
import { PLAN_LIMITS, spaceLabel } from './plans.js';

/** The two plans shown: the free website and Pro. Pro is the one sold. */
export type SoldPlan = 'free' | 'pro';
export const SOLD_PLANS: readonly SoldPlan[] = ['free', 'pro'];
export type PitchLine = { text: string; args: (string | number)[] };
export type PlanPitch = { lead: string; from?: string; lines: PitchLine[]; without?: PitchLine[] };

const line = (text: string, ...args: (string | number)[]): PitchLine => ({ text, args });
const free = PLAN_LIMITS.free, pro = PLAN_LIMITS.pro;

export const PLAN_PITCH: Readonly<Record<SoldPlan, PlanPitch>> = {
  free: { lead: 'ใช้บนเว็บได้ตลอด', lines: [
    line('บอร์ดจัดการงาน เทมเพลตตามสายงาน และปฏิทิน'),
    line('จดงาน รายรับ รายจ่าย ไม่จำกัด'),
    line('เชื่อม Google Sheets ของคุณ'),
    line('ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ เดือนละ {0} ฉบับ', free.documentsPerMonth!),
    line('แจ้งเตือนผ่านเว็บ เมื่อเพิ่ม Krarok ไว้หน้าจอโฮม'),
    line('คลังเก็บเอกสาร {0}', spaceLabel(free.vaultBytes)),
  ], without: [
    line('ไม่รวมการใช้งานผ่าน LINE และการแจ้งเตือนทาง LINE'),
    line('ไม่รวมการคุยกับเลขาและให้เลขาอ่านบิล'),
  ] },
  pro: { lead: 'มีเลขาดูแลงานให้ใน LINE', from: 'ทุกอย่างในแบบฟรี และ ', lines: [
    line('ใช้ผ่าน LINE พิมพ์บอกเลขาก็จดงานให้'),
    line('เลขาเตือนใน LINE ตามวันและเวลาที่เลือก ไม่จำกัด'),
    line('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด'),
    line('ออกเอกสารไม่จำกัด ใส่โลโก้และสีแบรนด์'),
    line('รายงานกำไร เลือกดูเป็นช่วงเวลาหรือทั้งปี'),
    line('ผู้ช่วยภาษี คำนวณภาษีให้ และพาไปยื่น'),
    line('คลังเก็บเอกสาร {0}', spaceLabel(pro.vaultBytes)),
  ] },
};

/** A line with its figures filled in (LINE; the app fills them through tr()). */
export const pitchText = ({ text, args }: PitchLine) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));

// The same rows on both cards, so they compare. A value is what it gets ("ไม่จำกัด"), true for included, false for not
// included (shown crossed out). `kept`: what an account made before 3 Jan 2570 still has free (shared/salesSystem.ts keepsLine).
export type CompareValue = string | boolean;
export type CompareRow = { label: string; values: Record<SoldPlan, CompareValue>; kept?: CompareValue };
const row = (label: string, forFree: CompareValue, forPro: CompareValue, kept?: CompareValue): CompareRow => ({ label, values: { free: forFree, pro: forPro }, ...(kept === undefined ? {} : { kept }) });
export const PLAN_COMPARE: readonly CompareRow[] = [
  row('บอร์ดจัดการงานและปฏิทิน', true, true),
  row('จดงาน รายรับ รายจ่าย', 'ไม่จำกัด', 'ไม่จำกัด'),
  row('เชื่อม Google Sheets', free.sheets, pro.sheets),
  row('ออกเอกสารให้ลูกค้า', `เดือนละ ${free.documentsPerMonth} ฉบับ`, 'ไม่จำกัด'),
  row('โลโก้และสีแบรนด์บนเอกสาร', free.brandDocuments, pro.brandDocuments),
  row('แจ้งเตือนผ่านเว็บ', true, true),
  row('คลังเก็บเอกสาร', spaceLabel(free.vaultBytes), spaceLabel(pro.vaultBytes)),
  row('ใช้ผ่าน LINE', false, true, true),
  row('คุยกับเลขากระรอก', false, true, true),
  row('ให้เลขาอ่านบิลและสลิป', false, 'ไม่จำกัด', `เดือนละ ${free.billReadsPerMonth} ใบ`),
  row('แจ้งเตือนทาง LINE', false, 'ไม่จำกัด', `เดือนละ ${free.timedRemindersPerMonth} ครั้ง`),
  row('รายงานกำไรตามช่วงเวลา', free.proPages, pro.proPages),
  row('ผู้ช่วยภาษี', free.taxPage, pro.taxPage),
];
