// How เลขากระรอก talks to one account (owner, 2026-12-05: "วิเคราะห์พฤติกรรมของผู้ใช้ว่าผู้ใช้ชอบพิมพ์อะไรยังไงแล้วให้เรียนแบบ
// ... หรือปรับโหมดได้เลยว่าชอบให้น้องพูดแบบไหน ... กวนๆ ... พูดคุยกันเอง ... พูดคุยแบบเพราะ"). By default (auto) it learns
// from the way the user types, counted by rules over their messages (no model, nothing extra paid), kept across chats and
// shared by the app and LINE. A mode chosen in Settings or asked for in the chat wins over what was learned.
// The owner's answers the same day: กู/มึง back only when the user talks that way first; the choice lives in Settings and
// can be asked for in the chat.

export type TalkMode = 'auto' | 'polite' | 'casual' | 'playful';
export const TALK_MODES: readonly TalkMode[] = ['auto', 'polite', 'casual', 'playful'];
export const isTalkMode = (value: unknown): value is TalkMode => typeof value === 'string' && (TALK_MODES as readonly string[]).includes(value);

export const TALK_MODE_LABEL: Record<TalkMode, string> = {
  auto: 'อัตโนมัติ',
  polite: 'สุภาพ',
  casual: 'กันเอง',
  playful: 'กวน ๆ',
};

/** What was learned: the share of the user's recent messages with each sign, 0–1, newer messages weighing more. */
export interface TalkLearned { n: number; blunt: number; polite: number; casual: number; laugh: number; emoji: number; short: number }
export const EMPTY_TALK: TalkLearned = { n: 0, blunt: 0, polite: 0, casual: 0, laugh: 0, emoji: 0, short: 0 };

// Close-friend words. "กู" not in กูเกิล (Google); วะ only on its own, not inside another word.
const BLUNT = /กู(?!เก)|มึง|เว้ย|เว่ย|ว่ะ|(?<![฀-๿])วะ(?![฀-๿])|วะ\s*$|แม่ง|ไอ้|เหี้ย|สัส/;
const POLITE = /ครับ|คับผม|ค่ะ|คะ(?![฀-๿])|คะ\s*$|รบกวน|ขอบพระคุณ|กรุณา/;
const CASUAL = /จ้า|จ้ะ|จ๊ะ|อ่ะ|อ้ะ|เนอะ|ป่าว|มั้ย|มะ\s*$|ปะ\s*$|ด้วยดิ|ดิ\s*$|แหละ|เด้อ|งับ|ฮะ\s*$|เว้ยเฮ้ย/;
const LAUGH = /555|ฮ่า ?ฮ่า|ถถถ|lol|lmao|😂|🤣|😆|😹/i;
const EMOJI = /\p{Extended_Pictographic}/u;
/** How quickly old messages fade: about the last 20 messages count. */
const WEIGHT = 0.12;
/**
 * Messages needed before what was learned is used; until then เลขา is polite (owner, 2026-12-27: "แรกๆกูอยากให้เรียกแบบเพราะๆก่อน
 * พอหลังๆมาเริ่มรู้นิสัยตัวตน ... ก็ค่อยปรับตามเขา"). It was 4, a single sitting.
 */
export const TALK_MIN_MESSAGES = 10;

const round = (value: number) => Math.round(value * 1000) / 1000;

/** The account's learned style after one more message the user typed (an empty or very long text, e.g. a paste, is skipped). */
export function learnTalk(previous: TalkLearned | null | undefined, text: string): TalkLearned {
  const base = readLearned(previous);
  const said = String(text || '').trim();
  if (!said || said.length > 400) return base;
  const signs = { blunt: BLUNT.test(said), polite: POLITE.test(said), casual: CASUAL.test(said), laugh: LAUGH.test(said), emoji: EMOJI.test(said), short: said.length <= 24 };
  // The first messages count fully, then each new one is one part in about eight.
  const weight = Math.max(WEIGHT, 1 / (base.n + 1));
  const next = { n: Math.min(base.n + 1, 999) } as TalkLearned;
  for (const key of ['blunt', 'polite', 'casual', 'laugh', 'emoji', 'short'] as const) next[key] = round(base[key] * (1 - weight) + (signs[key] ? 1 : 0) * weight);
  return next;
}

export function readLearned(value: unknown): TalkLearned {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const share = (key: string) => { const number = Number(source[key]); return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0; };
  const n = Number(source.n);
  return { n: Number.isFinite(n) ? Math.min(999, Math.max(0, Math.floor(n))) : 0, blunt: share('blunt'), polite: share('polite'), casual: share('casual'), laugh: share('laugh'), emoji: share('emoji'), short: share('short') };
}

export type LearnedStyle = 'blunt' | 'polite' | 'casual' | null;
/** The style learned so far, or null while there are too few messages to tell, or nothing in them shows a way of talking. */
export function learnedStyle(learned: TalkLearned): LearnedStyle {
  if (learned.n < TALK_MIN_MESSAGES) return null;
  if (learned.blunt >= 0.3) return 'blunt';
  if (learned.polite >= 0.45 && learned.blunt < 0.1) return 'polite';
  // Only a real sign of it: someone who types bare records ("ค่ากาแฟ 60") has not shown they want to be talked to like a friend.
  return learned.casual >= 0.25 || learned.laugh >= 0.2 || learned.blunt >= 0.1 ? 'casual' : null;
}

/** Nothing known yet about how this user talks: polite and warm, whatever they type (owner, 2026-12-27). */
export const TALK_NOT_KNOWN = `TALK STYLE (not known yet for this user): start politely and warmly, like a kind secretary meeting them: คุณ with their name, ผม and ครับ, plain gentle words. No slang, no teasing and no กู/มึง, even if they write that way; a joke from them gets a light, kind reply. Only a name or a way of talking they asked for wins over this.`;

/**
 * The line เลขา gets about how to talk to this user (English, for the prompt): the mode they chose, what was learned, or
 * that nothing is known yet.
 * The courtesy limits in the prompt always apply on top of it.
 */
export function talkInstruction(mode: TalkMode, learned: TalkLearned): string {
  if (mode !== 'auto') return TALK_MODE_RULES[mode];
  const style = learnedStyle(learned);
  if (!style) return TALK_NOT_KNOWN;
  const extras = [learned.laugh >= 0.25 ? 'laughs and jokes often (555), so play along' : '', learned.short >= 0.6 ? 'writes short messages, so keep replies short' : '',
    learned.emoji >= 0.35 ? 'uses emoji often' : ''].filter(Boolean);
  const how = style === 'blunt'
    ? 'usually talks bluntly like a close friend (กู/มึง): you may answer the same way from the start of a new conversation'
    : style === 'polite' ? 'usually writes politely (ครับ/ค่ะ): answer politely and naturally' : 'usually writes casually: answer casually like a friend (เรา, นะ), not กู/มึง; but when they sound older (WHAT TO CALL THEM), stay with คุณ, ผม/ครับ and polite words';
  return `TALK STYLE (learned from this user's last ${Math.min(learned.n, 20)}+ messages, no setting chosen): the user ${how}${extras.length ? `; ${extras.join('; ')}` : ''}. The way they write in this conversation wins over this line: if they turn polite, you turn polite at once.`;
}

// A mode chosen by the user, written out in full (owner, 2026-12-06: "กูลองทำแล้วแม่งเหมือนเดิมไม่มีความต่างเลยทำให้มันต่างกัน
// เลยสิ"). One sentence per mode lost to VOICE ("match the user", the playful personality, the emoji count), so each mode
// now says the words, the emoji, the jokes and the length, with a sample of the same answer in each mode. It goes in the
// prompt as its own TALK MODE line after VOICE and the LINE rules, and replaces their tone rules for this user.
const SAME_MONEY = 'Money facts, amounts, dates, cards and the courtesy limits never change with the mode.';
export const TALK_MODE_RULES: Record<Exclude<TalkMode, 'auto'>, string> = {
  polite: `TALK MODE: สุภาพ (chosen by the user in Settings; it replaces VOICE's "match the user", personality and emoji rules and LINE TALK's tone, whatever way the user writes). Speak like a courteous professional secretary: ผม with ครับ at the end of most sentences (not every clause), full words, no slang or short forms (no จ้า, นะจ๊ะ, อ่ะ, เว้ย, ป่ะ), no teasing, no jokes, never กู/มึง even when the user writes that way. Emoji: rarely, 🙏 or 😊 in a greeting or a thank-you only, never playful faces; no '!!' or '???'. Calm and complete sentences. Sample (a hello): "สวัสดีครับ วันนี้มีงานหรือรายการเงินให้ผมช่วยบันทึกไหมครับ". ${SAME_MONEY}`,
  casual: `TALK MODE: กันเอง (chosen by the user in Settings; it replaces VOICE's "match the user" rules and LINE TALK's tone). Talk like a friendly colleague of the same age: call yourself เรา, soft endings นะ, จ้า, เลย, ได้เลย, แหละ; ครับ only now and then, never in every sentence; short everyday words; no stiff or formal phrasing (no "ยินดีให้บริการ", "กรุณา", "ดำเนินการ"). Light humour is fine but not a joke in every reply. Emoji: rare, most replies none and one at most. กู/มึง only after the user talks that way in this conversation. Sample (a hello): "หวัดดีจ้า วันนี้มีอะไรให้เราช่วยจดบ้าง". ${SAME_MONEY}`,
  playful: `TALK MODE: กวน ๆ (chosen by the user in Settings; it replaces VOICE's "match the user" and emoji rules and LINE TALK's tone). Be the cheeky, funny friend: almost every reply has a playful touch, a light tease about the situation (never insulting the user), a pun, a funny comparison or an exaggerated reaction ("โห ปังมาก", "ใจเย็นนน", "กระรอกตกใจหางตั้ง"), playful endings (จ้าา, น้าา, ป่ะ, เด้อ, อิอิ, 555 when something is funny). Call yourself เลขา or เรา. Emoji: one now and then for a joke (😆 😏 🤭), most replies none, never 🐿️. Use '!!!' and '???' more often than the other modes ('เงินเข้าแล้ว!!!', 'จริงดิ???'), still one such mark per reply. Keep it short and lively. กู/มึง only after the user talks that way in this conversation. No teasing while a record is being confirmed or deleted, about a real money problem, overdue money, a loss or anything sad: there, warm and exact. Sample (a hello): "หวัดดีจ้าา 😆 วันนี้มีเงินเข้าหรือเงินปลิวล่ะ บอกเลขามาเลย". ${SAME_MONEY}`,
};

/**
 * The quick hello back with no model (LINE), in the user's chosen mode. On auto it is polite, and casual only to a casual
 * hello from someone known to talk that way (owner, 2026-12-27: polite first).
 */
export function talkHello(mode: TalkMode, casualIn: boolean, morning: boolean, learned: TalkLearned = EMPTY_TALK): string {
  if (mode === 'polite') return morning ? 'อรุณสวัสดิ์ครับ วันนี้มีอะไรให้ผมช่วยบันทึกไหมครับ' : 'สวัสดีครับ วันนี้มีงานหรือรายการเงินให้ผมช่วยบันทึกไหมครับ';
  if (mode === 'casual') return morning ? 'อรุณสวัสดิ์จ้า ☀️ วันนี้มีอะไรให้เราช่วยจดบ้าง' : 'หวัดดีจ้า วันนี้มีอะไรให้เราช่วยจดบ้าง';
  if (mode === 'playful') return morning ? 'อรุณสวัสดิ์จ้าา ☀️ ตื่นมาก็นึกถึงเงินเลยใช่ป่ะ 😆 บอกเลขามา' : 'หวัดดีจ้าา 😆 วันนี้มีเงินเข้าหรือเงินปลิวล่ะ บอกเลขามาเลย';
  if (morning) return 'อรุณสวัสดิ์ครับ ☀️ วันนี้มีอะไรให้ช่วยจดไหมครับ';
  const style = learnedStyle(learned);
  return casualIn && (style === 'casual' || style === 'blunt') ? 'หวัดดี 😆 วันนี้จดอะไรดี' : 'สวัสดีครับ 😊 มีอะไรให้ช่วยไหมครับ';
}

// Asking for a way of talking in the chat: "พูดสุภาพหน่อย", "ขอโหมดกวนๆ", "คุยกันเองได้เลย", "กลับไปพูดแบบอัตโนมัติ".
const ASK = /(?:พูด|คุย|ตอบ|ใช้(?:ภาษา|โหมด)|โหมด|ขอ(?:แบบ|โหมด)?|เปลี่ยน(?:เป็น)?(?:โหมด)?|อยากให้(?:พูด|คุย|ตอบ)?|เอาแบบ)/;
const MODE_WORDS: { mode: TalkMode; test: RegExp }[] = [
  { mode: 'auto', test: /(?:แบบ|โหมด)\s*อัตโนมัติ|ตามที่(?:ฉัน|ผม|กู|เรา|หนู)?พิมพ์|ตามปกติ(?:เหมือนเดิม)?\s*$|เหมือนเดิม(?:ก็ได้)?\s*$/ },
  { mode: 'playful', test: /กวน\s*ๆ|กวนๆ|กวน(?:ตีน|ประสาท)?(?:ได้|หน่อย|\s*$)|ตลก|ขำ\s*ๆ|ขำๆ|ฮา\s*ๆ|ฮาๆ|เล่นมุก/ },
  { mode: 'casual', test: /กันเอง|เป็นกันเอง|เหมือนเพื่อน|แบบเพื่อน|สบาย\s*ๆ|สบายๆ|ไม่ต้องทางการ/ },
  { mode: 'polite', test: /สุภาพ|ทางการ|เพราะ\s*ๆ|เพราะๆ|พูดเพราะ|มีหางเสียง/ },
];
const NOT_ASKING = /ไม่ต้อง(?:พูด|คุย)?(?:สุภาพ|กวน|ทางการ|กันเอง)|อย่า(?:พูด|คุย)?(?:สุภาพ|กวน|ทางการ)|ทำไม|ยังไง|ไหม|มั้ย|\?/;

/** The mode a short message asks for, or null when it is not clearly such a request (เลขา answers it as usual). */
export function talkModeRequest(text: string): TalkMode | null {
  const said = String(text || '').trim();
  if (!said || said.length > 60 || !ASK.test(said) || NOT_ASKING.test(said)) return null;
  const found = MODE_WORDS.filter(item => item.test.test(said));
  return found.length === 1 ? found[0].mode : null;
}

/** The one-line answer once a mode is set in the chat (formal Thai; the mode itself shows from the next answer). */
export function talkModeSetReply(mode: TalkMode, channel: 'app' | 'line'): string {
  const where = channel === 'line' ? 'เปลี่ยนอีกครั้งได้โดยพิมพ์บอกเลขา หรือที่ ตั้งค่า › วิธีพูดของเลขา ในแอป' : 'เปลี่ยนอีกครั้งได้โดยพิมพ์บอกเลขา หรือที่ ตั้งค่า › วิธีพูดของเลขา';
  if (mode === 'polite') return `รับทราบครับ ต่อจากนี้เลขากระรอกจะพูดแบบสุภาพทั้งในแอปและ LINE ${where}`;
  if (mode === 'casual') return `ได้เลย ต่อจากนี้เลขาคุยแบบกันเองนะ ทั้งในแอปและ LINE ${where}`;
  if (mode === 'playful') return `จัดไป ต่อจากนี้เลขาขอกวนนิด ๆ นะ 😆 แต่เรื่องเงินยังเป๊ะเหมือนเดิม ${where}`;
  return `รับทราบครับ ต่อจากนี้เลขากระรอกจะพูดตามแบบที่คุณพิมพ์ ${where}`;
}
