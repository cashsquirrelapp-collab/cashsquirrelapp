import React from 'react';
import { PackageCheck, Plus, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, STAGES_MAX, STAGE_LABEL_MAX, ownStageOf, stageTone, type WorkStage } from '../../../../shared/workStages';
import { Modal } from '../../components/ui/Modal';
import { tr } from '../../i18n/tr';
import { StageMenu, type StageEditing } from './StageMenu';
import './board.css';

// สถานะงาน as it is seen, chosen and added (owner, 2026-12-18: "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด ให้มันเป็นช่องสถานะเลย แล้วแต่ว่าจะเพิ่ม
// ไม่เพิ่ม"): a field that holds only the person's own words. Computers open one list beside the field (StageMenu.tsx); on a
// phone's job sheet they are one row of chips (a press chooses, a press on the chosen one empties the field), and a card
// on the phone's board opens the same list as a sheet.

/** เพิ่มสถานะ: a button that becomes a name to type. `stay` keeps it open for the next one (the board). */
export function AddStage({ onAdd, stay = false, className = '' }: { onAdd: (label: string) => void; stay?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const form = React.useRef<HTMLFormElement>(null);
  const close = () => { setOpen(false); setLabel(''); };
  React.useEffect(() => { if (open) form.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  if (!open) return <button type="button" className={`wb-newstage ${className}`} onClick={() => setOpen(true)}><Plus aria-hidden="true" />{tr("เพิ่มสถานะ")}</button>;
  return (
    <form ref={form} className={`wb-newform ${className}`}
      onSubmit={event => { event.preventDefault(); event.stopPropagation(); const typed = label.trim(); if (!typed) return; onAdd(typed); if (stay) setLabel(''); else close(); }}
      onBlur={event => { if (!label.trim() && !event.currentTarget.contains(event.relatedTarget as Node)) close(); }}>
      <input autoFocus value={label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อสถานะใหม่")} placeholder={tr("เช่น รอลูกค้าตรวจ")} enterKeyHint="done"
        onChange={event => setLabel(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); close(); } }} />
      <button type="submit" disabled={!label.trim()}>{tr("เพิ่ม")}</button>
    </form>
  );
}

export function StagePicker({ stages, current, onPick, onAdd }: {
  stages: readonly WorkStage[]; current: WorkStage | null;
  /** A status's id, or NO_STAGE to empty the field. */
  onPick: (stageId: string) => void;
  /** A new status, which the job then takes. */
  onAdd?: (label: string) => void;
}) {
  // One scrolling row on phones: the status the job has is brought into sight.
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const box = row.current, chip = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && chip && box.scrollWidth > box.clientWidth) box.scrollLeft = chip.offsetLeft - (box.clientWidth - chip.offsetWidth) / 2;
  }, [current?.id]);
  return (
    <div ref={row} className="wb-picker" role="group" aria-label={tr("สถานะงาน")}>
      {stages.map(stage => {
        const chosen = stage.id === current?.id;
        return (
          <button key={stage.id} type="button" aria-pressed={chosen} className={`wb-chip wb-tone is-${stageTone(stage)}`} title={chosen ? tr("กดเพื่อเอาสถานะออก") : undefined}
            onClick={() => onPick(chosen ? NO_STAGE : stage.id)}>
            <i aria-hidden="true" />{stage.label}{chosen && <X aria-hidden="true" />}
          </button>
        );
      })}
      {onAdd && stages.length < STAGES_MAX && <AddStage onAdd={onAdd} />}
    </div>
  );
}

/** The status of one job, from its card on the phone's board. */
export function StageDialog({ job, stages, onClose, onPick, onAdd, onDeliver, editing }: {
  job: Job | null; stages: readonly WorkStage[]; onClose: () => void; editing?: StageEditing;
  onPick: (jobId: string, stageId: string) => void; onAdd?: (jobId: string, label: string) => void;
  /** Phones have no dragging to ส่งงานแล้ว: its own button, apart from the statuses. */
  onDeliver?: (jobId: string) => void;
}) {
  return (
    <Modal open={Boolean(job)} onClose={onClose} label={tr("สถานะงาน")} width={420}>
      {job && (
        <div className="wb-pick is-touch">
          <h2>{tr("สถานะงาน")}</h2>
          <p>{job.name}</p>
          <StageMenu touch stages={stages} current={ownStageOf(job, stages)} editing={editing}
            onPick={stageId => { onClose(); onPick(job.id, stageId); }} onAdd={onAdd && (label => { onClose(); onAdd(job.id, label); })} />
          {onDeliver && job.isPosted === false && (
            <button type="button" className="wb-deliver" onClick={() => { onClose(); onDeliver(job.id); }}><PackageCheck aria-hidden="true" />{tr("บันทึกว่าส่งงานแล้ว")}</button>
          )}
        </div>
      )}
    </Modal>
  );
}
