import React from 'react';
import type { Job } from '../../../../shared/types';
import { extrasEdit, extrasTotal, stageExtras } from '../../../../shared/jobExtras';
import { backToWork, partsLeft, partsSentWithJob, takesUpAgain } from '../../../../shared/jobStage';
import { NO_STAGE, PAID_STAGE, SENT_STAGE, isEnd, isGroup, paidInFull, type GroupNames, stageBefore, stageIdOf, stagePatch, withStage, type WorkStage } from '../../../../shared/workStages';
import { calculatePayDate, formatCurrency, toLocalDateKey } from '../../utils';
import { fieldsBefore, paidEdit, unpaidEdit } from '../jobs/jobFieldEdits';
import { JobDeliveryDialog } from '../jobs/JobDeliveryDialog';
import { leftToReceive } from './boardData';
import { stageWords } from './StageTag';
import { tr } from '../../i18n/tr';

// Changing a job's สถานะงาน from the board, the table or the job's page, with เลิกทำ. It is the person's own word, so it
// changes nothing else, unless the person gave the status an amount (คิดเงินเพิ่ม, shared/jobExtras.ts) or the job was delivered: a word of
// the work takes it up again (shared/jobStage.ts). ส่งงานแล้ว is not one of them but a delivery, so it works as it does in หน้างาน: at once when the job
// has its day (or is already paid), and with the day and the credit term asked first when it has not.
// รับเงินแล้ว is a delivery with all the money in, today (owner, 2026-12-19: "กดเปลี่ยนสถานะได้เลยทันที"); taken from there back to
// ส่งงานแล้ว the money is not in after all. Both with เลิกทำ.
// A typed name is added to the account's list, where it stays for every job, and the job it was typed on takes it.
// On the job's own page and in the table the status in sight shows the change and undoes it, so nothing is said over it (`here`).

/** `plain`: not news, even when it leaves the job paid. */
export type MoveNotice = { title: string; message: string; quiet?: boolean; plain?: boolean; action?: { label: string; onClick: () => void } };

/** What a status that holds an amount adds to a job moved to it, or to the job of a piece moved to it (`from`); nothing for the others. */
export function stageMoney(job: Job, stage: WorkStage | null | undefined, from?: string): { patch: Partial<Job>; words: string } | null {
  const extras = stageExtras(job, stage, from), edit = extras && extrasEdit(job, extras, toLocalDateKey());
  if (!edit?.patch) return null;
  return { patch: edit.patch, words: tr("คิดเงินเพิ่ม {0}", formatCurrency(extrasTotal(edit.patch) - extrasTotal(job))) };
}

export function useStageMove({ jobs, stages, names, onMoveJob, onChangeStages, onOpenJob }: {
  jobs: readonly Job[]; stages: readonly WorkStage[]; names: GroupNames;
  onMoveJob?: (jobId: string, patch: Partial<Job>, notice: MoveNotice) => void;
  onChangeStages?: (stages: WorkStage[]) => void;
  /** A job paid in instalments: they are received one by one, on the job. */
  onOpenJob?: (jobId: string) => void;
}) {
  const [delivering, setDelivering] = React.useState<Job | null>(null);
  const apply = (job: Job, patch: Partial<Job>, before: Partial<Job>, label: string | null, quiet = false, money: string | null = null, also: string | null = null) => onMoveJob?.(job.id, patch, {
    // Money is always said, also where the status in sight shows the move.
    quiet: quiet && !money, plain: Boolean(money), title: label === null ? tr("เอาสถานะออกแล้ว") : tr("ย้ายไป {0} แล้ว", label), message: [job.name, money, also].filter(Boolean).join(' · '),
    action: { label: tr("เลิกทำ"), onClick: () => onMoveJob(job.id, before, { plain: true, title: tr("ย้ายกลับแล้ว"), message: job.name }) },
  });
  const endWords = (paid: boolean) => stageWords(paid ? { id: PAID_STAGE, label: names.paid } : { id: SENT_STAGE, label: names.sent });
  const put = (job: Job, stageId: string, stage: WorkStage | undefined, here: boolean) => {
    const money = stageMoney(job, stage);
    // A delivered job without a status is in ส่งงานแล้ว or รับเงินแล้ว, whichever its money says.
    const label = stage?.label ?? (isEnd(stageId) ? endWords(paidInFull(job)) : null);
    // A delivered job given a status of the work is in progress again. It leaves the finished ones, so that is said wherever it was pressed.
    const again = takesUpAgain(job, stage);
    apply(job, { ...stagePatch(job, stageId), ...(again ? backToWork(job) : {}), ...money?.patch },
      { ...stageBefore(job), ...(again ? { isPosted: true, stageByHand: job.stageByHand === true, sentBefore: job.sentBefore ?? null } : {}), ...(money ? fieldsBefore(job, money.patch) : {}) },
      label, here && !again, money?.words, again ? tr("กลับเป็นกำลังทำ") : null);
  };
  // Said to be delivered as a whole, the pieces left are ticked with it, and that is said.
  const partsWords = (job: Job) => (partsLeft(job) ? tr("งานย่อยส่งครบ") : null);
  const deliver = (job: Job, given: Partial<Job>) => {
    const values = { ...given, ...partsSentWithJob(job, toLocalDateKey()) };
    const before: Partial<Job> = {
      ...fieldsBefore(job, values), ...stageBefore(job), isPosted: job.isPosted !== false, stageByHand: job.stageByHand === true, postDate: job.postDate, creditTerm: job.creditTerm, excludeHolidays: job.excludeHolidays, payDate: job.payDate,
      // Old jobs saved while in progress may carry nothing owed; putting that back would look like a payment.
      ...((job.pending || 0) > 0 || leftToReceive(job) === 0 ? { pending: job.pending } : {}),
    };
    apply(job, { isPosted: true, stageByHand: true, workStageSent: false, pending: leftToReceive(job), ...values }, before, endWords(paidInFull({ ...job, ...values })), false, null, partsWords(job));
  };
  const move = (jobId: string, stageId: string, here = false) => {
    const job = jobs.find(item => item.id === jobId);
    if (!job || !onMoveJob) return;
    const sent = job.isPosted !== false, now = stageIdOf(job, stages);
    // Without a status a delivered job is in one of the two ends, never back in progress: the delivery is taken back in หน้างาน.
    if (now === stageId || (isEnd(now) && stageId === NO_STAGE)) return;
    if (stageId === PAID_STAGE && !paidInFull(job)) {
      const paid = paidEdit(job, toLocalDateKey());
      if (!paid) onOpenJob?.(job.id);
      else if (!sent) deliver(job, { ...paid, postDate: job.postDate || toLocalDateKey() });
      else { const values = { ...paid, ...partsSentWithJob(job, toLocalDateKey()) }; apply(job, { ...stagePatch(job, stageId), ...values }, { ...stageBefore(job), ...fieldsBefore(job, values) }, endWords(true), false, null, partsWords(job)); }
      return;
    }
    if (now === PAID_STAGE && stageId === SENT_STAGE) {
      const unpaid = unpaidEdit(job);
      if (unpaid) apply(job, unpaid, fieldsBefore(job, unpaid), endWords(false), false, tr("เปลี่ยนเป็นยังไม่รับเงินแล้ว"));
      else onOpenJob?.(job.id);
      return;
    }
    if (isEnd(stageId) && !sent) {
      if (job.postDate || leftToReceive(job) <= 0) deliver(job, job.postDate ? {} : { postDate: job.payDate || toLocalDateKey() });
      else setDelivering(job);
      return;
    }
    const stage = stages.find(item => item.id === stageId);
    if (stage || isGroup(stageId)) put(job, stageId, stage, here);
  };
  const add = (label: string, jobId?: string, here = false) => {
    const made = withStage(stages, label);
    if (!made || !onChangeStages) return;
    if (made.stages !== stages) onChangeStages([...made.stages]);
    const job = jobs.find(item => item.id === jobId);
    if (job && stageIdOf(job, stages) !== made.stage.id) put(job, made.stage.id, made.stage, here);
  };
  const dialog = (
    <JobDeliveryDialog job={delivering} defaultDate={toLocalDateKey()} paidInFull={false} onClose={() => setDelivering(null)}
      onSave={({ postDate, creditTerm, excludeHolidays }) => {
        const job = delivering;
        setDelivering(null);
        if (job) deliver(job, { postDate, creditTerm, excludeHolidays, payDate: calculatePayDate(postDate, creditTerm, excludeHolidays) });
      }} />
  );
  return { move, add, dialog };
}
