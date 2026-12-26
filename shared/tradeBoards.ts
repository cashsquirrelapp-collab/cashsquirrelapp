import type { AppSettings, Job } from './types.js';
import type { OccupationId } from './onboarding.js';
import { setUpBoard, workAboutOf, workTemplatesOf, type WorkTemplate } from './workBoard.js';
import { withColumn, withFormula, jobColumnsOf, nameTaken, fieldOf, type ColumnKind, type FormulaOp, type JobColumn, type JobFigure } from './jobColumns.js';
import { PAID_LABEL, SENT_LABEL, workStagesOf, type WorkStage } from './workStages.js';

// Ready-made boards by trade (owner, 2026-12-26: "ทำบอร์ดที่เอาไว้สำหรับแท็กกิ้งงาน ... อสังหา จัดอีเวนต์ ... ที่มันเป็นโปรเจกต์ เขาจะได้ดูได้ว่างานตัวนี้ถึงไหนแล้ว ...
// จัดหมวดหมู่ จะได้แนะนำให้กับเขาถูก และเขาสามารถเปลี่ยนเองได้ด้วย"; then: "เวลา user เข้ามาใหม่ๆ มึงก็จะแนะนำให้เขาได้ว่าควรจัดบอร์ดยังไง ให้เห็นภาพ").
// The board still starts empty (owner, 2026-12-18: "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด"): one of these is recommended and shown, and is put on only when the
// person presses for it. It becomes the person's own statuses, columns and sets of งานย่อย, renamed and removed like any other; what they had is
// never lost, and เลิกทำ puts everything back. No AI and nothing on the server: ฿0 a use. Pure.
// The steps come from how each trade really works (sources in DESIGN.md › Boards by trade). ส่งงานแล้ว and รับเงินแล้ว are the board's own groups,
// so no board repeats them; where a trade has its own word for them (โอนแล้ว, จบงานแล้ว) it is given to the group (`ends`).

export type TradeGroupId = 'property' | 'event' | 'media' | 'digital' | 'service' | 'sales';
export const TRADE_GROUPS: readonly { id: TradeGroupId; label: string }[] = [
  { id: 'property', label: 'อสังหาริมทรัพย์และงานก่อสร้าง' },
  { id: 'event', label: 'อีเวนต์และงานพิธี' },
  { id: 'media', label: 'ภาพ วิดีโอ และงานออกแบบ' },
  { id: 'digital', label: 'การตลาดและดิจิทัล' },
  { id: 'service', label: 'การสอนและที่ปรึกษา' },
  { id: 'sales', label: 'การขายและงานทั่วไป' },
];

type Step = readonly [op: FormulaOp, of: JobFigure | `=${string}`];
/** A column the trade keeps about a job. A formula names another column of the same board as `=ชื่อคอลัมน์`. */
export type TradeColumn = { label: string; kind: Exclude<ColumnKind, 'formula' | 'choice'> } | { label: string; kind: 'formula'; steps: readonly Step[] };
export interface TradeBoard {
  id: string; group: TradeGroupId;
  /** As it is listed, and as the account's own line of work (settings.workAbout). */
  label: string;
  /** What the board follows, in one line under its name. */
  about: string;
  /** From the job coming in to just before it is handed over. */
  stages: readonly string[];
  ends?: { sent?: string; paid?: string };
  columns: readonly TradeColumn[];
  sets: readonly { name: string; pieces: readonly string[] }[];
  /** Jobs drawn on the example board, each with the step it stands at. */
  examples: readonly (readonly [stage: number, name: string])[];
}

const text = (label: string): TradeColumn => ({ label, kind: 'text' });
const money = (label: string): TradeColumn => ({ label, kind: 'money' });
const number = (label: string): TradeColumn => ({ label, kind: 'number' });
const date = (label: string): TradeColumn => ({ label, kind: 'date' });
const profit = (...costs: string[]): TradeColumn => ({ label: 'กำไรโดยประมาณ', kind: 'formula', steps: [['+', 'value'], ...costs.map(cost => ['-', `=${cost}`] as const)] });

export const TRADE_BOARDS: readonly TradeBoard[] = [
  { id: 'property', group: 'property', label: 'นายหน้าอสังหาริมทรัพย์', about: 'ตั้งแต่รับฝากทรัพย์ นำชม จนถึงวันโอนกรรมสิทธิ์',
    stages: ['รับฝากทรัพย์', 'จัดทำและลงประกาศ', 'นำชมทรัพย์', 'เจรจาต่อรอง', 'ทำสัญญาและวางมัดจำ', 'ยื่นสินเชื่อและนัดโอน'],
    ends: { sent: 'โอนหรือส่งมอบแล้ว', paid: 'รับค่านายหน้าแล้ว' },
    columns: [money('ราคาทรัพย์'), number('อัตราค่านายหน้า (%)'), { label: 'ค่านายหน้าโดยประมาณ', kind: 'formula', steps: [['+', '=ราคาทรัพย์'], ['%', '=อัตราค่านายหน้า (%)']] }, date('วันโอนกรรมสิทธิ์')],
    sets: [
      { name: 'งานขายทรัพย์ 1 รายการ', pieces: ['ตรวจสอบโฉนดและเอกสารสิทธิ์', 'ทำสัญญาแต่งตั้งนายหน้า', 'ถ่ายภาพทรัพย์', 'ลงประกาศ', 'นำชมทรัพย์', 'ทำสัญญาจะซื้อจะขาย', 'ติดตามผลสินเชื่อ', 'จดทะเบียนโอนกรรมสิทธิ์'] },
      { name: 'งานเช่าทรัพย์ 1 รายการ', pieces: ['ถ่ายภาพทรัพย์', 'ลงประกาศ', 'นำชมทรัพย์', 'ตรวจสอบเอกสารผู้เช่า', 'ทำสัญญาเช่า', 'ตรวจรับสภาพก่อนเข้าอยู่'] },
    ],
    examples: [[0, 'บ้านเดี่ยวพร้อมสระ บางนา'], [1, 'คอนโดมิเนียม อารีย์'], [2, 'ทาวน์โฮม รามอินทรา']] },
  { id: 'contractor', group: 'property', label: 'รับเหมาก่อสร้างและงานช่าง', about: 'ตั้งแต่สำรวจหน้างาน เสนอราคา จนส่งมอบงาน',
    stages: ['สำรวจหน้างาน', 'เสนอราคา', 'เตรียมวัสดุและทีมงาน', 'ดำเนินงาน', 'เก็บรายละเอียดงาน', 'รอลูกค้าตรวจรับ'],
    ends: { sent: 'ส่งมอบงานแล้ว' },
    columns: [text('ที่ตั้งหน้างาน'), money('ค่าวัสดุ'), money('ค่าแรง'), profit('ค่าวัสดุ', 'ค่าแรง')],
    sets: [
      { name: 'งานรับเหมา 1 โครงการ', pieces: ['สำรวจและวัดพื้นที่หน้างาน', 'ถอดแบบและประมาณราคา', 'เสนอราคาและทำสัญญา', 'สั่งซื้อวัสดุ', 'งานโครงสร้าง', 'งานระบบไฟฟ้าและประปา', 'งานสีและตกแต่ง', 'เก็บรายละเอียดงาน', 'ตรวจรับงานกับลูกค้า'] },
      { name: 'งานซ่อมหรือติดตั้ง', pieces: ['นัดสำรวจหน้างาน', 'เสนอราคา', 'เตรียมอุปกรณ์', 'ดำเนินงาน', 'ทดสอบการใช้งาน', 'ถ่ายภาพผลงาน'] },
    ],
    examples: [[0, 'งานเทพื้นโกดัง'], [1, 'งานระบบไฟฟ้าร้านกาแฟ'], [2, 'งานต่อเติมครัว']] },
  { id: 'interior', group: 'property', label: 'ออกแบบตกแต่งภายใน', about: 'ตั้งแต่วัดพื้นที่ ออกแบบ จนส่งมอบงานติดตั้ง',
    stages: ['รับบรีฟและวัดพื้นที่', 'ออกแบบผังและภาพ 3D', 'รอลูกค้าอนุมัติแบบ', 'สรุปวัสดุและราคา', 'ผลิตงาน', 'ติดตั้งหน้างาน', 'เก็บรายละเอียดงาน'],
    ends: { sent: 'ส่งมอบงานแล้ว' },
    columns: [number('พื้นที่ (ตร.ม.)'), number('จำนวนรอบแก้ไข'), money('ต้นทุนผลิตและติดตั้ง'), profit('ต้นทุนผลิตและติดตั้ง')],
    sets: [{ name: 'งานตกแต่งภายใน 1 ห้อง', pieces: ['วัดพื้นที่', 'จัดทำผังพื้นที่', 'จัดทำภาพ 3D', 'แก้ไขแบบตามความเห็น', 'คัดเลือกวัสดุ', 'เสนอราคาและทำสัญญา', 'ผลิตเฟอร์นิเจอร์', 'ติดตั้ง', 'ตรวจรับงานกับลูกค้า'] }],
    examples: [[0, 'ห้องนอนคอนโดมิเนียม'], [1, 'ปรับปรุงทาวน์โฮม'], [2, 'ห้องนั่งเล่นบ้านเดี่ยว']] },

  { id: 'event', group: 'event', label: 'งานอีเวนต์และสัมมนา', about: 'ตั้งแต่รับบรีฟ จองสถานที่ จนสรุปผลหลังจัดงาน',
    stages: ['รับบรีฟ', 'เสนอแผนงานและราคา', 'ยืนยันสถานที่และทีมงาน', 'เตรียมงาน', 'ติดตั้งและซักซ้อม', 'วันจัดงาน', 'รื้อถอนและสรุปผล'],
    ends: { sent: 'เสร็จสิ้นงานแล้ว' },
    columns: [text('สถานที่จัดงาน'), number('จำนวนผู้ร่วมงาน'), money('ต้นทุนจัดงาน'), profit('ต้นทุนจัดงาน')],
    sets: [{ name: 'งานอีเวนต์ 1 โครงการ', pieces: ['สรุปบรีฟและงบประมาณ', 'สำรวจสถานที่', 'ออกแบบเวทีและภาพ 3D', 'ยืนยันผู้ให้บริการทุกราย', 'จัดทำกำหนดการวันงาน', 'ติดตั้งและทดสอบแสงเสียง', 'ซักซ้อมลำดับงาน', 'ควบคุมงานในวันจัดงาน', 'รื้อถอน', 'สรุปผลและค่าใช้จ่าย'] }],
    examples: [[0, 'งานเลี้ยงรับรองกลางแจ้ง'], [1, 'สัมมนาประจำปี'], [2, 'งานเปิดตัวสินค้า']] },
  { id: 'wedding', group: 'event', label: 'วางแผนและจัดงานแต่งงาน', about: 'ตั้งแต่รับความต้องการ วางแผน จนถึงวันจัดงาน',
    stages: ['รับความต้องการ', 'เสนอแพ็กเกจและราคา', 'ยืนยันวันและสถานที่', 'ออกแบบธีมงาน', 'ประสานงานทีมงาน', 'ซ้อมพิธีการ', 'วันจัดงาน'],
    ends: { sent: 'เสร็จสิ้นงานแล้ว' },
    columns: [text('สถานที่จัดงาน'), number('จำนวนแขก'), text('เวลาเริ่มพิธี'), money('ต้นทุนจัดงาน')],
    sets: [{ name: 'งานแต่งงาน 1 งาน', pieces: ['สรุปธีมและงบประมาณ', 'จองสถานที่', 'จองช่างภาพและวิดีโอ', 'จองช่างแต่งหน้า', 'จัดดอกไม้และฉากถ่ายภาพ', 'จัดเตรียมอาหารและเครื่องดื่ม', 'จัดทำการ์ดเชิญ', 'จัดทำลำดับพิธีการ', 'ซ้อมพิธีการ', 'ควบคุมงานในวันจัดงาน'] }],
    examples: [[0, 'งานแต่งงานในสวน'], [1, 'งานแต่งงานริมทะเล'], [2, 'พิธีหมั้นที่บ้าน']] },
  { id: 'booking', group: 'event', label: 'พิธีกร นักร้อง และช่างแต่งหน้า', about: 'ตั้งแต่สอบถามคิวงาน รับมัดจำ จนถึงวันจัดงาน',
    stages: ['สอบถามคิวงาน', 'เสนอราคา', 'ยืนยันคิวและรับมัดจำ', 'เตรียมความพร้อม', 'วันจัดงาน'],
    ends: { sent: 'เสร็จสิ้นงานแล้ว' },
    columns: [text('สถานที่'), text('เวลานัดหมาย'), money('ค่าเดินทาง')],
    sets: [{ name: 'คิวงาน 1 วัน', pieces: ['ยืนยันวันและเวลา', 'รับรายละเอียดงาน', 'กำหนดเวลาถึงสถานที่', 'เตรียมเครื่องแต่งกายและอุปกรณ์'] }],
    examples: [[0, 'พิธีกรงานเลี้ยงบริษัท'], [1, 'แต่งหน้าเจ้าสาว'], [2, 'แสดงดนตรีร้านอาหาร']] },

  { id: 'photo', group: 'media', label: 'ถ่ายภาพและวิดีโอ', about: 'ตั้งแต่ยืนยันวันถ่ายทำ ปรับแต่งภาพ จนส่งมอบไฟล์',
    stages: ['รับบรีฟ', 'ยืนยันวันถ่ายทำ', 'ถ่ายทำ', 'คัดเลือกและปรับแต่งภาพ', 'รอลูกค้าตรวจสอบ', 'แก้ไขงาน'],
    columns: [text('สถานที่ถ่ายทำ'), text('เวลานัดหมาย'), number('จำนวนภาพที่ส่งมอบ')],
    sets: [{ name: 'งานถ่ายทำ 1 วัน', pieces: ['ยืนยันวันและสถานที่', 'เตรียมอุปกรณ์', 'ถ่ายทำ', 'สำรองไฟล์', 'คัดเลือกภาพ', 'ปรับแต่งภาพ', 'ส่งให้ลูกค้าตรวจสอบ'] }],
    examples: [[0, 'ถ่ายภาพนอกสถานที่'], [1, 'ถ่ายภาพเมนูอาหาร'], [2, 'ถ่ายภาพสินค้า']] },
  { id: 'editing', group: 'media', label: 'ตัดต่อวิดีโอ', about: 'ตั้งแต่รับไฟล์ ส่งดราฟต์ จนลูกค้าอนุมัติ',
    stages: ['รับบรีฟและไฟล์', 'วางโครงเรื่อง', 'อยู่ระหว่างตัดต่อ', 'ดราฟต์ 1 รอตรวจสอบ', 'แก้ไขงาน', 'รอลูกค้าอนุมัติ'],
    columns: [text('ความยาววิดีโอ'), number('จำนวนรอบแก้ไข'), text('ลิงก์ไฟล์งาน')],
    sets: [{ name: 'วิดีโอ 1 ชิ้นงาน', pieces: ['จัดระเบียบไฟล์ภาพและเสียง', 'ตัดต่อโครงเรื่อง', 'ใส่คำบรรยายและกราฟิก', 'ปรับสีและเสียง', 'ส่งดราฟต์ 1', 'แก้ไขตามความเห็น', 'ส่งมอบไฟล์ฉบับสมบูรณ์'] }],
    examples: [[0, 'วิดีโอรีวิวร้านกาแฟ'], [1, 'มิวสิกวิดีโอ'], [2, 'วิดีโอแนะนำองค์กร']] },
  { id: 'design', group: 'media', label: 'กราฟิกและงานออกแบบ', about: 'ตั้งแต่รับบรีฟ ร่างแบบ จนส่งมอบไฟล์',
    stages: ['รับบรีฟ', 'กำหนดแนวทางออกแบบ', 'จัดทำแบบร่าง', 'รอลูกค้าตรวจสอบ', 'แก้ไขงาน', 'เตรียมไฟล์ส่งมอบ'],
    columns: [text('ขนาดหรือจำนวนชิ้นงาน'), number('จำนวนรอบแก้ไข'), text('ลิงก์ไฟล์งาน')],
    sets: [{ name: 'ออกแบบโลโก้ 1 แบรนด์', pieces: ['สรุปบรีฟแบรนด์', 'รวบรวมแนวทางอ้างอิง', 'ร่างแบบ 3 แนวทาง', 'ปรับแก้แบบที่เลือก', 'จัดทำไฟล์ทุกขนาด'] }],
    examples: [[0, 'โลโก้ร้านขนม'], [1, 'โปสเตอร์งานดนตรี'], [2, 'บรรจุภัณฑ์ร้านอาหาร']] },
  { id: 'creator', group: 'media', label: 'ผลิตคอนเทนต์และรีวิว', about: 'ตั้งแต่วางแผนเนื้อหา ถ่ายทำ จนถึงวันเผยแพร่',
    stages: ['รับบรีฟ', 'วางแผนเนื้อหา', 'รอแบรนด์อนุมัติ', 'ถ่ายทำ', 'ตัดต่อ', 'รอวันเผยแพร่'],
    ends: { sent: 'เผยแพร่แล้ว' },
    columns: [text('ช่องทางเผยแพร่'), text('ลิงก์โพสต์'), date('วันส่งรายงานผล')],
    sets: [{ name: 'งานรีวิว 1 ชิ้นงาน', pieces: ['รับสินค้าและบรีฟ', 'ส่งบทให้แบรนด์พิจารณา', 'ถ่ายทำ', 'ตัดต่อ', 'ส่งดราฟต์ให้แบรนด์อนุมัติ', 'เผยแพร่โพสต์', 'ส่งรายงานผลให้แบรนด์'] }],
    examples: [[0, 'รีวิวผลิตภัณฑ์บำรุงผิว'], [1, 'รีวิวร้านอาหาร'], [2, 'วิดีโอท่องเที่ยวทะเล']] },

  { id: 'marketing', group: 'digital', label: 'เอเจนซีและการตลาด', about: 'ตั้งแต่วางแผน ผลิตชิ้นงาน จนสรุปผล',
    stages: ['รับบรีฟ', 'วางแผนและเสนอราคา', 'ผลิตชิ้นงาน', 'รอลูกค้าอนุมัติ', 'อยู่ระหว่างเผยแพร่', 'สรุปผล'],
    columns: [text('ช่องทางสื่อ'), money('งบประมาณโฆษณา'), date('วันเริ่มแคมเปญ'), text('ผู้รับผิดชอบ')],
    sets: [
      { name: 'แคมเปญ 1 เดือน', pieces: ['กำหนดเป้าหมาย', 'วางแผนเนื้อหา', 'ออกแบบชิ้นงาน', 'ตั้งค่าโฆษณา', 'ติดตามผลรายสัปดาห์', 'จัดทำรายงานสรุปผล'] },
      { name: 'ดูแลเพจรายเดือน', pieces: ['วางแผนโพสต์ประจำเดือน', 'ผลิตภาพและวิดีโอ', 'ตั้งเวลาเผยแพร่', 'จัดทำรายงานประจำเดือน'] },
    ],
    examples: [[0, 'แคมเปญปีใหม่'], [1, 'โฆษณาร้านกาแฟ'], [2, 'สื่อโฆษณาโครงการบ้าน']] },
  { id: 'software', group: 'digital', label: 'เว็บไซต์ แอป และซอฟต์แวร์', about: 'ตั้งแต่รวบรวมความต้องการ พัฒนา จนขึ้นระบบจริง',
    stages: ['รวบรวมความต้องการ', 'เสนอราคาและทำสัญญา', 'ออกแบบ UX/UI', 'พัฒนาระบบ', 'ทดสอบระบบ', 'ลูกค้าทดสอบ (UAT)', 'ขึ้นระบบจริง'],
    columns: [text('ลิงก์โครงการ'), text('ผู้ประสานงาน'), money('ค่าดูแลระบบรายปี')],
    sets: [{ name: 'เว็บไซต์ 1 โครงการ', pieces: ['สรุปความต้องการ', 'จัดทำผังเว็บไซต์ (Sitemap)', 'ออกแบบ UX/UI', 'พัฒนาส่วนหน้า (Front-end)', 'พัฒนาส่วนหลัง (Back-end)', 'ทดสอบทุกอุปกรณ์', 'ขึ้นระบบจริง', 'อบรมการใช้งาน'] }],
    examples: [[0, 'แอปพลิเคชันสั่งอาหาร'], [1, 'ระบบจองคิวคลินิก'], [2, 'เว็บไซต์โรงแรม']] },

  { id: 'teaching', group: 'service', label: 'การสอนและฝึกอบรม', about: 'ตั้งแต่ยืนยันวันสอน เตรียมเนื้อหา จนประเมินผล',
    stages: ['สอบถามรายละเอียด', 'ยืนยันวันและค่าบริการ', 'เตรียมเนื้อหา', 'อยู่ระหว่างสอน', 'ประเมินผล'],
    ends: { sent: 'สอนครบหลักสูตรแล้ว' },
    columns: [number('จำนวนผู้เรียน'), number('จำนวนชั่วโมง'), text('สถานที่หรือลิงก์เรียน')],
    sets: [
      { name: 'อบรม 1 หลักสูตร', pieces: ['สรุปหัวข้อกับผู้จัด', 'จัดทำสไลด์และเอกสาร', 'เตรียมแบบฝึกหัด', 'บรรยาย', 'ส่งเอกสารหลังการอบรม'] },
      { name: 'คอร์ส 10 ครั้ง', pieces: Array.from({ length: 10 }, (_, index) => `ครั้งที่ ${index + 1}`) },
    ],
    examples: [[0, 'สอนภาษาอังกฤษ ม.6'], [1, 'อบรมพนักงานใหม่'], [2, 'เตรียมสอบเข้า ม.4']] },
  { id: 'consulting', group: 'service', label: 'บัญชีและที่ปรึกษา', about: 'ตั้งแต่รับเอกสาร จัดทำ จนยื่นแบบหรือออกรายงาน',
    stages: ['รับเอกสาร', 'ตรวจสอบเอกสาร', 'รอเอกสารเพิ่มเติม', 'อยู่ระหว่างจัดทำ', 'รอลูกค้าอนุมัติ', 'ยื่นแบบหรือออกรายงาน'],
    columns: [text('รอบบัญชี'), date('กำหนดยื่นแบบ'), text('ผู้ประสานงาน')],
    sets: [{ name: 'งานบัญชีรายเดือน', pieces: ['รับเอกสารจากลูกค้า', 'บันทึกบัญชี', 'กระทบยอดธนาคาร', 'จัดทำแบบภาษี', 'ส่งให้ลูกค้าตรวจสอบ', 'ยื่นแบบ', 'จัดเก็บหลักฐานการยื่นแบบ'] }],
    examples: [[0, 'บัญชีร้านอาหาร ธ.ค.'], [1, 'ปิดงบบริษัทนำเข้า'], [2, 'ที่ปรึกษาวางระบบบัญชี']] },

  { id: 'made_to_order', group: 'sales', label: 'สินค้าสั่งทำและพรีออเดอร์', about: 'ตั้งแต่รับคำสั่งซื้อ ผลิต จนจัดส่งสินค้า',
    stages: ['รับคำสั่งซื้อ', 'ยืนยันแบบและรับมัดจำ', 'อยู่ระหว่างผลิต', 'ตรวจสอบคุณภาพ', 'บรรจุสินค้า'],
    ends: { sent: 'จัดส่งแล้ว' },
    columns: [number('จำนวนชิ้น'), money('ต้นทุนสินค้า'), profit('ต้นทุนสินค้า'), text('หมายเลขพัสดุ')],
    sets: [{ name: 'คำสั่งซื้อ 1 รายการ', pieces: ['ยืนยันแบบกับลูกค้า', 'สั่งซื้อวัตถุดิบ', 'ผลิตสินค้า', 'ตรวจสอบคุณภาพ', 'บรรจุและแจ้งหมายเลขพัสดุ'] }],
    examples: [[0, 'เสื้อทีม 30 ตัว'], [1, 'คัปเค้ก 60 ชิ้น'], [2, 'แก้วเซรามิก 50 ใบ']] },
  { id: 'general', group: 'sales', label: 'โครงการทั่วไป', about: 'ตั้งแต่รับงาน ดำเนินการ จนลูกค้าตรวจรับ',
    stages: ['รับงาน', 'เสนอราคา', 'อยู่ระหว่างดำเนินการ', 'รอลูกค้าตรวจสอบ', 'แก้ไขงาน'],
    columns: [text('ผู้รับผิดชอบ'), money('ต้นทุน'), profit('ต้นทุน')],
    sets: [{ name: 'โครงการ 1 งาน', pieces: ['สรุปความต้องการ', 'เสนอราคา', 'ดำเนินงาน', 'ส่งให้ลูกค้าตรวจสอบ', 'แก้ไขตามความเห็น'] }],
    examples: [[0, 'งานลูกค้าใหม่'], [1, 'โครงการประจำเดือน'], [2, 'งานเร่งด่วนประจำสัปดาห์']] },
];
export const tradeBoard = (id: unknown): TradeBoard | undefined => TRADE_BOARDS.find(board => board.id === id);
/** What these words were before they were put in formal, professional Thai (owner, 2026-12-27: "บอร์ดทุกอาชีพใช้ภาษาทางการ"). A board put on before that is still
 *  known as ready-made, and choosing its template again renames its statuses and columns in place, with every job and value staying where it is. */
const FORMER: ReadonlyMap<string, string> = new Map([
  ['นายหน้าอสังหา', 'นายหน้าอสังหาริมทรัพย์'], ['ถ่ายรูปและลงประกาศ', 'จัดทำและลงประกาศ'], ['นัดชมทรัพย์', 'นำชมทรัพย์'], ['ต่อรองราคา', 'เจรจาต่อรอง'],
  ['วางมัดจำและทำสัญญา', 'ทำสัญญาและวางมัดจำ'], ['ยื่นกู้และนัดโอน', 'ยื่นสินเชื่อและนัดโอน'], ['โอนหรือเข้าอยู่แล้ว', 'โอนหรือส่งมอบแล้ว'],
  ['ค่านายหน้า (%)', 'อัตราค่านายหน้า (%)'], ['ค่านายหน้าที่คำนวณได้', 'ค่านายหน้าโดยประมาณ'], ['วันนัดโอน', 'วันโอนกรรมสิทธิ์'],
  ['รับเหมาและงานช่าง', 'รับเหมาก่อสร้างและงานช่าง'], ['เตรียมวัสดุและทีม', 'เตรียมวัสดุและทีมงาน'], ['กำลังทำหน้างาน', 'ดำเนินงาน'],
  ['เก็บรายละเอียด', 'เก็บรายละเอียดงาน'], ['ที่อยู่หน้างาน', 'ที่ตั้งหน้างาน'], ['แจ้งราคา', 'เสนอราคา'], ['เข้าทำงาน', 'ดำเนินงาน'],
  ['ออกแบบแปลนและ 3D', 'ออกแบบผังและภาพ 3D'], ['ลูกค้าตรวจแบบ', 'รอลูกค้าอนุมัติแบบ'], ['รอบแก้แบบ', 'จำนวนรอบแก้ไข'], ['จัดอีเวนต์', 'งานอีเวนต์และสัมมนา'],
  ['เสนอแผนและราคา', 'เสนอแผนงานและราคา'], ['จองสถานที่และทีมงาน', 'ยืนยันสถานที่และทีมงาน'], ['ติดตั้งและซ้อมคิว', 'ติดตั้งและซักซ้อม'],
  ['รื้อถอนและสรุปงาน', 'รื้อถอนและสรุปผล'], ['จบงานแล้ว', 'เสร็จสิ้นงานแล้ว'], ['จัดงานแต่งงาน', 'วางแผนและจัดงานแต่งงาน'],
  ['พูดคุยความต้องการ', 'รับความต้องการ'], ['ประสานทีมงาน', 'ประสานงานทีมงาน'], ['ซ้อมพิธี', 'ซ้อมพิธีการ'], ['วันงาน', 'วันจัดงาน'],
  ['พิธีกร นักร้อง ช่างแต่งหน้า', 'พิธีกร นักร้อง และช่างแต่งหน้า'], ['สอบถามคิว', 'สอบถามคิวงาน'], ['ยืนยันคิวและมัดจำ', 'ยืนยันคิวและรับมัดจำ'],
  ['เตรียมตัว', 'เตรียมความพร้อม'], ['เวลานัด', 'เวลานัดหมาย'], ['ยืนยันวันถ่าย', 'ยืนยันวันถ่ายทำ'], ['ถ่ายงาน', 'ถ่ายทำ'],
  ['คัดและแต่งภาพ', 'คัดเลือกและปรับแต่งภาพ'], ['รอลูกค้าตรวจ', 'รอลูกค้าตรวจสอบ'], ['สถานที่ถ่าย', 'สถานที่ถ่ายทำ'], ['จำนวนภาพที่ส่ง', 'จำนวนภาพที่ส่งมอบ'],
  ['กำลังตัดต่อ', 'อยู่ระหว่างตัดต่อ'], ['ดราฟต์ 1 รอตรวจ', 'ดราฟต์ 1 รอตรวจสอบ'], ['ความยาวคลิป', 'ความยาววิดีโอ'], ['รอบแก้ไข', 'จำนวนรอบแก้ไข'],
  ['หาแนวทาง', 'กำหนดแนวทางออกแบบ'], ['ทำแบบร่าง', 'จัดทำแบบร่าง'], ['เตรียมไฟล์ส่ง', 'เตรียมไฟล์ส่งมอบ'], ['ขนาดหรือจำนวนชิ้น', 'ขนาดหรือจำนวนชิ้นงาน'],
  ['คอนเทนต์และรีวิว', 'ผลิตคอนเทนต์และรีวิว'], ['คิดเนื้อหา', 'วางแผนเนื้อหา'], ['รอวันลงโพสต์', 'รอวันเผยแพร่'], ['ลงโพสต์แล้ว', 'เผยแพร่แล้ว'],
  ['ช่องทางที่ลง', 'ช่องทางเผยแพร่'], ['วันส่งยอดให้แบรนด์', 'วันส่งรายงานผล'], ['กำลังเผยแพร่', 'อยู่ระหว่างเผยแพร่'], ['ช่องทาง', 'ช่องทางสื่อ'],
  ['งบโฆษณา', 'งบประมาณโฆษณา'], ['แผนเนื้อหา', 'วางแผนเนื้อหา'], ['เก็บความต้องการ', 'รวบรวมความต้องการ'], ['ออกแบบหน้าจอ', 'ออกแบบ UX/UI'], ['พัฒนา', 'พัฒนาระบบ'],
  ['ทดสอบ', 'ทดสอบระบบ'], ['ลูกค้าทดลองใช้', 'ลูกค้าทดสอบ (UAT)'], ['ลิงก์งาน', 'ลิงก์โครงการ'], ['ค่าระบบรายปี', 'ค่าดูแลระบบรายปี'],
  ['สอนและอบรม', 'การสอนและฝึกอบรม'], ['ตกลงวันและราคา', 'ยืนยันวันและค่าบริการ'], ['กำลังสอน', 'อยู่ระหว่างสอน'], ['สอนครบแล้ว', 'สอนครบหลักสูตรแล้ว'],
  ['ตรวจเอกสาร', 'ตรวจสอบเอกสาร'], ['กำลังจัดทำ', 'อยู่ระหว่างจัดทำ'], ['ยื่นหรือออกรายงาน', 'ยื่นแบบหรือออกรายงาน'], ['รอบเดือน', 'รอบบัญชี'],
  ['กำหนดยื่น', 'กำหนดยื่นแบบ'], ['สั่งทำและพรีออเดอร์', 'สินค้าสั่งทำและพรีออเดอร์'], ['รับออเดอร์', 'รับคำสั่งซื้อ'],
  ['ยืนยันแบบและมัดจำ', 'ยืนยันแบบและรับมัดจำ'], ['กำลังผลิต', 'อยู่ระหว่างผลิต'], ['ตรวจสินค้า', 'ตรวจสอบคุณภาพ'], ['แพ็กสินค้า', 'บรรจุสินค้า'],
  ['เลขพัสดุ', 'หมายเลขพัสดุ'], ['ตรวจคุณภาพ', 'ตรวจสอบคุณภาพ'], ['โปรเจกต์ทั่วไป', 'โครงการทั่วไป'], ['กำลังทำ', 'อยู่ระหว่างดำเนินการ'], ['ลงมือทำ', 'ดำเนินงาน'],
]);
const nowCalled = (word: string) => FORMER.get(word) ?? word;

// ---- Which one suits this person ----

/** The words of each trade, looked for in this order: what is done (ถ่าย, ตัดต่อ) before what it is done for (งานแต่ง, คอนโด). */
const WORDS: readonly (readonly [string, RegExp])[] = [
  ['photo', /ถ่าย(ภาพ|รูป|วิดีโอ|งาน|ทำ|เมนู|สินค้า|โปรไฟล์|พรี)|ช่างภาพ|ช่างวิดีโอ|โปรดักชั่?น|photo|videograph|video production/i],
  ['editing', /ตัดต่อ|ตัดคลิป|ตัดวิดีโอ|ใส่ซับ|\bedit(ing|or)?\b|motion graphic/i],
  ['booking', /พิธีกร|นักร้อง|ร้องเพลง|นักดนตรี|วงดนตรี|ดีเจ|(ช่าง|รับ)?แต่งหน้า(?!ร้าน|เว็บ)|ทำผม|ตัดผม|นางแบบ|นายแบบ|\bmc\b|\bdj\b|make ?up/i],
  ['marketing', /ดูแลเพจ|แอดมินเพจ|ยิงแอด|เอเจนซี|แคมเปญ|การตลาด|marketing|agency|campaign|\bseo\b/i],
  ['creator', /รีวิว|ครีเอเตอร์|อินฟลู|สปอนเซอร์|ยูทูบ|คอนเทนต์|youtuber|tiktoker|content|sponsored|influencer/i],
  ['interior', /ตกแต่งภายใน|ตกแต่งบ้าน|ตกแต่งร้าน|สถาปนิก|บิวท์?อิน|บิ้วอิน|interior|architect/i],
  ['wedding', /งานแต่ง(?!ภาพ|รูป|หน้า|บ้าน|สวน)|แต่งงาน|วิวาห์|บ่าวสาว|เวดดิ้ง|wedding/i],
  ['event', /อีเว้?น[ตท]์|ออร์?แก|ออแก|จัดงาน|จัดบูธ|สัมมนา|เปิดตัวสินค้า|งานเลี้ยง|คอนเสิร์ต|นิทรรศการ|\bevents?\b|organi[sz]er/i],
  ['contractor', /รับเหมา|ก่อสร้าง|ต่อเติม|รีโนเวท|ช่างไฟ|เดินไฟ|ประปา|ช่างแอร์|ล้างแอร์|ช่างซ่อม|ซ่อม(บ้าน|หลังคา|แอร์|ท่อ)|ทาสี|construction|contractor|renovat/i],
  ['property', /อสังหา|นายหน้า(?!ประกัน)|(ขาย|เช่า|ฝาก)(บ้าน|คอนโด|ที่ดิน|ห้อง)|ฝากขาย|ฝากเช่า|ปล่อยเช่า|คอนโด|ที่ดิน|ทาวน์(เฮาส์|โฮม)|บ้านเดี่ยว|real ?estate|property|realtor/i],
  ['software', /เว็บ|แอป|แอพ|โปรแกรม|ซอฟต์แวร์|ระบบหลังบ้าน|โค้ด|แชตบอต|\b(web(site)?|app|software|developer|programmer|dev|api|ui|ux|digital product)\b/i],
  ['design', /ออกแบบ|กราฟิก|โลโก้|โปสเตอร์|แบนเนอร์|วาดภาพ|วาดรูป|ภาพประกอบ|design|logo|illustrat/i],
  ['marketing', /โฆษณา|\bads?\b/i],
  ['teaching', /สอน|ติว|อบรม|โค้ช|บรรยาย|วิทยากร|คอร์ส|เวิร์กช[อ็]อ?ป|^ครู|tutor|coach|training|workshop|course/i],
  ['consulting', /บัญชี|ภาษี|ที่ปรึกษา|กฎหมาย|ทนาย|account|audit|consult/i],
  ['made_to_order', /พรีออเดอร์|สั่งทำ|ออเดอร์|ขายของ|ขายสินค้า|ค้าขาย|ร้านค้า|แม่ค้า|พ่อค้า|เค้ก|ของชำร่วย|สกรีนเสื้อ|เสื้อสกรีน|งานฝีมือ|pre-?order|handmade/i],
];
/** The trade a few words speak of, if any. */
export const tradeOfWords = (typed: unknown): TradeBoard | undefined => tradeBoard(WORDS.find(([, says]) => says.test(String(typed ?? '')))?.[0]);
/** The boards for each answer at sign-up, the nearest first. */
const SIGNUP: Record<Exclude<OccupationId, 'other'>, readonly string[]> = {
  content_creator: ['creator'], video_graphic: ['editing', 'design'], developer_digital: ['software'], marketing: ['marketing'], photo_video: ['photo'], teacher_coach: ['teaching'],
  trade_owner: ['made_to_order'], accounting: ['consulting'], real_estate: ['property'], event: ['event', 'wedding'], construction: ['contractor', 'interior'],
};
/** What says so, in the order it is believed: what they told us they do, what they answered at sign-up, what their jobs are called. */
export type TradeReason = 'about' | 'signup' | 'jobs';
export interface TradeMatch { board: TradeBoard; from: TradeReason }

/** The boards that suit this person, the nearest first; none when nothing says what they do. */
export function tradesFor(settings: Pick<AppSettings, 'workAbout' | 'onboarding'> | null | undefined, jobs: readonly Pick<Job, 'name' | 'type'>[] = []): TradeMatch[] {
  const points = new Map<string, Partial<Record<TradeReason, number>>>();
  const give = (id: string | undefined, from: TradeReason, by: number) => { if (id) points.set(id, { ...points.get(id), [from]: (points.get(id)?.[from] ?? 0) + by }); };
  give(tradeOfWords(workAboutOf(settings))?.id, 'about', 12);
  const signup = settings?.onboarding;
  give(tradeOfWords(signup?.occupation_other)?.id, 'signup', 6);
  give(tradeOfWords(signup?.work_type_other)?.id, 'signup', 4);
  for (const occupation of signup?.occupations ?? []) (SIGNUP[occupation as keyof typeof SIGNUP] ?? []).forEach((id, at) => give(id, 'signup', 4 - at));
  // What they really do outweighs an answer once a few jobs say the same.
  const seen = new Map<string, number>();
  for (const job of jobs) { const id = (tradeOfWords(job.name) ?? tradeOfWords(job.type))?.id; if (id) seen.set(id, (seen.get(id) ?? 0) + 1); }
  for (const [id, count] of seen) give(id, 'jobs', Math.min(count, 5) * 1.5);
  const sum = (by: Partial<Record<TradeReason, number>>) => (by.about ?? 0) + (by.signup ?? 0) + (by.jobs ?? 0);
  return TRADE_BOARDS.filter(board => points.has(board.id)).map(board => ({ board, by: points.get(board.id)! })).sort((one, other) => sum(other.by) - sum(one.by))
    .map(({ board, by }) => ({ board, from: (['about', 'signup', 'jobs'] as const).reduce((best, from) => ((by[from] ?? 0) > (by[best] ?? 0) ? from : best)) }));
}

// ---- Putting one on ----

type BoardKeys = 'workStages' | 'stageOrder' | 'stageNames' | 'workAbout' | 'workTemplates' | 'jobColumns' | 'tradeBoards';
type TradeSettings = Pick<AppSettings, BoardKeys>;
/** The words of a board in the person's language (i18n/tr.ts); the Thai as it is when nothing is given. */
export type Say = (thai: string) => string;
const asIs: Say = thai => thai;
const same = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

/** What is on the account from another ready-made board and used by nothing: what a person who tries a second one would have to clear by hand. */
export function unusedReady(settings: TradeSettings | null | undefined, board: TradeBoard, jobs: readonly Job[], say: Say = asIs): { stages: WorkStage[]; columns: JobColumn[]; sets: WorkTemplate[] } {
  const before = (settings?.tradeBoards ?? []).flatMap(id => (id === board.id ? [] : tradeBoard(id) ?? [])), has = (list: readonly string[], label: string) => list.some(word => same(say(word), label) || same(word, label) || same(word, nowCalled(label)));
  const used = new Set(jobs.flatMap(job => [job.workStage, ...(job.parts ?? []).flatMap(part => [part.stage, ...Object.keys(part.sentAt ?? {})])]));
  const stages = workStagesOf(settings).filter(stage => !used.has(stage.id) && !stage.charge && has(before.flatMap(one => one.stages), stage.label) && !has(board.stages, stage.label));
  const all = jobColumnsOf(settings), words = board.columns.map(column => column.label);
  const idle = all.filter(column => has(before.flatMap(one => one.columns.map(item => item.label)), column.label) && !has(words, column.label) && (column.kind === 'formula' || !jobs.some(job => fieldOf(job, column) !== null)));
  // A column a kept formula counts with stays.
  const columns = idle.filter(column => !all.some(other => !idle.includes(other) && other.formula?.some(step => step.of === column.id)));
  const sets = workTemplatesOf(settings).filter(item => before.some(one => one.sets.some(set => same(say(set.name), item.name) && set.pieces.length === item.pieces.length && set.pieces.every((piece, at) => same(say(piece), item.pieces[at])))) && !has(board.sets.map(set => set.name), item.name));
  return { stages, columns, sets };
}

export interface TradePatch {
  patch: TradeSettings;
  /** The same keys as they were, for เลิกทำ. */
  before: TradeSettings;
  added: { stages: number; columns: number; sets: number };
  /** Names that did not fit: a list is full. */
  left: string[];
}
/** `leave`: what the person took out of it first, by its Thai words. `clear`: unusedReady() goes too. */
export function putTradeBoard(settings: TradeSettings | null | undefined, board: TradeBoard, { leave = [], clear = false, jobs = [], say = asIs, random = Math.random }: { leave?: readonly string[]; clear?: boolean; jobs?: readonly Job[]; say?: Say; random?: () => number } = {}): TradePatch {
  const keep = (word: string) => !leave.includes(word), gone = clear ? unusedReady(settings, board, jobs, say) : { stages: [], columns: [], sets: [] };
  const was: TradeSettings = settings ?? {};
  // Its former words become today's, unless that name is already on the board.
  const chosen = (was.tradeBoards ?? []).flatMap(id => tradeBoard(id) ?? []).flatMap(one => [...one.stages, ...one.columns.map(column => column.label)]);
  const own0 = new Set([...board.stages, ...board.columns.map(column => column.label)].filter(word => keep(word) && chosen.includes(word)));
  const renamed = <T extends { label: string }>(list: readonly T[]): T[] => list.map(item => {
    const next = nowCalled(item.label);
    return next !== item.label && own0.has(next) && !list.some(other => same(other.label, next)) ? { ...item, label: next } : item;
  });
  const oldStages = workStagesOf(was), oldColumns = jobColumnsOf(was), newStages = renamed(oldStages), newColumns = renamed(oldColumns);
  const renames: TradeSettings = { ...(newStages.some((item, at) => item !== oldStages[at]) ? { workStages: newStages } : {}), ...(newColumns.some((item, at) => item !== oldColumns[at]) ? { jobColumns: newColumns } : {}) };
  const had: TradeSettings = { ...was, ...renames };
  const start = { ...had, ...(gone.stages.length ? { workStages: workStagesOf(had).filter(stage => !gone.stages.some(item => item.id === stage.id)) } : {}), ...(gone.sets.length ? { workTemplates: workTemplatesOf(had).filter(set => !gone.sets.some(item => item.id === set.id)) } : {}) };
  const about = workAboutOf(had), ready = (word: string, of: readonly string[]) => of.some(item => same(item, word) || same(say(item), word) || same(item, nowCalled(word)));
  // What they said they do in their own words stays; a set of their own with the same name too.
  const mine = !about || ready(about, TRADE_BOARDS.map(one => one.label));
  const own = workTemplatesOf(start), sets = board.sets.filter(set => keep(set.name) && !own.some(item => same(item.name, say(set.name))));
  const made = setUpBoard(start, { ...(mine ? { about: say(board.label) } : {}), stages: board.stages.filter(keep).map(say), templates: sets.map(set => ({ name: say(set.name), pieces: set.pieces.map(say) })) }, random);

  const left = [...made.left], held = jobColumnsOf(had).filter(column => !gone.columns.some(item => item.id === column.id));
  let columns = held;
  for (const column of board.columns) {
    const label = say(column.label);
    if (!keep(column.label) || nameTaken(columns, label)) continue;
    let next: JobColumn[] | null;
    if (column.kind !== 'formula') next = withColumn(columns, label, column.kind, random);
    else {
      const steps = column.steps.map(([op, of]) => ({ op, of: of.startsWith('=') ? columns.find(item => same(item.label, say(of.slice(1))) && (item.kind === 'money' || item.kind === 'number'))?.id : of }));
      // Left out with the column it counts with.
      if (steps.some(step => !step.of)) continue;
      next = withFormula(columns, label, steps as { op: FormulaOp; of: string }[], 'money', random);
    }
    if (next) columns = next; else left.push(label);
  }

  // A trade's word for the board's own two groups, unless the person gave them one.
  const names = { ...had.stageNames };
  for (const key of ['sent', 'paid'] as const) {
    const now = names[key], words = TRADE_BOARDS.flatMap(one => one.ends?.[key] ?? []);
    if (now && !ready(now, words)) continue;
    const word = board.ends?.[key];
    if (word) names[key] = say(word); else delete names[key];
  }
  const patch: TradeSettings = { ...renames, ...made.patch, ...(columns !== held || gone.columns.length ? { jobColumns: columns } : {}), ...(gone.sets.length && !made.patch.workTemplates ? { workTemplates: made.templates } : {}),
    ...(JSON.stringify(names) !== JSON.stringify(had.stageNames ?? {}) ? { stageNames: names } : {}),
    // Which were chosen, the last one last: the admin counts them by trade, never what is on them.
    tradeBoards: [...(had.tradeBoards ?? []).filter(id => id !== board.id), board.id].slice(-TRADE_BOARDS.length) };
  return { patch, before: Object.fromEntries((Object.keys(patch) as BoardKeys[]).map(key => [key, was[key]])) as TradeSettings,
    added: { stages: made.added.length, columns: columns.length - held.length, sets: made.templates.length - own.length }, left };
}
/** What the board's own two groups will be called under it. */
export const endsUnder = (board: TradeBoard, say: Say = asIs) => ({ sent: say(board.ends?.sent ?? SENT_LABEL), paid: say(board.ends?.paid ?? PAID_LABEL) });

// ---- What the admin sees: which boards suit the accounts, and which are used ----

export interface TradeBoardUse { id: string; /** Accounts it is recommended to first. */ suits: number; /** Accounts that put it on. */ chosen: number; /** Those of them with a job recorded. */ working: number }
export function tradeBoardUse(accounts: readonly { settings: unknown; jobs: number }[]): { boards: TradeBoardUse[]; chosen: number; ownBoard: number; unknown: number } {
  const all = accounts.map(({ settings, jobs }) => {
    const kept = (settings && typeof settings === 'object' ? settings : {}) as AppSettings;
    const picked = (Array.isArray(kept.tradeBoards) ? kept.tradeBoards : []).filter(id => tradeBoard(id));
    return { picked, jobs, suits: picked.at(-1) ?? tradesFor(kept)[0]?.board.id, own: !picked.length && workStagesOf(kept).length > 0 };
  });
  return {
    boards: TRADE_BOARDS.map(({ id }) => ({ id, suits: all.filter(one => one.suits === id).length, chosen: all.filter(one => one.picked.includes(id)).length, working: all.filter(one => one.picked.includes(id) && one.jobs > 0).length })),
    chosen: all.filter(one => one.picked.length).length, ownBoard: all.filter(one => one.own).length, unknown: all.filter(one => !one.suits).length,
  };
}
