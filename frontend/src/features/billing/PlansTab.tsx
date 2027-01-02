import { uiPrimaryButton } from '../../components/ui/uiStyles';
import PageHeader from '../../components/ui/PageHeader';
import React from 'react';
import { useReducedMotion } from 'motion/react';
import { AlarmClock, BarChart3, BellRing, Calculator, Check, ChevronDown, ChevronRight, Clock3, CreditCard, FileSpreadsheet, FileText, FolderOpen, KanbanSquare, Layers, MessageCircle, Minus, NotebookPen, QrCode, Receipt, Undo2 } from 'lucide-react';
import './plans.css';
import { dateLocale } from '../../utils';
import { useLanguage } from '../../i18n/LanguageContext';
import { PRO_CHECKOUT_OPEN, PRO_MONTH_FLAT, formatBaht, proPriceDetails } from '../../../../shared/proPricing';
import { paidTierOfPlan, type PaidTier } from '../../../../shared/plans';
import { PLAN_COMPARE, PLAN_PITCH, SOLD_PLANS, type CompareValue, type SoldPlan } from '../../../../shared/planPitch';
import { LICENCE_PRICES, LOCK_DAY, LOCKED_TEXT, lockStarted } from '../../../../shared/salesSystem';
import { leftBehindSubscription } from '../../../../shared/leftBehindSubscription';
import { LicenceCountdown, promoDay, useLicenceSale } from './promoNotice';
import { exampleOfLine } from './planExamples';
import { MobileSheet } from '../mobile/MobileHome';
import { keep } from '../marketing/v7/keep';

import { tr } from '../../i18n/tr';
// The example window for a plan line, loaded on the first press (it carries the landing's example pictures).
const PlanFeaturePeek = React.lazy(() => import('./PlanFeaturePeek'));
// What is sold (owner, 2027-01-03, shared/salesSystem.ts): ซื้อขาด, paid once for the website, and Pro by the month with LINE and
// เลขา. Two cards side by side, ฿99 struck beside the first week's ฿69 with the days counting down, what ซื้อขาด does not have
// said on its card above the buttons, and one table behind a button. The price shown is the price charged, and both are paid by
// scanning a QR with no card at all (the first button), or by card. Every line comes from shared/planPitch.ts, as in LINE.

interface PlansTabProps {
  /** Phones: the cards side by side to swipe, one phone screen each, under the app's own header. */
  phone?: boolean;
  isGuestPreview: boolean;
  isPaidActive: boolean;
  isInFreeTrial: boolean;
  trialEndsAt: Date | null;
  /** Paid once already, for ซื้อขาด or any plan; null while it cannot be read. */
  licence: boolean | null;
  /** Whether ซื้อขาด can be bought yet (backend/src/services/proMonthPrice.ts licenceReady). */
  licenceReady: boolean;
  /** An account without a plan that still has LINE and เลขา: made before 3 Jan 2570, until 11 Jan (shared/salesSystem.ts). */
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
  onBuyLicence: (method: 'card' | 'promptpay') => void;
  onStopAutoRenewal?: () => void;
  onResumeAutoRenewal?: () => void;
  billingBusy: boolean;
  checkoutReady?: boolean;
}

type Icon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
/** The picture beside each line of a plan card, in the order of its lines ("ทุกอย่างใน … และ" first on Pro). */
const LINE_ICONS: Record<SoldPlan, Icon[]> = {
  web: [KanbanSquare, NotebookPen, FileSpreadsheet, FileText, BellRing, FolderOpen],
  pro: [Layers, MessageCircle, AlarmClock, Receipt, BarChart3, Calculator, FolderOpen, Undo2],
};
/** The drawn outfits of เลขากระรอก (never redrawn): ซื้อขาด wears the white shirt, Pro the suit. */
const OUTFIT: Record<SoldPlan, string> = { web: '/plans/outfit-plus-v1.png', pro: '/plans/outfit-pro-v1.png' };
/** The lines a phone card shows before its details button: the first in bold, then one or two. */
const PHONE_LINES: Record<SoldPlan, number[]> = { web: [0, 2], pro: [1, 2, 7] };

/** A plan's lines on its card: "ทุกอย่างใน … และ" first on Pro, then what it gives. */
const pitchLines = (plan: SoldPlan): string[] => {
  const pitch = PLAN_PITCH[plan];
  return [...(pitch.from ? [tr(pitch.from)] : []), ...pitch.lines.map(line => tr(line.text, ...line.args))];
};
const withoutLines = (plan: SoldPlan): string[] => (PLAN_PITCH[plan].without ?? []).map(line => tr(line.text, ...line.args));
/** The example a card line opens; "ทุกอย่างใน … และ" has none. */
const exampleAt = (plan: SoldPlan, line: number) => exampleOfLine(plan, PLAN_PITCH[plan].from ? line - 1 : line);
const planName = (plan: SoldPlan) => (plan === 'pro' ? 'Pro' : tr('ซื้อขาด'));

export const PlansTab: React.FC<PlansTabProps> = ({
  phone = false, isGuestPreview, isPaidActive, isInFreeTrial, trialEndsAt, licence, licenceReady, keepsLine = false, proMonth, billUsage = null, subscription,
  onUpgrade, onPromptPay, onBuyLicence, onStopAutoRenewal, onResumeAutoRenewal, billingBusy, checkoutReady = false,
}) => {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  const onSale = useLicenceSale();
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
  const bought = licence === true;
  const keeper = !isGuestPreview && !memberTier && !isInFreeTrial && keepsLine;
  // From LINE's plan cards (?tier=web|pro): the one pressed is brought into view. Plus in an older card is Pro's card now.
  React.useEffect(() => {
    let asked: string | null = null;
    try { asked = new URLSearchParams(window.location.search).get('tier'); } catch { /* none */ }
    const plan = asked === 'plus' ? 'pro' : asked;
    if (plan !== 'web' && plan !== 'pro') return;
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
    ? (bought ? tr('ทดลอง Pro ฟรีถึง {0} หลังจากนั้นใช้บนเว็บต่อได้ตลอด', day(trialEndsAt)) : tr('ทดลอง Pro ฟรีถึง {0} หลังจากนั้นเลือกซื้อขาดหรือสมัคร Pro', day(trialEndsAt)))
    : bought
    ? tr('ซื้อขาดแล้ว ใช้บนเว็บได้ตลอด')
    : licence === false && licenceReady && !isProBanned
    ? (lockStarted() ? tr(LOCKED_TEXT) : tr('ตั้งแต่ {0} บัญชีที่ยังไม่ชำระเปิดดูข้อมูลเดิมได้ แต่เพิ่มรายการใหม่ไม่ได้', promoDay(LOCK_DAY)))
    : null);
  const statusChip = isGuestPreview ? t('plans.guestPreviewBadge') : memberTier === 'plus' ? 'Plus' : isPaidActive ? 'Pro' : isInFreeTrial ? tr('ทดลอง Pro') : bought ? tr('ซื้อขาด') : null;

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
  const payButtons = (amount: number, qr: () => void, card: () => void) => <>
    <button type="button" disabled={billingBusy} onClick={qr} className="pf-cta plan-press"><span aria-hidden="true" className="pf-cta-shine" /><span className="relative inline-flex items-center justify-center gap-2">{billingBusy ? t('plans.loadingCta') : <><QrCode className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden />{tr('สแกนจ่าย {0}', formatBaht(amount))}</>}</span></button>
    <button type="button" disabled={billingBusy} onClick={card} className="pf-qr plan-press"><CreditCard className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />{billingBusy ? t('plans.loadingCta') : tr('จ่ายด้วยบัตร')}</button>
  </>;
  const actionsOf = (plan: SoldPlan) => {
    if (plan === 'web') {
      if (memberTier) return note(tr('{0} ได้สิทธิ์ซื้อขาดไปด้วยแล้ว ไม่ต้องจ่ายเพิ่ม', memberTier === 'pro' ? 'Pro' : 'Plus'));
      if (bought) return <span className="pf-tier-now" data-testid="web-bought"><Check size={17} strokeWidth={2.6} aria-hidden />{tr('ซื้อขาดแล้ว')}</span>;
      if (hasOpenManagedSubscription) return note(tr('มีการสมัครที่ยังไม่เสร็จ จัดการได้ที่การ์ด Pro'));
      // Said once, on Pro's card.
      if (isProBanned) return null;
      if (isGuestPreview) return <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{t('plans.guestCreateAccountCta')}</button>;
      return checkoutReady && licenceReady ? payButtons(licencePrice.total, () => onBuyLicence('promptpay'), () => onBuyLicence('card')) : closed;
    }
    if (isProBanned) return <p role="status" className="rounded-xl border border-red-300/30 p-3 text-sm text-red-600 dark:text-red-300">{t('plans.proBanned')}</p>;
    if (memberTier === 'plus') return note(tr('ตอนนี้ใช้ Plus อยู่ เปลี่ยนเป็น Pro ได้เมื่อรอบที่ชำระแล้วสิ้นสุด'));
    if (!canBuyPro) return <span className="pf-tier-now">{t('plans.currentPlan')}</span>;
    if (hasOpenManagedSubscription) return manage();
    if (isGuestPreview) return <button type="button" onClick={onUpgrade} disabled={billingBusy} className={primary}>{t('plans.guestCreateAccountCta')}</button>;
    return checkoutReady && PRO_CHECKOUT_OPEN.month ? payButtons(proMonth, onPromptPay, onUpgrade) : closed;
  };

  const licencePrice = onSale ? LICENCE_PRICES.sale : LICENCE_PRICES.regular;
  const cards = SOLD_PLANS.map(id => ({
    id, name: planName(id), lead: tr(PLAN_PITCH[id].lead), lines: pitchLines(id), without: withoutLines(id),
    badge: id === 'web' ? tr('จ่ายครั้งเดียว') : tr('แนะนำ'),
    price: id === 'web' ? licencePrice.price : proPriceDetails('month').price,
    per: id === 'web' ? tr('ครั้งเดียว') : t('plans.monthPerShort'),
    current: id === 'pro' ? memberTier === 'pro' : bought && !memberTier,
  }));
  type Card = (typeof cards)[number];
  // ฿99 struck beside ฿69 and the week counting down (owner, 2027-01-02); both leave by themselves when the week ends.
  const deal = (card: Card, save: string) => card.id === 'web' && onSale && <>
    <s className="plan-was"><span className="sr-only">{t('plans.regularPrice')} </span>{formatBaht(LICENCE_PRICES.regular.price)}</s>
    <span className={save}>{tr('ลด {0}', formatBaht(LICENCE_PRICES.regular.price - LICENCE_PRICES.sale.price))}</span>
  </>;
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
            <span className="min-w-0">{keep(statusText)}</span>
          </p>
        )}
        {/* Plans that count the bills say how many this month has taken (owner, 2026-12-04): an account that keeps LINE, and Plus. */}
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
                      {deal(card, 'pf-pcard-save') && <p className="pf-pcard-deal" data-testid={`${card.id}-deal`}>{deal(card, 'pf-pcard-save')}</p>}
                    </div>
                  </div>
                  <img className={`pf-pcard-char is-${card.id}`} src={OUTFIT[card.id]} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
                  {card.id === 'web' && onSale && <LicenceCountdown className="pf-pcard-count" />}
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
            <MobileSheet key={card.id} title={card.id === 'web' ? tr('ซื้อขาดได้อะไรบ้าง') : tr('แพ็กเกจ {0} ได้อะไรบ้าง', card.name)} onClose={() => setDetails(null)}>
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
                  {deal(card, 'pf-save') && <div className="pf-tier-deal" data-testid={`${card.id}-deal`}>{deal(card, 'pf-save')}</div>}
                  {card.id === 'web' && onSale && <LicenceCountdown className="mt-3" />}
                </div>
              </div>
              <ul className="pf-tier-list">{fullList(card)}</ul>
              {without(card)}
              <div className="pf-actions" data-testid={`${card.id}-actions`}>{actionsOf(card.id)}</div>
            </article>
          ))}
        </section>
      )}
      {selling && <p className="pf-terms pf-terms-wide">{proMonth === PRO_MONTH_FLAT.total ? tr('จ่ายเท่าราคาที่แสดง ไม่บวกค่าธรรมเนียม') : tr('Pro ยอดที่ชำระตอนนี้ {0} รวมค่าธรรมเนียมชำระเงินแล้ว', formatBaht(proMonth))}<br />{tr('สแกนจ่ายไม่ต้องผูกบัตร ไม่ตัดเงินเอง ส่วน Pro ด้วยบัตรต่ออายุทุกเดือนเมื่อติ๊กยินยอม ปิดได้ทุกเมื่อ')}</p>}
      {!phone && <div className="pf-compare-toggle">
        <button type="button" className="pf-compare-btn" aria-expanded={compareOpen} aria-controls="pf-compare-body" onClick={() => setCompareOpen(open => !open)} data-testid="compare-toggle">
          {compareOpen ? tr('ซ่อนตารางเปรียบเทียบ') : tr('เปรียบเทียบทั้งหมด')}<ChevronDown size={16} strokeWidth={2.2} aria-hidden className={compareOpen ? 'is-open' : undefined} />
        </button>
      </div>}
      {(compareOpen || phone) && <div id="pf-compare-body"><PlanCompare phone={phone} cards={cards} /></div>}
      {peek && (
        <React.Suspense fallback={null}>
          <PlanFeaturePeek plan={peek.plan} index={peek.index} onMove={movePeek} onClose={closePeek}
            {...(!cards.some(card => card.id === peek.plan && card.current) ? {
              ctaLabel: peek.plan === 'pro' ? tr('เลือกแพ็กเกจ {0}', 'Pro') : tr('เลือกซื้อขาด'),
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

/** ซื้อขาด and Pro side by side, the rows of shared/planPitch.ts: the same on phones and computers, and on LINE's cards. */
function PlanCompare({ phone, cards }: { phone: boolean; cards: { id: SoldPlan; name: string; price: number; per: string; current: boolean }[] }) {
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
                {cards.map(card => <td key={card.id} className={`pf-cmp-cell${mark(card)}`}>{cell(row.values[card.id], card.name)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
