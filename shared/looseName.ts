// Names matched the way people type them (owner, 2026-12-11, a LINE screenshot: a job saved as "อิเวนต์" was not found
// for "เตือนงานอิเวนต์สิ": "หาชื่องานอีเวนต์ไม่เจอ"). Thai spelling of a loan word varies: อิ/อี, อุ/อู, a tone mark or
// not, a silent letter (ต์) or not, so อีเว้น, อีเวนต์ and อิเวนต์ are one word. Spaces and case do not count either.

const TONES = /[็-๋ํ๎]/g; // ็ ่ ้ ๊ ๋ ํ ๎
const SILENT = /[\u0E01-\u0E2E]\u0E4C/g; // the letter under ์ (การันต์): ต์ in อีเวนต์, ส์, ค์
const LONG_TO_SHORT: Record<string, string> = { 'ี': 'ิ', 'ื': 'ึ', 'ู': 'ุ' }; // ี→ิ ื→ึ ู→ุ

/** The name reduced to what spelling cannot change. */
export function looseName(value: string): string {
  return value.normalize('NFC').toLowerCase()
    .replace(SILENT, '')
    .replace(TONES, '')
    .replace(/[ีืู]/g, vowel => LONG_TO_SHORT[vowel])
    .replace(/[\s\-_.,·'"“”()]+/g, '');
}

/** Whether `query` is in `text`, as typed or spelt another way. */
export function looselyIncludes(text: string, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  if (text.toLowerCase().includes(q.toLowerCase())) return true;
  const loose = looseName(q);
  return loose.length >= 2 && looseName(text).includes(loose);
}
