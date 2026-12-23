import type { Job } from './types.js';
import { todayInBangkok } from './dueJobs.js';
import { partsOf } from './jobParts.js';
import { isAfterDelivery, ownStageOf, paidInFull, type WorkStage } from './workStages.js';

type StageJob = Pick<Job, 'isPosted' | 'postDate' | 'parts'>;

/** Its งานย่อย that are not ticked ส่งแล้ว. */
export const partsLeft = (job: Pick<Job, 'parts'>): number => partsOf(job).filter(part => !part.sent).length;

/**
 * Money received in full finishes the job (owner, 2026-12-01: "กดรับเงินแล้วแต่ยังสถานะกำลังทำ ... ถ้าได้เงินแล้วก็ต้องขึ้นรับเงิน
 * ทั้งหมด"): the fields that move a job in progress to เสร็จแล้ว. A job with no delivery date takes the day the money came.
 * The person can switch it back to กำลังทำ (a client who paid before delivery) without touching the money.
 * Not while งานย่อย are still to send: the pieces say themselves that the work goes on (owner, 2026-12-23).
 */
export function finishedStage(job: StageJob, paidOn: string): Partial<Pick<Job, 'isPosted' | 'postDate'>> {
  return job.isPosted === false && !partsLeft(job) ? { isPosted: true, postDate: job.postDate || paidOn } : {};
}

/** The same where nobody is shown a choice (LINE, เลขา, the sheet): a delivery day still ahead is kept, with its reminder. */
export function finishedStageQuietly(job: StageJob, paidOn: string): Partial<Pick<Job, 'isPosted' | 'postDate'>> {
  return job.postDate && job.postDate > paidOn ? {} : finishedStage(job, paidOn);
}

/** The whole job said to be delivered: the pieces not ticked yet went out with it, that day. Their statuses stay, as with any tick. */
export function partsSentWithJob(job: Pick<Job, 'parts'>, day: string): Partial<Pick<Job, 'parts'>> {
  return partsLeft(job) ? { parts: partsOf(job).map(part => (part.sent ? part : { ...part, sent: true, sentDate: day, stageSent: true })) } : {};
}

/** A delivered job taken up again. The day it went out stays on it as that, and is no deadline (deliveryDay.ts); one still ahead is the plan it always was. */
export function backToWork(job: Pick<Job, 'postDate'>, today = todayInBangkok()): Partial<Job> {
  const day = job.postDate?.slice(0, 10);
  return { isPosted: false, stageByHand: true, workStageSent: false, ...(day ? { sentBefore: day <= today ? day : null } : {}) };
}

/** Whether a status chosen now takes the job up again: it is delivered, and the status is a word of the work itself. */
export const takesUpAgain = (job: Pick<Job, 'isPosted'>, stage: WorkStage | null | undefined): boolean => job.isPosted !== false && Boolean(stage) && !isAfterDelivery(stage!);

/**
 * A job as the screens and เลขา take it. Two kinds saved as delivered are work in progress: one whose status the person set back to a word of
 * the work after the delivery, paid or not (owner, 2026-12-23: "บางโปรเจกต์ที่กูปรับสถานะกลับมาเป็นกำลังทำ มันไม่เด้งเข้าในหมวดกำลังทำเลย"), and
 * one paid in full with งานย่อย still to send
 * (owner, 2026-12-23, of a job at ส่งแล้ว 0/12 that stood under ปิดงานแล้ว: "ทำไมกำลังทำ มันไม่ขึ้นโปรเจคกู"). Such jobs were finished by the
 * payment before finishedStage looked at the pieces; with money owed and no such status it stays where the money is asked for.
 * Nothing is saved by this; the job's next change saves it so.
 */
export function asWorkStands<T extends Job>(job: T, stages: readonly WorkStage[], today?: string): T {
  // In progress no status is "from after the delivery": left on, it would take the job up again at its next delivery.
  if (job.isPosted === false) return job.workStageSent ? { ...job, workStageSent: false } : job;
  const again = Boolean(job.workStageSent) && takesUpAgain(job, ownStageOf(job, stages));
  if (again) return { ...job, ...backToWork(job, today) };
  if (!partsLeft(job) || !paidInFull(job)) return job;
  // Finished only by the payment: a delivery day after it was still to come.
  return { ...job, ...backToWork(job, today), ...(job.postDate && job.payDate && job.postDate.slice(0, 10) > job.payDate.slice(0, 10) ? { sentBefore: null } : {}) };
}
/** The same list when nothing in it changes. */
export function jobsAsWorkStands<T extends Job>(jobs: readonly T[], stages: readonly WorkStage[]): T[] {
  const shown = jobs.map(job => asWorkStands(job, stages));
  return shown.every((job, at) => job === jobs[at]) ? jobs as T[] : shown;
}
