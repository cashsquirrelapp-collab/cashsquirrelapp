import React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { STAGES_MAX, STAGE_LABEL_MAX, newStageId, nextTone, stageIdOf, stageTone, tidyStages, type WorkStage } from '../../../../shared/workStages';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { Modal } from '../../components/ui/Modal';
import { tr } from '../../i18n/tr';
import { ToneGrid } from './StageMenu';
import './board.css';

// จัดการสถานะ (owner, 2026-12-18: "ปรับให้มันอิสระมากกว่านี้", "อยากเพิ่มเป็นสถานะอะไรก็แล้วแต่คุณ"): every status the account
// added, renamed, coloured, put in order or taken out together. Jobs of a status taken out are kept, their field empty again.

export function StageManager({ open, stages, jobs, onClose, onSave }: { open: boolean; stages: readonly WorkStage[]; jobs: readonly Job[]; onClose: () => void; onSave: (stages: WorkStage[]) => void }) {
  const [list, setList] = React.useState<WorkStage[]>([]);
  const fresh = React.useRef<string | null>(null);
  const [colouring, setColouring] = React.useState<string | null>(null);
  const blank = (current: readonly WorkStage[]) => { const id = newStageId([...stages, ...current]); fresh.current = id; return { id, label: '', tone: nextTone(current) }; };
  // Nothing added yet: it opens ready for the first name.
  React.useEffect(() => { if (open) { fresh.current = null; setColouring(null); setList(stages.length ? stages.map(stage => ({ ...stage })) : [blank([])]); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (index: number, to: number) => setList(current => { const next = [...current]; const [item] = next.splice(index, 1); next.splice(to, 0, item); return next; });
  const gone = stages.filter(stage => !list.some(item => item.id === stage.id));
  const moving = jobs.filter(job => gone.some(stage => stage.id === stageIdOf(job, stages))).length;
  const empty = list.some(stage => !stage.label.trim());
  const name = (stage: WorkStage, index: number) => stage.label.trim() || String(index + 1);
  return (
    <Modal open={open} onClose={onClose} label={tr("จัดการสถานะ")} width={460}>
      <form className="wb-manager" onSubmit={event => { event.preventDefault(); if (!empty) onSave(tidyStages(list)); }}>
        <h2>{tr("จัดการสถานะ")}</h2>
        <p>{tr("ใช้คำของคุณเองได้ทุกแบบ เพิ่มแล้วเลือกใช้ได้กับทุกงาน")}</p>
        {list.length > 0 && (
          <ul>
            {list.map((stage, index) => (
              <li key={stage.id}>
                <button type="button" className={`wb-swatch wb-tone is-${stageTone(stage)}`} aria-expanded={colouring === stage.id} aria-label={tr("เปลี่ยนสีของ {0}", name(stage, index))} title={tr("เปลี่ยนสี")} onClick={() => setColouring(now => (now === stage.id ? null : stage.id))} />
                <input value={stage.label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อสถานะที่ {0}", index + 1)} placeholder={tr("เช่น รอลูกค้าตรวจ")} autoFocus={fresh.current === stage.id}
                  onChange={event => { const label = event.target.value; setList(current => current.map(item => (item.id === stage.id ? { ...item, label } : item))); }} />
                <button type="button" disabled={index === 0} onClick={() => put(index, index - 1)} aria-label={tr("เลื่อน {0} ขึ้น", name(stage, index))}><ArrowUp aria-hidden="true" /></button>
                <button type="button" disabled={index === list.length - 1} onClick={() => put(index, index + 1)} aria-label={tr("เลื่อน {0} ลง", name(stage, index))}><ArrowDown aria-hidden="true" /></button>
                <button type="button" onClick={() => setList(current => current.filter(item => item.id !== stage.id))} aria-label={tr("ลบสถานะ {0}", name(stage, index))}><Trash2 aria-hidden="true" /></button>
                {colouring === stage.id && <ToneGrid tone={stage.tone ?? 0} onPick={tone => { setColouring(null); setList(current => current.map(item => (item.id === stage.id ? { ...item, tone } : item))); }} />}
              </li>
            ))}
          </ul>
        )}
        {list.length < STAGES_MAX && (
          <button type="button" className="wb-add" onClick={() => setList(current => [...current, blank(current)])}><Plus aria-hidden="true" />{tr("เพิ่มสถานะ")}</button>
        )}
        {moving > 0 && <p className="wb-manager-note" role="status">{tr("งาน {0} งานที่ใช้สถานะที่ลบยังอยู่ครบ แต่ช่องสถานะจะว่าง", moving)}</p>}
        <footer>
          <button type="button" className={`${uiSecondaryButton} h-10 px-4 text-[13px]`} onClick={onClose}>{tr("ยกเลิก")}</button>
          <button type="submit" disabled={empty} className={`${uiPrimaryButton} h-10 px-5 text-[13px] disabled:opacity-40`}>{tr("บันทึก")}</button>
        </footer>
      </form>
    </Modal>
  );
}
