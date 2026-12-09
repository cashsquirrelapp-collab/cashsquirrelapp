import { useState } from 'react';
import type { AdminAnalyticsAccount, BillingPeriodCounts, BillingPeriodKey } from '../../../../shared/adminAnalytics';
import { payersIn, percentOf, shownBillingPeriods } from './adminBillingPeriodList';
import { uiSurface } from '../../components/ui/uiStyles';
import { billingPeriodLabels } from './adminLabels';

// Paying members by the round they pay in (owner, 2026-12-09: "ใครจ่ายรายปีกี่คน จ่ายรายเดือนกี่คน จ่าย 3 เดือนกี่คน").
// Computers and iPads; the phone admin page shows the same counts in its own design. Tap a round to see who.

export default function AdminBillingPeriods({ counts, accounts, registered, language }: {
  counts: BillingPeriodCounts; accounts: AdminAnalyticsAccount[]; registered: number; language: 'th' | 'en';
}) {
  const [open, setOpen] = useState<BillingPeriodKey | null>(null);
  const copy = (th: string, en: string) => (language === 'th' ? th : en);
  const lang = language === 'th' ? 0 : 1;
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const day = (value: string | null) => (value ? new Date(value).toLocaleDateString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const periods = shownBillingPeriods(counts);
  const total = periods.reduce((sum, key) => sum + counts[key].pro + counts[key].plus, 0);
  const people = open ? payersIn(accounts, open) : [];
  return (
    <section className={`${uiSurface} p-5 sm:p-6`} aria-labelledby="admin-billing-periods-title" data-testid="admin-billing-periods">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="admin-billing-periods-title" className="text-[15px] font-semibold">{copy('สมาชิกที่จ่ายเงิน แยกตามรอบที่จ่าย', 'Paying members by billing period')}</h2>
        <p className="text-xs text-brand-muted" data-testid="billing-periods-summary">{copy(`จ่ายอยู่ ${total.toLocaleString(locale)} คน จาก ${registered.toLocaleString(locale)} บัญชีที่สมัคร (${percentOf(total, registered, locale)}) · กดที่รอบเพื่อดูรายชื่อ`, `${total.toLocaleString(locale)} paying of ${registered.toLocaleString(locale)} signed up (${percentOf(total, registered, locale)}) · tap a period to see who`)}</p>
      </div>
      <div className={`mt-4 grid gap-3 ${periods.length > 3 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {periods.map(key => {
          const count = counts[key].pro + counts[key].plus;
          const active = open === key;
          return (
            <button key={key} type="button" aria-pressed={active} aria-controls="admin-billing-periods-people" data-testid={`billing-period-${key}`}
              onClick={() => setOpen(active ? null : key)}
              className={`min-w-0 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue-acc ${active ? 'border-brand-text bg-brand-faint' : 'border-brand-border hover:bg-brand-bg/60'}`}>
              <span className="block text-[13px] text-brand-muted">{billingPeriodLabels[key][lang]}</span>
              <span className="mt-1.5 block text-2xl font-semibold tabular-nums text-brand-text">{count.toLocaleString(locale)} <span className="text-sm font-medium text-brand-muted">{copy('คน', count === 1 ? 'member' : 'members')}</span></span>
              <span className="mt-1.5 block text-xs tabular-nums text-brand-muted">Pro {counts[key].pro.toLocaleString(locale)} · Plus {counts[key].plus.toLocaleString(locale)}</span>
              <span className="mt-3 block border-t border-brand-border/60 pt-2.5 text-xs leading-relaxed text-brand-muted" data-testid={`billing-period-${key}-share`}>
                <span className="block"><b className="font-semibold tabular-nums text-brand-text">{percentOf(count, total, locale)}</b> {copy('ของคนที่จ่าย', 'of paying members')}</span>
                <span className="block"><b className="font-semibold tabular-nums text-brand-text">{percentOf(count, registered, locale)}</b> {copy(`ของคนที่สมัคร (${registered.toLocaleString(locale)} บัญชี)`, `of sign-ups (${registered.toLocaleString(locale)} accounts)`)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {open && (
        <div id="admin-billing-periods-people" className="mt-4 rounded-2xl border border-brand-border/70">
          <p className="border-b border-brand-border/60 px-4 py-3 text-[13px] font-semibold">{billingPeriodLabels[open][lang]} · {people.length.toLocaleString(locale)} {copy('คน', people.length === 1 ? 'member' : 'members')}</p>
          {people.length
            ? <ul className="divide-y divide-brand-border/50">{people.map(account => (
              <li key={account.userId} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{account.displayName}</span><span className="block font-mono text-[11px] text-brand-muted">{account.publicId}</span></span>
                <span className="shrink-0 rounded-full bg-brand-blue-bg px-2.5 py-1 text-[11px] font-semibold text-brand-blue-acc">{account.planStatus === 'plus' ? 'Plus' : 'Pro'}</span>
                <span className="w-32 shrink-0 text-right text-xs text-brand-muted">{copy('ถึง', 'Until')} {day(account.currentPeriodEnd)}</span>
              </li>
            ))}</ul>
            : <p className="px-4 py-6 text-center text-sm text-brand-muted">{copy('ยังไม่มีสมาชิกที่จ่ายรอบนี้', 'No one pays in this period yet')}</p>}
        </div>
      )}
    </section>
  );
}
