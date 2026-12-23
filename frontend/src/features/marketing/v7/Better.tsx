import React from 'react';
import { tr, trc, T } from '../../../i18n/tr';
import { gsap, ON_PHONES, ON_WIDE, useGSAP } from './motion';

// How it is better (owner, 2026-12-23: "เราต้องเล่ามาว่าเว็บไซต์ของเรา ... มันดียังไง"): three things as they were and as they are with
// เลขากระรอก, in words only and large. Each is shown in the day beside this part, so no picture is told twice here. Each side is written
// in the pieces it may break at, so a line never ends in the middle of a thought.
const ROWS: { was: string[]; now: string[] }[] = [
  { was: [T('จดงานไว้ในโน้ต'), T('ในแชต ในหัว')], now: [T('พิมพ์บอกครั้งเดียว'), T('งานอยู่ครบในตารางงาน')] },
  { was: [T('ลูกค้าทักมา'), T('ถึงนึกได้ว่าต้องส่งวันนี้')], now: [T('ถึงเวลาส่ง'), T('เลขาเตือนก่อน')] },
  { was: [T('สิ้นเดือน'), T('ถึงรู้ว่าเงินไม่พอ')], now: [T('เห็นทั้งเดือน'), T('เงินเข้าเท่าไร จ่ายไปเท่าไร')] },
];
const pieces = (parts: string[]) => parts.map((part, n) => <React.Fragment key={part}>{n > 0 && <><wbr /> </>}<span className="gl-nw">{tr(part)}</span></React.Fragment>);

export function Better() {
  const list = React.useRef<HTMLUListElement>(null);
  // The new way comes in beside the old one as the row comes up the screen; it follows the finger and no word fades (motion.ts).
  useGSAP(() => {
    const rows = list.current;
    if (!rows) return;
    const mm = gsap.matchMedia();
    mm.add(ON_WIDE, () => {
      rows.querySelectorAll<HTMLElement>('.v8-now').forEach(now => gsap.fromTo(now, { x: -30 }, { x: 0, ease: 'none', scrollTrigger: { trigger: now, start: 'top bottom', end: 'top 76%', scrub: 0.4 } }));
    });
    mm.add(ON_PHONES, () => {
      rows.querySelectorAll<HTMLElement>('li').forEach(row => gsap.fromTo(row, { scale: 0.9 }, { scale: 1, ease: 'none', transformOrigin: '50% 0%', scrollTrigger: { trigger: row, start: 'top bottom', end: 'top 72%', scrub: 0.4 } }));
    });
    return () => mm.revert();
  });
  return (
    <section id="cl-better" className="v8-better" aria-labelledby="cl-better-title">
      <div className="cl-head">
        <h2 id="cl-better-title"><span className="gl-nw">{trc('better', 'มีเลขากระรอกแล้ว')}</span><wbr /> <span className="gl-nw cl-grad">{trc('better', 'ดีกว่าจดเองยังไง')}</span></h2>
      </div>
      <ul className="v8-rows" ref={list}>
        {ROWS.map(row => (
          <li key={row.was[0]}>
            <p className="v8-was"><small>{tr('จดเอง')}</small><span>{pieces(row.was)}</span></p>
            <p className="v8-now"><small>{tr('มีเลขากระรอก')}</small><span>{pieces(row.now)}</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
