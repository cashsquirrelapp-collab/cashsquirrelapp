import React from 'react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, SENT_STAGE, type GroupNames, stageBefore, stageIdOf, stagePatch, withStage, type WorkStage } from '../../../../shared/workStages';
import { calculatePayDate, toLocalDateKey } from '../../utils';
import { JobDeliveryDialog } from '../jobs/JobDeliveryDialog';
import { leftToReceive } from './boardData';
import { stageWords } from './StageTag';
import { tr } from '../../i18n/tr';

// Changing a job's สถานะงาน from the board, the table or the job's page, with เลิกทำ. It is the person's own word, so it
// changes nothing else. ส่งงานแล้ว is not one of them but a delivery, so it works as it does in หน้างาน: at once when the job
// has its day (or is already paid), and with the day and the credit term asked first when it has not.
// A typed name is added to the account's list, where it stays for every job, and the job it was typed on takes it.
// On the job's own page and in the table the status in sight shows the change and undoes it, so nothing is said over it (`here`).

export type MoveNotice = { title: string; message: string; quiet?: boolean; action?: { label: string; onClick: () => void } };

export function useStageMove({ jobs, stages, names, onMoveJob, onChangeStages }: {
  jobs: readonly Job[]; stages: readonly WorkStage[]; names: GroupNames;
  onMoveJob?: (jobId: string, patch: Partial<Job>, notice: MoveNotice) => void;
  onChangeStages?: (stages: WorkStage[]) => void;
}) {
  const [delivering, setDelivering] = React.useState<Job | null>(null);
  const apply = (job: Job, patch: Partial<Job>, before: Partial<Job>, label: string | null, quiet = false) => onMoveJob?.(job.id, patch, {
    quiet, title: label === null ? tr("เอาสถานะออกแล้ว") : tr("ย้ายไป {0} แล้ว", label), message: job.name,
    action: { label: tr("เลิกทำ"), onClick: () => onMoveJob(job.id, before, { title: tr("ย้ายกลับแล้ว"), message: job.name }) },
  });
  const deliver = (job: Job, values: Partial<Job>) => {
    const before: Partial<Job> = {
      ...stageBefore(job), isPosted: job.isPosted !== false, stageByHand: job.stageByHand === true, postDate: job.postDate, creditTerm: job.creditTerm, excludeHolidays: job.excludeHolidays, payDate: job.payDate,
      // Old jobs saved while in progress may carry nothing owed; putting that back would look like a payment.
      ...((job.pending || 0) > 0 || leftToReceive(job) === 0 ? { pending: job.pending } : {}),
    };
    apply(job, { isPosted: true, stageByHand: true, workStageSent: false, pending: leftToReceive(job), ...values }, before, stageWords({ id: SENT_STAGE, label: names.sent }));
  };
  const move = (jobId: string, stageId: string, here = false) => {
    const job = jobs.find(item => item.id === jobId);
    if (!job || !onMoveJob) return;
    const sent = job.isPosted !== false, now = stageIdOf(job, stages);
    // Without a status a delivered job is in ส่งงานแล้ว, never back in progress: the delivery is taken back in หน้างาน.
    if (now === stageId || (sent && now === SENT_STAGE && stageId === NO_STAGE)) return;
    if (stageId === SENT_STAGE && !sent) {
      if (job.postDate || leftToReceive(job) <= 0) deliver(job, job.postDate ? {} : { postDate: job.payDate || toLocalDateKey() });
      else setDelivering(job);
      return;
    }
    const stage = stages.find(item => item.id === stageId);
    if (stage || stageId === NO_STAGE || stageId === SENT_STAGE) apply(job, stagePatch(job, stageId), stageBefore(job), stage?.label ?? null, here);
  };
  const add = (label: string, jobId?: string, here = false) => {
    const made = withStage(stages, label);
    if (!made || !onChangeStages) return;
    if (made.stages !== stages) onChangeStages([...made.stages]);
    const job = jobs.find(item => item.id === jobId);
    if (job && stageIdOf(job, stages) !== made.stage.id) apply(job, stagePatch(job, made.stage.id), stageBefore(job), made.stage.label, here);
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
