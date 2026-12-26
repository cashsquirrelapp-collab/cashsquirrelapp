import React from 'react';
import { ArrowDown, ArrowUp, Columns3, Plus, Trash2 } from 'lucide-react';
import type { AppSettings, Job } from '../../../../shared/types';
import { STAGES_MAX, STAGE_LABEL_MAX, beforeEnds, groupOrder, isGroup as fixed, newStageId, nextTone, renameGroup, stageIdOf, stageTone, tidyStages, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { Modal } from '../../components/ui/Modal';
import { tr } from '../../i18n/tr';
import { ToneGrid } from './StageMenu';
import { stageWords } from './StageTag';
import './board.css';

// จัดการสถานะ (owner, 2026-12-18: "ปรับให้มันอิสระมากกว่านี้", "อยากเพิ่มเป็นสถานะอะไรก็แล้วแต่คุณ"): every status the account
// added, renamed, coloured, put in order or taken out together. Jobs of a status taken out are kept, their field empty again.

export function StageManager({ open, stages, names, order, jobs, onClose, onSave, onNames, onChoose }: {
  open: boolean; stages: readonly WorkStage[]; names: GroupNames; order?: readonly string[]; jobs: readonly Job[]; onClose: () => void;
  /** The statuses, and where every column of the board stands. */
  onSave: (stages: WorkStage[], order: string[]) => void;
  /** The board's own groups called something else; without it they only move. */
  onNames?: (names: NonNullable<AppSettings['stageNames']>) => void;
  /** The boards by trade (TradeBoards.tsx) instead of typing them one by one. */
  onChoose?: () => void;
}) {
  // The board's own groups (`fixed`) are in the list to be moved among the others, never removed.
  const usual = (id: string) => stageWords({ id, label: names[id as keyof GroupNames] });
  const held = (): WorkStage[] => groupOrder(stages, order).map(id => (fixed(id) ? { id, label: usual(id) } : { ...stages.find(stage => stage.id === id)! }));
  const [list, setList] = React.useState<WorkStage[]>([]);
  const fresh = React.useRef<string | null>(null);
  const [colouring, setColouring] = React.useState<string | null>(null);
  const blank = (current: readonly WorkStage[]) => { const id = newStageId([...stages, ...current]); fresh.current = id; return { id, label: '', tone: nextTone(current.filter(stage => !fixed(stage.id))) }; };
  // A new one comes last, but before ส่งงานแล้ว and รับเงินแล้ว while those are.
  const withBlank = (current: WorkStage[]) => { const next = [...current]; next.splice(beforeEnds(next.map(stage => stage.id)), 0, blank(current)); return next; };
  // Nothing added yet: it opens ready for the first name.
  React.useEffect(() => { if (open) { fresh.current = null; setColouring(null); setList(stages.length ? held() : withBlank(held())); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (index: number, to: number) => setList(current => { const next = [...current]; const [item] = next.splice(index, 1); next.splice(to, 0, item); return next; });
  const gone = stages.filter(stage => !list.some(item => item.id === stage.id));
  const moving = jobs.filter(job => gone.some(stage => stage.id === stageIdOf(job, stages))).length;
  const empty = list.some(stage => !fixed(stage.id) && !stage.label.trim());
  const save = () => {
    const kept = list.filter(stage => fixed(stage.id));
    if (onNames && kept.some(stage => stage.label.trim() !== usual(stage.id))) onNames(kept.reduce<NonNullable<AppSettings['stageNames']>>((all, stage) => renameGroup(all, stage.id, stage.label.trim() === usual(stage.id) ? names[stage.id as keyof GroupNames] : stage.label), {}));
    onSave(tidyStages(list), list.map(stage => stage.id));
  };
  // Counted among the person's own: the kept ones have names, not numbers.
  const number = (stage: WorkStage) => list.filter(item => !fixed(item.id)).indexOf(stage) + 1;
  const name = (stage: WorkStage) => (fixed(stage.id) ? usual(stage.id) : stage.label.trim() || String(number(stage)));
  return (
    <Modal open={open} onClose={onClose} label={tr("จัดการสถานะ")} width={460}>
      <form className="wb-manager" onSubmit={event => { event.preventDefault(); if (!empty) save(); }}>
        <h2>{tr("จัดการสถานะ")}</h2>
        <p>{tr("ใช้คำของคุณเองได้ทุกแบบ เพิ่มแล้วเลือกใช้ได้กับทุกงาน")}</p>
        {list.length > 0 && (
          <ul>
            {list.map((stage, index) => (
              <li key={stage.id}>
                {fixed(stage.id) ? <span className="wb-manager-fixed"><i className={`wb-tone is-${stageTone(stage)}`} aria-hidden="true" />{onNames
                  ? <input value={stage.label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อใหม่ของ {0}", usual(stage.id))} placeholder={usual(stage.id)} onChange={event => { const label = event.target.value; setList(current => current.map(item => (item.id === stage.id ? { ...item, label } : item))); }} />
                  : usual(stage.id)}</span> : <>
                <button type="button" className={`wb-swatch wb-tone is-${stageTone(stage)}`} aria-expanded={colouring === stage.id} aria-label={tr("เปลี่ยนสีของ {0}", name(stage))} title={tr("เปลี่ยนสี")} onClick={() => setColouring(now => (now === stage.id ? null : stage.id))} />
                <input value={stage.label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อสถานะที่ {0}", number(stage))} placeholder={tr("เช่น รอลูกค้าตรวจ")} autoFocus={fresh.current === stage.id}
                  onChange={event => { const label = event.target.value; setList(current => current.map(item => (item.id === stage.id ? { ...item, label } : item))); }} /></>}
                <button type="button" disabled={index === 0} onClick={() => put(index, index - 1)} aria-label={tr("เลื่อน {0} ขึ้น", name(stage))}><ArrowUp aria-hidden="true" /></button>
                <button type="button" disabled={index === list.length - 1} onClick={() => put(index, index + 1)} aria-label={tr("เลื่อน {0} ลง", name(stage))}><ArrowDown aria-hidden="true" /></button>
                {fixed(stage.id) ? <span className="wb-manager-keep" aria-hidden="true" /> : <button type="button" onClick={() => setList(current => current.filter(item => item.id !== stage.id))} aria-label={tr("ลบสถานะ {0}", name(stage))}><Trash2 aria-hidden="true" /></button>}
                {colouring === stage.id && <ToneGrid tone={stage.tone ?? 0} onPick={tone => { setColouring(null); setList(current => current.map(item => (item.id === stage.id ? { ...item, tone } : item))); }} />}
              </li>
            ))}
          </ul>
        )}
        {list.filter(stage => !fixed(stage.id)).length < STAGES_MAX && (
          <button type="button" className="wb-add" onClick={() => setList(withBlank)}><Plus aria-hidden="true" />{tr("เพิ่มสถานะ")}</button>
        )}
        {onChoose && <button type="button" className="wb-add" onClick={onChoose}><Columns3 aria-hidden="true" />{tr("เลือกเทมเพลตบอร์ด")}</button>}
        {moving > 0 && <p className="wb-manager-note" role="status">{tr("งาน {0} งานที่ใช้สถานะที่ลบยังอยู่ครบ แต่ช่องสถานะจะว่าง", moving)}</p>}
        <footer>
          <button type="button" className={`${uiSecondaryButton} h-10 px-4 text-[13px]`} onClick={onClose}>{tr("ยกเลิก")}</button>
          <button type="submit" disabled={empty} className={`${uiPrimaryButton} h-10 px-5 text-[13px] disabled:opacity-40`}>{tr("บันทึก")}</button>
        </footer>
      </form>
    </Modal>
  );
}
