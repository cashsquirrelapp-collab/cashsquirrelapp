import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, BadgeCheck, Briefcase, Building2, Camera, Check, CircleHelp, GraduationCap, HandCoins, Heart, Landmark, Megaphone, Mic, Palette, Receipt, ReceiptText, Scale, Store, User, Users, Video, Wallet, X, type LucideIcon } from 'lucide-react';
import { Mascot } from '../../components/mascot/Mascot';
import { OnboardingBackdrop } from '../onboarding/OnboardingBackdrop';
import { Rising } from '../onboarding/WelcomeOnboarding';
import '../onboarding/onboarding.css';
import { BUSINESS_VERSION, ENTITIES, INCOME_KINDS, VAT_ANSWERS, WORKS, isJuristic, type BusinessProfile, type EntityId, type IncomeKindId, type VatId, type WorkId } from '../../../../shared/businessProfile';
import { guideIncome } from '../../../../shared/taxGuide';
import { TAX_RULES } from '../../../../shared/taxRules';
import { tr, T } from '../../i18n/tr';

// เลขา asks before it tells (owner, 2026-12-03: "ทำไมมึงไม่ถามข้อมูลของยูเซอร์ก่อน ... มันอยู่ในกฎหมายข้อไหน ... คุณทำอาชีพอะไร"):
// one question at a time, a tap each, then what the answers mean in law (which section of income, how expenses are
// deducted, which returns) before the route is shown. The answers are the business profile the app already keeps
// (settings.business) plus two of the tax guide's own (married, a salary as well). No model call.
// The look is Welcome Onboarding's own (owner, same day, of that screen: "กูชอบ UI แบบนี้มากกว่า มันมีแอนิเมชัน ... ดูเจนซีดี"):
// the whole screen in white with its floating cards behind, words rising into place, glass tiles with a CI icon and a
// tick, the bar on top, and the answer in the flowing CI gradient beside the mascot. Its classes, not copies of them.

const ICONS: Record<string, LucideIcon> = {
  individual: User, partnership: Users, company: Building2,
  coach: Mic, teacher: GraduationCap, student: GraduationCap, creator: Video, design: Palette, licensed: Scale, agency: Megaphone, production: Camera, other: Briefcase,
  per_job: HandCoins, own_business: Store, profession: Landmark, both: Wallet, unsure: CircleHelp,
  no: Briefcase, yes: BadgeCheck, single: User, married: Heart,
};
const VAT_ICONS: Record<string, LucideIcon> = { no: Receipt, yes: ReceiptText, unsure: CircleHelp };

export function usePhone(): boolean {
  const [phone, setPhone] = React.useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 743px)').matches);
  React.useEffect(() => {
    const query = window.matchMedia('(max-width: 743px)');
    const on = () => setPhone(query.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, []);
  return phone;
}

export interface InterviewResult { profile: BusinessProfile; married: boolean; salary: boolean }
type StepId = 'entity' | 'work' | 'income' | 'salary' | 'married' | 'vat';
interface Answers { entity: EntityId | null; work: WorkId | null; income: IncomeKindId | null; salary: boolean | null; married: boolean | null; vat: VatId | null }

/** The way of being paid most people in this line of work have, marked แนะนำ (the person still chooses). */
const usualIncome = (work: WorkId | null): IncomeKindId | null => work === 'licensed' ? 'profession' : work === 'agency' || work === 'production' ? 'own_business' : work ? 'per_job' : null;

export function TaxInterview({ profile, married, salary, be, revenue, onDone, onCancel }: {
  profile: BusinessProfile | null; married: boolean; salary: boolean; be: number;
  /** Money received this year, to fill the profile's revenue band without asking. */
  revenue: number;
  onDone: (result: InterviewResult) => void; onCancel?: () => void;
}) {
  const [answers, setAnswers] = React.useState<Answers>({ entity: profile?.entity ?? null, work: profile?.work ?? null, income: profile?.income ?? null,
    salary: profile ? salary : null, married: profile ? married : null, vat: profile?.vat ?? null });
  const [at, setAt] = React.useState(0);
  const juristic = isJuristic(answers.entity);
  const steps: StepId[] = juristic ? ['entity', 'vat'] : ['entity', 'work', 'income', 'salary', 'married', 'vat'];
  const step = steps[Math.min(at, steps.length - 1)];
  const done = at >= steps.length;
  const suggested = usualIncome(answers.work);

  const questions: Record<StepId, { ask: string; why: string; options: { id: string; label: string; hint?: string; chosen: boolean; pick: () => void; tag?: string }[] }> = {
    entity: { ask: tr("รับงานในนามใครครับ"), why: tr("บุคคลธรรมดากับนิติบุคคลเสียภาษีคนละแบบ"),
      options: ENTITIES.filter(item => item.id !== 'accounting_office').map(item => ({ id: item.id, label: tr(item.label), chosen: answers.entity === item.id, pick: () => setAnswers(a => ({ ...a, entity: item.id })) })) },
    work: { ask: tr("งานหลักของคุณคืออะไรครับ"), why: tr("อาชีพช่วยบอกได้ว่ารายได้ของคุณมักเป็นเงินได้ประเภทไหน"),
      options: WORKS.map(item => ({ id: item.id, label: tr(item.label), chosen: answers.work === item.id, pick: () => setAnswers(a => ({ ...a, work: item.id })) })) },
    income: { ask: tr("ส่วนใหญ่ได้เงินแบบไหนครับ"), why: tr("ข้อนี้กำหนดว่ารายได้อยู่ในมาตรา 40 ข้อไหน หักค่าใช้จ่ายได้เท่าไร และต้องยื่นครึ่งปีหรือไม่"),
      options: INCOME_KINDS.map(item => ({ id: item.id, label: tr(item.label), hint: item.hint ? tr(item.hint) : undefined, chosen: answers.income === item.id,
        tag: item.id === suggested ? tr("พบบ่อยในอาชีพนี้") : undefined, pick: () => setAnswers(a => ({ ...a, income: item.id })) })) },
    salary: { ask: tr("มีเงินเดือนประจำจากนายจ้างด้วยไหมครับ"), why: tr("เงินเดือนเป็นเงินได้ 40(1) ต้องนำมารวมตอนยื่นประจำปี"),
      options: [{ id: 'no', label: tr("ไม่มี รับงานอย่างเดียว"), chosen: answers.salary === false, pick: () => setAnswers(a => ({ ...a, salary: false })) },
        { id: 'yes', label: tr("มี ทำงานประจำด้วย"), chosen: answers.salary === true, pick: () => setAnswers(a => ({ ...a, salary: true })) }] },
    married: { ask: tr("สถานะของคุณครับ"), why: tr("เกณฑ์รายได้ที่ต้องยื่นภาษีของคนโสดกับคนมีคู่สมรสไม่เท่ากัน"),
      options: [{ id: 'single', label: tr("โสด"), chosen: answers.married === false, pick: () => setAnswers(a => ({ ...a, married: false })) },
        { id: 'married', label: tr("มีคู่สมรส"), chosen: answers.married === true, pick: () => setAnswers(a => ({ ...a, married: true })) }] },
    vat: { ask: tr("จดทะเบียนภาษีมูลค่าเพิ่ม (VAT) แล้วหรือยังครับ"), why: tr("ถ้าจดแล้วต้องยื่น ภ.พ.30 ทุกเดือน ถ้ายังไม่จด เราจะคอยดูให้ว่าใกล้เกณฑ์ 1.8 ล้านบาทหรือยัง"),
      options: VAT_ANSWERS.map(item => ({ id: item.id, label: tr(item.label), chosen: answers.vat === item.id, pick: () => setAnswers(a => ({ ...a, vat: item.id })) })) },
  };

  const finish = () => {
    if (!answers.entity || !answers.vat) return;
    const next: BusinessProfile = { version: BUSINESS_VERSION, entity: answers.entity, vat: answers.vat, work: answers.work ?? profile?.work ?? 'other',
      income: juristic ? 'own_business' : answers.income ?? 'unsure', pays: profile?.pays ?? [],
      revenue: profile?.revenue ?? (revenue > 1_800_000 ? 'over_1_8m' : revenue >= 1_000_000 ? '1m_to_1_8m' : 'under_1m'), updated_at: new Date().toISOString() };
    onDone({ profile: next, married: answers.married === true, salary: answers.salary === true });
  };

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
  const closeButton = onCancel && <button type="button" className="wob-round wob-close" onClick={onCancel} aria-label={tr("ปิด")}><X size={17} strokeWidth={2.2} /></button>;
  const progress = (
    <span className="wob-bar" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={Math.min(at + 1, steps.length)}
      aria-label={tr("ข้อ {0} จาก {1}", Math.min(at + 1, steps.length), steps.length)} style={{ '--wob-steps': steps.length } as React.CSSProperties}>
      {steps.map((id, index) => <i key={id} className={index <= at ? 'is-on' : ''} />)}
    </span>
  );

  let stage: React.ReactNode;
  if (done) {
    // What the answers mean in law, before the route.
    const income = guideIncome({ income: juristic ? 'own_business' : answers.income ?? 'unsure' });
    const rule = income === 'mixed' || income === 'unsure' ? null : TAX_RULES[be]?.expenses[income];
    const half = income === '40(6)' || income === '40(8)' || income === 'mixed';
    const headline = juristic ? tr("นิติบุคคล") : income === 'mixed' ? tr("เงินได้ 40(2) และ 40(8)") : income === 'unsure' ? tr("เงินได้ 40(2) ไปก่อน") : tr("เงินได้มาตรา {0}", income);
    const rows: [string, string][] = juristic ? [
      [tr("ประเภทผู้เสียภาษี"), tr("นิติบุคคล เสียภาษีเงินได้นิติบุคคล")],
      [tr("แบบที่ต้องยื่น"), tr("ภ.ง.ด.50 ประจำปี และ ภ.ง.ด.51 ครึ่งปี ดูกำหนดที่ ปฏิทิน › ยื่นภาษี")],
    ] : [
      [tr("ประเภทผู้เสียภาษี"), tr("บุคคลธรรมดา เสียภาษีเงินได้บุคคลธรรมดา")],
      [tr("รายได้ของคุณตามกฎหมาย"), income === 'mixed' ? tr("มีทั้งเงินได้มาตรา 40(2) และ 40(8) แห่งประมวลรัษฎากร")
        : income === 'unsure' ? tr("ยังไม่ชัด: ดูช่อง “ประเภทเงินได้” ในใบ 50 ทวิ คิดแบบมาตรา 40(2) ไปก่อน") : tr("เงินได้พึงประเมินตามมาตรา {0} แห่งประมวลรัษฎากร", income)],
      ...(rule ? [[tr("หักค่าใช้จ่ายได้"), tr(rule.note)] as [string, string]] : []),
      ...(answers.salary ? [[tr("เงินเดือนประจำ"), tr("เป็นเงินได้มาตรา 40(1) นำมารวมยื่นในแบบเดียวกัน")] as [string, string]] : []),
      [tr("แบบที่ต้องยื่น"), half ? tr("ภ.ง.ด.94 ครึ่งปี (ก.ค. ถึง ก.ย.) และ ภ.ง.ด.90 ประจำปี (ม.ค. ถึง มี.ค.)") : tr("ภ.ง.ด.90 ประจำปี ปีละครั้ง (ม.ค. ถึง มี.ค.) ไม่ต้องยื่นครึ่งปี")],
      [tr("ภาษีมูลค่าเพิ่ม"), answers.vat === 'yes' ? tr("จดแล้ว ยื่น ภ.พ.30 ทุกเดือน") : tr("ยังไม่ต้อง จนกว่ารายรับจะเกิน 1.8 ล้านบาทต่อปี")],
    ];
    stage = (
      <div className="wob-name tgi-result-stage" data-testid="tax-interview-result">
        {closeButton && <div className="wob-name-top">{closeButton}</div>}
        <div className="wob-name-center">
          <div className="wob-hello">
            <p className="wob-hello-line"><span className="wob-hello-words"><Rising text={tr("คุณอยู่ใน")} flowLast={false} /></span>
              <span className="wob-mascot" aria-hidden="true"><Mascot mood="happy" gear="headset" animated={false} size={mobile ? 58 : 92} viewBox="10 14 82 82" /></span></p>
            <p className="wob-hello-name"><span className="wob-name-in"><span className="wob-flow">{headline}</span></span></p>
          </div>
          <div className="wob-name-form">
            <h2 id={titleId} className="wob-ask">{tr("จากคำตอบ สรุปได้แบบนี้ครับ")}</h2>
            <dl className="tgi-result">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <div className="wob-q-actions tgi-result-actions">
              <button type="button" className="wob-back" onClick={() => setAt(steps.length - 1)}><ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />{tr("ย้อนกลับ")}</button>
              <button type="button" className="wob-next" onClick={finish} data-testid="tax-interview-finish">{tr("ดูเส้นทางภาษีของฉัน")}</button>
            </div>
          </div>
        </div>
      </div>
    );
  } else {
    const q = questions[step];
    const answered = q.options.some(option => option.chosen);
    const back = () => setAt(value => Math.max(0, value - 1));
    const nextButton = <button type="button" className="wob-next" onClick={() => setAt(value => value + 1)} disabled={!answered}>{tr("ถัดไป")}</button>;
    stage = (
      <div className="wob-q" data-testid="tax-interview">
        <header className="wob-q-head">
          {mobile && at > 0 && <button type="button" className="wob-round" onClick={back} aria-label={tr("ย้อนกลับ")}><ArrowLeft size={18} strokeWidth={2.2} /></button>}
          {progress}
          {closeButton || <span className="wob-skip-gap" aria-hidden="true" />}
        </header>
        <div className="wob-q-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.section key={step} className="wob-q-step" initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
              <p className="wob-q-num">{at === steps.length - 1 ? tr("ข้อสุดท้าย") : tr("ข้อ {0} จาก {1}", at + 1, steps.length)}</p>
              <h2 id={titleId} className="wob-q-title" aria-label={q.ask}><Rising text={q.ask} /></h2>
              <p className="wob-q-sub">{q.why}</p>
              <ul className={`wob-grid${mobile ? ' is-rows' : ''}`} role="radiogroup" aria-labelledby={titleId}>
                {q.options.map(option => {
                  const Icon = (step === 'vat' ? VAT_ICONS[option.id] : ICONS[option.id]) ?? Briefcase;
                  return (
                    <li key={option.id}>
                      <label className={`wob-tile${option.chosen ? ' is-picked' : ''}`}>
                        <input type="radio" className="wob-input" name={`tgi-${step}`} checked={option.chosen} onChange={() => undefined}
                          onClick={() => { option.pick(); window.setTimeout(() => setAt(value => value + 1), 260); }} />
                        <span className="wob-ico" aria-hidden="true"><Icon size={mobile ? 21 : 19} strokeWidth={1.9} /></span>
                        <span className="wob-label">{option.label}{(option.hint || option.tag) && <small>{[option.tag, option.hint].filter(Boolean).join(' · ')}</small>}</span>
                        <span className="wob-tick is-radio" aria-hidden="true">{option.chosen && <Check size={13} strokeWidth={3.2} />}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </motion.section>
          </AnimatePresence>
          {!mobile && (
            <div className="wob-q-actions">
              {at > 0 ? <button type="button" className="wob-back" onClick={back}><ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />{tr("ย้อนกลับ")}</button> : <span />}
              {nextButton}
            </div>
          )}
        </div>
        {mobile && <footer className="wob-q-foot">{nextButton}</footer>}
      </div>
    );
  }

  return createPortal(
    <motion.div className={`wob-stage tgi-stage${mobile ? ' is-phone' : ''}${done ? ' is-name-step' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}
      initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
      <OnboardingBackdrop phone={mobile} still={reduce} quiet={!done || mobile} name="" lit={LIT} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={done ? 'result' : 'questions'} className="wob-layer" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          {stage}
        </motion.div>
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}

const LIT: ReadonlySet<never> = new Set();
