import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { ArrowRight, Pencil, Trash2 } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { jobNetReceivable } from '../../../../shared/wht';
import { formatCurrency } from '../../utils';
import { ownStageOf, stageIdOf, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { endsOf, paymentOf } from './boardData';
import { JobFields, JobTitle, ValueField, useSavedLine, type JobEditing } from './JobFields';
import { JobWorkArea } from './JobWorkArea';
import { JobParts, PARTS_START, PartPage, partAt, type PartsTools } from './JobParts';
import { StagePicker } from './StagePicker';
import { JobCover } from './JobPicture';
import { AddCover, CoverButton, CoverChoice, coverWords } from './JobDress';
import { JobSheetRow } from './JobSheetRow';
import type { BoardCoverId } from '../../../../shared/boardLook';

import { tr } from '../../i18n/tr';
// A job opened on a phone from any view of ตารางงาน: a sheet from the bottom, set like a statement (owner, 2026-10-21:
// "ทางการมากกว่านี้"), with its สถานะงาน to choose, its brief to write and its files (2026-12-18), and since the same day every
// fact changed where it is, as on computers (JobFields.tsx). It is pulled down by its top only, so the brief can be
// scrolled and its words selected. Computers have CalendarJobPeek.tsx.

export interface JobWork { stages: readonly WorkStage[]; names: GroupNames; onStage: (jobId: string, stageId: string) => void; onAddStage?: (label: string, jobId: string) => void; onSaveNote: (job: Job, note: string) => void }

interface SheetProps { /** The job's own photograph, as on its card. */ picture?: BoardCoverId; /** Jobs get a picture by themselves (แต่งบอร์ด). */ autoPictures?: boolean; work?: JobWork; editing?: JobEditing; parts?: PartsTools; /** Open on this piece of the job. */ openPart?: string | null; /** Absent in หน้างาน itself. */ onOpenInJobs?: (job: Job) => void; onEdit: (job: Job) => void; onDelete: (job: Job) => void }

export function JobPeekSheet({ job, onClose, ...rest }: SheetProps & { job: Job | null; onClose: () => void }) {
  const pull = useDragControls();
  React.useEffect(() => {
    if (!job) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [job, onClose]);

  return createPortal(
    <AnimatePresence>
      {job && (
        <div className="fixed inset-0 z-[200]" key="job-peek">
          <motion.div
            className="absolute inset-0 bg-black/40 backdrop-blur-[3px]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog" aria-modal="true" aria-label={job.name}
            className="absolute inset-x-0 bottom-0"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 26, stiffness: 240 }}
            drag="y" dragListener={false} dragControls={pull} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 90 || info.velocity.y > 600) onClose(); }}
          >
            <PhoneJobCard key={`${job.id}:${rest.openPart ?? ''}`} job={job} onPull={event => pull.start(event)} {...rest} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function PhoneJobCard({ job, picture, autoPictures, work, editing, parts, openPart = null, onPull, onOpenInJobs, onEdit, onDelete }: SheetProps & { job: Job; onPull: (event: React.PointerEvent) => void }) {
  const net = jobNetReceivable(job), received = job.received || 0, pending = Math.max(0, job.pending || 0), payment = paymentOf(job);
  const badge = { paid: { cls: 'done', label: tr("รับเงินครบแล้ว") }, partial: { cls: 'partial', label: tr("รับบางส่วน") }, unpaid: { cls: 'pending', label: tr("ยังไม่ได้รับเงิน") } }[payment];
  const share = net > 0 ? Math.min(1, received / net) : 0;
  const flush = React.useRef<() => void>(() => {});
  const { apply, line } = useSavedLine(job, editing);
  const [at, go] = React.useState({ ...PARTS_START, part: openPart });
  const part = parts && partAt(job, at);
  const [dressing, setDressing] = React.useState(false), canDress = Boolean(editing && !part);
  const pull = <div className={`ksm-peek-pull${picture ? ' has-cover' : ''}`} onPointerDown={onPull}><JobCover picture={picture} /><span className="ksm-peek-grip" aria-hidden="true" />{canDress && picture && <CoverButton open={dressing} onToggle={() => setDressing(now => !now)} />}</div>;
  if (parts && part) return <div className="ksm ksm-peek">{pull}<PartPage phone job={job} part={part} tools={parts} apply={apply} at={at} onGo={go} line={line} /></div>;
  return (
    <div className="ksm ksm-peek">
      {pull}
      {canDress && !picture && <AddCover open={dressing} onToggle={() => setDressing(now => !now)} />}
      {canDress && dressing && <CoverChoice picture={picture} chosen={Boolean(job.cover)} auto={autoPictures} onChoose={cover => apply({ cover }, coverWords(cover, autoPictures))} />}
      <header className="ksm-peek-titlerow">
        <div className="min-w-0 flex-1"><JobTitle job={job} apply={apply} disabled={!editing} /></div>
        <span className={`ksm-peek-status is-${badge.cls}`}>{badge.label}</span>
      </header>
      {line}
      {work && <div className="ksm-peek-stage"><StagePicker stages={work.stages} current={ownStageOf(job, work.stages)} ends={endsOf(work.names, job)} group={stageIdOf(job, work.stages)} onPick={stageId => work.onStage(job.id, stageId)} onAdd={work.onAddStage && (label => work.onAddStage?.(label, job.id))} /></div>}
      <section className="ksm-peek-sum" aria-label={tr("ยอดเงินของงาน")}>
        <div className="ksm-peek-value"><small>{tr("มูลค่างาน")}</small>{editing ? <ValueField job={job} apply={apply} big /> : <strong>{formatCurrency(job.value || 0)}</strong>}</div>
        <div className="ksm-peek-bar" role="img" aria-label={tr("รับแล้ว {0} จาก {1}", formatCurrency(received), formatCurrency(net))}><i style={{ width: `${Math.round(share * 100)}%` }} /></div>
        <div className="ksm-peek-split">
          <div><small>{tr("รับแล้ว")}</small><b className="is-received">{formatCurrency(received)}</b></div>
          <div><small>{tr("ค้างรับ")}</small><b className={pending > 0 ? 'is-owed' : ''}>{formatCurrency(pending)}</b></div>
        </div>
      </section>
      <div className="ksm-peek-rows"><JobFields phone job={job} editing={editing} apply={apply} /><JobSheetRow phone job={job} /></div>
      {parts && <JobParts phone job={job} tools={parts} apply={apply} at={at} onGo={go} />}
      {work ? <div className="ksm-peek-work"><JobWorkArea job={job} onSaveNote={work.onSaveNote} flush={flush} phone /></div> : job.note && <p className="ksm-peek-note">{tr("หมายเหตุ: {0}", job.note)}</p>}
      <div className="ksm-peek-actions">
        {onOpenInJobs && <button type="button" className="ksm-primary" onClick={() => { flush.current(); onOpenInJobs(job); }}>{tr("ดูในหน้างาน")}{' '}<ArrowRight className="h-4 w-4" aria-hidden /></button>}
        <div className="ksm-peek-more">
          <button type="button" className="ksm-peek-btn" onClick={() => { flush.current(); onEdit(job); }}><Pencil className="h-4 w-4" aria-hidden />{tr("แก้ไขงาน")}</button>
          <button type="button" className="ksm-peek-btn is-danger" onClick={() => onDelete(job)}><Trash2 className="h-4 w-4" aria-hidden />{tr("ลบงาน")}</button>
        </div>
      </div>
    </div>
  );
}
