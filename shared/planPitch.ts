// What each of the two things sold gives, told as a sale (owner, 2027-01-02: shared/salesSystem.ts; the sale wording since
// 2026-12-05: "เขียนลงไปในโปรด้วยว่าได้อะไรขนาดไหน"). One list for the LINE plan cards and the app's plan cards, so both say the
// same. Each line is a Thai template ({0}) with its figures from shared/plans.ts; the app runs it through tr(), LINE fills it in.
// Every promise is a feature the plan really has (shared/plans.ts PLAN_LIMITS). What ซื้อขาด does not have is said on it in
// words, before paying (owner: "บอกบนเว็บให้ชัดก่อนจ่ายด้วย").
import { PLAN_LIMITS, spaceLabel } from './plans.js';

/** What is sold: ซื้อขาด ('web') and Pro. */
export type SoldPlan = 'web' | 'pro';
export const SOLD_PLANS: readonly SoldPlan[] = ['web', 'pro'];
export type PitchLine = { text: string; args: (string | number)[] };
export type PlanPitch = { lead: string; from?: string; lines: PitchLine[]; without?: PitchLine[] };

const line = (text: string, ...args: (string | number)[]): PitchLine => ({ text, args });
/** An account with ซื้อขาด and no plan uses Plus's limits on the website (backend/src/services/licence.ts limitTierForUser). */
const web = PLAN_LIMITS.plus, pro = PLAN_LIMITS.pro;

export const PLAN_PITCH: Readonly<Record<SoldPlan, PlanPitch>> = {
  web: { lead: 'ใช้บนเว็บได้ตลอด', lines: [
    line('บอร์ดจัดการงาน เทมเพลตตามสายงาน และปฏิทิน'),
    line('จดงาน รายรับ รายจ่าย ไม่จำกัด'),
    line('เชื่อม Google Sheets ของคุณ'),
    line('ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ไม่จำกัด ใส่โลโก้และสีแบรนด์'),
    line('แจ้งเตือนผ่านเว็บ เมื่อเพิ่ม Krarok ไว้หน้าจอโฮม'),
    line('คลังเก็บเอกสาร {0}', spaceLabel(web.vaultBytes)),
  ], without: [
    line('ไม่รวมการใช้งานผ่าน LINE และการแจ้งเตือนทาง LINE'),
    line('ไม่รวมการคุยกับเลขาและให้เลขาอ่านบิล'),
  ] },
  pro: { lead: 'มีเลขาดูแลงานให้ใน LINE', from: 'ทุกอย่างในแบบซื้อขาด และ', lines: [
    line('ใช้ผ่าน LINE พิมพ์บอกเลขาก็จดงานให้'),
    line('เลขาเตือนใน LINE ตามวันและเวลาที่เลือก ไม่จำกัด'),
    line('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด'),
    line('รายงานกำไร เลือกดูเป็นช่วงเวลาหรือทั้งปี'),
    line('ผู้ช่วยภาษี คำนวณภาษีให้ และพาไปยื่น'),
    line('คลังเก็บเอกสาร {0}', spaceLabel(pro.vaultBytes)),
    line('เลิก Pro แล้วยังใช้บนเว็บต่อได้ ไม่ต้องซื้อขาดเพิ่ม'),
  ] },
};

/** A line with its figures filled in (LINE; the app fills them through tr()). */
export const pitchText = ({ text, args }: PitchLine) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));

// The same rows on both cards, so they compare. A value is what it gets ("ไม่จำกัด"), true for included, false for not
// included (shown crossed out). What only Pro has comes first: it is what decides between the two.
export type CompareValue = string | boolean;
export type CompareRow = { label: string; values: Record<SoldPlan, CompareValue> };
const row = (label: string, forWeb: CompareValue, forPro: CompareValue): CompareRow => ({ label, values: { web: forWeb, pro: forPro } });
export const PLAN_COMPARE: readonly CompareRow[] = [
  row('บอร์ดจัดการงานและปฏิทิน', true, true),
  row('จดงาน รายรับ รายจ่าย', 'ไม่จำกัด', 'ไม่จำกัด'),
  row('เชื่อม Google Sheets', web.sheets, pro.sheets),
  row('ออกเอกสารให้ลูกค้า', 'ไม่จำกัด', 'ไม่จำกัด'),
  row('แจ้งเตือนผ่านเว็บ', true, true),
  row('คลังเก็บเอกสาร', spaceLabel(web.vaultBytes), spaceLabel(pro.vaultBytes)),
  row('ใช้ผ่าน LINE', false, true),
  row('คุยกับเลขากระรอก', false, true),
  row('ให้เลขาอ่านบิลและสลิป', false, 'ไม่จำกัด'),
  row('แจ้งเตือนทาง LINE', false, 'ไม่จำกัด'),
  row('รายงานกำไรตามช่วงเวลา', web.proPages, pro.proPages),
  row('ผู้ช่วยภาษี', web.taxPage, pro.taxPage),
];
