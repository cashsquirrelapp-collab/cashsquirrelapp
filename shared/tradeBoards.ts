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
  { id: 'property', label: 'อสังหาและงานช่าง' },
  { id: 'event', label: 'จัดงานและอีเวนต์' },
  { id: 'media', label: 'ภาพ วิดีโอ และงานออกแบบ' },
  { id: 'digital', label: 'การตลาดและดิจิทัล' },
  { id: 'service', label: 'สอนและให้คำปรึกษา' },
  { id: 'sales', label: 'ขายและงานอื่นๆ' },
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
  { id: 'property', group: 'property', label: 'นายหน้าอสังหา', about: 'ตั้งแต่รับฝากทรัพย์ นัดชม จนถึงวันโอน',
    stages: ['รับฝากทรัพย์', 'ถ่ายรูปและลงประกาศ', 'นัดชมทรัพย์', 'ต่อรองราคา', 'วางมัดจำและทำสัญญา', 'ยื่นกู้และนัดโอน'],
    ends: { sent: 'โอนหรือเข้าอยู่แล้ว', paid: 'รับค่านายหน้าแล้ว' },
    columns: [money('ราคาทรัพย์'), number('ค่านายหน้า (%)'), { label: 'ค่านายหน้าที่คำนวณได้', kind: 'formula', steps: [['+', '=ราคาทรัพย์'], ['%', '=ค่านายหน้า (%)']] }, date('วันนัดโอน')],
    sets: [
      { name: 'ขายทรัพย์ 1 รายการ', pieces: ['ตรวจโฉนดและเอกสารเจ้าของ', 'ทำสัญญาแต่งตั้งนายหน้า', 'ถ่ายรูปทรัพย์', 'ลงประกาศ', 'นัดชมทรัพย์', 'ทำสัญญาจะซื้อจะขาย', 'ติดตามผลสินเชื่อ', 'นัดโอนที่สำนักงานที่ดิน'] },
      { name: 'ปล่อยเช่า 1 รายการ', pieces: ['ถ่ายรูปทรัพย์', 'ลงประกาศ', 'นัดชมทรัพย์', 'ตรวจเอกสารผู้เช่า', 'ทำสัญญาเช่า', 'ตรวจสภาพก่อนเข้าอยู่'] },
    ],
    examples: [[0, 'บ้านเดี่ยว บางนา'], [2, 'คอนโด อารีย์'], [4, 'คอนโดวิวทะเล ศรีราชา']] },
  { id: 'contractor', group: 'property', label: 'รับเหมาและงานช่าง', about: 'ตั้งแต่สำรวจหน้างาน เสนอราคา จนส่งมอบงาน',
    stages: ['สำรวจหน้างาน', 'เสนอราคา', 'เตรียมวัสดุและทีม', 'กำลังทำหน้างาน', 'เก็บรายละเอียด', 'รอลูกค้าตรวจรับ'],
    ends: { sent: 'ส่งมอบงานแล้ว' },
    columns: [text('ที่อยู่หน้างาน'), money('ค่าวัสดุ'), money('ค่าแรง'), profit('ค่าวัสดุ', 'ค่าแรง')],
    sets: [
      { name: 'งานรับเหมา 1 หน้างาน', pieces: ['วัดพื้นที่และถ่ายรูปหน้างาน', 'ถอดแบบและคิดวัสดุ', 'เสนอราคาและทำสัญญา', 'สั่งวัสดุ', 'งานโครงสร้าง', 'งานระบบไฟและน้ำ', 'งานสีและตกแต่ง', 'เก็บรายละเอียด', 'ตรวจรับกับลูกค้า'] },
      { name: 'งานซ่อมหรือติดตั้ง', pieces: ['นัดเข้าดูหน้างาน', 'แจ้งราคา', 'เตรียมอุปกรณ์', 'เข้าทำงาน', 'ทดสอบการใช้งาน', 'ถ่ายรูปหลังทำ'] },
    ],
    examples: [[0, 'ทำถนนเข้ารีสอร์ต'], [2, 'เดินไฟร้านกาแฟ'], [3, 'ต่อเติมครัวหลังบ้าน']] },
  { id: 'interior', group: 'property', label: 'ออกแบบตกแต่งภายใน', about: 'ตั้งแต่วัดพื้นที่ ออกแบบ จนติดตั้งเสร็จ',
    stages: ['รับบรีฟและวัดพื้นที่', 'ออกแบบแปลนและ 3D', 'ลูกค้าตรวจแบบ', 'สรุปวัสดุและราคา', 'ผลิตงาน', 'ติดตั้งหน้างาน', 'เก็บรายละเอียด'],
    ends: { sent: 'ส่งมอบงานแล้ว' },
    columns: [number('พื้นที่ (ตร.ม.)'), number('รอบแก้แบบ'), money('ต้นทุนผลิตและติดตั้ง'), profit('ต้นทุนผลิตและติดตั้ง')],
    sets: [{ name: 'ตกแต่งภายใน 1 ห้อง', pieces: ['วัดพื้นที่', 'วางแปลน', 'ทำภาพ 3D', 'แก้แบบตามความเห็น', 'เลือกวัสดุ', 'เสนอราคาและทำสัญญา', 'ผลิตเฟอร์นิเจอร์', 'ติดตั้ง', 'ตรวจรับกับลูกค้า'] }],
    examples: [[0, 'ห้องนอนคอนโด 35 ตร.ม.'], [1, 'สตูดิโอเพลงที่บ้าน'], [4, 'ห้องทำงานริมหน้าต่าง']] },

  { id: 'event', group: 'event', label: 'จัดอีเวนต์', about: 'ตั้งแต่รับบรีฟ จองสถานที่ จนจบวันงาน',
    stages: ['รับบรีฟ', 'เสนอแผนและราคา', 'จองสถานที่และทีมงาน', 'เตรียมงาน', 'ติดตั้งและซ้อมคิว', 'วันจัดงาน', 'รื้อถอนและสรุปงาน'],
    ends: { sent: 'จบงานแล้ว' },
    columns: [text('สถานที่จัดงาน'), number('จำนวนผู้ร่วมงาน'), money('ต้นทุนจัดงาน'), profit('ต้นทุนจัดงาน')],
    sets: [{ name: 'อีเวนต์ 1 งาน', pieces: ['สรุปบรีฟและงบประมาณ', 'สำรวจสถานที่', 'ออกแบบเวทีและภาพ 3D', 'ยืนยันผู้ให้บริการทุกราย', 'ทำลำดับงานในวันจริง', 'ติดตั้งและทดสอบแสงเสียง', 'ซ้อมคิว', 'ดูแลวันงาน', 'รื้อถอน', 'สรุปงานและค่าใช้จ่าย'] }],
    examples: [[0, 'งานเลี้ยงริมชายหาด'], [2, 'งานเปิดตัวสินค้า'], [3, 'สัมมนาประจำปี']] },
  { id: 'wedding', group: 'event', label: 'จัดงานแต่งงาน', about: 'ตั้งแต่พูดคุยความต้องการจนถึงวันแต่งงาน',
    stages: ['พูดคุยความต้องการ', 'เสนอแพ็กเกจและราคา', 'ยืนยันวันและสถานที่', 'ออกแบบธีมงาน', 'ประสานทีมงาน', 'ซ้อมพิธี', 'วันงาน'],
    ends: { sent: 'จบงานแล้ว' },
    columns: [text('สถานที่จัดงาน'), number('จำนวนแขก'), text('เวลาเริ่มพิธี'), money('ต้นทุนจัดงาน')],
    sets: [{ name: 'งานแต่ง 1 คู่', pieces: ['สรุปธีมและงบประมาณ', 'จองสถานที่', 'จองช่างภาพและวิดีโอ', 'จองช่างแต่งหน้า', 'ดอกไม้และฉากถ่ายรูป', 'อาหารและเครื่องดื่ม', 'การ์ดเชิญ', 'ทำลำดับพิธี', 'ซ้อมพิธี', 'ดูแลวันงาน'] }],
    examples: [[1, 'งานแต่งในสวน'], [3, 'งานแต่งริมทะเล'], [4, 'งานหมั้นที่บ้าน']] },
  { id: 'booking', group: 'event', label: 'พิธีกร นักร้อง ช่างแต่งหน้า', about: 'ตั้งแต่สอบถามคิว รับมัดจำ จนถึงวันงาน',
    stages: ['สอบถามคิว', 'เสนอราคา', 'ยืนยันคิวและมัดจำ', 'เตรียมตัว', 'วันงาน'],
    ends: { sent: 'จบงานแล้ว' },
    columns: [text('สถานที่'), text('เวลานัด'), money('ค่าเดินทาง')],
    sets: [{ name: 'คิวงาน 1 วัน', pieces: ['ยืนยันวันและเวลา', 'รับรายละเอียดงาน', 'นัดเวลาถึงสถานที่', 'เตรียมชุดและอุปกรณ์'] }],
    examples: [[0, 'พิธีกรงานริมน้ำ'], [2, 'แต่งหน้าถ่ายแฟชั่น'], [3, 'ร้องเพลงบาร์ริมหาด']] },

  { id: 'photo', group: 'media', label: 'ถ่ายภาพและวิดีโอ', about: 'ตั้งแต่นัดวันถ่าย แต่งภาพ จนส่งไฟล์',
    stages: ['รับบรีฟ', 'ยืนยันวันถ่าย', 'ถ่ายงาน', 'คัดและแต่งภาพ', 'รอลูกค้าตรวจ', 'แก้ไขงาน'],
    columns: [text('สถานที่ถ่าย'), text('เวลานัด'), number('จำนวนภาพที่ส่ง')],
    sets: [{ name: 'งานถ่าย 1 วัน', pieces: ['ยืนยันวันและสถานที่', 'เตรียมอุปกรณ์', 'ถ่ายงาน', 'สำรองไฟล์', 'คัดภาพ', 'แต่งภาพ', 'ส่งให้ลูกค้าตรวจ'] }],
    examples: [[1, 'ถ่ายรูปรับปริญญา'], [3, 'ถ่ายเมนูร้านอาหาร'], [4, 'ถ่ายภาพสินค้า']] },
  { id: 'editing', group: 'media', label: 'ตัดต่อวิดีโอ', about: 'ตั้งแต่รับไฟล์ ส่งดราฟต์ จนลูกค้าอนุมัติ',
    stages: ['รับบรีฟและไฟล์', 'วางโครงเรื่อง', 'กำลังตัดต่อ', 'ดราฟต์ 1 รอตรวจ', 'แก้ไขงาน', 'รอลูกค้าอนุมัติ'],
    columns: [text('ความยาวคลิป'), number('รอบแก้ไข'), text('ลิงก์ไฟล์งาน')],
    sets: [{ name: 'คลิป 1 ตัว', pieces: ['จัดไฟล์ภาพและเสียง', 'ตัดโครงเรื่อง', 'ใส่คำบรรยายและกราฟิก', 'ปรับสีและเสียง', 'ส่งดราฟต์ 1', 'แก้ตามความเห็น', 'ส่งไฟล์จริง'] }],
    examples: [[0, 'คลิปรีวิวร้านกาแฟ'], [2, 'วิดีโอแนะนำองค์กร'], [3, 'คลิปท่องเที่ยว 10 ตัว']] },
  { id: 'design', group: 'media', label: 'กราฟิกและงานออกแบบ', about: 'ตั้งแต่รับบรีฟ ร่างแบบ จนส่งไฟล์จริง',
    stages: ['รับบรีฟ', 'หาแนวทาง', 'ทำแบบร่าง', 'รอลูกค้าตรวจ', 'แก้ไขงาน', 'เตรียมไฟล์ส่ง'],
    columns: [text('ขนาดหรือจำนวนชิ้น'), number('รอบแก้ไข'), text('ลิงก์ไฟล์งาน')],
    sets: [{ name: 'โลโก้ 1 แบรนด์', pieces: ['สรุปบรีฟแบรนด์', 'หาแนวทางอ้างอิง', 'ร่างแบบ 3 แนวทาง', 'แก้แบบที่เลือก', 'จัดทำไฟล์ทุกขนาด'] }],
    examples: [[0, 'โปสเตอร์งานดนตรี'], [2, 'โลโก้ร้านขนม'], [3, 'แพ็กเกจช่อดอกไม้']] },
  { id: 'creator', group: 'media', label: 'คอนเทนต์และรีวิว', about: 'ตั้งแต่คิดเนื้อหา ถ่ายทำ จนถึงวันลงโพสต์',
    stages: ['รับบรีฟ', 'คิดเนื้อหา', 'รอแบรนด์อนุมัติ', 'ถ่ายทำ', 'ตัดต่อ', 'รอวันลงโพสต์'],
    ends: { sent: 'ลงโพสต์แล้ว' },
    columns: [text('ช่องทางที่ลง'), text('ลิงก์โพสต์'), date('วันส่งยอดให้แบรนด์')],
    sets: [{ name: 'โพสต์รีวิว 1 ชิ้น', pieces: ['รับสินค้าและบรีฟ', 'ส่งบทให้แบรนด์', 'ถ่ายทำ', 'ตัดต่อ', 'ส่งดราฟต์ให้แบรนด์', 'ลงโพสต์', 'ส่งยอดให้แบรนด์'] }],
    examples: [[0, 'รีวิวสกินแคร์'], [2, 'คลิปพาเที่ยวทะเล'], [4, 'รีวิวคาเฟ่ใหม่']] },

  { id: 'marketing', group: 'digital', label: 'เอเจนซีและการตลาด', about: 'ตั้งแต่วางแผน ผลิตชิ้นงาน จนสรุปผล',
    stages: ['รับบรีฟ', 'วางแผนและเสนอราคา', 'ผลิตชิ้นงาน', 'รอลูกค้าอนุมัติ', 'กำลังเผยแพร่', 'สรุปผล'],
    columns: [text('ช่องทาง'), money('งบโฆษณา'), date('วันเริ่มแคมเปญ'), text('ผู้รับผิดชอบ')],
    sets: [
      { name: 'แคมเปญ 1 เดือน', pieces: ['สรุปเป้าหมาย', 'แผนเนื้อหา', 'ออกแบบชิ้นงาน', 'ตั้งค่าโฆษณา', 'ติดตามผลรายสัปดาห์', 'รายงานสรุป'] },
      { name: 'ดูแลเพจรายเดือน', pieces: ['แผนโพสต์ทั้งเดือน', 'ผลิตภาพและวิดีโอ', 'ตั้งเวลาโพสต์', 'รายงานประจำเดือน'] },
    ],
    examples: [[1, 'แคมเปญปีใหม่'], [2, 'ดูแลเพจร้านอาหาร'], [4, 'โฆษณาสายการบิน']] },
  { id: 'software', group: 'digital', label: 'เว็บไซต์ แอป และซอฟต์แวร์', about: 'ตั้งแต่เก็บความต้องการ พัฒนา จนขึ้นระบบจริง',
    stages: ['เก็บความต้องการ', 'เสนอราคาและทำสัญญา', 'ออกแบบหน้าจอ', 'พัฒนา', 'ทดสอบ', 'ลูกค้าทดลองใช้', 'ขึ้นระบบจริง'],
    columns: [text('ลิงก์งาน'), text('ผู้ประสานงาน'), money('ค่าระบบรายปี')],
    sets: [{ name: 'เว็บไซต์ 1 โครงการ', pieces: ['สรุปความต้องการ', 'ผังหน้าเว็บ', 'ออกแบบหน้าจอ', 'พัฒนาหน้าเว็บ', 'พัฒนาระบบหลังบ้าน', 'ทดสอบทุกอุปกรณ์', 'ขึ้นระบบจริง', 'สอนการใช้งาน'] }],
    examples: [[0, 'ระบบจองคิวคลินิก'], [2, 'เว็บไซต์โรงแรม'], [3, 'แอปสั่งอาหาร']] },

  { id: 'teaching', group: 'service', label: 'สอนและอบรม', about: 'ตั้งแต่ตกลงวันสอน เตรียมเนื้อหา จนประเมินผล',
    stages: ['สอบถามรายละเอียด', 'ตกลงวันและราคา', 'เตรียมเนื้อหา', 'กำลังสอน', 'ประเมินผล'],
    ends: { sent: 'สอนครบแล้ว' },
    columns: [number('จำนวนผู้เรียน'), number('จำนวนชั่วโมง'), text('สถานที่หรือลิงก์เรียน')],
    sets: [
      { name: 'อบรม 1 หลักสูตร', pieces: ['สรุปหัวข้อกับผู้จัด', 'ทำสไลด์และเอกสาร', 'เตรียมแบบฝึกหัด', 'สอน', 'ส่งเอกสารหลังเรียน'] },
      { name: 'คอร์ส 10 ครั้ง', pieces: Array.from({ length: 10 }, (_, index) => `ครั้งที่ ${index + 1}`) },
    ],
    examples: [[0, 'อบรมพนักงานใหม่'], [2, 'คอร์สถ่ายรูป 10 ครั้ง'], [3, 'สอนภาษาอังกฤษ ม.6']] },
  { id: 'consulting', group: 'service', label: 'บัญชีและที่ปรึกษา', about: 'ตั้งแต่รับเอกสาร จัดทำ จนยื่นหรือออกรายงาน',
    stages: ['รับเอกสาร', 'ตรวจเอกสาร', 'รอเอกสารเพิ่มเติม', 'กำลังจัดทำ', 'รอลูกค้าอนุมัติ', 'ยื่นหรือออกรายงาน'],
    columns: [text('รอบเดือน'), date('กำหนดยื่น'), text('ผู้ประสานงาน')],
    sets: [{ name: 'งานบัญชีรายเดือน', pieces: ['รับเอกสารจากลูกค้า', 'บันทึกบัญชี', 'กระทบยอดธนาคาร', 'จัดทำแบบภาษี', 'ส่งให้ลูกค้าตรวจ', 'ยื่นแบบ', 'เก็บหลักฐานการยื่น'] }],
    examples: [[0, 'บัญชีร้านอาหาร ธ.ค.'], [2, 'ปิดงบบริษัทนำเข้า'], [3, 'ปรึกษาวางระบบบัญชี']] },

  { id: 'made_to_order', group: 'sales', label: 'สั่งทำและพรีออเดอร์', about: 'ตั้งแต่รับออเดอร์ ผลิต จนแพ็กสินค้า',
    stages: ['รับออเดอร์', 'ยืนยันแบบและมัดจำ', 'กำลังผลิต', 'ตรวจสินค้า', 'แพ็กสินค้า'],
    ends: { sent: 'จัดส่งแล้ว' },
    columns: [number('จำนวนชิ้น'), money('ต้นทุนสินค้า'), profit('ต้นทุนสินค้า'), text('เลขพัสดุ')],
    sets: [{ name: 'ออเดอร์ 1 รายการ', pieces: ['ยืนยันแบบกับลูกค้า', 'สั่งวัตถุดิบ', 'ผลิต', 'ตรวจคุณภาพ', 'แพ็กและแจ้งเลขพัสดุ'] }],
    examples: [[0, 'แก้วเซรามิก 50 ใบ'], [2, 'เสื้อทีม 30 ตัว'], [3, 'ช่อดอกไม้ 100 ช่อ']] },
  { id: 'general', group: 'sales', label: 'โปรเจกต์ทั่วไป', about: 'ตั้งแต่รับงาน ลงมือทำ จนลูกค้าตรวจผ่าน',
    stages: ['รับงาน', 'เสนอราคา', 'กำลังทำ', 'รอลูกค้าตรวจ', 'แก้ไขงาน'],
    columns: [text('ผู้รับผิดชอบ'), money('ต้นทุน'), profit('ต้นทุน')],
    sets: [{ name: 'โปรเจกต์ 1 งาน', pieces: ['สรุปความต้องการ', 'เสนอราคา', 'ลงมือทำ', 'ส่งให้ลูกค้าตรวจ', 'แก้ตามความเห็น'] }],
    examples: [[0, 'งานลูกค้าใหม่'], [2, 'โปรเจกต์ประจำเดือน'], [3, 'งานด่วนสัปดาห์นี้']] },
];
export const tradeBoard = (id: unknown): TradeBoard | undefined => TRADE_BOARDS.find(board => board.id === id);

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
  const before = (settings?.tradeBoards ?? []).flatMap(id => (id === board.id ? [] : tradeBoard(id) ?? [])), has = (list: readonly string[], label: string) => list.some(word => same(say(word), label) || same(word, label));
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
  const had: TradeSettings = settings ?? {};
  const start = { ...had, ...(gone.stages.length ? { workStages: workStagesOf(had).filter(stage => !gone.stages.some(item => item.id === stage.id)) } : {}), ...(gone.sets.length ? { workTemplates: workTemplatesOf(had).filter(set => !gone.sets.some(item => item.id === set.id)) } : {}) };
  const about = workAboutOf(had), ready = (word: string, of: readonly string[]) => of.some(item => same(item, word) || same(say(item), word));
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
  const patch: TradeSettings = { ...made.patch, ...(columns !== held || gone.columns.length ? { jobColumns: columns } : {}), ...(gone.sets.length && !made.patch.workTemplates ? { workTemplates: made.templates } : {}),
    ...(JSON.stringify(names) !== JSON.stringify(had.stageNames ?? {}) ? { stageNames: names } : {}),
    // Which were chosen, the last one last: the admin counts them by trade, never what is on them.
    tradeBoards: [...(had.tradeBoards ?? []).filter(id => id !== board.id), board.id].slice(-TRADE_BOARDS.length) };
  return { patch, before: Object.fromEntries((Object.keys(patch) as BoardKeys[]).map(key => [key, had[key]])) as TradeSettings,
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
