import React from 'react';
import { CalendarDays, CircleDollarSign, User, X } from 'lucide-react';
import type { WorkStage } from '../../../../shared/workStages';
import { safeFormatThaiDate } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { emptyDraft, type JobDraft } from './jobDraft';
import { StageField, type StageEditing } from './StageMenu';
import { tr } from '../../i18n/tr';
import './board.css';

// A new job typed where it will stand: a row of the table, or a card in a column of the board. Enter or บันทึก keeps it and
// the next one can be typed at once, as in a sheet; leaving it with a name typed keeps it too, Escape throws it away.

interface NewJobProps { stage: string | null; /** False when it could not be kept. */ onCreate: (draft: JobDraft) => boolean; onClose: () => void }

function useDraft<T extends HTMLElement>({ stage, onCreate, onClose }: NewJobProps) {
  const [draft, setDraft] = React.useState<JobDraft>(() => emptyDraft(stage));
  const box = React.useRef<T>(null), name = React.useRef<HTMLInputElement>(null);
  const latest = React.useRef({ draft, onCreate, onClose });
  latest.current = { draft, onCreate, onClose };
  const keep = React.useCallback(() => {
    const now = latest.current;
    if (!now.draft.name.trim() || !now.onCreate(now.draft)) return false;
    latest.current = { ...now, draft: emptyDraft(now.draft.stage) };
    setDraft(latest.current.draft);
    return true;
  }, []);
  const drop = () => { latest.current = { ...latest.current, draft: emptyDraft() }; latest.current.onClose(); };
  React.useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // A press anywhere else is the end of it. The lists it opens are drawn outside it, and belong to it.
    const onPress = (event: MouseEvent) => {
      const target = event.target as Element;
      if (box.current?.contains(target) || target.closest?.('.wb-pop-layer')) return;
      keep();
      latest.current.onClose();
    };
    // The press that opened it is still on its way up.
    const start = window.setTimeout(() => document.addEventListener('click', onPress, true));
    return () => { window.clearTimeout(start); document.removeEventListener('click', onPress, true); };
  }, [keep]);
  // Another view opened with a name still typed here: kept, as every other field of the page is.
  React.useEffect(() => () => { keep(); }, [keep]);
  return {
    draft, box, name,
    set: (patch: Partial<JobDraft>) => setDraft(now => ({ ...now, ...patch })),
    next: () => { if (keep()) name.current?.focus(); },
    drop,
    keys: (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); drop(); }
    },
    enter: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      keep();
      name.current?.focus();
    },
  };
}

const openPicker = (event: React.MouseEvent<HTMLInputElement>) => { try { event.currentTarget.showPicker?.(); } catch { /* the field still takes a typed day */ } };
const day = (value: string) => safeFormatThaiDate(value, { day: 'numeric', month: 'short' });
const text = { autoComplete: 'off', enterKeyHint: 'done' } as const;

/** A row of the table, its cells waiting to be filled: the client under the name, as on the other rows. */
export function NewJobRow({ stages, editing, onNewStage, more = 0, ...rest }: NewJobProps & {
  /** Cells after the usual ones: the person's own columns, filled in once the job is there. */
  more?: number;
  stages: readonly WorkStage[]; editing?: StageEditing; /** A status typed here: added to the account's list, its id given back. */ onNewStage?: (label: string) => string | null;
}) {
  const { draft, set, box, name, next, drop, keys, enter } = useDraft<HTMLTableRowElement>(rest);
  return (
    <tr ref={box} className="is-new" data-testid="new-job" onKeyDown={keys}>
      <td className="wb-namecell is-field">
        <input ref={name} autoFocus {...text} className="wb-line is-cell is-strong" value={draft.name} maxLength={500} aria-label={tr("ชื่องานใหม่")} placeholder={tr("พิมพ์ชื่องาน")} onChange={event => set({ name: event.target.value })} onKeyDown={enter} />
        <span className="wb-client"><input {...text} className="wb-line is-cell" value={draft.client} maxLength={200} aria-label={tr("ลูกค้าของงานใหม่")} placeholder={tr("ชื่อลูกค้า")} onChange={event => set({ client: event.target.value })} onKeyDown={enter} /></span>
      </td>
      <td className="is-field"><StageField cell stages={stages} current={stages.find(item => item.id === draft.stage) ?? null} editing={editing} label={tr("สถานะของงานใหม่")} onPick={stage => set({ stage })}
        onAdd={onNewStage && (label => { const id = onNewStage(label); if (id) set({ stage: id }); })} /></td>
      <td className="is-field"><span className="wb-datefield">{draft.date ? <span className="wb-date"><CalendarDays aria-hidden="true" /><span>{day(draft.date)}</span></span> : <span className="wb-field-none">{tr("เลือกวัน")}</span>}
        <input type="date" value={draft.date} aria-label={tr("กำหนดส่งของงานใหม่")} onClick={openPicker} onChange={event => set({ date: event.target.value })} /></span></td>
      <td className="is-field"><NumberInput {...text} className="wb-line is-cell is-num" value={draft.value} onChange={value => set({ value })} maxDecimals={2} allowNegative={false} aria-label={tr("มูลค่าของงานใหม่")} placeholder="฿0" onKeyDown={enter} /></td>
      <td className="is-field"><span className="wb-newdo"><button type="button" className="wb-btn is-strong" disabled={!draft.name.trim()} onClick={next}>{tr("บันทึก")}</button>
        <button type="button" className="wb-iconbtn" onClick={drop} aria-label={tr("ไม่เพิ่มงานนี้")} title={tr("ไม่เพิ่มงานนี้")}><X aria-hidden="true" /></button></span></td>
      {Array.from({ length: more }, (_, index) => <td key={index} />)}
    </tr>
  );
}

/** A card in its column, on computers and phones. */
export function NewJobCard(props: NewJobProps) {
  const { draft, set, box, name, next, drop, keys, enter } = useDraft<HTMLDivElement>(props);
  return (
    <div ref={box} className="wb-newcard" data-testid="new-job" onKeyDown={keys}>
      <input ref={name} autoFocus {...text} className="is-name" value={draft.name} maxLength={500} aria-label={tr("ชื่องานใหม่")} placeholder={tr("พิมพ์ชื่องาน")} onChange={event => set({ name: event.target.value })} onKeyDown={enter} />
      <label><User aria-hidden="true" /><input {...text} value={draft.client} maxLength={200} aria-label={tr("ลูกค้าของงานใหม่")} placeholder={tr("ชื่อลูกค้า")} onChange={event => set({ client: event.target.value })} onKeyDown={enter} /></label>
      <label><CircleDollarSign aria-hidden="true" /><NumberInput {...text} value={draft.value} onChange={value => set({ value })} maxDecimals={2} allowNegative={false} aria-label={tr("มูลค่าของงานใหม่")} placeholder={tr("มูลค่างาน")} onKeyDown={enter} /></label>
      <label className="is-day"><CalendarDays aria-hidden="true" /><span className={draft.date ? undefined : 'wb-field-none'}>{draft.date ? day(draft.date) : tr("กำหนดส่ง")}</span>
        <input type="date" value={draft.date} aria-label={tr("กำหนดส่งของงานใหม่")} onClick={openPicker} onChange={event => set({ date: event.target.value })} /></label>
      <span className="wb-newdo"><button type="button" className="wb-btn" onClick={drop}>{tr("ยกเลิก")}</button><button type="button" className="wb-btn is-strong" disabled={!draft.name.trim()} onClick={next}>{tr("บันทึก")}</button></span>
    </div>
  );
}
