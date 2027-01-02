import { uiPrimaryButton } from '../../components/ui/uiStyles';
import PageHeader from '../../components/ui/PageHeader';
import React from 'react';
import { useReducedMotion } from 'motion/react';
import { AlarmClock, BarChart3, BellRing, Calculator, Check, ChevronDown, ChevronRight, Clock3, CreditCard, FileSpreadsheet, FileText, FolderOpen, KanbanSquare, Layers, MessageCircle, Minus, NotebookPen, QrCode, Receipt } from 'lucide-react';
import './plans.css';
import { dateLocale } from '../../utils';
import { useLanguage } from '../../i18n/LanguageContext';
import { PRO_CHECKOUT_OPEN, PRO_MONTH_FLAT, formatBaht, proPriceDetails } from '../../../../shared/proPricing';
import { paidTierOfPlan, type PaidTier } from '../../../../shared/plans';
import { PLAN_COMPARE, PLAN_PITCH, SOLD_PLANS, type CompareValue, type SoldPlan } from '../../../../shared/planPitch';
import { leftBehindSubscription } from '../../../../shared/leftBehindSubscription';
import { exampleOfLine } from './planExamples';
import { MobileSheet } from '../mobile/MobileHome';
import { keep } from '../marketing/v7/keep';

import { tr } from '../../i18n/tr';
// The example window for a plan line, loaded on the first press (it carries the landing's example pictures).
const PlanFeaturePeek = React.lazy(() => import('./PlanFeaturePeek'));
// Owner, 2027-01-03 (shared/salesSystem.ts): the website is free and Pro, ฿169 a month, is the one thing sold, with LINE and
// เลขา. Two cards side by side; the free one says what it leaves out. Pro is paid by scanning a QR with no card at all (the first
// button), or by card. Every line comes from shared/planPitch.ts, as in LINE and on the landing.

interface PlansTabProps {
  /** Phones: the cards side by side to swipe, one phone screen each, under the app's own header. */
  phone?: boolean;
  isGuestPreview: boolean;
  isPaidActive: boolean;
  isInFreeTrial: boolean;
  trialEndsAt: Date | null;
  /** A free account from before 3 Jan 2570: it keeps LINE and เลขา (shared/salesSystem.ts keepsLine). */
  keepsLine?: boolean;
  /** What a month of Pro is charged now, in baht, from the server (backend/src/services/proMonthPrice.ts). */
  proMonth: number;
  /** This month's bills and slips read by เลขา (GET /api/assistant?bills=1); limit null on Pro. */
  billUsage?: { used: number; limit: number | null } | null;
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
  /** Pro by card (also: the subscription's own page, and sign-up for a guest). */
  onUpgrade: () => void;
  onPromptPay: () => void;
  onStopAutoRenewal?: () => void;
  onResumeAutoRenewal?: () => void;
  billingBusy: boolean;
  checkoutReady?: boolean;
}

type Icon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
/** The picture beside each line of a plan card, in the order of its lines ("ทุกอย่างใน … และ" first on Pro). */
const LINE_ICONS: Record<SoldPlan, Icon[]> = {
  free: [KanbanSquare, NotebookPen, FileSpreadsheet, FileText, BellRing, FolderOpen],
  pro: [Layers, MessageCircle, AlarmClock, Receipt, FileText, BarChart3, Calculator, FolderOpen],
};
/** The drawn outfits of เลขากระรอก (never redrawn): free wears its everyday one, Pro the suit. */
const OUTFIT: Record<SoldPlan, string> = { free: '/plans/outfit-free-v1.png', pro: '/plans/outfit-pro-v1.png' };
/** The lines a phone card shows before its details button: the first in bold, then one or two. */
const PHONE_LINES: Record<SoldPlan, number[]> = { free: [0, 2], pro: [1, 2, 3] };

/** A plan's lines on its card: "ทุกอย่างใน … และ" first on Pro, then what it gives. */
const pitchLines = (plan: SoldPlan): string[] => {
  const pitch = PLAN_PITCH[plan];
  return [...(pitch.from ? [tr(pitch.from)] : []), ...pitch.lines.map(line => tr(line.text, ...line.args))];
};
const withoutLines = (plan: SoldPlan): string[] => (PLAN_PITCH[plan].without ?? []).map(line => tr(line.text, ...line.args));
/** The example a card line opens; "ทุกอย่างใน … และ" has none. */
const exampleAt = (plan: SoldPlan, line: number) => exampleOfLine(plan, PLAN_PITCH[plan].from ? line - 1 : line);
const planName = (plan: SoldPlan) => (plan === 'pro' ? 'Pro' : tr('ฟรี'));

export const PlansTab: React.FC<PlansTabProps> = ({
  phone = false, isGuestPreview, isPaidActive, isInFreeTrial, trialEndsAt, keepsLine = false, proMonth, billUsage = null, subscription,
  onUpgrade, onPromptPay, onStopAutoRenewal, onResumeAutoRenewal, billingBusy, checkoutReady = false,
}) => {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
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
  // The paid plan this account has now (an owner's grant is Pro); Plus is not sold any more, its members keep theirs.
  const memberTier: PaidTier | null = isPaidActive ? (isAdminGrant ? 'pro' : paidTierOfPlan(subscription?.plan)) : null;
  const canBuyPro = !isAdminGrant && !hasPreservedPaidAccess;
  // Without a plan: the free website is this account's plan now.
  const onFree = !isGuestPreview && !memberTier && !isInFreeTrial;
  const keeper = onFree && keepsLine;
  // From LINE's plan cards (?tier=free|pro): the one pressed is brought into view. Plus in an older card is Pro's card now.
  React.useEffect(() => {
    let asked: string | null = null;
    try { asked = new URLSearchParams(window.location.search).get('tier'); } catch { /* none */ }
    const plan = asked === 'plus' ? 'pro' : asked;
    if (plan !== 'free' && plan !== 'pro') return;
    const card = document.querySelector(`[data-testid="${plan}-card"]`);
    if (card && 'scrollIntoView' in card) (card as HTMLElement).scrollIntoView({ block: 'center', inline: 'center' });
  }, []);

  const day = (value: string | Date) => new Date(value).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  // Where this account stands, said once above the cards. The paid lines name Pro; a Plus member reads its own plan's name.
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
    ? tr('ทดลอง Pro ฟรีถึง {0} หลังจากนั้นใช้บนเว็บต่อได้ฟรี', day(trialEndsAt))
    : onFree && !isProBanned
    ? (keeper ? tr('ใช้ Krarok ได้ฟรี รวมถึง LINE และเลขาตามเดิม') : tr('ใช้ Krarok บนเว็บได้ฟรี LINE และเลขาอยู่ในแพ็กเกจ Pro'))
    : null);
  const statusChip = isGuestPreview ? t('plans.guestPreviewBadge') : memberTier === 'plus' ? 'Plus' : isPaidActive ? 'Pro' : isInFreeTrial ? tr('ทดลอง Pro') : onFree ? tr('ฟรี') : null;

  const primary = `${uiPrimaryButton} plan-press w-full`;
  const quiet = 'w-full rounded-xl border border-brand-border p-3 text-sm text-brand-muted';
  // These never charge anything: an existing subscription opens its own page, and its renewal can be turned off and on here.
  const manage = () => <div className="space-y-3">
    <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{billingBusy ? t('plans.loadingCta') : t('plans.renewCta')}</button>
    {subscription?.customCardSubscription && !subscription.cancelAtPeriodEnd && onStopAutoRenewal && <button type="button" onClick={onStopAutoRenewal} disabled={billingBusy} className={quiet}>{tr("ปิดการต่ออายุอัตโนมัติ")}</button>}
    {subscription?.customCardSubscription && subscription.cancelAtPeriodEnd && <p className="text-sm text-brand-muted">{tr("ปิดการต่ออายุแล้ว จะไม่ตัดเงินรอบถัดไป")}</p>}
    {/* Owner, 2026-12-08: someone who turned renewal off can subscribe again at once; nothing is charged until the paid period ends. */}
    {subscription?.customCardSubscription && subscription.cancelAtPeriodEnd && isPaidActive && onResumeAutoRenewal && <button type="button" onClick={onResumeAutoRenewal} disabled={billingBusy} className={quiet}>{tr("เปิดการต่ออายุอีกครั้ง")}</button>}
  </div>;
  const note = (text: string) => <p role="status" className="pf-other-plan" data-testid="other-plan-note">{text}</p>;
  // Never a payment button that would charge an amount other than the one shown.
  const closed = <>
    <button type="button" disabled className="plan-cta-closed"><Clock3 className="h-4 w-4" strokeWidth={1.75} aria-hidden />{t('plans.periodOpensSoon')}</button>
    <p className="text-center text-[12px] leading-relaxed text-brand-muted" data-testid="checkout-not-open">{t('plans.checkoutNotOpen')}</p>
  </>;
  // Scanning a QR comes first and needs no card (owner, 2027-01-03: "สแกนจ่ายได้เลย ... ไม่ต้องผูกบัตรเครดิต"); a card is the second way.
  const payButtons = <>
    <button type="button" disabled={billingBusy} onClick={onPromptPay} className="pf-cta plan-press"><span aria-hidden="true" className="pf-cta-shine" /><span className="relative inline-flex items-center justify-center gap-2">{billingBusy ? t('plans.loadingCta') : <><QrCode className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />{tr('สแกนจ่าย {0}', formatBaht(proMonth))}</>}</span></button>
    <button type="button" disabled={billingBusy} onClick={onUpgrade} className="pf-qr plan-press"><CreditCard className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />{billingBusy ? t('plans.loadingCta') : tr('จ่ายด้วยบัตร')}</button>
  </>;
  const actionsOf = (plan: SoldPlan) => {
    if (plan === 'free') {
      if (isGuestPreview) return <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{t('plans.guestCreateAccountCta')}</button>;
      if (onFree) return <span className="pf-tier-now" data-testid="free-now"><Check size={17} strokeWidth={2.6} aria-hidden />{t('plans.currentPlan')}</span>;
      return note(memberTier ? tr('รวมอยู่ในแพ็กเกจที่ใช้อยู่แล้ว') : tr('ใช้ต่อได้ฟรีเมื่อครบช่วงทดลอง'));
    }
    if (isProBanned) return <p role="status" className="rounded-xl border border-red-300/30 p-3 text-sm text-red-600 dark:text-red-300">{t('plans.proBanned')}</p>;
    if (memberTier === 'plus') return note(tr('ตอนนี้ใช้ Plus อยู่ เปลี่ยนเป็น Pro ได้เมื่อรอบที่ชำระแล้วสิ้นสุด'));
    if (!canBuyPro) return <span className="pf-tier-now">{t('plans.currentPlan')}</span>;
    if (hasOpenManagedSubscription) return manage();
    if (isGuestPreview) return <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{t('plans.guestCreateAccountCta')}</button>;
    return checkoutReady && PRO_CHECKOUT_OPEN.month ? payButtons : closed;
  };

  const cards = SOLD_PLANS.map(id => ({
    id, name: planName(id), lead: tr(PLAN_PITCH[id].lead), lines: pitchLines(id),
    // An account that keeps LINE reads that it does, instead of what the free website leaves out for new ones.
    without: id === 'free' && keeper ? [] : withoutLines(id),
    badge: id === 'free' ? tr('ไม่มีค่าใช้จ่าย') : tr('แนะนำ'),
    price: id === 'free' ? 0 : proPriceDetails('month').price,
    per: t('plans.monthPerShort'),
    current: id === 'pro' ? memberTier === 'pro' : onFree,
  }));
  type Card = (typeof cards)[number];
  const without = (card: Card) => card.without.length > 0 && (
    <ul className="pf-without" data-testid={`${card.id}-without`}>{card.without.map(line => <li key={line}><Minus size={15} strokeWidth={2.4} aria-hidden /><span>{keep(line)}</span></li>)}</ul>
  );

  const [compareOpen, setCompareOpen] = React.useState(false);
  // Phones (owner, 2026-12-04: "ปัดขวาได้ ... กดดูรายละเอียดด้านล่างได้"): the cards to swipe, dots under them, the full list behind a button.
  const swipeRef = React.useRef<HTMLDivElement | null>(null);
  const [shownCard, setShownCard] = React.useState(0);
  const [details, setDetails] = React.useState<SoldPlan | null>(null);
  const [peek, setPeek] = React.useState<{ plan: SoldPlan; index: number } | null>(null);
  const closePeek = React.useCallback(() => setPeek(null), []);
  const movePeek = React.useCallback((index: number) => setPeek(current => (current ? { ...current, index } : current)), []);
  /** A line that opens its example (owner, 2026-12-08); a line without one is plain text. */
  const peekable = (plan: SoldPlan, line: number, inner: React.ReactNode) => {
    const example = exampleAt(plan, line);
    return example < 0 ? inner : (
      <button type="button" className="pf-peek" aria-haspopup="dialog" data-peek={`${plan}-${example}`} onClick={() => setPeek({ plan, index: example })}>
        {inner}<span className="pf-see"><span className="sr-only">{tr('ดูตัวอย่าง')}</span><ChevronRight size={14} strokeWidth={2.6} aria-hidden /></span>
      </button>
    );
  };
  const fullList = (card: Card) => card.lines.map((line, index) => {
    const LineIcon = LINE_ICONS[card.id][index] ?? Check;
    return <li key={line} className={index === 0 && PLAN_PITCH[card.id].from ? 'is-lead' : undefined}>
      {peekable(card.id, index, <><span className="pf-tier-icon" aria-hidden="true"><LineIcon size={16} strokeWidth={2.2} /></span><span className="pf-peek-text">{keep(line)}</span></>)}
    </li>;
  });
  const selling = checkoutReady && !isProBanned && !isGuestPreview && !memberTier && !hasOpenManagedSubscription && canBuyPro;
  const articleProps = (card: Card) => ({ 'data-testid': `${card.id}-card`, 'data-tier': card.id });

  return (
    <div data-real-money className={`page-content pf-page mx-auto max-w-5xl ${phone ? 'is-phone pb-16' : 'pb-12'}`}>
      {/* Phones name the page on the app's terracotta header (this one stays hidden there); wider screens read it here. */}
      {phone ? <PageHeader page="plans" title={isPaidActive ? t('nav.plansMember') : undefined} />
        : <h1 className="sr-only">{isPaidActive ? t('nav.plansMember') : t('nav.plans')}</h1>}
      <section className="pf-hero" aria-labelledby="pf-title">
        {/* The board is what is sold, the money is how the story ends (owner, 2027-01-02). */}
        <h2 id="pf-title" className="pf-title">{tr('เห็นงานทุกชิ้นบนบอร์ดเดียว')}<br /><span className="pf-title-grad">{tr('ตั้งแต่รับงานจนได้รับเงิน')}</span></h2>
        {statusText && (
          <p className="plan-status pf-status pf-status-top" data-testid="plan-status">
            {statusChip && <span className={`pf-status-chip ${isPaidActive ? 'is-pro' : ''}`}>{statusChip}</span>}
            <span className="min-w-0">{statusText}</span>
          </p>
        )}
        {/* Plans that count the bills say how many this month has taken (owner, 2026-12-04): an older free account and Plus. */}
        {(keeper || memberTier === 'plus') && billUsage && billUsage.limit !== null && (
          <p className="pf-usage" data-testid="bill-usage">{tr('เลขาอ่านบิลให้แล้ว {0} จาก {1} ใบในเดือนนี้', Math.min(billUsage.used, billUsage.limit), billUsage.limit)}</p>
        )}
        {memberTier === 'plus' && hasOpenManagedSubscription && <div className="pf-plus-manage" data-testid="plus-actions">{manage()}</div>}
      </section>
      {phone ? (
        <section className="pf-swipe" aria-label={tr('แพ็กเกจ')} data-testid="plan-tiers">
          <div className="pf-swipe-track" ref={swipeRef} onScroll={event => {
            const track = event.currentTarget;
            const first = track.firstElementChild as HTMLElement | null;
            if (!first) return;
            const index = Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / (first.offsetWidth + 12))));
            if (index !== shownCard) setShownCard(index);
          }}>
            {cards.map(card => (
              <article key={card.id} className={`pf-tier pf-pcard${card.id === 'pro' ? ' is-pro' : ''}${card.current ? ' is-current' : ''}`} {...articleProps(card)}>
                {/* One phone screen per card (owner, 2026-12-04): a hero with name and price beside เลขากระรอก in the plan's outfit,
                    a few short points, what is not in it, the buttons, then the full list in a sheet. */}
                <div className="pf-pcard-hero" data-testid={`${card.id}-price`}>
                  <span aria-hidden="true" className="pf-pcard-glow" />
                  <div className="pf-pcard-head">
                    <span className={`pf-pcard-ribbon is-${card.id}`}>{card.badge}</span>
                    <h3 className="pf-pcard-name">{card.name}</h3>
                    <p className="pf-pcard-for">{card.lead}</p>
                    <div className="pf-pcard-pricebox">
                      <p className="pf-pcard-price">
                        <span className="plan-figure pf-pcard-figure"><span className="pf-currency">{tr('฿')}</span>{card.price.toLocaleString('en-US')}</span>
                        <span className="plan-per">{card.per}</span>
                      </p>
                    </div>
                  </div>
                  <img className={`pf-pcard-char is-${card.id}`} src={OUTFIT[card.id]} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                </div>
                <ul className="pf-pcard-checks">
                  {PHONE_LINES[card.id].map((line, index) => {
                    const LineIcon = LINE_ICONS[card.id][line];
                    return <li key={line} className={index === 0 ? 'is-key' : undefined}>{peekable(card.id, line, <>
                      {index === 0 ? <span className="pf-pcard-key-icon" aria-hidden="true"><LineIcon size={15} strokeWidth={2.3} /></span> : <span className="pf-pcard-tick" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>}
                      <span className="pf-pcard-line">{keep(card.lines[line])}</span></>)}</li>;
                  })}
                </ul>
                {without(card)}
                <div className="pf-actions" data-testid={`${card.id}-actions`}>{actionsOf(card.id)}</div>
                <button type="button" className="pf-pcard-more" aria-haspopup="dialog" data-testid={`${card.id}-more`} onClick={() => setDetails(card.id)}>
                  {tr('ดูรายละเอียดเพิ่มเติม')}<ChevronRight size={16} strokeWidth={2.4} aria-hidden />
                </button>
              </article>
            ))}
          </div>
          {cards.filter(card => card.id === details).map(card => (
            <MobileSheet key={card.id} title={card.id === 'free' ? tr('แบบฟรีได้อะไรบ้าง') : tr('แพ็กเกจ {0} ได้อะไรบ้าง', card.name)} onClose={() => setDetails(null)}>
              <div className={`pf-sheet is-${card.id}`}>
                {/* Each line with its example (owner, 2026-12-08); the example opens over the sheet and closes back to it. */}
                <p className="pf-sheet-label">{tr('กดแต่ละข้อเพื่อดูตัวอย่าง')}</p>
                <ul className="pf-sheet-lines" data-testid={`${card.id}-examples`}>{fullList(card)}</ul>
                {without(card)}
              </div>
            </MobileSheet>
          ))}
          <div className="pf-dots" role="group" aria-label={tr('เลือกแพ็กเกจ')}>
            {cards.map((card, index) => (
              <button key={card.id} type="button" className={index === shownCard ? 'is-on' : undefined} aria-label={card.name} aria-current={index === shownCard ? 'true' : undefined}
                onClick={() => {
                  const target = swipeRef.current?.children[index] as HTMLElement | undefined;
                  target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
                  setShownCard(index);
                }} />
            ))}
          </div>
        </section>
      ) : (
        <section className="pf-tiers" aria-label={tr('แพ็กเกจ')} data-testid="plan-tiers">
          {cards.map(card => (
            <article key={card.id} className={`pf-tier${card.id === 'pro' ? ' is-pro' : ''}${card.current ? ' is-current' : ''}`} {...articleProps(card)}>
              <div className="pf-tier-hero">
                <span aria-hidden="true" className="pf-tier-glow" />
                <img className={`pf-tier-char is-${card.id}`} src={OUTFIT[card.id]} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                <div className="pf-tier-top">
                  <span className="pf-tier-for">{card.lead}</span>
                  <span className={`pf-tier-badge is-${card.id}`}>{card.badge}</span>
                </div>
                <h3 className="pf-tier-name">{card.name}</h3>
                <div className="pf-tier-pricebox" data-testid={`${card.id}-price`}>
                  <p className="pf-tier-price pf-price-row">
                    <span className="plan-figure pf-tier-figure"><span className="pf-currency">{tr('฿')}</span>{card.price.toLocaleString('en-US')}</span>
                    <span className="plan-per">{card.per}</span>
                  </p>
                </div>
              </div>
              <ul className="pf-tier-list">{fullList(card)}</ul>
              {without(card)}
              <div className="pf-actions" data-testid={`${card.id}-actions`}>{actionsOf(card.id)}</div>
            </article>
          ))}
        </section>
      )}
      {selling && <p className="pf-terms pf-terms-wide">{proMonth === PRO_MONTH_FLAT.total ? tr('จ่าย {0} เท่าที่แสดง ไม่บวกค่าธรรมเนียม', formatBaht(proMonth)) : tr('ยอดที่ชำระตอนนี้ {0} รวมค่าธรรมเนียมชำระเงินแล้ว', formatBaht(proMonth))}<br />{tr('สแกนจ่ายได้ 1 เดือน ไม่ต้องผูกบัตร ไม่ตัดเงินเอง ส่วนบัตรต่ออายุทุกเดือนเมื่อติ๊กยินยอม ปิดได้ทุกเมื่อ')}</p>}
      {!phone && <div className="pf-compare-toggle">
        <button type="button" className="pf-compare-btn" aria-expanded={compareOpen} aria-controls="pf-compare-body" onClick={() => setCompareOpen(open => !open)} data-testid="compare-toggle">
          {compareOpen ? tr('ซ่อนตารางเปรียบเทียบ') : tr('เปรียบเทียบทั้งหมด')}<ChevronDown size={16} strokeWidth={2.2} aria-hidden className={compareOpen ? 'is-open' : undefined} />
        </button>
      </div>}
      {(compareOpen || phone) && <div id="pf-compare-body"><PlanCompare phone={phone} cards={cards} keeper={keeper} /></div>}
      {peek && (
        <React.Suspense fallback={null}>
          <PlanFeaturePeek plan={peek.plan} index={peek.index} onMove={movePeek} onClose={closePeek}
            {...(peek.plan === 'pro' && !cards.some(card => card.id === 'pro' && card.current) ? {
              ctaLabel: tr('เลือกแพ็กเกจ {0}', 'Pro'),
              // back to that plan's own buttons (card or QR is chosen there)
              onCta: () => {
                const plan = peek.plan;
                setPeek(null); setDetails(null);
                requestAnimationFrame(() => {
                  const actions = document.querySelector<HTMLElement>(`[data-testid="${plan}-actions"]`);
                  actions?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center', inline: 'center' });
                  actions?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
                });
              },
            } : {})} />
        </React.Suspense>
      )}
    </div>
  );
};

/** The free website and Pro side by side, the rows of shared/planPitch.ts: the same on phones and computers, and on LINE's cards. */
function PlanCompare({ phone, cards, keeper }: { phone: boolean; keeper: boolean; cards: { id: SoldPlan; name: string; price: number; per: string; current: boolean }[] }) {
  const cell = (value: CompareValue, plan: string) => value === true
    ? <><Check className="pf-cmp-yes" size={16} strokeWidth={2.6} aria-hidden /><span className="sr-only">{tr('มีใน {0}', plan)}</span></>
    : value === false
    ? <><Minus className="pf-cmp-no" size={15} strokeWidth={2.2} aria-hidden /><span className="sr-only">{tr('ไม่มีใน {0}', plan)}</span></>
    : <span className="pf-cmp-val">{tr(value)}</span>;
  const mark = (card: { id: SoldPlan; current: boolean }) => `${card.id === 'pro' ? ' is-chosen' : ''}${card.current ? ' is-current' : ''}`;
  return (
    <section className="pf-compare" aria-labelledby="pf-compare-title" data-testid="plan-compare">
      <div className="pf-features-head">
        <h2 id="pf-compare-title">{tr('เทียบแพ็กเกจ')}</h2>
      </div>
      <div className={`pf-cmp-wrap${phone ? ' is-phone' : ''}`}>
        <table className="pf-cmp-table">
          <thead>
            <tr>
              <th scope="col" className="pf-cmp-corner"><span className="sr-only">{tr('สิ่งที่ได้')}</span></th>
              {cards.map(card => <th key={card.id} scope="col" className={`pf-cmp-plan${mark(card)}`}>
                {/* เลขากระรอก in the plan's outfit on top of its column (owner, 2026-12-04). */}
                <img className="pf-cmp-char" src={OUTFIT[card.id]} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                <b>{card.name}</b><small>{formatBaht(card.price)} {card.per}</small>
                {card.current && <i className="pf-cmp-now">{tr('ใช้อยู่')}</i>}
              </th>)}
            </tr>
          </thead>
          <tbody>
            {PLAN_COMPARE.map(row => (
              <tr key={row.label}>
                <th scope="row">{tr(row.label)}</th>
                {cards.map(card => <td key={card.id} className={`pf-cmp-cell${mark(card)}`}>{cell(card.id === 'free' && keeper && row.kept !== undefined ? row.kept : row.values[card.id], card.name)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
