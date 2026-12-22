// What each plan line looks like in use (owner, 2026-12-08: "กดเข้าไปดูตัวอย่างก่อน ... ไม่ใช่มีแค่พิมพ์บอก แต่มีตัวอย่างให้ดู").
// Every line on the landing's plan cards opens one example: the LINE chats are the cards the server really sends (as in
// LineChatWindow), the app pieces are drawn after the app's own pages. Figures are made up and marked as an example; what
// each plan gets comes from shared/plans.ts, so the comparison never says more than the plan gives.
import React from 'react';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { PLAN_LIMITS, spaceLabel, type PlanTier } from '../../../../../shared/plans';
import { PhoneScreen, Shot, shot } from '../v7/Frames';
import { keep } from '../v7/keep';
import { tr } from '../../../i18n/tr';
import { LineChatWindow, type ChatScene, type ChatThread } from './LineChatWindow';
import { useMedia } from './useMedia';
import { Ask, Big, Bot, Btn, CI, Head, KV, Me, Rule, Saved } from './lineParts';

export type FeatureKey = 'board' | 'dress' | 'parts' | 'extra' | 'setup' | 'qr' | 'cats' | 'chat' | 'records' | 'slip' | 'docs' | 'sign' | 'brand' | 'remind' | 'chase' | 'monthly' | 'slipPro' | 'tax' | 'report' | 'import' | 'vault' | 'alarm';
/** The examples in the order of each plan's lines in shared/planPitch.ts (paid plans' "ทุกอย่างใน … และ" has none), then
 * the landing's own extra lines (PlanCards.tsx EXTRA). */
export const FEATURE_KEYS: Record<PlanTier, FeatureKey[]> = {
  free: ['chat', 'records', 'slip', 'docs', 'alarm', 'sign'],
  plus: ['brand', 'remind', 'chase', 'monthly', 'alarm'],
  pro: ['slipPro', 'tax', 'report', 'import', 'vault', 'alarm'],
};

type Value = string | boolean;
type Feature = { title: string; about: string; row: string; values: Record<PlanTier, Value>; example: (tier?: PlanTier) => React.ReactNode };
const L = PLAN_LIMITS;
const TIERS: PlanTier[] = ['free', 'plus', 'pro'];
const NAMES: Record<PlanTier, string> = { free: 'Free', plus: 'Plus', pro: 'Pro' };
const count = (value: number | null, unit: string): Value => (value === null ? 'ไม่จำกัด' : `${value} ${unit}`);
const billRow = { row: 'บิลหรือสลิปที่เลขาอ่านให้', values: { free: count(L.free.billReadsPerMonth, 'ใบ/เดือน'), plus: count(L.plus.billReadsPerMonth, 'ใบ/เดือน'), pro: count(L.pro.billReadsPerMonth, 'ใบ/เดือน') } };
const remindRow = { row: 'เตือนทุกเช้าใน LINE', values: { free: L.free.dailyReminders, plus: L.plus.dailyReminders, pro: L.pro.dailyReminders } };

/* ---------- pieces drawn after the app ---------- */
function AppWindow({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="fx6-app"><div className="fx6-app-top"><img src="/icons/app-icon-192-v2.png" alt="" /><b>{title}</b><span className="fx6-tag">{tr('ตัวอย่าง')}</span></div><div className="fx6-app-body">{children}</div></div>;
}
const Row = ({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: string }) => (
  <div className={`fx6-row${strong ? ' is-strong' : ''}`}><span>{k}</span><b style={tone ? { color: tone } : undefined}>{v}</b></div>
);
// The sheets come from the app's own document drawing, loaded only when one of these examples opens (DocExamples.tsx).
const lazyDoc = (name: 'DocsExample' | 'BrandExample' | 'SignExample') => React.lazy(() => import('./DocExamples').then(m => ({ default: m[name] })));
const DocsExample = lazyDoc('DocsExample');
const BrandExample = lazyDoc('BrandExample');
const SignExample = lazyDoc('SignExample');
const docExample = (Example: React.ComponentType) => () => <React.Suspense fallback={<div className="fx6-wait" aria-hidden="true" />}><Example /></React.Suspense>;

const chat = (thread: React.ReactNode) => () => <div className="fx6-phone"><LineChatWindow>{thread}</LineChatWindow></div>;
const scene = (name: ChatScene | 'month') => () => <div className="fx6-phone"><LineChatWindow scene={name} /></div>;
const thread = (name: ChatThread) => () => <div className="fx6-phone"><LineChatWindow thread={name} /></div>;

/* ---------- ตารางงาน: the app's own pictures (scripts/landing/planner-shots.ts) ---------- */
/** The job's own page cut to the part told about; phones get the phone's page. */
function JobPart({ name, alt }: { name: 'job-parts' | 'job-extra'; alt: string }) {
  const wide = useMedia('(min-width: 744px)');
  return <div className={`v7-crop is-${name}`}><img src={shot(wide ? name : `phone-${name}`)} alt={alt} loading="lazy" decoding="async" /></div>;
}
const inPhone = (name: string, alt: string) => () => <div className="v7-example"><PhoneScreen><Shot name={name} phone alt={tr(alt)} /></PhoneScreen></div>;
const EVERY: Record<PlanTier, Value> = { free: true, plus: true, pro: true };

/* ---------- the reminder, as LINE really shows it ---------- */
// Owner, 2026-12-13: "ทำ motion สำหรับฟังก์ชัน Pro หรือ Plus หรือฟรีของการแจ้งเตือน", then "ทำอันอื่นให้ดูด้วย แบบว่าตั้งเตือน
// แบบไปประชุมงาน ไปนู่นนี่นั่น": three chats switched by the chips or in turn, a job's delivery, a meeting reminded 30 minutes
// before, and an errand of one's own. Since 2026-12-16 they are the cards LINE really gets (the ticket, design B), made by
// scripts/make-landing-line-samples.mts; Free's chat promises no payment-day reminder.
type AlarmScene = 'job' | 'meeting' | 'errand';
const ALARM_SCENES: { key: AlarmScene; label: string }[] = [{ key: 'job', label: 'ส่งงาน' }, { key: 'meeting', label: 'นัดประชุม' }, { key: 'errand', label: 'ธุระส่วนตัว' }];
function alarmThread(scene: AlarmScene, tier: PlanTier): ChatThread {
  if (scene === 'meeting') return 'alarmMeeting';
  if (scene === 'errand') return 'alarmErrand';
  return L[tier].dailyReminders ? 'alarmJob' : 'alarmJobFree';
}
function AlarmExample({ tier }: { tier: PlanTier }) {
  const [scene, setScene] = React.useState<AlarmScene>('job');
  const [picked, setPicked] = React.useState(false);
  // Each chat plays, rests a moment, then the next one starts, until a chip is pressed (never with reduced motion).
  React.useEffect(() => {
    if (picked || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setScene(now => ALARM_SCENES[(ALARM_SCENES.findIndex(item => item.key === now) + 1) % ALARM_SCENES.length].key), scene === 'job' ? 9000 : 6500);
    return () => window.clearTimeout(timer);
  }, [scene, picked]);
  return (
    <div className="fx6-alarm">
      <div className="fx6-alarm-chips" role="tablist" aria-label={tr('ตัวอย่างการตั้งเตือน')}>
        {ALARM_SCENES.map(item => (
          <button key={item.key} type="button" role="tab" aria-selected={scene === item.key} className={scene === item.key ? 'is-on' : undefined}
            onClick={() => { setPicked(true); setScene(item.key); }}>{tr(item.label)}</button>
        ))}
      </div>
      <div className="fx6-phone"><LineChatWindow key={scene} thread={alarmThread(scene, tier)} /></div>
    </div>
  );
}

export const FEATURES: Record<FeatureKey, Feature> = {
  // Owner, 2026-12-22: "lead with job management". On every plan; phones and computers alike.
  board: {
    title: 'ตารางงาน 4 มุมมอง', about: 'บอร์ด ปฏิทิน ตาราง และไทม์ไลน์ของงานชุดเดียวกัน ตั้งชื่อขั้นตอนและเลือกสีเองได้ งานขยับก็เลื่อนการ์ดไปช่องถัดไป',
    row: 'ตารางงานและนัดหมาย', values: { free: 'ไม่จำกัด', plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' },
    example: inPhone('phone-calendar', 'หน้าตารางงานแบบปฏิทินของแอปบนมือถือ'),
  },
  dress: {
    title: 'แต่งบอร์ดเป็นของตัวเอง', about: 'เลือกปก 8 แบบหรือใช้รูปของคุณ ตั้งชื่อบอร์ด แปะรูปกับข้อความ และเปลี่ยนพื้นบอร์ดได้',
    row: 'แต่งบอร์ดเอง', values: EVERY, example: inPhone('phone-dress', 'หน้าแต่งบอร์ดของแอปบนมือถือ มีปกให้เลือก 8 แบบ'),
  },
  parts: {
    title: 'งานหลายชิ้น แยกเป็นงานย่อย', about: 'รับ 10 คลิปในงานเดียว แต่ละคลิปมีสถานะ วันส่ง บรีฟ และไฟล์ของตัวเอง เห็นทันทีว่าส่งแล้วกี่ชิ้น',
    row: 'งานย่อยในแต่ละงาน', values: EVERY, example: () => <JobPart name="job-parts" alt={tr('งานคลิปสั้น 10 คลิป แยกเป็นงานย่อย ส่งแล้ว 4 จาก 10')} />,
  },
  extra: {
    title: 'แก้เกินที่ตกลง คิดเงินเพิ่มให้', about: 'ตั้งไว้ว่าฟรี 4 ดราฟ เกินแล้วดราฟละ 300 ทุกครั้งที่แก้กดบวกหนึ่ง ยอดของงานขยับตามทันที',
    row: 'คิดเงินเพิ่มตามที่ตกลง', values: EVERY, example: () => <JobPart name="job-extra" alt={tr('งานรีวิวสกินแคร์ แก้ 6 ดราฟ คิดเงินเพิ่ม 600 บาท')} />,
  },
  setup: {
    title: 'เลขาจัดบอร์ดให้ตรงกับงาน', about: 'ถ่ายงานแต่ง ตัดต่อคลิป รับออกแบบ หรือขายบ้าน บอกเลขาว่าทำงานอะไร เลขาตั้งขั้นตอนและงานย่อยให้',
    row: 'ให้เลขาจัดบอร์ดใน LINE', values: EVERY, example: thread('board'),
  },
  qr: {
    title: 'QR พร้อมเพย์พร้อมยอดเงิน', about: 'พิมพ์ขอ QR ในแชต ได้ QR พร้อมเพย์ของคุณพร้อมยอดเงิน ส่งต่อให้ลูกค้าสแกนได้ทันที',
    row: 'ขอ QR รับเงินใน LINE', values: EVERY, example: thread('qr'),
  },
  cats: {
    title: 'รู้ว่าเงินหมดไปกับอะไร', about: 'เทียบรายรับกับรายจ่ายย้อนหลัง 6 เดือน แต่ละหมวดเพิ่มหรือลดจากเดือนก่อนเท่าไร',
    row: 'รายงานตามหมวดหมู่', values: EVERY, example: inPhone('phone-report', 'หน้ารายงานหมวดหมู่บนมือถือ วงโดนัทรายจ่ายของเดือน'),
  },
  chat: {
    title: 'เลขากระรอกใน LINE', about: 'พิมพ์เหมือนคุยกับเพื่อน เลขาแยกให้เองว่าเป็นรายรับหรือรายจ่าย หมวดไหน แล้วบันทึกให้ทันที ไม่ต้องเปิดแอปหรือกรอกตาราง',
    row: 'คุยกับเลขาใน LINE', values: { free: true, plus: true, pro: true },
    example: thread('chat'),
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
  slip: { title: 'ส่งบิลหรือสลิปให้เลขาอ่าน', about: 'ถ่ายรูปบิลหรือส่งสลิปโอนเงินเข้ามา เลขาอ่านยอด วันที่ ธนาคาร และหมวดให้ แล้วแนบรูปไว้กับรายการ', ...billRow, example: thread('slip') },
  docs: {
    title: 'ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ', about: 'พิมพ์บอกเลขาใน LINE หรือกรอกในแอป ได้เอกสารแบบฟอร์มมาตรฐาน คำนวณ VAT และหัก ณ ที่จ่ายให้ ส่งลูกค้าเป็นไฟล์ PDF หรือลิงก์ก็ได้',
    row: 'ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ', values: { free: count(L.free.documentsPerMonth, 'ฉบับ/เดือน'), plus: 'ไม่จำกัด', pro: 'ไม่จำกัด' }, example: docExample(DocsExample),
  },
  sign: {
    title: 'ส่งลิงก์ให้ลูกค้าเซ็นยืนยัน', about: 'ส่งลิงก์ใบเสนอราคาให้ลูกค้า ลูกค้าเปิดได้ทันทีโดยไม่ต้องสมัครหรือโหลดแอป พิมพ์ชื่อ เซ็นบนจอ แล้วกดยืนยัน ลายเซ็นขึ้นบนใบเสนอราคา และคุณเห็นในแอปทันที ใช้แทนการพิมพ์ออกมาเซ็นแล้วสแกนกลับ',
    row: 'ลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคา', values: { free: true, plus: true, pro: true }, example: docExample(SignExample),
  },
  brand: {
    title: 'เอกสารใส่โลโก้และสีแบรนด์', about: 'อัปโหลดโลโก้และเลือกสีครั้งเดียว ทุกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ ออกมาเป็นแบรนด์ของคุณ ดูเป็นมืออาชีพเวลาส่งลูกค้า',
    row: 'โลโก้และสีแบรนด์บนเอกสาร', values: { free: L.free.brandDocuments, plus: L.plus.brandDocuments, pro: L.pro.brandDocuments },
    example: docExample(BrandExample),
  },
  // Owner, 2026-12-11: Free 5 a month, Plus 20, Pro no limit; the words say what is due now, never the clock.
  alarm: {
    title: 'ตั้งเตือนใน LINE ตามเวลาที่เลือก', about: 'บอกเลขาใน LINE ว่าให้เตือนวันไหน กี่โมง เรื่องอะไร ไม่ใช่แค่งานลูกค้า นัดประชุม ไปธนาคาร หรือธุระส่วนตัวก็ตั้งได้ ถึงเวลาเลขาทักให้เอง ส่วนงานที่ต้องส่ง กดส่งแล้วปุ่มเดียว บันทึกให้ทันที',
    row: 'ตั้งเตือนใน LINE ตามเวลาที่เลือก', values: { free: count(L.free.timedRemindersPerMonth, 'ครั้ง/เดือน'), plus: count(L.plus.timedRemindersPerMonth, 'ครั้ง/เดือน'), pro: count(L.pro.timedRemindersPerMonth, 'ครั้ง/เดือน') },
    example: tier => <AlarmExample tier={tier ?? 'free'} />,
  },
  remind: { title: 'เตือนทุกเช้า 8 โมง', about: 'วันไหนต้องส่งงาน วันไหนเงินควรเข้า เลขาทักใน LINE ให้เอง เงินเข้าแล้วกดปุ่มเดียว บันทึกรายรับให้ทันที', ...remindRow, example: thread('follow') },
  chase: {
    title: 'ข้อความตามเงินลูกค้า', about: 'เงินเลยกำหนดแล้วยังไม่เข้า กดยังไม่ได้ เลขาถามว่าจะให้ร่างข้อความตามเงินไหม แล้วร่างให้พร้อมยอดและวันที่ตามที่บันทึกไว้ กดค้างแล้วส่งต่อให้ลูกค้าจาก LINE ของคุณได้เลย',
    ...remindRow, row: 'ข้อความตามเงินลูกค้า',
    example: thread('chase'),
  },
  monthly: { title: 'สรุปเงินทุกเดือน', about: 'ทุกต้นเดือน เลขาส่งสรุปรายรับ รายจ่าย และกำไรของเดือนที่ผ่านมาให้ใน LINE รู้ทันทีว่าเดือนนี้เหลือเท่าไร', row: 'สรุปเงินทุกเดือน', values: { free: L.free.proReminders, plus: L.plus.proReminders, pro: L.pro.proReminders }, example: scene('month') },
  slipPro: {
    title: 'บิลและสลิปไม่จำกัด', about: 'เดือนที่งานเยอะ ส่งรูปมาทีละหลายใบได้ไม่ต้องนับ เลขาอ่านทุกใบ แยกบันทึกเป็นรายการ และแนบรูปไว้กับแต่ละรายการให้', ...billRow,
    example: thread('note'),
  },
  tax: {
    title: 'ผู้ช่วยภาษี', about: 'ถึงช่วงยื่นภาษี เลขาสรุปรายรับทั้งปีและภาษีที่ถูกหักไว้มาให้ใน LINE บอกวันสุดท้ายที่ยื่นได้ พิมพ์ถามประมาณภาษีได้ แล้วกดไปยื่นออนไลน์ต่อได้เลย',
    row: 'ผู้ช่วยภาษี', values: { free: L.free.taxPage, plus: L.plus.taxPage, pro: L.pro.taxPage },
    example: thread('tax'),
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
        <div className="fx6-file"><span className="fx6-xls">XLS</span><div><b>{tr("บัญชีเก่า-2568.xlsx")}</b><small>{tr('218 แถว')}</small></div></div>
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


/** The window that opens from a plan line: what it does, which plans have it, and the example; arrows walk the plan's lines. */
export function FeaturePeek({ tier, keys: given, index, onMove, onClose, ctaHref, ctaLabel, ctaExternal, onCta }: {
  /** The plan whose lines are walked; without it, `keys` (the landing's feature grid) and no plan marked. */
  tier?: PlanTier; keys?: FeatureKey[]; index: number; onMove: (index: number) => void; onClose: () => void;
  /** The landing links to LINE or sign-in; the app plans page passes onCta (back to the plan's buttons) or no button at all. */
  ctaHref?: string; ctaLabel?: string; ctaExternal?: boolean; onCta?: () => void;
}) {
  const keys = given ?? FEATURE_KEYS[tier ?? 'free'];
  const look = tier ?? 'free';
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
      <div className={`fx6-panel is-${look}`} role="dialog" aria-modal="true" aria-labelledby="fx6-title" onClick={event => event.stopPropagation()}>
        <button ref={closeRef} type="button" className="fx6-close" onClick={onClose} aria-label={tr('ปิด')}><X size={20} /></button>
        <div className="fx6-info">
          <span className={`fx6-plan is-${look}`}>{tier ? NAMES[tier] : tr('ฟีเจอร์')} · {index + 1}/{keys.length}</span>
          <h3 id="fx6-title">{tr(feature.title)}</h3>
          <p>{keep(tr(feature.about))}</p>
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
            {ctaLabel && (onCta
              ? <button type="button" className="fx6-go" onClick={onCta}>{ctaLabel}</button>
              : ctaHref && <a className="fx6-go" href={ctaHref} {...(ctaExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{ctaLabel}</a>)}
          </div>
        </div>
        <div className="fx6-stage" key={keys[index]}>{feature.example(tier)}</div>
      </div>
    </div>
  );
}
