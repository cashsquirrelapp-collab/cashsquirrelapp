import React from 'react';
import { Briefcase, Info } from 'lucide-react';
import { Job } from '../../../../shared/types';
import { workValueForMonth } from '../../../../shared/monthlySummary';
import { ChristmasBanner } from '../season/Christmas';
import { Mascot } from '../../components/mascot/Mascot';
import { dateLocale, formatCurrency, withMonth } from '../../utils';

import { tr, T } from '../../i18n/tr';
const TOOLTIP_TEXT = T("มูลค่างานหลังหัก ณ ที่จ่าย ของงานชุดเดียวกับหน้างานเมื่อเลือกเดือนนั้น งานที่กำลังทำนับตามวันส่งงาน งานที่ส่งแล้วนับตามวันรับเงิน");
const TREND_MONTHS = 6;

const shiftMonth = (monthKey: string, delta: number) => {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// The member card of the plan on computers and iPads (owner, 2026-12-07: "การ์ดมาสเตอร์การ์ด ... บนคอมยังไม่มี"), drawn for
// the wide strip rather than copied from the phone: Pro brushed black metal with a gold foil edge, champagne figure and
// gold bars; Plus brushed rose-gold copper; Free the rust card it always was. A light sheen crosses the metal ones.
type Plan = 'free' | 'plus' | 'pro';
const CARD: Record<Plan, { background: string; boxShadow: string; sheen?: string; bar: string; barDim: string; figure?: React.CSSProperties; badge?: React.CSSProperties }> = {
  pro: {
    background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.022) 0 1px, transparent 1px 3px), radial-gradient(520px 240px at 100% 0%, rgba(232,190,110,0.16), rgba(232,190,110,0) 70%), linear-gradient(135deg, #3A3330 0%, #1A1614 35%, #0C0A09 65%, #2A2420 100%)',
    boxShadow: 'inset 0 0 0 1.5px rgba(232,190,110,0.55), inset 0 1px 0 rgba(255,236,190,0.3), 0 16px 34px rgba(10,6,3,0.32)',
    sheen: 'linear-gradient(110deg, transparent 35%, rgba(255,240,210,0.10) 47%, transparent 59%)',
    bar: '#E8C27A', barDim: 'rgba(232,194,122,0.28)',
    figure: { background: 'linear-gradient(180deg, #FFFFFF 0%, #F3E3C0 100%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' },
    badge: { background: 'linear-gradient(135deg, #FFF0C2, #E2B05A 45%, #A8742A 70%, #F3D38C)', color: '#2A1A08' },
  },
  plus: {
    background: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.04) 0 1px, transparent 1px 3px), linear-gradient(135deg, #F6A27A 0%, #E06A38 38%, #C24A16 70%, #E8875A 100%)',
    boxShadow: 'inset 0 0 0 1.5px rgba(255,222,200,0.55), inset 0 1px 0 rgba(255,255,255,0.4), 0 16px 34px rgba(150,50,12,0.26)',
    sheen: 'linear-gradient(110deg, transparent 35%, rgba(255,255,255,0.16) 47%, transparent 59%)',
    bar: '#FFFFFF', barDim: 'rgba(255,255,255,0.32)',
    badge: { background: '#FFFFFF', color: '#C24A16' },
  },
  free: {
    background: 'radial-gradient(420px 220px at 100% 0%, rgba(230, 95, 43, 0.45), rgba(230, 95, 43, 0) 70%), linear-gradient(165deg, #9C3A17 0%, #A63F1B 55%, #B4471D 100%)',
    boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.14), 0 14px 30px rgba(120, 40, 12, 0.18)',
    bar: '#FFFFFF', barDim: 'rgba(255, 255, 255, 0.28)',
  },
};

export function MonthlyWorkValueBanner({ jobs, monthKey, onOpenDetails, receivablesAccess = false, plan = 'free' }: { jobs: Job[]; monthKey: string; onOpenDetails: () => void; receivablesAccess?: boolean; plan?: Plan }) {
  const card = CARD[plan];
  const [tooltipOpen, setTooltipOpen] = React.useState(false);
  const tooltipId = React.useId();

  const series = React.useMemo(() => Array.from({ length: TREND_MONTHS }, (_, i) => {
    const key = shiftMonth(monthKey, i - (TREND_MONTHS - 1));
    const [y, m] = key.split('-').map(Number);
    return {
      key,
      label: new Date(y, m - 1, 1).toLocaleDateString(dateLocale(), { month: 'short' }),
      ...workValueForMonth(jobs, key),
    };
  }), [jobs, monthKey]);

  const current = series[series.length - 1];
  const previous = series[series.length - 2];
  const hasHistory = series.slice(0, -1).some(point => point.count > 0);
  const changePct = previous.value > 0 ? Math.round(((current.value - previous.value) / previous.value) * 100) : null;
  const maxValue = Math.max(...series.map(point => point.value), 1);

  // On the terracotta card the change sits in a tinted pill, as on the phone overview.
  const comparison = changePct === null ? null : (
    <p className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium text-white ${changePct > 0 ? 'bg-[#18A66A]/30' : changePct < 0 ? 'bg-[#C43A3A]/35' : 'bg-white/15'}`}>
      {tr("{0}{1}% จากเดือนก่อน", changePct > 0 ? '+' : changePct < 0 ? '−' : '', Math.abs(changePct))}</p>
  );

  return (
    <section
      aria-labelledby="work-value-label"
      onClick={onOpenDetails}
      // The same terracotta card as the phone overview (owner, 2026-10-20), in light and dark mode alike.
      className="xm-work relative flex cursor-pointer flex-col gap-3 rounded-2xl p-[18px] text-white sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
      data-plan={plan}
      style={{ background: card.background, boxShadow: card.boxShadow }}
    >
      <ChristmasBanner />
      {/* The original mascot as a faint white shape on the right: decoration only. */}
      {/* Clipped in its own layer so the tooltip above the label is not cut off. */}
      <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden="true">
        {card.sheen && <span className="absolute inset-0" style={{ background: card.sheen }} />}
        <span className="xm-plain absolute -right-6 -top-4 opacity-[0.1] [filter:brightness(0)_invert(1)]">
          <Mascot mood="happy" action="hold-baht" animated={false} size={150} />
        </span>
      </span>
      <div className="relative flex items-center gap-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white/15 sm:flex" aria-hidden="true">
          <Briefcase className="h-6 w-6 text-white" strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <div className="relative flex items-center gap-1.5">
            <p id="work-value-label" className="text-sm font-medium text-white/85">{withMonth(T("มูลค่างาน"), monthKey)}</p>
            {card.badge && <span className="ml-1 inline-flex h-5 items-center rounded-full px-2 text-[11px] font-bold leading-none" style={card.badge}>{plan === 'pro' ? 'Pro' : 'Plus'}</span>}
            <button
              type="button"
              aria-label={tr("{0}คืออะไร", withMonth(T("มูลค่างาน"), monthKey))}
              aria-describedby={tooltipOpen ? tooltipId : undefined}
              aria-expanded={tooltipOpen}
              onClick={(e) => { e.stopPropagation(); setTooltipOpen(true); }}
              onMouseEnter={() => setTooltipOpen(true)}
              onMouseLeave={() => setTooltipOpen(false)}
              onFocus={() => setTooltipOpen(true)}
              onBlur={() => setTooltipOpen(false)}
              onKeyDown={(e) => { if (e.key === 'Escape') setTooltipOpen(false); }}
              className="rounded-full p-0.5 text-white/75 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {tooltipOpen && (
              <div
                id={tooltipId}
                role="tooltip"
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-full left-0 z-20 mb-1.5 w-72 rounded-lg border border-brand-border bg-brand-white px-3 py-2.5 text-xs leading-5 text-brand-text shadow-md"
              >
                <p>{tr(TOOLTIP_TEXT)}</p>
                {receivablesAccess && current.count > 0 && (
                  <dl className="mt-2 space-y-0.5 border-t border-brand-border pt-2">
                    {[
                      { label: withMonth(T("รับแล้ว"), monthKey), value: current.received },
                      { label: withMonth(T("รอรับ"), monthKey), value: current.pending },
                      { label: tr("รับก่อนหน้า / ครบกำหนดเดือนอื่น"), value: current.otherMonths },
                    ].filter(row => row.value !== 0).map((row, i) => (
                      <div key={row.label} className="flex justify-between gap-3">
                        <dt className="text-brand-muted">{i > 0 ? '+ ' : ''}{row.label}</dt>
                        <dd className="font-mono">{formatCurrency(row.value)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3 border-t border-brand-border pt-1 font-semibold">
                      <dt>= {withMonth(T("มูลค่างาน"), monthKey)}</dt>
                      <dd className="font-mono">{formatCurrency(current.value)}</dd>
                    </div>
                  </dl>
                )}
                {current.count > 0 && current.wht > 0 && (
                  <p className="pt-1 text-[11px] text-brand-muted">
                    {tr("หัก ณ ที่จ่ายให้แล้ว {0} (ก่อนหัก {1})", formatCurrency(current.wht), formatCurrency(current.grossValue))}</p>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onOpenDetails(); }}
            aria-label={tr("ดูรายละเอียด{0} {1}", withMonth(T("มูลค่างาน"), monthKey), formatCurrency(current.value))}
            className="mt-0.5 block rounded-md text-left font-mono text-[30px] font-semibold leading-9 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
          >
            <span style={card.figure}>{formatCurrency(current.value)}</span>
          </button>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="text-sm text-white/75">
              {current.count > 0 ? tr("{0} งาน", current.count) : withMonth(T("ยังไม่มีงานที่มีเงินเข้าหรือครบกำหนดใน"), monthKey)}
            </p>
            <div className="sm:hidden">{comparison}</div>
          </div>
        </div>
      </div>

      {(hasHistory || current.count > 0) && (
        <div className="relative hidden shrink-0 items-end gap-4 sm:flex">
          <div className="flex h-12 items-end gap-1.5" aria-hidden="true">
            {series.map((point, i) => (
              <span
                key={point.key}
                title={`${point.label}: ${formatCurrency(point.value)}`}
                className="w-3 rounded-t-[3px]"
                style={{
                  height: `${Math.max(4, Math.round((point.value / maxValue) * 48))}px`,
                  background: i === series.length - 1 ? card.bar : card.barDim,
                }}
              />
            ))}
          </div>
          {comparison && <div className="pb-0.5 text-right">{comparison}</div>}
        </div>
      )}
    </section>
  );
}
