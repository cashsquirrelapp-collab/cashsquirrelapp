import React from 'react';
import { PackageCheck, Plus, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, SENT_STAGE, STAGES_MAX, STAGE_LABEL_MAX, ownStageOf, stageTone, type WorkStage } from '../../../../shared/workStages';
import { Modal } from '../../components/ui/Modal';
import { tr } from '../../i18n/tr';
import './board.css';

// สถานะงาน as it is seen, chosen and added (owner, 2026-12-18: "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด ให้มันเป็นช่องสถานะเลย แล้วแต่ว่าจะเพิ่ม
// ไม่เพิ่ม"): a dot and its name on cards, and on a job's page a field that holds only the person's own words: one press
// chooses, a press on the chosen one empties it, and เพิ่มสถานะ beside them turns a typed name into a status for every job.

/** The name to show: the board's own two groups in the language of the page, the person's words as they typed them. */
export const stageWords = (stage: { id: string; label: string }) => (stage.id === NO_STAGE || stage.id === SENT_STAGE ? tr(stage.label) : stage.label);

export function StageTag({ stage, className = '' }: { stage: { id: string; label: string; tone?: number }; className?: string }) {
  return <span className={`wb-tag is-${stageTone(stage)} ${className}`}><i aria-hidden="true" /><span>{stageWords(stage)}</span></span>;
}

/** เพิ่มสถานะ: a button that becomes a name to type. `stay` keeps it open for the next one (the board). */
export function AddStage({ onAdd, stay = false, startOpen = false, className = '' }: { onAdd: (label: string) => void; stay?: boolean; startOpen?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(startOpen);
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

export function StagePicker({ stages, current, onPick, onAdd, adding = false }: {
  stages: readonly WorkStage[]; current: WorkStage | null;
  /** A status's id, or NO_STAGE to empty the field. */
  onPick: (stageId: string) => void;
  /** A new status, which the job then takes. */
  onAdd?: (label: string) => void;
  adding?: boolean;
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
          <button key={stage.id} type="button" aria-pressed={chosen} className={`wb-chip is-${stageTone(stage)}`} title={chosen ? tr("กดเพื่อเอาสถานะออก") : undefined}
            onClick={() => onPick(chosen ? NO_STAGE : stage.id)}>
            <i aria-hidden="true" />{stage.label}{chosen && <X aria-hidden="true" />}
          </button>
        );
      })}
      {onAdd && stages.length < STAGES_MAX && <AddStage onAdd={onAdd} startOpen={adding} />}
    </div>
  );
}

/** The status of one job in a dialog: from a card on phones, and from เพิ่มสถานะ in the table. */
export function StageDialog({ job, adding, stages, onClose, onPick, onAdd, onDeliver }: {
  job: Job | null; adding?: boolean; stages: readonly WorkStage[]; onClose: () => void;
  onPick: (jobId: string, stageId: string) => void; onAdd?: (jobId: string, label: string) => void;
  /** Phones have no dragging to ส่งงานแล้ว: its own button, apart from the statuses. */
  onDeliver?: (jobId: string) => void;
}) {
  return (
    <Modal open={Boolean(job)} onClose={onClose} label={tr("สถานะงาน")} width={420}>
      {job && (
        <div className="wb-pick">
          <h2>{tr("สถานะงาน")}</h2>
          <p>{job.name}</p>
          <StagePicker stages={stages} current={ownStageOf(job, stages)} adding={adding}
            onPick={stageId => { onClose(); onPick(job.id, stageId); }} onAdd={onAdd && (label => { onClose(); onAdd(job.id, label); })} />
          {onDeliver && job.isPosted === false && (
            <button type="button" className="wb-deliver" onClick={() => { onClose(); onDeliver(job.id); }}><PackageCheck aria-hidden="true" />{tr("บันทึกว่าส่งงานแล้ว")}</button>
          )}
        </div>
      )}
    </Modal>
  );
}
