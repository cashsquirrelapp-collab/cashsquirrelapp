import React from 'react';
import { AlignLeft, ArrowDown, ArrowUp, Briefcase, CalendarDays, Check, ChevronRight, CircleDollarSign, CircleDot, PackageCheck, Paperclip, Plus, Search, SlidersHorizontal, User, Wallet, X } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, SENT_STAGE, STAGES_MAX, ownStageOf, stageTone, type WorkStage } from '../../../../shared/workStages';
import { formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { AddStage, StageDialog } from './StagePicker';
import { StageEditButton, StageField, type StageEditing } from './StageMenu';
import { StageTag, stageWords } from './StageTag';
import { buildBoard, daysToDeliver, paymentOf, tableFilters, tableRows, type BoardColumn, type TableSort } from './boardData';
import { tr, trc } from '../../i18n/tr';
import './board.css';

// The board and the table of ตารางงาน (owner, 2026-12-18, their Notion "Flow Board": "มี flowboard แบบนี้ ... จะได้เห็นสถานะด้วย"):
// a column per สถานะงาน with its jobs as cards and เพิ่มสถานะ after the last, dragged from one to the next on computers and moved with the card's own
// stage button everywhere; or the same jobs as rows. The columns scroll inside the board, never the page.
// Then closer to that Notion itself (same day: "แกะหน้าตารางให้หมด ทำให้มันคล้ายๆกัน"): a column wears its status's colour, and a
// table cell is changed where it is.

interface CommonProps {
  jobs: readonly Job[];
  stages: readonly WorkStage[];
  fileCounts: ReadonlyMap<string, number>;
  onOpen: (job: Job) => void;
  onMove?: (jobId: string, stageId: string) => void;
  /** A status typed by name: added to the list, and taken by the job when one is given. */
  onAddStage?: (label: string, jobId?: string) => void;
  onManage?: () => void;
  /** Renaming, colouring, moving and removing a status where it is seen. */
  editing?: StageEditing;
}

/** "รับเงินครบ", "รับแล้ว ฿2,000" or nothing received yet. */
export function PaymentWords({ job }: { job: Job }) {
  const payment = paymentOf(job);
  if (payment === 'paid') return <span className="wb-paid"><Check aria-hidden="true" />{tr("รับเงินครบ")}</span>;
  if (payment === 'partial') return <span className="wb-partial">{tr("รับแล้ว {0}", formatCurrency(job.received || 0))}</span>;
  return <span className="wb-unpaid">{tr("ยังไม่รับเงิน")}</span>;
}

/** The delivery day: how near or late it is, or that the work is delivered, since a status never says so. */
export function DeadlineWords({ job, todayKey }: { job: Job; todayKey: string }) {
  if (job.isPosted !== false) return <span className="wb-date"><PackageCheck aria-hidden="true" /><span>{job.postDate ? tr("ส่งแล้ว {0}", safeFormatThaiDate(job.postDate, { day: 'numeric', month: 'short' })) : tr("ส่งแล้ว")}</span></span>;
  if (!job.postDate) return <span className="wb-date is-none">{tr("ไม่มีกำหนดส่ง")}</span>;
  const left = daysToDeliver(job, todayKey);
  const day = safeFormatThaiDate(job.postDate, { day: 'numeric', month: 'short' });
  const near = left === null ? '' : left < 0 ? tr("เลย {0} วัน", -left) : left === 0 ? tr("วันนี้") : left === 1 ? tr("พรุ่งนี้") : '';
  return <span className={`wb-date${left !== null && left < 0 ? ' is-late' : left !== null && left <= 1 ? ' is-near' : ''}`}><CalendarDays aria-hidden="true" /><span>{day}{near && ` · ${near}`}</span></span>;
}

export function WorkBoard({ jobs, stages, fileCounts, onOpen, onMove, onAddStage, onManage, editing, onAdd, onSeeSent, phone = false }: CommonProps & {
  /** A new job that starts in this column. */
  onAdd?: (stageId: string) => void;
  onSeeSent: () => void;
  phone?: boolean;
}) {
  const todayKey = toLocalDateKey();
  const columns = React.useMemo(() => buildBoard(jobs, stages), [jobs, stages]);
  const dragged = React.useRef<string | null>(null);
  const [dragging, setDragging] = React.useState<string | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState<Job | null>(null);
  const rail = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(0);
  const endDrag = () => { dragged.current = null; setDragging(null); setOver(null); };
  const open = jobs.filter(job => job.isPosted === false).length;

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
  const names = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const row = names.current, name = row?.children[near] as HTMLElement | undefined;
    if (row && name) row.scrollTo({ left: name.offsetLeft - (row.clientWidth - name.offsetWidth) / 2, behavior: 'smooth' });
  }, [near]);

  const card = (job: Job, column: BoardColumn) => {
    const files = fileCounts.get(job.id) ?? 0;
    return (
      <li key={job.id} className={`wb-card${dragging === job.id ? ' is-dragging' : ''}`} data-testid="board-card" data-job={job.id}
        draggable={!phone && Boolean(onMove)}
        onDragStart={event => { dragged.current = job.id; setDragging(job.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', job.name); }}
        onDragEnd={endDrag}>
        <button type="button" className="wb-card-open" onClick={() => onOpen(job)}>
          <b>{job.name}</b>
          {job.client && <span className="wb-client"><User aria-hidden="true" /><span>{job.client}</span></span>}
          <span className="wb-money"><strong>{formatCurrency(job.value || 0)}</strong><PaymentWords job={job} /></span>
          <span className="wb-foot">
            <DeadlineWords job={job} todayKey={todayKey} />
            {(job.note || files > 0) && (
              <span className="wb-marks">
                {job.note && <span title={tr("มีบรีฟ")}><AlignLeft aria-hidden="true" /><span className="sr-only">{tr("มีบรีฟ")}</span></span>}
                {files > 0 && <span title={tr("{0} ไฟล์", files)}><Paperclip aria-hidden="true" />{files}<span className="sr-only">{tr("ไฟล์")}</span></span>}
              </span>
            )}
          </span>
        </button>
        {phone && onMove && (
          <button type="button" className="wb-move" onClick={() => setPicking(job)} aria-label={tr("ย้ายสถานะของ {0}", job.name)}>
            <StageTag stage={column} /><span>{tr("ย้าย")}<ChevronRight aria-hidden="true" /></span>
          </button>
        )}
      </li>
    );
  };

  const canAdd = Boolean(onAddStage) && stages.length < STAGES_MAX;
  // Nothing added yet: what a status is for, said once, where the first one is typed.
  const start = canAdd && stages.length === 0;
  const startWords = tr("พิมพ์สถานะของคุณเองได้ เช่น รอลูกค้าตรวจ หรือกำลังจัดส่ง จะใส่หรือไม่ก็ได้ เพิ่มแล้วเลือกใช้ได้กับทุกงาน");
  return (
    <div className={`wb${phone ? ' is-phone' : ''}`} data-testid="work-board">
      {!phone && (
        <div className="wb-bar">
          <p>{tr("ยังไม่ส่ง {0} งาน", open)}{onMove && stages.length > 0 && <span> · {tr("ลากการ์ดเพื่อย้ายสถานะ กดการ์ดเพื่อดูบรีฟและไฟล์")}</span>}</p>
          <div>
            {onManage && stages.length > 0 && <button type="button" className={`${uiSecondaryButton} h-9 gap-1.5 px-3 text-[13px]`} onClick={onManage}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{tr("จัดการสถานะ")}</button>}
            {onAdd && <button type="button" className={`${uiPrimaryButton} h-9 gap-1.5 px-3.5 text-[13px]`} onClick={() => onAdd(NO_STAGE)}><Plus className="h-4 w-4" aria-hidden="true" />{tr("เพิ่มงาน")}</button>}
          </div>
        </div>
      )}
      {phone && start && <div className="wb-start"><p>{startWords}</p><AddStage stay onAdd={label => onAddStage?.(label)} /></div>}
      {phone && stages.length > 0 && (
        <div className="wb-jump">
          <div ref={names} role="group" aria-label={tr("ไปที่สถานะ")}>
            {columns.map((column, index) => (
              <button key={column.id} type="button" aria-pressed={index === near} onClick={() => jump(index)}><i className={`wb-tone is-${stageTone(column)}`} aria-hidden="true" />{stageWords(column)}<span>{column.jobs.length + column.hidden}</span></button>
            ))}
          </div>
          {onManage && <button type="button" className="wb-manage" onClick={onManage} aria-label={tr("จัดการสถานะ")}><SlidersHorizontal aria-hidden="true" /></button>}
        </div>
      )}
      <div className="wb-rail" ref={rail} onScroll={phone ? follow : undefined} tabIndex={phone ? undefined : 0} role="group" aria-label={tr("บอร์ดสถานะงาน")}>
        {columns.map(column => (
          <React.Fragment key={column.id}>
            {column.id === SENT_STAGE && canAdd && !(phone && start) && (
              <div className={`wb-addcol${start ? ' wb-start' : ''}`}>{start && <p>{startWords}</p>}<AddStage stay onAdd={label => onAddStage?.(label)} /></div>
            )}
            <section className={`wb-col wb-tone is-${stageTone(column)}${over === column.id ? ' is-over' : ''}`} data-stage={column.id} aria-label={stageWords(column)}
              onDragOver={event => { if (!dragged.current) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (over !== column.id) setOver(column.id); }}
              onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(current => (current === column.id ? null : current)); }}
              onDrop={event => { const id = dragged.current; if (!id) return; event.preventDefault(); endDrag(); onMove?.(id, column.id); }}>
              <header>
                <StageTag stage={column} /><small>{column.jobs.length + column.hidden}</small>
                <span className="wb-col-tools">
                  {editing && column.id !== NO_STAGE && column.id !== SENT_STAGE && <StageEditButton stage={column} stages={stages} editing={editing} phone={phone} />}
                  {onAdd && column.id !== SENT_STAGE && <button type="button" className="wb-iconbtn" onClick={() => onAdd(column.id)} aria-label={tr("เพิ่มงานใน {0}", stageWords(column))} title={tr("เพิ่มงาน")}><Plus aria-hidden="true" /></button>}
                </span>
              </header>
              {column.jobs.length > 0 && <ul>{column.jobs.map(job => card(job, column))}</ul>}
              {column.hidden > 0 && <button type="button" className="wb-more" onClick={onSeeSent}>{tr("อีก {0} งาน ดูในหน้างาน", column.hidden)}</button>}
              {column.id !== SENT_STAGE && onAdd
                ? <button type="button" className="wb-add" onClick={() => onAdd(column.id)}><Plus aria-hidden="true" />{tr("เพิ่มงาน")}</button>
                : column.jobs.length === 0 && <p className="wb-none">{tr("ยังไม่มีงาน")}</p>}
            </section>
          </React.Fragment>
        ))}
      </div>
      {phone && onMove && <StageDialog job={picking} stages={stages} editing={editing} onClose={() => setPicking(null)} onPick={onMove} onDeliver={jobId => onMove(jobId, SENT_STAGE)} onAdd={onAddStage && ((jobId, label) => onAddStage(label, jobId))} />}
    </div>
  );
}

type Column = 'name' | 'stage' | 'post' | 'client' | 'value' | 'payment';

export function WorkTable({ jobs, stages, fileCounts, onOpen, onMove, onAddStage, onManage, editing, onAdd, onSetDate }: CommonProps & {
  onAdd?: () => void;
  /** A delivery day chosen in the cell. */
  onSetDate?: (job: Job, date: string) => void;
}) {
  const todayKey = toLocalDateKey();
  const [filter, setFilter] = React.useState('open');
  const [query, setQuery] = React.useState('');
  const [sort, setSort] = React.useState<TableSort | null>(null);
  const filters = React.useMemo(() => tableFilters(jobs, stages), [jobs, stages]);
  // The chosen group may empty while it is on screen (its last job moved on): back to the work in progress.
  const chosen = filters.some(item => item.id === filter) ? filter : 'open';
  const rows = React.useMemo(() => tableRows(jobs, stages, { filter: chosen, query, sort }), [jobs, stages, chosen, query, sort]);
  const words: Record<string, string> = { open: tr("ยังไม่ส่ง"), delivered: tr("ส่งแล้ว"), all: tr("ทั้งหมด") };
  // One press sorts up, the next down, the third puts the rows back as they were.
  const turn = (by: Column) => setSort(now => (now?.by !== by ? { by, down: false } : now.down ? null : { by, down: true }));
  const head = (by: Column, Icon: typeof User, label: string, className = '') => (
    <th scope="col" className={className} aria-sort={sort?.by === by ? (sort.down ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => turn(by)} title={tr("กดเพื่อเรียง")}><Icon aria-hidden="true" /><span>{label}</span>{sort?.by === by && (sort.down ? <ArrowDown className="wb-sorted" aria-hidden="true" /> : <ArrowUp className="wb-sorted" aria-hidden="true" />)}</button>
    </th>
  );
  return (
    <div className="wb" data-testid="work-table">
      <div className="wb-bar">
        <div className="wb-filters" role="group" aria-label={tr("กรองงาน")}>
          {filters.map(item => (
            <button key={item.id} type="button" aria-pressed={item.id === chosen} onClick={() => setFilter(item.id)}>
              {item.stage && <i className={`wb-tone is-${stageTone(item.stage)}`} aria-hidden="true" />}{item.stage ? stageWords(item.stage) : words[item.id]}<span>{item.count}</span>
            </button>
          ))}
        </div>
        <div>
          <span className="wb-search">
            <Search aria-hidden="true" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label={tr("ค้นหางานหรือลูกค้า")} placeholder={tr("ค้นหางานหรือลูกค้า")} />
            {query && <button type="button" onClick={() => setQuery('')} aria-label={tr("ล้างคำค้นหา")}><X aria-hidden="true" /></button>}
          </span>
          {onManage && stages.length > 0 && <button type="button" className={`${uiSecondaryButton} h-9 gap-1.5 px-3 text-[13px]`} onClick={onManage}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{tr("จัดการสถานะ")}</button>}
          {onAdd && <button type="button" className={`${uiPrimaryButton} h-9 gap-1.5 px-3.5 text-[13px]`} onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" />{tr("เพิ่มงาน")}</button>}
        </div>
      </div>
      <div className="wb-tablebox" tabIndex={0} role="group" aria-label={tr("ตารางงานทั้งหมด")}>
        <table>
          <thead><tr>
            {head('name', Briefcase, tr("ชื่องาน"))}{head('stage', CircleDot, trc("stage", "สถานะ"))}{head('post', CalendarDays, tr("กำหนดส่ง"))}
            {head('client', User, tr("ลูกค้า"))}{head('value', CircleDollarSign, tr("มูลค่างาน"), 'is-num')}{head('payment', Wallet, tr("การรับเงิน"))}
          </tr></thead>
          <tbody>
            {rows.map(job => {
              const files = fileCounts.get(job.id) ?? 0;
              const dated = Boolean(onSetDate) && job.isPosted === false;
              return (
                <tr key={job.id} data-testid="table-row">
                  <td className="wb-namecell"><button type="button" className="wb-name" onClick={() => onOpen(job)}><span>{job.name}</span>{files > 0 && <small><Paperclip aria-hidden="true" />{files}<span className="sr-only">{tr("ไฟล์")}</span></small>}</button></td>
                  <td className="is-field"><StageField cell stages={stages} current={ownStageOf(job, stages)} disabled={!onMove} editing={editing} label={tr("สถานะของ {0}", job.name)} onPick={stageId => onMove?.(job.id, stageId)}
                    onAdd={onAddStage && (label => onAddStage(label, job.id))} /></td>
                  <td className={dated ? 'is-field' : undefined}>{dated ? <DateField job={job} todayKey={todayKey} onSet={date => onSetDate?.(job, date)} /> : <DeadlineWords job={job} todayKey={todayKey} />}</td>
                  <td className="wb-cut">{job.client || <span className="wb-field-none">—</span>}</td>
                  <td className="is-num">{formatCurrency(job.value || 0)}</td>
                  <td><PaymentWords job={job} /></td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr className="is-message"><td colSpan={6}>{query.trim() ? tr("ไม่พบงานที่ค้นหา") : tr("ไม่มีงานที่กำลังทำ")}</td></tr>}
            {onAdd && !query && <tr className="is-message is-add"><td colSpan={6}><button type="button" onClick={onAdd}><Plus aria-hidden="true" />{tr("เพิ่มงาน")}</button></td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The delivery day changed in its cell, with the computer's own calendar. */
function DateField({ job, todayKey, onSet }: { job: Job; todayKey: string; onSet: (date: string) => void }) {
  const input = React.useRef<HTMLInputElement>(null);
  const value = /^\d{4}-\d{2}-\d{2}/.test(job.postDate || '') ? job.postDate!.slice(0, 10) : '';
  const [typed, setTyped] = React.useState(value);
  React.useEffect(() => setTyped(value), [value]);
  const keep = React.useRef(() => {});
  keep.current = () => { if (/^20\d{2}-\d{2}-\d{2}$/.test(typed) && typed !== value) onSet(typed); };
  // Typed with the keys, a day passes through others on the way (month 1, then 12): it is kept once the typing rests, or
  // the field is left.
  React.useEffect(() => { if (typed === value) return; const rest = window.setTimeout(() => keep.current(), 700); return () => window.clearTimeout(rest); }, [typed, value]);
  return (
    <span className="wb-datefield">
      <DeadlineWords job={job} todayKey={todayKey} />
      <input ref={input} type="date" value={typed} aria-label={tr("กำหนดส่งของ {0}", job.name)}
        onClick={() => { try { input.current?.showPicker?.(); } catch { /* the field still takes a typed day */ } }}
        onChange={event => setTyped(event.target.value)} onBlur={() => (typed ? keep.current() : setTyped(value))} />
    </span>
  );
}
