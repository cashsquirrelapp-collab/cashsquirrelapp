import React from 'react';
import { tr, trc, T } from '../../../i18n/tr';
import { FlexMessage } from '../v6/LineFlex';
import samples from '../v6/lineSamples.json';
import { shot } from './Frames';
import { gsap, ON_PHONES, ON_WIDE, useGSAP } from './motion';

// How it is better (owner, 2026-12-23: "เราต้องเล่ามาว่าเว็บไซต์ของเรา ... มันดียังไง"): three things as they were and as they are with
// เลขากระรอก. Each side is written in the pieces it may break at, so a line never ends in the middle of a thought.
// Each side has its picture (owner, the same day, of the rows in words only: "หน้านี้ออกแบบด้วยภาพดีกว่านะ ... ยังไม่น่าดูพอ อาจจะต้องเสริมด้วย
// ภาพกราฟฟิกเข้าไป"). The old way is drawn: loose scraps in grey, askew, nothing of the app in them. The new way is the real thing, straight
// and in colour: the board and the report cut from the app's own pictures (scripts/landing/planner-shots.ts) and the reminder the server
// really sends at the time (storySend in v6/lineSamples.json). The job is the day's own: ร้านกาแฟดี, ตัดคลิปโปรโมต.
type Kind = 'jobs' | 'remind' | 'month';
const ROWS: { kind: Kind; was: string[]; now: string[] }[] = [
  { kind: 'jobs', was: [T('ข้อมูลงานกระจาย'), T('อยู่หลายที่')], now: [T('แจ้งเพียงครั้งเดียว'), T('งานครบในตารางงาน')] },
  { kind: 'remind', was: [T('ทราบกำหนดส่ง'), T('เมื่อลูกค้าสอบถาม')], now: [T('ถึงกำหนดส่งงาน'), T('เลขาแจ้งเตือนให้')] },
  { kind: 'month', was: [T('ทราบว่าเงินไม่พอ'), T('เมื่อถึงสิ้นเดือน')], now: [T('เห็นภาพรวมทั้งเดือน'), T('ทั้งรายรับและรายจ่าย')] },
];
const pieces = (parts: string[]) => parts.map((part, n) => <React.Fragment key={part}>{n > 0 && <><wbr /> </>}<span className="gl-nw">{tr(part)}</span></React.Fragment>);

/** The old way, drawn: a note, a chat and a thought; the client's message; the last day of the month and a balance nobody knows. */
function Old({ kind }: { kind: Kind }) {
  if (kind === 'jobs') return <span className="v8-old is-jobs" aria-hidden="true"><i className="v8-scrap is-note"><u /><u /><u /><u /></i><i className="v8-scrap is-chat"><u /><u /></i><i className="v8-scrap is-head">?</i></span>;
  if (kind === 'remind') return <span className="v8-old is-remind" aria-hidden="true"><i className="v8-who-said">{tr('ก')}</i><i className="v8-scrap is-said">{trc('better', 'งานได้ยังคะ')}</i><b>1</b></span>;
  return <span className="v8-old is-month" aria-hidden="true"><i className="v8-scrap is-leaf"><u>{trc('better', 'ธ.ค.')}</u><b>31</b></i><i className="v8-scrap is-left"><u>{trc('better', 'เงินคงเหลือ')}</u><b>฿ ?</b></i></span>;
}

const REMINDER = (samples.storySend as { message?: unknown }[])[0].message;
/** The new way, real: the board, the reminder as it arrives in LINE, the month's money in and out. */
function Now({ kind }: { kind: Kind }) {
  if (kind === 'remind') {
    return (
      <div className="v8-new is-remind">
        <img src="/landing-v6/profile.png" alt="" className="fx6-avatar" width={34} height={34} loading="lazy" decoding="async" />
        <div className="lf6-msg"><FlexMessage message={REMINDER as never} /></div>
      </div>
    );
  }
  const board = kind === 'jobs';
  return (
    <div className="v8-new">
      <img className="v8-shot" src={shot(board ? 'better-board' : 'better-month')} width={720} height={board ? 409 : 309} loading="lazy" decoding="async"
        alt={board ? tr('ตารางงานแบบบอร์ด งานเรียงอยู่ในช่องส่งงานแล้วและรับเงินแล้ว') : tr('หน้ารายงานของเดือน รายรับ รายจ่าย และยอดคงเหลือ')} />
    </div>
  );
}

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
        <h2 id="cl-better-title"><span className="gl-nw">{trc('better', 'เลขากระรอก')}</span><wbr /> <span className="gl-nw cl-grad">{trc('better', 'ต่างจากจดเองอย่างไร')}</span></h2>
      </div>
      <ul className="v8-rows" ref={list}>
        {ROWS.map(row => (
          <li key={row.kind}>
            <div className="v8-was"><p><small>{tr('จดบันทึกเอง')}</small><span>{pieces(row.was)}</span></p><Old kind={row.kind} /></div>
            <div className="v8-now"><p><small>{tr('ใช้เลขากระรอก')}</small><span>{pieces(row.now)}</span></p><Now kind={row.kind} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}
