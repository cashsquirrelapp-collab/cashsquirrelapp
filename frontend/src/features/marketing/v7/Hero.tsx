import { Check } from 'lucide-react';
import { LineLogo } from '../../../components/ui/LineLogo';
import { GmailLogo } from '../../../components/ui/GmailLogo';
import { tr } from '../../../i18n/tr';
import React from 'react';
import { DropCard, PhoneScreen, Shot } from './Frames';
import { LiveSquirrel } from './LiveSquirrel';
import { gsap, MOTION, ScrollTrigger, useGSAP } from './motion';

// The first screen's picture (owner, 2026-12-22: "lead with job management. The Planner is the main thing the page sells, at the top" and
// "Krarok lives in LINE, so show it on a phone"): ตารางงาน's board on a phone, on every screen size, with เลขากระรอก large beside it
// and two cards about the same job, never over the board. The job is the story's (scripts/landing/plannerData.ts, STORY).
// Its motion: the phone comes up, the squirrel jumps, the cards pop out, and the job drops into the board once that part is on the screen.
export function HeroPhone() {
  const cast = React.useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const phone = cast.current?.querySelector<HTMLElement>('.v7-hero-phone'), place = phone?.querySelector<HTMLElement>('.v7-drop i');
    if (!phone || !place) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      ScrollTrigger.create({ trigger: place, start: 'top 88%', once: true, onEnter: () => phone.classList.add('is-live') });
      return () => phone.classList.remove('is-live');
    });
    return () => mm.revert();
  });
  return (
    <div className="v7-cast" ref={cast}>
      <div className="v7-cast-side" aria-hidden="true">
        <span className="v7-card is-new"><i><Check size={17} strokeWidth={3} /></i><span><b>{tr('งานใหม่ขึ้นบอร์ดแล้ว')}</b><small>{tr('ตัดคลิปโปรโมต · ร้านกาแฟดี')}</small></span></span>
        <span className="v7-card is-line"><LineLogo size={34} /><span><b>{tr('ถึงเวลาส่งงานแล้ว')}</b><small>{tr('เลขาเตือนใน LINE')}</small></span></span>
        <LiveSquirrel pose="wave" enter="jump" className="v7-hero-sq" />
      </div>
      <PhoneScreen className="v7-hero-phone" time="09:16" tone="board"><Shot name="phone-board" phone alt={tr('หน้าตารางงานแบบบอร์ดของแอปบนมือถือ แต่ละงานอยู่ในช่องตามขั้นตอน')} eager /><DropCard /></PhoneScreen>
    </div>
  );
}

/** What it works with, in one row (owner, 2026-12-22: the logos leave the hero). */
export function WorksWith() {
  return (
    <div className="v7-with" role="group" aria-label={tr('ใช้ร่วมกับ')}>
      <span className="v7-with-label">{tr('ใช้ร่วมกับ')}</span>
      <ul>
        <li><LineLogo size={34} />LINE</li>
        <li><img src="/brand/partners/google-sheets.png" alt="" width={34} height={34} loading="lazy" />Google Sheets</li>
        <li><img src="/brand/partners/excel.png" alt="" width={34} height={34} loading="lazy" />Excel</li>
        <li><GmailLogo size={34} bare />Gmail</li>
      </ul>
    </div>
  );
}
