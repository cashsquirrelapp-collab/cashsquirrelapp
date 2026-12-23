import type { Job } from '../../../shared/types.js';
import { partsLeft, partsSentWithJob } from '../../../shared/jobStage.js';
import { todayInBangkok } from '../../../shared/dueJobs.js';
import { jobNetReceivable, roundMoney } from '../../../shared/wht.js';
import type { LineMessage } from './line.js';
import { duePaymentDependencies, type DuePaymentDependencies } from './lineDuePayments.js';
import { remindersAllowedFor } from './reminderPlan.js';

// ส่งแล้ว / ยังไม่ส่ง under each เตือนส่งงาน message (owner, 2026-11-15: "ส่งแล้วก็แค่ให้กูทักไปบอกมึงให้มึงเปลี่ยนให้ หรือแบบว่าให้มี
// ปุ่มกดยืนยัน"). ส่งแล้ว does what the Jobs page's ส่งงานแล้ว does (JobsTab markPosted): the job is delivered on its own
// delivery date, and what is still owed is worked out again. Saved through the same versioned save as the payment buttons
// (lineDuePayments.ts), so an edit made elsewhere is never overwritten. No model, no tokens.

export type DeliverKind = 'done' | 'later';
export type DeliverAction = { kind: DeliverKind; jobId: string };

const ID = '[A-Za-z0-9_.-]{1,128}';
const ACTION_RE = new RegExp(`^deliver:(done|later):(${ID})$`);

export function encodeDeliverAction(kind: DeliverKind, jobId: string): string | null {
  return new RegExp(`^${ID}$`).test(jobId) ? `deliver:${kind}:${jobId}` : null;
}

export function decodeDeliverAction(data: string): DeliverAction | null {
  const match = ACTION_RE.exec(data.trim());
  return match ? { kind: match[1] as DeliverKind, jobId: match[2] } : null;
}

type Refused = { error: 'already_delivered' };

/** "ส่งแล้ว": the fields the Jobs page saves when work is marked delivered. */
export function applyDelivered(job: Job, nowIso: string): Job | Refused {
  if (job.isPosted !== false) return { error: 'already_delivered' };
  // Recomputed on delivery, as the app does: jobs saved while in progress by older versions can carry pending 0.
  const pending = job.status === 'done' ? 0 : Math.max(0, roundMoney(jobNetReceivable(job) - (Number(job.received) || 0)));
  return { ...job, isPosted: true, stageByHand: true, pending, ...(partsLeft(job) ? partsSentWithJob(job, todayInBangkok(new Date(nowIso))) : {}), lastActivityAt: nowIso };
}

const baht = (amount: number) => `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
const text = (value: string): LineMessage => ({ type: 'text', text: value });

/** Whether the account gets the 08:00 reminders (Plus, Pro, the trial); unknown: no (nothing promised). */
export interface DeliverDependencies extends DuePaymentDependencies { remindersAllowed?(userId: string): Promise<boolean> }
const deliverDependencies: DeliverDependencies = { ...duePaymentDependencies, remindersAllowed: remindersAllowedFor };
const morningReminders = (deps: DeliverDependencies, userId: string) =>
  (deps.remindersAllowed ? deps.remindersAllowed(userId).catch(() => false) : Promise.resolve(false));

/** What a ส่งแล้ว / ยังไม่ส่ง button did, as เลขา's short reply. The buttons also come under a timed job reminder, which a
 *  Free account gets too (shared/jobReminders.ts), so the 08:00 delivery and payment-day reminders are promised only to
 *  the accounts that get them (owner, 2026-12-11: fix the Free replies). */
export async function handleDeliverAction(user: { user_id: string }, action: DeliverAction, deps: DeliverDependencies = deliverDependencies): Promise<LineMessage> {
  if (action.jobId.startsWith('demo-')) return text('นี่คือแจ้งเตือนตัวอย่างครับ ในแจ้งเตือนจริง ปุ่มนี้จะเปลี่ยนงานเป็นส่งแล้วให้ทันที');
  if (action.kind === 'later') {
    return text(await morningReminders(deps, user.user_id)
      ? 'รับทราบครับ ถ้ายังไม่ได้ส่ง พรุ่งนี้ 08:00 ผมจะเตือนอีกครั้ง'
      : 'รับทราบครับ ส่งเสร็จเมื่อไหร่ บอกผมใน LINE หรือเปลี่ยนเป็นส่งแล้วในแอปได้เลยครับ');
  }
  const nowIso = deps.now().toISOString();
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await deps.loadJob(user.user_id, action.jobId);
    if (!row) return text('ไม่พบงานนี้แล้วครับ อาจถูกลบหรือย้ายไปแล้ว ดูรายการล่าสุดในแอปได้ครับ');
    const name = row.data.name || 'งานนี้';
    const result = applyDelivered(row.data, nowIso);
    if ('error' in result) return text(`"${name}" เปลี่ยนเป็นส่งแล้วไว้ก่อนแล้วครับ`);
    if (await deps.saveJob(user.user_id, action.jobId, row.version, result)) {
      if (result.pending <= 0) return text(`เรียบร้อยครับ เปลี่ยน "${name}" เป็นส่งแล้ว`);
      const promise = await morningReminders(deps, user.user_id) ? 'ถึงวันรับเงินแล้วผมจะเตือนให้ครับ' : 'ดูวันรับเงินได้ในแอปครับ';
      return text(`เรียบร้อยครับ เปลี่ยน "${name}" เป็นส่งแล้ว\nยอดรอรับ ${baht(result.pending)} ${promise}`);
    }
  }
  return text('งานนี้เพิ่งถูกแก้จากอีกเครื่องครับ กรุณากดอีกครั้ง หรือเปลี่ยนในแอป');
}
