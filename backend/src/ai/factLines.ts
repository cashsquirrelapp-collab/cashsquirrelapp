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

const FULL_MONTH = /\d{1,2}\s*(?:มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)(?:\s*\d{4})?/;
const ABOUT_WHT50 = /50\s*ทวิ|หนังสือรับรอง(?:การ)?หัก/;
const AMOUNT = /฿\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*บาท/g;
const baht = (raw: string) => `฿${raw.replace(/[฿\sบาท]/g, '')}`;
// Who paid: "จาก" then a company or person, up to จำกัด (มหาชน) or the first fact.
const PAYER = /จาก\s*((?:บริษัท|บจก\.?|หจก\.?|ห้างหุ้นส่วน|คุณ|นาย|นางสาว|นาง|น\.ส\.)[^\n:,]*?(?:จำกัด(?:\s*\(มหาชน\))?|(?=\s*[:,(]|\s+(?:ค่า|ยอด|จำนวน|มูลค่า|เงินได้|หัก|ภาษี|วันที่|ลงวันที่))))/;

/** The facts as the answer itself wrote them in one paragraph: payer, the income and its amount, the rate and the tax, the date. */
function factsFromText(text: string): { client: string; name: string; value: string; rate: string; tax: string; date: string } | null {
  const client = PAYER.exec(text)?.[1]?.trim().replace(/\s+/g, ' ');
  const rateMatch = /(\d+(?:\.\d+)?)\s*%/.exec(text);
  const amounts = [...text.matchAll(AMOUNT)].map(match => ({ raw: match[0], at: match.index ?? 0 }));
  if (!client || !rateMatch || !amounts.length) return null;
  const rate = rateMatch[1];
  const first = amounts.find(amount => amount.at < (rateMatch.index ?? 0)) ?? amounts[0];
  // The tax: the amount written right after the rate, else the rate of the income, checked to the satang.
  const number = (raw: string) => Number(raw.replace(/[^\d.]/g, ''));
  const after = amounts.find(amount => amount.at > (rateMatch.index ?? 0) && amount !== first);
  const expected = Math.round(number(first.raw) * Number(rate)) / 100;
  const tax = after && Math.abs(number(after.raw) - expected) < 1 ? baht(after.raw)
    : `฿${expected.toLocaleString('en-US', { minimumFractionDigits: expected % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  const before = text.slice(Math.max(0, first.at - 30), first.at);
  const name = /(ค่า[฀-๿]+|เงินได้[฀-๿]*)\s*:?\s*$/.exec(before)?.[1] ?? 'เงินได้';
  const date = FULL_MONTH.exec(text)?.[0] ?? (DATE_IN.exec(text)?.[0] ? fullDate(DATE_IN.exec(text)![0]) : '');
  return { client, name, value: baht(first.raw), rate, tax, date };
}

/** sentFile: this message came with a file (a picture or PDF), even if no card was made from it. */
export function wht50FactText(text: string, cards: AssistantCard[], sentFile = false): string {
  if (LISTED.test(`\n${text}`)) return text;
  const fileCard = cards.some(card => card.kind === 'attach' && card.fileKind === 'wht50');
  if (!fileCard && !(ABOUT_WHT50.test(text) && (sentFile || cards.some(card => card.kind === 'attach')))) return text;
  const job = cards.find((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm'
    && card.changes.some(row => row.label === 'หัก ณ ที่จ่าย' && /^\d/.test(row.value)));
  let facts: ReturnType<typeof factsFromText> = null;
  if (job) {
    const row = (label: string) => job.changes.find(change => change.label === label)?.value?.trim() || '';
    const wht = /^(\d+(?:\.\d+)?)%\s*\(([^)]+)\)/.exec(row('หัก ณ ที่จ่าย'));
    const date = DATE_IN.exec(row('การชำระ'))?.[0] ?? DATE_IN.exec(row('สถานะงาน'))?.[0] ?? '';
    if (row('ลูกค้า') && row('มูลค่า') && wht) facts = { client: row('ลูกค้า'), name: row('งาน') || 'ค่างาน', value: row('มูลค่า'), rate: wht[1], tax: wht[2], date: date ? fullDate(date) : '' };
  }
  // A certificate for a job that already exists comes with the file card only (owner, 2026-12-06, a third time: "ยังตอบกู
  // มาเป็นก้อนเหมือนเดิม"): the facts are read from the answer's own words.
  facts ??= factsFromText(text);
  if (!facts) return text;
  return [
    `ไฟล์นี้คือหนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) จาก${facts.client}`,
    '',
    `- ${facts.name}: ${facts.value}`,
    `- ภาษีหัก ณ ที่จ่าย (${facts.rate}%): ${facts.tax}`,
    ...(facts.date ? [`- วันที่: ${facts.date}`] : []),
    '',
    'ตรวจสอบข้อมูลก่อนบันทึก',
  ].join('\n');
}
