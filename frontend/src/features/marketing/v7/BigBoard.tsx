import React from 'react';
import { tr, trc } from '../../../i18n/tr';
import { AppScreen, Shot } from './Frames';
import { WorksWith } from './Hero';
import { keep } from './keep';
import { LiveSquirrel } from './LiveSquirrel';
import { gsap, MOTION, useGSAP } from './motion';
import { VIEWS, type View } from './views';

const DressStage = React.lazy(() => import('./DressStage'));

// The computer, once, after the day on the phone (owner, 2026-12-22: "Bring in the computer only near the end, as the place to open the
// big board"): the same jobs in ตารางงาน's four views, whole pictures of the app. Phones see the same window, whole. It stands up as the
// page scrolls, like a laptop's lid opening, while เลขากระรอก walks along its top edge.
export function BigBoard() {
  const [view, setView] = React.useState<View>('board');
  const now = VIEWS.find(item => item.id === view)!;
  const desk = React.useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const lid = desk.current?.querySelector('.v7-desk-in');
    if (!lid) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      gsap.fromTo(lid, { rotationX: 38, scale: 0.8, transformPerspective: 1100 }, { rotationX: 0, scale: 1, ease: 'none', transformOrigin: '50% 100%', scrollTrigger: { trigger: desk.current, start: 'top 96%', end: 'top 42%', scrub: 0.5 } });
    });
    return () => mm.revert();
  });
  return (
    <section id="cl-planner" className="v7-planner" aria-labelledby="cl-planner-title">
      <div className="cl-head">
        <h2 id="cl-planner-title"><span className="gl-nw">{trc('planner', 'บริหารทุกงานในที่เดียว')}</span><br /><span className="gl-nw cl-grad">{trc('planner', 'ด้วยกระดานคัมบัง')}</span></h2>
        <p>{keep(tr('ติดตามงานได้ 4 มุมมอง ข้อมูลตรงกันทุกอุปกรณ์ ใช้ได้ทุกแพ็กเกจ'))}</p>
      </div>
      <div className="v7-views">
        <div className="v7-tabs" role="group" aria-label={tr('มุมมองของตารางงาน')}>
          {VIEWS.map(({ id, name, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={id === view} onClick={() => setView(id)}><Icon size={18} strokeWidth={2.2} aria-hidden="true" />{tr(name)}</button>
          ))}
        </div>
        <div className="v7-desk" ref={desk}>
          <div className="v7-desk-in">
          <LiveSquirrel pose="wave" enter="walk" className="v7-desk-sq" />
          <AppScreen className="v7-stack">{VIEWS.map(item => <Shot key={item.id} name={item.pc} className={item.id === view ? 'is-on' : undefined} alt={tr('หน้าตารางงานแบบ{0}บนคอม', tr(item.name))} />)}</AppScreen>
          </div>
        </div>
        <p className="v7-views-line" aria-live="polite">{keep(tr(now.line))}</p>
      </div>
      <div className="v7-dress">
        <h3>{keep(tr('ปรับแต่งบอร์ดในแบบของคุณ'))}</h3>
        <p>{keep(tr('เลือกภาพปกหรือใช้ภาพของคุณ พร้อมบันทึกเป้าหมายไว้ข้างงาน'))}</p>
        <React.Suspense fallback={<div className="v7-dress-wait" aria-hidden="true" />}><DressStage /></React.Suspense>
      </div>
      <WorksWith />
    </section>
  );
}

/** A computer has seen the big board on the first screen (Hero.tsx), so after the templates it gets only the part about dressing one's own
    (owner, 2026-12-27, of the board shown again under the problems: "เอาพวกนี้ออกดีมั้ย เพราะมันซ้ำ"). */
export function DressBoard() {
  return (
    <section id="cl-dress" className="v7-planner" aria-labelledby="cl-dress-title">
      <div className="cl-head">
        <h2 id="cl-dress-title"><span className="gl-nw">{trc('dress', 'ปรับแต่งบอร์ด')}</span><br /><span className="gl-nw cl-grad">{trc('dress', 'ในแบบของคุณ')}</span></h2>
        <p>{keep(tr('เลือกภาพปกหรือใช้ภาพของคุณ พร้อมบันทึกเป้าหมายไว้ข้างงาน'))}</p>
      </div>
      <div className="v7-dress is-alone"><React.Suspense fallback={<div className="v7-dress-wait" aria-hidden="true" />}><DressStage /></React.Suspense></div>
      <WorksWith />
    </section>
  );
}
