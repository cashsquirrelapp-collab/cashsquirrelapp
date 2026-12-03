import React from 'react';
import { ArrowLeft, Check, ChevronRight, CircleHelp, Copy, ExternalLink, MessageCircle, ShieldAlert } from 'lucide-react';
import type { AppSettings } from '../../../../shared/types';
import { TAX_RULES } from '../../../../shared/taxRules';
import { actualAllowedFor, type GuideReturn } from '../../../../shared/taxGuide';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { dateLocale, formatCurrency } from '../../utils';
import type { TaxModel } from './taxModel';
import { tr } from '../../i18n/tr';

// After the figure, the real filing (owner, 2026-12-03: "เวลาไปเสียจริง ต้องเตรียมหลักฐานอะไร ... ยื่นแบบไหน ... วิธีการขอคืน"):
// where each document comes from, the e-filing steps with the account's own numbers to copy, paying or getting money
// back, which return each kind of earner files, and ready answers with "ถามเลขาเรื่องนี้" (owner: an AI to talk tax).
// Checked against the Revenue Department on 2026-12-03 (rd.go.th 63437, 63908; efiling.rd.go.th ask and register pages;
// ewht.rd.go.th; the ภ.ง.ด.94 guide for 2569). The ready answers are fixed text with the account's numbers: no model.
// On phones the route is one page per step (owner: "ทำให้มันมีหลายขั้นตอนหรือหลายหน้า"); computers show the same parts
// laid out beside each other.

export const E_FILING = 'https://efiling.rd.go.th/rd-cms/';
const day = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const lawWords = (income: string) => income === 'mixed' ? tr("เงินได้มาตรา 40(2) และ 40(8)") : income === 'unsure' ? tr("เงินได้มาตรา 40(2)") : tr("เงินได้มาตรา {0}", income);

export type Topic = 'home' | 'income' | 'half' | 'year' | 'docs' | 'file' | 'money' | 'forms' | 'all';

/** The ready answers for a step: fixed words with the account's own figures. */
function answers(model: TaxModel, topic: Topic): { q: string; a: string }[] {
  const { guide } = model;
  const year = guide.estimate; const half = guide.halfEstimate;
  const money = year ? (year.due > 0 ? tr("ภาษีทั้งปีประมาณ {0} หักภาษีที่ถูกหักไว้และที่จ่ายตอนครึ่งปีแล้ว เหลือจ่ายประมาณ {1}", formatCurrency(year.tax), formatCurrency(year.due))
    : year.refund > 0 ? tr("ผู้ว่าจ้างหักภาษีส่งสรรพากรแทนคุณไปแล้ว {0} แต่ภาษีทั้งปีจริงประมาณ {1} ส่วนที่หักเกิน {2} ขอคืนได้ตอนยื่น", formatCurrency(year.wht + year.halfPaid), formatCurrency(year.tax), formatCurrency(year.refund))
    : tr("ภาษีทั้งปีประมาณ {0} เท่ากับที่ถูกหักไว้แล้ว ยังไม่มีภาษีต้องจ่ายเพิ่ม", formatCurrency(year.tax))) : tr("ยังไม่มีเงินที่รับในปีนี้ เมื่อบันทึกรับเงินแล้วตัวเลขจะขึ้น");
  const forms = { q: tr("ภ.ง.ด.94 กับ 90 ต่างกันยังไง"), a: tr("ภ.ง.ด.94 คือภาษีครึ่งปี นับเงินที่ได้ ม.ค. ถึง มิ.ย. ยื่น ก.ค. ถึง ก.ย. เป็นของคนที่มีกิจการ ค่าเช่า วิชาชีพอิสระ หรือรับเหมา ส่วน ภ.ง.ด.90 คือภาษีทั้งปี ยื่น ม.ค. ถึง มี.ค. ของปีถัดไป ทุกคนที่มีรายได้นอกจากเงินเดือนต้องยื่น ภาษีที่จ่ายตอนครึ่งปีนำไปหักตอนสิ้นปีได้") };
  const table: Record<Exclude<Topic, 'all'>, { q: string; a: string }[]> = {
    home: [forms, { q: year && year.refund > 0 ? tr("ทำไมได้เงินคืน") : tr("ทำไมต้องจ่ายเท่านี้"), a: money }],
    forms: [forms, { q: tr("ฟรีแลนซ์ต้องยื่นครึ่งปีไหม"), a: tr("ถ้ารับงานเป็นครั้งจากผู้ว่าจ้าง (เงินได้ 40(2)) ไม่ต้องยื่นครึ่งปี ยื่นแค่ ภ.ง.ด.90 ตอนสิ้นปี แต่ถ้าเปิดกิจการ ขายของ หรือเป็นวิชาชีพอิสระ ต้องยื่นครึ่งปีเมื่อรายได้ ม.ค. ถึง มิ.ย. เกิน 60,000 บาท (มีคู่สมรส 120,000 บาท)") }],
    income: [
      { q: tr("นับรายได้ยังไง"), a: tr("นับเงินตามวันที่รับจริง ก่อนหักภาษี ณ ที่จ่าย ปีนี้รวม {0} งานที่ยังไม่ได้รับเงินจะไม่ถูกนับ", formatCurrency(guide.gross)) },
      { q: tr("รายได้นอกแอปคืออะไร"), a: tr("เงินที่ได้แต่ไม่ได้จดในแอป เช่น งานที่รับเงินสด หรือรายได้จากที่อื่นที่เป็นประเภทเดียวกัน ต้องรวมยื่นด้วย ใส่ไว้ตัวเลขจะครบ") },
    ],
    half: [
      { q: tr("ทำไมต้องยื่นครึ่งปี"), a: guide.half ? tr("กฎหมายให้คนที่มี{0} ยื่นภาษีครึ่งปีเมื่อรายได้ ม.ค. ถึง มิ.ย. เกิน 60,000 บาท (มีคู่สมรส 120,000 บาท) เหมือนจ่ายล่วงหน้า แล้วนำไปหักตอนยื่นสิ้นปี", lawWords(guide.income)) : tr("รายได้ของคุณเป็นแบบรับงานเป็นครั้ง จึงไม่ต้องยื่นครึ่งปี ยื่นแค่ ภ.ง.ด.90 ตอนสิ้นปี") },
      { q: tr("ยื่นช้าเสียค่าปรับเท่าไหร่"), a: tr("เสียเงินเพิ่มเดือนละ 1.5% ของภาษีที่ต้องจ่าย และอาจมีค่าปรับไม่เกิน 2,000 บาท ถ้าไม่มีภาษีต้องจ่ายก็ไม่มีเงินเพิ่ม ยิ่งยื่นเร็วยิ่งน้อย{0}", half && half.due > 0 ? tr(" ภาษีครึ่งปีของคุณประมาณ {0} เงินเพิ่มเดือนละประมาณ {1}", formatCurrency(half.due), formatCurrency(Math.round(half.due * 0.015))) : '') },
    ],
    year: [
      { q: tr("ตัวเลขนี้มาจากไหน"), a: year ? tr("รายได้ทั้งปี {0} หักค่าใช้จ่าย {1} หักค่าลดหย่อน {2} เหลือเงินได้สุทธิ {3} คิดภาษีเป็นขั้น 150,000 บาทแรกไม่เสีย ได้ภาษีทั้งปี {4}", formatCurrency(guide.gross + year.salary), formatCurrency(year.expense), formatCurrency(year.allowance), formatCurrency(year.net), formatCurrency(year.tax)) : money },
      { q: tr("จะจ่ายน้อยลงได้ยังไง"), a: tr("เพิ่มค่าลดหย่อนที่มีจริง เช่น ประกันสังคม ประกันชีวิต สุขภาพ พ่อแม่ กองทุน RMF หรือ Thai ESG{0} ทุกรายการต้องมีหลักฐาน", guide.compare && guide.compare.actual < guide.compare.flat ? tr(" และหักค่าใช้จ่ายตามจริงจะจ่ายน้อยลงประมาณ {0}", formatCurrency(guide.compare.flat - guide.compare.actual)) : actualAllowedFor(guide.income) ? tr(" หรือลองหักค่าใช้จ่ายตามจริงถ้ามีใบเสร็จครบ") : '') },
    ],
    docs: [
      { q: tr("ใบ 50 ทวิ คืออะไร"), a: tr("หนังสือรับรองว่าผู้ว่าจ้างหักภาษีของคุณไว้เท่าไร และส่งสรรพากรแทนแล้ว ใช้หักภาษีตอนยื่น และต้องมีถ้าขอเงินคืน") },
      { q: tr("ผู้ว่าจ้างไม่ให้ 50 ทวิ ทำยังไง"), a: tr("ผู้ว่าจ้างที่หักภาษีมีหน้าที่ออกใบ 50 ทวิ ให้ ทวงได้เลย ถ้าเป็นงานที่หัก 1% แบบ e-WHT จะไม่มีใบกระดาษ ดูยอดได้ในระบบ e-Withholding Tax ถ้าไม่มีหลักฐานเลย ภาษีที่ถูกหักจะนำมาหักหรือขอคืนได้ยาก") },
    ],
    file: [
      { q: tr("ไม่มีรหัสเข้าเว็บทำยังไง"), a: tr("กด สมัครสมาชิก ที่ efiling.rd.go.th ใช้เลขบัตรประชาชน ยืนยันด้วยรหัส OTP ทางโทรศัพท์หรืออีเมล แล้วตั้งรหัสผ่าน ถ้าลืมรหัส กด ลืมรหัสผ่าน แล้วยืนยันด้วย OTP") },
      { q: tr("ยื่นผิดแก้ได้ไหม"), a: tr("ยื่นแบบเพิ่มเติมได้ที่เว็บเดิม ถ้ายื่นเพิ่มภายในกำหนดไม่มีค่าปรับ ถ้าเลยกำหนดแล้วต้องจ่ายเพิ่มจะมีเงินเพิ่มเดือนละ 1.5% ของส่วนที่จ่ายขาด") },
    ],
    money: [
      { q: tr("ผ่อนจ่ายได้ไหม"), a: tr("ได้ ถ้าภาษีตั้งแต่ 3,000 บาท และยื่นภายในกำหนด แบ่งจ่าย 3 งวดเท่า ๆ กัน ไม่มีดอกเบี้ย เลือกตอนชำระเงินหลังยื่น") },
      { q: tr("เงินคืนได้เมื่อไหร่"), a: tr("ขึ้นกับว่าสรรพากรต้องตรวจเอกสารเพิ่มไหม ถ้าไม่ต้องจะเร็ว เงินเข้าบัญชีที่ผูกพร้อมเพย์กับเลขบัตรประชาชน และมี SMS แจ้ง ดูสถานะได้ที่ My Tax Account ของกรมสรรพากร") },
    ],
  };
  if (topic === 'all') return [...table.home, table.year[1], table.docs[1], table.file[0], table.file[1], table.money[0], table.money[1]];
  return table[topic];
}

/** The ready answers of one step, and the way to ask เลขา in one's own words. */
export function AskTax({ model, topic, onAsk, testId }: { model: TaxModel; topic: Topic; onAsk?: (text: string) => void; testId?: string }) {
  const [open, setOpen] = React.useState(-1);
  const list = answers(model, topic);
  return (
    <div className="tr-ask" data-testid={testId ?? `tax-ask-${topic}`}>
      <p className="tr-ask-title"><MessageCircle size={17} aria-hidden="true" />{tr("ถามเลขาเรื่องนี้")}</p>
      <div className="tr-ask-chips">
        {list.map((item, index) => <button key={item.q} type="button" aria-expanded={open === index} className={open === index ? 'is-on' : ''} onClick={() => setOpen(open === index ? -1 : index)}>{item.q}</button>)}
      </div>
      {open >= 0 && <p className="tr-ask-answer" role="status">{list[open].a}</p>}
      {onAsk && <button type="button" className="tr-link" onClick={() => onAsk(tr("เรื่องภาษีปี {0}: ", model.guide.be))} data-testid="tax-ask-own">{tr("พิมพ์ถามเลขาเอง")}<ChevronRight size={15} aria-hidden="true" /></button>}
      {onAsk && <p className="tr-ask-note">{tr("คำตอบด้านบนไม่ใช้ AI ถ้าพิมพ์ถามเอง เลขาตอบด้วย AI ตามสิทธิ์ของแพ็กเกจ")}</p>}
    </div>
  );
}

/** Where each document comes from; the ones a person gathers are ticked off and kept for the year. */
export function DocsList({ model, onUpdateSettings, onDownload }: { model: TaxModel; onUpdateSettings: (settings: AppSettings) => void; onDownload?: () => void }) {
  const { guide, inputs } = model;
  const checks = inputs.checklist ?? {};
  const toggle = (key: string) => onUpdateSettings(model.update({ checklist: { ...checks, [key]: !checks[key] } }));
  const missing = guide.certificates.missing;
  const items: { key: string; title: string; where: string; state: 'ok' | 'todo' | 'info'; tag: string; manual?: boolean }[] = [
    { key: 'wht50', title: tr("ใบ 50 ทวิ"), where: tr("ขอจากผู้ว่าจ้างทุกรายที่หักภาษีไว้ ใช้หักภาษีตอนยื่น และต้องมีถ้าขอเงินคืน"), state: missing > 0 ? 'todo' : 'ok', tag: missing > 0 ? tr("ยังขาด {0} ใบ", missing) : tr("ครบแล้ว") },
    { key: 'ewht', title: tr("งานที่หัก 1% (e-WHT)"), where: tr("ไม่มีใบกระดาษ ผู้ว่าจ้างส่งข้อมูลให้สรรพากรเอง ดูยอดในระบบ e-Withholding Tax ด้วยรหัสเดียวกับเว็บยื่นภาษี หลังจ่ายเงินประมาณ 6 วันทำการ"), state: 'info', tag: tr("ดูในระบบ") },
    { key: 'allowanceDocs', title: tr("หลักฐานค่าลดหย่อน"), where: tr("ใบเสร็จประกันจากบริษัทประกัน หนังสือรับรอง RMF หรือ Thai ESG จากบริษัทกองทุน หนังสือรับรองดอกเบี้ยจากธนาคาร"), state: checks.allowanceDocs ? 'ok' : 'todo', tag: checks.allowanceDocs ? tr("มีแล้ว") : tr("ยังไม่มี"), manual: true },
    ...(model.extras.expenseMethod === 'actual' && actualAllowedFor(guide.income) ? [{ key: 'actualReceipts', title: tr("ใบเสร็จค่าใช้จ่าย"), where: tr("เลือกหักตามจริงแล้ว ต้องเก็บใบเสร็จทุกรายการที่ใช้ทำงาน เก็บไว้ในคลังเอกสารของแอปได้"), state: (checks.actualReceipts ? 'ok' : 'todo') as 'ok' | 'todo', tag: checks.actualReceipts ? tr("มีแล้ว") : tr("ยังไม่มี"), manual: true }] : []),
    { key: 'idCard', title: tr("บัตรประชาชน"), where: tr("ใช้เลขบัตรประชาชนเข้าสู่ระบบยื่นภาษี"), state: 'info', tag: tr("ใช้ตอนยื่น") },
  ];
  return (
    <div className="tr-docs" data-testid="tax-docs">
      <ul>
        {items.map(item => (
          <li key={item.key} className={`is-${item.state}`}>
            {item.manual ? <button type="button" className="tr-tick" aria-pressed={item.state === 'ok'} aria-label={tr("มีแล้ว: {0}", item.title)} onClick={() => toggle(item.key)}>{item.state === 'ok' && <Check size={15} strokeWidth={3} />}</button>
              : <span className="tr-tick" aria-hidden="true">{item.state === 'ok' ? <Check size={15} strokeWidth={3} /> : item.state === 'todo' ? '!' : 'i'}</span>}
            <div><p className="tr-docs-head"><b>{item.title}</b><span>{item.tag}</span></p><p className="tr-docs-where">{item.where}</p></div>
          </li>
        ))}
      </ul>
      <div className="tr-row-actions">
        {missing > 0 && <a className={uiSecondaryButton} href="/wht50">{tr("ทวงใบ 50 ทวิ ที่ยังขาด")}</a>}
        {onDownload && <button type="button" className={uiSecondaryButton} onClick={onDownload}>{tr("ดาวน์โหลดสรุปรายได้")}</button>}
      </div>
    </div>
  );
}

/** The e-filing steps with the account's own numbers to copy. `one`: one step at a time (phones). */
export function FilingSteps({ model, one }: { model: TaxModel; one?: boolean }) {
  const { guide, married } = model;
  const year = guide.estimate;
  const salary = year?.salary ?? 0;
  const actual = year?.method === 'actual';
  const [copied, setCopied] = React.useState('');
  const steps: { title: string; text: string; label?: string; copy?: number }[] = [
    { title: tr("เข้าเว็บยื่นภาษี"), text: tr("efiling.rd.go.th ครั้งแรกกด สมัครสมาชิก ใช้เลขบัตรประชาชน ยืนยันด้วยรหัส OTP ทางโทรศัพท์หรืออีเมล แล้วตั้งรหัสผ่าน") },
    { title: tr("เลือกแบบ ภ.ง.ด.90"), text: tr("สถานะ: {0}{1}", married ? tr("มีคู่สมรส") : tr("โสด"), guide.half?.must === true ? tr(" ถ้ายื่นครึ่งปี (ก.ค. ถึง ก.ย.) เลือก ภ.ง.ด.94 แทน") : '') },
    { title: tr("ใส่{0}", lawWords(guide.income)), text: tr("เงินที่ได้รับทั้งปี ก่อนหักภาษี ณ ที่จ่าย"), label: tr("ใส่ตัวเลขนี้"), copy: guide.gross },
    ...(salary > 0 ? [{ title: tr("ใส่เงินเดือน (เงินได้ 40(1))"), text: tr("จากใบ 50 ทวิ ที่นายจ้างออกให้"), label: tr("ใส่ตัวเลขนี้"), copy: salary }] : []),
    { title: actual ? tr("เลือกหักค่าใช้จ่ายตามจริง") : tr("เลือกหักค่าใช้จ่ายแบบเหมา"), text: actual ? tr("ใส่ค่าใช้จ่ายที่มีใบเสร็จ") : tr("ระบบหักให้เอง ไม่ต้องแนบใบเสร็จ"), label: actual ? tr("ใส่ตัวเลขนี้") : tr("ระบบจะหักให้ประมาณ"), copy: year?.expense ?? 0 },
    { title: tr("ใส่ค่าลดหย่อน"), text: year && year.extraAllowance > 0 ? tr("ลดหย่อนส่วนตัวระบบใส่ให้ ที่เหลือใส่ทีละรายการตามที่กรอกในแอป") : tr("ลดหย่อนส่วนตัวระบบใส่ให้ ถ้ามีรายการอื่นใส่เพิ่มได้"), label: tr("รวมค่าลดหย่อน"), copy: year?.allowance ?? 0 },
    { title: tr("ใส่ภาษีที่ถูกหัก ณ ที่จ่าย"), text: tr("รวมจากใบ 50 ทวิ ทุกใบ{0}", salary > 0 ? tr(" รวมที่นายจ้างหักด้วย") : ''), label: tr("ใส่ตัวเลขนี้"), copy: year?.wht ?? 0 },
    ...(year && year.halfPaid > 0 ? [{ title: tr("ใส่ภาษีที่จ่ายตอนยื่น ภ.ง.ด.94"), text: tr("ภาษีครึ่งปีที่จ่ายไปแล้ว นำมาหักได้"), label: tr("ใส่ตัวเลขนี้"), copy: year.halfPaid }] : []),
    { title: tr("ตรวจ แล้วกดยื่น"), text: year ? (year.refund > 0 ? tr("ระบบควรคิดว่าได้คืนใกล้ ๆ {0} เลือก ต้องการขอคืน ถ้าต่างมาก กลับมาเช็กในแอปก่อน", formatCurrency(year.refund)) : tr("ระบบควรคิดว่าต้องจ่ายใกล้ ๆ {0} ถ้าต่างมาก กลับมาเช็กในแอปก่อน", formatCurrency(year.due))) : tr("ระบบคำนวณให้ ตรวจตัวเลขก่อนกดยื่น") },
  ];
  const [cur, setCur] = React.useState(0);
  const copy = (value: number, key: string) => { try { void navigator.clipboard?.writeText(String(value)); } catch { /* the number is on screen */ } setCopied(key); window.setTimeout(() => setCopied(''), 1500); };
  const box = (step: typeof steps[number], index: number) => step.copy !== undefined && (
    <div className="tr-copy">
      <span><small>{step.label}</small><b>{step.copy.toLocaleString('en-US')}</b></span>
      <button type="button" className="tr-copy-btn" onClick={() => copy(step.copy!, String(index))}>{copied === String(index) ? <><Check size={15} aria-hidden="true" />{tr("คัดลอกแล้ว")}</> : <><Copy size={15} aria-hidden="true" />{tr("คัดลอก")}</>}</button>
    </div>
  );
  if (one) {
    const step = steps[cur];
    return (
      <div className="tr-file" data-testid="tax-filing">
        <div className="tr-file-card">
          <p className="tr-file-n">{tr("ข้อ {0} จาก {1}", cur + 1, steps.length)}</p>
          <p className="tr-file-title">{step.title}</p>
          <p className="tr-file-text">{step.text}</p>
          {box(step, cur)}
          <div className="tr-file-move">
            <button type="button" className={uiSecondaryButton} disabled={cur === 0} onClick={() => setCur(cur - 1)}>{tr("ข้อก่อน")}</button>
            <button type="button" className={uiPrimaryButton} disabled={cur === steps.length - 1} onClick={() => setCur(cur + 1)}>{tr("ทำแล้ว ข้อต่อไป")}</button>
          </div>
        </div>
        <ol className="tr-file-list">
          {steps.map((item, index) => (
            <li key={item.title}><button type="button" className={index === cur ? 'is-on' : index < cur ? 'is-done' : ''} onClick={() => setCur(index)}>
              <span className="tr-file-dot" aria-hidden="true">{index < cur ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
              <span className="tr-file-name">{item.title}</span>
              {item.copy !== undefined && <b>{item.copy.toLocaleString('en-US')}</b>}
            </button></li>
          ))}
        </ol>
      </div>
    );
  }
  return (
    <ol className="tr-file-all" data-testid="tax-filing">
      {steps.map((step, index) => (
        <li key={step.title}>
          <span className="tr-file-dot" aria-hidden="true">{index + 1}</span>
          <div><p className="tr-file-title">{step.title}</p><p className="tr-file-text">{step.text}</p>{box(step, index)}</div>
        </li>
      ))}
    </ol>
  );
}

/** Paying, or getting money back. */
export function MoneyGuide({ model }: { model: TaxModel }) {
  const year = model.guide.estimate;
  const [tab, setTab] = React.useState<'pay' | 'refund'>(year && year.refund > 0 ? 'refund' : 'pay');
  const dates = TAX_RULES[model.guide.be]?.installments.dates ?? [];
  const pay = [
    [tr("จ่ายตอนยื่นได้เลย"), tr("หลังกดยื่น เลือกจ่ายผ่านแอปธนาคารหรืออินเทอร์เน็ตแบงก์กิ้ง หรือพิมพ์ใบชำระไปจ่ายที่เคาน์เตอร์")],
    [tr("ผ่อนได้ 3 งวด"), tr("ภาษีตั้งแต่ 3,000 บาท และยื่นภายในกำหนด แบ่งจ่าย 3 งวด ไม่มีดอกเบี้ย{0}", dates.length === 3 ? tr(" ภายใน {0}, {1} และ {2}", dates[0], dates[1], dates[2]) : '')],
    [tr("เก็บแบบและใบเสร็จ"), tr("พิมพ์ได้ในเมนูตรวจสอบผลการยื่นแบบ ประมาณ 2 วันทำการหลังจ่าย เก็บไว้ในคลังเอกสารของแอปได้")],
  ];
  const refund = [
    [tr("ผูกพร้อมเพย์กับเลขบัตรประชาชน"), tr("เงินคืนเข้าเฉพาะบัญชีที่ผูกพร้อมเพย์กับเลขบัตรประชาชน ถ้าไม่ได้ผูกจะได้เป็นเช็คทางไปรษณีย์ ไปขึ้นเงินที่ธนาคารกรุงไทยหรือ ธ.ก.ส.")],
    [tr("ตอนยื่นเลือก ต้องการขอคืน"), tr("ระบบจะถามเมื่อภาษีที่ถูกหักไว้มากกว่าภาษีจริง")],
    [tr("ถ้าสรรพากรขอเอกสาร"), tr("ส่งใบ 50 ทวิ ได้ที่ My Tax Account เมนู ติดตามสถานะและส่งเอกสาร เป็นไฟล์ PDF หรือรูปภาพ")],
    [tr("ตามสถานะเงินคืน"), tr("ดูได้ที่ My Tax Account ยืนยันตัวตนด้วย ThaID หรือ NDID หรือโทร 1161")],
  ];
  const list = tab === 'pay' ? pay : refund;
  return (
    <div className="tr-money" data-testid="tax-money">
      <div className="tg-seg" role="tablist" aria-label={tr("จ่ายภาษี หรือรับเงินคืน")}>
        <button type="button" role="tab" aria-selected={tab === 'pay'} aria-checked={tab === 'pay'} onClick={() => setTab('pay')}>{tr("ต้องจ่ายเพิ่ม")}</button>
        <button type="button" role="tab" aria-selected={tab === 'refund'} aria-checked={tab === 'refund'} onClick={() => setTab('refund')}>{tr("ได้เงินคืน")}</button>
      </div>
      <ol className="tr-money-list">
        {list.map(([title, text], index) => <li key={title}><span className="tr-file-dot" aria-hidden="true">{index + 1}</span><div><p className="tr-file-title">{title}</p><p className="tr-file-text">{text}</p></div></li>)}
      </ol>
      <p className="tr-warn"><ShieldAlert size={16} aria-hidden="true" /><span>{tr("สรรพากรไม่โทรหรือทักไลน์ไปขอข้อมูล และไม่ส่งลิงก์ให้กรอก ถ้ามีคนติดต่อแบบนี้เป็นมิจฉาชีพ")}</span></p>
    </div>
  );
}

/** What the two returns are, and which return each kind of earner files, the account's own row marked. */
export function FormsExplainer({ model }: { model: TaxModel }) {
  const { guide, salary } = model;
  const mine = salary ? 'side' : guide.income === '40(8)' || guide.income === 'mixed' ? 'business' : guide.income === '40(6)' ? 'profession' : 'freelance';
  const rows: [string, string, string, string][] = [
    ['salary', tr("เงินเดือนอย่างเดียว"), tr("พนักงานประจำ ไม่มีรายได้อื่น"), tr("ภ.ง.ด.91")],
    ['side', tr("เงินเดือน + รับงานเสริม"), tr("มีงานประจำและรับงานนอก"), tr("ภ.ง.ด.90")],
    ['freelance', tr("ฟรีแลนซ์รับงานเป็นครั้ง"), tr("เงินได้ 40(2) เช่น ครีเอเตอร์ ติวเตอร์ นักออกแบบ"), tr("ภ.ง.ด.90")],
    ['business', tr("เปิดกิจการ ค้าขาย ขายออนไลน์"), tr("เงินได้ 40(7) 40(8) รวมรับเหมา"), '94 + 90'],
    ['profession', tr("วิชาชีพอิสระ"), tr("เงินได้ 40(6) เช่น แพทย์ ทนาย สถาปนิก"), '94 + 90'],
    ['rent', tr("ให้เช่าบ้าน คอนโด รถ"), tr("เงินได้ 40(5)"), '94 + 90'],
    ['company', tr("บริษัท หรือ หจก."), tr("นิติบุคคล ใช้แบบของบริษัท"), '51 + 50'],
  ];
  return (
    <div className="tr-forms" data-testid="tax-forms">
      <div className="tr-forms-two">
        <div><span className="tr-forms-tag is-half">{tr("ครึ่งปี")}</span><b>{tr("ภ.ง.ด.94")}</b><p>{tr("เงินที่ได้ ม.ค. ถึง มิ.ย. ยื่น ก.ค. ถึง ก.ย.")}</p><p className="is-strong">{tr("เหมือนจ่ายภาษีล่วงหน้า แล้วนำไปหักตอนสิ้นปี")}</p></div>
        <div><span className="tr-forms-tag is-year">{tr("ทั้งปี")}</span><b>{tr("ภ.ง.ด.90")}</b><p>{tr("เงินที่ได้ทั้งปี ยื่น ม.ค. ถึง มี.ค. ปีถัดไป")}</p><p className="is-strong">{tr("สรุปภาษีทั้งปี จ่ายเพิ่มหรือได้เงินคืนตอนนี้")}</p></div>
      </div>
      <p className="tr-forms-who"><b>{tr("ใครยื่นแบบไหน")}</b><span>{tr("ไม่ใช่แค่ฟรีแลนซ์ ทุกคนที่เป็นบุคคลธรรมดาและมีรายได้นอกจากเงินเดือนต้องยื่น")}</span></p>
      <ul className="tr-forms-rows">
        {rows.map(([id, who, sub, form]) => (
          <li key={id} className={id === mine ? 'is-mine' : ''} data-testid={id === mine ? 'tax-forms-mine' : undefined}>
            <span><b>{who}</b><small>{sub}</small></span><em>{form}</em>
          </li>
        ))}
      </ul>
      <p className="tg-note">{tr("แถวที่มีสีส้มคือกลุ่มของคุณ จากคำตอบที่ให้ไว้")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Phones: one page per step (the owner's pick from three mockups, 2026-12-03: the big card from C, the route from B,
// split into pages)
// ---------------------------------------------------------------------------------------------------------------------

type Screen = 'home' | 'income' | 'half' | 'year' | 'docs' | 'file' | 'money' | 'forms';
const ORDER: Screen[] = ['income', 'half', 'year', 'docs', 'file', 'money'];

export function TaxPhone({ model, settings, onUpdateSettings, onAnswerAgain, onRefine, onAsk, onDownload, settingsCard, incomeCard }: {
  model: TaxModel; settings: AppSettings; onUpdateSettings: (settings: AppSettings) => void;
  onAnswerAgain: () => void; onRefine: () => void; onAsk?: (text: string) => void; onDownload?: () => void;
  settingsCard: React.ReactNode; incomeCard: React.ReactNode;
}) {
  void settings;
  const { guide } = model;
  const annual = guide.annual!; const year = guide.estimate; const half = guide.halfEstimate;
  const [screen, setScreen] = React.useState<Screen>('home');
  const [card, setCard] = React.useState(0);
  const topRef = React.useRef<HTMLDivElement>(null);
  const go = (next: Screen) => { setScreen(next); window.requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: 'start' })); };
  const steps = ORDER.filter(id => id !== 'half' || guide.half);
  const index = steps.indexOf(screen as Screen);
  const states: Record<string, 'done' | 'warn' | 'now' | 'next'> = {
    income: 'done',
    half: guide.half?.must === true && guide.half.phase === 'past' ? 'warn' : guide.half?.phase === 'open' ? 'now' : 'next',
    year: annual.phase === 'open' || (annual.phase === 'before' && (!guide.half || guide.half.phase !== 'open')) ? 'now' : 'next',
    docs: 'next', file: 'next', money: 'next',
  };
  const titles: Record<Screen, string> = { home: '', income: tr("รายได้ของปีนี้"), half: tr("ภ.ง.ด.94 ภาษีครึ่งปี"), year: tr("ภ.ง.ด.90 ภาษีสิ้นปี"), docs: tr("เตรียมเอกสาร"), file: tr("ยื่นที่เว็บสรรพากร"), money: tr("จ่ายภาษี หรือรับเงินคืน"), forms: tr("ภ.ง.ด.94 กับ 90 คืออะไร") };
  const notes: Record<string, string> = {
    income: tr("{0} จากการรับเงิน {1} ครั้ง", formatCurrency(guide.gross), model.payments.firstHalf + model.payments.secondHalf),
    half: guide.half?.must === true ? (guide.half.phase === 'past' ? tr("เลยกำหนดแล้ว ยื่นย้อนหลังได้") : tr("ต้องยื่น ภาษีประมาณ {0}", formatCurrency(half?.due ?? 0))) : guide.half?.must === 'check' ? tr("ควรตรวจ") : tr("ยังไม่ถึงเกณฑ์"),
    year: year ? (year.due > 0 ? tr("ต้องจ่ายประมาณ {0}", formatCurrency(year.due)) : year.refund > 0 ? tr("ได้คืนประมาณ {0}", formatCurrency(year.refund)) : tr("ยังไม่มีภาษีต้องจ่าย")) : tr("ยังไม่มีตัวเลข"),
    docs: guide.certificates.missing > 0 ? tr("ใบ 50 ทวิ ยังขาด {0} ใบ", guide.certificates.missing) : tr("แต่ละใบเอาจากไหน"),
    file: tr("ลอกตัวเลขตามแอปได้เลย"),
    money: year && year.refund > 0 ? tr("วิธีรับเงินคืนผ่านพร้อมเพย์") : tr("จ่ายผ่านแอปธนาคาร ผ่อนได้ 3 งวด"),
  };
  const cards = [
    { id: 'year', tone: 'rust', title: tr("ภ.ง.ด.90 ภาษีสิ้นปี"), when: annual.daysLeft !== null ? tr("ยื่น {0} ถึง {1} · อีก {2} วัน", day(annual.opens), day(annual.paperDue), annual.daysLeft) : tr("เลยกำหนด {0} แล้ว", day(annual.paperDue)),
      pill: pillOf(annual), label: year ? (year.due > 0 ? tr("ต้องจ่ายเพิ่มประมาณ") : year.refund > 0 ? tr("ได้เงินคืนประมาณ") : tr("ยังไม่มีภาษีต้องจ่าย")) : tr("ยังไม่มีตัวเลข"),
      amount: year ? formatCurrency(year.due > 0 ? year.due : year.refund) : formatCurrency(0), foot: year?.monthly ? tr("เตรียมไว้เดือนละ {0}", formatCurrency(year.monthly)) : '' },
    ...(guide.half ? [{ id: 'half', tone: 'espresso', title: tr("ภ.ง.ด.94 ภาษีครึ่งปี"), when: guide.half.phase === 'past' ? tr("ยื่น {0} ถึง {1} · เลยกำหนดแล้ว", day(guide.half.opens), day(guide.half.paperDue)) : tr("ยื่น {0} ถึง {1}", day(guide.half.opens), day(guide.half.paperDue)),
      pill: pillOf(guide.half), label: tr("ภาษีครึ่งปีประมาณ"), amount: formatCurrency(half?.due ?? 0), foot: guide.half.must === true && guide.half.phase === 'past' ? tr("ยังไม่ได้ยื่น? ยื่นย้อนหลังได้") : '' }] : []),
  ];
  const shown = cards[Math.min(card, cards.length - 1)];
  const next = index >= 0 && index < steps.length - 1 ? steps[index + 1] : null;
  const prev = index > 0 ? steps[index - 1] : null;

  if (screen === 'home') {
    return (
      <div className="tp" ref={topRef} data-testid="tax-phone">
        <p className="tp-who">{tr("{0} · {1}", lawWords(guide.income), model.married ? tr("มีคู่สมรส") : tr("โสด"))} · <button type="button" onClick={onAnswerAgain}>{tr("ตอบใหม่")}</button></p>
        <div className={`tp-card is-${shown.tone}`} data-testid="tax-phone-card">
          <div className="tp-card-top"><span className="tp-pill">{shown.pill}</span>{cards.length > 1 && <span>{tr("{0} / {1}", card + 1, cards.length)}</span>}</div>
          <p className="tp-card-title">{shown.title}</p>
          <p className="tp-card-when">{shown.when}</p>
          <p className="tp-card-label">{shown.label}</p>
          <p className="tp-card-amount" data-testid="tax-phone-amount">{shown.amount}</p>
          {shown.foot && <p className="tp-card-foot">{shown.foot}</p>}
        </div>
        {cards.length > 1 && (
          <div className="tp-dots">
            <button type="button" aria-label={tr("การ์ดก่อนหน้า")} onClick={() => setCard((card + cards.length - 1) % cards.length)}><ArrowLeft size={18} aria-hidden="true" /></button>
            <span aria-hidden="true">{cards.map((item, i) => <i key={item.id} className={i === card ? 'is-on' : ''} />)}</span>
            <button type="button" aria-label={tr("การ์ดถัดไป")} onClick={() => setCard((card + 1) % cards.length)}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        )}
        <button type="button" className="tp-help" onClick={() => go('forms')} data-testid="tax-phone-forms"><CircleHelp size={20} aria-hidden="true" /><span>{tr("ภ.ง.ด.94 กับ 90 คืออะไร ใครต้องยื่นแบบไหน")}</span><ChevronRight size={16} aria-hidden="true" /></button>
        <div className="tp-route-head"><h3>{tr("เส้นทางภาษีของคุณ")}</h3></div>
        <nav className="tp-route" aria-label={tr("เส้นทางภาษีของคุณ")}>
          {steps.map((id, i) => (
            <button key={id} type="button" className={`is-${states[id]}`} onClick={() => go(id)} data-testid={`tax-phone-step-${id}`}>
              <span className="tp-dot" aria-hidden="true">{states[id] === 'done' ? <Check size={15} strokeWidth={3} /> : states[id] === 'warn' ? '!' : i + 1}</span>
              <span className="tp-route-words"><b>{titles[id]}</b><small>{notes[id]}</small></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </nav>
        <AskTax model={model} topic="home" onAsk={onAsk} />
        <p className="tg-note tp-foot">{tr("ตัวเลขเป็นการประมาณการ ไม่ใช่คำปรึกษาทางภาษี")}</p>
      </div>
    );
  }

  return (
    <div className="tp tp-page" ref={topRef} data-testid={`tax-phone-page-${screen}`}>
      <div className="tp-page-head">
        <button type="button" className="tp-back" onClick={() => go('home')}><ArrowLeft size={18} aria-hidden="true" />{tr("ภาษีปี {0}", guide.be)}</button>
        {index >= 0 && <span>{tr("ขั้น {0} จาก {1}", index + 1, steps.length)}</span>}
      </div>
      {index >= 0 && <div className="tp-progress" aria-hidden="true">{steps.map((id, i) => <i key={id} className={i <= index ? 'is-on' : ''} />)}</div>}
      <h2 className="tp-title">{titles[screen]}</h2>

      {screen === 'income' && (<>{incomeCard}<AskTax model={model} topic="income" onAsk={onAsk} /></>)}

      {screen === 'half' && guide.half && (<>
        <p className="tg-note">{guide.half.must === true ? tr("รายได้ ม.ค. ถึง มิ.ย. {0} เกินเกณฑ์ {1} จึงต้องยื่น", formatCurrency(guide.half.income), formatCurrency(guide.half.threshold)) : tr("รายได้ ม.ค. ถึง มิ.ย. {0} ยังไม่เกินเกณฑ์ {1}", formatCurrency(guide.half.income), formatCurrency(guide.half.threshold))}</p>
        {half && <div className="tp-figure is-espresso"><span>{tr("ภาษีครึ่งปีประมาณ")}</span><b>{formatCurrency(half.due)}</b><small>{tr("จ่ายแล้วนำไปหักตอนยื่นสิ้นปีได้")}</small></div>}
        {half && <dl className="tp-rows">
          <div><dt>{tr("รายได้ ม.ค. ถึง มิ.ย.")}</dt><dd>{formatCurrency(half.gross)}</dd></div>
          <div><dt>{tr("หักค่าใช้จ่าย")}</dt><dd>−{formatCurrency(half.expense)}</dd></div>
          <div><dt>{tr("หักค่าลดหย่อน")}</dt><dd>−{formatCurrency(half.allowance)}</dd></div>
          <div className="is-strong"><dt>{tr("เงินได้สุทธิ")}</dt><dd>{formatCurrency(half.net)}</dd></div>
          <div><dt>{tr("ภาษีที่คำนวณได้")}</dt><dd>{formatCurrency(half.tax)}</dd></div>
          <div><dt>{tr("หัก ภาษีหัก ณ ที่จ่าย")}</dt><dd>−{formatCurrency(half.wht)}</dd></div>
        </dl>}
        {guide.half.must === true && guide.half.phase === 'past' && <p className="tg-hint">{tr("ยังไม่ได้ยื่นใช่ไหม ยื่นย้อนหลังได้ที่เว็บยื่นภาษี วิธีเดียวกับขั้นยื่นภาษี แต่เลือก ภ.ง.ด.94 มีเงินเพิ่มเดือนละ 1.5% ของภาษี และค่าปรับไม่เกิน 2,000 บาท ยิ่งยื่นเร็วยิ่งน้อย")}</p>}
        <AskTax model={model} topic="half" onAsk={onAsk} />
      </>)}

      {screen === 'year' && (<>
        {year ? (<>
          <div className="tp-figure is-rust"><span>{year.due > 0 ? tr("ต้องจ่ายเพิ่มประมาณ") : year.refund > 0 ? tr("ได้เงินคืนประมาณ") : tr("ยังไม่มีภาษีต้องจ่าย")}</span><b>{formatCurrency(year.due > 0 ? year.due : year.refund)}</b>{year.monthly && <small>{tr("เตรียมไว้เดือนละ {0} อีก {1} เดือน", formatCurrency(year.monthly), year.monthsLeft ?? 0)}</small>}</div>
          <dl className="tp-rows">
            <div><dt>{tr("รายได้ทั้งปี")}</dt><dd>{formatCurrency(guide.gross + year.salary)}</dd></div>
            <div><dt>{tr("หักค่าใช้จ่าย")}</dt><dd>−{formatCurrency(year.expense)}</dd></div>
            <div><dt>{tr("หักค่าลดหย่อน")}</dt><dd>−{formatCurrency(year.allowance)}</dd></div>
            {year.donations > 0 && <div><dt>{tr("หัก เงินบริจาค")}</dt><dd>−{formatCurrency(year.donations)}</dd></div>}
            <div className="is-strong"><dt>{tr("เงินได้สุทธิ")}</dt><dd>{formatCurrency(year.net)}</dd></div>
            <div><dt>{tr("ภาษีทั้งปี")}</dt><dd>{formatCurrency(year.tax)}</dd></div>
            <div><dt>{tr("หัก ภาษีหัก ณ ที่จ่าย")}</dt><dd>−{formatCurrency(year.wht)}</dd></div>
            {year.halfPaid > 0 && <div><dt>{tr("หัก ภาษีที่จ่ายตอนครึ่งปี")}</dt><dd>−{formatCurrency(year.halfPaid)}</dd></div>}
          </dl>
          <button type="button" className={`${uiSecondaryButton} tp-wide`} onClick={onRefine} data-testid="tax-phone-refine">{tr("ทำให้แม่นขึ้น: เงินเดือนและค่าลดหย่อน")}</button>
        </>) : <p className="tg-note">{tr("ยังไม่มีเงินที่รับในปีนี้ เมื่อบันทึกรับเงินของงานแล้ว ตัวเลขจะขึ้นที่นี่")}</p>}
        {settingsCard}
        <AskTax model={model} topic="year" onAsk={onAsk} />
      </>)}

      {screen === 'docs' && (<><DocsList model={model} onUpdateSettings={onUpdateSettings} onDownload={onDownload} /><AskTax model={model} topic="docs" onAsk={onAsk} /></>)}
      {screen === 'file' && (<><FilingSteps model={model} one /><a className={`${uiPrimaryButton} tp-wide`} href={E_FILING} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} aria-hidden="true" />{tr("เปิดเว็บยื่นภาษี")}</a><AskTax model={model} topic="file" onAsk={onAsk} /></>)}
      {screen === 'money' && (<><MoneyGuide model={model} /><AskTax model={model} topic="money" onAsk={onAsk} /></>)}
      {screen === 'forms' && (<><FormsExplainer model={model} /><AskTax model={model} topic="forms" onAsk={onAsk} /></>)}

      <div className="tp-foot-bar">
        {prev ? <button type="button" className={uiSecondaryButton} onClick={() => go(prev)}>{tr("ย้อนกลับ")}</button> : <button type="button" className={uiSecondaryButton} onClick={() => go('home')}>{tr("หน้าแรก")}</button>}
        {next ? <button type="button" className={uiPrimaryButton} onClick={() => go(next)} data-testid="tax-phone-next">{tr("ขั้นต่อไป: {0}", titles[next])}</button>
          : <button type="button" className={uiPrimaryButton} onClick={() => go('home')}>{screen === 'forms' ? tr("กลับหน้าแรก") : tr("เสร็จแล้ว กลับหน้าแรก")}</button>}
      </div>
    </div>
  );
}

function pillOf(item: GuideReturn): string {
  return item.must === true ? tr("ต้องยื่น") : item.must === 'spouse' ? tr("ขึ้นกับรายได้ของคู่สมรส") : item.must === 'check' ? tr("ควรตรวจ") : tr("ยังไม่ถึงเกณฑ์");
}

