import { uiPrimaryButton } from '../../components/ui/uiStyles';
import PageHeader from '../../components/ui/PageHeader';
import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlarmClock, BarChart3, BellRing, Calculator, Check, ChevronDown, ChevronRight, Clock3, Coffee, FileSpreadsheet, FileText, FolderOpen, Infinity, MessageCircle, Minus, NotebookPen, Palette, QrCode, Receipt, Layers, Send } from 'lucide-react';
import './plans.css';
import { dateLocale } from '../../utils';
import { useLanguage } from '../../i18n/LanguageContext';
import { PLUS_CHECKOUT_OPEN, PLUS_PRICE, PRO_CHECKOUT_OPEN, PRO_PERIODS_ON_SALE, formatBaht, planPriceDetails, proPriceDetails, type ProPeriod } from '../../../../shared/proPricing';
import { PLAN_LIMITS, paidTierOfPlan, spaceLabel, type PaidTier } from '../../../../shared/plans';
import { PLAN_PITCH } from '../../../../shared/planPitch';
import { leftBehindSubscription } from '../../../../shared/leftBehindSubscription';
import { PromoCountdownChips, useMonthPromoRunning } from './promoNotice';
import { MobileSheet } from '../mobile/MobileHome';

import { tr } from '../../i18n/tr';
// The example window for a plan line, loaded on the first press (it carries the landing's example pictures).
const PlanFeaturePeek = React.lazy(() => import('./PlanFeaturePeek'));
// The membership page (owner's briefs, 2026-10-20): one price card at the owner's prices (shared/proPricing.ts).
// Since 2026-11-15 (owner: Free / Plus / Pro) the card switches between Plus and Pro, and a table under it compares the
// three plans, read from shared/plans.ts so the page always says what the server allows.

interface PlansTabProps {
  /** Phones: the same design F, laid out for a phone (stacked feature rows, the app's own header). */
  phone?: boolean;
  /** Kept for the caller; the page no longer shows a Free card or Free-only details. */
  fullFeatureAccess?: boolean;
  freeDocumentsAvailable?: boolean;
  isPro: boolean;
  isGuestPreview: boolean;
  isPaidActive: boolean;
  isInFreeTrial: boolean;
  trialEndsAt: Date | null;
  subscription: {
    status: 'free' | 'incomplete' | 'incomplete_expired' | 'active' | 'trialing' | 'past_due' | 'canceled' | 'unpaid' | 'paused';
    plan: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    stripeStatus: 'incomplete' | 'incomplete_expired' | 'active' | 'trialing' | 'past_due' | 'canceled' | 'unpaid' | 'paused' | null;
    hasSubscription: boolean;
    customCardSubscription?: boolean;
    introEligible: boolean;
    managed: boolean;
  } | null;
  onUpgrade: () => void;
  onPromptPay: () => void;
  onStopAutoRenewal?: () => void;
  onResumeAutoRenewal?: () => void;
  billingBusy: boolean;
  checkoutReady?: boolean;
  /** Checkout for 6 months and 1 year, once it exists. A period can be paid only when this is wired
   * and PRO_CHECKOUT_OPEN says checkout charges the price shown. */
  onSubscribePeriod?: (period: LongPeriod, method: 'card' | 'promptpay') => void;
  /** Plus by card or PromptPay, for a month, 3 months or a year. Without it, or while Plus is off on the server, Plus is not sold. */
  onSubscribePlus?: (method: 'card' | 'promptpay', period?: ProPeriod) => void;
  plusOnSale?: boolean;
  /** เลขา's free monthly allowance for Free accounts (FREE_MONTHLY_TOKENS; 0 = off). */
  freeMonthlyTokens?: number;
  /** This month's bills and slips read by เลขา (GET /api/assistant); limit null on Pro. */
  billUsage?: { used: number; limit: number | null } | null;
}

type BillingPeriod = ProPeriod;
type LongPeriod = Exclude<BillingPeriod, 'month'>;
// Only the periods on sale (owner, 2026-12-04: a month, 3 months, a year, for Plus and Pro alike); with one, there is no switch.
// Paying ahead first (owner, 2026-12-04: "เชียร์ 3 เดือนหรือ 1 ปี เอา 1 เดือนไว้ท้าย"): the year, then 3 months, the month last;
// the page opens on the year when it is on sale.
const PERIOD_ORDER: readonly BillingPeriod[] = ['year', 'quarter', 'halfYear', 'month'];
const BILLING_PERIODS = [...PRO_PERIODS_ON_SALE].sort((a, b) => PERIOD_ORDER.indexOf(a) - PERIOD_ORDER.indexOf(b));
// The switch lists paying ahead first, but the page opens on the month (owner, 2026-12-05: "impression แรกคือตัวเลขที่น้อย ...
// อยากจะทดลองก่อน"); the year is cheered by its badge and by the "1 ปี ประหยัด" line on each paid card.
const FIRST_PERIOD: BillingPeriod = BILLING_PERIODS.includes('month') ? 'month' : BILLING_PERIODS[0] ?? 'month';

export const PlansTab: React.FC<PlansTabProps> = ({
  phone = false,
  isGuestPreview,
  isPaidActive,
  isInFreeTrial,
  trialEndsAt,
  subscription,
  onUpgrade,
  onPromptPay,
  onStopAutoRenewal,
  onResumeAutoRenewal,
  billingBusy,
  checkoutReady = false,
  onSubscribePeriod,
  onSubscribePlus,
  plusOnSale = false,
  freeMonthlyTokens = 0,
  billUsage = null,
}) => {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const promoRunning = useMonthPromoRunning();
  const [period, setPeriod] = React.useState<BillingPeriod>(FIRST_PERIOD);
  const periodButtons = React.useRef<Record<BillingPeriod, HTMLButtonElement | null>>({ month: null, quarter: null, halfYear: null, year: null });
  // Arrow keys move between the three periods, as in any radio group.
  const onPeriodKey = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = BILLING_PERIODS[(BILLING_PERIODS.indexOf(period) + step + BILLING_PERIODS.length) % BILLING_PERIODS.length];
    setPeriod(next);
    periodButtons.current[next]?.focus();
  };

  const isProBanned = subscription?.plan === 'admin_revoked';
  const isAdminGrant = subscription?.plan === 'admin_grant';
  // Owner, 2026-12-08: a subscription left behind (not renewing, no paid time) sells like none, card and QR again,
  // instead of จัดการการสมัครสมาชิก opening Stripe's Reactivate plan page (shared/leftBehindSubscription.ts).
  const hasOpenManagedSubscription = Boolean(
    subscription?.hasSubscription
    && !['canceled', 'incomplete_expired'].includes(subscription.stripeStatus ?? '')
    && !leftBehindSubscription({ paid: isPaidActive, stripeStatus: subscription.stripeStatus, cancelAtPeriodEnd: subscription.cancelAtPeriodEnd }),
  );
  const hasTerminalManagedSubscription = Boolean(
    subscription?.hasSubscription
    && ['canceled', 'incomplete_expired'].includes(subscription.stripeStatus ?? ''),
  );
  const hasPreservedPaidAccess = Boolean(isPaidActive && !hasOpenManagedSubscription && !isAdminGrant);
  // The paid plan this account has now (an owner's grant is Pro); null without one.
  const memberTier: PaidTier | null = isPaidActive ? (isAdminGrant ? 'pro' : paidTierOfPlan(subscription?.plan)) : null;
  const plusSold = plusOnSale && Boolean(onSubscribePlus);
  // From LINE's Plus / Pro card (?tier=plus|pro, owner 2026-11-16): every plan is on the page now, so the one pressed is
  // brought into view.
  React.useEffect(() => {
    let asked: string | null = null;
    try { asked = new URLSearchParams(window.location.search).get('tier'); } catch { /* none */ }
    if (asked !== 'plus' && asked !== 'pro') return;
    const card = document.querySelector(`[data-testid="${asked}-card"]`);
    if (card && 'scrollIntoView' in card) (card as HTMLElement).scrollIntoView({ block: 'center', inline: 'center' });
  }, []);
  const day = (value: string | Date) => new Date(value).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  // The account's membership, when it has one; a Free account with nothing running shows none. The paid lines name Pro;
  // a Plus member reads the same lines with its own plan's name.
  const named = (text: string | null) => (text && memberTier === 'plus' ? text.replace(/\bPro\b/g, 'Plus') : text);
  const statusText = named(isGuestPreview
    ? t('plans.guestPreviewStatus')
    : isAdminGrant
    ? t('plans.statusAdminGrant')
    : isPaidActive && hasTerminalManagedSubscription && subscription?.currentPeriodEnd
    ? t('plans.statusCanceledPaidThrough', { date: day(subscription.currentPeriodEnd) })
    : isPaidActive && hasOpenManagedSubscription && subscription?.cancelAtPeriodEnd && subscription.currentPeriodEnd
    ? t('plans.statusCancelAt', { date: day(subscription.currentPeriodEnd) })
    : isPaidActive && hasOpenManagedSubscription && subscription?.currentPeriodEnd
    ? t('plans.statusActive', { date: day(subscription.currentPeriodEnd) })
    : isPaidActive && subscription?.currentPeriodEnd
    ? t('plans.statusLegacy', { date: day(subscription.currentPeriodEnd) })
    : hasOpenManagedSubscription
    ? t('plans.statusManageRequired')
    : isInFreeTrial && trialEndsAt
    ? t('plans.statusTrial', { date: day(trialEndsAt) })
    : null);
  const statusChip = isGuestPreview ? t('plans.guestPreviewBadge') : memberTier === 'plus' ? 'Plus' : isPaidActive ? 'Pro' : isInFreeTrial ? t('plans.freeTrialBadge') : t('plans.currentPlan');
  const canBuy = !isAdminGrant && !hasPreservedPaidAccess;

  const qrButton = 'plan-press inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E65F2B] bg-brand-white px-4 py-2.5 text-[13px] font-semibold text-[#A84319] transition-colors hover:bg-[#FFF1E8] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-transparent dark:text-[#FFA473] dark:hover:bg-[#E65F2B]/10';
  const primary = `${uiPrimaryButton} plan-press w-full`;

  const actionsOf = (option: BillingPeriod, tier: PaidTier) => {
    if (isProBanned) return <p role="status" className="rounded-xl border border-red-300/30 p-3 text-sm text-red-600 dark:text-red-300">{t('plans.proBanned')}</p>;
    // A member looking at the other plan: Pro already has all of Plus; Plus moves to Pro once its paid month ends (the
    // database refuses a second plan while one is running).
    if (memberTier && memberTier !== tier) return <p role="status" className="pf-other-plan" data-testid="other-plan-note">{memberTier === 'pro'
      ? tr('แพ็กเกจ Pro ของคุณมีทุกอย่างใน Plus แล้ว')
      : tr('ตอนนี้ใช้ Plus อยู่ เปลี่ยนเป็น Pro ได้เมื่อรอบที่ชำระแล้วสิ้นสุด')}</p>;
    if (!canBuy) return <span className="rounded-full bg-emerald-500/10 px-3 py-2.5 text-center text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">{t('plans.currentPlan')}</span>;
    // These never charge anything: an existing subscription opens the Stripe portal, a guest signs up.
    if (hasOpenManagedSubscription) return <div className="space-y-3">
      <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{billingBusy ? t('plans.loadingCta') : t('plans.renewCta')}</button>
      {subscription?.customCardSubscription && !subscription.cancelAtPeriodEnd && onStopAutoRenewal && <button type="button" onClick={onStopAutoRenewal} disabled={billingBusy} className="w-full rounded-xl border border-brand-border p-3 text-sm text-brand-muted">{tr("ปิดการต่ออายุอัตโนมัติ")}</button>}
      {subscription?.customCardSubscription && subscription.cancelAtPeriodEnd && <p className="text-sm text-brand-muted">{tr("ปิดการต่ออายุแล้ว จะไม่ตัดเงินรอบถัดไป")}</p>}
      {/* Owner, 2026-12-08: someone who turned renewal off can subscribe again at once; nothing is charged until the paid period ends. */}
      {subscription?.customCardSubscription && subscription.cancelAtPeriodEnd && isPaidActive && onResumeAutoRenewal && <button type="button" onClick={onResumeAutoRenewal} disabled={billingBusy} className="w-full rounded-xl border border-brand-border p-3 text-sm text-brand-muted">{tr("เปิดการต่ออายุอีกครั้ง")}</button>}
    </div>;
    if (isGuestPreview) return <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{t('plans.guestCreateAccountCta')}</button>;
    if (tier === 'plus') {
      if (!checkoutReady || !plusSold || !PLUS_CHECKOUT_OPEN[option]) return <>
        <button type="button" disabled className="plan-cta-closed"><Clock3 className="h-4 w-4" strokeWidth={1.75} aria-hidden />{t('plans.periodOpensSoon')}</button>
        <p className="text-center text-[12px] leading-relaxed text-brand-muted" data-testid="checkout-not-open">{t('plans.checkoutNotOpen')}</p>
      </>;
      return <>
        <button type="button" disabled={billingBusy} onClick={() => onSubscribePlus?.('card', option)} className="pf-cta plan-press"><span aria-hidden="true" className="pf-cta-shine" /><span className="relative">{billingBusy ? t('plans.loadingCta') : option === 'month' ? tr('สมัคร Plus') : t('plans.periodSubscribeCta', { length: t(`plans.${option}SwitchLabel`) }).replace(/\bPro\b/, 'Plus')}</span></button>
        <button type="button" disabled={billingBusy} onClick={() => onSubscribePlus?.('promptpay', option)} className="pf-qr plan-press"><QrCode className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />{billingBusy ? t('plans.loadingCta') : tr('จ่ายครั้งเดียวด้วยพร้อมเพย์ QR')}</button>
      </>;
    }
    const open = checkoutReady && PRO_CHECKOUT_OPEN[option] && (option === 'month' || Boolean(onSubscribePeriod));
    // Never a payment button that would charge an amount other than the one shown.
    if (!open) return <>
      <button type="button" disabled className="plan-cta-closed"><Clock3 className="h-4 w-4" strokeWidth={1.75} aria-hidden />{t('plans.periodOpensSoon')}</button>
      <p className="text-center text-[12px] leading-relaxed text-brand-muted" data-testid="checkout-not-open">{t('plans.checkoutNotOpen')}</p>
    </>;
    const pay = (method: 'card' | 'promptpay') => option === 'month' ? (method === 'card' ? onUpgrade() : onPromptPay()) : onSubscribePeriod?.(option, method);
    // Design F (owner, 2026-10-29): "สมัคร Pro" alone, no price on the button and no amount line above it; the card and QR
    // dialogs still show the fee and the amount to pay before anything is charged. 3 months and a year (2026-12-04) name
    // their length on the same buttons.
    return <>
      <button type="button" disabled={billingBusy} onClick={() => pay('card')} className="pf-cta plan-press"><span aria-hidden="true" className="pf-cta-shine" /><span className="relative">{billingBusy ? t('plans.loadingCta') : option === 'month' ? tr('สมัคร Pro') : t('plans.periodSubscribeCta', { length: t(`plans.${option}SwitchLabel`) })}</span></button>
      <button type="button" disabled={billingBusy} onClick={() => pay('promptpay')} className="pf-qr plan-press"><QrCode className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />{billingBusy ? t('plans.loadingCta') : tr('จ่ายครั้งเดียวด้วยพร้อมเพย์ QR')}</button>
    </>;
  };

  const periodSwitch = BILLING_PERIODS.length > 1 && <div className="flex justify-center">
    <div role="radiogroup" aria-label={t('plans.periodSwitchLabel')} onKeyDown={onPeriodKey} data-testid="period-switch"
      className="plan-switch relative grid w-full max-w-[400px] grid-cols-3 gap-1 rounded-full p-1">
      {BILLING_PERIODS.map(option => {
        const active = option === period;
        return (
          <button key={option} type="button" role="radio" aria-checked={active} tabIndex={active ? 0 : -1}
            ref={node => { periodButtons.current[option] = node; }}
            onClick={() => setPeriod(option)} data-period-option={option}
            className={`relative flex min-h-10 items-center justify-center rounded-full px-2 text-[13.5px] font-semibold tracking-[0.01em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E65F2B] ${active ? 'text-brand-text' : 'text-brand-muted hover:text-brand-text'}`}>
            {active && <motion.span layoutId={reduceMotion ? undefined : 'period-pill'} aria-hidden="true" className="plan-switch-pill absolute inset-0 rounded-full" transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }} />}
            <span className="relative">{t(`plans.${option}SwitchLabel`)}</span>
            {option === 'year' && BILLING_PERIODS.length > 1 && <span className="plan-switch-best" data-testid="period-best" aria-hidden="true">{t('plans.bestValueBadge')}</span>}
          </button>
        );
      })}
    </div>
  </div>;

  // Design F (owner, 2026-10-28/29; phones too since 2026-10-29: "ทำบนมือถือด้วยเลย"): the hero line, then the price card
  // in the middle of the page as the one thing the eye lands on (price, a small ticking countdown, the buy buttons), then
  // what each plan gives. CI colours only; this page may use gradients and glow (DESIGN.md exception). Since 2026-11-15 a
  // Plus / Pro switch sits above the card, and the hero line counts from Plus (฿115 charged / 30 days = ฿3.83 a day).
  const showPlus = plusSold || memberTier === 'plus';
  const shownPeriodPro: BillingPeriod = period;
  const proPrice = proPriceDetails(shownPeriodPro);
  // Paying ahead (owner, 2026-12-04): each paid card shows the period's price, the average a month, and what it saves
  // against paying the monthly charge that many times (fee included on both sides: Pro 13% / 31%, Plus 15% / 32%).
  const plusPeriod: BillingPeriod = PLUS_CHECKOUT_OPEN[period] ? period : 'month';
  const deals = { plus: planPriceDetails('plus', plusPeriod)!, pro: planPriceDetails('pro', shownPeriodPro)! };
  const periodOf = (id: 'free' | PaidTier): BillingPeriod => (id === 'pro' ? shownPeriodPro : id === 'plus' ? plusPeriod : 'month');
  const dealLine = (id: 'free' | PaidTier) => {
    if (id === 'free') return null;
    const deal = deals[id];
    if (periodOf(id) === 'month') {
      if (id === 'pro' && proPrice.saving > 0) return tr('ประหยัด {0} ทุกเดือน', formatBaht(proPrice.saving));
      // On the month, each paid card still points at the year (owner, 2026-12-05: "อยากจะเชียร์อัพ 1 ปี").
      const year = (id === 'plus' ? PLUS_CHECKOUT_OPEN : PRO_CHECKOUT_OPEN).year ? planPriceDetails(id, 'year') : undefined;
      return year && year.saving > 0 ? <span className="pf-deal-part">{tr('1 ปี ประหยัด {0}', formatBaht(year.saving))}</span> : null;
    }
    // Short on purpose (owner, 2026-12-04: "ประหยัดไปเท่าไหร่ ข้อความสั้น ๆ พอ" so it never covers เลขากระรอก): the baht saved against paying each month.
    return deal.saving > 0 ? <span className="pf-deal-part">{t('plans.savingShort', { amount: formatBaht(deal.saving) })}</span> : null;
  };
  // The hero's last line: the biggest yearly saving among the plans shown, while a year is on sale.
  const yearHero = React.useMemo(() => {
    const years = (['plus', 'pro'] as const)
      .filter(tier => (tier === 'plus' ? showPlus && PLUS_CHECKOUT_OPEN.year : PRO_CHECKOUT_OPEN.year))
      .map(tier => planPriceDetails(tier, 'year'))
      .filter((deal): deal is NonNullable<typeof deal> => Boolean(deal && deal.saving > 0));
    if (!years.length) return null;
    return { saving: Math.max(...years.map(deal => deal.saving)) };
  }, [showPlus]);
  const [compareOpen, setCompareOpen] = React.useState(false);
  // Phones (owner, 2026-12-04, after another LINE assistant's plans page: "ปัดขวาได้ ... กดดูรายละเอียดด้านล่างได้ ... ยาวชัดเจน"):
  // the plans side by side to swipe, dots under them, each card's full list behind its own button.
  const swipeRef = React.useRef<HTMLDivElement | null>(null);
  const [shownCard, setShownCard] = React.useState(0);
  const [openDetails, setOpenDetails] = React.useState<Record<string, boolean>>({});
  // Every line a plan gives opens its example (owner, 2026-12-08, as on the landing's plan cards); "ทุกอย่างใน … และ" has none.
  const [peek, setPeek] = React.useState<{ tier: 'free' | PaidTier; index: number } | null>(null);
  const closePeek = React.useCallback(() => setPeek(null), []);
  const movePeek = React.useCallback((index: number) => setPeek(current => (current ? { ...current, index } : current)), []);
  /** The example a card line opens: a paid plan's first line is "ทุกอย่างใน … และ" (none); the rest follow shared/planPitch.ts. */
  const exampleOf = (tier: 'free' | PaidTier, line: number) => (tier === 'free' ? line : line - 1);
  const peekButton = (tier: 'free' | PaidTier, line: number, inner: React.ReactNode, className: string) => {
    const example = exampleOf(tier, line);
    if (example < 0) return inner;
    return (
      <button type="button" className={className} aria-haspopup="dialog" data-peek={`${tier}-${example}`} onClick={() => setPeek({ tier, index: example })}>
        {inner}<span className="pf-see"><span className="sr-only">{tr('ดูตัวอย่าง')}</span><ChevronRight size={14} strokeWidth={2.6} aria-hidden /></span>
      </button>
    );
  };
  const openPro = checkoutReady && PRO_CHECKOUT_OPEN[period] && (period === 'month' || Boolean(onSubscribePeriod));
  const openPlus = checkoutReady && plusSold;
  const currentTier: 'free' | PaidTier | null = memberTier ?? (isInFreeTrial || isGuestPreview ? null : 'free');
  const free = PLAN_LIMITS.free; const plus = PLAN_LIMITS.plus; const pro = PLAN_LIMITS.pro;
  const tierCards: { id: 'free' | PaidTier; name: string; lead: string; price: number; was?: string; current: boolean; lines: string[] }[] = [
    // What each plan gives, told as a sale (owner, 2026-12-05), from shared/planPitch.ts so LINE says the same.
    { id: 'free', name: 'Free', lead: tr(PLAN_PITCH.free.lead), price: 0, current: currentTier === 'free', lines: pitchLines('free') },
    { id: 'plus', name: 'Plus', lead: tr(PLAN_PITCH.plus.lead), price: deals.plus.price, current: currentTier === 'plus', lines: pitchLines('plus') },
    { id: 'pro', name: 'Pro', lead: tr(PLAN_PITCH.pro.lead), price: deals.pro.price, was: shownPeriodPro === 'month' && proPrice.saving > 0 ? formatBaht(proPrice.regular) : undefined, current: currentTier === 'pro', lines: pitchLines('pro') },
  ];
  // Plus is shown while it is on sale (or is the member's plan), as before. Phones put Pro first: the plan most read about
  // lands under the thumb.
  if (!showPlus) tierCards.splice(1, 1);
  if (phone) tierCards.reverse();
  return (
    <div data-real-money className={`page-content pf-page mx-auto max-w-5xl ${phone ? 'is-phone pb-16' : 'pb-12'}`}>
      {/* Phones name the page on the app's terracotta header (this one stays hidden there); wider screens read it here. */}
      {phone ? <PageHeader page="plans" title={isPaidActive ? t('nav.plansMember') : undefined} />
        : <h1 className="sr-only">{isPaidActive ? t('nav.plansMember') : t('nav.plans')}</h1>}
      <section className="pf-hero" aria-labelledby="pf-title">
        <span aria-hidden="true" className="pf-deco is-1" />
        <span aria-hidden="true" className="pf-deco is-2" />
        <span aria-hidden="true" className="pf-deco is-3" />
        {/* Owner, 2026-12-05: a money assistant, not "ยิ่งจ่ายยาว ยิ่งคุ้ม"; the first figure is the small one (a day of the
            cheapest month), and the year's saving follows in plain words. */}
        <h2 id="pf-title" className="pf-title">{tr('ผู้ช่วยการเงินส่วนตัว')}<br /><span className="pf-title-grad">{tr('ดูแลเงินให้คุณทุกวัน')}</span></h2>
        <p className="pf-sub"><b>{showPlus ? tr('เริ่มต้นวันละไม่ถึง 4 บาท') : tr('วันละไม่ถึง 6 บาท')}</b><span className="pf-coffee"><Coffee className="h-[17px] w-[17px]" strokeWidth={2} aria-hidden />{tr('ถูกกว่ากาแฟแก้วเดียว')}</span><span>{yearHero ? tr('จ่ายรายปี ประหยัดสูงสุด {0}', formatBaht(yearHero.saving)) : tr('ก็มีผู้ช่วยดูแลเรื่องเงินให้คุณ')}</span></p>
        {periodSwitch && <div className="mt-5 w-full">{periodSwitch}</div>}
      </section>
      {/* Three plans side by side, each told in three or four lines (owner, 2026-12-03: "ดูน้อยกว่านี้ ... มีปุ่มกด"), the way
          chat apps sell their plans: Plus and Pro start with "ทุกอย่างใน … และ", and the full table waits behind a button.
          Never tokens: bills, documents, space and Excel files (shared/plans.ts). Phones stack the cards, Pro first. */}
      {phone ? (
        <section className="pf-swipe" aria-label={tr('แพ็กเกจ')} data-testid="plan-tiers">
          <div className="pf-swipe-track" ref={swipeRef} onScroll={event => {
            const track = event.currentTarget;
            const first = track.firstElementChild as HTMLElement | null;
            if (!first) return;
            const step = first.offsetWidth + 12;
            const index = Math.max(0, Math.min(tierCards.length - 1, Math.round(track.scrollLeft / step)));
            if (index !== shownCard) setShownCard(index);
          }}>
            {tierCards.map(card => {
              const key = PHONE_KEY[card.id];
              // The headline line has its own row, then the next two with a tick (owner, 2026-12-05: say what it gives); one card
              // still fits one phone screen (2026-12-04), the rest is behind the card's details button.
              // Owner, 2026-12-13: every card also says its LINE reminders (Free 5, Plus 20, Pro no limit), so the second tick is
              // the reminder line, the last of each plan's lines.
              const alarm = card.lines[card.lines.length - 1];
              const checks = [...card.lines.filter((line, index) => !(index === 0 && card.id !== 'free') && line !== tr(key.title) && line !== alarm).slice(0, 1), alarm];
              return (
                <article key={card.id} className={`pf-tier pf-pcard${card.id === 'pro' ? ' is-pro' : ''}${card.current ? ' is-current' : ''}`} data-testid={`${card.id}-card`} data-tier={card.id} data-period={periodOf(card.id)}>
                  {/* Owner, 2026-12-04 round 2: "พอดีจอ ... เกรเดียนได้ ... ดูมีมูลค่า ไฮโซ เจนซี", details behind a button. One phone screen
                      per card: a gradient hero with name and price beside เลขากระรอก in the plan's outfit (never redrawn), three
                      short points, the buttons, then the full list in a sheet. */}
                  <div className="pf-pcard-hero" data-testid={card.id === 'free' ? 'free-price' : card.id === 'plus' ? 'plus-price' : 'pro-price'}>
                    <span aria-hidden="true" className="pf-pcard-glow" />
                    <div className="pf-pcard-head">
                      <span className={`pf-pcard-ribbon is-${card.id}`}>{card.id === 'pro' ? tr('แนะนำ') : card.id === 'plus' ? tr('ยอดนิยม') : tr('เริ่มต้น')}</span>
                      <h3 className="pf-pcard-name" id={card.id === 'pro' ? 'pro-plan-title' : undefined}>{card.name}</h3>
                      <p className="pf-pcard-for">{card.lead}</p>
                      <div className="pf-pcard-pricebox">
                        <p className="pf-pcard-price">
                          <span className="plan-figure pf-pcard-figure">{card.id === 'free' ? tr('ฟรี') : <><span className="pf-currency">{tr('฿')}</span>{card.price.toLocaleString('en-US')}</>}</span>
                          {card.id !== 'free' && <span className="plan-per">{t(`plans.${periodOf(card.id)}PerShort`)}</span>}
                        </p>
                        {(card.was || dealLine(card.id)) && (
                          <p className="pf-pcard-deal" data-testid={`${card.id}-deal`}>
                            {card.was && <s className="plan-was"><span className="sr-only">{t('plans.regularPrice')} </span>{card.was}</s>}
                            {dealLine(card.id) && <span className="pf-pcard-save">{dealLine(card.id)}</span>}
                          </p>
                        )}
                      </div>
                    </div>
                    <img className={`pf-pcard-char is-${card.id}`} src={`/plans/outfit-${card.id}-v1.png`} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                    {card.id === 'pro' && period === 'month' && promoRunning && canBuy && !memberTier && !isProBanned && !hasOpenManagedSubscription && <PromoCountdownChips className="pf-pcard-count" />}
                  </div>
                  {card.current && card.id !== 'pro' && billUsage && billUsage.limit !== null && (
                    <p className="pf-usage" data-testid="bill-usage">{tr('เดือนนี้ใช้ไป {0} จาก {1} ใบ', Math.min(billUsage.used, billUsage.limit), billUsage.limit)}</p>
                  )}
                  {statusText && card.current && card.id !== 'free' && (
                    <p className="plan-status pf-status" data-testid="plan-status">
                      <span className={`pf-status-chip ${isPaidActive ? 'is-pro' : ''}`}>{statusChip}</span>
                      <span className="min-w-0">{statusText}</span>
                    </p>
                  )}
                  <ul className="pf-pcard-checks">
                    <li className="is-key">{peekButton(card.id, card.lines.indexOf(tr(key.title)), <><span className="pf-pcard-key-icon" aria-hidden="true"><key.icon size={15} strokeWidth={2.3} /></span><span className="pf-pcard-line">{tr(key.title)}</span></>, 'pf-peek')}</li>
                    {checks.map(line => <li key={line}>{peekButton(card.id, card.lines.indexOf(line), <><span className="pf-pcard-tick" aria-hidden="true"><Check size={13} strokeWidth={3} /></span><span className="pf-pcard-line">{line}</span></>, 'pf-peek')}</li>)}
                  </ul>
                  <div className="pf-actions" data-testid={`${card.id}-actions`}>
                    {card.id === 'free'
                      ? <span className="pf-tier-now">{card.current ? tr('แพ็กเกจที่ใช้อยู่') : tr('ใช้ฟรีตลอด')}</span>
                      : actionsOf(periodOf(card.id), card.id)}
                  </div>
                  <button type="button" className="pf-pcard-more" aria-haspopup="dialog" data-testid={`${card.id}-more`}
                    onClick={() => setOpenDetails({ [card.id]: true })}>
                    {tr('ดูรายละเอียดเพิ่มเติม')}<ChevronRight size={16} strokeWidth={2.4} aria-hidden />
                  </button>
                </article>
              );
            })}
          </div>
          {tierCards.filter(card => openDetails[card.id]).map(card => (
            <MobileSheet key={card.id} title={tr('แพ็กเกจ {0} ได้อะไรบ้าง', card.name)} onClose={() => setOpenDetails({})}>
              <div className={`pf-sheet is-${card.id}`}>
                {/* Each line with its example here too (owner, 2026-12-08: "ทำให้ดูรายละเอียดเพิ่มเติมมีตัวอย่างด้วย"); the example window
                    opens over the sheet and closes back to it. The full table follows. */}
                <p className="pf-sheet-label">{tr('กดแต่ละข้อเพื่อดูตัวอย่าง')}</p>
                <ul className="pf-sheet-lines" data-testid={`${card.id}-examples`}>
                  {card.lines.map((line, index) => {
                    const Icon = TIER_ICONS[card.id][index] ?? Check;
                    return (
                      <li key={line} className={index === 0 && card.id !== 'free' ? 'is-lead' : undefined}>
                        {peekButton(card.id, index, <><span className="pf-tier-icon" aria-hidden="true"><Icon size={16} strokeWidth={2.2} /></span><span className="pf-peek-text">{line}</span></>, 'pf-peek')}
                      </li>
                    );
                  })}
                </ul>
                <p className="pf-sheet-label">{tr('เทียบทุกข้อ')}</p>
                <dl className="pf-pcard-all" data-testid={`${card.id}-details`}>
                  {compareRows().map(row => {
                    const value = row.cells[PLAN_INDEX[card.id]];
                    return (
                      <div key={row.label} className={value === false ? 'is-off' : undefined}>
                        <dt>{row.label}</dt>
                        <dd>{value === true ? <><Check size={16} strokeWidth={2.6} aria-hidden /><span className="sr-only">{tr('มี')}</span></> : value === false ? <><Minus size={15} strokeWidth={2.2} aria-hidden /><span className="sr-only">{tr('ไม่มี')}</span></> : value}</dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </MobileSheet>
          ))}
          {tierCards.length > 1 && (
            <div className="pf-dots" role="group" aria-label={tr('เลือกแพ็กเกจ')}>
              {tierCards.map((card, index) => (
                <button key={card.id} type="button" className={index === shownCard ? 'is-on' : undefined} aria-label={card.name} aria-current={index === shownCard ? 'true' : undefined}
                  onClick={() => {
                    const target = swipeRef.current?.children[index] as HTMLElement | undefined;
                    target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
                    setShownCard(index);
                  }} />
              ))}
            </div>
          )}
        </section>
      ) : (
      <section className="pf-tiers" aria-label={tr('แพ็กเกจ')} data-testid="plan-tiers">
        {tierCards.map(card => (
          <article key={card.id} className={`pf-tier${card.id === 'pro' ? ' is-pro' : ''}${card.current ? ' is-current' : ''}`} data-testid={`${card.id}-card`} data-tier={card.id} data-period={periodOf(card.id)}>
            {/* เลขากระรอก in each plan's own outfit, inside the card as a sticker (owner, 2026-12-03: "แต่ละตัวต้องมีคาแรคเตอร์ ...
                อยู่ในการ์ดเลย", then "ดูเจนซีมากกว่านี้ ... เข้าถึง"): the official plan outfits cut out (scripts/line-plan-outfits,
                never redrawn), floating a little. */}
            {/* Owner, 2026-12-04 (after the phone cards went live: "ในคอมไม่เห็นเปลี่ยนเลย"): the same premium look for
                computers and iPads, laid out for three cards side by side: each plan's gradient hero on top. */}
            <div className="pf-tier-hero">
            <span aria-hidden="true" className="pf-tier-glow" />
            <img className={`pf-tier-char is-${card.id}`} src={`/plans/outfit-${card.id}-v1.png`} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
            <div className="pf-tier-top">
              <span className="pf-tier-for">{card.lead}</span>
              <span className={`pf-tier-badge is-${card.id}`}>{card.id === 'pro' ? tr('แนะนำ') : card.id === 'plus' ? tr('ยอดนิยม') : tr('เริ่มต้น')}</span>
            </div>
            <h3 className="pf-tier-name" id={card.id === 'pro' ? 'pro-plan-title' : undefined}>{card.name}</h3>
            <div className="pf-tier-pricebox" data-testid={card.id === 'free' ? 'free-price' : card.id === 'plus' ? 'plus-price' : 'pro-price'}>
              <p className="pf-tier-price pf-price-row">
                <span className="plan-figure pf-tier-figure"><span className="pf-currency">{tr('฿')}</span>{card.price.toLocaleString('en-US')}</span>
                {card.id !== 'free' && <span className="plan-per">{t(`plans.${periodOf(card.id)}PerShort`)}</span>}
              </p>
              {/* The struck price and the saving under the price, as on the phone cards (owner: "เหมือนในโทรศัพท์เลย"). */}
              {(card.was || dealLine(card.id)) && (
                <div className="pf-tier-deal" data-testid={`${card.id}-deal`}>
                  {card.was && <s className="plan-was"><span className="sr-only">{t('plans.regularPrice')} </span>{card.was}</s>}
                  {dealLine(card.id) && <span className="pf-save">{dealLine(card.id)}</span>}
                </div>
              )}
              {card.id === 'pro' && period === 'month' && promoRunning && canBuy && !memberTier && !isProBanned && !hasOpenManagedSubscription && <PromoCountdownChips className="mt-3" />}
            </div>
            </div>
            <ul className="pf-tier-list">
              {/* Each line its own picture instead of a tick (owner, 2026-12-03: "เปลี่ยนติ๊กถูกให้มันเป็นไอคอน"). */}
              {card.lines.map((line, index) => {
                const Icon = TIER_ICONS[card.id][index] ?? Check;
                return (
                  <li key={line} className={index === 0 && card.id !== 'free' ? 'is-lead' : undefined}>
                    {peekButton(card.id, index, <><span className="pf-tier-icon" aria-hidden="true"><Icon size={16} strokeWidth={2.2} /></span><span className="pf-peek-text">{line}</span></>, 'pf-peek')}
                  </li>
                );
              })}
            </ul>
            {/* How many bills this month's plan has taken so far (owner, 2026-12-04), on the plan in use; not on Pro. */}
            {card.current && card.id !== 'pro' && billUsage && billUsage.limit !== null && (
              <p className="pf-usage" data-testid="bill-usage">{tr('เดือนนี้ใช้ไป {0} จาก {1} ใบ', Math.min(billUsage.used, billUsage.limit), billUsage.limit)}</p>
            )}
            {statusText && card.current && card.id !== 'free' && (
              <p className="plan-status pf-status" data-testid="plan-status">
                <span className={`pf-status-chip ${isPaidActive ? 'is-pro' : ''}`}>{statusChip}</span>
                <span className="min-w-0">{statusText}</span>
              </p>
            )}
            <div className="pf-actions" data-testid={`${card.id}-actions`}>
              {card.id === 'free'
                ? <span className="pf-tier-now">{card.current ? tr('แพ็กเกจที่ใช้อยู่') : tr('ใช้ฟรีตลอด')}</span>
                : actionsOf(periodOf(card.id), card.id)}
            </div>
          </article>
        ))}
      </section>
      )}
      {canBuy && !memberTier && !isProBanned && !isGuestPreview && !hasOpenManagedSubscription && (openPro || openPlus) && <p className="pf-terms pf-terms-wide">{tr('บัตร ต่ออายุอัตโนมัติเมื่อติ๊กยินยอม ปิดได้ทุกเมื่อ')} · {tr('พร้อมเพย์ จ่ายครั้งเดียว ไม่ต่ออายุเอง')}</p>}
      {!phone && <div className="pf-compare-toggle">
        <button type="button" className="pf-compare-btn" aria-expanded={compareOpen} aria-controls="pf-compare-body" onClick={() => setCompareOpen(open => !open)} data-testid="compare-toggle">
          {compareOpen ? tr('ซ่อนตารางเปรียบเทียบ') : tr('เปรียบเทียบทั้งหมด')}<ChevronDown size={16} strokeWidth={2.2} aria-hidden className={compareOpen ? 'is-open' : undefined} />
        </button>
      </div>}
      {(compareOpen || phone) && <div id="pf-compare-body"><PlanCompare phone={phone} current={memberTier ?? (isInFreeTrial || isGuestPreview ? null : 'free')} chosen={memberTier ?? 'pro'}
        proPrice={proPriceDetails('month').price} /></div>}
      {peek && (
        <React.Suspense fallback={null}>
          <PlanFeaturePeek tier={peek.tier} index={peek.index} onMove={movePeek} onClose={closePeek}
            {...(peek.tier !== 'free' && peek.tier !== currentTier && tierCards.some(card => card.id === peek.tier) ? {
              ctaLabel: tr('เลือกแพ็กเกจ {0}', peek.tier === 'pro' ? 'Pro' : 'Plus'),
              // back to that plan's own buttons (period, card or QR are chosen there)
              onCta: () => { const tier = peek.tier; setPeek(null); requestAnimationFrame(() => { const actions = document.querySelector<HTMLElement>(`[data-testid="${tier}-actions"]`); actions?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center', inline: 'center' }); actions?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }); },
            } : {})} />
        </React.Suspense>
      )}
    </div>
  );
};

/** The one thing each plan is bought for, in a box on the phone card (owner, 2026-12-04). */
/** A plan's lines on its card: "ทุกอย่างใน … และ" first for a paid plan, then what it gives (shared/planPitch.ts). */
const pitchLines = (tier: 'free' | PaidTier): string[] => {
  const pitch = PLAN_PITCH[tier];
  return [...(pitch.from ? [tr(pitch.from)] : []), ...pitch.lines.map(line => tr(line.text, ...line.args))];
};

const PHONE_KEY: Record<'free' | PaidTier, { icon: React.ComponentType<{ size?: number; strokeWidth?: number }>; title: string; note: string }> = {
  free: { icon: MessageCircle, title: PLAN_PITCH.free.lines[0].text, note: 'ในแอปและ LINE ไม่ต้องผูกบัตร' },
  plus: { icon: Palette, title: PLAN_PITCH.plus.lines[0].text, note: 'เตือนวันรับเงินและวันส่งงานทุกเช้าใน LINE' },
  pro: { icon: Infinity, title: PLAN_PITCH.pro.lines[0].text, note: 'ทุกอย่างใน Plus พร้อมผู้ช่วยภาษีและรายงานแยกช่วงเวลา' },
};

/** The picture beside each line of a plan card, in the order of its lines (PlansTab tierCards). */
const TIER_ICONS: Record<'free' | PaidTier, React.ComponentType<{ size?: number; strokeWidth?: number }>[]> = {
  free: [MessageCircle, NotebookPen, Receipt, FileText, AlarmClock],
  // "ทุกอย่างใน … และ" is a stack of what the plan below gives (owner, 2026-12-04: the star looked like an AI icon).
  plus: [Layers, Palette, BellRing, Send, Receipt, AlarmClock],
  pro: [Layers, Infinity, Calculator, BarChart3, FileSpreadsheet, FolderOpen, AlarmClock],
};

type CompareCell = string | boolean;
type CompareRow = { label: string; note?: string; cells: [CompareCell, CompareCell, CompareCell] };
const PLAN_INDEX = { free: 0, plus: 1, pro: 2 } as const;
/** Every line of the comparison in the customer's words, every figure from shared/plans.ts (owner, 2026-12-03: never tokens). */
function compareRows(): CompareRow[] {
  const unlimited = tr('ไม่จำกัด');
  const [free, plus, pro] = [PLAN_LIMITS.free, PLAN_LIMITS.plus, PLAN_LIMITS.pro];
  const count = (value: number | null, unit: 'ใบ' | 'ฉบับ' | 'ไฟล์' | 'ครั้ง'): CompareCell => (value === null ? unlimited
    : unit === 'ใบ' ? tr('{0} ใบ', value) : unit === 'ฉบับ' ? tr('{0} ฉบับ', value) : unit === 'ครั้ง' ? tr('{0} ครั้ง', value) : tr('{0} ไฟล์', value));
  // Each row in the customer's words, every figure from shared/plans.ts (owner, 2026-12-03: never tokens).
  return [
    { label: tr('จดงาน รายรับ รายจ่าย'), note: tr('พิมพ์บอกเลขา หรือกรอกฟอร์ม ในแอปและ LINE'), cells: [unlimited, unlimited, unlimited] },
    { label: tr('ถามเลขาเรื่องการใช้งานและสรุปเงิน'), cells: [true, true, true] },
    { label: tr('ส่งบิลหรือสลิปให้เลขาอ่านและเก็บ'), note: tr('ต่อเดือน รูปหรือ PDF (PDF นับหน้าละ 1 ใบ)'), cells: [count(free.billReadsPerMonth, 'ใบ'), count(plus.billReadsPerMonth, 'ใบ'), count(pro.billReadsPerMonth, 'ใบ')] },
    { label: tr('ออกเอกสาร'), note: tr('ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ต่อเดือน'), cells: [count(free.documentsPerMonth, 'ฉบับ'), count(plus.documentsPerMonth, 'ฉบับ'), count(pro.documentsPerMonth, 'ฉบับ')] },
    { label: tr('สีและโลโก้แบรนด์บนเอกสาร'), cells: [free.brandDocuments, plus.brandDocuments, pro.brandDocuments] },
    { label: tr('เอกสารไม่มีข้อความเครดิตของแอป'), cells: [false, true, true] },
    { label: tr('คลังเอกสาร'), note: tr('พื้นที่เก็บไฟล์ ไฟล์ละไม่เกิน 10 MB'), cells: [spaceLabel(free.vaultBytes), spaceLabel(plus.vaultBytes), spaceLabel(pro.vaultBytes)] },
    { label: tr('ย้ายบัญชีเก่าจากไฟล์ Excel เข้าแอป'), note: tr('เลขาอ่านไฟล์ให้ ต่อเดือน'), cells: [count(free.excelImportsPerMonth, 'ไฟล์'), count(plus.excelImportsPerMonth, 'ไฟล์'), count(pro.excelImportsPerMonth, 'ไฟล์')] },
    { label: tr('เชื่อม Google Sheets'), cells: [free.sheets, plus.sheets, pro.sheets] },
    { label: tr('เตือนวันรับเงินและวันส่งงานทุกเช้า'), cells: [free.dailyReminders, plus.dailyReminders, pro.dailyReminders] },
    // Owner, 2026-12-11: "ฟรีเตือนได้แค่ 5 ครั้ง ... โปรเตือนได้ไม่จำกัด ... พลัสเตือนได้ 20 ครั้ง".
    { label: tr('ตั้งเตือนใน LINE ตามเวลาที่เลือก'), note: tr('ต่อเดือน เตือนส่งงาน ลูกค้าชำระเงิน หรือเรื่องอื่น'), cells: [count(free.timedRemindersPerMonth, 'ครั้ง'), count(plus.timedRemindersPerMonth, 'ครั้ง'), count(pro.timedRemindersPerMonth, 'ครั้ง')] },
    { label: tr('สรุปรายเดือน และตามใบ 50 ทวิ'), cells: [free.proReminders, plus.proReminders, pro.proReminders] },
    // Shown only while a plan has it (Pro since 2026-12-06, shared/plans.ts).
    ...(free.taxReminder || plus.taxReminder || pro.taxReminder ? [{ label: tr('เตือนช่วงยื่นภาษี'), cells: [free.taxReminder, plus.taxReminder, pro.taxReminder] } as CompareRow] : []),
    { label: tr('หน้าภาษี'), cells: [free.taxPage, plus.taxPage, pro.taxPage] },
    { label: tr('รายงานแยกช่วงเวลา'), cells: [free.proPages, plus.proPages, pro.proPages] },
  ];
}

/**
 * Free, Plus and Pro side by side (owner, 2026-11-15), every figure from shared/plans.ts. Computers and iPads read one
 * table with a column per plan; phones read the same rows with the three values under each line, so nothing is squeezed.
 */
function PlanCompare({ phone, current, chosen, proPrice }: {
  phone: boolean; current: 'free' | PaidTier | null; chosen: PaidTier; proPrice: number;
}) {
  const rows = compareRows();
  const plans = [
    { id: 'free' as const, name: 'Free', price: formatBaht(0) },
    { id: 'plus' as const, name: 'Plus', price: formatBaht(PLUS_PRICE.price) },
    { id: 'pro' as const, name: 'Pro', price: formatBaht(proPrice) },
  ];
  const cell = (value: CompareCell, plan: string) => value === true
    ? <><Check className="pf-cmp-yes" size={16} strokeWidth={2.6} aria-hidden /><span className="sr-only">{tr('มีใน {0}', plan)}</span></>
    : value === false
    ? <><Minus className="pf-cmp-no" size={15} strokeWidth={2.2} aria-hidden /><span className="sr-only">{tr('ไม่มีใน {0}', plan)}</span></>
    : <span className="pf-cmp-val">{value}</span>;
  const mark = (id: 'free' | PaidTier) => `${id === chosen ? ' is-chosen' : ''}${id === current ? ' is-current' : ''}`;
  return (
    <section className="pf-compare" aria-labelledby="pf-compare-title" data-testid="plan-compare">
      <div className="pf-features-head">
        <h2 id="pf-compare-title">{tr('เทียบแพ็กเกจ')}</h2>
        <p>{tr('ราคาต่อเดือน ยังไม่รวมค่าธรรมเนียมชำระเงิน')}</p>
      </div>
      {(
        <div className={`pf-cmp-wrap${phone ? ' is-phone' : ''}`}>
          <table className="pf-cmp-table">
            <thead>
              <tr>
                <th scope="col" className="pf-cmp-corner"><span className="sr-only">{tr('สิ่งที่ได้')}</span></th>
                {plans.map(plan => <th key={plan.id} scope="col" className={`pf-cmp-plan${mark(plan.id)}`}>
                  {/* เลขากระรอก in the plan's outfit on top of its column (owner, 2026-12-04). */}
                  <img className="pf-cmp-char" src={`/plans/outfit-${plan.id}-v1.png`} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                  <b>{plan.name}</b><small>{phone ? plan.price : tr('{0} / เดือน', plan.price)}</small>
                  {plan.id === current && <i className="pf-cmp-now">{phone ? tr('ใช้อยู่') : tr('แพ็กเกจปัจจุบัน')}</i>}
                </th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.label}>
                  <th scope="row">{row.label}{row.note && <small className="pf-cmp-note">{row.note}</small>}</th>
                  {row.cells.map((value, index) => <td key={plans[index].id} className={`pf-cmp-cell${mark(plans[index].id)}`}>{cell(value, plans[index].name)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
