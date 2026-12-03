import React from 'react';
import { ArrowRight, BellRing, BookOpen, CalendarClock, CalendarDays, ChartColumn, Check, ChevronDown, CircleCheck, ExternalLink, FileText, Info, Lightbulb, Percent, SquareCheckBig, TriangleAlert, User, Users, Wallet, SlidersHorizontal } from 'lucide-react';
import type { AppSettings, Job } from '../../../../shared/types';
import { readBusinessProfile, WORKS } from '../../../../shared/businessProfile';
import { taxReceiptSummaryForYear } from '../../../../shared/tax';
import { hasGuideExtras, taxGuide, type GuideExtras, type GuideReturn, type TaxGuideInput } from '../../../../shared/taxGuide';
import { paidYearOf, wht50StatusOf } from '../../../../shared/vaultStatus';
import { uiSurface, uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { dateLocale, formatCurrency } from '../../utils';
import { TaxInterview, type InterviewResult } from './TaxInterview';
import { TaxEstimateFlow } from './TaxEstimateFlow';
import { useVaultMaybe } from '../vault/VaultProvider';
import { tr, T } from '../../i18n/tr';
import './taxGuide.css';

// พาไปยื่นภาษี (owner, 2026-12-03: "ให้คนที่ไม่รู้ภาษี ... นำพาเขาไปจ่ายอย่างถูกต้อง ได้ยื่นได้ง่าย"): above the tax page's own
// calculator, in a beginner's order: what must I file and by when, about how much, what to get ready, and whether VAT is
// near. Everything comes from shared/taxGuide.ts (the verified rule table and the tested estimator); no model is called,
// so showing it costs nothing. One layout that flows: two columns on computers and iPads, one on phones.

const E_FILING = 'https://efiling.rd.go.th/rd-cms/';
const todayBangkok = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const day = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

export function TaxGuide({ jobs, settings, taxYear, onUpdateSettings }: {
  jobs: Job[]; settings: AppSettings; taxYear: number; onUpdateSettings: (settings: AppSettings) => void;
}) {
  const vault = useVaultMaybe();
  // The first visit opens the questions by themselves; closed, a card offers them again.
  const [asking, setAsking] = React.useState(() => !readBusinessProfile(settings.business));
  const profile = readBusinessProfile(settings.business);
  const married = settings.taxGuide?.married === true;
  const receipts = React.useMemo(() => taxReceiptSummaryForYear(jobs, taxYear), [jobs, taxYear]);
  // 50 ทวิ still waited for, among the jobs paid in this tax year.
  const missing = React.useMemo(() => (vault ? jobs.filter(job => paidYearOf(job) === taxYear && wht50StatusOf(job, vault.files) === 'waiting').length : 0), [jobs, taxYear, vault]);
  const extras = settings.taxGuide?.extras;
  const input: TaxGuideInput = { profile, married, taxYear, today: todayBangkok(), missingCertificates: missing, extras,
    receipts: { firstHalf: { gross: receipts.firstHalf.gross, wht: receipts.firstHalf.wht }, fullYear: { gross: receipts.fullYear.gross, wht: receipts.fullYear.wht } } };
  const guide = taxGuide(input);
  const salary = settings.taxGuide?.salary === true;
  const refined = hasGuideExtras(extras, married);
  // After the answers, the figure (TaxEstimateFlow): 'reveal' from the interview, 'refine' from the page's own button.
  const [figure, setFigure] = React.useState<null | 'reveal' | 'refine'>(null);
  const saveInterview = (result: InterviewResult) => {
    onUpdateSettings({ ...settings, business: result.profile, taxGuide: { ...settings.taxGuide, married: result.married, salary: result.salary } });
    setAsking(false);
    if (taxGuide({ ...input, profile: result.profile, married: result.married, extras: {} }).estimate) setFigure('reveal');
  };
  const saveExtras = (next: GuideExtras) => { onUpdateSettings({ ...settings, taxGuide: { ...settings.taxGuide, extras: next } }); setFigure(null); };
  const computeFigure = React.useCallback((answers: GuideExtras) => taxGuide({ ...input, extras: answers }).estimate,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, married, taxYear, missing, receipts]);
  const incomeWords: Record<string, string> = {
    '40(2)': tr("รับงานเป็นครั้งจากผู้ว่าจ้าง (เงินได้ 40(2))"),
    '40(6)': tr("วิชาชีพอิสระ (เงินได้ 40(6))"),
    '40(8)': tr("กิจการของตัวเอง (เงินได้ 40(8))"),
    mixed: tr("มีทั้งรับงานเป็นครั้งและกิจการของตัวเอง"),
    unsure: tr("ยังไม่แน่ใจประเภทเงินได้"),
  };

  const verdict = (item: GuideReturn) => item.must === true ? { tone: 'must', text: tr("ต้องยื่น") }
    : item.must === 'spouse' ? { tone: 'check', text: tr("ขึ้นกับรายได้ของคู่สมรส") }
    : item.must === 'check' ? { tone: 'check', text: tr("ควรตรวจ") }
    : { tone: 'free', text: tr("ยังไม่ถึงเกณฑ์ต้องยื่น") };
  const when = (item: GuideReturn) => item.phase === 'before' ? tr("เปิดให้ยื่น {0} ถึง {1}", day(item.opens), day(item.paperDue))
    : item.phase === 'open' ? (item.daysLeft === 0 ? tr("วันนี้วันสุดท้าย ({0})", day(item.paperDue)) : tr("ยื่นได้แล้ว เหลืออีก {0} วัน ถึง {1}", item.daysLeft ?? 0, day(item.paperDue)))
    : tr("เลยกำหนด {0} แล้ว", day(item.paperDue));

  const returnCard = (item: GuideReturn) => {
    const v = verdict(item);
    const yearly = item.form === 'pnd90';
    return (
      <article key={item.form} className={`tg-ret is-${v.tone}`} data-testid={`tax-guide-${item.form}`}>
        <div className="tg-ret-top"><span className="tg-ret-icon" aria-hidden="true">{yearly ? <FileText size={18} /> : <CalendarDays size={18} />}</span><span className="tg-ret-tag">{v.text}</span></div>
        <h3 className="tg-ret-title">{yearly ? tr("ยื่นภาษีประจำปี (ภ.ง.ด.90)") : tr("ยื่นภาษีครึ่งปี (ภ.ง.ด.94)")}</h3>
        <p className="tg-ret-line"><CalendarClock size={15} aria-hidden="true" /><span>{when(item)}</span></p>
        <p className="tg-ret-line is-soft"><Info size={15} aria-hidden="true" /><span>{item.onlineDueText ? tr("ยื่นออนไลน์ได้ถึง {0}", item.onlineDueText) : tr("วันสุดท้ายของการยื่นออนไลน์ กรมสรรพากรยังไม่ประกาศ ยึด {0} ไว้ก่อน", item.paperDueText)}</span></p>
        <p className="tg-ret-why">{yearly
          ? (item.must === true ? tr("ปีนี้รับเงินแล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่น แม้คำนวณแล้วไม่มีภาษีต้องจ่ายก็ต้องยื่น", formatCurrency(item.income), formatCurrency(item.threshold))
            : item.must === 'spouse' ? tr("ปีนี้รับเงินแล้ว {0} เกณฑ์ของผู้มีคู่สมรสนับรายได้สองคนรวมกัน {1}", formatCurrency(item.income), formatCurrency(item.threshold))
            : tr("ปีนี้รับเงินแล้ว {0} ยังไม่เกินเกณฑ์ {1}", formatCurrency(item.income), formatCurrency(item.threshold)))
          : (item.must === 'check' ? tr("เงินที่รับช่วง ม.ค. ถึง มิ.ย. รวม {0} นับเฉพาะส่วนที่เป็นกิจการของตัวเองหรือวิชาชีพอิสระ ถ้าส่วนนั้นเกิน {1} ต้องยื่น", formatCurrency(item.income), formatCurrency(item.threshold))
            : item.must === true ? tr("รับเงินช่วง ม.ค. ถึง มิ.ย. แล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่นครึ่งปี ภาษีที่จ่ายรอบนี้นำไปหักตอนยื่นประจำปีได้", formatCurrency(item.income), formatCurrency(item.threshold))
            : tr("รับเงินช่วง ม.ค. ถึง มิ.ย. {0} ยังไม่เกินเกณฑ์ {1}", formatCurrency(item.income), formatCurrency(item.threshold)))}</p>
        {item.must === true && <p className="tg-ret-line is-soft"><TriangleAlert size={15} aria-hidden="true" /><span>{item.phase === 'past' ? tr("ถ้ายังไม่ได้ยื่น ยื่นย้อนหลังได้ที่กรมสรรพากร อาจมีค่าปรับและเงินเพิ่ม ยิ่งยื่นเร็วยิ่งน้อย") : tr("หากไม่ยื่น อาจมีค่าปรับและเงินเพิ่ม")}</span></p>}
      </article>
    );
  };

  // The year's stops: recording, the half-year return (only for some), the yearly return.
  const today = todayBangkok();
  const road = guide.status === 'ready' && guide.annual ? [
    { id: 'record', n: 1, when: tr("ตลอดปี"), title: tr("จดงานและเก็บใบ 50 ทวิ"), note: guide.certificates.missing > 0 ? tr("ยังขาด {0} ใบ", guide.certificates.missing) : tr("ครบแล้ว"),
      state: today > `${taxYear}-12-31` ? 'done' : 'now' },
    { id: 'half', n: 2, when: tr("ก.ค. ถึง ก.ย."), title: tr("ยื่นครึ่งปี"), note: !guide.half ? tr("คุณไม่ต้องยื่น") : guide.half.must === true ? tr("ต้องยื่น") : guide.half.must === false ? tr("ยังไม่ถึงเกณฑ์") : tr("ควรตรวจ"),
      state: !guide.half || guide.half.must === false ? 'skip' : guide.half.phase === 'open' ? 'now' : guide.half.phase === 'past' ? 'done' : 'next' },
    { id: 'year', n: 3, when: tr("ม.ค. ถึง มี.ค. ปีถัดไป"), title: tr("ยื่นประจำปี"), note: guide.annual.must === false ? tr("ยังไม่ถึงเกณฑ์") : guide.annual.daysLeft !== null ? tr("เหลืออีก {0} วัน", guide.annual.daysLeft) : tr("เลยกำหนดแล้ว"),
      state: guide.annual.phase === 'open' ? 'now' : guide.annual.phase === 'past' ? 'done' : 'next' },
  ] : [];
  const estimate = guide.estimate;
  // Last year beside this year (the owner's design): the same estimate from last year's receipts, when its rules are known.
  const lastReceipts = React.useMemo(() => taxReceiptSummaryForYear(jobs, taxYear - 1), [jobs, taxYear]);
  const last = taxGuide({ profile, married, taxYear: taxYear - 1, today, missingCertificates: 0,
    receipts: { firstHalf: { gross: lastReceipts.firstHalf.gross, wht: lastReceipts.firstHalf.wht }, fullYear: { gross: lastReceipts.fullYear.gross, wht: lastReceipts.fullYear.wht } } }).estimate;
  const [term, setTerm] = React.useState(0);
  const terms: [string, string][] = [
    [tr("ภ.ง.ด.90"), tr("แบบยื่นภาษีประจำปีของคนที่มีรายได้อื่นนอกจากเงินเดือน ยื่นปีละครั้ง ช่วง ม.ค. ถึง มี.ค. ของปีถัดไป")],
    [tr("ภ.ง.ด.94"), tr("แบบยื่นภาษีครึ่งปี สำหรับคนที่มีกิจการของตัวเอง ค่าเช่า หรือวิชาชีพอิสระ ยื่นช่วง ก.ค. ถึง ก.ย. คนที่รับงานเป็นครั้งจากผู้ว่าจ้างไม่ต้องยื่นแบบนี้")],
    [tr("เงินได้ 40(2) กับ 40(8)"), tr("40(2) คือค่าจ้างจากการรับทำงานให้ผู้ว่าจ้าง หักค่าใช้จ่ายได้ครึ่งหนึ่งแต่ไม่เกิน 100,000 บาท ส่วน 40(8) คือรายได้จากกิจการของตัวเอง ดูประเภทที่ผู้จ่ายเงินระบุในใบ 50 ทวิ ได้")],
    [tr("หัก ณ ที่จ่าย และใบ 50 ทวิ"), tr("ภาษีที่ผู้ว่าจ้างหักไว้ตอนจ่ายเงินและนำส่งกรมสรรพากรแทนเรา ใบ 50 ทวิ คือหลักฐานว่าถูกหักไปเท่าไร ใช้หักออกจากภาษีที่ต้องจ่ายตอนยื่น")],
    [tr("ค่าลดหย่อน"), tr("รายการที่กฎหมายให้นำมาหักก่อนคิดภาษี เช่น ลดหย่อนส่วนตัว 60,000 บาท ประกันชีวิต ประกันสังคม ยิ่งมีมาก ภาษียิ่งน้อย")],
    [tr("ภาษีมูลค่าเพิ่ม (VAT)"), tr("เมื่อรายรับจากการขายหรือให้บริการเกิน 1.8 ล้านบาทต่อปี ต้องจดทะเบียนภายใน 30 วัน แล้วเก็บ VAT 7% จากลูกค้าและยื่นทุกเดือน")],
  ];

  return (
    <section className="tg" aria-labelledby="tg-title" data-testid="tax-guide">
      <div className="tg-head">
        <span className="tg-head-icon" aria-hidden="true"><CalendarDays size={26} /></span>
        <div className="min-w-0 tg-head-words">
          <h2 id="tg-title" className="tg-title">{tr("พาไปยื่นภาษี ปีภาษี {0}", guide.be)}</h2>
          <p className="tg-lead">{tr("เช็กง่าย รู้ก่อน วางแผนได้ทันเวลา")}</p>
        </div>
      </div>

      {/* เลขา asks first, one question at a time, and says what the answers mean in law (TaxInterview.tsx). */}
      {guide.status === 'no_profile' && (
        <div className={`${uiSurface} tg-start`} data-testid="tax-guide-ask">
          <img className="tg-hero-char" src="/plans/outfit-plus-v1.png" alt="" aria-hidden="true" width={520} height={484} decoding="async" />
          <div className="tg-start-words">
            <p className="tg-card-title">{tr("ตอบ 6 ข้อ แล้วเลขาจะบอกว่าคุณต้องยื่นภาษีแบบไหน")}</p>
            <p className="tg-note">{tr("ถามอาชีพ วิธีรับเงิน และสถานะ กดเลือกอย่างเดียว ใช้เวลาไม่ถึงนาที")}</p>
          </div>
          <button type="button" className={uiPrimaryButton} onClick={() => setAsking(true)}>{tr("เริ่มเลย")}</button>
        </div>
      )}
      {figure && !asking && guide.status === 'ready' && guide.annual && (
        <TaxEstimateFlow compute={computeFigure} initial={extras ?? {}} salary={salary} married={married} gross={guide.gross} dueDay={day(guide.annual.paperDue)} start={figure}
          onDone={saveExtras} onCancel={() => setFigure(null)} />
      )}
      {asking && <TaxInterview profile={profile} married={married} salary={salary} be={guide.be} revenue={guide.gross} onDone={saveInterview} onCancel={() => setAsking(false)} />}
      {guide.status === 'juristic' && !asking && (
        <div className={`${uiSurface} tg-empty`}>
          <p className="tg-card-title">{tr("ส่วนนี้สำหรับบุคคลธรรมดา")}</p>
          <p className="tg-note">{tr("บัญชีนี้ตั้งเป็นนิติบุคคล กำหนดยื่นของบริษัทและห้างหุ้นส่วนดูได้ที่ ปฏิทิน › ยื่นภาษี")}</p>
          <button type="button" className={uiSecondaryButton} onClick={() => setAsking(true)}>{tr("ตอบใหม่")}</button>
        </div>
      )}
      {guide.status === 'no_rules' && <div className={`${uiSurface} tg-empty`}><p className="tg-note">{tr("ยังไม่มีตารางกฎภาษีของปีนี้ เลือกปีภาษีอื่นด้านบน")}</p></div>}

      {guide.status === 'ready' && guide.annual && !asking && (<>
        <div className="tg-id" data-testid="tax-guide-identity">
          <span className="tg-id-label">{tr("คุณคือ")}</span>
          <span className="tg-id-chip">{T(WORKS.find(item => item.id === profile?.work)?.label ?? 'อื่น ๆ')}</span>
          <span className="tg-id-chip is-law">{guide.income === 'mixed' ? tr("เงินได้มาตรา 40(2) และ 40(8)") : guide.income === 'unsure' ? tr("ยังไม่แน่ใจประเภทเงินได้") : tr("เงินได้มาตรา {0}", guide.income)}</span>
          {salary && <span className="tg-id-chip">{tr("มีเงินเดือนประจำ 40(1)")}</span>}
          <span className="tg-id-chip">{married ? tr("มีคู่สมรส") : tr("โสด")}</span>
          <span className="tg-id-chip">{guide.vat.registered === true ? tr("จด VAT แล้ว") : tr("ยังไม่จด VAT")}</span>
          <button type="button" onClick={() => setAsking(true)}>{tr("ตอบใหม่")}</button>
        </div>
        {salary && !estimate?.salary && <p className="tg-hint">{tr("ตัวเลขประมาณด้านล่างยังไม่รวมเงินเดือนประจำ กด “ทำให้แม่นขึ้น” เพื่อใส่เงินเดือนทั้งปี")}</p>}
        {guide.income === 'unsure' && <p className="tg-hint">{tr("ยังไม่แน่ใจประเภทเงินได้: ดูช่อง “ประเภทเงินได้” ในใบ 50 ทวิ ที่ได้รับ ตัวเลขด้านล่างคิดแบบรับงานเป็นครั้งจากผู้ว่าจ้าง (40(2)) ไปก่อน")}</p>}

        {/* The owner's own layout (2026-12-03, a drawing): the estimate with เลขากระรอก and three facts, the working under it,
            the four things to prepare beside it; then the year's road with the two returns; then last year beside this year,
            the tax words as chips, and the LINE reminders. The squirrel is the official accountant outfit, never redrawn. */}
        <div className="tg-top">
          <div className="tg-main" data-testid="tax-guide-estimate">
            <div className="tg-hero">
              <img className="tg-hero-char" src="/plans/outfit-plus-v1.png" alt="" aria-hidden="true" width={520} height={484} decoding="async" />
              <div className="tg-hero-words">
                {estimate ? (
                  <p className="tg-figure" data-testid="tax-guide-figure">{estimate.due > 0 ? <><span>{tr("น่าจะต้องจ่ายเพิ่มประมาณ")}</span><b>{formatCurrency(estimate.due)}</b></>
                    : estimate.refund > 0 ? <><span className="is-good">{tr("น่าจะได้เงินคืนประมาณ")}</span><b className="is-good">{formatCurrency(estimate.refund)}</b></>
                    : <><span className="is-good">{tr("ยังไม่มีภาษีต้องจ่ายเพิ่ม")}</span><b className="is-good">{formatCurrency(0)}</b></>}</p>
                ) : null}
                {estimate ? (<>
                  {estimate.monthly !== null && <p className="tg-monthly" data-testid="tax-guide-monthly">{tr("เตรียมไว้เดือนละ {0} อีก {1} เดือน", formatCurrency(estimate.monthly), estimate.monthsLeft ?? 0)}</p>}
                  <button type="button" className={`${uiSecondaryButton} tg-refine`} onClick={() => setFigure('refine')} data-testid="tax-guide-refine"><SlidersHorizontal size={16} aria-hidden="true" />{refined ? tr("แก้เงินเดือนและค่าลดหย่อน") : tr("ทำให้แม่นขึ้น")}</button>
                </>) : <p className="tg-hero-none">{guide.income === 'mixed' ? tr("รายได้สองแบบหักค่าใช้จ่ายไม่เท่ากัน แยกยอดแต่ละแบบในเครื่องคำนวณด้านล่างเพื่อดูตัวเลข") : tr("ยังไม่มีเงินที่รับในปีนี้ เมื่อบันทึกรับเงินของงานแล้ว ตัวเลขจะขึ้นที่นี่")}</p>}
              </div>
              <dl className="tg-facts">
                <div><span className="tg-fact-icon is-green" aria-hidden="true"><CalendarDays size={18} /></span><dt>{tr("ต้องยื่นไหม")}</dt><dd className={guide.annual.must === true ? 'is-must' : ''}>{guide.annual.must === true ? tr("ต้องยื่น") : guide.annual.must === false ? tr("ยังไม่ถึงเกณฑ์") : tr("ควรตรวจ")}</dd></div>
                <div><span className="tg-fact-icon is-gold" aria-hidden="true"><CalendarClock size={18} /></span><dt>{tr("เหลืออีกกี่วัน")}</dt><dd>{guide.annual.daysLeft !== null ? tr("{0} วัน", guide.annual.daysLeft) : tr("เลยกำหนดแล้ว")}<small>{tr("ถึง {0}", day(guide.annual.paperDue))}</small></dd></div>
                <div><span className="tg-fact-icon is-orange" aria-hidden="true"><Wallet size={18} /></span><dt>{tr("รับเงินแล้ว")}</dt><dd>{formatCurrency(guide.gross)}</dd></div>
              </dl>
            </div>
            {estimate && (
              <details className="tg-work" open>
                <summary><ChevronDown size={16} aria-hidden="true" />{tr("รายละเอียดที่มาของตัวเลข")}</summary>
                <dl className="tg-cols">
                  <div><dt>{tr("เงินที่รับทั้งปี")}</dt><dd>{formatCurrency(guide.gross)}</dd></div>
                  {estimate.salary > 0 && <div><dt>{tr("เงินเดือนทั้งปี")}</dt><dd>{formatCurrency(estimate.salary)}</dd></div>}
                  <div><dt>{tr("หักค่าใช้จ่ายเหมา")}</dt><dd>{formatCurrency(estimate.expense)}</dd></div>
                  <div><dt>{estimate.extraAllowance ? tr("ค่าลดหย่อนรวม") : tr("ลดหย่อนส่วนตัว")}</dt><dd>{formatCurrency(estimate.allowance)}</dd></div>
                  <div><dt>{tr("เงินได้ที่คิดภาษี")}</dt><dd>{formatCurrency(estimate.net)}</dd></div>
                  <div><dt>{tr("ภาษีทั้งปี")}</dt><dd>{formatCurrency(estimate.tax)}</dd></div>
                  <div><dt>{tr("ถูกหัก ณ ที่จ่ายแล้ว")}</dt><dd>{formatCurrency(estimate.wht)}</dd></div>
                </dl>
                <p className="tg-warn"><Info size={15} aria-hidden="true" /><span>{refined ? tr("ตัวเลขนี้เป็นการประมาณการจากข้อมูลที่ให้ไว้ ไม่ใช่คำปรึกษาทางภาษี") : tr("ตัวเลขนี้เป็นการประมาณการ ยังไม่รวมค่าลดหย่อนอื่น อาจคลาดเคลื่อนจากความเป็นจริง")}</span></p>
              </details>
            )}
          </div>

          <aside className="tg-prep" data-testid="tax-guide-steps">
            <h3 className="tg-box-title"><SquareCheckBig size={20} aria-hidden="true" />{tr("ก่อนยื่น เตรียม 4 อย่าง")}</h3>
            <ol className="tg-prep-list">
              <li><CircleCheck size={20} aria-hidden="true" /><span><b>{tr("เก็บใบ 50 ทวิ")}</b>{guide.certificates.missing > 0 ? tr("ยังขาดอีก {0} ใบ", guide.certificates.missing) : tr("ขอจากผู้ว่าจ้างทุกรายที่หักภาษีไว้")}</span></li>
              <li><CircleCheck size={20} aria-hidden="true" /><span><b>{tr("ตรวจว่าจดเงินที่รับครบ")}</b>{tr("งานที่ได้เงินแล้วต้องบันทึกรับเงินครบทุกงาน")}</span></li>
              <li><CircleCheck size={20} aria-hidden="true" /><span><b>{tr("รวบรวมหลักฐานลดหย่อน")}</b>{tr("ประกัน ประกันสังคม กองทุน ดอกเบี้ยบ้าน")}</span></li>
              <li><CircleCheck size={20} aria-hidden="true" /><span><b>{tr("ยื่นที่เว็บสรรพากร")}</b>{guide.annual.phase === 'before' ? tr("เปิดให้ยื่นตั้งแต่ {0}", day(guide.annual.opens)) : tr("กรอกตัวเลขตามด้านบนแล้วกดยื่นด้วยตัวเอง")}</span></li>
            </ol>
            <a className={`${uiPrimaryButton} tg-go`} href={E_FILING} target="_blank" rel="noopener noreferrer"><ExternalLink size={18} aria-hidden="true" />{tr("ไปที่เว็บสรรพากร")}</a>
          </aside>
        </div>

        <div className="tg-mid">
          <div className="tg-box tg-road-box">
            <h3 className="tg-box-title"><FileText size={20} aria-hidden="true" />{tr("เส้นทางภาษีของปีนี้")}</h3>
            <ol className="tg-road" aria-label={tr("เส้นทางภาษีของปีนี้")}>
              {road.map(stop => (
                <li key={stop.id} className={`is-${stop.state}`}>
                  <span className="tg-road-dot" aria-hidden="true">{stop.state === 'done' || (stop.id === 'record' && guide.certificates.missing === 0) ? <Check size={16} strokeWidth={3} /> : stop.n}</span>
                  <b>{stop.title}</b>
                  <span className="tg-road-when">{stop.when}</span>
                  <span className="tg-road-note">{stop.note}</span>
                </li>
              ))}
            </ol>
          </div>
          {returnCard(guide.annual)}
          {guide.half ? returnCard(guide.half) : (
            <article className="tg-ret is-free" data-testid="tax-guide-no-half">
              <div className="tg-ret-top"><span className="tg-ret-icon" aria-hidden="true"><CalendarDays size={18} /></span><span className="tg-ret-tag">{tr("ไม่ต้องยื่น")}</span></div>
              <h3 className="tg-ret-title">{tr("ยื่นภาษีครึ่งปี (ภ.ง.ด.94)")}</h3>
              <p className="tg-ret-why">{tr("แบบครึ่งปีเป็นของคนที่มีกิจการของตัวเอง ค่าเช่า หรือวิชาชีพอิสระ รายได้จากการรับงานเป็นครั้งจากผู้ว่าจ้างยื่นปีละครั้งพอ")}</p>
            </article>
          )}
        </div>

        <div className="tg-low">
          <div className="tg-box tg-compare" data-testid="tax-guide-compare">
            <h3 className="tg-box-title"><ChartColumn size={20} aria-hidden="true" />{tr("ประมาณภาษีปีนี้ เทียบกับปีที่ผ่านมา")}</h3>
            {estimate ? (
              <div className="tg-compare-body">
                <div className="tg-bars" aria-hidden="true">
                  {last && <div><b>{formatCurrency(last.tax)}</b><i style={{ height: `${Math.max(8, Math.round(last.tax / Math.max(last.tax, estimate.tax, 1) * 100))}%` }} /><span>{tr("ปี {0}", guide.be - 1)}</span></div>}
                  <div className="is-now"><b>{formatCurrency(estimate.tax)}</b><i style={{ height: `${Math.max(8, Math.round(estimate.tax / Math.max(last?.tax ?? 0, estimate.tax, 1) * 100))}%` }} /><span>{tr("ปี {0} (ประมาณการ)", guide.be)}</span></div>
                </div>
                <p className="tg-short"><b><Lightbulb size={16} aria-hidden="true" />{tr("สรุปสั้น ๆ")}</b>
                  {estimate.due > 0 ? tr("ภาษีทั้งปีประมาณ {0} หักที่ถูกหักไว้แล้ว น่าจะต้องจ่ายเพิ่มประมาณ {1}", formatCurrency(estimate.tax), formatCurrency(estimate.due))
                    : estimate.refund > 0 ? tr("ภาษีทั้งปีประมาณ {0} แต่ถูกหักไว้แล้วมากกว่า น่าจะได้เงินคืนประมาณ {1}", formatCurrency(estimate.tax), formatCurrency(estimate.refund))
                    : tr("ภาษีทั้งปีประมาณ {0} ยังไม่มีภาษีต้องจ่ายเพิ่ม", formatCurrency(estimate.tax))}
                  {!last && <> {tr("ยังไม่มีข้อมูลของปีที่ผ่านมาให้เทียบ")}</>}</p>
              </div>
            ) : <p className="tg-note">{tr("เมื่อมีเงินที่รับในปีนี้ กราฟเทียบกับปีที่ผ่านมาจะขึ้นที่นี่")}</p>}
          </div>

          <div className="tg-box tg-terms" data-testid="tax-guide-terms">
            <h3 className="tg-box-title"><BookOpen size={20} aria-hidden="true" />{tr("คำศัพท์ภาษีที่ควรรู้")}</h3>
            <div className="tg-term-chips" role="tablist" aria-label={tr("คำศัพท์ภาษีที่ควรรู้")}>
              {terms.map(([name], index) => <button key={name} type="button" role="tab" aria-selected={term === index} onClick={() => setTerm(index)}>{name}</button>)}
            </div>
            <p className="tg-term-meaning" role="tabpanel">{terms[term][1]}</p>
          </div>

          <div className="tg-box tg-line">
            <h3 className="tg-box-title"><BellRing size={20} aria-hidden="true" />{tr("ตั้งแจ้งเตือนภาษีทาง LINE")}</h3>
            <p className="tg-note">{tr("รับแจ้งเตือนช่วงใกล้ยื่นภาษี และเตือนใบ 50 ทวิ ที่ยังขาด")}</p>
            <a className={`${uiSecondaryButton} tg-line-btn`} href="/settings?view=notif">{tr("เปิดการแจ้งเตือน")}<ArrowRight size={16} aria-hidden="true" /></a>
          </div>
        </div>

        <div className={`tg-box tg-vat is-${guide.vat.registered === true ? 'ok' : guide.vat.level}`} data-testid="tax-guide-vat">
          <div className="tg-vat-top">
            <h3 className="tg-box-title"><Percent size={20} aria-hidden="true" />{tr("ภาษีมูลค่าเพิ่ม (VAT)")}</h3>
            <p className="tg-vat-num">{tr("{0} จาก {1}", formatCurrency(guide.vat.revenue), formatCurrency(guide.vat.threshold))}</p>
          </div>
          <div className="tg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(guide.vat.share * 100))} aria-label={tr("รายรับปีนี้เทียบกับเกณฑ์จด VAT")}><i style={{ width: `${Math.min(100, Math.round(guide.vat.share * 100))}%` }} /></div>
          <p className="tg-note">{guide.vat.registered === true ? tr("จด VAT แล้ว ยื่น ภ.พ.30 ทุกเดือน ดูกำหนดได้ที่ ปฏิทิน › ยื่นภาษี")
            : guide.vat.level === 'over' ? tr("รายรับปีนี้เกิน 1.8 ล้านบาทแล้ว ต้องยื่นขอจดทะเบียน VAT ภายใน 30 วันนับจากวันที่เกิน")
            : guide.vat.level === 'near' ? tr("ใกล้ถึงเกณฑ์ 1.8 ล้านบาทแล้ว ถ้าเกินต้องจดทะเบียน VAT ภายใน 30 วัน เตรียมตัวไว้ก่อน")
            : tr("รายรับจากการขายหรือให้บริการยังไม่เกิน 1.8 ล้านบาทต่อปี ยังไม่ต้องจด VAT")}</p>
        </div>

        <p className="tg-foot"><Info size={14} aria-hidden="true" />{guide.rules === 'carried'
          ? tr("ข้อมูลนี้ไม่ใช่คำปรึกษาทางภาษี อัตราและเกณฑ์ของปีภาษี {0} ใช้ตามกฎหมายที่ตรวจกับกรมสรรพากรล่าสุดของปีก่อน", guide.be)
          : tr("ข้อมูลนี้ไม่ใช่คำปรึกษาทางภาษี อัตราและเกณฑ์ตรวจกับคู่มือของกรมสรรพากรแล้ว")}</p>
      </>)}

    </section>
  );
}
