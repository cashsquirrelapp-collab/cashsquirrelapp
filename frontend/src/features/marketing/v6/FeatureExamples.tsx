// What each plan line looks like in use (owner, 2026-12-08: "กดเข้าไปดูตัวอย่างก่อน ... ไม่ใช่มีแค่พิมพ์บอก แต่มีตัวอย่างให้ดู").
// Every line on the landing's plan cards opens one example: the LINE chats are the cards the server really sends (as in
// LineChatWindow), the app pieces are drawn after the app's own pages. Figures are made up and marked as an example; what
// each plan gets comes from shared/plans.ts, so the comparison never says more than the plan gives.
import React from 'react';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { PLAN_LIMITS, spaceLabel, type PlanTier } from '../../../../../shared/plans';
import { tr } from '../../../i18n/tr';
import { LineChatWindow } from './LineChatWindow';

export type FeatureKey = 'chat' | 'records' | 'slip' | 'docs' | 'brand' | 'remind' | 'chase' | 'monthly' | 'slipPro' | 'tax' | 'report' | 'import' | 'vault';
/** The examples in the order of each plan's lines in shared/planPitch.ts (paid plans' "ทุกอย่างใน … และ" has none). */
export const FEATURE_KEYS: Record<PlanTier, FeatureKey[]> = {
  free: ['chat', 'records', 'slip', 'docs'],
  plus: ['brand', 'remind', 'chase', 'monthly'],
  pro: ['slipPro', 'tax', 'report', 'import', 'vault'],
};

type Value = string | boolean;
type Feature = { title: string; about: string; row: string; values: Record<PlanTier, Value>; example: () => React.ReactNode };
const L = PLAN_LIMITS;
const count = (value: number | null, unit: string): Value => (value === null ? 'ไม่จำกัด' : `${value} ${unit}`);
const billRow = { row: 'บิลหรือสลิปที่เลขาอ่านให้', values: { free: count(L.free.billReadsPerMonth, 'ใบ/เดือน'), plus: count(L.plus.billReadsPerMonth, 'ใบ/เดือน'), pro: count(L.pro.billReadsPerMonth, 'ใบ/เดือน') } };
const remindRow = { row: 'เตือนทุกเช้าใน LINE', values: { free: L.free.dailyReminders, plus: L.plus.dailyReminders, pro: L.pro.dailyReminders } };

/* ---------- pieces drawn as LINE draws them ---------- */
const time = (text: string) => <span className="fx6-time">{text}</span>;
function Me({ children, at }: { children: React.ReactNode; at: string }) {
  return <div className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />{at}</span><div className="fx6-bubble">{children}</div></div>;
}
function Bot({ children, at, width = 300 }: { children: React.ReactNode; at: string; width?: number }) {
  return <div className="fx6-bot"><img src="/landing-v6/profile.png" alt="" className="fx6-avatar" /><div className="fx6-card" style={{ width }}>{children}</div>{time(at)}</div>;
}
function Saved({ tone, label, kind, title, lines }: { tone: string; label: string; kind: string; title: string; lines: string[] }) {
  return (
    <div className="fx6-saved">
      <div className="fx6-bar" style={{ background: tone }} />
      <div className="fx6-saved-body">
        <div className="fx6-saved-head"><span className="fx6-tick" style={{ background: tone }}>✓</span><b style={{ color: tone }}>{label}</b><span>{kind}</span></div>
        <div className="fx6-saved-title">{title}</div>
        {lines.map(text => <div key={text} className="fx6-muted">{text}</div>)}
        <div className="fx6-link">{tr('แก้ไข')}</div>
      </div>
    </div>
  );
}

/* ---------- pieces drawn after the app ---------- */
function AppWindow({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="fx6-app"><div className="fx6-app-top"><img src="/icons/app-icon-192-v2.png" alt="" /><b>{title}</b><span className="fx6-tag">{tr('ตัวอย่าง')}</span></div><div className="fx6-app-body">{children}</div></div>;
}
const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: string }) => (
  <div className={`fx6-row${strong ? ' is-strong' : ''}`}><span>{k}</span><b style={tone ? { color: tone } : undefined}>{v}</b></div>
);
function MiniDoc({ brand }: { brand: boolean }) {
  const ink = brand ? '#0F766E' : '#1C1917';
  return (
    <div className="fx6-doc" style={{ ['--doc' as string]: ink }}>
      <div className="fx6-doc-head">
        {brand ? <span className="fx6-logo">PS</span> : <span className="fx6-logo is-plain" />}
        <div><b>{brand ? 'PARK STUDIO' : 'ปาร์ค สตูดิโอ'}</b><span>{tr('ใบแจ้งหนี้')}</span></div>
      </div>
      <div className="fx6-doc-band" />
      {[['รีวิวสินค้า (คลิป)', '5,000'], ['โพสต์ 2 ชิ้น', '2,500']].map(([a, b]) => <div key={a} className="fx6-doc-line"><span>{a}</span><span>{b}</span></div>)}
      <div className="fx6-doc-total"><span>{tr('รวมทั้งสิ้น')}</span><b>฿7,500</b></div>
    </div>
  );
}

const chat = (thread: React.ReactNode) => () => <div className="fx6-phone"><LineChatWindow>{thread}</LineChatWindow></div>;
const scene = (name: 'quote' | 'slip' | 'remind' | 'month') => () => <div className="fx6-phone"><LineChatWindow scene={name} /></div>;

export const FEATURES: Record<FeatureKey, Feature> = {
  chat: {
    title: 'เลขากระรอกใน LINE', about: 'พิมพ์เหมือนคุยกับเพื่อน เลขาแยกให้เองว่าเป็นรายรับหรือรายจ่าย หมวดไหน แล้วบันทึกให้ทันที ไม่ต้องเปิดแอปหรือกรอกตาราง',
    row: 'คุยกับเลขาใน LINE', values: { free: true, plus: true, pro: true },
    example: chat(<>
      <Me at="12:20">{tr('ค่าข้าวกับลูกค้า 240')}</Me>
      <Bot at="12:20"><Saved tone="#B3261E" label={tr('บันทึกรายจ่ายแล้ว')} kind={tr('รายจ่าย')} title={tr('ค่าข้าวกับลูกค้า')} lines={[tr('฿240.00 · อาหาร'), tr('วันนี้')]} /></Bot>
      <Me at="17:45">{tr('รับค่าตัดต่อคลิปจากคุณเอ 3,500')}</Me>
      <Bot at="17:45"><Saved tone="#1D7347" label={tr('บันทึกรายรับแล้ว')} kind={tr('รายรับ')} title={tr('ตัดต่อคลิป')} lines={[tr('฿3,500.00 · คุณเอ'), tr('วันนี้')]} /></Bot>
    </>),
  },
  records: {
    title: 'จดไม่จำกัด เชื่อม Google Sheets', about: 'ทุกรายการที่จดใน LINE หรือในแอปไปอยู่ในชีตของคุณเองด้วย แก้ในชีตก็กลับมาในแอป ใช้ต่อกับไฟล์เดิมได้',
    row: 'จดงาน รายรับ รายจ่าย', values: { free: 'ไม่จำกัด', plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' },
    example: () => (
      <div className="fx6-sheet">
        <div className="fx6-sheet-top"><span className="fx6-sheet-ic" /><b>{tr('บัญชีงาน 2569')}</b><span className="fx6-tag">{tr('ตัวอย่าง')}</span></div>
        <div className="fx6-grid">
          {[['วันที่', 'รายการ', 'ประเภท', 'จำนวน'], ['1 ธ.ค.', 'รีวิวสินค้า ร้านบี', 'รายรับ', '7,500'], ['3 ธ.ค.', 'ค่าบิลอินเทอร์เน็ต', 'รายจ่าย', '70'], ['5 ธ.ค.', 'ตัดต่อคลิป คุณเอ', 'รายรับ', '3,500'], ['8 ธ.ค.', 'ค่าข้าวกับลูกค้า', 'รายจ่าย', '240'], ['9 ธ.ค.', 'ถ่ายรูปสินค้า Brand A', 'รายรับ', '15,000']].map((cells, r) => (
            <div key={r} className={`fx6-grid-row${r === 0 ? ' is-head' : ''}${r === 4 ? ' is-new' : ''}`}>
              <span>{r === 0 ? '' : r}</span>{cells.map((cell, c) => <span key={c} className={c === 2 && r ? (cell === 'รายรับ' ? 'is-in' : 'is-out') : undefined}>{tr(cell)}</span>)}
            </div>
          ))}
        </div>
        <p className="fx6-caption">{tr('แถวที่ 4 มาจากที่พิมพ์ใน LINE เมื่อกี้')}</p>
      </div>
    ),
  },
  slip: { title: 'ส่งบิลหรือสลิปให้เลขาอ่าน', about: 'ถ่ายรูปบิลหรือส่งสลิปโอนเงินเข้ามา เลขาอ่านยอด วันที่ ธนาคาร และหมวดให้ แล้วแนบรูปไว้กับรายการ', ...billRow, example: scene('slip') },
  docs: {
    title: 'ออกเอกสารในแชต', about: 'บอกชื่อลูกค้า งาน และยอดเงิน เลขาร่างใบเสนอราคา ใบแจ้งหนี้ หรือใบเสร็จให้ตรวจ กดสร้างแล้วได้ไฟล์ส่งลูกค้าได้เลย',
    row: 'ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ', values: { free: count(L.free.documentsPerMonth, 'ฉบับ/เดือน'), plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' }, example: scene('quote'),
  },
  brand: {
    title: 'เอกสารใส่โลโก้และสีแบรนด์', about: 'อัปโหลดโลโก้และเลือกสีครั้งเดียว ทุกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ออกมาเป็นแบรนด์ของคุณ ดูเป็นมืออาชีพเวลาส่งลูกค้า',
    row: 'โลโก้และสีแบรนด์บนเอกสาร', values: { free: L.free.brandDocuments, plus: L.plus.brandDocuments, pro: L.pro.brandDocuments },
    example: () => <div className="fx6-docs"><figure><MiniDoc brand={false} /><figcaption>Free</figcaption></figure><figure><MiniDoc brand /><figcaption>Plus · Pro</figcaption></figure></div>,
  },
  remind: { title: 'เตือนทุกเช้า 8 โมง', about: 'วันไหนต้องส่งงาน วันไหนเงินควรเข้า เลขาทักใน LINE ให้เอง เงินเข้าแล้วกดปุ่มเดียว บันทึกรายรับให้ทันที', ...remindRow, example: scene('remind') },
  chase: {
    title: 'ข้อความทวงเงินลูกค้า', about: 'ถ้าเงินยังไม่เข้า กดยังไม่ได้ เลขาร่างข้อความทวงแบบสุภาพพร้อมยอดและวันที่ให้ กดค้างแล้วส่งต่อให้ลูกค้าจาก LINE ของคุณได้เลย',
    ...remindRow, row: 'ข้อความทวงเงินลูกค้า',
    example: chat(<>
      <Bot at="08:00" width={260}><div className="fx6-pad"><div className="fx6-text">{tr('คุณปาร์ค งานรีวิวสินค้า จากคุณเอ ฿5,000 เลยกำหนดมา 3 วันแล้วนะครับ')}</div><div className="fx6-btns"><span className="is-main">{tr('ได้รับแล้ว')}</span><span className="is-on">{tr('ยังไม่ได้')}</span><span>{tr('ได้ไม่ครบ')}</span></div></div></Bot>
      <Me at="08:02">{tr('ยังไม่ได้')}</Me>
      <Bot at="08:02">
        <div className="fx6-head"><b>{tr('ข้อความทวงเงิน')}</b><span>{tr('คุณเอ · รีวิวสินค้า')}</span><img src="/line/mascot-v6-reminder.png" alt="" /></div>
        <div className="fx6-pad"><div className="fx6-big">฿5,000.00</div><div className="fx6-quote">{tr('สวัสดีครับคุณเอ ขออนุญาตแจ้งยอดค่ารีวิวสินค้า 5,000 บาท ที่ครบกำหนดเมื่อวันที่ 5 ธ.ค. ครับ ถ้าโอนแล้วรบกวนส่งสลิปให้ด้วยนะครับ ขอบคุณครับ')}</div><div className="fx6-muted">{tr('กดค้างที่ข้อความ แล้วส่งต่อให้ลูกค้าได้เลย')}</div></div>
      </Bot>
    </>),
  },
  monthly: { title: 'สรุปเงินทุกเดือน', about: 'สิ้นเดือนเลขาส่งสรุปกำไรขาดทุนมาให้ใน LINE ว่าเดือนนี้เหลือเท่าไหร่ และแบ่งกำไรเข้าเป้าหมายที่ตั้งไว้ได้ในปุ่มเดียว', row: 'สรุปเงินทุกเดือน', values: { free: L.free.proReminders, plus: L.plus.proReminders, pro: L.pro.proReminders }, example: scene('month') },
  slipPro: {
    title: 'บิลและสลิปไม่จำกัด', about: 'เดือนที่งานเยอะ ส่งรูปมาทีละหลายใบได้ไม่ต้องนับ เลขาอ่านครบทุกใบแล้วสรุปให้ในการ์ดเดียว', ...billRow,
    example: chat(<>
      <div className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />21:14</span><div className="fx6-slips">{[0, 1, 2].map(i => <img key={i} src="/landing-v6/slip.jpg" alt="" />)}</div></div>
      <Bot at="21:15">
        <div className="fx6-head is-red"><b>{tr('บันทึกรายจ่าย 3 รายการแล้ว')}</b><span>{tr('จากรูปที่ส่งมา')}</span><img src="/line/mascot-v6-spent.png" alt="" /></div>
        <div className="fx6-pad"><Row k={tr('ค่าบิลอินเทอร์เน็ต')} v="฿70.00" /><Row k={tr('ค่าเช่าอุปกรณ์ถ่ายทำ')} v="฿1,800.00" /><Row k={tr('ค่าน้ำมัน')} v="฿650.00" /><Row k={tr('รวม')} v="฿2,520.00" strong tone="#B3261E" /><div className="fx6-muted">{tr('แนบรูปไว้กับแต่ละรายการแล้ว')}</div></div>
      </Bot>
    </>),
  },
  tax: {
    title: 'ผู้ช่วยภาษี', about: 'เลขาคำนวณภาษีจากรายรับรายจ่ายที่จดไว้ บอกว่าต้องจ่ายเพิ่มหรือได้คืน เตือนเมื่อถึงช่วงยื่น แล้วพาไปยื่นทีละขั้น',
    row: 'ผู้ช่วยภาษี', values: { free: L.free.taxPage, plus: L.plus.taxPage, pro: L.pro.taxPage },
    example: () => (
      <AppWindow title={tr('ภาษีปี 2569')}>
        <div className="fx6-hero-num"><span>{tr('คาดว่าจะได้เงินคืน')}</span><b>฿4,900</b><small>{tr('ยื่น ภ.ง.ด.90 ได้ ม.ค. – มี.ค. 2570')}</small></div>
        <Row k={tr('รายได้ค่าจ้างทั้งปี')} v="฿480,000" />
        <Row k={tr('หักค่าใช้จ่าย 50% (ไม่เกิน 100,000)')} v="−฿100,000" />
        <Row k={tr('ลดหย่อนส่วนตัว')} v="−฿60,000" />
        <Row k={tr('ภาษีที่ต้องเสีย')} v="฿9,500" strong />
        <Row k={tr('ถูกหัก ณ ที่จ่ายไว้แล้ว 3%')} v="฿14,400" tone="#1D7347" />
        <div className="fx6-cta">{tr('พาไปยื่นทีละขั้น')}</div>
      </AppWindow>
    ),
  },
  report: {
    title: 'รายงานกำไร', about: 'ดูกำไรเป็นรายเดือน 3 เดือน หรือทั้งปี เห็นว่าเดือนไหนดี เดือนไหนจ่ายเยอะ และงานไหนทำเงินที่สุด',
    row: 'รายงานแบบเลือกช่วงเวลา', values: { free: 'ดูได้แค่ทั้งหมด', plus: 'ดูได้แค่ทั้งหมด', pro: true },
    example: () => {
      const bars = [18, 26, 22, 31, 28, 35, 24, 38, 33, 41, 36, 45];
      return (
        <AppWindow title={tr('รายงานกำไร')}>
          <div className="fx6-chips">{['เดือนนี้', '3 เดือน', 'ทั้งปี'].map(c => <span key={c} className={c === 'ทั้งปี' ? 'is-on' : undefined}>{tr(c)}</span>)}</div>
          <div className="fx6-hero-num is-left"><span>{tr('กำไรปี 2569')}</span><b>฿363,500</b></div>
          <div className="fx6-bars" aria-hidden="true">{bars.map((h, i) => <span key={i} style={{ height: `${h * 2}px` }} className={i === 11 ? 'is-now' : undefined} />)}</div>
          <div className="fx6-months"><span>{tr('ม.ค.')}</span><span>{tr('ธ.ค.')}</span></div>
          <Row k={tr('รายรับ')} v="฿512,000" tone="#1D7347" />
          <Row k={tr('รายจ่าย')} v="฿148,500" tone="#B3261E" />
          <Row k={tr('งานที่ทำเงินที่สุด')} v={tr('ถ่ายรูปสินค้า')} />
        </AppWindow>
      );
    },
  },
  import: {
    title: 'ย้ายบัญชีเก่าจาก Excel', about: 'ส่งไฟล์ Excel หรือชีตเดิมให้เลขา เลขาดูว่าคอลัมน์ไหนคืออะไร ตรวจรายการซ้ำ แล้วย้ายเข้าแอปให้ทั้งไฟล์',
    row: 'ย้ายไฟล์ Excel เข้าแอป', values: { free: `${L.free.excelImportsPerMonth} ไฟล์/เดือน`, plus: `${L.plus.excelImportsPerMonth} ไฟล์/เดือน`, pro: `${L.pro.excelImportsPerMonth} ไฟล์/เดือน` },
    example: () => (
      <AppWindow title={tr('แชตเลขากระรอก')}>
        <div className="fx6-file"><span className="fx6-xls">XLS</span><div><b>บัญชีเก่า-2568.xlsx</b><small>{tr('218 แถว')}</small></div></div>
        <div className="fx6-steps">{['อ่านหัวคอลัมน์', 'จับคู่วันที่ รายการ และยอดเงิน', 'ตรวจรายการซ้ำ'].map(s => <span key={s}><Check size={14} strokeWidth={3} />{tr(s)}</span>)}</div>
        <div className="fx6-tiles"><div><b>126</b><span>{tr('รายรับ')}</span></div><div><b>88</b><span>{tr('รายจ่าย')}</span></div><div><b>4</b><span>{tr('ซ้ำ ข้ามไป')}</span></div></div>
        <div className="fx6-cta">{tr('ย้ายเข้าแอป 214 รายการ')}</div>
      </AppWindow>
    ),
  },
  vault: {
    title: 'คลังเก็บเอกสาร', about: 'เก็บใบเสร็จ สัญญา และหนังสือรับรองหัก ณ ที่จ่าย (50 ทวิ) ไว้ที่เดียว ค้นเจอเร็วตอนยื่นภาษีหรือตอนนักบัญชีขอ',
    row: 'พื้นที่คลังเอกสาร', values: { free: spaceLabel(L.free.vaultBytes), plus: spaceLabel(L.plus.vaultBytes), pro: spaceLabel(L.pro.vaultBytes) },
    example: () => (
      <AppWindow title={tr('คลังเอกสาร')}>
        <div className="fx6-usage"><div><span>{tr('ใช้ไป 1.2 GB')}</span><span>{tr('จาก {0}', spaceLabel(L.pro.vaultBytes))}</span></div><i><b style={{ width: '24%' }} /></i></div>
        {[['50 ทวิ · Brand A', 'PDF · 12 ธ.ค.'], ['สัญญางานรีวิว ร้านบี', 'PDF · 1 ธ.ค.'], ['ใบเสร็จค่าเช่าอุปกรณ์', 'รูป · 28 พ.ย.'], ['ใบแจ้งหนี้ INV-2569-041', 'PDF · 20 พ.ย.']].map(([name, meta]) => (
          <div key={name} className="fx6-filerow"><span className="fx6-fileic" /><div><b>{tr(name)}</b><small>{tr(meta)}</small></div></div>
        ))}
      </AppWindow>
    ),
  },
};

const TIERS: PlanTier[] = ['free', 'plus', 'pro'];
const NAMES: Record<PlanTier, string> = { free: 'Free', plus: 'Plus', pro: 'Pro' };

/** The window that opens from a plan line: what it does, which plans have it, and the example; arrows walk the plan's lines. */
export function FeaturePeek({ tier, index, onMove, onClose, ctaHref, ctaLabel, ctaExternal }: {
  tier: PlanTier; index: number; onMove: (index: number) => void; onClose: () => void; ctaHref: string; ctaLabel: string; ctaExternal: boolean;
}) {
  const keys = FEATURE_KEYS[tier];
  const feature = FEATURES[keys[index]];
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && index < keys.length - 1) onMove(index + 1);
      if (event.key === 'ArrowLeft' && index > 0) onMove(index - 1);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [index, keys.length, onClose, onMove]);
  return (
    <div className="fx6-overlay" onClick={onClose}>
      <div className={`fx6-panel is-${tier}`} role="dialog" aria-modal="true" aria-labelledby="fx6-title" onClick={event => event.stopPropagation()}>
        <button ref={closeRef} type="button" className="fx6-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} /></button>
        <div className="fx6-info">
          <span className={`fx6-plan is-${tier}`}>{NAMES[tier]} · {index + 1}/{keys.length}</span>
          <h3 id="fx6-title">{tr(feature.title)}</h3>
          <p>{tr(feature.about)}</p>
          <div className="fx6-compare" role="table" aria-label={tr('เทียบแต่ละแพ็กเกจ')}>
            <div className="fx6-compare-label" role="row"><span role="columnheader">{tr(feature.row)}</span></div>
            {TIERS.map(each => {
              const value = feature.values[each];
              return (
                <div key={each} role="row" className={`fx6-compare-row${each === tier ? ' is-here' : ''}${value === false ? ' is-no' : ''}`}>
                  <span role="cell">{NAMES[each]}</span>
                  <b role="cell">{value === true ? <><Check size={15} strokeWidth={3} aria-hidden="true" />{tr('มี')}</> : value === false ? <><X size={15} strokeWidth={3} aria-hidden="true" />{tr('ไม่มี')}</> : tr(value)}</b>
                </div>
              );
            })}
          </div>
          <div className="fx6-nav">
            <button type="button" onClick={() => onMove(index - 1)} disabled={index === 0} aria-label={tr('ตัวอย่างก่อนหน้า')}><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => onMove(index + 1)} disabled={index === keys.length - 1} aria-label={tr('ตัวอย่างถัดไป')}><ChevronRight size={18} /></button>
            <a className="fx6-go" href={ctaHref} {...(ctaExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{ctaLabel}</a>
          </div>
        </div>
        <div className="fx6-stage" key={keys[index]}>{feature.example()}</div>
      </div>
    </div>
  );
}
