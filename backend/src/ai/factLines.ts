import type { AssistantCard } from './types.js';

// A ใบ 50 ทวิ read from a file, answered as a sentence then one line per fact (owner, 2026-12-06, asked twice: "การตอบยังเป็น
// ก้อนอยู่ ... แบ่งแยกประเภทให้ดีๆ ... อ่านง่ายเข้าใจง่าย"). The prompt asks for this layout; when the answer still comes back as
// one paragraph, it is written here from the job card prepared in the same turn: what is printed on that card, nothing
// more. Rules only, no tokens.

const SHORT_MONTHS: Record<string, string> = {
  'ม.ค.': 'มกราคม', 'ก.พ.': 'กุมภาพันธ์', 'มี.ค.': 'มีนาคม', 'เม.ย.': 'เมษายน', 'พ.ค.': 'พฤษภาคม', 'มิ.ย.': 'มิถุนายน',
  'ก.ค.': 'กรกฎาคม', 'ส.ค.': 'สิงหาคม', 'ก.ย.': 'กันยายน', 'ต.ค.': 'ตุลาคม', 'พ.ย.': 'พฤศจิกายน', 'ธ.ค.': 'ธันวาคม',
};
const fullDate = (value: string) => value.replace(/(\d{1,2})\s*(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)/, (_all, day: string, month: string) => `${day} ${SHORT_MONTHS[month]}`);
const DATE_IN = /\d{1,2}\s*(?:ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)(?:\s*\d{4})?/;
/** The answer already lists its facts one per line. */
const LISTED = /\n\s*(?:[-•*]|\d+[.)])\s+\S[^\n]*\n\s*(?:[-•*]|\d+[.)])\s+\S/;

export function wht50FactText(text: string, cards: AssistantCard[]): string {
  if (LISTED.test(`\n${text}`)) return text;
  if (!cards.some(card => card.kind === 'attach' && card.fileKind === 'wht50')) return text;
  const job = cards.find((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm'
    && card.changes.some(row => row.label === 'หัก ณ ที่จ่าย' && /^\d/.test(row.value)));
  if (!job) return text;
  const row = (label: string) => job.changes.find(change => change.label === label)?.value?.trim() || '';
  const client = row('ลูกค้า');
  const name = row('งาน') || 'ค่างาน';
  const value = row('มูลค่า');
  const wht = /^(\d+(?:\.\d+)?)%\s*\(([^)]+)\)/.exec(row('หัก ณ ที่จ่าย'));
  const date = DATE_IN.exec(row('การชำระ'))?.[0] ?? DATE_IN.exec(row('สถานะงาน'))?.[0] ?? '';
  if (!client || !value || !wht) return text;
  return [
    `ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จาก${client}`,
    '',
    `- ${name}: ${value}`,
    `- ภาษีหัก ณ ที่จ่าย (${wht[1]}%): ${wht[2]}`,
    ...(date ? [`- วันที่: ${fullDate(date)}`] : []),
    '',
    'ตรวจสอบข้อมูลก่อนบันทึก',
  ].join('\n');
}
