// Said once only (owner, 2026-12-08: cut what was already told): the chat shows each topic, the plan cards compare the
// plans, so the stage has no extra cards under it and the questions do not repeat the plans.
// The landing, design 2 "แชตกลางเวที" (owner, 2026-12-08, picked from five on the design canvas): one LINE chat window
// in the middle of a CI stage, the four things เลขากระรอก does (ออก จด เตือน ตุน) as buttons around it that change what
// the chat shows, then the plans (the app's plan cards, PlanCards.tsx), questions and help. The menu's ฟีเจอร์ ราคา คำถาม
// ช่วยเหลือ jump to those parts. Phones get their own layout (chat.css, below 900px): the four buttons in a 2×2 grid
// over the chat, the cards one under another.
import React from 'react';
import { BookOpen, Bug, ChevronDown, ChevronRight, CircleHelp, Instagram, Mail, Music2 } from 'lucide-react';
import { BrandLockup } from '../../../components/brand/BrandLogo';
import { LineLogo } from '../../../components/ui/LineLogo';
import { openCookieSettings } from '../../../services/cookieConsent';
import { tr, trc, T } from '../../../i18n/tr';
import { HelpForm } from '../v5/HelpForm';
import { BRAND_LINKS } from '../v5/brandLinks';
import type { PublicFeedbackKind } from '../../../../../shared/feedbackPublic';
import { LineChatWindow, type ChatScene } from './LineChatWindow';
import { PlanCards } from './PlanCards';
import './chatStage.css';

const LOGIN = '/login';
/** กระรอก's LINE account (the same link as Settings › LINE). */
const LINE_ADD = 'https://line.me/R/ti/p/@859mlugf';

type Topic = { id: ChatScene; word: string; pic: string; title: string; note: string };
const TOPICS: Topic[] = [
  { id: 'quote', word: T('ออก'), pic: '/line/mascot-v6-document.png', title: T('เอกสารครบชุด ได้เป็นรูปในแชต'),
    note: T('การออกเอกสารต่อกันจากงานเดียว (ใบเสนอราคา → ใบแจ้งหนี้ → ใบเสร็จ) ทำในแอป') },
  { id: 'slip', word: T('จด'), pic: '/line/mascot-v6-working.png', title: T('บันทึกรายรับรายจ่าย โดยไม่ต้องเปิดตาราง'),
    note: T('สลิปที่อ่านไม่ชัด หรือข้อมูลไม่พอ เลขาจะถามก่อนบันทึก และแก้ไขได้เสมอในแอป') },
  { id: 'remind', word: T('เตือน'), pic: '/line/mascot-v6-reminder.png', title: T('ไม่พลาดเงินที่ถึงกำหนด'),
    note: T('การแจ้งเตือน 08:00 ใช้ได้ในแพ็กเกจ Plus และ Pro') },
  { id: 'month', word: T('ตุน'), pic: '/line/mascot-v6-saving.png', title: T('รู้กำไร แล้วเก็บเข้าเป้า'),
    note: T('การ์ดสรุปต้นเดือนพร้อมแบ่งเข้าเป้าหมายสำหรับแพ็กเกจ Pro') },
];

const FAQ: [string, string][] = [
  [T('กระรอกตุนเงินเหมาะกับใคร'), T('ฟรีแลนซ์ ครีเอเตอร์ ติวเตอร์ ช่างภาพ ร้านค้าออนไลน์ และคนที่รับงานจากหลายลูกค้า แล้วอยากรู้ว่าเงินก้อนไหนเข้าแล้ว ก้อนไหนยังรอ')],
  [T('เริ่มใช้ฟรีได้ไหม'), T('ได้ เพิ่มเพื่อนกระรอกใน LINE แล้วสมัครในแชตได้เลย ไม่ต้องใช้บัตร แพ็กเกจ Free ใช้ได้ตลอดไป')],
  [T('ราคารวมค่าธรรมเนียมแล้วหรือยัง'), T('ราคาที่แสดงยังไม่รวมค่าธรรมเนียมชำระเงิน ยอดที่ต้องจ่ายจริงแสดงให้เห็นก่อนกดจ่ายทุกครั้ง')],
  [T('ยกเลิกได้ไหม'), T('ได้ทุกเมื่อจากหน้าแพ็กเกจ ใช้ต่อได้จนถึงสิ้นรอบที่จ่ายไว้แล้ว')],
];

const NAV: [string, string][] = [[T('ฟีเจอร์'), 'features'], [T('ราคา'), 'pricing'], [T('คำถาม'), 'faq'], [T('ช่วยเหลือ'), 'help']];

function jump(id: string, event: React.MouseEvent) {
  const target = document.getElementById(id);
  if (!target) return;
  event.preventDefault();
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  history.replaceState(null, '', `#${id}`);
}

function LineButton({ big = false, light = false }: { big?: boolean; light?: boolean }) {
  return (
    <a className={`cs6-line${big ? ' is-big' : ''}${light ? ' is-light' : ''}`} href={LINE_ADD} target="_blank" rel="noopener noreferrer">
      <LineLogo className="cs6-line-logo" />{tr('สมัครฟรีผ่าน LINE')}
    </a>
  );
}

function TopicButton({ topic, on, onPick }: { topic: Topic; on: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`cs6-topic${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onPick}>
      <img src={topic.pic} alt="" aria-hidden="true" width={54} height={54} />
      <span className="cs6-topic-text"><span className="cs6-topic-word">{trc('stage', topic.word)}</span><span className="cs6-topic-title">{tr(topic.title)}</span></span>
    </button>
  );
}

/** The chat stage alone, for the landing the owner keeps (v5/CleanLanding.tsx, owner 2026-12-08: the old pages stay).
 * Owner, 2026-12-08: ออก จด เตือน ตุน in one column on the left, the chat on the right, and plainly something to press:
 * each button says กดดู, and the stage moves on by itself every few seconds (a bar fills on the one showing) until the
 * visitor presses one. */
const ADVANCE_MS = 9000;
export function ChatStage() {
  const [scene, setScene] = React.useState<ChatScene>('quote');
  const [held, setHeld] = React.useState(false);
  const [seen, setSeen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  React.useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(entries => setSeen(entries.some(entry => entry.isIntersecting)), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  React.useEffect(() => {
    if (held || still || !seen) return;
    const timer = window.setTimeout(() => {
      const at = TOPICS.findIndex(item => item.id === scene);
      setScene(TOPICS[(at + 1) % TOPICS.length].id);
    }, ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [scene, held, still, seen]);
  const running = !held && !still && seen;
  return (
    <div className="cs6 cs6-inline cs6-split" ref={box}>
      <div className="cs6-stage-wrap">
        <div className="cs6-stage">
          <div className="cs6-side is-list">
            {/* owner, 2026-12-08: big logos inside the orange frame, few words (an Apple-like page): LINE, Google Sheets, and the
                old Excel file brought in */}
            <ul className="cs6-links">
              <li><a href={LINE_ADD} target="_blank" rel="noopener noreferrer"><LineLogo size={84} /><span>{tr('เชื่อม LINE')}</span></a></li>
              <li><span className="cs6-app"><img src="/brand/partners/google-sheets.png" alt="" width={56} height={56} /></span><span>{tr('เชื่อม Google Sheets')}</span></li>
              <li><span className="cs6-app"><img src="/brand/partners/excel.png" alt="" width={56} height={56} /></span><span>{tr('ย้ายไฟล์ Excel เดิม')}</span></li>
            </ul>
            {TOPICS.map(item => (
              <button key={item.id} type="button" className={`cs6-topic${item.id === scene ? ' is-on' : ''}`} aria-pressed={item.id === scene}
                onClick={() => { setHeld(true); setScene(item.id); }}>
                <img src={item.pic} alt="" aria-hidden="true" width={54} height={54} />
                <span className="cs6-topic-text"><span className="cs6-topic-word">{trc('stage', item.word)}</span><span className="cs6-topic-title">{tr(item.title)}</span></span>
                <span className="cs6-topic-go" aria-hidden="true"><ChevronRight size={18} strokeWidth={2.6} /></span>
                {item.id === scene && running ? <span className="cs6-topic-bar" key={scene} style={{ animationDuration: `${ADVANCE_MS}ms` }} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
          <div className="cs6-chat"><LineChatWindow key={scene} scene={scene} /></div>
        </div>
      </div>
    </div>
  );
}

/** The plan cards with their examples, for the same landing's price section. */
export function Plans({ loginHref }: { loginHref: string }) {
  return <div className="cs6 cs6-inline"><PlanCards loginHref={loginHref} lineHref={LINE_ADD} /></div>;
}

export default function ChatStageLanding() {
  const [scene, setScene] = React.useState<ChatScene>('quote');
  const [help, setHelp] = React.useState<PublicFeedbackKind | null>(null);
  const topic = TOPICS.find(item => item.id === scene)!;
  const pick = (id: ChatScene) => () => setScene(id);
  return (
    <div className="cs6">
      <header className="cs6-bar">
        <div className="cs6-bar-in">
          <a href="/" className="cs6-brand" aria-label={tr('กระรอกตุนเงิน หน้าแรก')}><BrandLockup size={28} /></a>
          <nav className="cs6-nav" aria-label={tr('เมนูหลัก')}>
            {NAV.map(([label, id]) => <a key={id} href={`#${id}`} onClick={event => jump(id, event)}>{tr(label)}</a>)}
          </nav>
          <span className="cs6-bar-end">
            <a className="cs6-login" href={LOGIN}>{tr('เข้าสู่ระบบ')}</a>
            <a className="cs6-add" href={LINE_ADD} target="_blank" rel="noopener noreferrer"><LineLogo className="cs6-line-logo" />{tr('เพิ่มเพื่อน')}</a>
          </span>
        </div>
      </header>

      <main id="main-content">
        <section className="cs6-hero" aria-labelledby="cs6-title">
          <h1 id="cs6-title">{tr('เรื่องเงินของงาน')} <span className="cs6-nw">{tr('จบในแชต LINE')}</span></h1>
          <p>{tr('กดดูว่ากระรอกทำอะไรให้ได้บ้าง แต่ละเรื่องคือข้อความจริงที่คุณจะได้ในแชต')}</p>
          <LineButton big />
          <a className="cs6-web" href={LOGIN}>{tr('หรือเข้าใช้บนเว็บ')}</a>
        </section>

        <section id="features" className="cs6-stage-wrap" aria-label={tr('สิ่งที่กระรอกทำให้')}>
          <div className="cs6-stage">
            <div className="cs6-side is-left">{TOPICS.slice(0, 2).map(item => <TopicButton key={item.id} topic={item} on={item.id === scene} onPick={pick(item.id)} />)}</div>
            <div className="cs6-chat"><LineChatWindow scene={scene} /></div>
            <div className="cs6-side is-right">{TOPICS.slice(2).map(item => <TopicButton key={item.id} topic={item} on={item.id === scene} onPick={pick(item.id)} />)}</div>
          </div>
          <p className="cs6-note">{tr(topic.note)}</p>
        </section>

        <section id="pricing" className="cs6-pricing" aria-labelledby="cs6-pricing-title">
          <h2 id="cs6-pricing-title">{tr('เริ่มฟรี แล้วค่อยเพิ่มเมื่องานเยอะขึ้น')}</h2>
          <p className="cs6-lead">{tr('จ่ายล่วงหน้า 3 เดือนหรือ 1 ปี ได้ราคาถูกลง')}</p>
          <PlanCards loginHref={LOGIN} lineHref={LINE_ADD} />
        </section>

        <section id="faq" className="cs6-faq" aria-labelledby="cs6-faq-title">
          <div><h2 id="cs6-faq-title">{tr('คำถามที่พบบ่อย')}</h2><p className="cs6-lead">{tr('สิ่งที่ควรรู้ก่อนเริ่มใช้')}</p></div>
          <div className="cs6-faq-list">
            {FAQ.map(([q, a]) => (
              <details key={q}><summary>{tr(q)}<ChevronDown size={18} strokeWidth={2.4} aria-hidden="true" /></summary><p>{tr(a)}</p></details>
            ))}
          </div>
        </section>

        <section className="cs6-close" aria-labelledby="cs6-close-title">
          <img src="/line/mascot-v6-guide.png" alt="" aria-hidden="true" width={120} height={120} />
          <div><h2 id="cs6-close-title">{tr('เพิ่มเพื่อนกระรอก แล้วพิมพ์งานแรกได้เลย')}</h2><p>{tr('สมัครในแชต LINE ไม่ต้องโหลดแอป ไม่ต้องใส่บัตร')}</p></div>
          <LineButton />
        </section>
      </main>

      <footer id="help" className="cs6-foot">
        <div className="cs6-foot-grid">
          <div><BrandLockup size={28} /><p>{tr('เลขาเรื่องเงินของงาน ในแชต LINE')}</p></div>
          <div>
            <h2>{tr('เมนู')}</h2>
            <ul>{NAV.slice(0, 3).map(([label, id]) => <li key={id}><a href={`#${id}`} onClick={event => jump(id, event)}>{tr(label)}</a></li>)}</ul>
          </div>
          <div>
            <h2>{tr('ช่วยเหลือ')}</h2>
            <ul>
              <li><button type="button" onClick={() => setHelp('bug')}><Bug size={16} aria-hidden="true" />{tr('แจ้งปัญหา / เสนอไอเดีย')}</button></li>
              <li><button type="button" onClick={() => setHelp('general')}><CircleHelp size={16} aria-hidden="true" />{tr('ส่งความคิดเห็นทั่วไป')}</button></li>
              <li><a href="/guides"><BookOpen size={16} aria-hidden="true" />{tr('ความรู้เรื่องงานและเงิน')}</a></li>
            </ul>
          </div>
          <div>
            <h2>{tr('ติดตามและติดต่อ')}</h2>
            <ul>
              <li><a href={`mailto:${BRAND_LINKS.email}`}><Mail size={16} aria-hidden="true" />{tr('อีเมลหาเรา')}</a></li>
              <li>{BRAND_LINKS.instagram ? <a href={BRAND_LINKS.instagram} target="_blank" rel="noopener noreferrer"><Instagram size={16} aria-hidden="true" />Instagram</a> : <span><Instagram size={16} aria-hidden="true" />{tr('Instagram · เร็ว ๆ นี้')}</span>}</li>
              <li>{BRAND_LINKS.tiktok ? <a href={BRAND_LINKS.tiktok} target="_blank" rel="noopener noreferrer"><Music2 size={16} aria-hidden="true" />TikTok</a> : <span><Music2 size={16} aria-hidden="true" />{tr('TikTok · เร็ว ๆ นี้')}</span>}</li>
            </ul>
          </div>
        </div>
        <div className="cs6-legal">
          <span><a href="/privacy">{tr('นโยบายความเป็นส่วนตัว')}</a><a href="/terms">{tr('ข้อตกลงการใช้งาน')}</a><button type="button" onClick={openCookieSettings}>{tr('ตั้งค่าคุกกี้')}</button></span>
          <span>{tr('© 2569 กระรอกตุนเงิน')}</span>
        </div>
      </footer>
      {help && <HelpForm kind={help} onClose={() => setHelp(null)} />}
    </div>
  );
}
