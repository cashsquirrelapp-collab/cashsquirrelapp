import React from 'react';
import { Briefcase, Camera, Check, Clapperboard, GraduationCap, LockKeyhole, PenTool, ShieldCheck, Trash2, Video, type LucideIcon } from 'lucide-react';
import { tr } from '../../../i18n/tr';
import './tryLines.css';

// "พิมพ์ประโยคเดียว เลขาจดให้ครบ" (owner, 2026-12-07, after studying how another LINE assistant shows itself): pick the kind
// of work, see one sentence a person in that job would really type and the card เลขากระรอก answers with. Drawn in code,
// not a video (sharp, light, every word readable by screen readers). The cards follow the LINE cards' design B: the band
// coloured by the kind of record, a รอยืนยัน pill, CI orange buttons; nothing is saved until the person confirms, which is
// how เลขา works today. Example data only.

type Kind = 'job' | 'doc' | 'expense' | 'answer';
interface Scene {
  job: string;
  icon: LucideIcon;
  /** what this person would type */
  say: string;
  kind: Kind;
  title: string;
  rows: [string, string][];
  /** the card's last, bold row */
  total?: [string, string];
  note?: string;
  /** the screen-reader line for the whole chat */
  summary: string;
}

const SCENES: Scene[] = [
  {
    job: 'ช่างภาพ', icon: Camera,
    say: 'รับถ่ายพรีเวดดิ้งคุณมายด์ 18,000 มัดจำแล้ว 5,000 ที่เหลือจ่ายวันงาน 14 ธ.ค.',
    kind: 'job', title: 'งานใหม่',
    rows: [['ลูกค้า', 'คุณมายด์'], ['งาน', 'ถ่ายพรีเวดดิ้ง'], ['ค่าจ้าง', '฿18,000'], ['รับมัดจำแล้ว', '฿5,000']],
    total: ['รอรับ 14 ธ.ค.', '฿13,000'],
    note: 'เตือนให้ทาง LINE ตอน 08:00 ของวันนั้น',
    summary: 'ตัวอย่าง: ช่างภาพพิมพ์ว่ารับถ่ายพรีเวดดิ้งคุณมายด์ 18,000 บาท มัดจำแล้ว 5,000 บาท ที่เหลือจ่าย 14 ธ.ค. เลขาตอบเป็นการ์ดงานใหม่ รอรับ 13,000 บาทวันที่ 14 ธ.ค. และจะเตือนตอน 08:00 ของวันนั้น',
  },
  {
    job: 'กราฟิกดีไซเนอร์', icon: PenTool,
    say: 'ออกใบเสนอราคาโลโก้ร้านกาแฟ Bloom 8,500 หัก ณ ที่จ่าย 3%',
    kind: 'doc', title: 'ใบเสนอราคา',
    rows: [['ลูกค้า', 'ร้านกาแฟ Bloom'], ['รายการ', 'ออกแบบโลโก้'], ['ยอดตามใบ', '฿8,500'], ['หัก ณ ที่จ่าย 3%', '−฿255']],
    total: ['รับจริง', '฿8,245'],
    note: 'ยืนยันแล้วได้ไฟล์ PDF ส่งลูกค้าได้ทันที',
    summary: 'ตัวอย่าง: กราฟิกดีไซเนอร์พิมพ์ให้ออกใบเสนอราคาโลโก้ร้านกาแฟ Bloom 8,500 บาท หัก ณ ที่จ่าย 3% เลขาตอบเป็นการ์ดใบเสนอราคา หัก 255 บาท รับจริง 8,245 บาท',
  },
  {
    job: 'ติวเตอร์', icon: GraduationCap,
    say: 'เดือนนี้สอนน้องภูมิ คณิต ม.3 ไป 12 ชั่วโมง ชั่วโมงละ 400',
    kind: 'job', title: 'งานใหม่',
    rows: [['ลูกค้า', 'น้องภูมิ'], ['งาน', 'ติวคณิต ม.3'], ['จำนวน', '12 ชั่วโมง × ฿400']],
    total: ['ค่าสอนเดือนนี้', '฿4,800'],
    note: 'ผู้ปกครองโอนแล้ว ส่งรูปสลิปมาได้เลย',
    summary: 'ตัวอย่าง: ติวเตอร์พิมพ์ว่าเดือนนี้สอนน้องภูมิ คณิต ม.3 12 ชั่วโมง ชั่วโมงละ 400 บาท เลขาตอบเป็นการ์ดงานใหม่ ค่าสอนเดือนนี้ 4,800 บาท',
  },
  {
    job: 'ครีเอเตอร์', icon: Video,
    say: 'รับรีวิวสกินแคร์แบรนด์ Lumi 2 คลิป 15,000 จ่ายภายใน 30 วันหลังโพสต์',
    kind: 'job', title: 'งานใหม่',
    rows: [['ลูกค้า', 'แบรนด์ Lumi'], ['งาน', 'รีวิวสกินแคร์ 2 คลิป'], ['เงื่อนไข', 'จ่ายภายใน 30 วันหลังโพสต์']],
    total: ['ค่าจ้าง', '฿15,000'],
    note: 'โพสต์วันไหน บอกเลขา แล้วเลขานับวันให้',
    summary: 'ตัวอย่าง: ครีเอเตอร์พิมพ์ว่ารับรีวิวสกินแคร์แบรนด์ Lumi 2 คลิป 15,000 บาท จ่ายภายใน 30 วันหลังโพสต์ เลขาตอบเป็นการ์ดงานใหม่ ค่าจ้าง 15,000 บาท',
  },
  {
    job: 'คนตัดต่อ', icon: Clapperboard,
    say: 'ค่าปลั๊กอินตัดต่อ 1,290 กับค่าฮาร์ดดิสก์ 2,450',
    kind: 'expense', title: 'รายจ่าย 2 รายการ',
    rows: [['ปลั๊กอินตัดต่อ · ซอฟต์แวร์', '฿1,290'], ['ฮาร์ดดิสก์ · อุปกรณ์', '฿2,450']],
    total: ['รวม', '฿3,740'],
    note: 'หมวดเดาจากคำที่พิมพ์ แก้ได้ก่อนยืนยัน',
    summary: 'ตัวอย่าง: คนตัดต่อพิมพ์ค่าปลั๊กอินตัดต่อ 1,290 บาท กับค่าฮาร์ดดิสก์ 2,450 บาท เลขาตอบเป็นการ์ดรายจ่าย 2 รายการ แยกหมวดให้ รวม 3,740 บาท',
  },
  {
    job: 'คนรับงานอิสระ', icon: Briefcase,
    say: 'เดือนนี้ใครยังไม่จ่ายบ้าง',
    kind: 'answer', title: 'ยังไม่ได้รับเงิน 2 งาน',
    rows: [['คุณเอ · รีวิวสินค้า', '฿5,000'], ['บริษัท บี · แปลเอกสาร', '฿7,500']],
    total: ['รวมรอรับ', '฿12,500'],
    note: 'มีปุ่มคัดลอกข้อความทวงเงินแบบสุภาพให้',
    summary: 'ตัวอย่าง: คนรับงานอิสระถามว่าเดือนนี้ใครยังไม่จ่ายบ้าง เลขาตอบว่ายังไม่ได้รับเงิน 2 งาน คุณเอ 5,000 บาท และบริษัท บี 7,500 บาท รวม 12,500 บาท',
  },
];

const BUTTONS: Record<Kind, [string, string]> = {
  job: ['ยืนยัน', 'แก้ไข'],
  doc: ['ยืนยันและออกใบ', 'แก้ไข'],
  expense: ['ยืนยันทั้งหมด', 'แก้ไข'],
  answer: ['ดูทั้งหมด', 'ข้อความทวงเงิน'],
};

export function TryLines() {
  const [at, setAt] = React.useState(0);
  // each pick replays the little exchange: the sentence goes out, เลขา types, the card arrives
  const [round, setRound] = React.useState(0);
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const scene = SCENES[at];
  const [yes, no] = BUTTONS[scene.kind];

  const pick = (next: number) => { setAt(next); setRound(r => r + 1); };
  const onKey = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? SCENES.length - 1 : (at + step + SCENES.length) % SCENES.length;
    pick(next);
    tabs.current[next]?.focus();
  };

  return (
    <section className="cl-try" aria-labelledby="cl-try-title">
      <div className="cl-head">
        <span className="cl-eyebrow">{tr('ลองดูเลขาทำงาน')}</span>
        <h2 id="cl-try-title"><span className="gl-nw">{tr('พิมพ์ประโยคเดียว')}</span> <span className="gl-nw cl-grad">{tr('เลขาจดให้ครบ')}</span></h2>
        <p>{tr('เลือกงานที่คุณทำ แล้วดูว่าเลขากระรอกตอบยังไง')}</p>
      </div>

      <div className="cl-try-tabs" role="tablist" aria-label={tr('เลือกงานที่คุณทำ')} onKeyDown={onKey}>
        {SCENES.map(({ job, icon: Icon }, i) => (
          <button key={job} ref={el => { tabs.current[i] = el; }} type="button" role="tab" id={`cl-try-tab-${i}`}
            aria-selected={i === at} aria-controls="cl-try-panel" tabIndex={i === at ? 0 : -1}
            className={i === at ? 'is-on' : undefined} onClick={() => pick(i)}>
            <Icon size={16} strokeWidth={2} aria-hidden="true" />{tr(job)}
          </button>
        ))}
      </div>

      <div className="cl-try-panel" role="tabpanel" id="cl-try-panel" aria-labelledby={`cl-try-tab-${at}`}>
        <div className="cl-try-side">
          <p className="cl-try-label">{tr('ตัวอย่างประโยค')}</p>
          <p className="cl-try-say">“{tr(scene.say)}”</p>
          <ul className="cl-try-points">
            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" />{tr('พิมพ์แบบที่พูดกับคน ไม่ต้องจำคำสั่ง')}</li>
            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" />{tr('ข้อมูลไม่ครบ เลขาถามกลับทีละข้อ')}</li>
            <li><Check size={16} strokeWidth={2.6} aria-hidden="true" />{tr('ยังไม่บันทึกจนกว่าคุณกดยืนยัน')}</li>
          </ul>
          <p className="cl-try-small">{tr('ใช้ได้ทั้งใน LINE และในแอป · คุยกับเลขาเป็นฟีเจอร์ของ Pro · เลขาอาจเข้าใจผิดได้ ตรวจการ์ดก่อนยืนยันทุกครั้ง')}</p>
        </div>

        <figure className="cl-try-chat">
          <p className="sr-only">{tr(scene.summary)}</p>
          <div className="cl-try-window" aria-hidden="true">
            <div className="cl-try-bar"><span className="cl-try-avatar"><img src="/kv/symbol.svg" alt="" /></span><b>{tr('เลขากระรอก')}</b></div>
            <div className="cl-try-body" key={round}>
              <div className="cl-try-me"><p>{tr(scene.say)}</p><small className="gl-num">09:41</small></div>
              <div className="cl-try-dots"><span className="cl-try-avatar"><img src="/kv/symbol.svg" alt="" /></span><span className="cl-try-typing"><i /><i /><i /></span></div>
              <div className="cl-try-bot">
                <span className="cl-try-avatar"><img src="/kv/symbol.svg" alt="" /></span>
                <div className={`cl-try-card is-${scene.kind}`}>
                  <div className="cl-try-band"><b>{tr(scene.title)}</b>{scene.kind !== 'answer' && <span>{tr('รอยืนยัน')}</span>}</div>
                  <dl>
                    {scene.rows.map(([label, value]) => <div key={label}><dt>{tr(label)}</dt><dd>{tr(value)}</dd></div>)}
                    {scene.total && <div className="is-total"><dt>{tr(scene.total[0])}</dt><dd className="gl-num">{tr(scene.total[1])}</dd></div>}
                  </dl>
                  {scene.note && <p className="cl-try-note">{tr(scene.note)}</p>}
                  <div className="cl-try-buttons"><span className="is-yes">{tr(yes)}</span><span>{tr(no)}</span></div>
                </div>
              </div>
            </div>
          </div>
          <figcaption>{tr('ตัวอย่างการใช้งาน ใช้ข้อมูลตัวอย่าง')}</figcaption>
        </figure>
      </div>
    </section>
  );
}

// "ข้อมูลของคุณปลอดภัย": three protections that are true today (consent system, the privacy mask, account deletion), the
// protections said first (owner, 2026-11-05), and the way to the full policy.
const SAFE: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: ShieldCheck, title: 'ขอความยินยอมก่อนเสมอ', text: 'เป็นไปตาม PDPA ดูและถอนความยินยอมได้เองในหน้าตั้งค่า' },
  { icon: LockKeyhole, title: 'ปิดบังข้อมูลส่วนตัวก่อนให้เลขาอ่าน', text: 'อีเมล เบอร์โทร และเลขบัญชีในไฟล์ตารางและไฟล์ข้อความถูกปิดไว้ก่อนส่ง ส่วนรูปและ PDF จะแจ้งให้ทราบก่อนทุกครั้ง' },
  { icon: Trash2, title: 'ลบบัญชีและข้อมูลได้เอง', text: 'เลิกใช้เมื่อไหร่ ลบได้จากหน้าตั้งค่า ยืนยันด้วยรหัสทางอีเมล' },
];

export function SafeData() {
  return (
    <section className="cl-safe" aria-labelledby="cl-safe-title">
      <div className="cl-safe-in">
        <div className="cl-safe-head">
          <h2 id="cl-safe-title">{tr('ข้อมูลของคุณปลอดภัย')}</h2>
          <a href="/privacy">{tr('อ่านนโยบายความเป็นส่วนตัว')}</a>
        </div>
        <ul>{SAFE.map(({ icon: Icon, title, text }) => (
          <li key={title}><span className="cl-safe-icon" aria-hidden="true"><Icon size={20} /></span><h3>{tr(title)}</h3><p>{tr(text)}</p></li>
        ))}</ul>
      </div>
    </section>
  );
}
