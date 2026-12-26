import React from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleDot, CirclePlus, Columns3, File, FileText, GripVertical, List, ListChecks, Minus, MoreHorizontal, PackageCheck, Paperclip, Plus, Trash2 } from 'lucide-react';
import type { Job, JobPart } from '../../../../shared/types';
import { PARTS_MAX, PART_NAME_MAX, PART_FILES_MAX, PART_NOTE_MAX, addParts, editPart, movePart, partAsJob, partBackPatch, partClosed, partNames, partSentDayPatch, partStagePatch, partTickPatch, partsAllOut, partsOf, partsGroups, partsProgress, partsShown, pieceStageIdOf, withPartFields, type NewParts } from '../../../../shared/jobParts';
import { NO_STAGE, SENT_STAGE, ownStageOf, withStage, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { pieceTotal, withoutPiece } from '../../../../shared/jobExtras';
import { formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { JobExtras, type UsedTerms } from './JobExtras';
import { DayField, JobTitle, type Apply } from './JobFields';
import { AddColumn, ColumnField, ColumnMenu, ColumnRows, columnIcon, columnRemoval, fieldRemoval, fieldWords, isFigure, type ColumnTools } from './JobColumns';
import { endsOf } from './boardData';
import type { ColumnKind } from '../../../../shared/jobColumns';
import { JobWorkArea } from './JobWorkArea';
import { PeekRow } from './CenterPeek';
import { Anchored, StageField, type StageEditing } from './StageMenu';
import { StagePicker } from './StagePicker';
import { StageTag, stageWords } from './StageTag';
import { stageMoney } from './useStageMove';
import { useVaultMaybe } from '../vault/VaultProvider';
import { vaultFileUrl } from '../../services/vault';
import { DeadlineWords, WorkBoard } from './WorkBoard';
import { useRemoval, type Removal } from './RemoveMenu';
import type { WorkTemplate } from '../../../../shared/workBoard';
import { tr, trc } from '../../i18n/tr';
import './board.css';

// งานย่อย inside a job's page (owner, 2026-12-19, for a lot of 30 clips paid in one sum: "ไฟล์ในไฟล์"): the pieces as a list that is put
// in any order, or as a board of their own with the account's statuses, and each piece a page of its own with its brief and
// files. What a piece is and what it changes is in shared/jobParts.ts. The same on computers and phones.
// Drawn as a sheet with nothing round it (owner, same day, of the first version: "ไม่ค่อยสวยเท่าไหร่"): thin lines only, a name over each
// column, an empty cell left empty until it is pointed at, the delivered folded into one line, and a new piece typed as a row.

export interface PartsTools {
  stages: readonly WorkStage[];
  names: GroupNames;
  order?: readonly string[];
  /** Sets of pieces this account's work repeats (settings.workTemplates), put in at one press. */
  templates?: readonly WorkTemplate[];
  onDropTemplate?: (id: string) => void;
  stageEditing?: StageEditing;
  /** The job, its pieces as they are now, also when two changes are made before the page is drawn again. */
  latest: (jobId: string) => Job | undefined;
  /** Conditions of คิดเงินเพิ่ม used on other jobs. */
  termsUsed?: (job: Job) => UsedTerms;
  /** The columns the person made for pieces: who does it, whatever they write or tick (owner, 2026-12-23). */
  columns?: ColumnTools;
  /** The whole job delivered, offered once every piece is. */
  onDeliver?: (job: Job) => void;
}
/** Where the person is: on a piece's page, or in the list or the board, come back from one. */
export interface PartsAt { part: string | null; view: 'list' | 'board'; from: string | null; /** All of a long list is shown. */ all: boolean; /** The delivered are unfolded; not pressed yet when undefined. */ out?: boolean }
export const PARTS_START: PartsAt = { part: null, view: 'list', from: null, all: false };
export const partAt = (job: Job, at: PartsAt) => (at.part ? partsOf(job).find(part => part.id === at.part) ?? null : null);

interface PartsProps { job: Job; tools: PartsTools; apply: Apply; at: PartsAt; onGo: (at: PartsAt) => void; phone?: boolean }

/** Changes worked out on the latest list: a brief kept as its page closes, or a file that arrives after it. */
function usePartsSave(job: Job, tools: PartsTools, apply: Apply) {
  const now = React.useRef({ job, tools, apply });
  now.current = { job, tools, apply };
  return React.useCallback((change: (parts: JobPart[]) => JobPart[], words: string, moved?: { part: JobPart; stageId: string }) => {
    const { job: shown, tools: { latest, stages }, apply: keep } = now.current, held = latest(shown.id) ?? shown;
    // A status that holds an amount: a piece has no money of its own, so it goes on the job, once for each piece.
    const money = moved && stageMoney(held, stages.find(stage => stage.id === moved.stageId), moved.part.id);
    keep({ parts: change(partsOf(held)), ...money?.patch }, money ? `${words} ${money.words}` : words, Boolean(money));
  }, []);
}
/** What a piece holds in the person's columns, changed on the piece as it is now. */
const ownFields = (save: ReturnType<typeof usePartsSave>, part: JobPart): Apply => (patch, words) => save(list => list.map(item => (item.id === part.id ? withPartFields(item, part.fields, patch.fields) : item)), words);
const tickWords = (part: JobPart) => (part.sent ? tr("เอาเครื่องหมายส่งแล้วของ {0} ออกแล้ว", part.name) : tr("บันทึกว่าส่ง {0} แล้ว", part.name));
const shortDay = (day: string) => safeFormatThaiDate(day, { day: 'numeric', month: 'short' });
/** The day a piece is planned for. Once it is ticked, or its job is closed, that is only a day: nothing is late any more. */
function DueWords({ part, todayKey, closed }: { part: JobPart; todayKey: string; closed: boolean }) {
  if ((part.sent || closed) && part.date) return <span className="wb-date"><CalendarDays aria-hidden="true" /><span>{shortDay(part.date)}</span></span>;
  return <DeadlineWords job={partAsJob({ ...part, sent: false })} todayKey={todayKey} />;
}
/** The day it went out, beside its tick. */
function SentDay({ part, save, line = false }: { part: JobPart; save: ReturnType<typeof usePartsSave>; line?: boolean }) {
  return (
    <DayField value={part.sentDate ?? ''} label={tr("วันที่ส่ง {0}", part.name)} onSet={sentDate => save(list => list.map(item => (item.id === part.id ? { ...item, ...partSentDayPatch(item, sentDate) } : item)), tr("บันทึกวันที่ส่งของ {0} แล้ว", part.name))}>
      <span className={`wb-date${part.sentDate ? '' : ' is-none'}`}><span>{part.sentDate ? shortDay(part.sentDate) : line ? tr("ใส่วันที่ส่ง") : '–'}</span></span>
    </DayField>
  );
}
/** How wide each kind of column stands in the list. */
const OWN_WIDTH: Record<ColumnKind, number> = { text: 176, choice: 150, date: 132, money: 140, number: 132, check: 146, formula: 132 };
/** One piece taken out, with the money it added. Said before it is done, and undone together. */
function usePartRemove(job: Job, tools: PartsTools, apply: Apply) {
  return (part: JobPart) => {
    const held = tools.latest(job.id) ?? job, patch = withoutPiece(held, part.id, toLocalDateKey());
    apply(patch, tr("ลบ {0} แล้ว", part.name), 'extras' in patch);
  };
}
export const partRemovalWords = (job: Job, part: JobPart) => {
  const added = pieceTotal(job, part.id);
  return added ? tr("ลบ {0} พร้อมบรีฟและยอดคิดเพิ่ม {1} หรือไม่ ไฟล์จะยังอยู่ในหน้าของงาน", part.name, formatCurrency(added)) : tr("ลบ {0} พร้อมบรีฟหรือไม่ ไฟล์จะยังอยู่ในหน้าของงาน", part.name);
};
/** A status typed on a piece joins the account's list, where it stays for every job. */
const stageNamed = ({ stages, stageEditing }: PartsTools, label: string): string | null => {
  const made = withStage(stages, label);
  if (!made || !stageEditing) return null;
  if (made.stages !== stages) stageEditing.save([...made.stages]);
  return made.stage.id;
};
const movedWords = ({ stages, names }: PartsTools, part: JobPart, stageId: string, typed?: string) => {
  const label = typed ?? (stageId === SENT_STAGE ? stageWords({ id: SENT_STAGE, label: names.sent }) : stageId === NO_STAGE ? stageWords({ id: NO_STAGE, label: names.none }) : stages.find(stage => stage.id === stageId)?.label ?? '');
  // The tick is the status's own (shared/jobParts.ts): when it changes with the status, the words say why.
  const next = stageId === SENT_STAGE ? null : partStagePatch(part, stageId, toLocalDateKey());
  const tick = !next || Boolean(next.sent) === (part.sent === true) ? '' : next.sent && next.sentDate ? tr("ส่งแล้ว {0}", shortDay(next.sentDate)) : tr("ยังไม่ได้ส่ง");
  return [tr("ย้าย {0} ไป {1} แล้ว", part.name, label), tick].filter(Boolean).join(' · ');
};
/** One piece changed as it is now, not as it was when the page was drawn. */
const onPiece = (id: string, change: (part: JobPart) => Partial<JobPart>) => (list: JobPart[]) => list.map(item => (item.id === id ? { ...item, ...change(item) } : item));

/** A piece's own picture: its newest, in place of the page's mark. One that cannot be drawn here leaves the mark. */
function Picture({ id, children = null }: { id: string; children?: React.ReactNode }) {
  const [gone, setGone] = React.useState(false);
  return gone ? children : <img src={vaultFileUrl(id)} alt="" loading="lazy" draggable={false} onError={() => setGone(true)} />;
}

export function JobParts({ job, tools, apply, at, onGo, phone = false }: PartsProps) {
  const parts = partsOf(job), { total, sent } = partsProgress(parts);
  const todayKey = toLocalDateKey();
  const save = usePartsSave(job, tools, apply), drop = usePartRemove(job, tools, apply);
  // A file taken out of the vault is no longer counted here.
  const vault = useVaultMaybe();
  const fileCount = (part: JobPart) => (vault?.ready ? (part.files ?? []).filter(id => vault.files.some(file => file.id === id)).length : part.files?.length ?? 0);
  const pictures = new Map(parts.flatMap(part => {
    const id = part.files?.length ? [...part.files].reverse().find(own => vault?.files.some(file => file.id === own && file.mimeType.startsWith('image/'))) : undefined;
    return id ? [[part.id, id] as const] : [];
  }));
  const [adding, setAdding] = React.useState<{ stage: string | null; foot?: boolean } | null>(null);
  const open = (id: string) => onGo({ ...at, part: id, from: null });
  const closed = job.isPosted !== false;
  const rows = React.useMemo(() => parts.map(part => partAsJob(part, closed)), [job.parts, closed]); // eslint-disable-line react-hooks/exhaustive-deps
  const files = new Map(parts.map(part => [part.id, fileCount(part)]));
  const put = (id: string, stageId: string, typed?: string) => {
    const part = parts.find(item => item.id === id);
    if (part) save(list => list.map(item => (item.id === id ? { ...item, ...partStagePatch(item, stageId, todayKey) } : item)), movedWords(tools, part, stageId, typed), { part, stageId });
  };
  const tick = (part: JobPart) => save(onPiece(part.id, item => partTickPatch(item, todayKey)), tickWords(part));
  // Out of ส่งงานแล้ว, at its own status again with the tick that status had.
  const back = (part: JobPart) => save(onPiece(part.id, item => partBackPatch(item, todayKey)), tr("ย้าย {0} กลับมาทำต่อแล้ว", part.name));
  const name = (id: string | undefined, label: string) => { const stageId = stageNamed(tools, label); if (id && stageId) put(id, stageId, label); };

  const own = tools.columns?.columns ?? [];

  // One piece taken out where it is seen: its row, its card, or only what its status or its day says.
  const take = useRemoval();
  const removal = (part: JobPart): Removal => ({ label: tr("ลบงานย่อย"), ask: partRemovalWords(job, part), always: pieceTotal(job, part.id) > 0, run: () => drop(part) });
  const pressed = (part: JobPart) => take.rightClick(part.name, on => [
    on.closest('.wb-part-day') ? Boolean(part.date) && { label: tr("เอาวันออก"), clears: true, run: () => save(list => editPart(list, part.id, { date: null }), tr("เอากำหนดส่งของ {0} ออกแล้ว", part.name)) }
      : on.closest('[data-own]') ? own.flatMap(column => (column.id === on.closest<HTMLElement>('[data-own]')?.dataset.own ? [fieldRemoval(partAsJob(part), column, ownFields(save, part))] : []))[0] ?? false
      : Boolean(on.closest('.wb-field') && part.stage && !partClosed(part)) && { label: tr("ล้างสถานะ"), clears: true, run: () => put(part.id, NO_STAGE) },
    removal(part),
  ]);

  // What stood under ส่งงานแล้ว when the page opened is folded into one line; a piece only ticked stays in the list.
  const [settled] = React.useState(() => new Set(parts.filter(partClosed).map(part => part.id)));

  // A piece carried to another place in the list: the others make room while it is held.
  const carried = React.useRef<string | null>(null), wanted = React.useRef<JobPart[] | null>(null);
  const [preview, setPreview] = React.useState<JobPart[] | null>(null);
  const [dragging, setDragging] = React.useState<string | null>(null);
  const letGo = () => { carried.current = null; wanted.current = null; setPreview(null); setDragging(null); };
  const { todo, done } = partsGroups(preview ?? parts, settled);
  const over = (event: React.DragEvent, id: string) => {
    const held = carried.current;
    if (!held || done.some(part => part.id === held) !== done.some(part => part.id === id)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const list = wanted.current ?? parts;
    if (id !== held) { wanted.current = movePart(list, held, list.findIndex(part => part.id === id)); setPreview(wanted.current); }
  };
  // Back from a piece's page: the piece is in sight where it was pressed.
  const section = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    // A row of the list is wider than its sheet with columns of the person's own: only up and down for it, a card on the board both ways.
    const back = at.from ? section.current?.querySelector(`[data-part="${at.from}"], [data-job="${at.from}"]`) ?? section.current : null;
    back?.scrollIntoView({ block: 'center', inline: back.matches('[data-job]') ? 'center' : 'nearest' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const short = partsShown(todo), long = short < todo.length;
  const all = at.all || todo.findIndex(part => part.id === at.from) >= short;
  const unfolded = at.out ?? (todo.length === 0 || done.some(part => part.id === at.from));

  const check = (part: JobPart) => (
    <button type="button" role="checkbox" aria-checked={part.sent === true} className="wb-part-check" aria-label={tr("ส่งแล้ว: {0}", part.name)}
      onClick={() => tick(part)}><i><Check aria-hidden="true" /></i></button>
  );
  // The page's mark: lines on it once there is a brief.
  const page = (part: JobPart) => (part.note ? <FileText aria-hidden="true" /> : <File aria-hidden="true" />);
  const picture = (part: JobPart, instead: React.ReactNode) => { const id = pictures.get(part.id); return id ? <Picture key={id} id={id}>{instead}</Picture> : instead; };
  const briefed = (part: JobPart) => part.note && <span className="sr-only">{tr("มีบรีฟ")}</span>;
  const clips = (part: JobPart) => (files.get(part.id) ? <small title={tr("{0} ไฟล์", files.get(part.id))}><Paperclip aria-hidden="true" />{files.get(part.id)}<span className="sr-only">{tr("ไฟล์")}</span></small> : null);
  const charged = (part: JobPart) => { const added = pieceTotal(job, part.id); return added > 0 && <em className="wb-charge" title={tr("คิดเงินเพิ่ม")}>+{formatCurrency(added)}</em>; };
  const sentTag = <StageTag stage={{ id: SENT_STAGE, label: tools.names.sent }} />;
  const line = (part: JobPart) => {
    const row = partAsJob(part, closed), stage = ownStageOf(row, tools.stages);
    if (phone) return (
      <li key={part.id} data-part={part.id} data-testid="job-part" className={`wb-part${part.sent ? ' is-sent' : ''}`} {...pressed(part)}>
        {check(part)}
        <button type="button" className="wb-part-open" onClick={() => open(part.id)}>
          <span><b>{part.name}</b><span className="wb-part-facts">{stage && <StageTag stage={stage} />}{(part.sent || part.date) && <DeadlineWords job={row} todayKey={todayKey} />}{own.map(column => { const words = fieldWords(row, column); return words && <span key={column.id} className="wb-part-fact">{column.kind === 'check' ? <><Check aria-hidden="true" />{column.label}</> : <><i>{column.label}</i> {words}</>}</span>; })}{part.note && <span className="wb-part-mark" title={tr("มีบรีฟ")}>{page(part)}{briefed(part)}</span>}{clips(part)}{charged(part)}</span></span>
          {picture(part, null)}
          <ChevronRight aria-hidden="true" />
        </button>
        {take.x(tr("ลบ {0}", part.name), removal(part))}
      </li>
    );
    return (
      <li key={part.id} data-part={part.id} data-testid="job-part" className={`wb-part${part.sent ? ' is-sent' : ''}${dragging === part.id ? ' is-dragging' : ''}`} draggable={total > 1} {...pressed(part)}
        onDragStart={event => { event.stopPropagation(); carried.current = part.id; setDragging(part.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', part.name); }}
        onDragOver={event => over(event, part.id)} onDragEnd={letGo}
        onDrop={event => { const next = wanted.current; if (!carried.current) return; event.preventDefault(); event.stopPropagation(); letGo(); if (next) save(() => next, tr("บันทึกลำดับงานย่อยแล้ว")); }}>
        <span className="wb-part-grip" title={tr("ลากเพื่อสลับลำดับ")}><GripVertical aria-hidden="true" /></span>
        <button type="button" className="wb-part-name" title={part.name} onClick={() => open(part.id)}><i>{picture(part, page(part))}</i><span>{part.name}</span>{part.note && pictures.has(part.id) ? <small title={tr("มีบรีฟ")}><FileText aria-hidden="true" />{briefed(part)}</small> : briefed(part)}{clips(part)}{charged(part)}</button>
        <StageField cell stages={tools.stages} current={stage} ends={endsOf(tools.names, row).slice(0, 1)} group={pieceStageIdOf(row, tools.stages)} editing={tools.stageEditing} label={tr("สถานะของ {0}", part.name)} onPick={stageId => put(part.id, stageId)} onAdd={tools.stageEditing && (label => name(part.id, label))} onTakeBack={partClosed(part) ? () => back(part) : undefined} />
        <span className="wb-part-day"><DayField value={part.date ?? ''} label={tr("กำหนดส่งของ {0}", part.name)} onSet={date => save(list => editPart(list, part.id, { date }), tr("บันทึกกำหนดส่งของ {0} แล้ว", part.name))}>{part.date ? <DueWords part={part} todayKey={todayKey} closed={closed} /> : <span className="wb-field-empty"><Plus aria-hidden="true" />{tr("ใส่วันส่ง")}</span>}</DayField></span>
        <span className="wb-part-out">{check(part)}{part.sent && <SentDay part={part} save={save} />}</span>
        {tools.columns && own.map(column => <span key={column.id} className="wb-part-own" data-own={column.id}><ColumnField cell job={row} column={column} apply={ownFields(save, part)} tools={tools.columns!} /></span>)}
        {take.x(tr("ลบ {0}", part.name), removal(part))}
      </li>
    );
  };

  const room = PARTS_MAX - total;
  const form = adding && <AddParts key={`${adding.stage ?? ''}${adding.foot ?? ''}`} parts={parts} stage={adding.stage} templates={tools.templates} onDrop={tools.onDropTemplate} onClose={() => setAdding(null)}
    onSet={set => { save(list => set.pieces.reduce((all, name) => addParts(all, { name, count: 1, stage: adding.stage }), [...list]), tr("เพิ่มงานย่อย {0} รายการแล้ว", set.pieces.length)); setAdding(null); }}
    onAdd={plan => {
      save(list => addParts(list, plan), tr("เพิ่มงานย่อย {0} รายการแล้ว", Math.min(plan.count, room)));
      // One at a time is typed name after name, each in sight; a whole set is done in one go.
      if (plan.count > 1) setAdding(null); else if (!at.all) onGo({ ...at, all: true, from: null });
    }} />;
  if (!total) return (
    <section ref={section} className={`wb-parts is-empty${phone ? ' is-phone' : ''}`} data-testid="job-parts">
      {form || <button type="button" className="wb-parts-start" onClick={() => setAdding({ stage: null })}><ListChecks aria-hidden="true" /><b>{tr("แยกเป็นงานย่อย")}</b><small>{tr("สำหรับงานเหมาหรืองานที่ส่งหลายชิ้น")}</small></button>}
    </section>
  );
  const sheet = { '--wb-part-own': own.map(column => `${OWN_WIDTH[column.kind]}px`).join(' '), minWidth: own.length ? 666 + own.reduce((sum, column) => sum + OWN_WIDTH[column.kind], 0) : undefined } as React.CSSProperties;
  const head = !phone && (
    <div className="wb-part is-head">
      <span aria-hidden="true"><File />{tr("ชื่องานย่อย")}</span><span aria-hidden="true"><CircleDot />{tr("สถานะงาน")}</span><span aria-hidden="true"><CalendarDays />{tr("กำหนดส่ง")}</span><span aria-hidden="true"><PackageCheck />{tr("ส่งแล้ว")}</span>
      {tools.columns && own.map(column => { const Icon = columnIcon(column); return <span key={column.id} className="wb-part-ownhead" {...take.rightClick(column.label, () => [columnRemoval(tools.columns!, column)])}><Icon aria-hidden="true" /><b title={column.label}>{column.label}</b><ColumnMenu column={column} tools={tools.columns!} /></span>; })}
      <span className="wb-part-plus">{tools.columns && <AddColumn icon tools={tools.columns} />}</span>
    </div>
  );
  const view = (id: PartsAt['view'], icon: React.ReactNode, words: string) => <button type="button" aria-pressed={at.view === id} onClick={() => onGo({ ...at, view: id, from: null })}>{icon}{words}</button>;
  return (
    <section ref={section} className={`wb-parts has-parts${phone ? ' is-phone' : ''}`} data-testid="job-parts">
      <div className="wb-parts-head">
        <h3>{tr("งานย่อย")}</h3>
        <p>{tr("ส่งแล้ว {0}/{1}", sent, total)}<span className="wb-progress-bar" aria-hidden="true"><i style={{ width: `${Math.round(sent / total * 100)}%` }} /></span></p>
      </div>
      <div className="wb-parts-tabs">
        <div role="group" aria-label={tr("มุมมองงานย่อย")}>
          {view('list', <List aria-hidden="true" />, trc("schedule", "รายการ"))}
          {view('board', <Columns3 aria-hidden="true" />, tr("คัมบัง"))}
        </div>
        {!adding && room > 0 && <button type="button" className="wb-parts-new" onClick={() => setAdding({ stage: null })}><Plus aria-hidden="true" />{tr("เพิ่มงานย่อย")}</button>}
      </div>
      {partsAllOut(parts) && job.isPosted === false && tools.onDeliver && (
        <p className="wb-parts-all"><PackageCheck aria-hidden="true" /><span>{tr("ส่งครบทุกชิ้นแล้ว")}</span><button type="button" className="wb-btn is-strong" onClick={() => tools.onDeliver?.(job)}>{tr("ย้ายงานนี้ไป {0}", stageWords({ id: SENT_STAGE, label: tools.names.sent }))}</button></p>
      )}
      {!adding?.foot && form}
      {take.menu}
      {at.view === 'board'
        ? <WorkBoard pieces phone={phone} jobs={rows} stages={tools.stages} names={tools.names} order={tools.order} fileCounts={files} removal={row => { const part = parts.find(item => item.id === row.id); return part && removal(part); }} cover={id => { const own = pictures.get(id); return own && <span className="wb-card-cover"><Picture key={own} id={own} /></span>; }} onOpen={row => open(row.id)} onMove={put}
            onAddStage={tools.stageEditing && ((label, id) => name(id, label))} onAdd={room > 0 ? stageId => setAdding({ stage: stageId === NO_STAGE ? null : stageId }) : undefined} />
        : <div className={`wb-partlist${own.length && !phone ? ' is-wide' : ''}`}><div style={phone ? undefined : sheet}>
            {todo.length > 0 && head}
            {todo.length > 0 && <ul>{(all ? todo : todo.slice(0, short)).map(line)}</ul>}
            {long && <button type="button" className="wb-parts-more" aria-expanded={all} onClick={() => onGo({ ...at, all: !all, from: null })}>{all ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{all ? tr("ย่อรายการ") : tr("ดูอีก {0} ชิ้น", todo.length - short)}</button>}
            {adding?.foot ? form : room > 0 && todo.length > 0 && <button type="button" className="wb-parts-more" onClick={() => setAdding({ stage: null, foot: true })}><Plus aria-hidden="true" />{tr("เพิ่มงานย่อย")}</button>}
            {done.length > 0 && <>
              <button type="button" className="wb-parts-group" aria-expanded={unfolded} onClick={() => onGo({ ...at, out: !unfolded, from: null })}><ChevronRight aria-hidden="true" />{sentTag}<small>{done.length}</small></button>
              {unfolded && <>{todo.length === 0 && head}<ul className="is-out">{done.map(line)}</ul></>}
            </>}
          </div></div>}
    </section>
  );
}

/** A new row: one name and how many of it, คลิป × 30. The days are there for a lot delivered on a schedule, and may be left empty. */
function AddParts({ parts, stage, templates = [], onAdd, onSet, onDrop, onClose }: { templates?: readonly WorkTemplate[]; onSet: (set: WorkTemplate) => void; onDrop?: (id: string) => void; parts: readonly JobPart[]; stage: string | null; onAdd: (plan: NewParts) => void; onClose: () => void }) {
  const [name, setName] = React.useState(''), [count, setCount] = React.useState('1'), [first, setFirst] = React.useState(''), [every, setEvery] = React.useState('1');
  const form = React.useRef<HTMLFormElement>(null), typing = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const room = PARTS_MAX - parts.length, asked = Number(count) || 0, many = Math.min(asked, room);
  const plan: NewParts = { name, count: many, stage, first: first || undefined, every: many > 1 ? Number(every) || 0 : 0 };
  const names = partNames(parts, name, many);
  const digits = (value: string) => value.replace(/\D/g, '').slice(0, 3);
  const short = (day: string) => safeFormatThaiDate(day, { day: 'numeric', month: 'short' });
  const last = first && names.length > 1 ? addParts(parts, plan).at(-1)?.date : undefined;
  const take = useRemoval();
  const removal = (set: WorkTemplate): Removal | undefined => onDrop && { label: tr("ลบชุดงานย่อย"), always: true, ask: tr("ลบชุด {0} หรือไม่ งานย่อยที่ใส่ไว้ในงานแล้วยังอยู่ครบ", set.name), run: () => onDrop(set.id) };
  const dayLabel = asked > 1 ? tr("กำหนดส่งชิ้นแรก") : tr("กำหนดส่ง");
  return (
    <form ref={form} className="wb-partform" data-testid="add-parts"
      onSubmit={event => { event.preventDefault(); if (!names.length || asked > room) return; onAdd(plan); if (many === 1) { setName(''); typing.current?.focus(); } }}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); onClose(); } }}>
      <div className="wb-partform-name">
        <File aria-hidden="true" />
        <input ref={typing} autoFocus value={name} maxLength={PART_NAME_MAX - 4} aria-label={tr("ชื่องานย่อย")} placeholder={tr("ชื่องานย่อย เช่น คลิป")} autoComplete="off" onChange={event => setName(event.target.value)} />
        <span className="wb-count">
          <button type="button" aria-label={tr("ลดจำนวน")} disabled={asked <= 1} onClick={() => setCount(String(Math.max(1, asked - 1)))}><Minus aria-hidden="true" /></button>
          <input value={count} inputMode="numeric" aria-label={tr("จำนวนชิ้น")} autoComplete="off" onFocus={event => event.target.select()} onChange={event => setCount(digits(event.target.value))} />
          <button type="button" aria-label={tr("เพิ่มจำนวน")} disabled={asked >= room} onClick={() => setCount(String(Math.min(room, asked + 1)))}><Plus aria-hidden="true" /></button>
        </span>
      </div>
      {!name && templates.length > 0 && (
        <div className="wb-partsets" role="group" aria-label={tr("ชุดงานย่อยที่บันทึกไว้")}>
          {templates.map(set => <span key={set.id} className="wb-partset" {...take.rightClick(set.name, () => [removal(set)])}><button type="button" disabled={set.pieces.length > room} title={set.pieces.join(', ')} onClick={() => onSet(set)}><ListChecks aria-hidden="true" /><span>{set.name}</span><small>{set.pieces.length}</small></button>{take.x(tr("ลบ {0}", set.name), removal(set))}</span>)}
          {take.menu}
        </div>
      )}
      <div className="wb-partform-foot">
        <span className={`wb-partform-chip${first ? ' is-set' : ''}`}><CalendarDays aria-hidden="true" /><span>{first ? short(first) : dayLabel}</span>
          <input type="date" value={first} aria-label={dayLabel} onClick={event => { try { event.currentTarget.showPicker?.(); } catch { /* the field still takes a typed day */ } }} onChange={event => setFirst(event.target.value)} /></span>
        {asked > 1 && first && <label className="wb-partform-chip is-set">{tr("ห่างกัน")}<input value={every} inputMode="numeric" aria-label={tr("ห่างกันกี่วัน")} autoComplete="off" onFocus={event => event.target.select()} onChange={event => setEvery(digits(event.target.value))} />{trc("apart", "วัน")}</label>}
        <p role="status">{asked > room ? tr("เพิ่มได้อีก {0} ชิ้นในงานนี้", room) : names.length > 1 ? `${tr("{0} ถึง {1}", names[0], names[names.length - 1])}${last ? ` · ${short(first)} – ${short(last)}` : ''}` : ''}</p>
        <span className="wb-partform-do">
          <button type="button" className="wb-btn" onClick={onClose}>{tr("ยกเลิก")}</button>
          <button type="submit" className="wb-btn is-strong" disabled={!names.length || asked > room}>{many > 1 ? tr("เพิ่ม {0} ชิ้น", many) : tr("เพิ่ม")}</button>
        </span>
      </div>
    </form>
  );
}

type PieceProps = PartsProps & { part: JobPart; /** What was just kept, with เลิกทำ. */ line?: React.ReactNode };

/** Where the person is, on the window's top line: the job's name to go back by, the piece before and after, and ··· for its place and taking it out. */
export function PartBar({ job, part, tools, apply, at, onGo, phone = false, line }: PieceProps) {
  const parts = partsOf(job), index = parts.findIndex(item => item.id === part.id);
  const save = usePartsSave(job, tools, apply);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null), [sure, setSure] = React.useState(false);
  const close = () => { setAnchor(null); setSure(false); };
  const back = () => onGo({ ...at, part: null, from: part.id });
  const turn = (by: -1 | 1) => { const next = parts[index + by]; if (next) onGo({ ...at, part: next.id }); };
  const shift = (by: -1 | 1) => { close(); save(list => movePart(list, part.id, index + by), tr("บันทึกลำดับงานย่อยแล้ว")); };
  const drop = usePartRemove(job, tools, apply), remove = () => { close(); back(); drop(part); };
  return (
    <nav className={`wb-partnav${phone ? ' is-phone' : ''}`} aria-label={tr("งานย่อย")}>
      <button type="button" className="wb-partback" onClick={back} title={tr("กลับไปที่ {0}", job.name)}><ChevronLeft aria-hidden="true" /><span>{job.name}</span></button>
      {line}
      <span className="wb-partcount">{tr("{0} จาก {1}", index + 1, parts.length)}</span>
      <button type="button" className="wb-iconbtn" disabled={index <= 0} onClick={() => turn(-1)} aria-label={tr("งานย่อยก่อนหน้า")} title={tr("งานย่อยก่อนหน้า")}><ChevronUp aria-hidden="true" /></button>
      <button type="button" className="wb-iconbtn" disabled={index >= parts.length - 1} onClick={() => turn(1)} aria-label={tr("งานย่อยถัดไป")} title={tr("งานย่อยถัดไป")}><ChevronDown aria-hidden="true" /></button>
      <button type="button" className="wb-iconbtn" aria-haspopup="dialog" aria-expanded={Boolean(anchor)} onClick={event => setAnchor(event.currentTarget)} aria-label={tr("ตัวเลือกของ {0}", part.name)} title={tr("ย้ายลำดับหรือลบ")}><MoreHorizontal aria-hidden="true" /></button>
      <Anchored anchor={anchor} onClose={close} label={tr("ตัวเลือกของ {0}", part.name)} width={sure ? 280 : 220}>
        {sure ? (
          <div className="wb-partmenu is-sure">
            <p role="alert">{partRemovalWords(job, part)}</p>
            <div><button type="button" className="wb-btn" onClick={() => setSure(false)}>{tr("ยกเลิก")}</button><button type="button" className="wb-btn is-danger" onClick={remove}>{tr("ลบ")}</button></div>
          </div>
        ) : (
          <div className="wb-partmenu">
            <button type="button" disabled={index <= 0} onClick={() => shift(-1)}><ArrowUp aria-hidden="true" />{tr("เลื่อนขึ้น")}</button>
            <button type="button" disabled={index >= parts.length - 1} onClick={() => shift(1)}><ArrowDown aria-hidden="true" />{tr("เลื่อนลง")}</button>
            <button type="button" className="is-danger" onClick={() => setSure(true)}><Trash2 aria-hidden="true" />{tr("ลบงานย่อย")}</button>
          </div>
        )}
      </Anchored>
    </nav>
  );
}

/** A piece's own page, in place of the job's in the same window: nothing under it but the brief and the files. On computers its PartBar is the window's top line. */
export function PartPage({ cover, ...props }: PieceProps & { /** The job's picture, across the top of the page. */ cover?: React.ReactNode }) {
  const { job, part, tools, apply, at, onGo, phone = false, line } = props;
  const row = partAsJob(part), todayKey = toLocalDateKey();
  const save = usePartsSave(job, tools, apply);
  const drop = usePartRemove(job, tools, apply);
  const root = React.useRef<HTMLDivElement>(null);
  // Each piece's page opens at its top.
  React.useLayoutEffect(() => { (phone ? root.current?.closest('.ksm-peek') : root.current?.querySelector('.wb-page'))?.scrollTo(0, 0); }, [part.id, phone]);
  const put = (stageId: string, typed?: string) => save(list => list.map(item => (item.id === part.id ? { ...item, ...partStagePatch(item, stageId, todayKey) } : item)), movedWords(tools, part, stageId, typed), { part, stageId });
  const name = tools.stageEditing && ((label: string) => { const stageId = stageNamed(tools, label); if (stageId) put(stageId, label); });
  const attached = React.useCallback((ids: string[]) => save(list => editPart(list, part.id, { files: [...new Set([...(list.find(item => item.id === part.id)?.files ?? []), ...ids])].slice(0, PART_FILES_MAX) }), tr("แนบไฟล์แล้ว")), [save, part.id]);
  const stage = ownStageOf(row, tools.stages);
  const title = <JobTitle key={part.id} job={row} disabled={false} apply={(patch, words) => save(list => editPart(list, part.id, { name: patch.name }), words)} />;
  // Anywhere on the page that is not a field of its own.
  const take = useRemoval();
  const pressed = take.rightClick(part.name, on => (on.closest('a, .wb-note') ? [] : [{ label: tr("ลบงานย่อย"), always: true, ask: partRemovalWords(job, part),
    run: () => { onGo({ ...at, part: null, from: part.id }); drop(part); } }]));
  const noDay = () => save(list => editPart(list, part.id, { date: null }), tr("เอากำหนดส่งของ {0} ออกแล้ว", part.name));
  // Only written down: its status and its planned day stay as they are. The tick is this status's own.
  const tick = () => save(onPiece(part.id, item => partTickPatch(item, todayKey)), tickWords(part));
  const back = () => save(onPiece(part.id, item => partBackPatch(item, todayKey)), tr("ย้าย {0} กลับมาทำต่อแล้ว", part.name));
  const sentLine = (
    <div className="wb-part-sentline">
      <button type="button" role="checkbox" aria-checked={part.sent === true} className="wb-part-sent" onClick={tick}><i><Check aria-hidden="true" /></i><span>{part.sent ? tr("ส่งแล้ว") : tr("ยังไม่ส่ง")}</span></button>
      {part.sent && <SentDay line part={part} save={save} />}
    </div>
  );
  const ends = endsOf(tools.names, row).slice(0, 1), group = pieceStageIdOf(row, tools.stages);
  const fields = (
    <div className={`wb-props${phone ? ' ksm-peek-rows' : ''}`}>
      {phone ? <StagePicker stages={tools.stages} current={stage} ends={ends} group={group} onPick={put} onAdd={name} />
        : <PeekRow icon={CircleDot} label={tr("สถานะงาน")} clear={stage && { label: tr("ล้างสถานะ"), clears: true, run: () => put(NO_STAGE) }}><StageField stages={tools.stages} current={stage} ends={ends} group={group} editing={tools.stageEditing} label={tr("สถานะของ {0}", part.name)} onPick={stageId => put(stageId)} onAdd={name} onTakeBack={partClosed(part) ? back : undefined} /></PeekRow>}
      <PeekRow icon={CalendarDays} label={tr("กำหนดส่ง")} ownButton clear={Boolean(part.date) && { label: tr("เอาวันออก"), clears: true, run: noDay }}><DayField line value={part.date ?? ''} label={tr("กำหนดส่งของ {0}", part.name)} onSet={date => save(list => editPart(list, part.id, { date }), tr("บันทึกกำหนดส่งของ {0} แล้ว", part.name))}
        onClear={noDay}><DueWords part={part} todayKey={todayKey} closed={job.isPosted !== false} /></DayField></PeekRow>
      <PeekRow icon={PackageCheck} label={tr("การส่งงาน")} ownButton>{sentLine}</PeekRow>
      <div className="wb-extrasrow"><PeekRow icon={CirclePlus} label={tr("คิดเงินเพิ่ม")}><JobExtras key={part.id} job={job} part={part} apply={apply} used={tools.termsUsed} phone={phone} /></PeekRow></div>
      {tools.columns && <ColumnRows job={row} tools={tools.columns} apply={ownFields(save, part)} phone={phone} />}
    </div>
  );
  const work = <JobWorkArea key={part.id} job={row} phone={phone} noteMax={PART_NOTE_MAX} piece={{ job, files: part.files ?? [], onAttached: attached }}
    onSaveNote={(_, note) => save(list => editPart(list, part.id, { note }), '')} />;
  if (phone) return <div ref={root} className="wb-partpage is-phone" data-testid="part-page"><PartBar key={part.id} {...props} line={undefined} />{title}{line}{fields}<div className="ksm-peek-work">{work}</div></div>;
  return (
    <div ref={root} className="wb-partpage flex min-h-0 flex-1 flex-col" data-testid="part-page">
      <div className="wb-page" {...pressed}>{cover}<div className="wb-page-in"><div>{title}{fields}</div>{work}</div></div>
      {take.menu}
    </div>
  );
}
