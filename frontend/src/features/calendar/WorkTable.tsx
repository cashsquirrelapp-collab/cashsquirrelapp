import React from 'react';
import { ArrowDown, ArrowUp, Briefcase, CalendarDays, ChevronDown, CircleDollarSign, CircleDot, Paperclip, Plus, Wallet } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { deliveryDayOf } from '../../../../shared/deliveryDay';
import { jobNetReceivable, jobWhtAmount } from '../../../../shared/wht';
import { NO_STAGE, ownStageOf, stageIdOf } from '../../../../shared/workStages';
import { formatCurrency, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { deliveryEdit, hasInstallments } from '../jobs/jobFieldEdits';
import { ClientField, DayField, PaymentCell, ValueField } from './JobFields';
import { NewJobRow } from './NewJob';
import { StageField } from './StageMenu';
import { useFill } from './useFill';
import { AddColumn, ColumnField, ColumnMenu, ColumnSum, columnIcon, columnRemoval, fieldRemoval, isFigure, type ColumnTools } from './JobColumns';
import { endsOf, leftToReceive, type TableSort } from './boardData';
import { useRemoval, type Removal } from './RemoveMenu';
import { DeadlineWords, PaymentWords, useFresh, type CommonProps } from './WorkBoard';
import { JobThumb } from './JobPicture';
import type { BoardCoverId } from '../../../../shared/boardLook';
import { tr, trc } from '../../i18n/tr';
import './board.css';

// The jobs as a table, which is หน้างาน itself on computers and iPads (owner, 2026-12-19: "เปลี่ยนฟีเจอร์งานเป็นตารางแบบนี้แทน แต่ทำให้มันดูง่ายนะเว้ย").
// Five columns to start with, the client under the job's name; the rest are the person's own. Every cell is changed where it is, a
// heading pressed sorts, and the closed jobs are folded into one line so that what is on screen is what is still to be done.

const DAY_MS = 86_400_000;
/** When the money of delivered work falls due: the day, or how late it is. */
export function DueWords({ job, todayKey }: { job: Job; todayKey: string }) {
  const due = /^\d{4}-\d{2}-\d{2}/.test(job.payDate || '') ? job.payDate!.slice(0, 10) : '';
  if (job.isPosted === false || !due || leftToReceive(job) <= 0) return null;
  const left = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / DAY_MS);
  return <small className={`wb-due${left < 0 ? ' is-late' : left <= 3 ? ' is-near' : ''}`}>{left < 0 ? tr("เลย {0} วัน", -left) : left === 0 ? tr("ครบกำหนดวันนี้") : tr("ครบ {0}", safeFormatThaiDate(due, { day: 'numeric', month: 'short' }))}</small>;
}

const blanks = (count: number) => Array.from({ length: count }, (_, index) => <td key={index} />);

export function WorkTable({ jobs, closed, stages, names: groupNames, fileCounts, onOpen, onMove, onAddStage, onTakeBack, editing, onCreate, onNewStage, onSetDate, onSave, removal, columns: ownTools, sort, onSort, onInstalment, extras, certificate, pieces, menu, lit, foot, pictures }: Omit<CommonProps, 'onAsk' | 'onManage' | 'onExtras'> & {
  /** Closed jobs, folded under the rest; `count` while they are folded. */
  closed?: { jobs: readonly Job[]; count: number; open: boolean; onToggle?: () => void };
  /** The person's own columns, after the usual ones. */
  columns?: ColumnTools;
  sort: TableSort | null; onSort: (next: TableSort | null) => void;
  /** A status typed for a job not saved yet: its id. */
  onNewStage?: (label: string) => string | null;
  /** Makes a delivered job work in progress again. */
  onTakeBack?: (job: Job) => void;
  /** A delivery day chosen in the cell. */
  onSetDate?: (job: Job, date: string) => void;
  /** The money of a job in instalments, received one by one. */
  onInstalment: (job: Job) => void;
  /** คิดเงินเพิ่ม under the amount; the 50 ทวิ still to come, beside the money. */
  extras: (job: Job) => React.ReactNode;
  certificate?: (job: Job) => React.ReactNode;
  /** งานย่อย: the button beside the name, and what it opens under the row. */
  pieces: { button: (job: Job) => React.ReactNode; under: (job: Job) => React.ReactNode };
  /** ⋯ at the end of a row. */
  menu: (job: Job) => React.ReactNode;
  /** A job come to from elsewhere, marked for a moment. */
  lit?: string | null;
  /** Said at the foot of the list. */
  foot?: React.ReactNode;
  /** Each job's photograph (cardPicture.ts), small beside its name. */
  pictures?: ReadonlyMap<string, BoardCoverId>;
}) {
  const todayKey = toLocalDateKey();
  const own = ownTools?.columns ?? [], more = own.length + 1;
  const box = React.useRef<HTMLDivElement>(null);
  useFill(box, true, 24);
  const [typing, setTyping] = React.useState(false);
  const { fresh, create } = useFresh(onCreate);
  React.useEffect(() => { if (fresh) box.current?.querySelector(`[data-job-id="${fresh}"]`)?.scrollIntoView({ block: 'nearest' }); }, [fresh]);
  const take = useRemoval();
  // Whichever cell is pressed: what is in that cell, then the job.
  const taken = (job: Job, on: Element): (Removal | false | null | undefined)[] => {
    const cell = on.closest<HTMLElement>('[data-cell]')?.dataset.cell, noDay = cell === 'post' && job.postDate ? deliveryEdit(job, '') : null, column = own.find(item => item.id === cell);
    return [
      cell === 'stage' && onMove && ownStageOf(job, stages) && { label: tr("ล้างสถานะ"), clears: true, run: () => onMove(job.id, NO_STAGE) },
      noDay && onSave && { label: tr("เอาวันออก"), clears: true, run: () => onSave(job, noDay, tr("เอาวันส่งงานออกแล้ว"), true) },
      cell === 'client' && Boolean(job.client) && onSave && { label: tr("ล้างชื่อลูกค้า"), clears: true, run: () => onSave(job, { client: '' }, tr("ล้างชื่อลูกค้าแล้ว"), true) },
      column && onSave && fieldRemoval(job, column, (patch, said) => onSave(job, patch, said, true)),
      removal?.(job),
    ];
  };
  // One press sorts up, the next down, the third puts the rows back as they were.
  const turn = (by: string) => onSort(sort?.by !== by ? { by, down: false } : sort.down ? null : { by, down: true });
  const arrow = (by: string) => sort?.by === by && (sort.down ? <ArrowDown className="wb-sorted" aria-hidden="true" /> : <ArrowUp className="wb-sorted" aria-hidden="true" />);
  const sorted = (by: string) => (sort?.by === by ? (sort.down ? 'descending' : 'ascending') : 'none');
  const head = (by: string, Icon: React.ComponentType<{ className?: string }>, label: string, className = '') => (
    <th scope="col" className={className} aria-sort={sorted(by)}>
      <button type="button" onClick={() => turn(by)} title={tr("กดเพื่อเรียง")}><Icon aria-hidden="true" /><span>{label}</span>{arrow(by)}</button>
    </th>
  );
  const line = (job: Job) => {
    const files = fileCounts.get(job.id) ?? 0, dated = Boolean(onSetDate) && job.isPosted === false, under = pieces.under(job);
    const inParts = hasInstallments(job);
    return (
      <React.Fragment key={job.id}>
        <tr data-testid="table-row" data-job={job.id} data-job-id={job.id} className={[fresh === job.id && 'is-fresh', lit === job.id && 'job-spotlight', under && 'is-unfolded'].filter(Boolean).join(' ') || undefined} {...take.rightClick(job.name, on => taken(job, on))}>
          <td className="wb-namecell"><div className="wb-namerow">
            <JobThumb picture={pictures?.get(job.id)} />
            <div className="wb-namewords"><span className="wb-nametop">
              <button type="button" className="wb-name" onClick={() => onOpen(job)} title={job.name}><span>{job.name}</span>{files > 0 && <small><Paperclip aria-hidden="true" />{files}<span className="sr-only">{tr("ไฟล์")}</span></small>}</button>
              {pieces.button(job)}{take.x(tr("ลบ {0}", job.name), removal?.(job))}
            </span>
            <span className="wb-client" data-cell="client">{onSave ? <ClientField cell job={job} apply={patch => onSave(job, patch)} /> : job.client}</span></div>
          </div></td>
          <td className="is-field" data-cell="stage"><StageField cell stages={stages} current={ownStageOf(job, stages)} ends={endsOf(groupNames, job)} group={stageIdOf(job, stages)} disabled={!onMove} editing={editing} label={tr("สถานะของ {0}", job.name)} onPick={stageId => onMove?.(job.id, stageId)} onTakeBack={onTakeBack && job.isPosted !== false ? () => onTakeBack(job) : undefined}
            onAdd={onAddStage && (label => onAddStage(label, job.id))} /></td>
          <td className={dated ? 'is-field' : undefined} data-cell="post">{dated ? <DayField value={deliveryDayOf(job)} label={tr("กำหนดส่งของ {0}", job.name)} onSet={date => onSetDate?.(job, date)}><DeadlineWords job={job} todayKey={todayKey} /></DayField> : <DeadlineWords job={job} todayKey={todayKey} />}</td>
          <td className="is-num is-field" title={inParts ? tr("งานนี้แบ่งงวดไว้ แก้ยอดพร้อมงวดที่ปุ่มแก้ไขงาน") : undefined}>
            {inParts || !onSave ? <span className="wb-still-value">{formatCurrency(job.value || 0)}</span> : <ValueField cell job={job} apply={patch => onSave(job, patch)} />}
            <span className="wb-underprice">
              {jobWhtAmount(job) > 0 && <small>{tr("หัก {0}% รับ {1}", job.whtRate ?? 0, formatCurrency(jobNetReceivable(job)))}</small>}
              {extras(job)}
            </span>
          </td>
          <td className="is-field wb-paycell" data-cell="payment">{onSave ? <PaymentCell job={job} onSave={(patch, said, undo) => onSave(job, patch, said, undo)} onOpen={() => onInstalment(job)}><span className="wb-paywords"><PaymentWords job={job} /><DueWords job={job} todayKey={todayKey} /></span></PaymentCell> : <PaymentWords job={job} />}{certificate && <span className="wb-cert">{certificate(job)}</span>}</td>
          {ownTools && own.map(column => <td key={column.id} className={`is-field wb-own${isFigure(column) ? ' is-num' : ''}`} data-cell={column.id}>{onSave && <ColumnField cell job={job} column={column} tools={ownTools} apply={patch => onSave(job, patch)} />}</td>)}
          <td className="wb-rowmenu">{menu(job)}</td>
        </tr>
        {under && <tr className="job-partsrow"><td colSpan={5 + more}>{under}</td></tr>}
      </React.Fragment>
    );
  };
  const showClosed = Boolean(closed && (closed.open || !closed.onToggle));
  return (
    <div className="wb wb-jobs" data-testid="work-table">
      <div ref={box} className={`wb-tablebox${own.length ? ' has-own' : ''}`} tabIndex={0} role="group" aria-label={tr("ตารางงานทั้งหมด")}>
        <table className={own.length ? 'has-own' : undefined} style={{ '--own': own.length } as React.CSSProperties}>
          <thead><tr>
            {head('name', Briefcase, tr("ชื่องาน"))}{head('stage', CircleDot, trc("stage", "สถานะ"), 'is-stage')}{head('post', CalendarDays, tr("กำหนดส่ง"), 'is-post')}
            {head('value', CircleDollarSign, tr("จำนวนเงิน"), 'is-num is-value')}{head('payment', Wallet, tr("การรับเงิน"), 'is-payment')}
            {ownTools && own.map(column => { const Icon = columnIcon(column); return (
              <th key={column.id} scope="col" data-column={column.id} className={`wb-own${isFigure(column) ? ' is-num' : ''}`} aria-sort={sorted(column.id)} {...take.rightClick(column.label, () => [columnRemoval(ownTools, column)])}>
                <span className="wb-own-head"><button type="button" onClick={() => turn(column.id)} title={column.label}><Icon aria-hidden="true" /><span className="wb-own-name"><span>{column.label}</span><ColumnSum column={column} jobs={[...jobs, ...(showClosed ? closed!.jobs : [])]} /></span>{arrow(column.id)}</button><ColumnMenu column={column} tools={ownTools} /></span>
              </th>
            ); })}
            <th scope="col" className="wb-own-add"><span className="sr-only">{tr("การดำเนินการ")}</span>{ownTools?.onChange && <>
              <span className={own.length ? undefined : 'wb-narrow'}><AddColumn tools={ownTools} icon /></span>
              {!own.length && <span className="wb-wide"><AddColumn tools={ownTools} /></span>}
            </>}</th>
          </tr></thead>
          <tbody>
            {jobs.map(line)}
            {jobs.length === 0 && !typing && <tr className="is-message"><td colSpan={5 + more}>{tr("ไม่มีงานค้างอยู่ในตอนนี้")}</td></tr>}
            {onCreate && typing && <NewJobRow stage={null} stages={stages} editing={editing} onNewStage={onNewStage} onCreate={create} onClose={() => setTyping(false)} more={more} />}
            {onCreate && !typing && <tr className="is-add"><td className="wb-namecell"><button type="button" onClick={() => setTyping(true)}><Plus aria-hidden="true" />{tr("พิมพ์งานใหม่ตรงนี้")}</button></td>{blanks(4 + more)}</tr>}
            {closed && closed.count > 0 && closed.onToggle && (
              <tr className="is-fold"><td colSpan={5 + more}><button type="button" data-testid="closed-jobs" aria-expanded={closed.open} onClick={closed.onToggle}><ChevronDown aria-hidden="true" />{tr("ปิดงานแล้ว {0} งาน", closed.count)}</button></td></tr>
            )}
            {showClosed && closed!.jobs.map(line)}
            {foot && <tr className="is-foot"><td colSpan={5 + more}>{foot}</td></tr>}
            {/* The frame goes on to the foot of the page; its lines are drawn with the jobs, not before (owner, 2026-12-19: "ถ้ากดเพิ่มงานแล้วค่อยตี"). */}
            <tr className="is-rest" aria-hidden="true"><td className="wb-namecell" />{blanks(4 + more)}</tr>
          </tbody>
        </table>
      </div>
      {take.menu}
    </div>
  );
}
