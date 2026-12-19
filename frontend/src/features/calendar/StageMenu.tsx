import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronLeft, MoreHorizontal, Plus, Search, Trash2, X } from 'lucide-react';
import { NO_STAGE, STAGES_MAX, STAGE_LABEL_MAX, STAGE_TONES, editStage, nextTone, shiftStage, withStage, type WorkStage } from '../../../../shared/workStages';
import { formatCurrency } from '../../utils';
import { Modal } from '../../components/ui/Modal';
import NumberInput from '../../components/ui/NumberInput';
import { tr, T } from '../../i18n/tr';
import { AddStage } from './AddStage';
import { stageRemoval, useRemoval } from './RemoveMenu';
import { StageCharge, StageTag } from './StageTag';
import './board.css';

// The status field as the owner's Notion has it (2026-12-18: "ทำให้มันคล้ายๆกัน ... จัดตารางให้มันง่ายแบบนี้หรือง่ายกว่า ... เพิ่มสถานะ
// ให้มันหลากหลายสีกว่านี้"): a press on it opens one small list where a status is chosen, a new one typed, and any of them
// renamed, given another colour, moved or taken out. A popover beside the field on computers, a sheet on phones.

export const TONE_NAMES: readonly string[] = [T("เหลือง"), T("ส้ม"), T("แดง"), T("น้ำตาล"), T("ชมพู"), T("เทา"), T("เขียว"), T("ฟ้า"), T("ม่วง"), T("เขียวอมฟ้า")];

/** Changing the statuses themselves, from wherever one is in sight. */
export interface StageEditing {
  save: (stages: WorkStage[]) => void;
  /** How many jobs have it now. */
  count: (stageId: string) => number;
}

/** What a panel stands beside: the thing pressed, or the place the pointer was. */
export interface Spot { getBoundingClientRect: () => DOMRect; focus?: (options?: FocusOptions) => void }

/** The panels open now, the last one on top: Escape is for that one alone. */
const panels: symbol[] = [];

/** A small panel beside what opened it: under it, or above when there is no room; a press outside or Escape closes it. */
export function Anchored({ anchor, onClose, label, width = 288, children }: { anchor: Spot | null; onClose: () => void; label: string; width?: number; children: React.ReactNode }) {
  const panel = React.useRef<HTMLDivElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  const place = React.useCallback(() => {
    const box = panel.current;
    if (!box || !anchor) return;
    const from = anchor.getBoundingClientRect(), gap = 6, edge = 10;
    const below = window.innerHeight - from.bottom - gap - edge, above = from.top - gap - edge;
    box.style.maxHeight = '';
    // Its border counts too, or a list that fits would still show a scroll bar.
    const tall = box.scrollHeight + box.offsetHeight - box.clientHeight, up = tall > below && above > below;
    const height = Math.min(tall, up ? above : below, 440);
    box.style.maxHeight = `${height}px`;
    box.style.top = `${up ? from.top - gap - height : from.bottom + gap}px`;
    box.style.left = `${Math.max(edge, Math.min(from.left, window.innerWidth - box.offsetWidth - edge))}px`;
  }, [anchor]);
  React.useLayoutEffect(place);
  // A line that comes or goes inside it (a hint, another page of it) changes its height without this being drawn again.
  React.useEffect(() => {
    if (!panel.current) return;
    const watch = new MutationObserver(place);
    watch.observe(panel.current, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [place]);
  React.useEffect(() => {
    if (!anchor) return;
    // Escape closes the panel alone, not the page under it.
    const self = Symbol('panel');
    panels.push(self);
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && panels.at(-1) === self) { event.stopImmediatePropagation(); event.preventDefault(); close.current(); } };
    const onScroll = (event: Event) => { if (!panel.current?.contains(event.target as Node)) place(); };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      panels.splice(panels.indexOf(self), 1);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
      anchor.focus?.({ preventScroll: true });
    };
  }, [anchor, place]);
  if (!anchor) return null;
  return createPortal(
    <div className="wb-pop-layer" onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }}
      onContextMenu={event => { if (event.target === event.currentTarget) { event.preventDefault(); onClose(); } }}>
      <div ref={panel} role="dialog" aria-label={label} className="wb-pop" style={{ width }}>{children}</div>
    </div>,
    document.body,
  );
}

/** One status: its name, its colour, the money it adds, its place and taking it out. Each change is kept at once. */
export function StageEdit({ stage, stages, editing, onBack, onGone, columns, onOrder }: {
  stage: WorkStage; stages: readonly WorkStage[]; editing: StageEditing; onBack?: () => void; onGone: () => void;
  /** On the board: its columns from left to right, the app's own two among them, and the new order of them. */
  columns?: readonly string[]; onOrder?: (ids: string[]) => void;
}) {
  const [label, setLabel] = React.useState(stage.label);
  const [charge, setCharge] = React.useState(stage.charge ? String(stage.charge) : '');
  const [sure, setSure] = React.useState(false);
  const latest = React.useRef({ label, charge, stage, stages, editing });
  latest.current = { label, charge, stage, stages, editing };
  const gone = React.useRef(false);
  const rename = React.useCallback(() => {
    const now = latest.current, typed = now.label.trim() || now.stage.label, amount = Number(now.charge) || 0;
    if (gone.current || (typed === now.stage.label && amount === (now.stage.charge ?? 0))) return;
    now.editing.save(editStage(now.stages, now.stage.id, { label: typed, charge: amount }));
  }, []);
  React.useEffect(() => rename, [rename]);
  const named = (): readonly WorkStage[] => editStage(stages, stage.id, { label: label.trim() || stage.label, charge: Number(charge) || 0 });
  const sideways = Boolean(columns && onOrder), used = editing.count(stage.id);
  const line = sideways ? columns! : stages.map(item => item.id), at = line.indexOf(stage.id);
  const shift = (by: -1 | 1) => {
    if (!sideways) { editing.save(shiftStage(named(), stage.id, by)); return; }
    const next = [...line];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    rename();
    onOrder!(next);
  };
  const remove = () => { gone.current = true; editing.save(stages.filter(item => item.id !== stage.id)); onGone(); };
  return (
    <div className="wb-edit">
      <div className="wb-edit-top">
        {onBack && <button type="button" className="wb-iconbtn" onClick={() => { rename(); onBack(); }} aria-label={tr("กลับ")}><ChevronLeft aria-hidden="true" /></button>}
        <input value={label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อสถานะ")} onChange={event => setLabel(event.target.value)} onBlur={rename}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); rename(); (onBack ?? onGone)(); } }} />
      </div>
      <p className="wb-menu-hint">{tr("สีของสถานะ")}</p>
      <ToneGrid tone={stage.tone ?? 0} onPick={tone => editing.save(editStage(named(), stage.id, { tone }))} />
      {/* Money on a status is the person's own (owner, 2026-12-19: "เกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300"): empty until they type one. */}
      <label className="wb-edit-charge"><span>{tr("คิดเงินเพิ่มเมื่อย้ายมาสถานะนี้")}</span>
        <span><i aria-hidden="true">฿</i><NumberInput value={charge} onChange={setCharge} maxDecimals={2} allowNegative={false} placeholder={tr("ไม่คิด")} aria-label={tr("ยอดที่คิดเพิ่มเมื่อย้ายมาสถานะนี้")} enterKeyHint="done" onBlur={rename}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); rename(); (onBack ?? onGone)(); } }} /></span>
      </label>
      {Number(charge) > 0 && <p className="wb-menu-hint">{tr("งานละครั้งเดียว รวม {0} เข้ามูลค่างานให้เอง", formatCurrency(Number(charge)))}</p>}
      <div className="wb-edit-foot">
        {line.length > 1 && <>
          <button type="button" disabled={at <= 0} onClick={() => shift(-1)}><ArrowLeft className={sideways ? '' : 'rotate-90'} aria-hidden="true" />{sideways ? tr("เลื่อนไปทางซ้าย") : tr("เลื่อนขึ้น")}</button>
          <button type="button" disabled={at >= line.length - 1} onClick={() => shift(1)}><ArrowRight className={sideways ? '' : 'rotate-90'} aria-hidden="true" />{sideways ? tr("เลื่อนไปทางขวา") : tr("เลื่อนลง")}</button>
        </>}
        {!sure ? <button type="button" className="is-danger" onClick={() => (used ? setSure(true) : remove())}><Trash2 aria-hidden="true" />{tr("ลบสถานะ")}</button> : (
          <div className="wb-sure" role="alert">
            <p>{tr("งาน {0} งานที่ใช้สถานะนี้ยังอยู่ครบ แต่ช่องสถานะจะว่าง", used)}</p>
            <div><button type="button" onClick={() => setSure(false)}>{tr("ยกเลิก")}</button><button type="button" className="is-danger" onClick={remove}>{tr("ลบสถานะ")}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The ten colours, each with its name for those who cannot tell them apart. */
export function ToneGrid({ tone, onPick }: { tone: number; onPick: (tone: number) => void }) {
  return (
    <div className="wb-tones" role="group" aria-label={tr("สีของสถานะ")}>
      {Array.from({ length: STAGE_TONES }, (_, index) => (
        <button key={index} type="button" aria-pressed={index === tone} aria-label={tr(TONE_NAMES[index])} title={tr(TONE_NAMES[index])} className={`wb-tone is-t${index}`} onClick={() => onPick(index)}>
          {index === tone && <Check aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/** The list itself: type to find or to add, press to choose, ··· to change one. */
export function StageMenu({ stages, current, onPick, onAdd, editing, touch = false }: {
  stages: readonly WorkStage[]; current: WorkStage | null;
  onPick: (stageId: string) => void; onAdd?: (label: string) => void; editing?: StageEditing; touch?: boolean;
}) {
  const [typed, setTyped] = React.useState('');
  const [changing, setChanging] = React.useState<string | null>(null);
  const gone = useRemoval();
  const [at, setAt] = React.useState(-1);
  const words = typed.replace(/\s+/g, ' ').trim(), low = words.toLowerCase();
  const found = stages.filter(stage => !low || stage.label.toLowerCase().includes(low));
  const exact = stages.some(stage => stage.label.toLowerCase() === low);
  const canAdd = Boolean(onAdd && words && !exact && stages.length < STAGES_MAX);
  const open = changing ? stages.find(stage => stage.id === changing) : null;
  if (open && editing) return <StageEdit key={open.id} stage={open} stages={stages} editing={editing} onBack={() => setChanging(null)} onGone={() => setChanging(null)} />;
  const choices = found.length + (canAdd ? 1 : 0);
  const take = (index: number) => {
    if (index < found.length) onPick(found[index].id);
    else if (canAdd) onAdd?.(words);
  };
  const preview = canAdd ? withStage(stages, words)?.stage ?? { id: 'new', label: words, tone: nextTone(stages) } : null;
  const starting = stages.length === 0 && !words;
  return (
    <div className={`wb-menu${touch ? ' is-touch' : ''}`}>
      {onAdd || stages.length > 6 ? (
        <label className="wb-menu-find">
          {stages.length ? <Search aria-hidden="true" /> : <Plus aria-hidden="true" />}
          <input autoFocus={!touch || stages.length === 0} value={typed} maxLength={STAGE_LABEL_MAX} enterKeyHint="done" autoComplete="off"
            aria-label={tr("ค้นหาหรือพิมพ์สถานะใหม่")} placeholder={stages.length ? tr("ค้นหาหรือพิมพ์สถานะใหม่") : tr("เช่น รอลูกค้าตรวจ")}
            onChange={event => { setTyped(event.target.value); setAt(-1); }}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (choices) setAt(now => (now + (event.key === 'ArrowDown' ? 1 : now < 0 ? 0 : -1) + choices) % choices); }
              else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                const same = found.findIndex(stage => stage.label.toLowerCase() === low);
                if (at >= 0) take(at); else if (words) take(same >= 0 ? same : canAdd ? found.length : 0);
              }
            }} />
        </label>
      ) : null}
      {starting ? <p className="wb-menu-hint">{tr("พิมพ์สถานะของคุณเองได้ เช่น รอลูกค้าตรวจ หรือกำลังจัดส่ง จะใส่หรือไม่ก็ได้ เพิ่มแล้วเลือกใช้ได้กับทุกงาน")}</p>
        : found.length > 0 && <p className="wb-menu-hint">{tr("เลือกสถานะ")}</p>}
      <ul>
        {found.map((stage, index) => (
          <li key={stage.id} className={index === at ? 'is-at' : undefined} {...gone.rightClick(stage.label, () => [stageRemoval(stage.id, stages, editing)])}>
            <button type="button" className="wb-option" aria-pressed={stage.id === current?.id} onClick={() => onPick(stage.id)}>
              <StageTag stage={stage} /><StageCharge stage={stage} />{stage.id === current?.id && <Check aria-hidden="true" />}
            </button>
            {editing && <button type="button" className="wb-iconbtn" onClick={() => setChanging(stage.id)} aria-label={tr("แก้ไขสถานะ {0}", stage.label)}><MoreHorizontal aria-hidden="true" /></button>}
          </li>
        ))}
        {preview && (
          <li className={at === found.length ? 'is-at' : undefined}>
            <button type="button" className="wb-option" onClick={() => onAdd?.(words)}><span className="wb-option-add">{tr("เพิ่ม")}</span><StageTag stage={preview} /></button>
          </li>
        )}
      </ul>
      {words && !choices && <p className="wb-menu-hint">{tr("ไม่พบสถานะนี้")}</p>}
      {/* Said as a button too (owner, 2026-12-19: "ทำให้เพิ่มสถานะได้ด้วย"): not everyone sees that typing above adds one. */}
      {onAdd && !words && stages.length > 0 && stages.length < STAGES_MAX && <AddStage className="is-menu" onAdd={onAdd} />}
      {current && !words && <button type="button" className="wb-menu-none" onClick={() => onPick(NO_STAGE)}><X aria-hidden="true" />{tr("ไม่ใส่สถานะ")}</button>}
      {gone.menu}
    </div>
  );
}

/** The field on computers: the job's status, or an empty place for one; a press opens the list beside it. */
export function StageField({ stages, current, label, onPick, onAdd, editing, disabled = false, cell = false }: {
  stages: readonly WorkStage[]; current: WorkStage | null; label: string; disabled?: boolean;
  onPick: (stageId: string) => void; onAdd?: (label: string) => void; editing?: StageEditing;
  /** Fills a cell of the table. */
  cell?: boolean;
}) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  if (disabled) return current ? <StageTag stage={current} /> : <span className="wb-field-none">—</span>;
  return (
    <>
      <button type="button" className={`wb-field${cell ? ' is-cell' : ''}${anchor ? ' is-open' : ''}`} aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={current ? `${label}: ${current.label}` : label}
        onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
        {current ? <StageTag stage={current} /> : <span className="wb-field-empty"><Plus aria-hidden="true" />{tr("ใส่สถานะ")}</span>}
        <ChevronDown aria-hidden="true" />
      </button>
      <Anchored anchor={anchor} onClose={close} label={tr("เลือกสถานะ")}>
        <StageMenu stages={stages} current={current} editing={editing} onPick={stageId => { close(); if (stageId !== current?.id) onPick(stageId); }} onAdd={onAdd && (typed => { close(); onAdd(typed); })} />
      </Anchored>
    </>
  );
}

/** ··· on a column of the board: the status changed where it is. */
export function StageEditButton({ stage, stages, editing, phone = false, columns, onOrder }: { stage: WorkStage; stages: readonly WorkStage[]; editing: StageEditing; phone?: boolean; columns?: readonly string[]; onOrder?: (ids: string[]) => void }) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const own = stages.find(item => item.id === stage.id);
  const form = own && <StageEdit stage={own} stages={stages} editing={editing} onGone={close} columns={columns} onOrder={onOrder} />;
  const title = tr("แก้ไขสถานะ {0}", stage.label);
  return (
    <>
      <button type="button" className="wb-iconbtn" aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-label={title} title={tr("เปลี่ยนชื่อ สี หรือลำดับ")} onClick={event => setAnchor(event.currentTarget)}><MoreHorizontal aria-hidden="true" /></button>
      {phone
        ? <Modal open={Boolean(anchor)} onClose={close} label={title} width={420}><div className="wb-pick is-touch"><h2>{tr("แก้ไขสถานะ")}</h2>{form}</div></Modal>
        : <Anchored anchor={anchor} onClose={close} label={title}>{form}</Anchored>}
    </>
  );
}
