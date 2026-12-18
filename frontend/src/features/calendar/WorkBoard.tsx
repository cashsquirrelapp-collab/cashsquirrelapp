import React from 'react';
import { AlignLeft, CalendarDays, Check, ChevronRight, PackageCheck, Paperclip, Plus, SlidersHorizontal } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { NO_STAGE, SENT_STAGE, STAGES_MAX, ownStageOf, type WorkStage } from '../../../../shared/workStages';
import { formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { AddStage, StageDialog, StageTag, stageWords } from './StagePicker';
import { buildBoard, daysToDeliver, paymentOf, tableJobs, type BoardColumn } from './boardData';
import { tr, trc } from '../../i18n/tr';
import './board.css';

// The board and the table of ตารางงาน (owner, 2026-12-18, their Notion "Flow Board": "มี flowboard แบบนี้ ... จะได้เห็นสถานะด้วย"):
// a column per สถานะงาน with its jobs as cards and เพิ่มสถานะ after the last, dragged from one to the next on computers and moved with the card's own
// stage button everywhere; or the same jobs as rows. The columns scroll inside the board, never the page.

interface CommonProps {
  jobs: readonly Job[];
  stages: readonly WorkStage[];
  fileCounts: ReadonlyMap<string, number>;
  onOpen: (job: Job) => void;
  onMove?: (jobId: string, stageId: string) => void;
  /** A status typed by name: added to the list, and taken by the job when one is given. */
  onAddStage?: (label: string, jobId?: string) => void;
  onManage?: () => void;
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

export function WorkBoard({ jobs, stages, fileCounts, onOpen, onMove, onAddStage, onManage, onAdd, onSeeSent, phone = false }: CommonProps & {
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
          {job.client && <span className="wb-client">{job.client}</span>}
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
              <button key={column.id} type="button" aria-pressed={index === near} onClick={() => jump(index)}>{stageWords(column)}<span>{column.jobs.length + column.hidden}</span></button>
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
            <section className={`wb-col${over === column.id ? ' is-over' : ''}`} data-stage={column.id} aria-label={stageWords(column)}
              onDragOver={event => { if (!dragged.current) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; if (over !== column.id) setOver(column.id); }}
              onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(current => (current === column.id ? null : current)); }}
              onDrop={event => { const id = dragged.current; if (!id) return; event.preventDefault(); endDrag(); onMove?.(id, column.id); }}>
              <header><StageTag stage={column} /><small>{column.jobs.length + column.hidden}</small></header>
              {column.jobs.length > 0 && <ul>{column.jobs.map(job => card(job, column))}</ul>}
              {column.hidden > 0 && <button type="button" className="wb-more" onClick={onSeeSent}>{tr("อีก {0} งาน ดูในหน้างาน", column.hidden)}</button>}
              {column.id !== SENT_STAGE && onAdd
                ? <button type="button" className="wb-add" onClick={() => onAdd(column.id)}><Plus aria-hidden="true" />{tr("เพิ่มงาน")}</button>
                : column.jobs.length === 0 && <p className="wb-none">{tr("ยังไม่มีงาน")}</p>}
            </section>
          </React.Fragment>
        ))}
      </div>
      {phone && onMove && <StageDialog job={picking} stages={stages} onClose={() => setPicking(null)} onPick={onMove} onDeliver={jobId => onMove(jobId, SENT_STAGE)} onAdd={onAddStage && ((jobId, label) => onAddStage(label, jobId))} />}
    </div>
  );
}

export function WorkTable({ jobs, stages, fileCounts, onOpen, onMove, onAddStage, onManage, onAdd }: CommonProps & { onAdd?: () => void }) {
  const todayKey = toLocalDateKey();
  const [withSent, setWithSent] = React.useState(false);
  const [naming, setNaming] = React.useState<Job | null>(null);
  const rows = React.useMemo(() => tableJobs(jobs, withSent), [jobs, withSent]);
  const sent = jobs.filter(job => job.isPosted !== false).length;
  return (
    <div className="wb" data-testid="work-table">
      <div className="wb-bar">
        <label className="wb-check"><input type="checkbox" checked={withSent} onChange={event => setWithSent(event.target.checked)} />{tr("แสดงงานที่ส่งแล้ว ({0})", sent)}</label>
        <div>
          {onManage && <button type="button" className={`${uiSecondaryButton} h-9 gap-1.5 px-3 text-[13px]`} onClick={onManage}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" />{tr("จัดการสถานะ")}</button>}
          {onAdd && <button type="button" className={`${uiPrimaryButton} h-9 gap-1.5 px-3.5 text-[13px]`} onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" />{tr("เพิ่มงาน")}</button>}
        </div>
      </div>
      {rows.length === 0 ? <p className="wb-empty">{tr("ไม่มีงานที่กำลังทำ")}</p> : (
        <div className="wb-tablebox" tabIndex={0} role="group" aria-label={tr("ตารางงานทั้งหมด")}>
          <table>
            <thead><tr><th scope="col">{tr("ชื่องาน")}</th><th scope="col">{tr("กำหนดส่ง")}</th><th scope="col">{tr("ลูกค้า")}</th><th scope="col" className="is-num">{tr("มูลค่างาน")}</th><th scope="col">{tr("การรับเงิน")}</th><th scope="col">{trc("stage", "สถานะ")}</th></tr></thead>
            <tbody>
              {rows.map(job => {
                const files = fileCounts.get(job.id) ?? 0;
                const current = ownStageOf(job, stages);
                return (
                  <tr key={job.id} data-testid="table-row">
                    <td><button type="button" className="wb-name" onClick={() => onOpen(job)}><span>{job.name}</span>{files > 0 && <small><Paperclip aria-hidden="true" />{files}<span className="sr-only">{tr("ไฟล์")}</span></small>}</button></td>
                    <td><DeadlineWords job={job} todayKey={todayKey} /></td>
                    <td className="wb-cut">{job.client || '—'}</td>
                    <td className="is-num">{formatCurrency(job.value || 0)}</td>
                    <td><PaymentWords job={job} /></td>
                    <td><StageSelect stages={stages} current={current} disabled={!onMove} label={tr("สถานะของ {0}", job.name)} onPick={stageId => onMove?.(job.id, stageId)}
                      onNew={onAddStage && stages.length < STAGES_MAX ? () => setNaming(job) : undefined} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {onMove && <StageDialog job={naming} adding stages={stages} onClose={() => setNaming(null)} onPick={onMove} onAdd={onAddStage && ((jobId, label) => onAddStage(label, jobId))} />}
    </div>
  );
}

const NEW_STAGE = '+';
/** The status field in a table cell: a real select, so it works with a keyboard and never covers another row; empty until
 *  something is chosen, and with nothing to choose from yet, the place to type the first. */
function StageSelect({ stages, current, disabled, label, onPick, onNew }: { stages: readonly WorkStage[]; current: WorkStage | null; disabled?: boolean; label: string; onPick: (stageId: string) => void; onNew?: () => void }) {
  if (!stages.length) return onNew && !disabled ? <button type="button" className="wb-newstage" aria-label={label} onClick={onNew}><Plus aria-hidden="true" />{tr("เพิ่มสถานะ")}</button> : <>—</>;
  return (
    <span className={`wb-select${current ? '' : ' is-empty'}`}>
      {current ? <StageTag stage={current} /> : <span aria-hidden="true">{tr("เลือกสถานะ")}</span>}
      <select value={current?.id ?? NO_STAGE} disabled={disabled} aria-label={label} onChange={event => { if (event.target.value === NEW_STAGE) onNew?.(); else onPick(event.target.value); }}>
        <option value={NO_STAGE}>{tr("ไม่ใส่สถานะ")}</option>
        {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
        {onNew && <option value={NEW_STAGE}>{`+ ${tr("เพิ่มสถานะ")}`}</option>}
      </select>
    </span>
  );
}
