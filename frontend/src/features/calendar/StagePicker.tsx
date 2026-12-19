import React from 'react';
import { X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, STAGES_MAX, ownStageOf, stageIdOf, stageTone, type WorkStage } from '../../../../shared/workStages';
import { Modal } from '../../components/ui/Modal';
import { tr } from '../../i18n/tr';
import { AddStage } from './AddStage';
import { StageMenu, type StageEditing } from './StageMenu';
import { StageCharge, stageWords } from './StageTag';
import './board.css';

// สถานะงาน as it is seen, chosen and added (owner, 2026-12-18: "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด ให้มันเป็นช่องสถานะเลย แล้วแต่ว่าจะเพิ่ม
// ไม่เพิ่ม"): a field that holds only the person's own words. Computers open one list beside the field (StageMenu.tsx); on a
// phone's job sheet they are one row of chips (a press chooses, a press on the chosen one empties the field), and a card
// on the phone's board opens the same list as a sheet.

export function StagePicker({ stages, current, ends = [], group, onPick, onAdd }: {
  stages: readonly WorkStage[]; current: WorkStage | null;
  /** Where finished work goes, after the person's own; `group` is where the job is now. */
  ends?: readonly WorkStage[]; group?: string;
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
  }, [current?.id, group]);
  return (
    <div ref={row} className="wb-picker" role="group" aria-label={tr("สถานะงาน")}>
      {stages.map(stage => {
        const chosen = stage.id === current?.id;
        return (
          <button key={stage.id} type="button" aria-pressed={chosen} className={`wb-chip wb-tone is-${stageTone(stage)}`} title={chosen ? tr("กดเพื่อเอาสถานะออก") : undefined}
            onClick={() => onPick(chosen ? NO_STAGE : stage.id)}>
            <i aria-hidden="true" />{stage.label}<StageCharge stage={stage} />{chosen && <X aria-hidden="true" />}
          </button>
        );
      })}
      {ends.map(stage => <button key={stage.id} type="button" aria-pressed={stage.id === group} className={`wb-chip wb-tone is-${stageTone(stage)}`} onClick={() => { if (stage.id !== group) onPick(stage.id); }}><i aria-hidden="true" />{stageWords(stage)}</button>)}
      {onAdd && stages.length < STAGES_MAX && <AddStage onAdd={onAdd} />}
    </div>
  );
}

/** The status of one job, from its card on the phone's board. */
export function StageDialog({ job, stages, ends, onClose, onPick, onAdd, editing }: {
  job: Job | null; stages: readonly WorkStage[]; onClose: () => void; editing?: StageEditing;
  /** Phones have no dragging: ส่งงานแล้ว and รับเงินแล้ว are under the person's own. */
  ends?: readonly WorkStage[];
  onPick: (jobId: string, stageId: string) => void; onAdd?: (jobId: string, label: string) => void;
}) {
  return (
    <Modal open={Boolean(job)} onClose={onClose} label={tr("สถานะงาน")} width={420}>
      {job && (
        <div className="wb-pick is-touch">
          <h2>{tr("สถานะงาน")}</h2>
          <p>{job.name}</p>
          <StageMenu touch stages={stages} current={ownStageOf(job, stages)} ends={ends} group={stageIdOf(job, stages)} editing={editing}
            onPick={stageId => { onClose(); onPick(job.id, stageId); }} onAdd={onAdd && (label => { onClose(); onAdd(job.id, label); })} />
        </div>
      )}
    </Modal>
  );
}
