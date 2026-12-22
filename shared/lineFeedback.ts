// เสนอฟีเจอร์ทาง LINE (owner, 2026-12-11: "อยากให้มีฟีเจอร์อะไรบอกเพิ่มเติมได้ ... ผ่านไลน์ ... แล้วก็ส่งมาให้กู"): a member taps
// เสนอฟีเจอร์ under an admin broadcast (or types it), and the next message they type goes to the แจ้งปัญหา inbox as an idea,
// with the admins' usual alert. Rules only, no AI model (฿0 a suggestion). Nothing here reads or writes the database.

export const FEEDBACK_ASK = 'feedback:ask';
export const FEEDBACK_CANCEL = 'feedback:cancel';
/** The private-state key holding when the member tapped เสนอฟีเจอร์ (an ISO time). */
export const FEEDBACK_ASK_KEY = 'feedbackAskAt';
/** How long the chat waits for the suggestion after the tap. */
export const FEEDBACK_WINDOW_MS = 15 * 60_000;

/** "เสนอฟีเจอร์", "เสนอแนะ", "อยากเสนอไอเดีย": the same as the tap. With words after them, those words are the suggestion. */
const ASK = /^(?:อยาก|ขอ)?เสนอ(?:ฟีเจอร์|ฟีเจอร|feature|แนะ|ไอเดีย|ความคิดเห็น)(?:หน่อย|ครับ|คับ|ค่ะ|คะ|นะ|จ้า)*\s*[:：-]?\s*/i;
const CANCEL = /^(?:ยกเลิก|ไม่เป็นไร|ไม่แล้ว|ไว้ก่อน|ไม่มี)(?:ครับ|คับ|ค่ะ|คะ|นะ|จ้า)*$/;
/** Words that LINE's menu and quick replies send: a tap there means the member moved on, so the wait ends. */
const TAP_WORDS = new Set(['รอรับเงิน', 'สรุปเดือนนี้', 'งานเดือนนี้', 'กำลังดำเนินการ', 'เมนู', 'เมนูเพิ่มเติม', 'ตั้งแจ้งเตือน', 'ดูแพ็กเกจ', 'แพ็กเกจ',
  'ติดต่อซัพพอร์ต', 'ส่งสลิป', 'บันทึก', 'เริ่มใช้งาน']);

export type FeedbackStep =
  | { kind: 'ask' }
  | { kind: 'cancel' }
  | { kind: 'save'; body: string }
  /** The member tapped something else: the wait ends and the message is answered as usual. */
  | { kind: 'leave' };

/** True while the chat is waiting for a suggestion. */
export function feedbackWaiting(settings: Record<string, unknown> | null | undefined, now = Date.now()): boolean {
  const at = Date.parse(String(settings?.[FEEDBACK_ASK_KEY] ?? ''));
  return Number.isFinite(at) && now - at >= -60_000 && now - at < FEEDBACK_WINDOW_MS;
}

/** What a tap or typed message means for the suggestion box; null when it has nothing to do with it. */
export function feedbackStep(input: { postback?: string | null; text?: string | null; waiting: boolean }): FeedbackStep | null {
  if (input.postback === FEEDBACK_ASK) return { kind: 'ask' };
  if (input.postback === FEEDBACK_CANCEL) return input.waiting ? { kind: 'cancel' } : null;
  if (input.postback) return null;
  const text = (input.text ?? '').trim();
  if (!text) return null;
  const asked = ASK.exec(text);
  if (asked) {
    const rest = text.slice(asked[0].length).trim();
    return rest.length >= 4 ? { kind: 'save', body: rest } : { kind: 'ask' };
  }
  if (!input.waiting) return null;
  if (CANCEL.test(text)) return { kind: 'cancel' };
  // A button on an older card (its words end with "เลขา p_…" / "เลขา g…") or a menu tap: not a suggestion.
  if (TAP_WORDS.has(text) || /เลขา [pg][_A-Za-z0-9-]{5,}/.test(text)) return { kind: 'leave' };
  return { kind: 'save', body: text };
}
