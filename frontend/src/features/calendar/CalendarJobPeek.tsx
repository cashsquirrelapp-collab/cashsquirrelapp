import React from 'react';
import { ArrowRight, BellRing, CalendarDays, CircleDollarSign, CircleDot, Clock, Pencil, Tag, User } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { jobNetReceivable } from '../../../../shared/wht';
import { reminderKindOf, reminderKindWords } from '../../../../shared/jobReminders';
import { formatCurrency, safeFormatThaiDate } from '../../utils';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { ownStageOf, type WorkStage } from '../../../../shared/workStages';
import { JobWorkArea } from './JobWorkArea';
import { PeekRow, SidePeek } from './SidePeek';
import { StageField, type StageEditing } from './StageMenu';
import { tr } from '../../i18n/tr';

// A job opened from the computer calendar as a page (owner, 2026-12-12: "กดเข้าไปดูเนื้อหางานได้แล้วก็ดูบรีฟได้ข้างใน"): its
// facts as properties, its สถานะงาน one press away, and below them the brief (the job's หมายเหตุ) and the work files
// (JobWorkArea, owner 2026-12-18). The whole job is edited in the job form; the page stays on the calendar.

export function CalendarJobPeek({ job, stages, onStage, onAddStage, editing, onClose, onOpenInJobs, onEdit, onSaveNote }: {
  job: Job | null;
  stages: readonly WorkStage[];
  onStage?: (jobId: string, stageId: string) => void;
  onAddStage?: (label: string, jobId: string) => void;
  editing?: StageEditing;
  onClose: () => void;
  onOpenInJobs: (job: Job) => void;
  onEdit: (job: Job) => void;
  onSaveNote: (job: Job, note: string) => void;
}) {
  const flush = React.useRef<() => void>(() => {});
  const shown = React.useRef<Job | null>(null);
  if (job) shown.current = job;
  const item = job ?? shown.current;
  const net = item ? jobNetReceivable(item) : 0;
  const received = item?.received || 0;
  const pending = Math.max(0, item?.pending || 0);
  const remind = item?.remindAt ? `${safeFormatThaiDate(item.remindAt.slice(0, 10))}${item.remindTime ? ` ${item.remindTime} ${tr("น.")} · ${tr(reminderKindWords(reminderKindOf(item), item.remindNote))}` : ''}` : null;
  return (
    <SidePeek open={Boolean(job)} onClose={onClose} label={item?.name ?? tr("งาน")} testId="calendar-job-peek" expandable>
      {item && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5 pt-1">
            <p className="text-[13px] text-brand-muted">{tr("งาน")}</p>
            <h2 className="mt-0.5 break-words text-[24px] font-semibold leading-[1.45] text-brand-text">{item.name}</h2>
            <div className="mt-3">
              <PeekRow icon={User} label={tr("ลูกค้า")}><p className="pt-2">{item.client || '—'}</p></PeekRow>
              <PeekRow icon={Tag} label={tr("ประเภทงาน")}><p className="pt-2">{item.type || '—'}</p></PeekRow>
              <PeekRow icon={CircleDot} label={tr("สถานะงาน")}><StageField stages={stages} current={ownStageOf(item, stages)} disabled={!onStage} editing={editing} label={tr("สถานะของ {0}", item.name)} onPick={stageId => onStage?.(item.id, stageId)} onAdd={onAddStage && (label => onAddStage(label, item.id))} /></PeekRow>
              <PeekRow icon={CircleDollarSign} label={tr("มูลค่างาน")}>
                <p className="pt-2 tabular-nums">{formatCurrency(item.value || 0)}<span className="text-brand-muted"> · {tr("รับแล้ว {0} จาก {1}", formatCurrency(received), formatCurrency(net))}</span></p>
              </PeekRow>
              <PeekRow icon={CalendarDays} label={item.isPosted === false ? tr("วันที่จะส่งงาน") : tr("วันส่งงาน")}><p className="pt-2">{item.postDate ? safeFormatThaiDate(item.postDate) : '—'}</p></PeekRow>
              {pending > 0 && item.payDate && (
                <PeekRow icon={Clock} label={tr("ครบกำหนดรับเงิน")}><p className="pt-2">{safeFormatThaiDate(item.payDate)}{item.creditTerm > 0 ? <span className="text-brand-muted"> · {tr("เครดิต {0} วัน", item.creditTerm)}</span> : null}</p></PeekRow>
              )}
              <PeekRow icon={BellRing} label={tr("เตือนใน LINE")}><p className="pt-2">{remind ?? tr("ไม่ได้ตั้ง")}</p></PeekRow>
            </div>
            <div className="mt-4 border-t border-brand-border pt-4"><JobWorkArea key={item.id} job={item} onSaveNote={onSaveNote} flush={flush} /></div>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-brand-border px-6 py-3">
            <button type="button" onClick={() => { flush.current(); onEdit(item); }} className={`${uiSecondaryButton} h-10 gap-1.5 px-4 text-[13px]`}><Pencil className="h-4 w-4" aria-hidden="true" />{tr("แก้ไขงาน")}</button>
            <button type="button" onClick={() => { flush.current(); onOpenInJobs(item); }} className={`${uiPrimaryButton} h-10 gap-1.5 px-4 text-[13px]`}>{tr("ดูในหน้างาน")}<ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </div>
      )}
    </SidePeek>
  );
}
