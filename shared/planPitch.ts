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
    line('มีข้อความทวงเงินลูกค้า กดส่งต่อได้เลย'),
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
// จะได้เท่านี้ และฟรีไม่ได้เลย"). A value is what the plan gets ("10 ใบ/เดือน", "ไม่จำกัด"), true for included, false for
// not included (shown crossed out). Most telling rows first.
export type CompareValue = string | boolean;
export type CompareRow = { label: string; values: Record<PlanTier, CompareValue> };
const each = (_tier: PlanTier, value: number | null, unit: string): CompareValue => (value === null ? 'ไม่จำกัด' : `${value} ${unit}`);
export const PLAN_COMPARE: readonly CompareRow[] = [
  { label: 'เลขากระรอกใน LINE พิมพ์บอกก็จดให้', values: { free: true, plus: true, pro: true } },
  { label: 'ส่งบิลหรือสลิปให้เลขาอ่าน', values: { free: each('free', free.billReadsPerMonth, 'ใบ/เดือน'), plus: each('plus', plus.billReadsPerMonth, 'ใบ/เดือน'), pro: each('pro', pro.billReadsPerMonth, 'ใบ/เดือน') } },
  { label: 'ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ', values: { free: each('free', free.documentsPerMonth, 'ฉบับ/เดือน'), plus: each('plus', plus.documentsPerMonth, 'ฉบับ/เดือน'), pro: each('pro', pro.documentsPerMonth, 'ฉบับ/เดือน') } },
  { label: 'ตั้งเตือนใน LINE ตามเวลาที่เลือก', values: { free: each('free', free.timedRemindersPerMonth, 'ครั้ง/เดือน'), plus: each('plus', plus.timedRemindersPerMonth, 'ครั้ง/เดือน'), pro: each('pro', pro.timedRemindersPerMonth, 'ครั้ง/เดือน') } },
  { label: 'ใส่โลโก้และสีแบรนด์บนเอกสาร', values: { free: free.brandDocuments, plus: plus.brandDocuments, pro: pro.brandDocuments } },
  { label: 'เตือนส่งงานและเงินเข้าทุกเช้า พร้อมข้อความทวงเงินลูกค้า', values: { free: free.dailyReminders, plus: plus.dailyReminders, pro: pro.dailyReminders } },
  { label: 'ผู้ช่วยภาษี คำนวณ เตือน และพาไปยื่น', values: { free: free.taxPage, plus: plus.taxPage, pro: pro.taxPage } },
  { label: 'รายงานกำไร เลือกช่วงเวลาได้', values: { free: free.proPages, plus: plus.proPages, pro: pro.proPages } },
  { label: 'ย้ายบัญชีเก่าจากไฟล์ Excel เข้าแอป', values: { free: `${free.excelImportsPerMonth} ไฟล์/เดือน`, plus: `${plus.excelImportsPerMonth} ไฟล์/เดือน`, pro: `${pro.excelImportsPerMonth} ไฟล์/เดือน` } },
  { label: 'คลังเก็บเอกสาร', values: { free: spaceLabel(free.vaultBytes), plus: spaceLabel(plus.vaultBytes), pro: spaceLabel(pro.vaultBytes) } },
];
