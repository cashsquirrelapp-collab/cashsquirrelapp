import React from 'react';
import type { Job } from '../../../../shared/types';
import { dateLocale, formatCurrency, safeFormatThaiDate } from '../../utils';
import { KsIcon } from '../mobile/icons';
import { shiftMonthKey, type CashTimeline, type TimelineItem } from './cashTimeline';
import { tr } from '../../i18n/tr';
import './board.css';

// ไทม์ไลน์รับเงิน on phones (owner, 2026-12-18: "เอาไทม์ไลน์กูกลับคืนมา ... กูอยากดูว่าเดือนไหนกูจะได้รับเงินเท่าไหร่"): a month a row with
// what it brings in, a bar to compare the months by (green for money in hand, pale for money still to come), and the
// payments behind it one press away. The same figures as the computer's timeline (cashTimeline.ts).

export const TIMELINE_MONTHS = 6;
const monthWords = (key: string, options: Intl.DateTimeFormatOptions) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString(dateLocale(), options);
export const timelineRange = (from: string) => `${monthWords(from, { month: 'short' })} – ${monthWords(shiftMonthKey(from, TIMELINE_MONTHS - 1), { month: 'short', year: 'numeric' })}`;

const when = (item: TimelineItem) => {
  const day = safeFormatThaiDate(item.date, { day: 'numeric', month: 'short' });
  return item.status === 'received' ? tr("รับแล้ว {0}", day)
    : item.status === 'overdue' ? tr("เลยกำหนด {0} วัน", -item.days)
      : item.days === 0 ? tr("ครบกำหนดวันนี้") : tr("ครบกำหนด {0}", day);
};

export function PhoneCashTimeline({ timeline, from, onFrom, todayKey, onOpenJob }: { timeline: CashTimeline; from: string; onFrom: (month: string) => void; todayKey: string; onOpenJob: (jobId: Job['id']) => void }) {
  const current = todayKey.slice(0, 7);
  const [open, setOpen] = React.useState<string | null>(current);
  const top = Math.max(1, ...timeline.months.map(month => month.total));
  const share = (amount: number) => `${(amount / top) * 100}%`;
  return (
    <div data-testid="phone-timeline">
      <div className="ksm-sched-nav is-month">
        <div className="ksm-sched-step">
          <button type="button" onClick={() => onFrom(shiftMonthKey(from, -TIMELINE_MONTHS))} aria-label={tr("6 เดือนก่อนหน้า")}><KsIcon name="left" size={18} /></button>
          <h3>{timelineRange(from)}</h3>
          <button type="button" onClick={() => onFrom(shiftMonthKey(from, TIMELINE_MONTHS))} aria-label={tr("6 เดือนถัดไป")}><KsIcon name="chevron" size={18} /></button>
        </div>
        {from !== current && <button type="button" className="ksm-link" onClick={() => { onFrom(current); setOpen(current); }}>{tr("เดือนนี้")}</button>}
      </div>
      <ul className="ptl">
        {timeline.months.map(month => {
          const shown = open === month.monthKey && month.items.length > 0;
          const name = monthWords(month.monthKey, { month: 'long', year: 'numeric' });
          return (
            <li key={month.monthKey} className={month.monthKey === current ? 'is-current' : undefined}>
              <button type="button" className="ptl-month" aria-expanded={shown} disabled={month.items.length === 0} onClick={() => setOpen(shown ? null : month.monthKey)}>
                <span className="ptl-head"><b>{name}</b><strong>{month.total > 0 ? formatCurrency(month.total) : '—'}</strong>{month.items.length > 0 && <KsIcon name="down" size={16} />}</span>
                <span className="ptl-bar" aria-hidden="true"><i style={{ width: share(month.received) }} /><i className="is-expected" style={{ width: share(month.expected) }} /></span>
                <span className="ptl-words">
                  {month.received > 0 && <span className="is-in">{tr("รับแล้ว {0}", formatCurrency(month.received))}</span>}
                  {month.expected > 0 && <span>{tr("รอรับ {0}", formatCurrency(month.expected))}</span>}
                  {month.total <= 0 && <span>{tr("ยังไม่มีเงินเข้า")}</span>}
                </span>
              </button>
              {shown && (
                <div className="ptl-items">
                  {month.items.map(item => (
                    <button key={item.id} type="button" className={`ptl-item is-${item.status}`} onClick={() => onOpenJob(item.jobId)}>
                      <span className="ksm-grow"><b>{item.client || item.jobName}</b><small>{[item.client ? item.jobName : '', item.part].filter(Boolean).join(' · ') || tr("งาน")}</small></span>
                      <span className="ptl-amount"><b>{item.status === 'received' ? '+' : ''}{formatCurrency(item.amount)}</b><small>{when(item)}</small></span>
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {timeline.undated.count > 0 && <p className="ptl-note">{tr("อีก {0} รายการ รวม {1} ยังไม่มีวันรับเงิน ใส่กำหนดส่งหรือวันครบกำหนดในงาน แล้วจะขึ้นตามเดือน", timeline.undated.count, formatCurrency(timeline.undated.amount))}</p>}
    </div>
  );
}
