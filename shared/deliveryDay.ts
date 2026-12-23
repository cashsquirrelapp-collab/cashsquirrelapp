// The day a job is to be delivered, and when it is late (owner, 2026-12-23, of two jobs taken up again that said "15 ธ.ค. · เลย 8 วัน":
// "มันเลยกำหนดส่งงานยังไงทั้งที่กูส่งแล้ว ... กูแค่ตั้งเตือนไว้ 15 ธันวาเฉยๆ ... มันแค่เป็นการแจ้งเตือนเฉยๆ"). Late is only for work never
// sent, past the day the person gave for sending it. A reminder's day (remindAt) is never that day, and the day a job
// went out before it was taken up again is history: it stays on the job for its month and credit term, and nothing counts from it.

export interface DayJob {
  isPosted?: boolean; postDate?: string | null;
  /** The day it had been delivered on when it was taken up again; null once a new day was given. */
  sentBefore?: string | null;
  stageByHand?: boolean;
  parts?: readonly { sent?: boolean }[];
  /** Only on a งานย่อย drawn as a job (partAsJob): the job it belongs to is closed. */
  ofClosed?: boolean;
}

const keyOf = (value: unknown): string => (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '');
/** Jobs taken up again until this day kept no `sentBefore`: the person's own switch back to work says it for them. */
const UNMARKED_UNTIL = '2026-12-23';

/** The day on a job in progress is the one it already went out on. */
export function oldDelivery(job: DayJob): boolean {
  const day = keyOf(job.postDate);
  if (!day || job.isPosted !== false) return false;
  return job.sentBefore === undefined ? job.stageByHand === true && day <= UNMARKED_UNTIL : keyOf(job.sentBefore) === day;
}

/** The day to show: when it was delivered, or when it is to be; '' with none. */
export const deliveryDayOf = (job: DayJob): string => (oldDelivery(job) ? '' : keyOf(job.postDate));

/** The day the work still has to go out by, the only one that can be late; '' with none, with every งานย่อย ticked ส่งแล้ว, or on a งานย่อย of a closed job. */
export const dueDay = (job: DayJob): string => (job.isPosted !== false || job.ofClosed || (job.parts?.length && job.parts.every(part => part.sent)) ? '' : deliveryDayOf(job));

/** Goes with a day the person gives a job, also when it is the same day again. */
export const dayGiven = (job: DayJob): { sentBefore?: null } => (oldDelivery(job) ? { sentBefore: null } : {});
