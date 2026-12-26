import React from 'react';
import { AlignLeft, ArrowDown, ArrowUp, Briefcase, CalendarDays, Check, ChevronDown, ChevronRight, CircleDollarSign, CircleDot, Columns3, ListChecks, PackageCheck, Palette, Paperclip, Plus, Search, SlidersHorizontal, Sparkles, User, Wallet, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { deliveryDayOf } from '../../../../shared/deliveryDay';
import { NO_STAGE, PAID_STAGE, STAGES_MAX, STAGE_LABEL_MAX, editStage, isEnd, isGroup, ownStageOf, stageIdOf, stageTone, type GroupNames, type WorkStage } from '../../../../shared/workStages';
import { partAsJob, partsOf, partsProgress } from '../../../../shared/jobParts';
import { formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { ClientField, DayField, PaymentCell, ValueField } from './JobFields';
import { deliveryEdit, hasInstallments } from '../jobs/jobFieldEdits';
import { NewJobCard, NewJobRow } from './NewJob';
import type { JobDraft } from './jobDraft';
import { AddStage } from './AddStage';
import { AddJobButton, DressButton, ManageStagesButton, TemplatesButton } from './BoardActs';
import { CarryLayer, useCarry } from './CarryCard';
import { StageDialog } from './StagePicker';
import { StageEditButton, StageField, type StageEditing } from './StageMenu';
import { StageCharge, StageTag, stageWords } from './StageTag';
import { useFill } from './useFill';
import { useSlide } from './useSlide';
import { AddColumn, ColumnField, ColumnMenu, ColumnSum, columnIcon, columnRemoval, fieldRemoval, isFigure, type ColumnTools } from './JobColumns';
import { buildBoard, daysToDeliver, endsOf, nextPayDay, paymentOf, type BoardColumn } from './boardData';
import { stageRemoval, useRemoval, type Removal } from './RemoveMenu';
import type { BoardCoverId, BoardPaper } from '../../../../shared/boardLook';
import { tr, trc } from '../../i18n/tr';
import './board.css';
import { BoardArt } from './BoardArt';
import { picturesOf } from './cardPicture';
import './boardLook.css';

// The board and the table of ตารางงาน (owner, 2026-12-18, their Notion "Flow Board": "มี flowboard แบบนี้ ... จะได้เห็นสถานะด้วย"):
// a column per สถานะงาน with its jobs as cards, dragged from one to the next on computers and moved with the card's own
// stage button everywhere; or the same jobs as rows. The columns scroll inside the board, never the page.
// Then closer to that Notion itself (same day: "แกะหน้าตารางให้หมด ทำให้มันคล้ายๆกัน"): a column wears its status's colour, and a
// table cell is changed where it is. Every column's name is changed by a press on it, the app's own two as well, and a new
// status is added at the far end, never between the columns ("ใน Notion มันมีแต่ new group").
// A whole column is dragged by its name to any place, the app's own two as well (owner, 2026-12-19: "โยกได้หมดเลย"); the others
// make room while it is held. On phones, where a column fills the screen, จัดการสถานะ moves them, and a card is held and carried (CarryCard.tsx).
// A card's last line is its work on the left and its money on the right, each changed by a press on it, the job not opened (owner,
// 2026-12-19: "ไม่อยากกดเข้าไปเปลี่ยนสถานะ"). The one never moves the other: a job paid for may still be in ดราฟ 3.

/** A job with งานย่อย (owner, 2026-12-19): how many are out, and the piece whose day comes first. */
function PartsLine({ job, todayKey }: { job: Job; todayKey: string }) {
  const { total, sent, next } = partsProgress(partsOf(job));
  if (!total) return null;
  return (
    <span className="wb-progress">
      <span className="wb-progress-words"><ListChecks aria-hidden="true" />{tr("ส่งแล้ว {0}/{1}", sent, total)}<span className="wb-progress-bar" aria-hidden="true"><i style={{ width: `${Math.round(sent / total * 100)}%` }} /></span></span>
      {next && job.isPosted === false && <span className="wb-progress-next"><b>{tr("ถัดไป {0}", next.name)}</b><DeadlineWords job={partAsJob(next)} todayKey={todayKey} /></span>}
    </span>
  );
}

export interface CommonProps {
  jobs: readonly Job[];
  stages: readonly WorkStage[];
  /** What ยังไม่มีสถานะ, ส่งงานแล้ว and รับเงินแล้ว are called on this account. */
  names: GroupNames;
  fileCounts: ReadonlyMap<string, number>;
  onOpen: (job: Job) => void;
  onMove?: (jobId: string, stageId: string) => void;
  /** A status typed by name: added to the list, and taken by the job when one is given. */
  onAddStage?: (label: string, jobId?: string) => void;
  onManage?: () => void;
  /** Renaming, colouring, moving and removing a status where it is seen. */
  editing?: StageEditing;
  /** A job typed right here (owner, 2026-12-19: "เพิ่มงานได้ตรงนั้นเลย"); gives its id back. */
  onCreate?: (draft: JobDraft) => string | null;
  /** Asks เลขา to set the board up; only where เลขา is there. */
  onAsk?: () => void;
  /** Opens the boards by trade (TradeBoards.tsx), once their own card is closed. */
  onChoose?: () => void;
  /** Taking one of them out: a right click on it, or its ✕. */
  removal?: (job: Job) => Removal | undefined;
  /** A job changed where it is seen; `words` when it is worth saying, with เลิกทำ for `undo`. */
  onSave?: (job: Job, patch: Partial<Job>, words?: string, undo?: boolean) => void;
  /** คิดเงินเพิ่ม of a job, from its money menu. */
  onExtras?: (job: Job) => void;
}

/** เลขา sets the board up for the person's own work (owner, 2026-12-19: "เผื่อคนใช้ไม่เป็น"), offered while it has no status. */
function AskForBoard({ onAsk }: { onAsk: () => void }) {
  return <button type="button" className="wb-ask" onClick={onAsk}><Sparkles aria-hidden="true" /><span><b>{tr("ให้เลขาช่วยจัดบอร์ด")}</b><small>{tr("บอกว่าทำงานอะไร เลขาคิดสถานะกับงานย่อยให้")}</small></span><ChevronRight aria-hidden="true" /></button>;
}

/** The boards by trade (owner, 2026-12-26), beside it while their own card is closed. */
function ChooseBoard({ onChoose }: { onChoose: () => void }) {
  return <button type="button" className="wb-ask" onClick={onChoose}><Columns3 aria-hidden="true" /><span><b>{tr("เลือกเทมเพลตบอร์ด")}</b><small>{tr("มีขั้นตอนงานจัดไว้ให้ แก้ไขได้ทุกรายการ")}</small></span><ChevronRight aria-hidden="true" /></button>;
}

/** The job just typed in, marked for a moment so it is seen where it landed. */
export function useFresh(onCreate: CommonProps['onCreate']) {
  const [fresh, setFresh] = React.useState<string | null>(null);
  const create = (draft: JobDraft) => { const id = onCreate?.(draft) ?? null; if (id) setFresh(id); return Boolean(id); };
  return { fresh, create };
}

/** "รับเงินครบ", "รับแล้ว ฿2,000" or nothing received yet. */
/** `day`: beside a status that already says the money is in, only the day it came. */
export function PaymentWords({ job, day = false }: { job: Job; day?: boolean }) {
  const payment = paymentOf(job);
  if (payment === 'paid' && day) return <span className="wb-partial">{tr("รับครบ")}</span>;
  if (payment === 'paid') return <span className="wb-paid"><Check aria-hidden="true" />{tr("รับเงินครบ")}</span>;
  if (payment === 'partial') return <span className="wb-partial">{tr("รับแล้ว {0}", formatCurrency(job.received || 0))}</span>;
  return <span className="wb-unpaid">{tr("ยังไม่รับเงิน")}</span>;
}

/** A card's second line: the day its money comes (the next instalment's, when it is paid in parts), or came. */
function PayDayWords({ job, todayKey }: { job: Job; todayKey: string }) {
  const at = nextPayDay(job), day = at && safeFormatThaiDate(at, { day: 'numeric', month: 'short' });
  if (paymentOf(job) === 'paid') return <span className="wb-payday is-in">{day ? tr("เงินเข้าแล้ว {0}", day) : tr("เงินเข้าแล้ว")}</span>;
  if (!at) return <span className="wb-payday is-none">{tr("ยังไม่มีวันรับเงิน")}</span>;
  const late = Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${at}T00:00:00Z`)) / 86_400_000);
  return <span className={`wb-payday${late > 0 ? ' is-late' : ''}`}>{late > 0 ? tr("เลยวันรับเงิน {0} วัน", late) : late === 0 ? tr("รับเงินวันนี้") : tr("รับเงิน {0}", day as string)}</span>;
}

/** The delivery day: how near or late it is, or that the work is delivered, since a status never says so. */
/** `plain`: on a card, where the words say it and no icon does. */
export function DeadlineWords({ job, todayKey, plain = false }: { job: Job; todayKey: string; plain?: boolean }) {
  if (job.isPosted !== false) return <span className="wb-date">{!plain && <PackageCheck aria-hidden="true" />}<span>{job.postDate ? tr("ส่งแล้ว {0}", safeFormatThaiDate(job.postDate, { day: 'numeric', month: 'short' })) : tr("ส่งแล้ว")}</span></span>;
  if (!deliveryDayOf(job)) return <span className="wb-date is-none">{tr("ไม่มีกำหนดส่ง")}</span>;
  const left = daysToDeliver(job, todayKey);
  const day = safeFormatThaiDate(job.postDate, { day: 'numeric', month: 'short' });
  const near = left === null ? '' : left < 0 ? tr("เลย {0} วัน", -left) : left === 0 ? tr("วันนี้") : left === 1 ? tr("พรุ่งนี้") : '';
  return <span className={`wb-date${left !== null && left < 0 ? ' is-late' : left !== null && left <= 1 ? ' is-near' : ''}`}>{!plain && <CalendarDays aria-hidden="true" />}<span>{plain && !near ? tr("ส่ง {0}", day) : day}{near && ` · ${near}`}</span></span>;
}

/** A column's name: pressed, it is typed over where it is. Enter or leaving it keeps it, Escape does not. */
function ColumnName({ column, onRename }: { column: BoardColumn; onRename?: (typed: string) => void }) {
  const [typed, setTyped] = React.useState<string | null>(null);
  const shown = stageWords(column);
  if (!onRename) return <StageTag stage={column} />;
  if (typed === null) return <button type="button" className="wb-colname" onClick={() => setTyped(shown)} aria-label={tr("เปลี่ยนชื่อ {0}", shown)} title={tr("กดเพื่อเปลี่ยนชื่อ")}><StageTag stage={column} /></button>;
  const keep = () => { setTyped(null); if (typed.replace(/\s+/g, ' ').trim() !== shown) onRename(typed); };
  return (
    <input className="wb-colname-input" autoFocus value={typed} maxLength={STAGE_LABEL_MAX} enterKeyHint="done" autoComplete="off" aria-label={tr("ชื่อใหม่ของ {0}", shown)}
      onFocus={event => event.currentTarget.select()} onChange={event => setTyped(event.target.value)} onBlur={keep}
      onKeyDown={event => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === 'Escape') { event.stopPropagation(); setTyped(null); }
      }} />
  );
}

const HOLD_LEARNED = 'krarok_board_hold';
/** The one line that says a card can be carried, until the first one has been. */
function useHoldHint(on: boolean) {
  const [learned, setLearned] = React.useState(() => { try { return localStorage.getItem(HOLD_LEARNED) === '1'; } catch { return false; } });
  const learn = () => { if (learned) return; setLearned(true); try { localStorage.setItem(HOLD_LEARNED, '1'); } catch { /* a private window */ } };
  return { hinting: on && !learned, learn };
}

export function WorkBoard({ jobs, stages, names: groupNames, order, fileCounts, onOpen, onMove, onAddStage, onManage, editing, onRenameGroup, onOrder, onAdd, onCreate, onAsk, onChoose, onSeeSent, removal, onSave, onExtras, pictures, phone = false, pieces = false, cover, paper, onDress, onTemplates }: CommonProps & {
  /** Where the columns stand (settings.stageOrder), and the ids on screen in a new order. */
  order?: readonly string[];
  onOrder?: (ids: string[]) => void;
  /** Another name for one of the board's own groups; what it holds stays. */
  onRenameGroup?: (id: string, typed: string) => void;
  /** Another way to add in this column than typing it there: the pieces have a form of their own. */
  onAdd?: (stageId: string) => void;
  onSeeSent?: () => void;
  phone?: boolean;
  /** The pieces of one job (JobParts.tsx) rather than the jobs: no client, no money, every delivered one shown. */
  pieces?: boolean;
  /** The paper under the columns (settings.boardLook). */
  paper?: BoardPaper;
  /** Opens แต่งบอร์ด; given only while the board has no cover, which has the button itself. */
  onDress?: () => void;
  /** Opens the board templates, beside it. */
  onTemplates?: () => void;
  /** The jobs' photographs, as every view of งาน shows them. */
  pictures?: ReadonlyMap<string, BoardCoverId>;
  /** A card's own picture, across its top. */
  cover?: (id: string) => React.ReactNode;
}) {
  const todayKey = toLocalDateKey();
  const photographs = React.useMemo(() => pictures ?? picturesOf(pieces ? [] : jobs), [jobs, pieces, pictures]);
  const kept = React.useMemo(() => buildBoard(jobs, stages, groupNames, order, pieces), [jobs, stages, groupNames, order, pieces]);
  // A column being carried, and the order it would leave if let go here.
  const carried = React.useRef<string | null>(null);
  const [carrying, setCarrying] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<string[] | null>(null);
  // The same order at once: a quick drop can come before the page has drawn the last move.
  const wanted = React.useRef<string[] | null>(null);
  const [renaming, setRenaming] = React.useState<string | null>(null);
  const columns = React.useMemo(() => (preview ? [...kept].sort((a, b) => preview.indexOf(a.id) - preview.indexOf(b.id)) : kept), [kept, preview]);
  const ids = columns.map(column => column.id);
  const movable = Boolean(onOrder) && !phone;
  const letGo = () => { carried.current = null; wanted.current = null; setCarrying(null); setPreview(null); };
  const dragged = React.useRef<string | null>(null);
  const [dragging, setDragging] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState<Job | null>(null);
  const rail = React.useRef<HTMLDivElement>(null);
  useSlide(rail, ids.join(' '));
  useFill(rail, !pieces, phone ? 12 : 24);
  // The column a new job is being typed in.
  const [typing, setTyping] = React.useState<string | null>(null);
  const { fresh, create } = useFresh(onCreate);
  const add = onCreate ? setTyping : onAdd;
  const take = useRemoval();
  const [near, setNear] = React.useState(0);
  const endDrag = () => { dragged.current = null; setDragging(null); setOver(null); };
  const open = jobs.filter(job => job.isPosted === false).length;

  // The place under the pointer, counted in columns: they are all as wide, so it stays put while the others slide.
  const carryOver = (event: React.DragEvent) => {
    const id = carried.current, box = rail.current, all = shownColumns();
    if (!id || !box || all.length < 2) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const wide = all[1].offsetLeft - all[0].offsetLeft, x = event.clientX - box.getBoundingClientRect().left + box.scrollLeft - all[0].offsetLeft;
    const to = Math.max(0, Math.min(all.length - 1, Math.floor(x / wide)));
    const now = wanted.current ?? ids;
    if (now[to] === id) return;
    const next = now.filter(other => other !== id);
    next.splice(to, 0, id);
    wanted.current = next;
    setPreview(next);
  };
  const shownColumns = () => Array.from(rail.current?.querySelectorAll<HTMLElement>('.wb-col[data-stage]') ?? []);
  // Phones: the row of stage names follows the column on screen, and a press on a name brings its column.
  const jump = (index: number) => {
    const all = shownColumns(), column = all[index];
    if (column && rail.current) rail.current.scrollTo({ left: column.offsetLeft - all[0].offsetLeft, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const follow = () => {
    const box = rail.current;
    if (!box) return;
    const all = shownColumns(), from = all.map(column => Math.abs(column.offsetLeft - all[0].offsetLeft - box.scrollLeft));
    setNear(box.scrollLeft + box.clientWidth >= box.scrollWidth - 4 ? all.length - 1 : from.indexOf(Math.min(...from)));
  };
  const carry = useCarry(rail, {
    on: phone && Boolean(onMove),
    onDrop: (id, stageId) => { learn(); onMove?.(id, stageId); },
    onTurn: by => { const to = near + by; if (to < 0 || to >= columns.length) return false; jump(to); return true; },
  });
  const lifted = carry.carried ? jobs.find(job => job.id === carry.carried?.id) : undefined;
  const { hinting, learn } = useHoldHint(phone && Boolean(onMove));
  const names = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const row = names.current, name = row?.children[near] as HTMLElement | undefined;
    if (row && name) row.scrollTo({ left: name.offsetLeft - (row.clientWidth - name.offsetWidth) / 2, behavior: 'smooth' });
  }, [near]);

  const ends = (job: Job) => (pieces ? endsOf(groupNames, job).slice(0, 1) : endsOf(groupNames, job));
  const card = (job: Job, column: BoardColumn) => {
    const files = fileCounts.get(job.id) ?? 0, money = !pieces && onMove ? onSave : undefined;
    // Read from the top, each step quieter than the one before (owner, 2026-12-22): the job, the day its money comes, how much; who for and when
    // it is due stay small, and only a day that is near or past takes a colour. A job's name lies on its photograph (owner, 2026-12-23).
    const words = (
      <>
        <b>{job.name}</b>
        <span className="wb-sub">
          {job.client && <span className="wb-client">{job.client}</span>}
          {(job.note || files > 0) && (
            <span className="wb-marks">
              {job.note && <span title={tr("มีบรีฟ")}><AlignLeft aria-hidden="true" /><span className="sr-only">{tr("มีบรีฟ")}</span></span>}
              {files > 0 && <span title={tr("{0} ไฟล์", files)}><Paperclip aria-hidden="true" />{files}<span className="sr-only">{tr("ไฟล์")}</span></span>}
            </span>
          )}
          <DeadlineWords plain job={job} todayKey={todayKey} />
        </span>
      </>
    );
    const photo = pieces ? undefined : photographs.get(job.id);
    return (
      <li key={job.id} className={`wb-card${dragging === job.id ? ' is-dragging' : ''}${carry.carried?.id === job.id ? carry.carried.shown ? ' is-lifted is-away' : ' is-lifted' : ''}${fresh === job.id ? ' is-fresh' : ''}`} data-testid="board-card" data-job={job.id} {...take.rightClick(job.name, () => [removal?.(job)])}
        draggable={!phone && Boolean(onMove)}
        onDragStart={event => { dragged.current = job.id; setDragging(job.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', job.name); }}
        onDragEnd={endDrag}>
        <button type="button" className="wb-card-open" onClick={() => onOpen(job)}>
          {cover?.(job.id)}
          {!photo ? words : <span className="wb-face"><BoardArt card cover={photo} /><span className="wb-face-words">{words}</span></span>}
          <PartsLine job={job} todayKey={todayKey} />
          {!pieces && <span className="wb-money"><PayDayWords job={job} todayKey={todayKey} /><strong>{formatCurrency(job.value || 0)}</strong>{!money && <PaymentWords job={job} />}</span>}
        </button>
        {take.x(tr("ลบ {0}", job.name), removal?.(job))}
        {onMove && (
          <div className="wb-card-do">
            {phone
              ? <button type="button" className={`wb-field is-chip wb-tone is-${stageTone(column)}`} onClick={() => setPicking(job)} aria-label={tr("ย้ายสถานะของ {0}", job.name)}>{column.id === NO_STAGE ? <span className="wb-field-empty"><Plus aria-hidden="true" />{tr("ใส่สถานะ")}</span> : <StageTag stage={column} />}<ChevronDown aria-hidden="true" /></button>
              : <StageField chip stages={stages} current={ownStageOf(job, stages)} ends={ends(job)} group={column.id} editing={editing} label={tr("สถานะของ {0}", job.name)} onPick={stageId => onMove(job.id, stageId)} onAdd={onAddStage && (label => onAddStage(label, job.id))} />}
            {money && <PaymentCell chip phone={phone} job={job} onSave={(patch, said, undo) => money(job, patch, said, undo)} onOpen={() => onOpen(job)} onExtras={onExtras && (() => onExtras(job))}><PaymentWords job={job} day={column.id === PAID_STAGE} /></PaymentCell>}
          </div>
        )}
      </li>
    );
  };

  const canAdd = Boolean(onAddStage) && stages.length < STAGES_MAX;
  // Nothing added yet: what a status is for, said once, where the first one is typed.
  const start = canAdd && stages.length === 0;
  const startWords = tr("พิมพ์สถานะของคุณเองได้ เช่น รอลูกค้าตรวจ หรือกำลังจัดส่ง จะใส่หรือไม่ก็ได้ เพิ่มแล้วเลือกใช้ได้กับทุกงาน");
  // On a phone the row of names above says which column this is: the column needs no heading of its own under it.
  const tabs = phone && stages.length > 0;
  return (
    <div className={`wb${phone ? ' is-phone' : ''}${tabs ? ' has-tabs' : ''}${pieces ? ' is-pieces' : ''}${paper && paper !== 'plain' ? ` has-paper is-${paper}` : ''}`} data-testid="work-board">
      {!phone && !pieces && (
        <div className="wb-bar">
          <p>{tr("ยังไม่ส่ง {0} งาน", open)}{onMove && stages.length > 0 && <span> · {movable ? tr("ลากการ์ดเพื่อย้ายสถานะ ลากชื่อช่องเพื่อสลับที่") : tr("ลากการ์ดเพื่อย้ายสถานะ กดการ์ดเพื่อดูบรีฟและไฟล์")}</span>}{removal && open > 0 && !phone && <span className="wb-mouse"> · {tr("คลิกขวาเพื่อลบ")}</span>}</p>
          <div>
            {onDress && <DressButton onClick={onDress} />}
            {onTemplates && <TemplatesButton onClick={onTemplates} />}
            {onManage && stages.length > 0 && <ManageStagesButton stages={stages} onClick={onManage} />}
            {add && <AddJobButton onClick={() => add(columns.find(column => !isEnd(column.id))?.id ?? NO_STAGE)} />}
          </div>
        </div>
      )}
      {phone && onDress && stages.length === 0 && <button type="button" className="wb-dress" onClick={onDress}><Palette aria-hidden="true" />{tr("ใส่ปกและแต่งบอร์ด")}</button>}
      {phone && start && <div className="wb-start"><p>{startWords}</p><AddStage stay onAdd={label => onAddStage?.(label)} />{onChoose && <ChooseBoard onChoose={onChoose} />}{onAsk && <AskForBoard onAsk={onAsk} />}</div>}
      {tabs && (
        <div className="wb-jump">
          <div ref={names} role="group" aria-label={tr("ไปที่สถานะ")}>
            {columns.map((column, index) => (
              <button key={column.id} type="button" aria-pressed={index === near} onClick={() => jump(index)}><i className={`wb-tone is-${stageTone(column)}`} aria-hidden="true" />{stageWords(column)}<span>{column.jobs.length + column.hidden}</span><StageCharge stage={column} /></button>
            ))}
          </div>
          {onManage && <button type="button" className="wb-manage" onClick={onManage} aria-label={tr("จัดการสถานะ")}><SlidersHorizontal aria-hidden="true" /></button>}
        </div>
      )}
      {tabs && hinting && jobs.length > 0 && <p className="wb-holdhint">{tr("แตะการ์ดค้างไว้ แล้วลากไปวางที่สถานะอื่นได้")}</p>}
      <div className="wb-rail" ref={rail} onScroll={phone ? follow : undefined} tabIndex={phone ? undefined : 0} role="group" aria-label={pieces ? tr("บอร์ดงานย่อย") : tr("บอร์ดสถานะงาน")}
        onDragOver={carryOver} onDrop={event => { if (!carried.current) return; event.preventDefault(); const next = wanted.current; letGo(); if (next) onOrder?.(next); }}>
        {columns.map(column => {
          const own = !isGroup(column.id);
          const rename = own ? editing && ((typed: string) => editing.save(editStage(stages, column.id, { label: typed }))) : onRenameGroup && ((typed: string) => onRenameGroup(column.id, typed));
          return (
            <section key={column.id} className={`wb-col wb-tone is-${stageTone(column)}${over === column.id || (carry.over === column.id && !carry.listed) ? ' is-over' : ''}${carrying === column.id ? ' is-carried' : ''}`} data-stage={column.id} aria-label={stageWords(column)}
              onDragOver={event => { if (!dragged.current) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (over !== column.id) setOver(column.id); }}
              onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(current => (current === column.id ? null : current)); }}
              onDrop={event => { const id = dragged.current; if (!id) return; event.preventDefault(); endDrag(); onMove?.(id, column.id); }}>
              {tabs ? <h3 className="sr-only">{stageWords(column)}</h3> : <header className={movable ? 'is-movable' : undefined} draggable={movable && renaming !== column.id} {...take.rightClick(stageWords(column), () => [stageRemoval(column.id, stages, editing)])}
                onFocusCapture={event => { if (event.target instanceof HTMLInputElement) setRenaming(column.id); }} onBlurCapture={() => setRenaming(null)}
                onDragStart={event => {
                  const whole = event.currentTarget.parentElement as HTMLElement, at = whole.getBoundingClientRect();
                  carried.current = column.id;
                  setCarrying(column.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', stageWords(column));
                  event.dataTransfer.setDragImage(whole, event.clientX - at.left, event.clientY - at.top);
                }}
                onDragEnd={letGo}>
                <ColumnName column={column} onRename={rename} /><small>{column.jobs.length + column.hidden}</small><StageCharge stage={column} />
                <span className="wb-col-tools">
                  {editing && own && <StageEditButton stage={column} stages={stages} editing={editing} phone={phone} columns={ids} onOrder={onOrder} />}
                  {add && !isEnd(column.id) && <button type="button" className="wb-iconbtn" onClick={() => add(column.id)} aria-label={pieces ? tr("เพิ่มงานย่อยใน {0}", stageWords(column)) : tr("เพิ่มงานใน {0}", stageWords(column))} title={pieces ? tr("เพิ่มงานย่อย") : tr("เพิ่มงาน")}><Plus aria-hidden="true" /></button>}
                </span>
              </header>}
              {column.jobs.length > 0 && <ul>{column.jobs.map(job => card(job, column))}</ul>}
              {column.hidden > 0 && <button type="button" className="wb-more" onClick={onSeeSent}>{tr("อีก {0} งาน ดูในหน้างาน", column.hidden)}</button>}
              {!isEnd(column.id) && add
                ? typing === column.id ? <NewJobCard stage={column.id} onCreate={create} onClose={() => setTyping(null)} />
                : <button type="button" className="wb-add" onClick={() => add(column.id)}><Plus aria-hidden="true" />{pieces ? tr("เพิ่มงานย่อย") : tr("เพิ่มงาน")}</button>
                : column.jobs.length === 0 && <p className="wb-none">{pieces ? tr("ยังไม่มีงานย่อย") : tr("ยังไม่มีงาน")}</p>}
            </section>
          );
        })}
        {canAdd && !(phone && start) && <div className="wb-addcol"><AddStage stay onAdd={label => onAddStage?.(label)} />{start && <p>{startWords}</p>}{start && onChoose && <ChooseBoard onChoose={onChoose} />}{start && onAsk && <AskForBoard onAsk={onAsk} />}</div>}
      </div>
      {take.menu}
      {carry.carried && lifted && <CarryLayer name={lifted.name} picture={pieces ? undefined : photographs.get(lifted.id)} carried={carry.carried} over={carry.over} listed={carry.listed} ghost={carry.ghost} columns={columns} />}
      {phone && onMove && <StageDialog job={picking} stages={stages} editing={editing} ends={picking ? ends(picking) : undefined} onClose={() => setPicking(null)} onPick={onMove} onAdd={onAddStage && ((jobId, label) => onAddStage(label, jobId))} />}
    </div>
  );
}
