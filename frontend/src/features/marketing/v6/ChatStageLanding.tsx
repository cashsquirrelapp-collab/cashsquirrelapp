// Said once only (owner, 2026-12-08: cut what was already told): the chat shows each topic, the plan cards compare the
// plans, so the stage has no extra cards under it and the questions do not repeat the plans.
// The landing, design 2 "แชตกลางเวที" (owner, 2026-12-08, picked from five on the design canvas): one LINE chat window
// in the middle of a CI stage, the four things เลขากระรอก does (ออก จด เตือน ตุน) as buttons around it that change what
// the chat shows, then the plans (the app's plan cards, PlanCards.tsx), questions and help. The menu's ฟีเจอร์ ราคา คำถาม
// ช่วยเหลือ jump to those parts. Phones get their own layout (chat.css, below 900px): the four buttons in a 2×2 grid
// over the chat, the cards one under another.
import React from 'react';
import { BookOpen, Bug, Check, ChevronDown, CircleHelp, Instagram, Mail, Music2 } from 'lucide-react';
import { BrandLockup } from '../../../components/brand/BrandLogo';
import { LineLogo } from '../../../components/ui/LineLogo';
import { openCookieSettings } from '../../../services/cookieConsent';
import { tr, trc, T } from '../../../i18n/tr';
import { HelpForm } from '../v5/HelpForm';
import { BRAND_LINKS } from '../v5/brandLinks';
import type { PublicFeedbackKind } from '../../../../../shared/feedbackPublic';
import { PLAN_LIMITS } from '../../../../../shared/plans';
import { LineChatWindow, type ChatScene, type ChatThread } from './LineChatWindow';
import { useMedia } from './useMedia';
import { PlanCards } from './PlanCards';
import './chatStage.css';

const LOGIN = '/login';
/** กระรอก's LINE account (the same link as Settings › LINE). */
const LINE_ADD = 'https://line.me/R/ti/p/@859mlugf';

// What each topic is, in words, under its button (owner, 2026-12-08: "เขียนเพิ่มเติม ... ว่าอันนี้คืออะไร"). The plan line
// comes from shared/plans.ts, so it never says more than a plan gives: the monthly summary is Plus's and Pro's, and its
// split into goals is Pro's (send-monthly-report.ts).
// The official mascot poses (the 1024 px pictures in public/line, about 540 KB each) shrunk to 162 px for the 54 px buttons:
// the same pictures, about 8 KB each, so the landing no longer downloads 2 MB of them first (2026-12-09).
type Topic = { id: ChatScene; word: string; pic: string; title: string; head: string; about: string; points: string[]; plan: () => string };
const L = PLAN_LIMITS;
// Owner, 2026-12-16: "จุดยืนเราก็คือเลขารับงานยันรับเงิน ... ผู้ช่วยที่ตั้งเตือน จด ตาม ออกเอกสาร คือครบจบ แล้วก็สาธิตวิธีการใช้เยอะๆ":
// six steps of one job, from taking it to getting paid, each a chat of the cards LINE really gets (lineSamples.json). The goals
// step (ตุน) left with the goals page (hidden since 2026-12-14). Everything เลขา does is for the person in their own chat:
// it reminds them, never the client (owner, 2026-12-12).
const TOPICS: Topic[] = [
  { id: 'take', word: T('รับงาน'), pic: '/landing-v6/mascot/working.webp', title: T('พิมพ์บอกงานบรรทัดเดียว เลขาจดให้ครบ'), head: T('ทีเดียว\nเลขาจดให้ครบ'),
    about: T('พิมพ์ชื่องาน ลูกค้า ยอดเงิน วันส่ง และวันเงินเข้า เลขาลงงานให้ แล้วตั้งเตือนวันส่งงานไว้เลย อยากเปลี่ยนเวลากดแก้ได้จากการ์ด'),
    points: [T('บันทึกงานพร้อมวันส่งและวันรับเงิน'), T('ตั้งเตือนวันส่งงานให้ทันที')],
    plan: () => tr('จดงานได้ไม่จำกัดทุกแพ็กเกจ') },
  { id: 'remind', word: T('เตือน'), pic: '/landing-v6/mascot/reminder.webp', title: T('นัดไหนก็ไม่ลืม'), head: T('ทุกนัด\nตรงเวลา'),
    about: T('พิมพ์บอกนัดประชุม วันส่งงาน หรือธุระส่วนตัว เลขาลงตารางงาน แล้วทักใน LINE เมื่อถึงเวลา'),
    points: [T('ลงตารางงานได้ไม่จำกัด'), T('เตือนก่อนนัดตามเวลาที่บอก')],
    plan: () => tr('เตือนตรงเวลา ฟรี {0} ครั้งต่อเดือน · Plus {1} ครั้ง · Pro ไม่จำกัด', L.free.timedRemindersPerMonth ?? 0, L.plus.timedRemindersPerMonth ?? 0) },
  { id: 'docs', word: T('ออก'), pic: '/landing-v6/mascot/document.webp', title: T('เอกสารครบชุด ได้ในแชต'), head: T('เอกสาร\nได้ในแชต'),
    about: T('พิมพ์ชื่อลูกค้า งาน และยอดเงิน เลขาเตรียมแบบร่างให้ตรวจ กดสร้างแล้วได้เอกสารในแชต ส่งต่อให้ลูกค้าได้ทันที'),
    points: [T('ใบเสนอราคา ใบแจ้งหนี้ และใบเสร็จ'), T('คิด VAT และหัก ณ ที่จ่ายให้')],
    plan: () => tr('ฟรี {0} ใบต่อเดือน · Plus และ Pro ไม่จำกัด', L.free.documentsPerMonth) },
  { id: 'note', word: T('จด'), pic: '/landing-v6/mascot/report.webp', title: T('ส่งรูปบิลทีเดียวหลายใบ'), head: T('รายจ่าย\nส่งรูปทีเดียวหลายใบ'),
    about: T('ส่งรูปใบเสร็จหรือสลิปหลายใบพร้อมกัน เลขาอ่านยอด แยกหมวด แล้วสรุปให้ในการ์ดใบเดียว หรือพิมพ์บอกสั้นๆ เช่น ค่ากาแฟ 60'),
    points: [T('อ่านยอดจากรูปสลิปและบิล'), T('หลายใบสรุปในการ์ดเดียว')],
    plan: () => tr('จดด้วยการพิมพ์ได้ไม่จำกัด · อ่านรูปบิลหรือสลิป ฟรี {0} ใบ · Plus {1} ใบต่อเดือน · Pro ไม่จำกัด', L.free.billReadsPerMonth ?? 0, L.plus.billReadsPerMonth ?? 0) },
  // Owner, 2026-12-16: the stage showed Plus's 08:00 card on a page that says สมัครฟรี; it opens on what Free does (a reminder
  // the person asks for on the money's day), with Plus and Pro's morning card one press away (PlanSwitch).
  { id: 'follow', word: T('ตาม'), pic: '/landing-v6/mascot/urgent.webp', title: T('ถึงวันเงินเข้า เลขาทักเตือน'), head: T('เงินทุกก้อน\nจนกว่าจะเข้า'),
    about: T('บอกเลขาว่าเงินก้อนไหนเข้าวันไหน ให้เตือนกี่โมง ถึงเวลาเลขาทักใน LINE เงินเข้าแล้วกดได้รับแล้วปุ่มเดียว บันทึกให้ทันที'),
    points: [T('ตั้งเตือนวันรับเงินในแชต'), T('เงินเข้าแล้วกดปุ่มเดียว บันทึกให้')],
    plan: () => tr('ฟรีตั้งเตือนได้ {0} ครั้งต่อเดือน · Plus และ Pro สรุปเงินที่ถึงกำหนดให้ทุกเช้า 8 โมง', L.free.timedRemindersPerMonth ?? 0) },
  { id: 'paid', word: T('รับเงิน'), pic: '/landing-v6/mascot/received.webp', title: T('เงินเข้าแล้ว งานปิดครบ'), head: T('แล้ว\nงานปิดครบ'),
    about: T('เงินเข้าแล้วพิมพ์บอกหรือส่งสลิปเข้ามา เลขาบันทึกยอดที่ได้จริงหลังหัก ณ ที่จ่าย ปิดงานเป็นจ่ายครบ และบอกยอดคงเหลือของเดือนนี้'),
    points: [T('บันทึกยอดหลังหัก ณ ที่จ่าย'), T('งานเปลี่ยนเป็นจ่ายครบให้เอง')],
    plan: () => tr('ใช้ได้ทุกแพ็กเกจ') },
];

const FAQ: [string, string][] = [
  [T('Krarok เหมาะกับใคร'), T('ฟรีแลนซ์ ครีเอเตอร์ ติวเตอร์ ช่างภาพ ร้านค้าออนไลน์ และคนที่รับงานจากหลายลูกค้า แล้วอยากรู้ว่าเงินก้อนไหนเข้าแล้ว ก้อนไหนยังรอ')],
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
      <img src={topic.pic} alt="" aria-hidden="true" width={54} height={54} decoding="async" />
      <span className="cs6-topic-text"><span className="cs6-topic-word">{trc('stage', topic.word)}</span><span className="cs6-topic-title">{tr(topic.title)}</span></span>
    </button>
  );
}

/** ตาม's chat by plan: what Free gets (a reminder the person sets), or Plus and Pro's 08:00 card. */
function PlanSwitch({ paid, onPick }: { paid: boolean; onPick: (paid: boolean) => void }) {
  return (
    <span className="cs6-plan-switch" role="radiogroup" aria-label={tr('ดูตัวอย่างตามแพ็กเกจ')}>
      <button type="button" role="radio" aria-checked={!paid} className={paid ? undefined : 'is-on'} onClick={() => onPick(false)}>Free</button>
      <button type="button" role="radio" aria-checked={paid} className={paid ? 'is-on' : undefined} onClick={() => onPick(true)}>{tr('Plus · Pro ทุกเช้า 8 โมง')}</button>
    </span>
  );
}
type PlanPick = { paid: boolean; pickPaid: (paid: boolean) => void };
const chatFor = (scene: ChatScene, paid: boolean): { scene?: ChatScene; thread?: ChatThread } =>
  scene === 'follow' ? { thread: paid ? 'follow' : 'followFree' } : { scene };

/** What one topic is: a few lines, what it covers and which plans have it. */
function TopicMore({ topic, plan }: { topic: Topic; plan: PlanPick }) {
  return (
    <>
      <p>{tr(topic.about)}</p>
      <ul>{topic.points.map(point => <li key={point}><Check size={15} strokeWidth={3} aria-hidden="true" />{tr(point)}</li>)}</ul>
      <span className="cs6-plan">{topic.plan()}</span>
      {topic.id === 'follow' && <PlanSwitch paid={plan.paid} onPick={plan.pickPaid} />}
    </>
  );
}

/** The chat stage alone, for the landing the owner keeps (v5/CleanLanding.tsx, owner 2026-12-08: the old pages stay).
 * Owner, 2026-12-08: ออก จด เตือน ตุน plainly something to press; the stage moves on by itself every few seconds (a bar
 * fills on the one showing) until the visitor presses one, and waits while the mouse is over it or it is off screen.
 * Computers and iPads, the owner's last round that day ("ทำแบบเหมือนเอกสารเก็บทั้งปี ... ตัวหนังสือขนาดพอๆกันเอาไว้ด้านซ้าย
 * แล้วก็พรีวิว ... เอาไว้ด้านขวาใหญ่ๆ"): laid out as the vault part below it, the words for the topic showing large on
 * the left, the chat large on the right with the four topics as pills under it. Phones keep the 2×2 buttons with the words
 * for the topic showing under them, then the chat. */
const ADVANCE_MS = 9000;
function useStage() {
  const [scene, setScene] = React.useState<ChatScene>('take');
  const [held, setHeld] = React.useState(false);
  const [seen, setSeen] = React.useState(false);
  const [hover, setHover] = React.useState(false);
  const [paid, setPaid] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  React.useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(entries => setSeen(entries.some(entry => entry.isIntersecting)), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const running = !held && !still && seen && !hover;
  React.useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      const at = TOPICS.findIndex(item => item.id === scene);
      setScene(TOPICS[(at + 1) % TOPICS.length].id);
    }, ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [scene, running]);
  React.useEffect(() => setPaid(false), [scene]);
  const pick = (id: ChatScene) => { setHeld(true); setScene(id); };
  const plan: PlanPick = { paid, pickPaid: next => { setHeld(true); setPaid(next); } };
  const hoverProps = {
    onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType === 'mouse') setHover(true); },
    onPointerLeave: () => setHover(false),
  };
  return { scene, pick, running, box, hoverProps, plan };
}

export function ChatStage() {
  const wide = useMedia('(min-width: 900px)');
  return wide ? <WideStage /> : <PhoneStage />;
}

/** A topic's headline: its word in CI colour, then the rest, each line kept whole (as the feature headings above it). */
function TopicHead({ topic }: { topic: Topic }) {
  const lines = tr(topic.head).split('\n');
  return (
    <h3 className="cs6v-title">
      {lines.map((line, at) => (
        <React.Fragment key={at}>{at > 0 && <br />}<span className="cs6v-nw">{at === 0 && <span className="cs6v-word cl-grad">{trc('stage', topic.word)}</span>}{line}</span></React.Fragment>
      ))}
    </h3>
  );
}

function WideStage() {
  const { scene, pick, running, box, hoverProps, plan } = useStage();
  return (
    <div className="cs6 cs6-inline cs6v" ref={box}>
      <div className="cs6v-grid" {...hoverProps}>
        {/* all four topics' words share one place, the one showing fades in, so the chat beside them never moves */}
        <div className="cs6v-side">
        <div className="cs6v-text">
          {TOPICS.map(item => {
            const on = item.id === scene;
            return (
              <div key={item.id} className={`cs6v-topic${on ? ' is-on' : ''}`} id={`cs6v-${item.id}`} aria-hidden={!on}>
                <span className="cs6v-tier">{item.plan()}</span>
                <TopicHead topic={item} />
                <p>{tr(item.about)}</p>
                <span className="cs6v-points">{item.points.map(point => <span key={point}><Check size={17} strokeWidth={2.8} aria-hidden="true" />{tr(point)}</span>)}</span>
                {item.id === 'follow' && <PlanSwitch paid={plan.paid} onPick={plan.pickPaid} />}
              </div>
            );
          })}
        </div>
          {/* what it is, in words (owner, 2026-12-08: "เชื่อม LINE ได้" read as an advert) */}
          <a className="cs6-line-mark cs6v-line" href={LINE_ADD} target="_blank" rel="noopener noreferrer">
            <LineLogo size={52} />
            <span className="cs6-line-mark-text"><b>{tr('เลขากระรอกใน LINE')}</b><small>{tr('ไม่ต้องโหลดแอปเพิ่ม พิมพ์คุยในแชตที่ใช้อยู่ทุกวัน')}</small></span>
          </a>
        </div>
        <div className="cs6v-visual">
          <div className="cs6v-panel"><div className="cs6-chat"><LineChatWindow key={`${scene}${plan.paid}`} {...chatFor(scene, plan.paid)} /></div></div>
          <div className="cs6v-pills" role="group" aria-label={tr('สิ่งที่กระรอกทำให้')}>
            {TOPICS.map(item => {
              const on = item.id === scene;
              return (
                <button key={item.id} type="button" className="cs6v-pill" aria-pressed={on} aria-controls={`cs6v-${item.id}`} onClick={() => pick(item.id)}>
                  <i><img src={item.pic} alt="" aria-hidden="true" width={30} height={30} /></i>
                  {trc('stage', item.word)}
                  {on && running ? <span className="cs6-topic-bar" key={scene} style={{ animationDuration: `${ADVANCE_MS}ms` }} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function PhoneStage() {
  const { scene, pick, running, box, hoverProps, plan } = useStage();
  return (
    <div className="cs6 cs6-inline cs6-split" ref={box}>
      <div className="cs6-stage-wrap">
        <div className="cs6-stage" {...hoverProps}>
          <div className="cs6-side is-list">
            {/* owner, 2026-12-08: the LINE logo big inside the orange frame, few words (an Apple-like page); later the same day
                the words "เชื่อม LINE ได้" read as an advert ("ดูไก่อาราเล่"): they say what it is instead */}
            <a className="cs6-line-mark" href={LINE_ADD} target="_blank" rel="noopener noreferrer">
              <LineLogo size={96} />
              <span className="cs6-line-mark-text"><b>{tr('เลขากระรอกใน LINE')}</b><small>{tr('ไม่ต้องโหลดแอปเพิ่ม พิมพ์คุยในแชตที่ใช้อยู่ทุกวัน')}</small></span>
            </a>
            {TOPICS.map(item => {
              const on = item.id === scene;
              return (
                <div key={item.id} className={`cs6-item${on ? ' is-on' : ''}`}>
                  <button type="button" className="cs6-topic" aria-expanded={on} aria-controls={`cs6-more-${item.id}`} onClick={() => pick(item.id)}>
                    <img src={item.pic} alt="" aria-hidden="true" width={54} height={54} />
                    <span className="cs6-topic-text"><span className="cs6-topic-word">{trc('stage', item.word)}</span><span className="cs6-topic-title">{tr(item.title)}</span></span>
                    <span className="cs6-topic-go" aria-hidden="true"><ChevronDown size={18} strokeWidth={2.6} /></span>
                  </button>
                  <div className="cs6-more" id={`cs6-more-${item.id}`} aria-hidden={!on} inert={!on}>
                    <div className="cs6-more-in"><div className="cs6-more-body"><TopicMore topic={item} plan={plan} /></div></div>
                  </div>
                  {on && running ? <span className="cs6-topic-bar" key={scene} style={{ animationDuration: `${ADVANCE_MS}ms` }} aria-hidden="true" /> : null}
                </div>
              );
            })}
            {/* the words for the topic showing, under the 2×2 buttons; all four share one place so the chat under them never
                jumps as the topics change */}
            <div className="cs6-detail">
              {TOPICS.map(item => <div key={item.id} className={item.id === scene ? 'is-on' : undefined}><TopicMore topic={item} plan={plan} /></div>)}
            </div>
          </div>
          <div className="cs6-chat"><LineChatWindow key={`${scene}${plan.paid}`} {...chatFor(scene, plan.paid)} /></div>
        </div>
      </div>
    </div>
  );
}

/** The plan cards with their examples, for the same landing's price section. */
export function Plans({ loginHref }: { loginHref: string }) {
  // How paying works, said where a visitor (and LINE's badge review, 2026-12-09) sees the prices: Stripe, card or PromptPay.
  return <div className="cs6 cs6-inline"><PlanCards loginHref={loginHref} lineHref={LINE_ADD} /><p className="cs6-pay-note">{tr('ชำระเงินผ่าน Stripe รองรับบัตรเครดิต/เดบิต และพร้อมเพย์')}</p></div>;
}

export default function ChatStageLanding() {
  const [scene, setScene] = React.useState<ChatScene>('take');
  const [help, setHelp] = React.useState<PublicFeedbackKind | null>(null);
  const topic = TOPICS.find(item => item.id === scene)!;
  const pick = (id: ChatScene) => () => setScene(id);
  return (
    <div className="cs6">
      <header className="cs6-bar">
        <div className="cs6-bar-in">
          <a href="/" className="cs6-brand" aria-label={tr('Krarok หน้าแรก')}><BrandLockup size={28} /></a>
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
          <p className="cs6-note">{tr(topic.about)}</p>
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
          <img src="/landing-v6/mascot/guide.webp" alt="" aria-hidden="true" width={120} height={120} loading="lazy" decoding="async" />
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
          <span>{tr('© 2569 Krarok')}</span>
        </div>
      </footer>
      {help && <HelpForm kind={help} onClose={() => setHelp(null)} />}
    </div>
  );
}
