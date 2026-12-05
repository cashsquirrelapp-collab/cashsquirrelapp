import React from 'react';
import { ArrowRight, BellRing, BookOpen, CalendarClock, CalendarDays, ChartColumn, Check, ChevronDown, CircleCheck, ExternalLink, FileText, Info, Lightbulb, ListChecks, Percent, Plus, SlidersHorizontal, SquareCheckBig, TriangleAlert, Wallet, X } from 'lucide-react';
import type { AppSettings } from '../../../../shared/types';
import { WORKS } from '../../../../shared/businessProfile';
import { taxReceiptSummaryForYear } from '../../../../shared/tax';
import { actualAllowedFor, hasGuideExtras, taxGuide, type GuideExtras, type GuideReturn, type TaxGuide as Guide } from '../../../../shared/taxGuide';
import { TAX_RULES } from '../../../../shared/taxRules';
import { uiSurface, uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import NumberInput from '../../components/ui/NumberInput';
import { dateLocale, formatCurrency } from '../../utils';
import { TaxInterview, usePhone, type InterviewResult } from './TaxInterview';
import { AskTax, DocsList, FilingSteps, FormsExplainer, MoneyGuide, TaxPhone } from './TaxRoute';
import { TaxEstimateFlow } from './TaxEstimateFlow';
import { allowanceOnly, todayBangkok, type TaxModel } from './taxModel';
import { tr, T } from '../../i18n/tr';
import './taxGuide.css';

// พาไปยื่นภาษี (owner, 2026-12-03: "ให้คนที่ไม่รู้ภาษี ... นำพาเขาไปจ่ายอย่างถูกต้อง ได้ยื่นได้ง่าย"); laid out like a tax
// helper the owner liked (same day: "ทำหน้าตาให้มันคล้าย ๆ กัน แล้วก็ในสิ่งที่ไม่มีเพิ่มเข้าไป"), in the app's own CI: the two
// returns side by side with their figures, the working under them, the year's income beside the settings (expenses
// flat or actual, money outside the app, allowances), then what to prepare beside worked examples. Everything comes
// from shared/taxGuide.ts (the verified rule table and the tested estimator); no model is called.

const E_FILING = 'https://efiling.rd.go.th/rd-cms/';
const day = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

type AllowanceKey = Exclude<keyof GuideExtras, 'salaryYear' | 'salaryWht' | 'otherFirstHalf' | 'otherSecondHalf' | 'expenseMethod' | 'actualFirstHalf' | 'actualYear'>;
interface AllowanceItem { key: AllowanceKey; label: string; hint: string; kind: 'amount' | 'count' | 'flag'; max?: number; marriedOnly?: boolean }
const ALLOWANCES = (): AllowanceItem[] => [
  { key: 'socialSecurity', label: tr("ประกันสังคม"), hint: tr("ตามที่จ่ายจริง"), kind: 'amount' },
  { key: 'lifeInsurance', label: tr("ประกันชีวิต"), hint: tr("ไม่เกิน 100,000 บาท"), kind: 'amount' },
  { key: 'healthInsurance', label: tr("ประกันสุขภาพตัวเอง"), hint: tr("ไม่เกิน 25,000 บาท รวมประกันชีวิตไม่เกิน 100,000 บาท"), kind: 'amount' },
  { key: 'parentsHealthInsurance', label: tr("ประกันสุขภาพพ่อแม่"), hint: tr("ไม่เกิน 15,000 บาท"), kind: 'amount' },
  { key: 'spouseNoIncome', label: tr("คู่สมรสไม่มีรายได้"), hint: tr("60,000 บาท"), kind: 'flag', marriedOnly: true },
  { key: 'children', label: tr("บุตร"), hint: tr("คนละ 30,000 บาท"), kind: 'count', max: 9 },
  { key: 'laterChildren', label: tr("บุตรคนที่ 2 ขึ้นไปที่เกิดตั้งแต่ปี 2561"), hint: tr("ได้เพิ่มอีกคนละ 30,000 บาท"), kind: 'count', max: 9 },
  { key: 'parents', label: tr("พ่อแม่อายุ 60 ปีขึ้นไป"), hint: tr("ท่านละ 30,000 บาท รายได้ไม่เกิน 30,000 บาทต่อปี"), kind: 'count', max: 4 },
  { key: 'disabledCare', label: tr("ดูแลคนพิการหรือทุพพลภาพ"), hint: tr("คนละ 60,000 บาท"), kind: 'count', max: 9 },
  { key: 'rmf', label: tr("กองทุน RMF"), hint: tr("ไม่เกิน 30% ของเงินได้"), kind: 'amount' },
  { key: 'thaiEsg', label: tr("กองทุน Thai ESG"), hint: tr("ไม่เกิน 30% ของเงินได้ และไม่เกิน 300,000 บาท"), kind: 'amount' },
  { key: 'pensionInsurance', label: tr("ประกันชีวิตแบบบำนาญ"), hint: tr("ไม่เกิน 15% ของเงินได้ และไม่เกิน 200,000 บาท"), kind: 'amount' },
  { key: 'providentFund', label: tr("กองทุนสำรองเลี้ยงชีพ"), hint: tr("ไม่เกิน 15% ของค่าจ้าง"), kind: 'amount' },
  { key: 'homeLoanInterest', label: tr("ดอกเบี้ยบ้าน"), hint: tr("ไม่เกิน 100,000 บาท"), kind: 'amount' },
  { key: 'donationsGeneral', label: tr("เงินบริจาคทั่วไป"), hint: tr("ไม่เกิน 10% ของเงินได้หลังหักลดหย่อน"), kind: 'amount' },
  { key: 'donationsDouble', label: tr("เงินบริจาคที่ลดหย่อนได้ 2 เท่า"), hint: tr("เช่น การศึกษา โรงพยาบาลรัฐ ผ่านระบบ e-Donation"), kind: 'amount' },
];

type MoreId = 'income' | 'prepare' | 'file';
type LearnId = 'forms' | 'examples' | 'terms' | 'ask';
// อยากรู้เพิ่ม under the computer and iPad page: each opens its box; the phone has its own pages (TaxRoute.tsx).
const LEARN: { id: LearnId; label: string }[] = [
  { id: 'forms', label: 'ภ.ง.ด.94 กับ 90 ใครยื่นแบบไหน' },
  { id: 'examples', label: 'ตัวอย่าง' },
  { id: 'terms', label: 'คำศัพท์ภาษี' },
  { id: 'ask', label: 'ถามเลขากระรอก' },
];

export function TaxGuide({ model, settings, taxYear, onUpdateSettings, onAsk, onDownload }: {
  model: TaxModel; settings: AppSettings; taxYear: number; onUpdateSettings: (settings: AppSettings) => void;
  /** ถามเลขาเรื่องนี้: hands a draft to เลขา's chat (nothing is sent until the person presses send). */
  onAsk?: (text: string) => void;
  onDownload?: () => void;
}) {
  const phone = usePhone();
  const [more, setMore] = React.useState<Record<MoreId, boolean>>({ income: false, prepare: false, file: false });
  const toggleMore = (id: MoreId) => setMore(open => ({ ...open, [id]: !open[id] }));
  // A tile or the hero opens its part and brings it into view.
  const openMore = (id: MoreId) => {
    setMore(open => ({ ...open, [id]: true }));
    window.setTimeout(() => document.getElementById(`tg-more-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const [learn, setLearn] = React.useState<LearnId | null>(null);
  const { profile, married, salary, guide, input, allowances } = model;
  // The first visit opens the questions by themselves; closed, a card offers them again.
  const [asking, setAsking] = React.useState(() => !profile);
  const refined = hasGuideExtras(allowances, married);
  // After the answers, the figure (TaxEstimateFlow): 'reveal' from the interview, 'refine' from the page's own button.
  const [figure, setFigure] = React.useState<null | 'reveal' | 'refine'>(null);
  const saveInterview = (result: InterviewResult) => {
    onUpdateSettings({ ...settings, business: result.profile, taxGuide: { ...settings.taxGuide, married: result.married, salary: result.salary } });
    setAsking(false);
    if (taxGuide({ ...input, profile: result.profile, married: result.married }).estimate) setFigure('reveal');
  };
  const saveAllowances = (next: GuideExtras) => onUpdateSettings(model.update({ guide: allowanceOnly(next), allowances: [] }));
  const saveExtras = (next: GuideExtras) => { saveAllowances(next); setFigure(null); };
  const pageKeys = { otherFirstHalf: model.extras.otherFirstHalf, otherSecondHalf: model.extras.otherSecondHalf, expenseMethod: model.extras.expenseMethod,
    actualFirstHalf: model.extras.actualFirstHalf, actualYear: model.extras.actualYear };
  const computeFigure = React.useCallback((answers: GuideExtras) => taxGuide({ ...input, extras: { ...answers, ...pageKeys } }).estimate,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(input.receipts), JSON.stringify(pageKeys), profile, married, taxYear]);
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

  // The year's stops: recording, the half-year return (only for some), the yearly return.
  const today = todayBangkok();
  const half = guide.halfEstimate;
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
  const lastReceipts = model.lastReceipts;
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
        <TaxEstimateFlow compute={computeFigure} initial={allowances} salary={salary} married={married} gross={guide.gross} dueDay={day(guide.annual.paperDue)} start={figure}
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

      {guide.status === 'ready' && guide.annual && !asking && phone && (<>
        {salary && !estimate?.salary && <p className="tg-hint">{tr("ตัวเลขประมาณด้านล่างยังไม่รวมเงินเดือนประจำ กด “ทำให้แม่นขึ้น” เพื่อใส่เงินเดือนทั้งปี")}</p>}
        {guide.income === 'mixed' && <p className="tg-hint">{tr("รายได้สองแบบหักค่าใช้จ่ายไม่เท่ากัน ตอนนี้จึงยังไม่คิดตัวเลขให้ ถ้ารายได้ส่วนใหญ่เป็นแบบเดียว กด “ตอบใหม่” แล้วเลือกแบบนั้น")}</p>}
        <TaxPhone key={taxYear} model={model} settings={settings} onUpdateSettings={onUpdateSettings} onAnswerAgain={() => setAsking(true)} onRefine={() => setFigure('refine')}
          onAsk={onAsk} onDownload={onDownload} incomeCard={<IncomeCard model={model} />}
          settingsCard={<SettingsCard model={model} onUpdateSettings={onUpdateSettings} onSaveAllowances={saveAllowances} onAsk={() => setFigure('refine')} />} />
      </>)}

      {guide.status === 'ready' && guide.annual && !asking && !phone && (<>
        <p className="tg-banner" role="note"><TriangleAlert size={18} aria-hidden="true" /><span>{tr("ผลลัพธ์ทั้งหมดเป็นการประมาณการเบื้องต้น ไม่ใช่คำปรึกษาทางภาษี ตรวจกับเอกสารจริง สำนักงานบัญชี หรือกรมสรรพากรก่อนยื่นจริง")}</span></p>
        <div className="tg-id" data-testid="tax-guide-identity">
          <span className="tg-id-label">{tr("คุณคือ")}</span>
          <span className="tg-id-chip">{tr(WORKS.find(item => item.id === profile?.work)?.label ?? 'อื่น ๆ')}</span>
          <span className="tg-id-chip is-law">{guide.income === 'mixed' ? tr("เงินได้มาตรา 40(2) และ 40(8)") : guide.income === 'unsure' ? tr("ยังไม่แน่ใจประเภทเงินได้") : tr("เงินได้มาตรา {0}", guide.income)}</span>
          {salary && <span className="tg-id-chip">{tr("มีเงินเดือนประจำ 40(1)")}</span>}
          <span className="tg-id-chip">{married ? tr("มีคู่สมรส") : tr("โสด")}</span>
          <span className="tg-id-chip">{guide.vat.registered === true ? tr("จด VAT แล้ว") : tr("ยังไม่จด VAT")}</span>
          <button type="button" onClick={() => setAsking(true)}>{tr("ตอบใหม่")}</button>
        </div>
        {salary && !estimate?.salary && <p className="tg-hint">{tr("ตัวเลขประมาณด้านล่างยังไม่รวมเงินเดือนประจำ กด “ทำให้แม่นขึ้น” เพื่อใส่เงินเดือนทั้งปี")}</p>}
        {guide.income === 'mixed' && <p className="tg-hint">{tr("รายได้สองแบบหักค่าใช้จ่ายไม่เท่ากัน ตอนนี้จึงยังไม่คิดตัวเลขให้ ถ้ารายได้ส่วนใหญ่เป็นแบบเดียว กด “ตอบใหม่” แล้วเลือกแบบนั้น")}</p>}
        {guide.income === 'unsure' && <p className="tg-hint">{tr("ยังไม่แน่ใจประเภทเงินได้: ดูช่อง “ประเภทเงินได้” ในใบ 50 ทวิ ที่ได้รับ ตัวเลขด้านล่างคิดแบบรับงานเป็นครั้งจากผู้ว่าจ้าง (40(2)) ไปก่อน")}</p>}

        {/* Owner, 2026-12-06, design C ("เอาแบบ C ทำเลย"): the answer first, big; four tiles with one number each; how it is
            counted beside the settings; the rest folded under it, opened from the tiles or the hero. Nothing was removed. */}
        <Hero model={model} refined={refined} onRefine={() => setFigure('refine')} onFiling={() => openMore('file')} />
        <Tiles model={model} onOpen={openMore} />

        <div className="tg-work">
          <CalcCard model={model} />
          <SettingsCard model={model} onUpdateSettings={onUpdateSettings} onSaveAllowances={saveAllowances} onAsk={() => setFigure('refine')} />
        </div>

        <div className="tg-more-list">
          <More id="income" open={more.income} onToggle={toggleMore} icon={ChartColumn} title={tr("รายได้ของปีนี้ เทียบกับปีที่ผ่านมา")} aside={formatCurrency(guide.gross)}>
            <div className="tg-pair is-even">
              <IncomeCard model={model} />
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
            </div>
          </More>
          <More id="prepare" open={more.prepare} onToggle={toggleMore} icon={SquareCheckBig} title={tr("เตรียมตัวก่อนยื่น")}
            aside={guide.certificates.missing > 0 ? tr("ใบ 50 ทวิ ยังขาด {0} ใบ", guide.certificates.missing) : tr("เอกสารครบแล้ว")} tone={guide.certificates.missing > 0 ? 'must' : undefined}>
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
            <div className="tg-pair">
              <div className="tg-box" data-testid="tax-guide-steps">
                <h3 className="tg-box-title"><SquareCheckBig size={20} aria-hidden="true" />{tr("เอกสารที่ควรเตรียม")}</h3>
                <DocsList model={model} onUpdateSettings={onUpdateSettings} onDownload={onDownload} />
              </div>
              <div className="tg-box tg-line">
                <h3 className="tg-box-title"><BellRing size={20} aria-hidden="true" />{tr("ตั้งแจ้งเตือนภาษีทาง LINE")}</h3>
                <p className="tg-note">{tr("รับแจ้งเตือนช่วงใกล้ยื่นภาษี และเตือนใบ 50 ทวิ ที่ยังขาด")}</p>
                <a className={`${uiSecondaryButton} tg-line-btn`} href="/settings?view=notif">{tr("เปิดการแจ้งเตือน")}<ArrowRight size={16} aria-hidden="true" /></a>
              </div>
            </div>
          </More>
          <More id="file" open={more.file} onToggle={toggleMore} icon={FileText} title={tr("ยื่นและจ่าย")} aside={tr("ลอกตัวเลขไปใส่เว็บสรรพากรทีละช่อง")}>
            <div className="tg-pair">
              <div className="tg-box" data-testid="tax-guide-filing">
                <h3 className="tg-box-title"><FileText size={20} aria-hidden="true" />{tr("ยื่นที่เว็บสรรพากร ลอกตัวเลขตามนี้")}</h3>
                <FilingSteps model={model} />
                <a className={`${uiPrimaryButton} tg-go`} href={E_FILING} target="_blank" rel="noopener noreferrer"><ExternalLink size={18} aria-hidden="true" />{tr("เปิดเว็บยื่นภาษี")}</a>
              </div>
              <div className="tg-box" data-testid="tax-guide-money">
                <h3 className="tg-box-title"><Wallet size={20} aria-hidden="true" />{tr("จ่ายภาษี หรือรับเงินคืน")}</h3>
                <MoneyGuide model={model} />
              </div>
            </div>
          </More>
        </div>

        <div className="tg-learn" data-testid="tax-learn">
          <div className="tg-learn-chips" role="tablist" aria-label={tr("อยากรู้เพิ่ม")}>
            <span className="tg-learn-label">{tr("อยากรู้เพิ่ม")}</span>
            {LEARN.map(item => (
              <button key={item.id} type="button" role="tab" aria-selected={learn === item.id} aria-controls="tg-learn-panel" onClick={() => setLearn(open => open === item.id ? null : item.id)} data-testid={`tax-learn-${item.id}`}>{tr(item.label)}</button>
            ))}
          </div>
          {learn && (
            <div className="tg-learn-panel" id="tg-learn-panel" role="tabpanel">
              {learn === 'forms' && (
                <div className="tg-box" data-testid="tax-guide-forms">
                  <h3 className="tg-box-title"><BookOpen size={20} aria-hidden="true" />{tr("ภ.ง.ด.94 กับ 90 คืออะไร ใครต้องยื่นแบบไหน")}</h3>
                  <FormsExplainer model={model} />
                </div>
              )}
              {learn === 'examples' && <Examples model={model} />}
              {learn === 'terms' && (
                <div className="tg-box tg-terms" data-testid="tax-guide-terms">
                  <h3 className="tg-box-title"><BookOpen size={20} aria-hidden="true" />{tr("คำศัพท์ภาษีที่ควรรู้")}</h3>
                  <div className="tg-term-chips" role="tablist" aria-label={tr("คำศัพท์ภาษีที่ควรรู้")}>
                    {terms.map(([name], index) => <button key={name} type="button" role="tab" aria-selected={term === index} onClick={() => setTerm(index)}>{name}</button>)}
                  </div>
                  <p className="tg-term-meaning" role="tabpanel">{terms[term][1]}</p>
                </div>
              )}
              {learn === 'ask' && <div className="tg-box"><AskTax model={model} topic="all" onAsk={onAsk} testId="tax-guide-ask-box" /></div>}
            </div>
          )}
        </div>

        <p className="tg-foot"><Info size={14} aria-hidden="true" />{guide.rules === 'carried'
          ? tr("ข้อมูลนี้ไม่ใช่คำปรึกษาทางภาษี อัตราและเกณฑ์ของปีภาษี {0} ใช้ตามกฎหมายที่ตรวจกับกรมสรรพากรล่าสุดของปีก่อน", guide.be)
          : tr("ข้อมูลนี้ไม่ใช่คำปรึกษาทางภาษี อัตราและเกณฑ์ตรวจกับคู่มือของกรมสรรพากรแล้ว")}</p>
      </>)}

    </section>
  );
}

const pill = (item: GuideReturn | null) => !item ? { tone: 'free', text: tr("ไม่ต้องยื่น") }
  : item.must === true ? { tone: 'must', text: tr("ต้องยื่น") }
  : item.must === 'spouse' ? { tone: 'check', text: tr("ขึ้นกับรายได้ของคู่สมรส") }
  : item.must === 'check' ? { tone: 'check', text: tr("ควรตรวจ") }
  : { tone: 'free', text: tr("ยังไม่ถึงเกณฑ์") };
const when = (item: GuideReturn) => item.phase === 'before' ? tr("เปิดให้ยื่น {0} ถึง {1}", day(item.opens), day(item.paperDue))
  : item.phase === 'open' ? (item.daysLeft === 0 ? tr("วันนี้วันสุดท้าย ({0})", day(item.paperDue)) : tr("ยื่นได้แล้ว เหลืออีก {0} วัน ถึง {1}", item.daysLeft ?? 0, day(item.paperDue)))
  : tr("เลยกำหนด {0} แล้ว", day(item.paperDue));
const expenseWords = (guide: Guide, method: 'flat' | 'actual') => method === 'actual' ? tr("หัก ค่าใช้จ่ายตามจริง")
  : guide.estimate?.assumes === '40(2)' ? tr("หัก ค่าใช้จ่ายเหมา 50%") : guide.estimate?.assumes === '40(6)' ? tr("หัก ค่าใช้จ่ายเหมา 30%") : tr("หัก ค่าใช้จ่ายเหมา 60%");

function Figure({ due, refund, testId }: { due: number; refund: number; testId?: string }) {
  return (
    <div className={`tg-fig${due > 0 ? ' is-due' : ' is-good'}`} data-testid={testId}>
      <b>{formatCurrency(due > 0 ? due : refund)}</b>
      <span>{due > 0 ? tr("ภาษีที่ต้องชำระเพิ่มโดยประมาณ") : refund > 0 ? tr("ได้เงินคืนโดยประมาณ") : tr("ยังไม่มีภาษีต้องชำระ")}</span>
    </div>
  );
}

/** Design C's answer: the yearly return big, when to file, the two actions; the half-year return on one line under it. */
function Hero({ model, refined, onRefine, onFiling }: { model: TaxModel; refined: boolean; onRefine: () => void; onFiling: () => void }) {
  const { guide } = model;
  const half = guide.halfEstimate; const year = guide.estimate; const annual = guide.annual!;
  const yearPill = pill(annual); const halfPill = pill(guide.half);
  const left = annual.phase === 'past' ? tr("เลยกำหนดแล้ว") : annual.daysLeft === 0 ? tr("วันนี้วันสุดท้าย") : tr("{0} วัน", annual.daysLeft ?? 0);
  return (
    <section className={`${uiSurface} tg-hero2`} aria-label={tr("ภาษีที่ต้องยื่นปีนี้")}>
      <div className="tg-hero2-main" data-testid="tax-guide-pnd90">
        <div className="tg-hero2-words">
          <p className="tg-hero2-label"><CalendarDays size={16} aria-hidden="true" />{tr("ภ.ง.ด.90 (ภาษีสิ้นปี)")}<span className={`tg-pill is-${yearPill.tone}`}>{yearPill.text}</span></p>
          <div className={`tg-hero2-fig${year && year.due > 0 ? ' is-due' : ' is-good'}`} data-testid="tax-guide-figure">
            <b>{!year ? formatCurrency(0) : year.due > 0 ? tr("ต้องจ่ายเพิ่ม {0}", formatCurrency(year.due)) : year.refund > 0 ? tr("ได้คืน {0}", formatCurrency(year.refund)) : tr("ยังไม่มีภาษีต้องชำระ")}</b>
            <span>{!year ? (guide.income === 'mixed' ? tr("ต้องแยกยอดเงินได้แต่ละแบบก่อน") : tr("ยังไม่มีเงินที่รับในปีนี้")) : tr("ประมาณจากรายการที่บันทึกไว้ในแอป")}</span>
          </div>
          <p className="tg-hero2-why">{year && year.refund > 0 ? tr("ผู้ว่าจ้างหักภาษีส่งสรรพากรแทนคุณไปแล้ว {0} แต่ภาษีทั้งปีจริงประมาณ {1} ส่วนที่หักเกินขอคืนได้ตอนยื่น", formatCurrency(year.wht + year.halfPaid), formatCurrency(year.tax))
            : annual.must === true ? tr("ปีนี้รับเงินแล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่น แม้คำนวณแล้วไม่มีภาษีต้องจ่ายก็ต้องยื่น", formatCurrency(annual.income), formatCurrency(annual.threshold))
            : annual.must === 'spouse' ? tr("ปีนี้รับเงินแล้ว {0} เกณฑ์ของผู้มีคู่สมรสนับรายได้สองคนรวมกัน {1}", formatCurrency(annual.income), formatCurrency(annual.threshold))
            : tr("ปีนี้รับเงินแล้ว {0} ยังไม่เกินเกณฑ์ {1} แต่ยื่นไว้เป็นหลักฐานรายได้ได้", formatCurrency(annual.income), formatCurrency(annual.threshold))}</p>
          {year?.monthly != null && <p className="tg-rc-month" data-testid="tax-guide-monthly"><Wallet size={15} aria-hidden="true" />{tr("เตรียมไว้เดือนละ {0} อีก {1} เดือน", formatCurrency(year.monthly), year.monthsLeft ?? 0)}</p>}
          <dl className="tg-hero2-facts">
            <div><dt>{tr("เปิดให้ยื่น")}</dt><dd>{day(annual.opens)}</dd></div>
            <div><dt>{tr("ยื่นกระดาษได้ถึง")}</dt><dd>{day(annual.paperDue)}</dd></div>
            <div><dt>{tr("ยื่นออนไลน์ได้ถึง")}</dt><dd className={annual.onlineDueText ? '' : 'is-soft'}>{annual.onlineDueText ?? tr("กรมสรรพากรยังไม่ประกาศ")}</dd></div>
            <div><dt>{tr("เหลือเวลา")}</dt><dd className={annual.phase === 'past' ? 'is-must' : ''}>{left}</dd></div>
          </dl>
        </div>
        <div className="tg-hero2-act">
          <button type="button" className={uiPrimaryButton} onClick={onFiling} data-testid="tax-hero-filing"><FileText size={17} aria-hidden="true" />{tr("ดูวิธียื่นทีละช่อง")}</button>
          {year && <button type="button" className={uiSecondaryButton} onClick={onRefine} data-testid="tax-guide-refine"><SlidersHorizontal size={16} aria-hidden="true" />{refined ? tr("แก้เงินเดือนและค่าลดหย่อน") : tr("ทำให้แม่นขึ้น")}</button>}
        </div>
      </div>
      <div className={`tg-hero2-half is-${halfPill.tone}`} data-testid={guide.half ? 'tax-guide-pnd94' : 'tax-guide-no-half'}>
        <p className="tg-hero2-label"><CalendarClock size={16} aria-hidden="true" />{tr("ภ.ง.ด.94 (ภาษีครึ่งปี)")}<span className={`tg-pill is-${halfPill.tone}`}>{guide.half ? halfPill.text : tr("ไม่ต้องยื่น")}</span></p>
        <div className="tg-hero2-half-body">
          <div className="min-w-0">
            {guide.half && <p className="tg-rc-sub">{when(guide.half)}</p>}
            <p className="tg-hero2-why">{!guide.half ? tr("แบบครึ่งปีเป็นของคนที่มีกิจการของตัวเอง ค่าเช่า หรือวิชาชีพอิสระ รายได้จากการรับงานเป็นครั้งจากผู้ว่าจ้างยื่นปีละครั้งพอ")
              : guide.half.must === true ? tr("รับเงินช่วง ม.ค. ถึง มิ.ย. แล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่นครึ่งปี ภาษีที่จ่ายรอบนี้นำไปหักตอนยื่นประจำปีได้", formatCurrency(guide.half.income), formatCurrency(guide.half.threshold))
              : guide.half.must === 'check' ? tr("เงินที่รับช่วง ม.ค. ถึง มิ.ย. รวม {0} นับเฉพาะส่วนที่เป็นกิจการของตัวเองหรือวิชาชีพอิสระ ถ้าส่วนนั้นเกิน {1} ต้องยื่น", formatCurrency(guide.half.income), formatCurrency(guide.half.threshold))
              : tr("รับเงินช่วง ม.ค. ถึง มิ.ย. {0} ยังไม่เกินเกณฑ์ {1} รอยื่นตอนสิ้นปีได้", formatCurrency(guide.half.income), formatCurrency(guide.half.threshold))}</p>
            {guide.half?.must === true && guide.half.phase === 'past' && <p className="tg-rc-warn"><TriangleAlert size={15} aria-hidden="true" /><span>{tr("ถ้ายังไม่ได้ยื่น ยื่นย้อนหลังได้ที่กรมสรรพากร อาจมีค่าปรับและเงินเพิ่ม ยิ่งยื่นเร็วยิ่งน้อย")}</span></p>}
          </div>
          {guide.half && half && <Figure due={half.due} refund={half.refund} testId="tax-guide-half-figure" />}
        </div>
      </div>
    </section>
  );
}

/** Four tiles, one number each; each opens the part of the page it sums up. */
function Tiles({ model, onOpen }: { model: TaxModel; onOpen: (id: MoreId) => void }) {
  const { guide, receipts, extras } = model;
  const firstHalf = receipts.firstHalf.gross + (extras.otherFirstHalf ?? 0);
  const missing = guide.certificates.missing;
  const actual = actualAllowedFor(guide.income) && extras.expenseMethod === 'actual';
  const share = Math.min(100, Math.round(guide.vat.share * 100));
  const toSettings = () => document.querySelector('[data-testid="tax-guide-settings"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="tg-tiles" data-testid="tax-tiles">
      <div className="tg-tile">
        <p className="tg-tile-label">{tr("รายได้ทั้งปี")}</p>
        <b className="tg-tile-num">{formatCurrency(guide.gross)}</b>
        <p className="tg-note">{tr("ครึ่งแรก {0} · ครึ่งหลัง {1}", formatCurrency(firstHalf), formatCurrency(Math.max(0, guide.gross - firstHalf)))}</p>
        <button type="button" className="tg-tile-more" onClick={() => onOpen('income')}>{tr("ดูรายละเอียด")}<ArrowRight size={15} aria-hidden="true" /></button>
      </div>
      <div className={`tg-tile${missing > 0 ? ' is-must' : ''}`} data-testid="tax-tile-docs">
        <p className="tg-tile-label">{tr("เอกสาร")}</p>
        <b className="tg-tile-num">{missing > 0 ? tr("ขาด {0} ใบ", missing) : tr("ครบแล้ว")}</b>
        <p className="tg-note">{missing > 0 ? tr("ใบ 50 ทวิ จากงานที่ถูกหักภาษีไว้") : tr("ใบ 50 ทวิ ของงานที่ถูกหักภาษีครบแล้ว")}</p>
        <button type="button" className="tg-tile-more" onClick={() => onOpen('prepare')}>{missing > 0 ? tr("ดูใบที่ขาด") : tr("ดูเอกสารที่ต้องเตรียม")}<ArrowRight size={15} aria-hidden="true" /></button>
      </div>
      <div className="tg-tile">
        <p className="tg-tile-label">{tr("วิธีหักค่าใช้จ่าย")}</p>
        <b className="tg-tile-num">{actual ? tr("หักตามจริง") : tr("หักแบบเหมา")}</b>
        <p className="tg-note">{guide.compare ? (guide.compare.actual < guide.compare.flat ? tr("หักตามจริงคุ้มกว่า {0}", formatCurrency(guide.compare.flat - guide.compare.actual))
          : guide.compare.actual > guide.compare.flat ? tr("หักแบบเหมาคุ้มกว่า {0}", formatCurrency(guide.compare.actual - guide.compare.flat)) : tr("สองแบบเท่ากัน"))
          : actualAllowedFor(guide.income) ? tr("เลือกได้ว่าจะหักแบบเหมาหรือตามจริง") : tr("เงินได้แบบนี้หักแบบเหมาอย่างเดียว")}</p>
        <button type="button" className="tg-tile-more" onClick={toSettings}>{actualAllowedFor(guide.income) ? tr("เปลี่ยนวิธี") : tr("ดูการตั้งค่า")}<ArrowRight size={15} aria-hidden="true" /></button>
      </div>
      <div className={`tg-tile tg-vat is-${guide.vat.registered === true ? 'ok' : guide.vat.level}`} data-testid="tax-guide-vat">
        <p className="tg-tile-label"><Percent size={14} aria-hidden="true" />{tr("ภาษีมูลค่าเพิ่ม (VAT)")}</p>
        <b className="tg-tile-num">{guide.vat.registered === true ? tr("จดแล้ว") : `${share}%`}</b>
        <div className="tg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-label={tr("รายรับปีนี้เทียบกับเกณฑ์จด VAT")}><i style={{ width: `${share}%` }} /></div>
        <p className="tg-note">{tr("{0} จาก {1}", formatCurrency(guide.vat.revenue), formatCurrency(guide.vat.threshold))}</p>
        <p className="tg-note">{guide.vat.registered === true ? tr("จด VAT แล้ว ยื่น ภ.พ.30 ทุกเดือน ดูกำหนดได้ที่ ปฏิทิน › ยื่นภาษี")
          : guide.vat.level === 'over' ? tr("รายรับปีนี้เกิน 1.8 ล้านบาทแล้ว ต้องยื่นขอจดทะเบียน VAT ภายใน 30 วันนับจากวันที่เกิน")
          : guide.vat.level === 'near' ? tr("ใกล้ถึงเกณฑ์ 1.8 ล้านบาทแล้ว ถ้าเกินต้องจดทะเบียน VAT ภายใน 30 วัน เตรียมตัวไว้ก่อน")
          : tr("รายรับจากการขายหรือให้บริการยังไม่เกิน 1.8 ล้านบาทต่อปี ยังไม่ต้องจด VAT")}</p>
      </div>
    </div>
  );
}

/** How the figure is counted: the yearly working, with the half year above it when that return is filed. */
function CalcCard({ model }: { model: TaxModel }) {
  const { guide } = model;
  const half = guide.half ? guide.halfEstimate : null; const year = guide.estimate;
  const method = model.extras.expenseMethod === 'actual' && actualAllowedFor(guide.income) ? 'actual' : 'flat';
  const row = (name: string, value: number | null, opts: { minus?: boolean; strong?: boolean; good?: boolean } = {}) => value === null ? null : (
    <div className={opts.strong ? 'is-strong' : ''}><dt>{name}</dt><dd className={opts.good ? 'is-good' : ''}>{opts.minus && value > 0 ? `−${formatCurrency(value)}` : formatCurrency(value)}</dd></div>
  );
  return (
    <div className="tg-box tg-calc2" data-testid="tax-guide-estimate">
      <h3 className="tg-box-title"><ListChecks size={20} aria-hidden="true" />{tr("คำนวณยังไง")}</h3>
      {half && (
        <div className="tg-calc2-part">
          <p className="tg-calc-head">{tr("ครึ่งปีแรก (ภ.ง.ด.94)")}</p>
          <dl>
            {row(tr("รายได้รวม"), half.gross)}
            {row(expenseWords(guide, method), half.expense, { minus: true })}
            {row(tr("หัก ค่าลดหย่อนส่วนตัว"), half.allowance - half.extraAllowance, { minus: true })}
            {row(tr("หัก ค่าลดหย่อนอื่น ๆ"), half.extraAllowance, { minus: true })}
            {row(tr("เงินได้สุทธิ"), half.net, { strong: true })}
            {row(tr("ภาษีที่คำนวณได้"), half.tax)}
            {row(tr("หัก ภาษีหัก ณ ที่จ่าย"), half.wht, { minus: true })}
            {half.refund > 0 ? row(tr("ได้คืน"), half.refund, { strong: true, good: true }) : row(tr("ต้องชำระ"), half.due, { strong: true })}
          </dl>
          <p className="tg-note tg-calc-note"><Info size={14} aria-hidden="true" />{tr("ครึ่งปีใช้ค่าลดหย่อนส่วนตัว 30,000 บาท บุตรและพ่อแม่คนละครึ่ง ส่วนประกันและกองทุนคิดครึ่งหนึ่งของยอดทั้งปีที่กรอก ถ้าจ่ายช่วง ม.ค. ถึง มิ.ย. ไม่เท่านี้ ตัวเลขจะต่างไป")}</p>
        </div>
      )}
      {guide.half && !half && <p className="tg-note">{tr("ยังคิดตัวเลขครึ่งปีไม่ได้")}</p>}
      <div className="tg-calc2-part">
        {half && <p className="tg-calc-head">{tr("ทั้งปี (ภ.ง.ด.90)")}</p>}
        {year ? <dl>
          {row(tr("รายได้รวม"), guide.gross)}
          {year.salary > 0 ? row(tr("เงินเดือนทั้งปี"), year.salary) : null}
          {row(expenseWords(guide, method), year.expense, { minus: true })}
          {row(tr("หัก ค่าลดหย่อนส่วนตัว"), year.allowance - year.extraAllowance, { minus: true })}
          {row(tr("หัก ค่าลดหย่อนอื่น ๆ"), year.extraAllowance, { minus: true })}
          {year.donations > 0 ? row(tr("หัก เงินบริจาค"), year.donations, { minus: true }) : null}
          {row(tr("เงินได้สุทธิ"), year.net, { strong: true })}
          {row(year.minimumUsed ? tr("ภาษีที่คำนวณได้ (แบบ 0.5% ของเงินได้)") : tr("ภาษีที่คำนวณได้"), year.tax)}
          {row(tr("หัก ภาษีหัก ณ ที่จ่าย"), year.wht, { minus: true })}
          {year.halfPaid > 0 ? row(tr("หัก ภาษีที่จ่ายตอนยื่นครึ่งปี"), year.halfPaid, { minus: true }) : null}
          {year.refund > 0 ? row(tr("ได้คืน"), year.refund, { strong: true, good: true }) : row(tr("ต้องชำระ"), year.due, { strong: true })}
        </dl> : <p className="tg-note">{tr("ยังคิดตัวเลขทั้งปีไม่ได้")}</p>}
      </div>
    </div>
  );
}

/** One folded part of the page: a row with its title and a short summary; open, the same boxes as before. */
function More({ id, open, onToggle, icon: Icon, title, aside, tone, children }: {
  id: MoreId; open: boolean; onToggle: (id: MoreId) => void; icon: typeof Wallet; title: string; aside: string; tone?: 'must'; children: React.ReactNode;
}) {
  return (
    <section className={`tg-more${open ? ' is-open' : ''}`} id={`tg-more-${id}`} data-testid={`tax-more-${id}`}>
      <button type="button" className="tg-more-head" aria-expanded={open} aria-controls={`tg-more-body-${id}`} onClick={() => onToggle(id)}>
        <span className="tg-more-icon" aria-hidden="true"><Icon size={18} /></span>
        <span className="tg-more-title">{title}</span>
        <span className={`tg-more-aside${tone ? ` is-${tone}` : ''}`}>{aside}</span>
        <ChevronDown size={18} className="tg-more-chev" aria-hidden="true" />
      </button>
      {open && <div className="tg-more-body" id={`tg-more-body-${id}`}>{children}</div>}
    </section>
  );
}

/** The year's income by half, from the app and from outside it. */
function IncomeCard({ model }: { model: TaxModel }) {
  const { receipts, extras, payments } = model;
  const one = (title: string, fromApp: number, count: number, outside: number | undefined, testId: string) => (
    <div className="tg-inc-row" data-testid={testId}>
      <div><p className="tg-inc-title">{title}</p><p className="tg-note">{tr("รับเงินในแอป {0} รายการ", count)}{outside ? ` · ${tr("นอกแอป {0}", formatCurrency(outside))}` : ''}</p></div>
      <b>{formatCurrency(fromApp + (outside ?? 0))}</b>
    </div>
  );
  return (
    <div className="tg-box tg-inc" data-testid="tax-guide-income">
      <h3 className="tg-box-title"><Wallet size={20} aria-hidden="true" />{tr("รายได้ของปีนี้")}</h3>
      {one(tr("ครึ่งปีแรก (ม.ค. ถึง มิ.ย.)"), receipts.firstHalf.gross, payments.firstHalf, extras.otherFirstHalf, 'tax-income-h1')}
      {one(tr("ครึ่งปีหลัง (ก.ค. ถึง ธ.ค.)"), receipts.secondHalf.gross, payments.secondHalf, extras.otherSecondHalf, 'tax-income-h2')}
      <div className="tg-inc-row is-total"><p className="tg-inc-title">{tr("รายได้รวมทั้งปี")}</p><b>{formatCurrency(model.guide.gross)}</b></div>
      <p className="tg-note">{tr("นับตามวันที่รับเงินจริง ก่อนหักภาษี ณ ที่จ่าย งานที่ยังไม่ได้รับเงินจะไม่ถูกนับ")}</p>
    </div>
  );
}

/** How to count: flat or actual expenses, money received outside the app, the allowances. */
function SettingsCard({ model, onUpdateSettings, onSaveAllowances, onAsk }: {
  model: TaxModel; onUpdateSettings: (settings: AppSettings) => void; onSaveAllowances: (next: GuideExtras) => void; onAsk: () => void;
}) {
  const { guide, allowances, married } = model;
  const canActual = actualAllowedFor(guide.income);
  const actual = canActual && model.extras.expenseMethod === 'actual';
  const flatNote = guide.income === '40(2)' || guide.income === 'unsure' ? tr("เงินได้ 40(2) กฎหมายให้หักแบบเหมาอย่างเดียว 50% ไม่เกิน 100,000 บาท")
    : guide.income === '40(6)' ? tr("วิชาชีพอิสระ หักเหมา 30% (ประกอบโรคศิลปะและประณีตศิลปกรรม 60%) ไม่ต้องเก็บหลักฐาน")
    : tr("หักเหมา 60% ไม่ต้องเก็บหลักฐานค่าใช้จ่าย");
  const amountValue = (value: number | undefined) => (value ? value : '');
  const toNumber = (raw: string) => (raw.trim() === '' ? undefined : Math.max(0, Number(raw) || 0));
  const [adding, setAdding] = React.useState(false);
  const items = ALLOWANCES().filter(item => !item.marriedOnly || married);
  const added = items.filter(item => allowances[item.key] !== undefined && allowances[item.key] !== false);
  const left = items.filter(item => !added.includes(item));
  const set = (key: AllowanceKey, value: number | boolean | undefined) => {
    const next: Record<string, unknown> = { ...allowances, [key]: value };
    if (value === undefined) delete next[key];
    onSaveAllowances(next as GuideExtras);
  };
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!adding) return;
    const close = (event: MouseEvent) => { if (!menuRef.current?.contains(event.target as Node)) setAdding(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [adding]);
  const rules = TAX_RULES[guide.be];
  return (
    <div className="tg-box tg-set" data-testid="tax-guide-settings">
      <h3 className="tg-box-title"><SlidersHorizontal size={20} aria-hidden="true" />{tr("ตั้งค่าการคำนวณ")}</h3>

      <div className="tg-set-group">
        <p className="tg-set-label">{tr("วิธีหักค่าใช้จ่าย")}</p>
        <div className="tg-seg" role="radiogroup" aria-label={tr("วิธีหักค่าใช้จ่าย")}>
          <button type="button" role="radio" aria-checked={!actual} onClick={() => onUpdateSettings(model.update({ deductionMethod: 'เหมา' }))}>{tr("หักแบบเหมา")}</button>
          <button type="button" role="radio" aria-checked={actual} disabled={!canActual} onClick={() => onUpdateSettings(model.update({ deductionMethod: 'ตามจริง' }))}>{tr("หักตามจริง")}</button>
        </div>
        <p className="tg-note">{actual ? tr("ใส่เฉพาะค่าใช้จ่ายที่เกี่ยวกับงานและมีหลักฐาน ตั้งต้นจากรายจ่ายที่บันทึกในแอป แก้ได้") : flatNote}</p>
        {actual && (
          <div className="tg-set-two">
            <label><span>{tr("ค่าใช้จ่ายจริง ม.ค. ถึง มิ.ย.")}</span>
              <NumberInput className="tg-input" allowNegative={false} value={model.actual.firstHalf || ''} onChange={raw => onUpdateSettings(model.update({ firstHalfActualExpenseOverride: toNumber(raw) ?? 0 }))} aria-label={tr("ค่าใช้จ่ายจริง ม.ค. ถึง มิ.ย.")} /></label>
            <label><span>{tr("ค่าใช้จ่ายจริง ก.ค. ถึง ธ.ค.")}</span>
              <NumberInput className="tg-input" allowNegative={false} value={model.actual.secondHalf || ''} onChange={raw => onUpdateSettings(model.update({ secondHalfActualExpenseOverride: toNumber(raw) ?? 0 }))} aria-label={tr("ค่าใช้จ่ายจริง ก.ค. ถึง ธ.ค.")} /></label>
          </div>
        )}
        {actual && model.actual.edited && <button type="button" className="tg-link" onClick={() => onUpdateSettings(model.update({ firstHalfActualExpenseOverride: undefined, secondHalfActualExpenseOverride: undefined }))}>{tr("ใช้ยอดที่บันทึกในแอป ({0})", formatCurrency(model.recorded.fullYear))}</button>}
        {guide.compare && (
          <p className="tg-compare-line" data-testid="tax-guide-method-compare">
            {tr("หักแบบเหมา: {0}", guide.compare.flat > 0 ? tr("จ่าย {0}", formatCurrency(guide.compare.flat)) : tr("คืน {0}", formatCurrency(-guide.compare.flat)))}
            {' · '}{tr("หักตามจริง: {0}", guide.compare.actual > 0 ? tr("จ่าย {0}", formatCurrency(guide.compare.actual)) : tr("คืน {0}", formatCurrency(-guide.compare.actual)))}
            <b>{guide.compare.actual < guide.compare.flat ? tr("หักตามจริงคุ้มกว่า {0}", formatCurrency(guide.compare.flat - guide.compare.actual))
              : guide.compare.actual > guide.compare.flat ? tr("หักแบบเหมาคุ้มกว่า {0}", formatCurrency(guide.compare.actual - guide.compare.flat)) : tr("สองแบบเท่ากัน")}</b>
          </p>
        )}
      </div>

      <div className="tg-set-group">
        <p className="tg-set-label">{tr("รายได้นอกแอป (ถ้ามี)")}</p>
        <div className="tg-set-two">
          <label><span>{tr("ช่วง ม.ค. ถึง มิ.ย.")}</span>
            <NumberInput className="tg-input" allowNegative={false} value={amountValue(model.extras.otherFirstHalf)} onChange={raw => onUpdateSettings(model.update({ firstHalfOtherRevenue: toNumber(raw) }))} aria-label={tr("รายได้นอกแอป ช่วง ม.ค. ถึง มิ.ย.")} /></label>
          <label><span>{tr("ช่วง ก.ค. ถึง ธ.ค.")}</span>
            <NumberInput className="tg-input" allowNegative={false} value={amountValue(model.extras.otherSecondHalf)} onChange={raw => onUpdateSettings(model.update({ secondHalfOtherRevenue: toNumber(raw) }))} aria-label={tr("รายได้นอกแอป ช่วง ก.ค. ถึง ธ.ค.")} /></label>
        </div>
      </div>

      <div className="tg-set-group">
        <div className="tg-set-row">
          <p className="tg-set-label">{tr("ค่าลดหย่อนเพิ่มเติม")}</p>
          <div className="tg-add" ref={menuRef}>
            <button type="button" className={uiSecondaryButton} aria-expanded={adding} aria-haspopup="menu" onClick={() => setAdding(open => !open)} disabled={!left.length} data-testid="tax-add-allowance"><Plus size={16} aria-hidden="true" />{tr("เพิ่มค่าลดหย่อน")}</button>
            {adding && (
              <div className="tg-add-menu" role="menu">
                {left.map(item => (
                  <button key={item.key} type="button" role="menuitem" onClick={() => { set(item.key, item.kind === 'flag' ? true : item.kind === 'count' ? 1 : 0); setAdding(false); }}>
                    <b>{item.label}</b><span>{item.hint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {added.length === 0 ? <p className="tg-note">{tr("ตอนนี้นับแค่ค่าลดหย่อนส่วนตัว {0} บาท กดเพิ่มรายการที่มี หรือให้เลขาถามทีละข้อ", (rules?.allowances.find(a => a.id === 'personal')?.cap ?? 60_000).toLocaleString('en-US'))}</p> : (
          <ul className="tg-al-list">
            {added.map(item => (
              <li key={item.key} data-testid={`tax-allowance-${item.key}`}>
                <div className="tg-al-words"><b>{item.label}</b><span>{item.hint}</span></div>
                {item.kind === 'amount' && <NumberInput className="tg-input tg-al-input" allowNegative={false} value={amountValue(allowances[item.key] as number | undefined)} placeholder="0"
                  onChange={raw => set(item.key, toNumber(raw) ?? 0)} aria-label={item.label} />}
                {item.kind === 'count' && (
                  <div className="tg-stepper" role="group" aria-label={item.label}>
                    <button type="button" aria-label={tr("ลด")} onClick={() => set(item.key, Math.max(0, Number(allowances[item.key] ?? 0) - 1))}>−</button>
                    <output>{Number(allowances[item.key] ?? 0)}</output>
                    <button type="button" aria-label={tr("เพิ่ม")} onClick={() => set(item.key, Math.min(item.max ?? 9, Number(allowances[item.key] ?? 0) + 1))}>+</button>
                  </div>
                )}
                <button type="button" className="tg-al-remove" aria-label={tr("ลบ {0}", item.label)} onClick={() => set(item.key, undefined)}><X size={16} /></button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="tg-link" onClick={onAsk}><ListChecks size={15} aria-hidden="true" />{tr("ให้เลขาถามทีละข้อ")}</button>
      </div>
    </div>
  );
}

/** Worked examples at the account's own income type and status, each run through the same estimator. */
function Examples({ model }: { model: TaxModel }) {
  const { guide, input } = model;
  const half = Boolean(guide.half);
  const cases: { id: string; title: string; firstHalf: number; year: number }[] = [
    { id: 'small', title: tr("รายได้ทั้งปี 20,000 บาท"), firstHalf: 10_000, year: 20_000 },
    { id: 'edge', title: tr("รายได้ทั้งปี 60,000 บาท"), firstHalf: 30_000, year: 60_000 },
    ...(half ? [{ id: 'half', title: tr("รายได้ครึ่งปีแรก 200,000 บาท"), firstHalf: 200_000, year: 400_000 }] : []),
    { id: 'big', title: tr("รายได้ทั้งปี 500,000 บาท"), firstHalf: 250_000, year: 500_000 },
  ];
  const [open, setOpen] = React.useState('small');
  const say = (c: typeof cases[number]) => {
    const g = taxGuide({ ...input, extras: {}, receipts: { firstHalf: { gross: c.firstHalf, wht: 0 }, fullYear: { gross: c.year, wht: 0 } } });
    if (!g.annual) return '';
    const parts: string[] = [];
    if (g.half) parts.push(g.half.must === true ? tr("ครึ่งปีแรกได้ {0} เกิน 60,000 บาท ต้องยื่น ภ.ง.ด.94 ภาษีประมาณ {1}", formatCurrency(c.firstHalf), formatCurrency(g.halfEstimate?.due ?? 0))
      : tr("ไม่ต้องยื่น ภ.ง.ด.94 เพราะรายได้ครึ่งปีแรกไม่เกิน 60,000 บาท"));
    parts.push(g.annual.must === true ? tr("ต้องยื่น ภ.ง.ด.90 ภาษีทั้งปีประมาณ {0}", formatCurrency(g.estimate?.tax ?? 0)) + (g.estimate && g.estimate.halfPaid > 0 ? tr(" หักที่จ่ายตอนครึ่งปีแล้ว เหลือจ่ายประมาณ {0}", formatCurrency(g.estimate.due)) : '')
      : tr("ยังไม่ถึงเกณฑ์ต้องยื่น ภ.ง.ด.90 แต่แนะนำให้ยื่นไว้เป็นหลักฐานรายได้"));
    return parts.join(' ');
  };
  return (
    <div className="tg-box tg-examples" data-testid="tax-guide-examples">
      <h3 className="tg-box-title"><Lightbulb size={20} aria-hidden="true" />{tr("ตัวอย่างประกอบ")}</h3>
      <p className="tg-note">{tr("คิดแบบเดียวกับรายได้ของคุณ ยังไม่รวมค่าลดหย่อนอื่นและภาษีที่ถูกหักไว้")}</p>
      {cases.map(c => (
        <div key={c.id} className={`tg-ex${open === c.id ? ' is-open' : ''}`}>
          <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? '' : c.id)}>{c.title}<ChevronDown size={18} aria-hidden="true" /></button>
          {open === c.id && <p>{say(c)}</p>}
        </div>
      ))}
    </div>
  );
}
