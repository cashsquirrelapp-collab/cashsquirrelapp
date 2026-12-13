// What each plan gives, told as a sale (owner, 2026-12-05: "ยังไม่เห็นจุดต่าง ... ฟรีเรามีเลขากระรอกให้ด้วยนะ ... เขียนลงไปใน
// โปรด้วยว่าได้อะไรขนาดไหน ต่างจากพลัสยังไง", and "นำเข้า Excel 20 ไฟล์ต่อเดือน ไม่เข้าใจ"). One list for the LINE plan cards
// and the app's plan cards, so both say the same. Each line is a Thai template ({0}) with its figures from shared/plans.ts;
// the app runs it through tr(), LINE fills it in. The first line is the plan's headline; paid plans start from the plan
// below ("ทุกอย่างใน … และ"). Every promise is a feature the plan really has (shared/plans.ts PLAN_LIMITS).
import { PLAN_LIMITS, spaceLabel, type PlanTier } from './plans.js';

export type PitchLine = { text: string; args: (string | number)[] };
export type PlanPitch = { lead: string; from?: string; lines: PitchLine[] };

const line = (text: string, ...args: (string | number)[]): PitchLine => ({ text, args });
const free = PLAN_LIMITS.free, plus = PLAN_LIMITS.plus, pro = PLAN_LIMITS.pro;

export const PLAN_PITCH: Readonly<Record<PlanTier, PlanPitch>> = {
  free: { lead: 'เริ่มจดเงินของตัวเอง', lines: [
    line('มีเลขากระรอกใน LINE พิมพ์บอกก็จดให้'),
    line('จดงาน รายรับ รายจ่าย ไม่จำกัด เชื่อม Google Sheets ได้'),
    line('ส่งบิลหรือสลิปให้เลขาอ่าน {0} ใบ/เดือน', free.billReadsPerMonth!),
    line('ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ {0} ฉบับ/เดือน', free.documentsPerMonth!),
    line('ตั้งเตือนใน LINE ตามเวลาที่เลือก {0} ครั้ง/เดือน', free.timedRemindersPerMonth!),
  ] },
  plus: { lead: 'ทำงานกับลูกค้าได้คล่อง', from: 'ทุกอย่างใน Free และ', lines: [
    line('ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ไม่จำกัด ใส่โลโก้และสีแบรนด์'),
    line('เลขาเตือนทุกเช้าใน LINE วันไหนต้องส่งงาน วันไหนเงินเข้า'),
    line('มีข้อความตามเงินลูกค้า กดส่งต่อได้เลย'),
    line('ส่งบิลหรือสลิปให้เลขาอ่าน {0} ใบ/เดือน และสรุปเงินทุกเดือน', plus.billReadsPerMonth!),
    line('ตั้งเตือนใน LINE ตามเวลาที่เลือก {0} ครั้ง/เดือน', plus.timedRemindersPerMonth!),
  ] },
  pro: { lead: 'สำหรับธุรกิจเต็มตัว', from: 'ทุกอย่างใน Plus และ', lines: [
    line('ส่งบิลหรือสลิปให้เลขาอ่านไม่จำกัด'),
    line('ผู้ช่วยภาษี คำนวณภาษีให้ เตือนช่วงยื่น และพาไปยื่น'),
    line('รายงานกำไร เลือกดูเป็นช่วงเวลาหรือทั้งปี'),
    line('ย้ายบัญชีเก่าจากไฟล์ Excel เข้าแอป {0} ไฟล์/เดือน', pro.excelImportsPerMonth),
    line('คลังเก็บเอกสาร {0}', spaceLabel(pro.vaultBytes)),
    line('ตั้งเตือนใน LINE ตามเวลาที่เลือกไม่จำกัด'),
  ] },
};

/** A line with its figures filled in (LINE; the app fills them through tr()). */
export const pitchText = ({ text, args }: PitchLine) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));

// The same rows on every plan card, so the cards compare (owner, 2026-12-05: "เอามาเปรียบเทียบว่าพลัสจะได้แค่เท่านี้ แต่โปร
// จะได้เท่านี้ และฟรีไม่ได้เลย"). Then 2026-12-13: "การ์ดมันไม่ค่อยเป็นระเบียบ ... ยังไม่ได้เพิ่ม ... การตั้งเวลา ... เขียนให้มันกระชับ
// ลงหน่อย ... ตั้งเตือนโควต้าฟรีได้เท่าไหร่ พลัสได้เท่าไหร่ โปรได้เท่าไหร่": short labels that fit one line, the amounts first
// (counted a month, said once above them), then what a plan has or not. A value is what the plan gets ("10 ใบ", "ไม่จำกัด"),
// true for included, false for not included (shown crossed out).
export type CompareValue = string | boolean;
export type CompareRow = { label: string; values: Record<PlanTier, CompareValue>; group: 'amount' | 'feature' };
const each = (value: number | null, unit: string): CompareValue => (value === null ? 'ไม่จำกัด' : `${value} ${unit}`);
const amount = (label: string, pick: (tier: typeof free) => number | null, unit: string): CompareRow =>
  ({ label, group: 'amount', values: { free: each(pick(free), unit), plus: each(pick(plus), unit), pro: each(pick(pro), unit) } });
const feature = (label: string, pick: (tier: typeof free) => boolean): CompareRow =>
  ({ label, group: 'feature', values: { free: pick(free), plus: pick(plus), pro: pick(pro) } });
export const PLAN_COMPARE: readonly CompareRow[] = [
  amount('ตั้งเตือนใน LINE', tier => tier.timedRemindersPerMonth, 'ครั้ง'),
  amount('อ่านบิลและสลิป', tier => tier.billReadsPerMonth, 'ใบ'),
  amount('ออกเอกสารให้ลูกค้า', tier => tier.documentsPerMonth, 'ฉบับ'),
  // "นำเข้า Excel ... ไม่เข้าใจ" (owner, 2026-12-05): say what it is for.
  amount('ย้ายบัญชีเก่าจาก Excel', tier => tier.excelImportsPerMonth, 'ไฟล์'),
  // Below the line: not counted a month. Putting things on the calendar is unlimited on every plan; only the LINE reminders
  // above count (owner, 2026-12-12). The vault is space kept, not a month's.
  { label: 'ลงปฏิทินและนัดหมาย', group: 'feature', values: { free: 'ไม่จำกัด', plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' } },
  { label: 'คลังเก็บเอกสาร', group: 'feature', values: { free: spaceLabel(free.vaultBytes), plus: spaceLabel(plus.vaultBytes), pro: spaceLabel(pro.vaultBytes) } },
  feature('เลขาจดให้ใน LINE', () => true),
  feature('โลโก้แบรนด์บนเอกสาร', tier => tier.brandDocuments),
  feature('สรุปงานและเงินทุกเช้า', tier => tier.dailyReminders),
  feature('ข้อความตามเงินลูกค้า', tier => tier.dailyReminders),
  feature('ผู้ช่วยภาษี', tier => tier.taxPage),
  feature('รายงานกำไรตามช่วงเวลา', tier => tier.proPages),
];
