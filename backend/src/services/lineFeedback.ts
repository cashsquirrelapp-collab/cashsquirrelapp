import { feedbackActionSchema, FEEDBACK_MAX_BODY_LENGTH } from '../../../shared/feedback.js';
import { FEEDBACK_ASK, FEEDBACK_ASK_KEY, FEEDBACK_CANCEL, type FeedbackStep } from '../../../shared/lineFeedback.js';
import { supportLineUrl } from '../../../shared/support.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import { systemRole } from '../repositories/roles.js';
import { rateLimit } from '../security/rateLimit.js';
import { alertFeedback, type FeedbackAlert } from './feedbackAlert.js';
import type { LineMessage } from './line.js';
import type { LinkedContext } from './lineAssistant.js';
import { ownerDeliveryDeps } from './ownerAlerts.js';

// เสนอฟีเจอร์ทาง LINE (shared/lineFeedback.ts): the answers, and the suggestion saved the way the app's แจ้งปัญหา chat saves
// it (handlers/feedback.ts): the same database function, the same limits, the same alert to the admins. No AI model.

export const FEEDBACK_ASK_TEXT = 'พิมพ์บอกได้เลยครับ ว่าอยากให้ Krarok มีฟีเจอร์อะไร หรืออยากให้ปรับตรงไหน\nข้อความถัดไปจะส่งถึงทีมพัฒนาโดยตรงครับ';
export const FEEDBACK_THANKS_TEXT = 'ได้รับแล้วครับ ส่งถึงทีมพัฒนาเรียบร้อย ขอบคุณที่ช่วยให้ Krarok ดีขึ้นครับ\nหากทีมงานตอบกลับ ดูได้ที่เมนู แจ้งปัญหา ในแอป Krarok ครับ';
const CANCELLED_TEXT = 'ยกเลิกแล้วครับ นึกออกเมื่อไร พิมพ์ว่า เสนอฟีเจอร์ ได้ทุกเมื่อครับ';
const TOO_OFTEN_TEXT = 'ส่งข้อเสนอถี่เกินไปครับ กรุณารอสักครู่แล้วพิมพ์ใหม่อีกครั้ง';
const FAILED_TEXT = 'ส่งข้อเสนอไม่สำเร็จครับ กรุณาพิมพ์ใหม่อีกครั้ง';

export interface LineFeedbackDeps {
  patch: (userId: string, patch: Record<string, unknown>, remove?: string[]) => Promise<void>;
  limit: (scope: string, identity: string, limit: number, seconds: number) => Promise<void>;
  /** Saves a new conversation in the แจ้งปัญหา inbox; returns its id. */
  create: (userId: string, body: string) => Promise<string>;
  isAdmin: (userId: string) => Promise<boolean>;
  alert: (alert: FeedbackAlert) => Promise<unknown>;
  now: () => Date;
}

export const lineFeedbackDeps: LineFeedbackDeps = {
  patch: patchPrivate,
  limit: rateLimit,
  create: async (userId, body) => {
    const result = await getSupabaseAdmin().rpc('cashflow_feedback_mutate', { p_actor: userId, p_action: 'create', p_input: { body, category: 'idea' } });
    if (result.error) throw result.error;
    return String((result.data as { threadId?: string } | null)?.threadId ?? '');
  },
  isAdmin: userId => systemRole(userId).then(role => role === 'admin').catch(() => false),
  alert: alert => alertFeedback(alert, ownerDeliveryDeps()),
  now: () => new Date(),
};

const tap = (label: string, data: string) => ({ type: 'action' as const, action: { type: 'postback' as const, label, data, displayText: label } });

/** The answer to a step of the suggestion box; null when the usual flow should answer instead (an unlinked chat's
 *  message, a closed account, an account that could not be read, or a menu tap while waiting). */
export async function answerLineFeedback(step: FeedbackStep, context: LinkedContext, deps: LineFeedbackDeps = lineFeedbackDeps): Promise<LineMessage | null> {
  if (context.user.status === 'rejected') return null;
  const user = context.user.value;
  if (!user) {
    if (step.kind !== 'ask' && step.kind !== 'save') return null;
    const support = supportLineUrl();
    return { type: 'text', text: support
      ? `LINE นี้ยังไม่ได้เชื่อมกับบัญชี Krarok ครับ ส่งข้อเสนอหรือคำแนะนำได้ที่ Krarok Support ใน LINE ครับ\n${support}`
      : 'LINE นี้ยังไม่ได้เชื่อมกับบัญชี Krarok ครับ ส่งข้อเสนอหรือคำแนะนำได้ที่เมนู แจ้งปัญหา ในแอป Krarok ครับ' };
  }
  // A closed or paused account is answered by the usual flow, with its own message.
  if (context.access && (context.access.status === 'rejected' || !context.access.value.allowed)) return null;
  const userId = user.user_id;
  if (step.kind === 'leave') {
    await deps.patch(userId, {}, [FEEDBACK_ASK_KEY]).catch(() => undefined);
    return null;
  }
  if (step.kind === 'cancel') {
    await deps.patch(userId, {}, [FEEDBACK_ASK_KEY]);
    return { type: 'text', text: CANCELLED_TEXT };
  }
  if (step.kind === 'ask') {
    await deps.patch(userId, { [FEEDBACK_ASK_KEY]: deps.now().toISOString() });
    return { type: 'text', text: FEEDBACK_ASK_TEXT, quickReply: { items: [tap('ยกเลิก', FEEDBACK_CANCEL)] } };
  }
  const parsed = feedbackActionSchema.safeParse({ action: 'create', body: step.body.slice(0, FEEDBACK_MAX_BODY_LENGTH), category: 'idea' });
  if (!parsed.success || parsed.data.action !== 'create') return { type: 'text', text: FAILED_TEXT };
  const body = parsed.data.body;
  try {
    await deps.limit('feedback-write', userId, 30, 60);
    await deps.limit('feedback-create', userId, 10, 3600);
    await deps.limit('feedback-message', userId, 60, 3600);
  } catch {
    return { type: 'text', text: TOO_OFTEN_TEXT };
  }
  let threadId: string;
  try {
    threadId = await deps.create(userId, body);
  } catch {
    console.error('line-feedback: the suggestion could not be saved');
    return { type: 'text', text: FAILED_TEXT };
  }
  await deps.patch(userId, {}, [FEEDBACK_ASK_KEY]).catch(() => console.error('line-feedback: the wait could not be cleared'));
  // The admins hear about it like any new แจ้งปัญหา conversation; waited for briefly, and never fails the answer.
  if (threadId) {
    const fromAdmin = await deps.isAdmin(userId);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([deps.alert({ threadId, action: 'create', body, category: 'idea', fromAdmin, viaLine: true }).catch(() => undefined),
      new Promise(resolve => { timer = setTimeout(resolve, 2500); })]);
    clearTimeout(timer);
  }
  return { type: 'text', text: FEEDBACK_THANKS_TEXT, quickReply: { items: [tap('เสนอเพิ่ม', FEEDBACK_ASK)] } };
}
