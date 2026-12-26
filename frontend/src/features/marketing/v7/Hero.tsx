import { Check } from 'lucide-react';
import { LineLogo } from '../../../components/ui/LineLogo';
import { GmailLogo } from '../../../components/ui/GmailLogo';
import { tr } from '../../../i18n/tr';
import { LineChatWindow } from '../v6/LineChatWindow';
import { useMedia } from '../v6/useMedia';
import { AppScreen, PhoneScreen, Shot } from './Frames';
import { LiveSquirrel } from './LiveSquirrel';

// The first screen's picture. Owner, 2026-12-23: "บนเว็บไซต์อยากจะขายให้ ... คนใช้ในคอม คนที่ใช้ในมือถือจะขายให้คนใช้ในไลน์", so the picture
// is the visitor's own device. Computers and iPads: ตารางงาน's board in a computer window, the app's squirrel on its top edge, and the
// LINE chat that made the job on a small phone at its corner. Phones: that chat on a phone, the squirrel beside it and two cards about
// the same job. The job is the story's (scripts/landing/plannerData.ts, STORY; the chat is the server's real card, v6/lineSamples.json).
export function HeroCast() {
  const wide = useMedia('(min-width: 744px)');
  const chat = (
    <PhoneScreen className="v7-hero-phone" time="09:15" tone="chat"><div className="v7-chat cs6-inline"><LineChatWindow thread="storyTake" /></div></PhoneScreen>
  );
  if (wide) {
    return (
      <div className="v7-cast is-desk">
        <div className="v8-hero-desk">
          <LiveSquirrel pose="wave" enter="jump" className="v7-hero-sq" />
          <AppScreen className="v8-hero-window"><Shot name="board" alt={tr('หน้าตารางงานแบบบอร์ดของแอปบนคอม แต่ละงานอยู่ในช่องตามขั้นตอน')} eager /></AppScreen>
        </div>
        {chat}
      </div>
    );
  }
  return (
    <div className="v7-cast">
      <div className="v7-cast-side" aria-hidden="true">
        <span className="v7-card is-new"><i><Check size={17} strokeWidth={3} /></i><span><b>{tr('เพิ่มงานใหม่บนบอร์ดแล้ว')}</b><small>{tr('ตัดคลิปโปรโมต · ร้านกาแฟดี')}</small></span></span>
        <span className="v7-card is-line"><LineLogo size={34} /><span><b>{tr('ถึงกำหนดส่งงาน')}</b><small>{tr('เลขาแจ้งเตือนใน LINE')}</small></span></span>
        <LiveSquirrel pose="wave" enter="jump" className="v7-hero-sq" />
      </div>
      {chat}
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
