// Three house rules checked on every answer, whatever the model wrote (owner's brief, 2026-10-25: "ลดอีโมจิให้มากที่สุด
// หากผู้ใช้ไม่ใช้อีโมจิ ไม่ต้องใส่อีโมจิ"; the real-model test found a reply with a made-up tool link):
// - no emoji when the user's message has none, or when they asked for none; in LINE (owner, 2026-11-13: "เป็นกันเอง
//   ใช้อีโมจิได้แต่ไม่เยอะ") at most one per reply, whoever used them, and none when they asked for none;
// - a Markdown link to a tool or another non-web target keeps its words only (the app makes real page links itself);
// - เลขา never calls itself AI (owner, 2026-10-31: "แทนตัวเองว่าเลขากระรอก ... ห้ามเอ่ยตัวเองว่า AI"). The prompt says so
//   (SELF); this catches the usual phrases a model still writes. Only self-references change: AI as a topic stays.

// One emoji with its skin tone counts once (👍🏽), so the cap never leaves a bare tone behind.
const EMOJI = /(?:\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?|[\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}])\u{FE0F}?(?:\u{200D}\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?\u{FE0F}?)*/gu;
const NO_EMOJI = /ไม่ใช้อีโมจิ|ไม่ใช้อิโมจิ|ไม่เอาอีโมจิ|no emoji/i;
// [label](target) where the target is not a web address or a path in the app.
const TOOL_LINK = /\[([^\]\n]{1,80})\]\((?!https?:\/\/|\/)([^)\s]{1,200})\)/g;

// The word for "AI" in a self-reference, never followed by more Latin letters ("AI art", "AI startup" stay).
const AI_WORD = '(?:AI|A\\.I\\.|เอไอ|ปัญญาประดิษฐ์|แชต?บอ[ตท]|chat\\s?bot|บอ[ตท])(?![A-Za-z])';
// The space a model puts after a Latin word goes too when Thai follows ("ผมเป็น AI ครับ" → "ผมเป็นเลขากระรอกครับ").
const THAI_JOIN = '(?:[ \\t](?=[\\u0E00-\\u0E7F]))?';
// "ผมเป็น AI", "เลขากระรอกเป็นผู้ช่วย AI", "เราเป็นแค่บอท": the speaker starts the line or follows a space or a mark, so
// "ธุรกิจของเราคือ AI" (the user's business) is left alone.
const SELF_TH = new RegExp(`(?<=^|[\\s(“"'.,!?:])(เลขากระรอก|ผม|ฉัน|เรา|หนู|น้องกระรอก)\\s*(เป็น|คือ)\\s*(แค่|เพียง)?\\s*(?:ผู้ช่วย|เลขา(?:นุการ)?)?\\s*${AI_WORD}(?:\\s*(?:ผู้ช่วย|ตัวหนึ่ง|ตัวนึง))?${THAI_JOIN}`, 'gi');
const AS_AI_TH = new RegExp(`ในฐานะ(?:ที่เป็น)?\\s*(?:ผู้ช่วย\\s*)?${AI_WORD}`, 'gi');
const NAME_AI_TH = new RegExp(`เลขา(?:กระรอก)?\\s*(?:AI|เอไอ)(?![A-Za-z])${THAI_JOIN}`, 'gi');
const AS_AI_EN = /\b(as) an AI(?: (?:language model|assistant|model))?\b/gi;
const SELF_EN = /\b(?:I(?:'|’)m|I am) (?:just |only )?an? (?:AI|artificial intelligence|chat\s?bot|bot|language model)(?: (?:language model|assistant|model|chat\s?bot|secretary))?\b/gi;
const NAME_AI_EN = /\bKrarok Secretary is an AI(?: assistant)?\b/gi;

/** เลขา's own words about itself without "AI" (AI as a topic is left as written). */
export function selfName(text: string): string {
  return text
    .replace(SELF_TH, (_match: string, who: string, verb: string, only: string | undefined) =>
      (who === 'เลขากระรอก' ? `เลขากระรอก${verb}${only ?? ''}ผู้ช่วยส่วนตัว` : `${who}${verb}${only ?? ''}เลขากระรอก`))
    .replace(AS_AI_TH, 'ในฐานะเลขา')
    .replace(NAME_AI_TH, 'เลขากระรอก')
    .replace(AS_AI_EN, (_match: string, as: string) => `${as} Krarok Secretary`)
    .replace(SELF_EN, "I'm Krarok Secretary")
    .replace(NAME_AI_EN, 'Krarok Secretary is the personal assistant');
}

// A last line offering more on another topic (owner, 2026-11-15: a fitness question ended with "มีอะไรให้ไปหาเพิ่มไหมครับ",
// "มันไม่ใช่ประเด็นที่มึงต้องหาเว้ย ... มึงต้องวนเข้ากลับมาหาเรื่องเงิน"): the prompt says to end on money instead (MONEY GURU);
// this drops such a line if it still comes, only when it says nothing about money or the app.
const MORE_OFF_TOPIC = /(?:หา|แนะนำ|ค้น|เช็ก|เช็ค|ดู)(?:ข้อมูล|ร้าน|ที่|สูตร|เมนู|เรื่อง|ให้)?\s*(?:เพิ่ม|อื่น|อีก)|อยากรู้(?:อะไร)?(?:เพิ่ม|อีก)|(?:more|other) (?:places|options|recipes|ideas|suggestions)|look up more/i;
const ASKS = /(?:ไหม|มั้ย|มั๊ย|หรือเปล่า|ป่าว)\s*(?:ครับ|คะ|ค่ะ|คับ|นะ|จ้า)?\s*[?？!]?\s*$|\?\s*$/;
const MONEY_OR_APP = /(เงิน|งบ|ค่า|บาท|฿|ราย(?:รับ|จ่าย|ได้)|ประหยัด|ออม|บันทึก|ลงงาน|ภาษี|ราคา|ต้นทุน|กำไร|budget|cost|price|money|spend|sav(?:e|ing)|record)/i;
export function dropOffTopicCloser(text: string): string {
  const lines = text.trimEnd().split('\n');
  const last = lines.at(-1)?.trim() ?? '';
  if (lines.length < 2 || !last || last.length > 90 || !MORE_OFF_TOPIC.test(last) || !ASKS.test(last) || MONEY_OR_APP.test(last)) return text;
  return lines.slice(0, -1).join('\n').trimEnd();
}

// A last paragraph that only invites more (owner, 2026-12-13, on "ลองเช็กดูหน่อยไหมว่าเงินรั่วไหลไปกับค่าอะไรบ้าง" and
// "ปรึกษาเรื่องกระเป๋าเงินกับเลขาได้ตลอดนะ": "ไม่จำเป็นต้องตอบ ... ตอบแค่บรรทัดแรกก็ได้"): dropped from an answer that saved
// nothing and has no card. Its first paragraph stays whole; a paragraph that carries a figure is never dropped.
// Owner, later that day ("ถามกลับ ... อ้อนเขาบ้าง"): a short warm question back ("แล้วพี่ปาร์คกินยังครับ", "วันนี้มีอะไรให้เลขาช่วย
// ไหม") stays; only a push to check or consult about money, or a long inviting paragraph, is dropped.
const PUSHES = /(ลองเช็[กค]|ลองดู(?:หน่อย)?(?:ไหม|มั้ย)|ปรึกษา|บอกเลขา(?:มา)?(?:ได้)?ตลอด|เงิน(?:รั่ว|ไหล)|กระเป๋าเงิน)/;
const INVITES = /(ว่าแต่|มีอะไรให้(?:เลขา)?ช่วย|อยากให้(?:เลขา)?(?:ช่วย)?[^\n]{0,40}(?:ไหม|มั้ย)|ถ้าอยาก[^\n]{0,40}บอก|สนใจ[^\n]{0,30}(?:ไหม|มั้ย))/;
const LONG_INVITE = 60;
export function dropInvitation(text: string): string {
  const parts = text.trim().split(/\n\s*\n/);
  if (parts.length < 2) return text;
  const last = parts.at(-1)!;
  if (/[฿\d]/.test(last)) return text;
  if (!PUSHES.test(last) && !(INVITES.test(last) && [...last].length > LONG_INVITE)) return text;
  return parts.slice(0, -1).join('\n\n');
}

export function styleReply(text: string, context: { userText: string; preferences?: (string | undefined)[]; channel?: 'app' | 'line' }): string {
  let out = dropOffTopicCloser(selfName(text.replace(TOOL_LINK, (_match, label: string) => label)));
  const userEmoji = (context.userText.match(EMOJI) || []).length;
  const asked = (context.preferences ?? []).some(value => value && NO_EMOJI.test(value));
  const tidy = (value: string) => value.replace(/[ \t]+$/gm, '').replace(/[ \t]{2,}/g, ' ');
  // Emoji where they add feeling (owner, 2026-12-03; 2026-12-06 "เพิ่มอิโมจิมากกว่านี้หน่อย"): two at most in the app and in
  // LINE, none when the account asked for none.
  if (asked) {
    out = tidy(out.replace(EMOJI, ''));
  } else {
    const allowed = Math.max(2, Math.min(userEmoji, 2));
    let kept = 0;
    out = tidy(out.replace(EMOJI, match => (kept >= allowed ? '' : ((kept += 1), match))));
  }
  return out.trim();
}
