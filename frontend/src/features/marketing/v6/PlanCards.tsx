// The plan cards on the landing (owner, 2026-12-08: "เอาแค่ตัวการ์ด" like the app's plans page, not its hero or
// background; the Free squirrel in its starter outfit; a "คุ้มสุด" tag to cheer the year). The cards copy the app's
// computer cards (features/billing/plans.css .pf-tiers): each plan's gradient top with เลขากระรอก in the plan's outfit
// (never redrawn), the price for the chosen period, and what the plan gives from shared/planPitch.ts. Prices come from
// shared/proPricing.ts, so the landing never says another price than the checkout.
import React from 'react';
import { AlarmClock, BarChart3, ChevronRight, BellRing, Calculator, FileSpreadsheet, FileText, FolderOpen, Infinity as InfinityIcon, Layers, MessageCircle, NotebookPen, Palette, PenLine, Receipt, Send, Star } from 'lucide-react';
import { PLAN_PITCH } from '../../../../../shared/planPitch';
import { PLUS_CHECKOUT_OPEN, PRO_CHECKOUT_OPEN, formatBaht, planPriceDetails, type ProPeriod } from '../../../../../shared/proPricing';
import { keep } from '../v7/keep';
import { SiteSquirrel, type SquirrelPose } from '../v7/SiteSquirrel';
import { tr } from '../../../i18n/tr';
import { FEATURE_KEYS, FeaturePeek } from './FeatureExamples';

type Tier = 'free' | 'plus' | 'pro';
type Icon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
const ICONS: Record<Tier, Icon[]> = {
  free: [MessageCircle, NotebookPen, Receipt, FileText, AlarmClock, PenLine],
  plus: [Layers, Palette, BellRing, Send, Receipt, AlarmClock],
  pro: [Layers, InfinityIcon, Calculator, BarChart3, FileSpreadsheet, FolderOpen, AlarmClock],
};
const BADGE: Record<Tier, string> = { free: 'เริ่มต้น', plus: 'ยอดนิยม', pro: 'แนะนำ' };
const PER: Record<ProPeriod, string> = { month: '/ เดือน', quarter: '/ 3 เดือน', halfYear: '/ 6 เดือน', year: '/ ปี' };
// Paying ahead first, the month last, as on the plans page; it opens on the month (the small figure first).
const PERIODS: { id: ProPeriod; label: string }[] = ([
  { id: 'year', label: '1 ปี' }, { id: 'quarter', label: '3 เดือน' }, { id: 'month', label: 'รายเดือน' },
] as const).filter(item => PRO_CHECKOUT_OPEN[item.id]);

// The landing's own extra lines after the shared pitch (owner, 2026-12-08: the client sign-off link is worth showing
// here); the app's and LINE's plan cards stay as shared/planPitch.ts says. Each has an example (FeatureExamples.tsx).
const EXTRA: Record<Tier, string[]> = { free: ['ส่งลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคาได้ทันที'], plus: [], pro: [] };
const lines = (tier: Tier) => {
  const pitch = PLAN_PITCH[tier];
  return [...(pitch.from ? [tr(pitch.from)] : []), ...pitch.lines.map(line => tr(line.text, ...line.args)), ...EXTRA[tier].map(line => tr(line))];
};
const isExtra = (tier: Tier, index: number) => index >= lines(tier).length - EXTRA[tier].length;

/** One squirrel on the whole landing, a pose per plan (owner, 2026-12-22); the app's plans page keeps its outfits. */
const POSE: Record<'free' | 'plus' | 'pro', SquirrelPose> = { free: 'wave', plus: 'check', pro: 'baht' };

export function PlanCards({ loginHref, lineHref }: { loginHref: string; lineHref: string }) {
  const [period, setPeriod] = React.useState<ProPeriod>('month');
  const [peek, setPeek] = React.useState<{ tier: Tier; index: number } | null>(null);
  const closePeek = React.useCallback(() => setPeek(null), []);
  const movePeek = React.useCallback((index: number) => setPeek(current => (current ? { ...current, index } : current)), []);
  const yearDeal = { plus: PLUS_CHECKOUT_OPEN.year ? planPriceDetails('plus', 'year') : undefined, pro: planPriceDetails('pro', 'year') };
  const bestPct = Math.max(yearDeal.plus?.savingPct ?? 0, yearDeal.pro?.savingPct ?? 0);
  const priceOf = (tier: 'plus' | 'pro') => {
    const shown: ProPeriod = tier === 'plus' && !PLUS_CHECKOUT_OPEN[period] ? 'month' : period;
    const deal = planPriceDetails(tier, shown)!;
    const year = yearDeal[tier];
    const save = shown === 'month' ? (year && year.saving > 0 ? tr('1 ปี ประหยัด {0}', formatBaht(year.saving)) : '') : (deal.saving > 0 ? tr('ประหยัด {0}', formatBaht(deal.saving)) : '');
    return { amount: deal.price, per: tr(PER[shown]), save };
  };
  return (
    <div className="pc6">
      {PERIODS.length > 1 && (
        <div className="pc6-switch" role="radiogroup" aria-label={tr('เลือกรอบการจ่าย')}>
          {PERIODS.map(item => (
            <button key={item.id} type="button" role="radio" aria-checked={item.id === period} className={item.id === period ? 'is-on' : undefined} onClick={() => setPeriod(item.id)}>
              {tr(item.label)}
              {item.id === 'year' && bestPct > 0 && <span className="pc6-best"><Star size={11} strokeWidth={0} fill="currentColor" aria-hidden="true" />{tr('คุ้มสุด −{0}%', bestPct)}</span>}
            </button>
          ))}
        </div>
      )}
      <p className="pc6-hint">{tr('กดที่แต่ละข้อเพื่อดูตัวอย่างว่าใช้งานจริงเป็นอย่างไร')}</p>
      <div className="pc6-cards">
        {(['free', 'plus', 'pro'] as const).map(tier => {
          const price = tier === 'free' ? { amount: 0, per: '', save: '' } : priceOf(tier);
          return (
            <article key={tier} className={`pc6-card is-${tier}`} data-tier={tier}>
              <div className="pc6-hero">
                <span className="pc6-glow" aria-hidden="true" />
                <SiteSquirrel pose={POSE[tier]} className="pc6-char" />
                <span className="pc6-badge">{tr(BADGE[tier])}</span>
                <h3 className="pc6-name">{tier === 'free' ? 'Free' : tier === 'plus' ? 'Plus' : 'Pro'}</h3>
                <p className="pc6-for">{tr(PLAN_PITCH[tier].lead)}</p>
                <p className="pc6-price"><span className="pc6-figure">{formatBaht(price.amount)}</span>{price.per && <span className="pc6-per">{price.per}</span>}</p>
                {price.save && <span className="pc6-save">{price.save}</span>}
              </div>
              <ul className="pc6-list">
                {lines(tier).map((line, index) => {
                  const ItemIcon = ICONS[tier][index] ?? FileText;
                  const isFrom = index === 0 && tier !== 'free';
                  const example = isFrom ? -1 : tier === 'free' ? index : index - 1;
                  const inner = <><span className="pc6-icon" aria-hidden="true"><ItemIcon size={16} strokeWidth={2.2} /></span><span className="pc6-text">{keep(line)}{isExtra(tier, index) ? <span className="pc6-new">{tr('ใหม่')}</span> : null}</span></>;
                  return (
                    <li key={line} className={isFrom ? 'is-lead' : undefined}>
                      {example < 0 || !FEATURE_KEYS[tier][example] ? inner : (
                        <button type="button" className="pc6-peek" onClick={() => setPeek({ tier, index: example })}>
                          {inner}<span className="pc6-see"><span className="pc6-sr">{tr('ดูตัวอย่าง')}</span><ChevronRight size={14} strokeWidth={2.6} aria-hidden="true" /></span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <a className="pc6-cta" href={tier === 'free' ? lineHref : loginHref} {...(tier === 'free' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                {tier === 'free' ? tr('เริ่มใช้ฟรีผ่าน LINE') : tier === 'plus' ? tr('สมัคร Plus') : tr('สมัคร Pro')}
              </a>
            </article>
          );
        })}
      </div>
      <p className="pc6-note">{tr('ราคายังไม่รวมค่าธรรมเนียมชำระเงิน ยอดที่ต้องจ่ายจริงแสดงก่อนกดจ่ายทุกครั้ง')} · {tr('ยกเลิกได้ทุกเมื่อ')}</p>
      {peek && (
        <FeaturePeek tier={peek.tier} index={peek.index} onMove={movePeek} onClose={closePeek}
          ctaHref={peek.tier === 'free' ? lineHref : loginHref} ctaExternal={peek.tier === 'free'}
          ctaLabel={peek.tier === 'free' ? tr('เริ่มใช้ฟรีผ่าน LINE') : peek.tier === 'plus' ? tr('สมัคร Plus') : tr('สมัคร Pro')} />
      )}
    </div>
  );
}
