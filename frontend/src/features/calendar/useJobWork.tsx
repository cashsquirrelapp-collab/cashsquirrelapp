import React from 'react';
import type { AppSettings, Job } from '../../../../shared/types';
import { SENT_STAGE, groupNamesOf, renameGroup, stageIdOf, withStage, workStagesOf, type WorkStage } from '../../../../shared/workStages';
import { workTemplatesOf } from '../../../../shared/workBoard';
import { jobColumnsOf, partColumnsOf, type JobColumn } from '../../../../shared/jobColumns';
import { partAsJob, partsOf } from '../../../../shared/jobParts';
import { appointmentsOf, remindersInMonth } from '../../../../shared/appointments';
import { timedReminderCount } from '../../../../shared/jobReminders';
import { termsUsed } from '../../../../shared/jobExtras';
import type { ReminderAccess } from '../jobs/JobReminderField';
import { fieldsBefore } from '../jobs/jobFieldEdits';
import type { JobEditing } from './JobFields';
import type { PartsTools } from './JobParts';
import type { StageEditing } from './StageMenu';
import type { ColumnNotice, ColumnTools } from './JobColumns';
import { ExtrasDialog } from './ExtrasDialog';
import { useStageMove, type MoveNotice } from './useStageMove';
import { tr } from '../../i18n/tr';

// What a job can have done to it where it is seen: its status, its facts, its งานย่อย, คิดเงินเพิ่ม and the person's own columns. ตารางงาน and
// หน้างาน hold the same tools (owner, 2026-12-19: "มันไม่สามารถเพิ่มตรงหน้างานได้หรอ ... ทำไมมันต้องเข้าไปตารางปฏิทิน"), so a job is worked on
// the same way from either.

export interface JobWorkSource {
  settings: AppSettings;
  /** Saves a job's change; the notice carries its เลิกทำ. */
  onMoveJob?: (jobId: string, patch: Partial<Job>, notice: MoveNotice) => void;
  /** The account's own สถานะงาน; `quiet` when the new status is there to see, `order` where the columns stand. */
  onChangeStages?: (stages: WorkStage[], quiet?: boolean, order?: string[]) => void;
  onChangeStageNames?: (names: NonNullable<AppSettings['stageNames']>) => void;
  onDropTemplate?: (id: string) => void;
  /** The person's own columns (settings.jobColumns). */
  onChangeColumns?: (columns: JobColumn[], notice?: ColumnNotice) => void;
  /** Those of งานย่อย (settings.partColumns), shared by the pieces of every job. */
  onChangePartColumns?: (columns: JobColumn[], notice?: ColumnNotice) => void;
  jobTypes?: readonly string[];
  onAddJobType?: (label: string) => void;
  reminderAccess?: ReminderAccess;
}

export function useJobWork({ jobs, settings, phone, onOpenJob, onMoveJob, onChangeStages, onChangeStageNames, onDropTemplate, onChangeColumns, onChangePartColumns, jobTypes = [], onAddJobType, reminderAccess }: JobWorkSource & {
  jobs: readonly Job[]; phone: boolean; onOpenJob: (jobId: string, partId?: string) => void;
}) {
  const stages = React.useMemo(() => workStagesOf(settings), [settings]);
  const names = React.useMemo(() => groupNamesOf(settings), [settings]);
  const onRenameGroup = onChangeStageNames && ((id: string, typed: string) => onChangeStageNames(renameGroup(settings.stageNames, id, typed)));
  const { move, add, dialog: deliveryDialog } = useStageMove({ jobs, stages, names, onMoveJob, onChangeStages: onChangeStages && (next => onChangeStages(next, true)), onOpenJob });
  const onAddStage = onChangeStages ? add : undefined;
  // Where the status itself is in sight: the job's own page and the tables.
  const onStageHere = (jobId: string, stageId: string) => move(jobId, stageId, true);
  const onAddStageHere = onChangeStages && ((label: string, jobId?: string) => add(label, jobId, true));
  const stageEditing: StageEditing | undefined = onChangeStages && {
    save: next => onChangeStages(next, true),
    count: stageId => jobs.filter(job => stageIdOf(job, stages) === stageId).length,
  };
  // A status typed for a job that is still being typed in: on the list at once, so the job can take it.
  const newStage = onChangeStages && ((label: string) => {
    const made = withStage(stages, label);
    if (made && made.stages !== stages) onChangeStages([...made.stages], true);
    return made?.stage.id ?? null;
  });
  // A cell of a table shows what it was changed to, so only what is worth saying is said over it.
  const saveCell = (job: Job, patch: Partial<Job>, words?: string, canUndo = false) => {
    const before = fieldsBefore(job, patch);
    onMoveJob?.(job.id, patch, { quiet: !words, title: words ?? '', message: job.name, action: canUndo ? { label: tr("เลิกทำ"), onClick: () => onMoveJob(job.id, before, { plain: true, title: tr("ย้ายกลับแล้ว"), message: job.name }) } : undefined });
  };
  // Every field of a job changed on its own page (owner, 2026-12-18); the page says it is kept, so nothing is said over it.
  const jobsNow = React.useRef(jobs);
  jobsNow.current = jobs;
  const columns = React.useMemo(() => jobColumnsOf(settings), [settings]);
  const columnTools: ColumnTools | undefined = onMoveJob && { columns, jobs, onChange: onChangeColumns };
  const jobEditing: JobEditing | undefined = onMoveJob && {
    save: (jobId, patch, back) => {
      jobsNow.current = jobsNow.current.map(job => (job.id === jobId ? { ...job, ...patch } : job));
      onMoveJob(jobId, patch, { quiet: true, plain: back, title: tr("บันทึกการแก้ไขแล้ว"), message: '' });
    },
    termsUsed: job => termsUsed(jobs, job),
    types: jobTypes, onAddType: onAddJobType, reminder: reminderAccess,
    remindersUsed: (month, jobId) => timedReminderCount([...jobs, ...remindersInMonth(appointmentsOf(settings), month)], month, jobId),
    columns: columnTools,
  };
  // งานย่อย of a job sold as a lot (owner, 2026-12-19), worked on with the same statuses.
  const templates = React.useMemo(() => workTemplatesOf(settings), [settings]);
  const partColumns = React.useMemo(() => partColumnsOf(settings), [settings]);
  const pieces = React.useMemo(() => (partColumns.length ? jobs.flatMap(job => partsOf(job).map(part => partAsJob(part))) : []), [jobs, partColumns]);
  const partsTools: PartsTools | undefined = onMoveJob && {
    columns: { columns: partColumns, jobs: pieces, onChange: onChangePartColumns, pieces: true },
    stages, names, order: settings.stageOrder, templates, onDropTemplate, stageEditing, onDeliver: job => move(job.id, SENT_STAGE),
    latest: jobId => jobsNow.current.find(job => job.id === jobId), termsUsed: job => termsUsed(jobs, job),
  };
  // คิดเงินเพิ่ม straight from a card or a row, without opening the job.
  const [extrasOn, setExtrasOn] = React.useState<string | null>(null);
  const extrasDialog = jobEditing && <ExtrasDialog job={jobs.find(job => job.id === extrasOn) ?? null} jobs={jobs} phone={phone} save={jobEditing.save} onClose={() => setExtrasOn(null)} />;
  return {
    jobsNow, stages, names, columns, columnTools, onRenameGroup, moveStage: move, onStageHere, onAddStage, onAddStageHere, stageEditing, newStage, saveCell, jobEditing, partsTools,
    saveNote: (job: Job, note: string) => jobEditing?.save(job.id, { note }), openExtras: (job: Job) => setExtrasOn(job.id),
    /** Drawn once on the page, whatever was pressed. */
    dialogs: <>{deliveryDialog}{extrasDialog}</>,
  };
}
export type JobWorkTools = ReturnType<typeof useJobWork>;
