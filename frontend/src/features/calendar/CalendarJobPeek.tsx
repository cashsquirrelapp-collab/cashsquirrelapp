import React from 'react';
import { ArrowRight, CircleDot, Pencil, Trash2 } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { NO_STAGE, ownStageOf, stageIdOf, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { JobFields, JobTitle, useSavedLine, type Apply, type JobEditing } from './JobFields';
import { JobWorkArea } from './JobWorkArea';
import { JobParts, PARTS_START, PartBar, PartPage, partAt, type PartsAt, type PartsTools } from './JobParts';
import { endsOf } from './boardData';
import { CenterPeek, PeekRow } from './CenterPeek';
import { StageField, type StageEditing } from './StageMenu';
import { useRemoval } from './RemoveMenu';
import { JobCover } from './JobPicture';
import { AddCover, CoverButton, CoverChoice, coverWords } from './JobDress';
import { JobSheetRow } from './JobSheetRow';
import type { BoardCoverId } from '../../../../shared/boardLook';
import { tr } from '../../i18n/tr';

// A job opened on computers, from any view of ตารางงาน, as a window in the middle of the screen (owner, 2026-12-18: "ขึ้นเป็น
// จอสี่เหลี่ยมตรงกลาง"), with a button that makes it fill the screen: the facts, each changed where it is (JobFields.tsx), and
// the brief with the work files (JobWorkArea.tsx), beside each other once there is room. A job sold as a lot holds its pieces
// here too, each one a page in the same window (JobParts.tsx).

interface PageProps {
  stages: readonly WorkStage[];
  names: GroupNames;
  onStage?: (jobId: string, stageId: string) => void;
  onAddStage?: (label: string, jobId: string) => void;
  stageEditing?: StageEditing;
  editing?: JobEditing;
  parts?: PartsTools;
  /** Open on this piece of the job. */
  openPart?: string | null;
  /** Absent in หน้างาน itself. */
  onOpenInJobs?: (job: Job) => void;
  onEdit: (job: Job) => void;
  onDelete: (job: Job) => void;
  onSaveNote: (job: Job, note: string) => void;
  /** Jobs get a picture by themselves (แต่งบอร์ด). */
  autoPictures?: boolean;
}

export function CalendarJobPeek({ job, picture, onClose, ...page }: PageProps & { job: Job | null; /** The job's own photograph, as on its card. */ picture?: BoardCoverId; onClose: () => void }) {
  const shown = React.useRef<{ job: Job; picture?: BoardCoverId } | null>(null);
  if (job) shown.current = { job, picture };
  const item = job ?? shown.current?.job ?? null;
  const { apply, line } = useSavedLine(item, page.editing);
  // The piece being looked at, if any: on the window's top line and in the page under it. Forgotten once the window is opened again.
  const key = `${item?.id ?? ''}:${page.openPart ?? ''}`, isOpen = Boolean(job);
  const [held, setHeld] = React.useState<{ key: string; at: PartsAt }>({ key: '', at: PARTS_START });
  React.useLayoutEffect(() => { if (isOpen) setHeld({ key: '', at: PARTS_START }); }, [isOpen]);
  const at = held.key === key ? held.at : { ...PARTS_START, part: page.openPart ?? null };
  const go = (next: PartsAt) => setHeld({ key, at: next });
  const part = item && page.parts && partAt(item, at);
  const worn = shown.current?.picture, cover = worn && <JobCover picture={worn} />;
  const [dressing, setDressing] = React.useState(false);
  React.useLayoutEffect(() => { setDressing(false); }, [key, isOpen]);
  const canDress = Boolean(page.editing && !part);
  return (
    <CenterPeek open={isOpen} onClose={onClose} label={item?.name ?? tr("งาน")} testId="calendar-job-peek" expandable covered={Boolean(cover)}
      tools={canDress && (cover ? <CoverButton open={dressing} onToggle={() => setDressing(now => !now)} /> : <AddCover open={dressing} onToggle={() => setDressing(now => !now)} />)}
      bar={item && part && page.parts ? <PartBar key={part.id} job={item} part={part} tools={page.parts} apply={apply} at={at} onGo={go} line={line} /> : line}>
      {item && <JobPage key={key} job={item} apply={apply} at={at} go={go} cover={cover} {...page}
        dress={canDress && dressing && <CoverChoice picture={worn} chosen={Boolean(item.cover)} auto={page.autoPictures} onChoose={cover => apply({ cover }, coverWords(cover, page.autoPictures))} />} />}
    </CenterPeek>
  );
}

function JobPage({ job, apply, stages, names, onStage, onAddStage, stageEditing, editing, parts, at, go, onOpenInJobs, onEdit, onDelete, onSaveNote, cover, dress }: PageProps & { job: Job; apply: Apply; at: PartsAt; go: (at: PartsAt) => void; cover?: React.ReactNode; dress?: React.ReactNode }) {
  const flush = React.useRef<() => void>(() => {});
  const take = useRemoval();
  const part = parts && partAt(job, at);
  if (parts && part) return <PartPage job={job} part={part} tools={parts} apply={apply} at={at} onGo={go} cover={cover} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Anywhere on the page that is not a field of its own; a link and the brief keep the browser's list. */}
      <div className="wb-page" {...take.rightClick(job.name, on => (on.closest('a, .wb-note') ? [] : [{ label: tr("ลบงาน"), run: () => onDelete(job) }]))}>
        {cover}
        <div className="wb-page-in">
          <div>
            {dress}
            <JobTitle job={job} apply={apply} disabled={!editing} />
            <JobFields job={job} editing={editing} apply={apply} stage={
              <PeekRow icon={CircleDot} label={tr("สถานะงาน")} clear={onStage && ownStageOf(job, stages) && { label: tr("ล้างสถานะ"), clears: true, run: () => onStage(job.id, NO_STAGE) }}><StageField stages={stages} current={ownStageOf(job, stages)} ends={endsOf(names, job)} group={stageIdOf(job, stages)} disabled={!onStage} editing={stageEditing} label={tr("สถานะของ {0}", job.name)} onPick={stageId => onStage?.(job.id, stageId)} onAdd={onAddStage && (label => onAddStage(label, job.id))} /></PeekRow>
            } />
            <JobSheetRow job={job} />
          </div>
          {parts && <JobParts job={job} tools={parts} apply={apply} at={at} onGo={go} />}
          <JobWorkArea job={job} onSaveNote={onSaveNote} flush={flush} />
        </div>
      </div>
      {take.menu}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-brand-border px-7 py-3">
        <button type="button" onClick={() => onDelete(job)} className="mr-auto inline-flex h-10 items-center gap-1.5 rounded-xl px-3 -ml-3 text-[13px] font-medium text-[#C43A3A] transition-colors hover:bg-[#FDEEEE] cursor-pointer dark:text-[#F19A9A] dark:hover:bg-[#F19A9A]/10"><Trash2 className="h-4 w-4" aria-hidden="true" />{tr("ลบงาน")}</button>
        <button type="button" onClick={() => { flush.current(); onEdit(job); }} className={`${uiSecondaryButton} h-10 gap-1.5 px-4 text-[13px]`}><Pencil className="h-4 w-4" aria-hidden="true" />{tr("แก้ไขงาน")}</button>
        {onOpenInJobs && <button type="button" onClick={() => { flush.current(); onOpenInJobs(job); }} className={`${uiPrimaryButton} h-10 gap-1.5 px-4 text-[13px]`}>{tr("ดูในหน้างาน")}<ArrowRight className="h-4 w-4" aria-hidden="true" /></button>}
      </div>
    </div>
  );
}
