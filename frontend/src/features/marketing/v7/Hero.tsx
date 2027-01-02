import { Banknote, Check } from 'lucide-react';
import { LineLogo } from '../../../components/ui/LineLogo';
import { GmailLogo } from '../../../components/ui/GmailLogo';
import { tr } from '../../../i18n/tr';
import { useMedia } from '../v6/useMedia';
import { AppScreen, PhoneScreen, Shot } from './Frames';
import { LiveSquirrel } from './LiveSquirrel';

// The first screen's picture: the board, on the computer and on the phone (owner, 2027-01-02: "หน้าขายให้ชูบอร์ดจัดการงานเป็นจุดขายหลัก
// อย่างเดียว เรื่องเงินเป็นตอนจบของเรื่อง"; until then phones showed the LINE chat). Computers and iPads: the board in a computer window, the
// app's squirrel on its top edge, the phone's board at its corner. Phones: the phone's board, the squirrel beside it and two cards about
// the story's job, moved on the board and then paid (scripts/landing/plannerData.ts, STORY).
export function HeroCast() {
  const wide = useMedia('(min-width: 744px)');
  const phone = <PhoneScreen className="v7-hero-phone" time="09:16" tone="board"><Shot name="phone-board" phone eager alt={tr('หน้าตารางงานแบบคัมบังบนมือถือ')} /></PhoneScreen>;
  if (wide) {
    return (
      <div className="v7-cast is-desk">
        <div className="v8-hero-desk">
          <LiveSquirrel pose="wave" enter="jump" className="v7-hero-sq" />
          <AppScreen className="v8-hero-window"><Shot name="board" alt={tr('หน้าตารางงานแบบบอร์ดของแอปบนคอม แต่ละงานอยู่ในช่องตามขั้นตอน')} eager /></AppScreen>
        </div>
        {phone}
      </div>
    );
  }
  return (
    <div className="v7-cast">
      <div className="v7-cast-side" aria-hidden="true">
        <span className="v7-card is-new"><i><Check size={17} strokeWidth={3} /></i><span><b>{tr('เพิ่มงานใหม่บนบอร์ดแล้ว')}</b><small>{tr('ตัดคลิปโปรโมต · ร้านกาแฟดี')}</small></span></span>
        <span className="v7-card is-line"><i><Banknote size={17} strokeWidth={2.4} /></i><span><b>{tr('ได้รับชำระเรียบร้อย')}</b><small>{tr('ตัดคลิปโปรโมต · {0}', '฿9,000')}</small></span></span>
        <LiveSquirrel pose="wave" enter="jump" className="v7-hero-sq" />
      </div>
      {phone}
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
