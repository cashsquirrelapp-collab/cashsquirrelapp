// Everything the app does, on the landing under the chat stage (owner, 2026-12-08: "ฟีเจอร์ยังน้อยมากเลย ทั้งที่แอปเราทำได้
// เยอะ ... ควรเอาออกมาให้คนเห็น"). One tile per feature with the plan it starts in; a tile with an example opens it
// (FeatureExamples.tsx, the same windows as the plan cards), and the arrows walk every example in the grid. Only features
// the app really has today; the plan is read from shared/plans.ts through each example's values where there is one.
import React from 'react';
import {
  BarChart3, BellRing, Calculator, CalendarCheck, CalendarDays, ChevronRight, FileSpreadsheet, FileText, FolderOpen,
  Infinity as InfinityIcon, Laptop, MessageCircle, Mic, Palette, PenLine, PiggyBank, Receipt, Send, Sheet, type LucideIcon,
} from 'lucide-react';
import type { PlanTier } from '../../../../../shared/plans';
import { tr, T } from '../../../i18n/tr';
import { FEATURES, FeaturePeek, type FeatureKey } from './FeatureExamples';

type Item = { icon: LucideIcon; title: string; text: string; key?: FeatureKey; plan?: PlanTier };
const ITEMS: Item[] = [
  { icon: MessageCircle, key: 'chat', title: T('เลขากระรอกใน LINE'), text: T('พิมพ์เหมือนคุยกับเพื่อน เลขาแยกรายรับ รายจ่าย และงานให้เอง') },
  { icon: Receipt, key: 'slip', title: T('ส่งบิลหรือสลิปให้อ่าน'), text: T('อ่านยอด วันที่ ธนาคาร และหมวด แล้วแนบรูปไว้กับรายการ') },
  { icon: Sheet, key: 'records', title: T('เชื่อม Google Sheets'), text: T('ทุกรายการไปอยู่ในชีตของคุณ แก้ในชีตก็กลับมาในแอป') },
  { icon: FileText, key: 'docs', title: T('ใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จ'), text: T('สั่งในแชตหรือกรอกในแอป คำนวณ VAT และหัก ณ ที่จ่ายให้') },
  { icon: PenLine, key: 'sign', title: T('ลิงก์ให้ลูกค้าเซ็นยืนยัน'), text: T('ลูกค้าเปิดลิงก์ เซ็นบนจอ ลายเซ็นขึ้นบนใบเสนอราคาทันที') },
  { icon: CalendarDays, plan: 'free', title: T('ปฏิทินเงินเข้า'), text: T('รู้ว่างานไหนจะได้เงินวันไหน รับเงินบางส่วนหรือแบ่งงวดได้') },
  { icon: PiggyBank, plan: 'free', title: T('เป้าหมายเก็บเงิน'), text: T('ตั้งเป้า แบ่งเงินตามสัดส่วน ฝากถอน และดูความคืบหน้า') },
  { icon: Laptop, plan: 'free', title: T('ใช้ได้ทุกเครื่อง'), text: T('มือถือ iPad คอมพิวเตอร์ และ LINE ข้อมูลตรงกันทุกที่') },
  { icon: Palette, key: 'brand', title: T('โลโก้และสีแบรนด์บนเอกสาร'), text: T('อัปโหลดโลโก้ เลือกสีครั้งเดียว ทุกเอกสารเป็นแบรนด์ของคุณ') },
  { icon: BellRing, key: 'remind', title: T('เตือนทุกเช้า 8 โมง'), text: T('วันส่งงานและวันเงินเข้า เงินเข้าแล้วกดปุ่มเดียวบันทึกให้') },
  { icon: Send, key: 'chase', title: T('ข้อความทวงเงินลูกค้า'), text: T('เลขาร่างข้อความพร้อมยอดและวันที่ ส่งต่อให้ลูกค้าได้เลย') },
  { icon: CalendarCheck, key: 'monthly', title: T('สรุปเงินทุกเดือน'), text: T('สิ้นเดือนได้สรุปกำไรขาดทุนใน LINE') },
  { icon: InfinityIcon, key: 'slipPro', plan: 'pro', title: T('บิลและสลิปไม่จำกัด'), text: T('ส่งทีละหลายใบ เลขาอ่านและแยกเป็นรายการให้ทุกใบ') },
  { icon: Calculator, key: 'tax', title: T('ผู้ช่วยภาษี'), text: T('สรุปรายรับทั้งปี ภาษีที่ถูกหัก เตือนช่วงยื่น และพาไปยื่น') },
  { icon: BarChart3, key: 'report', title: T('รายงานกำไร'), text: T('ดูเป็นเดือน 3 เดือน หรือทั้งปี และงานไหนทำเงินที่สุด') },
  { icon: FileSpreadsheet, key: 'import', title: T('ย้ายบัญชีเก่าจาก Excel'), text: T('เลขาดูคอลัมน์ ตรวจรายการซ้ำ แล้วย้ายเข้าแอปทั้งไฟล์') },
  { icon: FolderOpen, key: 'vault', title: T('คลังเอกสารและใบ 50 ทวิ'), text: T('เก็บใบเสร็จ สัญญา และ 50 ทวิ ไว้ที่เดียว บอกงานที่ยังรอใบ') },
  { icon: Mic, plan: 'pro', title: T('พูดแทนพิมพ์'), text: T('กดไมค์แล้วเล่า เลขาฟังแล้วจดให้ ชื่อลูกค้าที่เคยบันทึกก็สะกดถูก') },
];
const NAMES: Record<PlanTier, string> = { free: T('ฟรี'), plus: 'Plus', pro: 'Pro' };
/** The plan a feature starts in: the first plan its example's values do not leave out. */
const planOf = (item: Item): PlanTier => {
  if (item.plan) return item.plan;
  const values = FEATURES[item.key!].values;
  return values.free !== false ? 'free' : values.plus !== false ? 'plus' : 'pro';
};
const PEEK_KEYS = ITEMS.flatMap(item => (item.key ? [item.key] : []));

export function FeatureGrid({ lineHref }: { lineHref: string }) {
  const [peek, setPeek] = React.useState<number | null>(null);
  const close = React.useCallback(() => setPeek(null), []);
  return (
    <div className="fg6">
      <ul className="fg6-grid">
        {ITEMS.map(item => {
          const plan = planOf(item);
          const Icon = item.icon;
          const inner = (
            <>
              <span className="fg6-top"><span className="fg6-icon" aria-hidden="true"><Icon size={20} strokeWidth={2.2} /></span><span className={`fg6-plan is-${plan}`}>{tr(NAMES[plan])}</span></span>
              <b className="fg6-title">{tr(item.title)}</b>
              <span className="fg6-text">{tr(item.text)}</span>
              {item.key ? <span className="fg6-see">{tr('ดูตัวอย่าง')}<ChevronRight size={15} strokeWidth={2.6} aria-hidden="true" /></span> : null}
            </>
          );
          return (
            <li key={item.title}>
              {item.key
                ? <button type="button" className="fg6-card is-open" onClick={() => setPeek(PEEK_KEYS.indexOf(item.key!))}>{inner}</button>
                : <div className="fg6-card">{inner}</div>}
            </li>
          );
        })}
      </ul>
      {peek !== null && (
        <FeaturePeek keys={PEEK_KEYS} index={peek} onMove={setPeek} onClose={close} ctaHref={lineHref} ctaExternal ctaLabel={tr('เพิ่มเพื่อนใน LINE')} />
      )}
    </div>
  );
}
