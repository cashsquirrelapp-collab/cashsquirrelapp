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
/** Messages needed before what was learned is used. */
export const TALK_MIN_MESSAGES = 4;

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
/** The style learned so far, or null while there are too few messages to tell. */
export function learnedStyle(learned: TalkLearned): LearnedStyle {
  if (learned.n < TALK_MIN_MESSAGES) return null;
  if (learned.blunt >= 0.3) return 'blunt';
  if (learned.polite >= 0.45 && learned.blunt < 0.1) return 'polite';
  return 'casual';
}

/**
 * The line เลขา gets about how to talk to this user (English, for the prompt), or undefined when there is nothing to say.
 * The courtesy limits in the prompt always apply on top of it.
 */
export function talkInstruction(mode: TalkMode, learned: TalkLearned): string | undefined {
  if (mode === 'polite') return 'TALK MODE (chosen by the user): polite. Polite, natural Thai (ผม/ครับ), no slang, no teasing, never กู/มึง, even if the user writes casually or bluntly.';
  if (mode === 'casual') return 'TALK MODE (chosen by the user): casual. Friendly and relaxed like a friend (เรา, นะ, จ้า), short; กู/มึง only once the user talks that way in this conversation.';
  if (mode === 'playful') return 'TALK MODE (chosen by the user): playful. Warm, cheeky and funny, light teasing and jokes in most replies; กู/มึง only once the user talks that way in this conversation. Never tease while a record is being confirmed or deleted, or about a real money problem; money facts stay exact.';
  const style = learnedStyle(learned);
  if (!style) return undefined;
  const extras = [learned.laugh >= 0.25 ? 'laughs and jokes often (555), so play along' : '', learned.short >= 0.6 ? 'writes short messages, so keep replies short' : '',
    learned.emoji >= 0.35 ? 'uses emoji often' : ''].filter(Boolean);
  const how = style === 'blunt'
    ? 'usually talks bluntly like a close friend (กู/มึง): you may answer the same way from the start of a new conversation'
    : style === 'polite' ? 'usually writes politely (ครับ/ค่ะ): answer politely and naturally' : 'usually writes casually: answer casually like a friend (เรา, นะ), not กู/มึง';
  return `TALK STYLE (learned from this user's last ${Math.min(learned.n, 20)}+ messages, no setting chosen): the user ${how}${extras.length ? `; ${extras.join('; ')}` : ''}. The way they write in this conversation wins over this line: if they turn polite, you turn polite at once.`;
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
