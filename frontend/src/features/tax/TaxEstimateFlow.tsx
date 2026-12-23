import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Baby, Check, HeartHandshake, Minus, UserRound, Users, X, type LucideIcon } from 'lucide-react';
import { Mascot } from '../../components/mascot/Mascot';
import { OnboardingBackdrop } from '../onboarding/OnboardingBackdrop';
import { Rising } from '../onboarding/WelcomeOnboarding';
import '../onboarding/onboarding.css';
import type { GuideExtras, TaxGuide } from '../../../../shared/taxGuide';
import { tr } from '../../i18n/tr';
import { formatCurrency } from '../../utils';
import { usePhone } from './TaxInterview';

// "แล้วจะรู้ได้ไงว่าต้องยื่นเท่าไหร่ ... มึงจะพาเขาไปดูยังไง" (owner, 2026-12-03): after the answers, the figure. First the
// estimate from the account's own records, counted up, with each line of the working; then, for those who want it nearer
// the truth, the salary and the common allowances one screen at a time while the figure above moves with every answer;
// last, how much to set aside each month (or how much comes back). Every number is shared/taxGuide.ts over the verified
// rule table: no model is called. The look is Welcome Onboarding's, as the interview's.

type Estimate = NonNullable<TaxGuide['estimate']>;
type FieldKey = 'salaryYear' | 'salaryWht' | 'socialSecurity' | 'lifeInsurance' | 'healthInsurance' | 'rmf' | 'thaiEsg' | 'pensionInsurance' | 'homeLoanInterest';
interface Screen {
  id: string; ask: string; why: string;
  fields?: { key: FieldKey; label: string; hint: string }[];
  count?: { key: 'children' | 'parents'; max: number; icon: LucideIcon };
  yesNo?: { key: 'spouseNoIncome'; yes: string; no: string };
}

/** A number that runs to its new value (at once when motion is reduced). */
function useRun(target: number, still: boolean): number {
  const [shown, setShown] = React.useState(still ? target : 0);
  const from = React.useRef(still ? target : 0);
  React.useEffect(() => {
    if (still) { setShown(target); from.current = target; return; }
    const start = from.current; const began = performance.now(); let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 700); const eased = 1 - (1 - t) ** 3;
      const value = Math.round(start + (target - start) * eased);
      from.current = value; setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, still]);
  return shown;
}

const verdictOf = (estimate: Estimate) => estimate.due > 0 ? { words: tr("ปีนี้น่าจะต้องจ่ายเพิ่ม"), value: estimate.due, good: false }
  : estimate.refund > 0 ? { words: tr("ปีนี้น่าจะได้เงินคืน"), value: estimate.refund, good: true }
  : { words: tr("ปีนี้ยังไม่มีภาษีต้องจ่ายเพิ่ม"), value: 0, good: true };

export function TaxEstimateFlow({ compute, initial, salary, married, gross, dueDay, start = 'reveal', onDone, onCancel }: {
  /** The estimate for a set of answers (shared/taxGuide.ts); null when no figure can be given. */
  compute: (extras: GuideExtras) => Estimate | null;
  initial: GuideExtras; salary: boolean; married: boolean;
  gross: number; dueDay: string; start?: 'reveal' | 'refine';
  onDone: (extras: GuideExtras) => void; onCancel: () => void;
}) {
  const mobile = usePhone();
  const reduce = useReducedMotion() ?? false;
  const titleId = React.useId();
  // Escape closes the stage, as any dialog (and it never traps someone moving through the menu).
  React.useEffect(() => {
    if (!onCancel) return;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onCancel]);
  const [extras, setExtras] = React.useState<GuideExtras>(initial);
  const screens: Screen[] = [
    ...(salary ? [{ id: 'salary', ask: tr("เงินเดือนทั้งปีเท่าไรครับ"), why: tr("ดูได้จากใบ 50 ทวิ ที่นายจ้างออกให้ตอนต้นปี หรือรวมจากสลิปเงินเดือน"),
      fields: [{ key: 'salaryYear' as const, label: tr("เงินเดือนรวมทั้งปี"), hint: tr("ก่อนหักภาษีและประกันสังคม") },
        { key: 'salaryWht' as const, label: tr("ภาษีที่นายจ้างหักไว้ทั้งปี"), hint: tr("ไม่ถูกหักใส่ 0 หรือเว้นว่าง") }] }] : []),
    { id: 'social', ask: tr("ปีนี้จ่ายประกันสังคมไปเท่าไรครับ"), why: tr("เงินสมทบประกันสังคมลดหย่อนได้ตามที่จ่ายจริง ทั้งที่หักจากเงินเดือนและที่ส่งเอง"),
      fields: [{ key: 'socialSecurity', label: tr("เงินสมทบที่จ่ายทั้งปี"), hint: tr("ไม่ได้ส่งให้เว้นว่าง") }] },
    ...(married ? [{ id: 'spouse', ask: tr("คู่สมรสมีรายได้ของตัวเองไหมครับ"), why: tr("คู่สมรสที่ไม่มีเงินได้ ลดหย่อนได้ 60,000 บาท"),
      yesNo: { key: 'spouseNoIncome' as const, yes: tr("ไม่มีรายได้"), no: tr("มีรายได้ของตัวเอง") } }] : []),
    { id: 'children', ask: tr("มีลูกกี่คนครับ"), why: tr("บุตรลดหย่อนได้คนละ 30,000 บาท"), count: { key: 'children', max: 4, icon: Baby } },
    { id: 'parents', ask: tr("ดูแลพ่อแม่กี่ท่านครับ"), why: tr("นับเฉพาะท่านที่อายุ 60 ปีขึ้นไป และมีรายได้ทั้งปีไม่เกิน 30,000 บาท ลดหย่อนได้ท่านละ 30,000 บาท รวมพ่อแม่ของคู่สมรสได้"),
      count: { key: 'parents', max: 4, icon: HeartHandshake } },
    { id: 'insurance', ask: tr("จ่ายเบี้ยประกันของตัวเองไหมครับ"), why: tr("ประกันชีวิตและประกันสุขภาพของตัวเอง รวมกันลดหย่อนได้ไม่เกิน 100,000 บาท"),
      fields: [{ key: 'lifeInsurance', label: tr("เบี้ยประกันชีวิตทั้งปี"), hint: tr("ไม่เกิน 100,000 บาท") }, { key: 'healthInsurance', label: tr("เบี้ยประกันสุขภาพทั้งปี"), hint: tr("ไม่เกิน 25,000 บาท") }] },
    { id: 'funds', ask: tr("ซื้อกองทุนลดหย่อนภาษีไหมครับ"), why: tr("แต่ละกองทุนมีเพดานตามสัดส่วนรายได้ ระบบคิดเพดานให้เอง"),
      fields: [{ key: 'rmf', label: tr("กองทุน RMF"), hint: tr("ไม่เกิน 30% ของเงินได้") }, { key: 'thaiEsg', label: tr("กองทุน Thai ESG"), hint: tr("ไม่เกิน 30% ของเงินได้ และไม่เกิน 300,000 บาท") },
        { key: 'pensionInsurance', label: tr("ประกันชีวิตแบบบำนาญ"), hint: tr("ไม่เกิน 15% ของเงินได้ และไม่เกิน 200,000 บาท") }] },
    { id: 'home', ask: tr("ผ่อนบ้านอยู่ไหมครับ"), why: tr("ดอกเบี้ยเงินกู้ซื้อที่อยู่อาศัย ลดหย่อนได้ไม่เกิน 100,000 บาท ดูยอดได้จากหนังสือรับรองดอกเบี้ยของธนาคาร"),
      fields: [{ key: 'homeLoanInterest', label: tr("ดอกเบี้ยบ้านที่จ่ายทั้งปี"), hint: tr("ไม่ได้ผ่อนให้เว้นว่าง") }] },
  ];
  // -1: the first figure; 0..n-1: a question; n: the end.
  const [at, setAt] = React.useState(start === 'refine' ? 0 : -1);
  const first = React.useMemo(() => compute({}), [compute]);
  const now = compute(extras) ?? first;
  const shownTax = useRun(now ? verdictOf(now).value : 0, reduce);
  if (!first || !now) return null;
  const verdict = verdictOf(now);
  const closeButton = <button type="button" className="wob-round wob-close" onClick={onCancel} aria-label={tr("ปิด")}><X size={17} strokeWidth={2.2} /></button>;
  const set = (key: keyof GuideExtras, value: number | boolean | undefined) => setExtras(current => ({ ...current, [key]: value }));
  const mascot = <span className="wob-mascot" aria-hidden="true"><Mascot mood="happy" gear="headset" animated={false} size={mobile ? 58 : 92} viewBox="10 14 82 82" /></span>;

  let stage: React.ReactNode;
  if (at === -1 || at >= screens.length) {
    const end = at >= screens.length;
    const before = verdictOf(first);
    // What the answers took off (or added to) the first figure, as money in the person's pocket.
    const saved = (first.due - first.refund) - (now.due - now.refund);
    const rows: [string, string, string?][] = [
      [tr("เงินที่รับจากงานทั้งปี"), formatCurrency(gross)],
      ...(now.salary ? [[tr("เงินเดือนทั้งปี"), formatCurrency(now.salary)] as [string, string]] : []),
      [tr("หักค่าใช้จ่ายตามกฎหมาย"), `− ${formatCurrency(now.expense)}`, now.assumes === '40(2)' ? tr("เหมา 50% ไม่เกิน 100,000 บาท") : now.assumes === '40(8)' ? tr("เหมา 60%") : tr("เหมา 30%")],
      [tr("หักค่าลดหย่อน"), `− ${formatCurrency(now.allowance)}`, now.extraAllowance ? tr("ส่วนตัว 60,000 บาท และที่ตอบไว้") : tr("ส่วนตัว 60,000 บาท")],
      [tr("เงินได้ที่นำไปคิดภาษี"), formatCurrency(now.net)],
      [tr("ภาษีทั้งปี"), formatCurrency(now.tax), now.minimumUsed ? tr("คิดแบบ 0.5% ของเงินได้ เพราะได้มากกว่า") : tr("150,000 บาทแรกไม่เสีย ส่วนที่เกินเสียเป็นขั้น")],
      [tr("ถูกหัก ณ ที่จ่ายไปแล้ว"), `− ${formatCurrency(now.wht)}`],
    ];
    stage = (
      <div className="wob-name tgi-result-stage tge-summary" data-testid={end ? 'tax-estimate-end' : 'tax-estimate-reveal'}>
        <div className="wob-name-top">{closeButton}</div>
        <div className="wob-name-center">
          <div className="wob-hello">
            <p className="wob-hello-line"><span className="wob-hello-words"><Rising key={verdict.words} text={verdict.words} flowLast={false} /></span>{mascot}</p>
            {verdict.value > 0 && <p className="wob-hello-name"><span className="wob-name-in"><span className={`wob-flow tge-figure${verdict.good ? ' is-good' : ''}`} data-testid="tax-estimate-figure" aria-label={formatCurrency(verdict.value)}>{formatCurrency(shownTax)}</span></span></p>}
          </div>
          <p className="tge-why" data-testid="tax-estimate-why">{now.refund > 0 ? tr("ผู้ว่าจ้างหักภาษีส่งสรรพากรแทนคุณไปแล้ว {0} แต่ภาษีทั้งปีจริงแค่ {1} ส่วนที่หักเกินขอคืนได้ตอนยื่น", formatCurrency(now.wht), formatCurrency(now.tax))
            : now.due > 0 ? tr("ภาษีทั้งปี {0} ผู้ว่าจ้างหักส่งแทนคุณไปแล้ว {1} ส่วนที่เหลือจ่ายตอนยื่น", formatCurrency(now.tax), formatCurrency(now.wht))
            : tr("ภาษีทั้งปีเท่ากับที่ถูกหักไว้แล้วพอดี หรือรายได้ยังไม่ถึงขั้นที่ต้องเสีย")}</p>
          <div className="wob-name-form">
            {end ? (
              <div className="tge-end">
                {now.monthly !== null && now.monthsLeft !== null && (
                  <p className="tge-aside" data-testid="tax-estimate-monthly"><b>{tr("เตรียมไว้เดือนละ {0}", formatCurrency(now.monthly))}</b><span>{tr("อีก {0} เดือน ถึงกำหนดยื่น {1}", now.monthsLeft, dueDay)}</span></p>
                )}
                {saved > 0 && <p className="tge-saved" data-testid="tax-estimate-saved"><Check size={16} strokeWidth={3} aria-hidden="true" />{before.good && verdict.good ? tr("คำตอบของคุณทำให้ได้คืนเพิ่ม {0}", formatCurrency(saved)) : tr("ค่าลดหย่อนช่วยลดภาษีไป {0}", formatCurrency(saved))}</p>}
                {saved < 0 && <p className="tge-saved is-more"><Minus size={16} strokeWidth={3} aria-hidden="true" />{tr("เมื่อรวมเงินเดือนแล้ว ภาษีเพิ่มขึ้น {0}", formatCurrency(-saved))}</p>}
              </div>
            ) : <h2 id={titleId} className="wob-ask">{tr("คิดจากเงินที่บันทึกไว้ในแอป ตามนี้ครับ")}</h2>}
            <dl className="tgi-result tge-rows">{rows.map(([name, value, note], index) => (
              <div key={name} style={reduce ? undefined : { animationDelay: `${0.25 + index * 0.09}s` }}><dt>{name}{note && <small>{note}</small>}</dt><dd>{value}</dd></div>
            ))}</dl>
            <p className="tge-note">{end ? tr("เป็นประมาณการจากข้อมูลที่ให้ไว้ ไม่ใช่คำปรึกษาทางภาษี ตัวเลขจริงขึ้นกับหลักฐานตอนยื่น")
              : tr("ยังนับแค่ค่าลดหย่อนส่วนตัว ถ้ามีประกัน ประกันสังคม พ่อแม่ หรือกองทุน ภาษีจะน้อยกว่านี้")}</p>
            <div className="wob-q-actions tgi-result-actions">
              {end ? <button type="button" className="wob-back" onClick={() => setAt(screens.length - 1)}><ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />{tr("ย้อนกลับ")}</button>
                : <button type="button" className="wob-back" onClick={() => onDone(extras)} data-testid="tax-estimate-skip">{tr("ดูเส้นทางเลย")}</button>}
              {end ? <button type="button" className="wob-next" onClick={() => onDone(extras)} data-testid="tax-estimate-finish">{tr("ดูเส้นทางภาษีของฉัน")}</button>
                : <button type="button" className="wob-next" onClick={() => setAt(0)} data-testid="tax-estimate-refine">{tr("ทำให้แม่นขึ้น")}</button>}
            </div>
          </div>
        </div>
      </div>
    );
  } else {
    const screen = screens[at];
    const back = () => setAt(value => value - 1);
    const nextButton = <button type="button" className="wob-next" onClick={() => setAt(value => value + 1)}>{at === screens.length - 1 ? tr("ดูผลลัพธ์") : tr("ถัดไป")}</button>;
    const options = screen.count ? Array.from({ length: screen.count.max + 1 }, (_, n) => n) : [];
    stage = (
      <div className="wob-q" data-testid="tax-estimate-ask">
        <header className="wob-q-head">
          {mobile && <button type="button" className="wob-round" onClick={back} aria-label={tr("ย้อนกลับ")}><ArrowLeft size={18} strokeWidth={2.2} /></button>}
          <span className="wob-bar" role="progressbar" aria-valuemin={1} aria-valuemax={screens.length} aria-valuenow={at + 1} aria-label={tr("ข้อ {0} จาก {1}", at + 1, screens.length)}
            style={{ '--wob-steps': screens.length } as React.CSSProperties}>{screens.map((item, index) => <i key={item.id} className={index <= at ? 'is-on' : ''} />)}</span>
          {closeButton}
        </header>
        <div className="wob-q-body">
          <div className="tge-live-row"><p className={`tge-live${verdict.good ? ' is-good' : ''}`} data-testid="tax-estimate-live" aria-live="polite"><span>{verdict.words}</span><b>{formatCurrency(shownTax)}</b></p></div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.section key={screen.id} className="wob-q-step" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
              <p className="wob-q-num">{tr("ข้อ {0} จาก {1}", at + 1, screens.length)}</p>
              <h2 id={titleId} className="wob-q-title" aria-label={screen.ask}><Rising text={screen.ask} /></h2>
              <p className="wob-q-sub">{screen.why}</p>
              {screen.fields && (
                <div className="tge-fields">{screen.fields.map(field => (
                  <label key={field.key} className={`tge-field${extras[field.key] ? ' is-filled' : ''}`}>
                    <span className="tge-field-label">{field.label}<small>{field.hint}</small></span>
                    <span className="tge-field-box"><i aria-hidden="true">฿</i>
                      <input data-money inputMode="numeric" autoComplete="off" placeholder="0" value={extras[field.key] ? Number(extras[field.key]).toLocaleString('en-US') : ''} aria-label={field.label}
                        onChange={event => { const digits = event.target.value.replace(/\D/g, '').slice(0, 9); set(field.key, digits ? Number(digits) : undefined); }} /></span>
                  </label>
                ))}</div>
              )}
              {screen.count && (
                <ul className="tge-counts" role="radiogroup" aria-labelledby={titleId}>{options.map(n => {
                  const chosen = (extras[screen.count!.key] ?? 0) === n; const Icon = n === 0 ? UserRound : n === 1 ? screen.count!.icon : Users;
                  return (
                    <li key={n}><label className={`wob-tile tge-count${chosen ? ' is-picked' : ''}`}>
                      <input type="radio" className="wob-input" name={`tge-${screen.id}`} checked={chosen} onChange={() => undefined} onClick={() => set(screen.count!.key, n)} />
                      <span className="wob-ico" aria-hidden="true"><Icon size={19} strokeWidth={1.9} /></span>
                      <span className="wob-label">{n === 0 ? tr("ไม่มี") : n === screen.count!.max && screen.count!.key === 'children' ? tr("{0} คนขึ้นไป", n) : screen.count!.key === 'parents' ? tr("{0} ท่าน", n) : tr("{0} คน", n)}</span>
                    </label></li>
                  );
                })}</ul>
              )}
              {screen.yesNo && (
                <ul className={`wob-grid${mobile ? ' is-rows' : ''}`} role="radiogroup" aria-labelledby={titleId}>{[true, false].map(value => {
                  const chosen = extras[screen.yesNo!.key] === value;
                  return (
                    <li key={String(value)}><label className={`wob-tile${chosen ? ' is-picked' : ''}`}>
                      <input type="radio" className="wob-input" name={`tge-${screen.id}`} checked={chosen} onChange={() => undefined} onClick={() => set(screen.yesNo!.key, value)} />
                      <span className="wob-ico" aria-hidden="true">{value ? <HeartHandshake size={19} strokeWidth={1.9} /> : <UserRound size={19} strokeWidth={1.9} />}</span>
                      <span className="wob-label">{value ? screen.yesNo!.yes : screen.yesNo!.no}</span>
                      <span className="wob-tick is-radio" aria-hidden="true">{chosen && <Check size={13} strokeWidth={3.2} />}</span>
                    </label></li>
                  );
                })}</ul>
              )}
            </motion.section>
          </AnimatePresence>
          {!mobile && (
            <div className="wob-q-actions">
              <button type="button" className="wob-back" onClick={back}><ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />{tr("ย้อนกลับ")}</button>
              {nextButton}
            </div>
          )}
        </div>
        {mobile && <footer className="wob-q-foot">{nextButton}</footer>}
      </div>
    );
  }
  const summary = at === -1 || at >= screens.length;
  return createPortal(
    <motion.div className={`wob-stage tgi-stage${mobile ? ' is-phone' : ''}${summary ? ' is-name-step' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}
      initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
      <OnboardingBackdrop phone={mobile} still={reduce} quiet={!summary || mobile} name="" lit={LIT} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={at === -1 ? 'reveal' : at >= screens.length ? 'end' : 'ask'} className="wob-layer" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          {stage}
        </motion.div>
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}

const LIT: ReadonlySet<never> = new Set();
