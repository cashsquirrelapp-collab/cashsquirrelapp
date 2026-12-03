import { lookupKnowledge } from './knowledge.js';
import type { AppFeature } from './knowledgeBase.js';

// Questions about the app itself answered from the feature knowledge, with no model and no tokens (owner, 2026-12-03:
// "คำถามที่ว่าสามารถทำอะไรได้บ้าง ... ใช้งานยังไง ... หน้าภาพรวมคืออะไร บันทึกงานบันทึกยังไง ... ให้มันตอบเองโดยไม่ต้องเปลือง
// โทเค็น"). Only a question about how the app works: anything about the account's own figures, a record to make, or a
// page that is not open goes to เลขา as before.

const norm = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** "What can you do": the whole app in a few lines. */
const CAPABILITIES = /(?:ทำ|ช่วย)อะไรได้(?:บ้าง)?|ใช้ทำอะไรได้(?:บ้าง)?|มีฟีเจอร์อะไร(?:บ้าง)?|ฟีเจอร์มีอะไร(?:บ้าง)?|แอป(?:นี้)?(?:ทำ|มี)อะไร(?:ได้)?บ้าง|เลขา(?:กระรอก)?(?:ทำ|ช่วย)อะไร|ใช้(?:แอป|เว็บ)(?:นี้)?ยังไง(?:ดี)?$|เริ่มใช้(?:งาน)?ยังไง|what can you do/u;
/** How a part of the app works, what it is, where it is. */
const HOW = /คืออะไร|คือ(?:หน้า)?อะไร|ใช้(?:งาน)?(?:ยังไง|อย่างไร|ไง)|ทำ(?:ยังไง|อย่างไร|ไง)|วิธี|(?:ยังไง|อย่างไร)(?:ครับ|คะ|ค่ะ|คับ)?$|อยู่(?:ตรง)?(?:ไหน|ที่ไหน)|ดู(?:ได้)?(?:ที่|ตรง)ไหน|หา(?:ได้)?(?:ที่|ตรง)ไหน|เปิด(?:ยังไง|ที่ไหน|ตรงไหน)|(?:มี)?ไว้ทำอะไร|ใช้ทำอะไร|how (?:do|to)|what is/u;
/** The account's own figures or a record to make: never a preset. */
const ACCOUNT = /เท่า(?:ไร|ไหร่)|กี่(?!\s*แบบ)|ล่าสุด|ของ(?:ฉัน|ผม|กู|เรา|หนู|ตัวเอง)|เดือนนี้|เดือนที่แล้ว|วันนี้|เมื่อวาน|อาทิตย์นี้|สัปดาห์นี้|ปีนี้|ใครยัง|งานไหน|ลูกค้า(?:คน)?ไหน|ค้างอยู่|[0-9๐-๙]/u;

// One step or sentence, cut at a natural break: never in the middle of a word list.
const firstClause = (text: string) => text.split(/;\s|(?<=[.。])\s/u)[0].trim();
const summaryOf = (feature: AppFeature) => {
  const sentence = firstClause(feature.description);
  const head = sentence.split(':')[0].trim();
  return [...head].length >= 15 ? head : sentence;
};
const pathOf = (feature: AppFeature) => feature.route.replace('/{workspace}', '');
const words = (said: string) => said.split(/[\s,]+/u).filter(word => [...word].length >= 3);

/** The steps that speak about what was asked first ("ส่งออก excel ยังไง" → the export step), then the rest in order. */
function stepsFor(feature: AppFeature, said: string, count: number): string[] {
  const asked = [...feature.keywords, ...words(said)].filter(word => said.includes(word.toLowerCase()));
  const ranked = feature.how_to.map((step, index) => ({ step: firstClause(step), index,
    hits: asked.filter(word => step.toLowerCase().includes(word.toLowerCase()) && !feature.name_th.includes(word)).length }));
  const sorted = ranked.sort((a, b) => b.hits - a.hits || a.index - b.index);
  // Something asked by name: only the steps about it.
  const focused = sorted[0]?.hits ? sorted.filter(item => item.hits) : sorted;
  return focused.slice(0, count).map(item => item.step);
}

// What can be said straight to เลขา instead of opening the page.
const SAY_IT: Record<string, string> = {
  jobs: 'หรือพิมพ์บอกเลขาได้เลย เช่น “บันทึกงานตัดต่อ 3000”',
  expenses: 'หรือพิมพ์บอกเลขาได้เลย เช่น “ค่ากาแฟ 60” หรือส่งรูปสลิปมา',
  documents: 'หรือพิมพ์บอกเลขาได้เลย เช่น “ออกใบเสนอราคาให้ร้านเอ ค่าออกแบบ 5000”',
};

function featureAnswer(feature: AppFeature, said: string, channel: 'app' | 'line'): string {
  const steps = stepsFor(feature, said, channel === 'line' ? 3 : 4).map(step => `• ${step}`);
  const tip = SAY_IT[feature.id] ? `\n\n${SAY_IT[feature.id]}` : '';
  const open = channel === 'line' ? `\n\nเปิดในแอป: krarok.com${pathOf(feature)}` : '';
  return `📌 ${feature.name_th}\n${summaryOf(feature)}${steps.length ? `\n\nวิธีใช้\n${steps.join('\n')}` : ''}${tip}${open}`;
}

// Written by hand, not cut from the knowledge text: short, the customer's words, only pages everyone has.
const CAPABILITIES_LIST = [
  '📝 จดงานและรายรับ บอกชื่องานกับราคาก็บันทึกได้',
  '💸 จดรายจ่าย พิมพ์หรือส่งรูปสลิปมา',
  '📄 ออกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ',
  '⏰ ดูเงินรอรับ และเตือนเมื่อถึงวันรับเงิน',
  '📊 สรุปรายรับ รายจ่าย กำไร รายเดือน',
  '🗂 เก็บไฟล์ 50 ทวิ สัญญา และสลิป ไว้ในคลังเอกสาร',
  '❓ ตอบวิธีใช้แอป และเรื่องภาษีเบื้องต้น',
];
function capabilitiesAnswer(channel: 'app' | 'line'): string {
  const how = channel === 'line'
    ? 'พิมพ์บอกได้เลย เช่น “บันทึกงานตัดต่อ 3000” “ค่ากาแฟ 60” หรือกดเมนูด้านล่าง'
    : 'พิมพ์บอกได้เลย เช่น “บันทึกงานตัดต่อ 3000” “ค่ากาแฟ 60” หรือแนบรูปสลิป';
  return `ผมช่วยได้แบบนี้ครับ\n${CAPABILITIES_LIST.join('\n')}\n\n${how}`;
}

/** The answer to a question about how the app works, or null when it is for เลขา. */
export function presetAnswer(text: string, channel: 'app' | 'line'): { text: string; feature?: AppFeature } | null {
  const said = norm(text);
  if (!said || [...said].length > 80 || said.includes('\n')) return null;
  if (CAPABILITIES.test(said) && !ACCOUNT.test(said)) {
    const named = lookupKnowledge(said, 1);
    // "บันทึกงานทำอะไรได้บ้าง" is about one part; "ทำอะไรได้บ้าง" about the whole app.
    if (!named.catalog && named.features[0] && named.features[0].id !== 'assistant') return { text: featureAnswer(named.features[0], said, channel), feature: named.features[0] };
    return { text: capabilitiesAnswer(channel) };
  }
  if (!HOW.test(said) || ACCOUNT.test(said)) return null;
  const hit = lookupKnowledge(said, 1);
  // A page that is not open, or nothing the knowledge knows: เลขา explains.
  if (hit.missing.length || hit.catalog || !hit.features[0]) return null;
  // A question about tax itself ("ภาษีคำนวณยังไง") is for เลขา; only one about the page is answered here.
  if (hit.features[0].id === 'tax' && !/หน้า|เมนู|พาไปยื่น/.test(said)) return null;
  return { text: featureAnswer(hit.features[0], said, channel), feature: hit.features[0] };
}
