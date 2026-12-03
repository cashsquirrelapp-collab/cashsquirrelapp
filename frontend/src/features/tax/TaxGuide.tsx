import React from 'react';
import { BadgeCheck, CalendarClock, ChevronDown, ExternalLink, FileCheck2, ListChecks, Wallet } from 'lucide-react';
import type { AppSettings, Job } from '../../../../shared/types';
import { readBusinessProfile, type BusinessProfile } from '../../../../shared/businessProfile';
import { taxReceiptSummaryForYear } from '../../../../shared/tax';
import { taxGuide, type GuideReturn } from '../../../../shared/taxGuide';
import { paidYearOf, wht50StatusOf } from '../../../../shared/vaultStatus';
import { uiSurface, uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { Modal } from '../../components/ui/Modal';
import { dateLocale, formatCurrency } from '../../utils';
import { BusinessQuestions } from '../labs/BusinessQuestions';
import { useVaultMaybe } from '../vault/VaultProvider';
import { tr } from '../../i18n/tr';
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
  const [asking, setAsking] = React.useState(false);
  const profile = readBusinessProfile(settings.business);
  const married = settings.taxGuide?.married === true;
  const receipts = React.useMemo(() => taxReceiptSummaryForYear(jobs, taxYear), [jobs, taxYear]);
  // 50 ทวิ still waited for, among the jobs paid in this tax year.
  const missing = React.useMemo(() => (vault ? jobs.filter(job => paidYearOf(job) === taxYear && wht50StatusOf(job, vault.files) === 'waiting').length : 0), [jobs, taxYear, vault]);
  const guide = taxGuide({ profile, married, taxYear, today: todayBangkok(), missingCertificates: missing,
    receipts: { firstHalf: { gross: receipts.firstHalf.gross, wht: receipts.firstHalf.wht }, fullYear: { gross: receipts.fullYear.gross, wht: receipts.fullYear.wht } } });
  const saveProfile = (next: BusinessProfile) => { onUpdateSettings({ ...settings, business: next }); setAsking(false); };
  const setMarried = (value: boolean) => onUpdateSettings({ ...settings, taxGuide: { ...settings.taxGuide, married: value } });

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
      <article key={item.form} className={`${uiSurface} tg-card`} data-testid={`tax-guide-${item.form}`}>
        <div className="tg-card-head">
          <span className="tg-icon" aria-hidden="true">{yearly ? <FileCheck2 size={18} /> : <CalendarClock size={18} />}</span>
          <div className="min-w-0">
            <h3 className="tg-card-title">{yearly ? tr("ยื่นภาษีประจำปี") : tr("ยื่นภาษีครึ่งปี")}</h3>
            <p className="tg-card-sub">{yearly ? tr("แบบ ภ.ง.ด.90") : tr("แบบ ภ.ง.ด.94")}</p>
          </div>
          <span className={`tg-pill is-${v.tone}`}>{v.text}</span>
        </div>
        <p className="tg-when">{when(item)}</p>
        <p className="tg-note">{item.onlineDueText ? tr("ยื่นออนไลน์ได้ถึง {0}", item.onlineDueText) : tr("วันสุดท้ายของการยื่นออนไลน์ กรมสรรพากรยังไม่ประกาศ ยึด {0} ไว้ก่อน", item.paperDueText)}</p>
        <p className="tg-why">{yearly
          ? (item.must === true ? tr("ปีนี้รับเงินแล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่น แม้คำนวณแล้วไม่มีภาษีต้องจ่ายก็ต้องยื่น", formatCurrency(item.income), formatCurrency(item.threshold))
            : item.must === 'spouse' ? tr("ปีนี้รับเงินแล้ว {0} เกณฑ์ของผู้มีคู่สมรสนับรายได้สองคนรวมกัน {1}", formatCurrency(item.income), formatCurrency(item.threshold))
            : tr("ปีนี้รับเงินแล้ว {0} ยังไม่เกินเกณฑ์ {1}", formatCurrency(item.income), formatCurrency(item.threshold)))
          : (item.must === 'check' ? tr("เงินที่รับช่วง ม.ค. ถึง มิ.ย. รวม {0} นับเฉพาะส่วนที่เป็นกิจการของตัวเองหรือวิชาชีพอิสระ ถ้าส่วนนั้นเกิน {1} ต้องยื่น", formatCurrency(item.income), formatCurrency(item.threshold))
            : item.must === true ? tr("รับเงินช่วง ม.ค. ถึง มิ.ย. แล้ว {0} เกินเกณฑ์ {1} จึงต้องยื่นครึ่งปี ภาษีที่จ่ายรอบนี้นำไปหักตอนยื่นประจำปีได้", formatCurrency(item.income), formatCurrency(item.threshold))
            : tr("รับเงินช่วง ม.ค. ถึง มิ.ย. {0} ยังไม่เกินเกณฑ์ {1}", formatCurrency(item.income), formatCurrency(item.threshold)))}</p>
        {item.phase === 'past' && item.must === true && <p className="tg-late">{tr("ถ้ายังไม่ได้ยื่น ยื่นย้อนหลังได้ที่กรมสรรพากร อาจมีค่าปรับและเงินเพิ่ม ยิ่งยื่นเร็วยิ่งน้อย")}</p>}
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
        <div className="min-w-0">
          <h2 id="tg-title" className="tg-title">{tr("พาไปยื่นภาษี ปีภาษี {0}", guide.be)}</h2>
          <p className="tg-lead">{tr("ดูจากรายการที่จดไว้ในแอป บอกว่าต้องยื่นอะไร เมื่อไร และประมาณเท่าไร")}</p>
        </div>
        {guide.status === 'ready' && (
          <div className="tg-switch" role="radiogroup" aria-label={tr("สถานะ")}>
            <button type="button" role="radio" aria-checked={!married} onClick={() => setMarried(false)}>{tr("โสด")}</button>
            <button type="button" role="radio" aria-checked={married} onClick={() => setMarried(true)}>{tr("มีคู่สมรส")}</button>
          </div>
        )}
      </div>

      {guide.status === 'no_profile' && (
        <div className={`${uiSurface} tg-empty`} data-testid="tax-guide-ask">
          <p className="tg-card-title">{tr("ตอบคำถามสั้น ๆ 6 ข้อก่อน")}</p>
          <p className="tg-note">{tr("เช่น รับงานแบบไหน จด VAT หรือยัง เพื่อบอกได้ว่าคุณต้องยื่นแบบไหนและเมื่อไร ตอบครั้งเดียว แก้ทีหลังได้")}</p>
          <button type="button" className={uiPrimaryButton} onClick={() => setAsking(true)}>{tr("เริ่มตอบคำถาม")}</button>
        </div>
      )}
      {guide.status === 'juristic' && (
        <div className={`${uiSurface} tg-empty`}>
          <p className="tg-card-title">{tr("ส่วนนี้สำหรับบุคคลธรรมดา")}</p>
          <p className="tg-note">{tr("บัญชีนี้ตั้งเป็นนิติบุคคล กำหนดยื่นของบริษัทและห้างหุ้นส่วนดูได้ที่ ปฏิทิน › ยื่นภาษี")}</p>
          <button type="button" className={uiSecondaryButton} onClick={() => setAsking(true)}>{tr("แก้คำตอบ")}</button>
        </div>
      )}
      {guide.status === 'no_rules' && <div className={`${uiSurface} tg-empty`}><p className="tg-note">{tr("ยังไม่มีตารางกฎภาษีของปีนี้ เลือกปีภาษีอื่นด้านบน")}</p></div>}

      {guide.status === 'ready' && guide.annual && (<>
        <p className="tg-profile">
          <span>{tr("รูปแบบรายได้ของคุณ:")} <b>{incomeWords[guide.income]}</b></span>
          <button type="button" onClick={() => setAsking(true)}>{tr("แก้คำตอบ")}</button>
        </p>
        {guide.income === 'unsure' && <p className="tg-hint">{tr("ยังไม่แน่ใจประเภทเงินได้: ดูช่อง “ประเภทเงินได้” ในใบ 50 ทวิ ที่ได้รับ ตัวเลขด้านล่างคิดแบบรับงานเป็นครั้งจากผู้ว่าจ้าง (40(2)) ไปก่อน")}</p>}

        {/* The answer first, large, with เลขากระรอก in its accountant's outfit (owner, 2026-12-03: "UI ยังไม่มีความน่าสนใจพอ"): the
            estimate as the headline on espresso, what to file and how long is left as chips, the working behind a tap. */}
        <div className="tg-hero" data-testid="tax-guide-estimate">
          <img className="tg-hero-char" src="/plans/outfit-plus-v1.png" alt="" aria-hidden="true" width={520} height={484} decoding="async" />
          <p className="tg-hero-label">{tr("ประมาณภาษีปีนี้")} · {tr("คิดจากเงินที่รับแล้วถึงวันนี้")}</p>
          {estimate ? (
            <p className="tg-figure" data-testid="tax-guide-figure">{estimate.due > 0 ? <><span>{tr("น่าจะต้องจ่ายเพิ่มประมาณ")}</span><b>{formatCurrency(estimate.due)}</b></>
              : estimate.refund > 0 ? <><span>{tr("น่าจะได้เงินคืนประมาณ")}</span><b className="is-good">{formatCurrency(estimate.refund)}</b></>
              : <><span>{tr("ยังไม่มีภาษีต้องจ่ายเพิ่ม")}</span><b className="is-good">{formatCurrency(0)}</b></>}</p>
          ) : <p className="tg-hero-none">{guide.income === 'mixed' ? tr("รายได้สองแบบหักค่าใช้จ่ายไม่เท่ากัน แยกยอดแต่ละแบบในเครื่องคำนวณด้านล่างเพื่อดูตัวเลข") : tr("ยังไม่มีเงินที่รับในปีนี้ เมื่อบันทึกรับเงินของงานแล้ว ตัวเลขจะขึ้นที่นี่")}</p>}
          <div className="tg-chips">
            <span className={`tg-chip${guide.annual.must === true ? ' is-hot' : ''}`}><FileCheck2 size={15} aria-hidden="true" />{guide.annual.must === true ? tr("ต้องยื่น ภ.ง.ด.90") : guide.annual.must === false ? tr("ยังไม่ถึงเกณฑ์ต้องยื่น") : tr("ขึ้นกับรายได้ของคู่สมรส")}</span>
            {guide.annual.daysLeft !== null && <span className="tg-chip"><CalendarClock size={15} aria-hidden="true" />{tr("เหลืออีก {0} วัน", guide.annual.daysLeft)}</span>}
            <span className="tg-chip"><Wallet size={15} aria-hidden="true" />{tr("รับแล้ว {0}", formatCurrency(guide.gross))}</span>
          </div>
          {estimate && (
            <details className="tg-work">
              <summary>{tr("ดูที่มาของตัวเลข")}<ChevronDown size={15} aria-hidden="true" /></summary>
              <dl className="tg-rows">
                <div><dt>{tr("เงินที่รับแล้วปีนี้")}</dt><dd>{formatCurrency(guide.gross)}</dd></div>
                <div><dt>{tr("หักค่าใช้จ่ายแบบเหมาตามกฎหมาย")}</dt><dd>− {formatCurrency(estimate.expense)}</dd></div>
                <div><dt>{tr("ลดหย่อนส่วนตัว")}</dt><dd>− {formatCurrency(estimate.allowance)}</dd></div>
                <div><dt>{tr("เงินได้ที่นำไปคิดภาษี")}</dt><dd>{formatCurrency(estimate.net)}</dd></div>
                <div><dt>{tr("ภาษีทั้งปี")}</dt><dd>{formatCurrency(estimate.tax)}</dd></div>
                <div><dt>{tr("ถูกหัก ณ ที่จ่ายไว้แล้ว")}</dt><dd>− {formatCurrency(estimate.wht)}</dd></div>
              </dl>
              <p className="tg-hero-small">{tr("เป็นตัวเลขประมาณ ยังไม่รวมค่าลดหย่อนอื่น เช่น ประกัน กองทุน บิดามารดา ใส่เพิ่มได้ในเครื่องคำนวณด้านล่าง")}</p>
            </details>
          )}
        </div>

        {/* The tax year as a road: where today is, and which stops are this account's. */}
        <ol className="tg-road" aria-label={tr("เส้นทางภาษีของปีนี้")}>
          {road.map(stop => (
            <li key={stop.id} className={`is-${stop.state}`}>
              <span className="tg-road-dot" aria-hidden="true">{stop.state === 'done' ? <BadgeCheck size={16} /> : stop.n}</span>
              <span className="tg-road-when">{stop.when}</span>
              <b>{stop.title}</b>
              <span className="tg-road-note">{stop.note}</span>
            </li>
          ))}
        </ol>

        <div className="tg-grid">
          {returnCard(guide.annual)}
          {guide.half ? returnCard(guide.half) : (
            <article className={`${uiSurface} tg-card`} data-testid="tax-guide-no-half">
              <div className="tg-card-head">
                <span className="tg-icon" aria-hidden="true"><BadgeCheck size={18} /></span>
                <div className="min-w-0"><h3 className="tg-card-title">{tr("ยื่นภาษีครึ่งปี")}</h3><p className="tg-card-sub">{tr("แบบ ภ.ง.ด.94")}</p></div>
                <span className="tg-pill is-free">{tr("ไม่ต้องยื่น")}</span>
              </div>
              <p className="tg-why">{tr("แบบครึ่งปีเป็นของคนที่มีกิจการของตัวเอง ค่าเช่า หรือวิชาชีพอิสระ รายได้จากการรับงานเป็นครั้งจากผู้ว่าจ้างยื่นปีละครั้งพอ")}</p>
            </article>
          )}

          <article className={`${uiSurface} tg-card`} data-testid="tax-guide-steps">
            <div className="tg-card-head">
              <span className="tg-icon" aria-hidden="true"><ListChecks size={18} /></span>
              <div className="min-w-0"><h3 className="tg-card-title">{tr("ก่อนยื่น เตรียม 4 อย่าง")}</h3><p className="tg-card-sub">{tr("ทำตามลำดับ")}</p></div>
            </div>
            <ol className="tg-steps">
              <li><i aria-hidden="true">1</i><span><b>{tr("เก็บใบ 50 ทวิ ให้ครบ")}</b>{guide.certificates.missing > 0 ? tr("ยังขาดอีก {0} ใบ ดูรายชื่องานที่เมนู เอกสาร 50 ทวิ", guide.certificates.missing) : tr("ขอจากผู้ว่าจ้างทุกรายที่หักภาษีไว้ เก็บไฟล์ไว้ที่เมนู เอกสาร 50 ทวิ")}</span></li>
              <li><i aria-hidden="true">2</i><span><b>{tr("ตรวจว่าจดเงินที่รับครบ")}</b>{tr("งานที่ได้เงินแล้วในปีนี้ต้องบันทึกรับเงินครบทุกงาน ตัวเลขจึงตรงกับที่ผู้ว่าจ้างแจ้งกรมสรรพากร")}</span></li>
              <li><i aria-hidden="true">3</i><span><b>{tr("รวบรวมหลักฐานลดหย่อน")}</b>{tr("เช่น ประกันชีวิต ประกันสุขภาพ ประกันสังคม กองทุน ดอกเบี้ยบ้าน")}</span></li>
              <li><i aria-hidden="true">4</i><span><b>{tr("ยื่นที่เว็บกรมสรรพากร")}</b>{guide.annual.phase === 'before' ? tr("เปิดให้ยื่นตั้งแต่ {0}", day(guide.annual.opens)) : tr("กรอกตัวเลขตามด้านบนแล้วกดยื่นด้วยตัวเอง")}</span></li>
            </ol>
            <a className={`${uiSecondaryButton} tg-link`} href={E_FILING} target="_blank" rel="noopener noreferrer">{tr("เปิดเว็บยื่นภาษีของกรมสรรพากร")}<ExternalLink size={15} aria-hidden="true" /></a>
          </article>
        </div>

        <div className={`${uiSurface} tg-vat is-${guide.vat.registered === true ? 'ok' : guide.vat.level}`} data-testid="tax-guide-vat">
          <div className="tg-vat-top">
            <p className="tg-card-title">{tr("ภาษีมูลค่าเพิ่ม (VAT)")}</p>
            <p className="tg-vat-num">{tr("{0} จาก {1}", formatCurrency(guide.vat.revenue), formatCurrency(guide.vat.threshold))}</p>
          </div>
          <div className="tg-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(guide.vat.share * 100))} aria-label={tr("รายรับปีนี้เทียบกับเกณฑ์จด VAT")}><i style={{ width: `${Math.min(100, Math.round(guide.vat.share * 100))}%` }} /></div>
          <p className="tg-note">{guide.vat.registered === true ? tr("จด VAT แล้ว ยื่น ภ.พ.30 ทุกเดือน ดูกำหนดได้ที่ ปฏิทิน › ยื่นภาษี")
            : guide.vat.level === 'over' ? tr("รายรับปีนี้เกิน 1.8 ล้านบาทแล้ว ต้องยื่นขอจดทะเบียน VAT ภายใน 30 วันนับจากวันที่เกิน")
            : guide.vat.level === 'near' ? tr("ใกล้ถึงเกณฑ์ 1.8 ล้านบาทแล้ว ถ้าเกินต้องจดทะเบียน VAT ภายใน 30 วัน เตรียมตัวไว้ก่อน")
            : tr("รายรับจากการขายหรือให้บริการยังไม่เกิน 1.8 ล้านบาทต่อปี ยังไม่ต้องจด VAT")}</p>
        </div>

        <details className={`${uiSurface} tg-terms`}>
          <summary>{tr("คำศัพท์ภาษีที่ควรรู้")}<ChevronDown size={16} aria-hidden="true" /></summary>
          <dl>{terms.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>
        </details>
        <p className="tg-foot">{guide.rules === 'carried'
          ? tr("อัตราและเกณฑ์ของปีภาษี {0} ใช้ตามกฎหมายที่ตรวจกับกรมสรรพากรล่าสุดของปีก่อน กรมสรรพากรจะออกคู่มือของปีนี้ช่วงเปิดให้ยื่น ตัวเลขเป็นข้อมูลประกอบ ไม่ใช่คำปรึกษาทางภาษี", guide.be)
          : tr("อัตราและเกณฑ์ตรวจกับคู่มือของกรมสรรพากรแล้ว ตัวเลขเป็นข้อมูลประกอบ ไม่ใช่คำปรึกษาทางภาษี")}</p>
      </>)}

      <Modal open={asking} onClose={() => setAsking(false)} label={tr("คำถามเรื่องธุรกิจ")} width={640}>
        <BusinessQuestions profile={profile} onSave={saveProfile} />
      </Modal>
    </section>
  );
}
