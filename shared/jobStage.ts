import type { Job } from './types.js';

type StageJob = Pick<Job, 'isPosted' | 'postDate'>;

/**
 * Money received in full finishes the job (owner, 2026-12-01: "กดรับเงินแล้วแต่ยังสถานะกำลังทำ ... ถ้าได้เงินแล้วก็ต้องขึ้นรับเงิน
 * ทั้งหมด"): the fields that move a job in progress to เสร็จแล้ว. A job with no delivery date takes the day the money came.
 * The person can switch it back to กำลังทำ (a client who paid before delivery) without touching the money.
 */
export function finishedStage(job: StageJob, paidOn: string): Partial<Pick<Job, 'isPosted' | 'postDate'>> {
  return job.isPosted === false ? { isPosted: true, postDate: job.postDate || paidOn } : {};
}

/** The same where nobody is shown a choice (LINE, เลขา, the sheet): a delivery day still ahead is kept, with its reminder. */
export function finishedStageQuietly(job: StageJob, paidOn: string): Partial<Pick<Job, 'isPosted' | 'postDate'>> {
  return job.postDate && job.postDate > paidOn ? {} : finishedStage(job, paidOn);
}
