import type { Job } from './types.js';
import { partsOf } from './jobParts.js';
import { paidInFull } from './workStages.js';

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

/**
 * A job as the screens and เลขา take it: saved as delivered and paid in full, but with งานย่อย still to send, it is work in progress
 * (owner, 2026-12-23, of a job at ส่งแล้ว 0/12 that stood under ปิดงานแล้ว: "ทำไมกำลังทำ มันไม่ขึ้นโปรเจคกู"). Such jobs were finished by the
 * payment before finishedStage looked at the pieces. Nothing is saved by this; the job's next change saves it so. A delivery day that is
 * only the day the money came was filled in by the payment, and is no deadline. While money is owed the job stays where it is asked for.
 */
export function asWorkStands<T extends Job>(job: T): T {
  if (job.isPosted === false || !partsLeft(job) || !paidInFull(job)) return job;
  return { ...job, isPosted: false, stageByHand: true, ...(job.postDate && job.postDate.slice(0, 10) === job.payDate?.slice(0, 10) ? { postDate: '' } : {}) };
}
/** The same list when nothing in it changes. */
export function jobsAsWorkStands<T extends Job>(jobs: readonly T[]): T[] {
  const shown = jobs.map(asWorkStands);
  return shown.every((job, at) => job === jobs[at]) ? jobs as T[] : shown;
}
