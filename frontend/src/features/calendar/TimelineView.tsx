import React from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Info, Plus } from 'lucide-react';
import { DressButton, TemplatesButton } from './BoardActs';
import { AppSettings, Expense, Job } from '../../../../shared/types';
import { firstActivityMonth, fixedExpenseForMonth } from '../../../../shared/monthlySummary';
import { dateLocale, formatCurrency, formatMonthKey, safeFormatThaiDate, toLocalDateKey } from '../../utils';
import { Mascot } from '../../components/mascot/Mascot';
import { buildCashTimeline, shiftMonthKey, type TimelineItem, type TimelineStatus } from './cashTimeline';
import { useRemoval, type Removal } from './RemoveMenu';
import { JobThumb } from './JobPicture';
import type { BoardCoverId } from '../../../../shared/boardLook';

import { tr, T } from '../../i18n/tr';
// Same status colours as the calendar legend (CalendarTab EVENT_STYLES): one language for both views.
const STATUS: Record<TimelineStatus, { dot: string; text: string; bg: string; /** The phone's chip, with its dark colours. */ chip: string }> = {
  expected: { dot: '#F36A2D', text: '#C24A16', bg: '#FFF1E8', chip: 'bg-[#FFF1E8] text-[#C24A16] dark:bg-orange-500/15 dark:text-orange-300' },
  dueSoon: { dot: '#F2A93B', text: '#8A5A0B', bg: '#FAEEDA', chip: 'bg-[#FAEEDA] text-[#8A5A0B] dark:bg-[#F4C66B]/15 dark:text-[#F4C66B]' },
  received: { dot: '#18A66A', text: '#12724A', bg: '#E9F8F1', chip: 'bg-[#E9F8F1] text-[#12724A] dark:bg-emerald-500/15 dark:text-emerald-300' },
  overdue: { dot: '#E95454', text: '#C43A3A', bg: '#FFF0F0', chip: 'bg-[#FFF0F0] text-[#C43A3A] dark:bg-rose-500/15 dark:text-rose-300' },
};

type Filter = 'all' | 'pending' | 'received' | 'overdue';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: T("ทั้งหมด") },
  { key: 'pending', label: T("รอรับเงิน") },
  { key: 'received', label: T("รับแล้ว") },
  { key: 'overdue', label: T("เกินกำหนดชำระ") },
];
const matches = (item: TimelineItem, filter: Filter) =>
  filter === 'all' || (filter === 'received' ? item.status === 'received' : filter === 'overdue' ? item.status === 'overdue' : item.status !== 'received');

const DEFAULT_MONTHS = 4; // current month + next 3: this is a forecast first
/** The months on screen. Held by the page, whose phone header adds up the same months. */
export interface TimelineSpan { from: string; months: number }
export const timelineSpan = (from?: string): TimelineSpan => ({ from: from && /^\d{4}-\d{2}$/.test(from) ? from : toLocalDateKey().slice(0, 7), months: DEFAULT_MONTHS });
/** "ธ.ค. – มี.ค. 2570". */
export const spanWords = ({ from, months }: TimelineSpan) => {
  const words = (key: string, options: Intl.DateTimeFormatOptions) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString(dateLocale(), options);
  return `${words(from, { month: 'short' })} – ${words(shiftMonthKey(from, months - 1), { month: 'short', year: 'numeric' })}`;
};
const ESTIMATE_NOTE = T("ประมาณจากวันส่งงาน/ให้บริการ และ Credit Term ของแต่ละงาน");

const statusText = (item: TimelineItem) =>
  item.status === 'received' ? tr("รับแล้ว ✓ {0}", safeFormatThaiDate(item.date, { day: 'numeric', month: 'short' }))
    : item.status === 'overdue' ? tr("เกินกำหนดชำระ {0} วัน", -item.days)
    : item.days === 0 ? tr("ครบกำหนดชำระวันนี้")
    : item.days === 1 ? tr("ครบกำหนดชำระพรุ่งนี้")
    : tr("ครบกำหนดชำระอีก {0} วัน", item.days);

/** The same in a narrow row, beside the day itself. */
const shortStatusText = (item: TimelineItem) =>
  item.status === 'received' ? tr("รับแล้ว ✓")
    : item.days === 0 ? tr("วันนี้")
    : item.status === 'overdue' ? tr("เลย {0} วัน", -item.days)
    : item.days === 1 ? tr("พรุ่งนี้")
    : tr("อีก {0} วัน", item.days);

interface TimelineViewProps {
  jobs: Job[];
  expenses: Expense[];
  settings: AppSettings;
  onAddJob: () => void;
  span: TimelineSpan;
  onSpan: (span: TimelineSpan) => void;
  /** แต่งบอร์ด, while no picture stands over the page (computers; a phone has it in the header). */
  onDress?: () => void;
  onTemplates?: () => void;
  /** Phones (owner, 2026-12-18: "อยากให้มันเหมือนคอม ... จะได้ดูง่ายมากกว่า"): the same timeline in a narrow column, larger words. */
  phone?: boolean;
  /** Opens a job's own page, the same one as from the other views. */
  onOpenJob: (jobId: string) => void;
  /** Taking the job out: a right click on its line, or its ✕. */
  removal?: (jobId: string) => Removal | undefined;
  /** Each job's photograph (cardPicture.ts). */
  pictures?: ReadonlyMap<string, BoardCoverId>;
}

export function TimelineView({ jobs, expenses, settings, onAddJob, span, onSpan, onDress, onTemplates, phone = false, onOpenJob, removal, pictures }: TimelineViewProps) {
  const take = useRemoval();
  const todayKey = toLocalDateKey();
  const currentMonth = todayKey.slice(0, 7);
  const { from: fromMonth, months: monthCount } = span;
  const step = (delta: number) => onSpan({ from: shiftMonthKey(fromMonth, delta), months: monthCount });
  const [filter, setFilter] = React.useState<Filter>('all');

  const timeline = React.useMemo(
    () => buildCashTimeline(jobs, { todayKey, fromMonth, months: monthCount }),
    [jobs, todayKey, fromMonth, monthCount],
  );

  // Planned spending: fixed monthly costs the user set (from the account's first month on) plus
  // expenses actually recorded in that month. Nothing is assumed beyond that.
  const fixedFrom = React.useMemo(() => firstActivityMonth(jobs, expenses) ?? currentMonth, [jobs, expenses, currentMonth]);
  const expensesFor = (monthKey: string) => {
    const recorded = expenses.filter(e => (e.date || '').slice(0, 7) === monthKey);
    const fixed = monthKey >= fixedFrom
      ? fixedExpenseForMonth(settings.monthlyExpense, settings.fixedExpenseItems, recorded.map(e => e.name))
      : 0;
    return fixed + recorded.reduce((sum, e) => sum + e.amount, 0);
  };

  const hasAnyMoney = jobs.some(j => j.pending > 0 || j.received > 0);
  const rangeLabel = tr("{0} เป็นต้นไป", formatMonthKey(fromMonth));
  const navButton = `flex ${phone ? 'h-11 w-10' : 'h-9 w-9'} items-center justify-center rounded-xl text-brand-muted transition-colors hover:bg-[#FFF1E8] hover:text-[#C24A16] cursor-pointer dark:hover:bg-orange-500/10 dark:hover:text-orange-300`;
  // One line of small words: 11 to 12px on computers, never under 12.5px in the hand.
  const small = phone ? 'text-[12.5px] leading-[1.55]' : 'text-[11px]', quiet = phone ? 'text-[13px] leading-[1.55]' : 'text-xs';

  return (
    <div className={phone ? 'mt-3 space-y-2' : 'space-y-4'} data-testid={phone ? 'phone-timeline' : undefined}>
      {take.menu}
      {/* Controls: period + one compact filter (calendar's month/week toggle doesn't apply here). */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className={`flex items-center ${phone ? '-ml-2' : 'gap-1.5'}`}>
          <button type="button" onClick={() => step(-1)} aria-label={tr("เดือนก่อนหน้า")} className={navButton}><ChevronLeft className="h-4 w-4" /></button>
          <span className={phone ? 'min-w-[76px] text-center text-[15px] font-semibold leading-[1.5] text-brand-text' : 'min-w-[150px] text-center text-[13px] font-medium text-brand-text'}>{phone ? formatMonthKey(fromMonth) : rangeLabel}</span>
          <button type="button" onClick={() => step(1)} aria-label={tr("เดือนถัดไป")} className={navButton}><ChevronRight className="h-4 w-4" /></button>
          {fromMonth !== currentMonth && (
            <button type="button" onClick={() => onSpan(timelineSpan())} className={phone ? 'ksm-link px-1.5' : 'ml-1 rounded-lg border border-brand-border px-2.5 py-1.5 text-[11px] font-medium text-brand-muted transition-colors hover:bg-brand-faint hover:text-brand-text cursor-pointer'}>
              {tr("เดือนนี้")}</button>
          )}
        </div>
        <div className="flex items-center gap-2">
        {!phone && onDress && <DressButton onClick={onDress} />}
        {!phone && onTemplates && <TemplatesButton onClick={onTemplates} />}
        <div className="relative">
          <select
            aria-label={tr("กรองรายการในไทม์ไลน์")}
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            className={`${phone ? 'h-11 text-[16px]' : 'h-9 text-xs'} appearance-none rounded-xl border border-brand-border bg-brand-white pl-3 pr-8 text-brand-text outline-none transition-colors hover:bg-brand-faint focus:border-[#E65F2B] cursor-pointer`}
          >
            {FILTERS.map(f => <option key={f.key} value={f.key}>{phone && f.key === 'overdue' ? tr("เกินกำหนด") : tr(f.label)}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-muted" />
        </div>
        </div>
      </div>

      {/* Lightweight context; phones say it under the months, so the first month starts the page. */}
      {!phone && <div className="flex items-center gap-3 rounded-[14px] border border-brand-border bg-brand-white px-4 py-3">
        <span className="shrink-0"><Mascot mood="waiting" size={40} animated={false} /></span>
        <div className="min-w-0">
          <p className="text-[13px] text-brand-text">{tr("ไทม์ไลน์นี้ประเมินเงินที่คาดว่าจะได้รับ จากกำหนดส่งงานและ Credit Term เพื่อช่วยให้เห็นว่าเงินจะเข้าช่วงไหน")}</p>
          <p className="mt-0.5 text-[11px] text-brand-muted">{tr("ใช้สำหรับวางแผนกระแสเงินล่วงหน้า")}</p>
        </div>
      </div>}

      {!hasAnyMoney ? (
        <div className="flex flex-col items-center gap-2 rounded-[14px] border border-brand-border bg-brand-white px-6 py-10 text-center">
          <Mascot mood="sleepy" size={72} />
          <p className="mt-1 text-sm font-semibold text-brand-text">{tr("ยังไม่มีรายการในไทม์ไลน์")}</p>
          <p className="max-w-sm text-xs text-brand-muted">{tr("เพิ่มงานพร้อมกำหนดส่งหรือ Credit Term แล้วกระรอกจะช่วยคาดการณ์ช่วงรับเงินให้")}</p>
          <button type="button" onClick={onAddJob} className="mt-2 flex h-10 items-center gap-1.5 rounded-xl bg-[#E65F2B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#D85723] cursor-pointer">
            <Plus className="h-4 w-4" /> {tr("เพิ่มงาน")}</button>
        </div>
      ) : (
        <div className={`relative mx-auto max-w-[1000px] ${phone ? 'pl-7' : 'pl-9 sm:pl-12'}`}>
          {/* The timeline line */}
          <div className={`absolute bottom-2 top-2 w-px bg-brand-border ${phone ? 'left-[7px]' : 'left-[11px] sm:left-[15px]'}`} aria-hidden="true" />
          {timeline.months.map(month => {
            const isCurrent = month.monthKey === currentMonth;
            const isPast = month.monthKey < currentMonth;
            const items = month.items.filter(i => matches(i, filter));
            const planned = expensesFor(month.monthKey);
            const balance = month.total - planned;
            const carried = items.filter(i => i.carriedOver);
            const inMonth = items.filter(i => !i.carriedOver);
            return (
              <section key={month.monthKey} className={`relative ${phone ? 'pb-6' : 'pb-7'}`} aria-label={formatMonthKey(month.monthKey)}>
                <span
                  aria-hidden="true"
                  className={`absolute top-2 h-[14px] w-[14px] rounded-full border-2 ${phone ? '-left-7' : '-left-8 sm:-left-10'} ${
                    isCurrent ? 'border-[#E65F2B] bg-[#E65F2B]' : isPast ? 'border-brand-border bg-brand-white' : 'border-[#F3B08C] bg-brand-white'
                  }`}
                />
                <h3 className={`font-semibold ${phone ? 'text-[21px] leading-[1.45]' : 'text-[22px] leading-tight sm:text-2xl'} ${isPast ? 'text-brand-muted' : 'text-brand-text'}`}>
                  {formatMonthKey(month.monthKey)}
                  {isCurrent && <span className={`ml-2 align-middle font-medium text-[#C24A16] dark:text-orange-300 ${quiet}`}>{tr("เดือนนี้")}</span>}
                </h3>

                {month.items.length === 0 ? (
                  <p className={`mt-1.5 text-brand-muted ${quiet}`}>{tr("ยังไม่มีเงินที่คาดว่าจะเข้า")}</p>
                ) : (
                  <div className={`space-y-2 ${phone ? 'mt-2' : 'mt-3'}`}>
                    {/* Monthly summary */}
                    <div className="flex flex-wrap items-end justify-between gap-3 rounded-[14px] border border-brand-border bg-brand-white px-4 py-3">
                      <div>
                        <p className={`flex items-center gap-1 text-brand-muted ${quiet}`}>
                          {isPast ? tr("เงินเข้า") : tr("เงินคาดว่าจะเข้า{0}", isCurrent ? tr("เดือนนี้") : '')}
                          {!phone && <span title={tr(ESTIMATE_NOTE)} aria-label={tr(ESTIMATE_NOTE)}><Info className="h-3 w-3" /></span>}
                        </p>
                        <p className="mt-0.5 font-mono text-xl font-semibold text-brand-text">{formatCurrency(month.total)}</p>
                        <p className={`text-brand-muted ${small}`}>{tr("{0} รายการ", month.items.length)}</p>
                      </div>
                      <div className={`text-right text-brand-muted ${quiet}`}>
                        <p>{tr("รับแล้ว")}{' '}<span className="font-mono text-brand-text">{formatCurrency(month.received)}</span></p>
                        <p className="mt-0.5">{tr("รอรับ")}{' '}<span className="font-mono text-brand-text">{formatCurrency(month.expected)}</span></p>
                      </div>
                    </div>

                    {carried.length > 0 && <p className={`px-1 pt-1 font-medium text-[#C43A3A] dark:text-rose-300 ${small}`}>{tr("ค้างชำระจากเดือนก่อน")}</p>}
                    {[...carried, ...(carried.length > 0 && inMonth.length > 0 ? [null] : []), ...inMonth].map((item, index) =>
                      item === null
                        ? <p key="in-month" className={`px-1 pt-1 font-medium text-brand-muted ${small}`}>{tr("ครบกำหนดชำระเดือนนี้")}</p>
                        : <TimelineRow key={`${item.id}-${index}`} item={item} phone={phone} picture={pictures?.get(item.jobId)} onOpen={() => onOpenJob(item.jobId)} press={take.rightClick(item.jobName, () => [removal?.(item.jobId)])} x={take.x(tr("ลบ {0}", item.jobName), removal?.(item.jobId))} />
                    )}
                    {items.length === 0 && <p className={`px-1 text-brand-muted ${quiet}`}>{tr("ไม่มีรายการตามตัวกรองนี้")}</p>}

                    {/* Cash position: only when there is real expense data for the month */}
                    {planned > 0 && (
                      <dl className={`rounded-[14px] bg-brand-faint px-4 py-3 ${phone ? 'text-[14px]' : 'text-[13px]'}`}>
                        <div className="flex justify-between"><dt className="text-brand-muted">{tr("คาดว่าจะเข้า")}</dt><dd className="font-mono text-brand-text">{formatCurrency(month.total)}</dd></div>
                        <div className="mt-0.5 flex justify-between">
                          <dt className="text-brand-muted" title={tr("ค่าใช้จ่ายคงที่ที่ตั้งไว้ รวมกับรายจ่ายที่บันทึกในเดือนนี้")}>{tr("รายจ่ายที่วางไว้")}</dt>
                          <dd className="font-mono text-brand-text">{formatCurrency(planned)}</dd>
                        </div>
                        <div className="mt-1.5 flex justify-between border-t border-brand-border pt-1.5">
                          <dt className="text-brand-muted">{tr("ส่วนต่าง")}</dt>
                          <dd className={`font-mono font-semibold ${balance < 0 ? 'text-[#C43A3A] dark:text-rose-300' : 'text-[#18A66A]'}`}>{balance < 0 ? '-' : ''}{formatCurrency(Math.abs(balance))}</dd>
                        </div>
                        <p className={`mt-1 ${small} ${balance < 0 ? 'text-[#C43A3A]/80 dark:text-rose-300/80' : 'text-[#18A66A]'}`}>
                          {balance < 0 ? tr("ขาดอีก {0} ถึงจะคุ้มทุน", formatCurrency(-balance)) : tr("เหลือประมาณ {0}", formatCurrency(balance))}
                        </p>
                      </dl>
                    )}
                  </div>
                )}
              </section>
            );
          })}

          <div className="relative flex flex-wrap items-center gap-3 pb-2">
            <button type="button" onClick={() => onSpan({ from: fromMonth, months: monthCount + 3 })} className={`rounded-xl border border-brand-border bg-brand-white px-4 ${phone ? 'min-h-11 text-[14px]' : 'py-2 text-xs'} font-medium text-brand-text transition-colors hover:bg-brand-faint cursor-pointer`}>
              {tr("ดูเพิ่มเติม 3 เดือน")}</button>
            {timeline.undated.count > 0 && (
              <p className={`text-brand-muted ${small}`}>
                {tr("อีก {0} รายการ ({1}) ยังไม่มีวันส่งงาน จึงยังไม่อยู่ในไทม์ไลน์", timeline.undated.count, formatCurrency(timeline.undated.amount))}</p>
            )}
            {phone && <p className={`text-brand-muted ${small}`}>{tr(ESTIMATE_NOTE)}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function TimelineRow({ item, phone, picture, onOpen, press, x }: { item: TimelineItem; phone: boolean; picture?: BoardCoverId; onOpen: () => void; press: React.HTMLAttributes<HTMLDivElement>; x: React.ReactNode }) {
  const style = STATUS[item.status];
  const received = item.status === 'received';
  // A narrow row has the name and the amount on one line, who and when under it beside how long is left.
  if (phone) return (
    <div {...press} className={`flex items-center overflow-hidden rounded-[14px] border border-brand-border bg-brand-white ${item.status === 'overdue' ? 'shadow-[inset_3px_0_0_#E95454]' : ''}`}>
    <button type="button" onClick={onOpen} className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-2.5 text-left active:bg-brand-faint ${x ? 'pr-1' : 'pr-3.5'}`}>
      <JobThumb picture={picture} className="is-row" />
      <span className="block min-w-0 flex-1">
      <span className="flex items-baseline gap-2.5">
        {!picture && <span className="h-2 w-2 shrink-0 -translate-y-px rounded-full" style={{ background: style.dot }} aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium leading-[1.5] text-brand-text">{item.jobName}</span>
        <span className="shrink-0 text-[15px] font-semibold leading-[1.5] tabular-nums text-brand-text">{formatCurrency(item.amount)}</span>
      </span>
      <span className={`mt-1 flex items-center gap-2 ${picture ? '' : 'pl-[18px]'}`}>
        <span className="min-w-0 flex-1 truncate text-[12.5px] leading-[1.55] text-brand-muted">{[safeFormatThaiDate(item.date, { day: 'numeric', month: 'short' }), item.part, item.client].filter(Boolean).join(' · ')}</span>
        <span className={`shrink-0 rounded-md px-1.5 text-[12.5px] font-medium leading-[1.65] ${style.chip}`}>{shortStatusText(item)}</span>
      </span>
      </span>
    </button>
    {x}
    </div>
  );
  return (
    <div {...press} className={`flex items-center overflow-hidden rounded-[14px] border border-brand-border bg-brand-white transition-colors hover:bg-brand-faint ${
      item.status === 'overdue' ? 'shadow-[inset_3px_0_0_#E95454]' : ''
    } ${received ? 'opacity-70' : ''}`}>
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-4 text-left cursor-pointer ${picture ? 'pl-2.5' : 'pl-4'}`}
    >
      {picture ? <JobThumb picture={picture} className="is-row" /> : <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: style.dot }} aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-brand-text">
          {item.jobName}
          {item.part && <span className="ml-1.5 text-[11px] font-normal text-brand-muted">· {item.part}</span>}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-brand-muted">
          {[item.client || '—', safeFormatThaiDate(item.date, { day: 'numeric', month: 'short', year: 'numeric' }), !received && item.creditTerm > 0 ? tr("Credit {0} วัน", item.creditTerm) : '']
            .filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-mono text-[13px] font-semibold text-brand-text">{formatCurrency(item.amount)}</span>
        <span className="mt-0.5 inline-block rounded-md px-1.5 py-px text-[11px] font-medium" style={{ background: style.bg, color: style.text }}>
          {statusText(item)}
        </span>
      </span>
    </button>
    {x}
    </div>
  );
}
