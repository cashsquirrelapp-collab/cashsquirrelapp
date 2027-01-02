import React from 'react';
import { tr, trc, T } from '../../../i18n/tr';
import { LineChatWindow, type ChatThread } from '../v6/LineChatWindow';
import { useMedia } from '../v6/useMedia';
import { AppScreen, PhoneScreen, Shot } from './Frames';
import { keep } from './keep';
import { gsap, MOTION, useGSAP } from './motion';

// Why connect LINE (owner, 2026-12-23: "ตัวไลน์ ทำไมต้องให้คนเชื่อม แล้วมันดียังไง เพราะเราสามารถใช้งานบนเว็บไซต์ได้แล้วก็บนไลน์ได้"). Three reasons,
// each with the chat the server really sends (v6/lineSamples.json) and the page of the app where it ends up, every one a thing Free gets. Computers and iPads see the two
// screens together, the same data on both: the app in a computer window behind, the LINE chat on a phone in front. Phones see the phone.
// The words are the visitor's own device: a computer is sold the web with LINE beside it, a phone is sold LINE.
const REASONS: { id: string; title: string; line: string; thread: ChatThread; time: string; pc: string; alt: string }[] = [
  { id: 'say', title: T('แจ้งรายการ เลขาบันทึกให้'), line: T('บันทึกรายรับ รายจ่าย และงานใหม่ผ่านแชต โดยไม่ต้องเปิดแอป'), thread: 'chat', time: '12:40', pc: 'report', alt: T('หน้ารายงานของแอปบนคอม รายรับ รายจ่าย และยอดคงเหลือของเดือน') },
  { id: 'remind', title: T('แจ้งเตือนตามกำหนดใน LINE'), line: T('แจ้งเตือนกำหนดส่งงานและนัดหมายในแชตที่ใช้เป็นประจำ'), thread: 'alarmJobFree', time: '16:30', pc: 'calendar', alt: T('หน้าตารางงานแบบปฏิทินของแอปบนคอม') },
  { id: 'slip', title: T('ส่งภาพสลิป เลขาอ่านให้'), line: T('ส่งภาพสลิปหรือใบเสร็จในแชต เลขาอ่านยอดเงินและบันทึกให้'), thread: 'slip', time: '19:05', pc: 'report', alt: T('หน้ารายงานของแอปบนคอม รายรับ รายจ่าย และยอดคงเหลือของเดือน') },
];

export function LineWhy({ start }: { start: React.ReactNode }) {
  const wide = useMedia('(min-width: 744px)');
  const [at, setAt] = React.useState(0);
  const now = REASONS[at];
  const screens = React.useRef<HTMLDivElement>(null);
  // The two screens come up as the part comes up the screen, the phone after the computer; they follow the finger (motion.ts).
  useGSAP(() => {
    const box = screens.current;
    if (!box) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      [...box.children].forEach((screen, n) => gsap.fromTo(screen, { y: 70 + n * 60 }, { y: 0, ease: 'none', scrollTrigger: { trigger: box, start: 'top 96%', end: 'top 46%', scrub: 0.5 } }));
    });
    return () => mm.revert();
  }, { dependencies: [wide], revertOnUpdate: true });
  return (
    <section id="cl-line" className="v8-line" aria-labelledby="cl-line-title">
      <div className="v8-line-words">
        <span className="cl-eyebrow">{tr('ทำไมต้องเชื่อม LINE')}</span>
        {wide
          ? <h2 id="cl-line-title"><span className="gl-nw">{trc('line', 'บริหารงานบนเว็บไซต์')}</span><wbr /> <span className="gl-nw cl-grad">{trc('line', 'บันทึกงานผ่าน LINE')}</span></h2>
          : <h2 id="cl-line-title"><span className="gl-nw">{trc('line', 'ใช้งานผ่าน LINE')}</span><wbr /> <span className="gl-nw cl-grad">{trc('line', 'ที่คุณใช้ทุกวัน')}</span></h2>}
        <p>{keep(tr(wide ? 'ข้อมูลเชื่อมโยงกันทุกอุปกรณ์ บันทึกผ่าน LINE ได้ทุกที่ และตรวจสอบบนคอมพิวเตอร์ได้ครบถ้วน' : 'ไม่ต้องติดตั้งแอปเพิ่ม ข้อมูลตรงกับบนเว็บไซต์ และเปิดกระดานคัมบังบนคอมพิวเตอร์ได้'))}</p>
        <div className="v8-reasons" role="group" aria-label={tr('สิ่งที่ได้เมื่อเชื่อม LINE')}>
          {REASONS.map((reason, n) => (
            <button key={reason.id} type="button" aria-pressed={n === at} onClick={() => setAt(n)}><b>{keep(tr(reason.title))}</b><span>{keep(tr(reason.line))}</span></button>
          ))}
        </div>
        {/* Said before anyone adds LINE (owner, 2027-01-02: "บอกบนเว็บให้ชัดก่อนจ่ายด้วย"). */}
        <small className="v7-scene-plan">{keep(tr('LINE เป็นฟังก์ชันแยก อยู่ในแพ็กเกจ Pro สมาชิกใหม่ใช้ได้ฟรี 7 วัน'))}</small>
        <div className="v8-line-cta">{start}</div>
      </div>
      <div className="v8-line-screens" ref={screens}>
        {wide && <AppScreen className="v8-line-window"><Shot name={now.pc} alt={tr(now.alt)} /></AppScreen>}
        <PhoneScreen className="v8-line-phone" time={now.time} tone="chat"><div className="v7-chat cs6-inline"><LineChatWindow key={now.id} thread={now.thread} /></div></PhoneScreen>
      </div>
    </section>
  );
}
