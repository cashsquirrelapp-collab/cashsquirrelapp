import React from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { BUSINESS_VERSION, ENTITIES, INCOME_KINDS, VAT_ANSWERS, WORKS, isJuristic, type BusinessProfile, type EntityId, type IncomeKindId, type VatId, type WorkId } from '../../../../shared/businessProfile';
import { guideIncome } from '../../../../shared/taxGuide';
import { TAX_RULES } from '../../../../shared/taxRules';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { tr, T } from '../../i18n/tr';

// เลขา asks before it tells (owner, 2026-12-03: "ทำไมมึงไม่ถามข้อมูลของยูเซอร์ก่อน ... มันอยู่ในกฎหมายข้อไหน ... คุณทำอาชีพอะไร"):
// one question at a time, a tap each, then what the answers mean in law (which section of income, how expenses are
// deducted, which returns) before the route is shown. The answers are the business profile the app already keeps
// (settings.business) plus two of the tax guide's own (married, a salary as well). No model call.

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
      options: ENTITIES.filter(item => item.id !== 'accounting_office').map(item => ({ id: item.id, label: T(item.label), chosen: answers.entity === item.id, pick: () => setAnswers(a => ({ ...a, entity: item.id })) })) },
    work: { ask: tr("งานหลักของคุณคืออะไรครับ"), why: tr("อาชีพช่วยบอกได้ว่ารายได้ของคุณมักเป็นเงินได้ประเภทไหน"),
      options: WORKS.map(item => ({ id: item.id, label: T(item.label), chosen: answers.work === item.id, pick: () => setAnswers(a => ({ ...a, work: item.id })) })) },
    income: { ask: tr("ส่วนใหญ่ได้เงินแบบไหนครับ"), why: tr("ข้อนี้กำหนดว่ารายได้อยู่ในมาตรา 40 ข้อไหน หักค่าใช้จ่ายได้เท่าไร และต้องยื่นครึ่งปีหรือไม่"),
      options: INCOME_KINDS.map(item => ({ id: item.id, label: T(item.label), hint: item.hint ? T(item.hint) : undefined, chosen: answers.income === item.id,
        tag: item.id === suggested ? tr("พบบ่อยในอาชีพนี้") : undefined, pick: () => setAnswers(a => ({ ...a, income: item.id })) })) },
    salary: { ask: tr("มีเงินเดือนประจำจากนายจ้างด้วยไหมครับ"), why: tr("เงินเดือนเป็นเงินได้ 40(1) ต้องนำมารวมตอนยื่นประจำปี"),
      options: [{ id: 'no', label: tr("ไม่มี รับงานอย่างเดียว"), chosen: answers.salary === false, pick: () => setAnswers(a => ({ ...a, salary: false })) },
        { id: 'yes', label: tr("มี ทำงานประจำด้วย"), chosen: answers.salary === true, pick: () => setAnswers(a => ({ ...a, salary: true })) }] },
    married: { ask: tr("สถานะของคุณครับ"), why: tr("เกณฑ์รายได้ที่ต้องยื่นภาษีของคนโสดกับคนมีคู่สมรสไม่เท่ากัน"),
      options: [{ id: 'single', label: tr("โสด"), chosen: answers.married === false, pick: () => setAnswers(a => ({ ...a, married: false })) },
        { id: 'married', label: tr("มีคู่สมรส"), chosen: answers.married === true, pick: () => setAnswers(a => ({ ...a, married: true })) }] },
    vat: { ask: tr("จดทะเบียนภาษีมูลค่าเพิ่ม (VAT) แล้วหรือยังครับ"), why: tr("ถ้าจดแล้วต้องยื่น ภ.พ.30 ทุกเดือน ถ้ายังไม่จด เราจะคอยดูให้ว่าใกล้เกณฑ์ 1.8 ล้านบาทหรือยัง"),
      options: VAT_ANSWERS.map(item => ({ id: item.id, label: T(item.label), chosen: answers.vat === item.id, pick: () => setAnswers(a => ({ ...a, vat: item.id })) })) },
  };

  const finish = () => {
    if (!answers.entity || !answers.vat) return;
    const next: BusinessProfile = { version: BUSINESS_VERSION, entity: answers.entity, vat: answers.vat, work: answers.work ?? profile?.work ?? 'other',
      income: juristic ? 'own_business' : answers.income ?? 'unsure', pays: profile?.pays ?? [],
      revenue: profile?.revenue ?? (revenue > 1_800_000 ? 'over_1_8m' : revenue >= 1_000_000 ? '1m_to_1_8m' : 'under_1m'), updated_at: new Date().toISOString() };
    onDone({ profile: next, married: answers.married === true, salary: answers.salary === true });
  };

  if (done) {
    // What the answers mean in law, before the route.
    const income = guideIncome({ income: juristic ? 'own_business' : answers.income ?? 'unsure' });
    const rule = income === 'mixed' || income === 'unsure' ? null : TAX_RULES[be]?.expenses[income];
    const half = income === '40(6)' || income === '40(8)' || income === 'mixed';
    const rows: [string, string][] = juristic ? [
      [tr("ประเภทผู้เสียภาษี"), tr("นิติบุคคล เสียภาษีเงินได้นิติบุคคล")],
      [tr("แบบที่ต้องยื่น"), tr("ภ.ง.ด.50 ประจำปี และ ภ.ง.ด.51 ครึ่งปี ดูกำหนดที่ ปฏิทิน › ยื่นภาษี")],
    ] : [
      [tr("ประเภทผู้เสียภาษี"), tr("บุคคลธรรมดา เสียภาษีเงินได้บุคคลธรรมดา")],
      [tr("รายได้ของคุณตามกฎหมาย"), income === 'mixed' ? tr("มีทั้งเงินได้มาตรา 40(2) และ 40(8) แห่งประมวลรัษฎากร")
        : income === 'unsure' ? tr("ยังไม่ชัด: ดูช่อง “ประเภทเงินได้” ในใบ 50 ทวิ คิดแบบมาตรา 40(2) ไปก่อน") : tr("เงินได้พึงประเมินตามมาตรา {0} แห่งประมวลรัษฎากร", income)],
      ...(rule ? [[tr("หักค่าใช้จ่ายได้"), T(rule.note)] as [string, string]] : []),
      ...(answers.salary ? [[tr("เงินเดือนประจำ"), tr("เป็นเงินได้มาตรา 40(1) นำมารวมยื่นในแบบเดียวกัน")] as [string, string]] : []),
      [tr("แบบที่ต้องยื่น"), half ? tr("ภ.ง.ด.94 ครึ่งปี (ก.ค. ถึง ก.ย.) และ ภ.ง.ด.90 ประจำปี (ม.ค. ถึง มี.ค.)") : tr("ภ.ง.ด.90 ประจำปี ปีละครั้ง (ม.ค. ถึง มี.ค.) ไม่ต้องยื่นครึ่งปี")],
      [tr("ภาษีมูลค่าเพิ่ม"), answers.vat === 'yes' ? tr("จดแล้ว ยื่น ภ.พ.30 ทุกเดือน") : tr("ยังไม่ต้อง จนกว่ารายรับจะเกิน 1.8 ล้านบาทต่อปี")],
    ];
    return (
      <div className="tgi" data-testid="tax-interview-result">
        <div className="tgi-ask">
          <img className="tgi-char" src="/plans/outfit-plus-v1.png" alt="" aria-hidden="true" width={520} height={484} decoding="async" />
          <div className="tgi-bubble"><p className="tgi-q">{tr("จากคำตอบ สรุปได้แบบนี้ครับ")}</p><p className="tgi-why">{tr("ตรวจดูก่อน ถ้าไม่ตรงกดย้อนกลับไปแก้ได้")}</p></div>
        </div>
        <dl className="tgi-result">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        <div className="tgi-actions">
          <button type="button" className={uiSecondaryButton} onClick={() => setAt(steps.length - 1)}><ArrowLeft size={16} aria-hidden="true" />{tr("ย้อนกลับ")}</button>
          <button type="button" className={uiPrimaryButton} onClick={finish} data-testid="tax-interview-finish">{tr("ดูเส้นทางภาษีของฉัน")}<ArrowRight size={16} aria-hidden="true" /></button>
        </div>
      </div>
    );
  }

  const q = questions[step];
  const answered = q.options.some(option => option.chosen);
  return (
    <div className="tgi" data-testid="tax-interview">
      <div className="tgi-progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-label={tr("ข้อ {0} จาก {1}", at + 1, steps.length)}>
        {steps.map((id, index) => <i key={id} className={index < at ? 'is-done' : index === at ? 'is-now' : ''} />)}
        <span>{tr("ข้อ {0} จาก {1}", at + 1, steps.length)}</span>
      </div>
      <div className="tgi-ask">
        <img className="tgi-char" src="/plans/outfit-plus-v1.png" alt="" aria-hidden="true" width={520} height={484} decoding="async" />
        <div className="tgi-bubble"><p className="tgi-q" id="tgi-q">{q.ask}</p><p className="tgi-why">{q.why}</p></div>
      </div>
      <div className="tgi-options" role="radiogroup" aria-labelledby="tgi-q">
        {q.options.map(option => (
          <button key={option.id} type="button" role="radio" aria-checked={option.chosen} className="tgi-option"
            onClick={() => { option.pick(); window.setTimeout(() => setAt(value => value + 1), 180); }}>
            <span className="tgi-option-words"><b>{option.label}</b>{option.hint && <small>{option.hint}</small>}</span>
            {option.tag && <em>{option.tag}</em>}
            <span className="tgi-radio" aria-hidden="true">{option.chosen && <Check size={14} strokeWidth={3} />}</span>
          </button>
        ))}
      </div>
      <div className="tgi-actions">
        {at > 0 ? <button type="button" className={uiSecondaryButton} onClick={() => setAt(value => value - 1)}><ArrowLeft size={16} aria-hidden="true" />{tr("ย้อนกลับ")}</button>
          : onCancel ? <button type="button" className={uiSecondaryButton} onClick={onCancel}>{tr("ยกเลิก")}</button> : <span />}
        {answered && <button type="button" className={uiSecondaryButton} onClick={() => setAt(value => value + 1)}>{tr("ถัดไป")}<ArrowRight size={16} aria-hidden="true" /></button>}
      </div>
    </div>
  );
}
