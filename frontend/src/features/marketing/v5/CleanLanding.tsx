import { ChristmasLanding } from '../../season/Christmas';
import { openCookieSettings } from '../../../services/cookieConsent';
import React from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { CustomEase } from 'gsap/CustomEase';
import { CustomWiggle } from 'gsap/CustomWiggle';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import { BookOpen, Bug, CircleHelp, Coins, Facebook, FileText, Instagram, Mail, Music2, NotebookPen, Plus, Wallet } from 'lucide-react';
import { BrandLockup } from '../../../components/brand/BrandLogo';
import { LineLogo } from '../../../components/ui/LineLogo';
import { formatBaht, proPriceParts } from '../../../../../shared/proPricing';
import { PLAN_LIMITS, spaceLabel } from '../../../../../shared/plans';
import { monthPromoCountdown, useMonthPromoRunning } from '../../billing/promoNotice';
import { currentLanguage } from '../../../i18n/currentLanguage';
import { tr, trc, T } from '../../../i18n/tr';
import '../v4/demos.css';
import { HelpForm } from './HelpForm';
import { BRAND_LINKS, OPERATOR } from './brandLinks';
import { FULL_LAUNCH_AT } from './launch';
import { SignupCount } from './SignupCount';
import { FounderTeaser } from './FounderStory';
import { useLightOnly } from './lightOnly';
import { SafeData } from './TryLines';
// TryLines (pick your job) and Capabilities (the rust band) were taken off on 2026-12-08: the chat stage says the same.
import { Plans } from '../v6/ChatStageLanding';
import { FeatureShowcase } from '../v6/FeatureShowcase';
import { useMedia } from '../v6/useMedia';
import { BigBoard } from '../v7/BigBoard';
import { Better } from '../v7/Better';
import { HeroCast } from '../v7/Hero';
import { keep } from '../v7/keep';
import { LineWhy } from '../v7/LineWhy';
import { Papers } from '../v7/Papers';
import { LiveSquirrel } from '../v7/LiveSquirrel';
import { Story } from '../v7/Story';

import type { PublicFeedbackKind } from '../../../../../shared/feedbackPublic';
import './clean.css';
import '../v7/v7.css';

// The landing page, round 5 (owner, 2026-10-29): clean and white, modern and Gen Z, liquid glass cards and a finance
// feel, after a premium-site reference the owner sent, moved by GSAP ("เอา Gsap ไปศึกษาละทำออกมา"). Round 5b, the
// owner's review the same evening: no soft orange glows anywhere ("ถ้าจะส้มก็ส้มไปเลย ... ให้มันหน้ามันขาวไปเลย"), the top
// bar a rounded liquid glass capsule, no comparison with hiring a real secretary (accountants will use Krarok too), the
// chat with เลขา as the real screen, big, on a page of its own, the morning reminder on another, and a hero of the
// headline and เริ่มใช้ฟรี alone, the button magnetic like GSAP's demo. Only features every account has today (the vault and
// 50 ทวิ since 2026-10-31). The previous landing stays in ../v4.
//
// Round 7 (owner, 2026-12-22): the page sells job management first and reads as one story. ตารางงาน on a phone at the top, one day of
// a freelancer from the client's message to the tax paper (v7/Story.tsx), the computer once after it as the big board (v7/BigBoard.tsx),
// then every feature by topic, the problems, the price and the questions. Money is the end of the story, never a pitch of its own. The
// app's own squirrel everywhere, never redrawn (v7/SiteSquirrel.tsx). Scenes come in with the scroll (v7/motion.ts).

gsap.registerPlugin(useGSAP, ScrollTrigger, DrawSVGPlugin, MotionPathPlugin, ScrollToPlugin, CustomEase, CustomWiggle);
// Krarok's own ease for everything that rises into place: quick to leave, long and soft to land.
CustomEase.create('krarok', '0.16, 1, 0.3, 1');
// GSDevTools and MotionPathHelper are tools for building animations; GSAP advises against shipping them, so they are not here.

/** กระรอก's LINE account (the same link as Settings › LINE). */
const LINE_ADD = 'https://line.me/R/ti/p/@859mlugf';
const LOGIN = '/login';
const MOTION = '(prefers-reduced-motion: no-preference)';
const FINE_POINTER = '(hover: hover) and (pointer: fine)';

// The five problems, in the owner's words and order (2026-10-29): forgot to note it, documents, money mixed up,
// chasing who has paid, not knowing the real profit.
// Who it is for (owner, 2026-12-23). Kinds of work, never "ฟรีแลนซ์" again: the headline says that once.
const WHO = [T('คนตัดต่อ'), T('ช่างภาพ'), T('ครีเอเตอร์'), T('ติวเตอร์'), T('แอดมินเพจ'), T('คนรับงานเสริม')];
const NOTES = [
  { icon: NotebookPen, text: T('โอ๊ย จ่ายอะไรไปบ้างเนี่ย\nไม่ได้จดอีกแล้ว') },
  { icon: FileText, text: T('แค่ทำใบเสนอราคา\nทำไมมันยุ่งยากจัง') },
  { icon: Coins, text: T('อันไหนเงินงาน อันไหนเงินตัวเอง\nปนกันไปหมดแล้ว') },
  { icon: Wallet, text: T('ลูกค้าคนไหนยังไม่จ่ายบ้างนะ\nต้องไล่เช็กใหม่อีกแล้ว') },
  { icon: CircleHelp, text: T('ทำงานมาตั้งเยอะ\nตกลงเหลือกำไรเท่าไรกันแน่') },
];

// Updated 2026-12-09 (owner: "อัปเดตข้อมูลในตรงคำถามที่พบบ่อยด้วย"): the three plans as they are now, their figures from
// shared/plans.ts so the answers move with them; sign-up with LINE; every document's client link. A line break starts a new
// line; with `named`, each line opens with a plan's name, in bold, so each plan is easy to find.
const free = PLAN_LIMITS.free, plus = PLAN_LIMITS.plus, pro = PLAN_LIMITS.pro;
const FAQ: { q: string; a: string; args?: (string | number)[]; named?: true }[] = [
  { q: T('Krarok เหมาะกับใคร?'), a: T('ฟรีแลนซ์ ครีเอเตอร์ ติวเตอร์ และคนที่รับงานจากหลายลูกค้า แล้วอยากเห็นว่าเงินก้อนไหนเข้าแล้ว ก้อนไหนยังรอ') },
  { q: T('เริ่มใช้งานฟรีได้ไหม?'), a: T('ได้ สมัครด้วย LINE, Google, Facebook หรืออีเมล ไม่ต้องใช้บัตร') },
  { q: T('Free, Plus และ Pro ต่างกันอย่างไร?'),
    a: T('Free ใช้เลขากระรอกใน LINE ได้ ส่งบิลหรือสลิปให้เลขาอ่าน {0} ใบต่อเดือน ออกเอกสาร {1} ฉบับต่อเดือน พื้นที่เก็บไฟล์ {2}\nPlus ออกเอกสารได้ไม่จำกัด ไม่มีลายน้ำ ใส่โลโก้และสีแบรนด์ได้ เลขาเตือนส่งงานและเงินเข้าทุกเช้า อ่านบิล {3} ใบต่อเดือน พื้นที่ {4}\nPro ได้ทุกอย่างใน Plus อ่านบิลได้ไม่จำกัด มีผู้ช่วยภาษีและรายงานกำไร พื้นที่ {5}'),
    args: [free.billReadsPerMonth ?? 0, free.documentsPerMonth ?? 0, spaceLabel(free.vaultBytes), plus.billReadsPerMonth ?? 0, spaceLabel(plus.vaultBytes), spaceLabel(pro.vaultBytes)], named: true },
  { q: T('ออกใบเสนอราคาได้ไหม?'), a: T('ได้ทุกแพ็กเกจ พร้อมใบแจ้งหนี้ ใบเสร็จ ใบกำกับภาษี และดาวน์โหลด PDF ทุกฉบับมีลิงก์ให้ลูกค้าเปิดดูหรือเซ็นยืนยันได้ทันที ไม่ต้องสมัคร') },
  { q: T('เชื่อมต่อ LINE อย่างไร?'), a: T('ใช้ได้ทุกบัญชี แอด LINE Krarok บอกชื่อให้เลขาเรียก แล้วพิมพ์คุยได้เลย หรือถ้ามีบัญชีบนเว็บอยู่แล้ว ไปที่ ตั้งค่า > LINE แล้วกดเชื่อมต่อ') },
  { q: T('ยกเลิก Plus หรือ Pro ได้ไหม?'), a: T('ได้ทุกเมื่อ ปิดการต่ออายุได้ที่หน้าแพ็กเกจ และใช้งานต่อได้จนถึงสิ้นรอบที่ชำระแล้ว') },
];

/** Thai lines that must break where they were written; each piece stays whole. */
const lines = (text: string) => text.split('\n').map((line, at) => <React.Fragment key={at}>{at > 0 && <br />}<span className="gl-nw">{line}</span></React.Fragment>);

/** Text that rolls up to a copy of itself on hover (the copy is hidden from screen readers). */
const Roll = ({ text }: { text: string }) => <span className="cl-roll"><span>{text}</span><span aria-hidden="true">{text}</span></span>;

function usePromoSeconds(running: boolean) {
  const [seconds, setSeconds] = React.useState(() => monthPromoCountdown().totalSeconds);
  React.useEffect(() => {
    if (!running) return;
    const tick = () => setSeconds(monthPromoCountdown().totalSeconds);
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  return seconds;
}

/** Four tiles: days, hours, minutes, seconds left, read out once as a whole (not every second). */
function CountTiles({ left }: { left: number }) {
  const days = Math.floor(left / 86400), hours = Math.floor(left / 3600) % 24, minutes = Math.floor(left / 60) % 60, seconds = left % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    <div role="timer" aria-live="off" data-seconds-left={left} className="cl-tiles-count"
      aria-label={tr('เวลาที่เหลือ {0} วัน {1} ชั่วโมง {2} นาที {3} วินาที', days, hours, minutes, seconds)}>
      {[[pad(days), tr('วัน')], [pad(hours), tr('ชั่วโมง')], [pad(minutes), tr('นาที')], [pad(seconds), tr('วินาที')]].map(([value, label]) => (
        <span key={label} className="cl-tick" aria-hidden="true"><b>{value}</b><small>{label}</small></span>
      ))}
    </div>
  );
}

/** The deal's countdown as four glass tiles (days, hours, minutes, seconds), only while the offer runs. */
function Countdown() {
  const running = useMonthPromoRunning();
  const left = usePromoSeconds(running);
  if (!running || left <= 0) return null;
  return (
    <div className="cl-count">
      <p className="cl-count-label">{tr('ดีลพิเศษ Pro {0} หมดใน', formatBaht(proPriceParts('month').price))}</p>
      <CountTiles left={left} />
    </div>
  );
}

function useSecondsUntil(at: number) {
  const secondsLeft = React.useCallback(() => Math.max(0, Math.ceil((at - Date.now()) / 1000)), [at]);
  const [seconds, setSeconds] = React.useState(secondsLeft);
  React.useEffect(() => {
    if (secondsLeft() <= 0) { setSeconds(0); return; }
    const tick = () => { const left = secondsLeft(); setSeconds(left); if (left <= 0) window.clearInterval(timer); };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [secondsLeft]);
  return seconds;
}

/** Under the start button: the days left until Krarok is ready in full (owner, 2026-10-29); gone once the day comes. */
function LaunchCountdown() {
  const left = useSecondsUntil(FULL_LAUNCH_AT);
  if (left <= 0) return null;
  return (
    <div className="cl-launch">
      <p className="cl-launch-label">{tr('พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569')}</p>
      <CountTiles left={left} />
    </div>
  );
}

/** The one action: a CI pill inside a larger magnetic zone (GSAP's magnetic-button demo): the button follows the pointer,
 *  its label a little further, and springs back when the pointer leaves; now and then it wiggles for attention. */
function StartButton({ light = false }: { light?: boolean }) {
  return (
    <span className="cl-mag">
      {/* Owner, 2026-12-08: the start buttons add กระรอก in LINE, where signing up happens. */}
      <a className={`cl-btn is-big${light ? ' is-light' : ''}`} href={LINE_ADD} target="_blank" rel="noopener noreferrer">
        <span className="cl-btn-bg" aria-hidden="true" />
        <span className="cl-btn-label cl-btn-line"><LineLogo size={24} />{tr('เพิ่มเพื่อนใน LINE')}</span>
      </a>
    </span>
  );
}

/** The bar's start button (owner, 2026-10-30; phones too since 2026-12-01): not while another start button is on screen.
 *  So it is not there on the first screen (the big one is), slides in once the page moves on, and steps aside again wherever
 *  the page shows its own start button (the closing card). */
function useBarStart(root: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    const page = root.current;
    const bar = page?.querySelector<HTMLElement>('.cl-bar'), slot = page?.querySelector<HTMLElement>('.cl-bar-cta');
    if (!page || !bar || !slot) return;
    let frame = 0, shown: boolean | null = null;
    const onScreen = (button: HTMLElement) => {
      const box = button.getBoundingClientRect();
      if (!box.height) return false;
      return Math.min(box.bottom, window.innerHeight) - Math.max(box.top, bar.getBoundingClientRect().bottom) >= box.height / 2;
    };
    const update = () => {
      frame = 0;
      const show = !Array.from(page.querySelectorAll<HTMLElement>('main .cl-btn.is-big')).some(onScreen);
      if (show === shown) return;
      shown = show;
      const button = slot.firstElementChild as HTMLElement | null;
      if (button) slot.style.setProperty('--cl-cta-w', `${Math.ceil(button.offsetWidth)}px`);
      bar.classList.toggle('has-start', show);
      slot.inert = !show;
    };
    const ask = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask);
    };
  }, [root]);
}

/** In English, "Krarok Assistant" in the headline is set in a rounded type (Nunito), as เลขากระรอก is in Thai's looped
 *  type: friendly but formal (owner, 2026-10-30). Loaded only for English. */
function useRoundedLatin() {
  React.useEffect(() => {
    if (currentLanguage !== 'en' || document.getElementById('cl-round-font')) return;
    const link = document.createElement('link');
    link.id = 'cl-round-font'; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Nunito:wght@800&display=swap';
    document.head.appendChild(link);
  }, []);
}

export default function CleanLanding() {
  useRoundedLatin();
  useLightOnly();
  const promoRunning = useMonthPromoRunning();
  const price = proPriceParts('month');
  const root = React.useRef<HTMLDivElement>(null);
  // Owner, 2026-12-23: a computer is sold the web, a phone is sold LINE. The first screen's line and picture, the place of the big
  // board and the words about LINE follow the visitor's own screen.
  const wide = useMedia('(min-width: 744px)');
  useBarStart(root);
  // The report form, opened from the menu's ช่วยเหลือ, the buttons under the price and the footer (one form for all).
  const [help, setHelp] = React.useState<PublicFeedbackKind | null>(null);
  const closeHelp = React.useCallback(() => setHelp(null), []);

  // useGSAP (@gsap/react): everything made here is reverted when the page goes or the deal changes.
  useGSAP((_context, contextSafe) => {
    const safe = contextSafe ?? (<T,>(fn: T) => fn);
    const page = root.current;
    if (!page) return;
    const q = (selector: string) => Array.from(page.querySelectorAll<HTMLElement>(selector));
    /** The room kept at the top for the floating bar. */
    const reserved = () => parseFloat(getComputedStyle(page).getPropertyValue('--bar')) || 88;
    const mm = gsap.matchMedia(page);

    mm.add(MOTION, () => {
      const off: (() => void)[] = [];
      // The capsule bar firms up once the page moves, with a thin CI line showing how far down the page is.
      ScrollTrigger.create({ start: 8, end: 'max', toggleClass: { targets: q('.cl-bar'), className: 'is-scrolled' } });
      gsap.fromTo(q('.cl-progress'), { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });

      // The buttons wiggle now and then for attention (CustomWiggle); the magnet below only moves x and y
      // (overwrite: "auto"), so the wiggle keeps going while the pointer pulls.
      q('.cl-btn.is-big').forEach((button, at) => gsap.to(button, { rotation: 7, duration: 1.3, ease: 'wiggle({wiggles: 7, type: easeOut})', repeat: -1, repeatDelay: 2.8, delay: 1.8 + at * 0.4 }));

      // The price: the line under "วันละไม่ถึง" draws itself.
      const underline = page.querySelector<SVGPathElement>('.cl-underline path');
      if (underline) gsap.from(underline, { drawSVG: 0, duration: 1.1, ease: 'power2.inOut', scrollTrigger: { trigger: underline, start: 'top 85%' } });

      // Headings, the problem notes and the closing card come up with the scroll and are settled by two thirds of the screen; words never fade.
      q('.cl-head, .cl-problem-head, .cl-faq-side').forEach(head => gsap.fromTo(head, { y: 46 }, { y: 0, ease: 'power1.out', scrollTrigger: { trigger: head, start: 'top 100%', end: 'top 66%', scrub: 0.4 } }));
      q('.cl-note').forEach((note, at) => gsap.fromTo(note, { x: at % 2 ? 44 : -44, rotation: at % 2 ? 3 : -3 }, { x: 0, rotation: 0, ease: 'power1.out', scrollTrigger: { trigger: note, start: 'top 100%', end: 'top 70%', scrub: 0.4 } }));
      gsap.fromTo(q('.cl-final-card'), { scale: 0.88 }, { scale: 1, ease: 'none', transformOrigin: '50% 0%', scrollTrigger: { trigger: q('.cl-final')[0], start: 'top bottom', end: 'top 40%', scrub: 0.4 } });

      // Questions open and close smoothly instead of jumping.
      q('.cl-faq details').forEach(item => {
        const summary = item.querySelector('summary'), answer = item.querySelector<HTMLElement>('.cl-faq-a');
        if (!summary || !answer) return;
        const toggle = safe((event: Event) => {
          event.preventDefault();
          const element = item as HTMLDetailsElement;
          if (element.open) {
            item.classList.add('is-closing');
            gsap.to(answer, { height: 0, opacity: 0, duration: 0.32, ease: 'power2.inOut', overwrite: true, onComplete: () => { element.open = false; item.classList.remove('is-closing'); gsap.set(answer, { clearProps: 'height,opacity' }); } });
          } else {
            element.open = true;
            gsap.fromTo(answer, { height: 0, opacity: 0 }, { height: 'auto', opacity: 1, duration: 0.45, ease: 'power3.out', overwrite: true, clearProps: 'height' });
          }
        });
        summary.addEventListener('click', toggle);
        off.push(() => summary.removeEventListener('click', toggle));
      });

      // The page's own links glide to their section, below the floating bar (ScrollToPlugin); the skip link stays instant.
      q('a[href^="#"]:not(.cl-skip)').forEach(link => {
        const go = safe((event: Event) => {
          const id = link.getAttribute('href')!.slice(1);
          const found = id === 'top' ? null : document.getElementById(id);
          if (id !== 'top' && !found) return;
          event.preventDefault();
          // The section, not a card inside it: cards may still be rising into place, which would throw the aim off.
          const target = found?.closest('section') ?? found;
          gsap.to(window, { duration: 1.2, ease: 'power3.inOut', scrollTo: { y: target ?? 0, offsetY: target ? reserved() - 20 : 0, autoKill: true }, overwrite: true,
            onComplete: () => { if (target) { if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); } } });
        });
        link.addEventListener('click', go);
        off.push(() => link.removeEventListener('click', go));
      });

      // 6 · the close: the ribbon draws itself as it scrolls in, and Krarok coins ride along it (MotionPath).
      const ribbon = page.querySelector<SVGPathElement>('.cl-ribbon path');
      if (ribbon) {
        gsap.from(ribbon, { drawSVG: 0, ease: 'none', scrollTrigger: { trigger: q('.cl-final')[0], start: 'top 85%', end: 'center 55%', scrub: 0.8 } });
        // They fade while they pass behind the words, so the ribbon never runs a coin under the heading or the timer.
        const card = q('.cl-final-card')[0], riders = q('.cl-coin');
        let words: { left: number; top: number; right: number; bottom: number }[] = [];
        const measure = () => {
          if (!card) return;
          const box = card.getBoundingClientRect();
          words = q('.cl-final-in > *').map(part => { const r = part.getBoundingClientRect(); return { left: r.left - box.left - 26, top: r.top - box.top - 26, right: r.right - box.left + 26, bottom: r.bottom - box.top + 26 }; });
        };
        ScrollTrigger.addEventListener('refresh', measure); measure();
        off.push(() => ScrollTrigger.removeEventListener('refresh', measure));
        riders.forEach((coin, at) => {
          let hidden = false;
          gsap.to(coin, { duration: 12, ease: 'none', repeat: -1, motionPath: { path: ribbon, align: ribbon, alignOrigin: [0.5, 0.5] },
            onUpdate: () => {
              const x = Number(gsap.getProperty(coin, 'x')) + coin.offsetWidth / 2, y = Number(gsap.getProperty(coin, 'y')) + coin.offsetHeight / 2;
              const behind = words.some(r => x > r.left && x < r.right && y > r.top && y < r.bottom);
              if (behind !== hidden) { hidden = behind; gsap.to(coin, { opacity: behind ? 0 : 1, duration: 0.35, ease: 'power1.out', overwrite: 'auto' }); }
            } }).progress(at / riders.length);
        });
      }
      return () => off.forEach(undo => undo());
    });

    // With a mouse: the start buttons are magnetic (GSAP's magnetic-button demo: the button follows at 0.4 of the
    // pointer, its label at 0.24 more, and springs back with elastic.out).
    mm.add(`${MOTION} and ${FINE_POINTER}`, () => {
      const off: (() => void)[] = [];
      const listen = (el: EventTarget, type: string, handler: (event: PointerEvent) => void) => { el.addEventListener(type, handler as EventListener); off.push(() => el.removeEventListener(type, handler as EventListener)); };
      q('.cl-mag').forEach(zone => {
        const button = zone.querySelector<HTMLElement>('.cl-btn'), label = zone.querySelector<HTMLElement>('.cl-btn-label');
        if (!button || !label) return;
        listen(zone, 'pointermove', event => {
          const box = zone.getBoundingClientRect();
          const x = gsap.utils.mapRange(box.left, box.right, -box.width / 2, box.width / 2, event.clientX);
          const y = gsap.utils.mapRange(box.top, box.bottom, -box.height / 2, box.height / 2, event.clientY);
          gsap.to(button, { x: x * 0.4, y: y * 0.3, duration: 0.4, ease: 'power2.out', overwrite: 'auto' });
          gsap.to(label, { x: x * 0.24, y: y * 0.18, duration: 0.4, ease: 'power2.out', overwrite: true });
        });
        listen(zone, 'pointerleave', () => {
          gsap.to(button, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.4)', overwrite: 'auto' });
          gsap.to(label, { x: 0, y: 0, duration: 0.7, ease: 'elastic.out(1, 0.4)', overwrite: true });
        });
      });
      return () => off.forEach(undo => undo());
    });

    // Measure again once the fonts and the phone picture have their size.
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh).catch(() => undefined);
    window.addEventListener('load', refresh);
    return () => { window.removeEventListener('load', refresh); mm.revert(); };
    // The page is built once; the language and the deal re-render it through the app.
  }, { scope: root, dependencies: [promoRunning], revertOnUpdate: true });

  return (
    <div className={`cl${currentLanguage === 'en' ? ' is-en' : ''}`} ref={root}>
      <a className="cl-skip" href="#cl-main">{tr('ข้ามไปเนื้อหา')}</a>
      {/* The top bar: a floating liquid glass capsule (owner: "โค้งๆมนๆกลมๆ ไม่เป็นเหลี่ยม") */}
      <header className="cl-bar">
        <div className="cl-bar-in">
          <a href="#top" className="cl-logo" aria-label={tr('Krarok หน้าแรก')}><BrandLockup size={28} /></a>
          <nav className="cl-links" aria-label={tr('เมนูหลัก')}><a href="#cl-story"><Roll text={tr('วิธีใช้')} /></a><a href="#cl-all"><Roll text={tr('ฟีเจอร์')} /></a><a href="#pricing"><Roll text={tr('ราคา')} /></a><a href="#cl-faq"><Roll text={tr('คำถาม')} /></a><a href="#cl-help"><Roll text={tr('ช่วยเหลือ')} /></a></nav>
          <span className="cl-bar-right"><a className="cl-help-link" href="#cl-help" aria-label={tr('ช่วยเหลือ')}><CircleHelp size={17} aria-hidden="true" /><span>{tr('ช่วยเหลือ')}</span></a>
            {/* The start buttons open LINE since 2026-12-08, so เข้าสู่ระบบ is back as a quiet link for accounts made on the web;
                the bar's start button comes and goes with the page (useBarStart) */}
            <a className="cl-login-link" href={LOGIN}>{tr('เข้าสู่ระบบ')}</a>
            <span className="cl-bar-cta"><a className="cl-btn is-small cl-btn-line" href={LINE_ADD} target="_blank" rel="noopener noreferrer"><LineLogo size={18} /><Roll text={tr('เพิ่มเพื่อน')} /></a></span></span>
          <span className="cl-progress" aria-hidden="true" />
        </div>
      </header>

      <main id="cl-main">
        {/* 1 · managing jobs, in one line, and ตารางงาน on a phone (owner, 2026-12-22) */}
        <section id="top" className="v7-hero" aria-labelledby="cl-h1">
          <ChristmasLanding />
          <div className="cl-hero">
            {/* The headline in two short lines (owner, 2026-12-23: "กูว่ามันยาวไป มันเยอะไป อาจจะต้องกระชับคำหน่อย"): what it is and whose. "ตั้งแต่รับงาน
                จนเงินเข้าบัญชี" left the headline; the day of the job under it tells that part. */}
            <h1 id="cl-h1" aria-label={`${trc('hero', 'ผู้ช่วยจัดการงาน')}${trc('hero', 'ของฟรีแลนซ์')}`}>
              <span className="gl-nw">{trc('hero', 'ผู้ช่วยจัดการงาน')}</span><wbr /><span className="gl-nw cl-grad">{trc('hero', 'ของฟรีแลนซ์')}</span>
            </h1>
            {/* Where it lives (owner: "it's unclear whether the app is for the computer or the phone") */}
            <p className="v7-hero-line">{keep(tr(wide ? 'ใช้บนคอมได้เต็มจอ เชื่อม LINE ไว้บอกงานได้ทุกที่' : 'ใช้ใน LINE บนมือถือได้เลย ไม่ต้องโหลดแอปเพิ่ม'))}</p>
            <LaunchCountdown />
            <div className="cl-cta"><StartButton /><SignupCount /></div>
          </div>
          <HeroCast />
        </section>

        {/* 2 · whose problems these are (owner, 2026-12-23: "มันแก้ปัญหาให้ใครได้บ้าง"): the people first, then the owner's five notes.
            Straight after the first screen since then; it stood after the features from 2026-12-08. */}
        <section className="cl-problem" aria-labelledby="cl-problem-title">
          <ul className="v8-who" aria-label={tr('เหมาะกับใคร')}>
            <li className="v8-who-label" aria-hidden="true">{tr('เหมาะกับ')}</li>
            {WHO.map(who => <li key={who}>{tr(who)}</li>)}
          </ul>
          <div className="cl-problem-stage">
            <div className="cl-problem-head">
              <span className="cl-eyebrow">{tr('เคยเป็นแบบนี้ไหม?')}</span>
              <h2 id="cl-problem-title"><span className="gl-nw">{trc('problem', 'แค่รับงาน')}</span><wbr /><span className="gl-nw">{trc('problem', 'ก็เหนื่อยพอแล้ว…')}</span></h2>
              <p>{keep(tr('เรื่องที่เหลือ ให้เลขากระรอกจัดการ'))}</p>
              <LiveSquirrel pose="check" enter="jump" className="v7-problem-sq" />
            </div>
            <ul className="cl-notes">{NOTES.map(({ icon: Icon, text }) => (
              <li key={text} className="cl-note"><span className="cl-note-icon" aria-hidden="true"><Icon size={22} strokeWidth={2} /></span><span className="cl-note-text">{lines(tr(text))}</span></li>
            ))}</ul>
          </div>
        </section>

        {/* 3 · what it does. A computer sees the big board first, then the day in LINE; a phone sees the day first and the computer after
            the words about LINE (owner, 2026-12-23: "บนเว็บไซต์อยากจะขายให้ ... คนใช้ในคอม คนที่ใช้ในมือถือจะขายให้คนใช้ในไลน์") */}
        {wide && <BigBoard />}
        <Story />

        {/* the same job's papers: quotation, invoice, receipt (owner, 2026-12-23) */}
        <Papers />

        {/* 4 · how it is better than writing things down */}
        <Better />

        {/* 5 · why connect LINE: the web and LINE hold the same data */}
        <LineWhy start={<StartButton />} />

        {!wide && <BigBoard />}

        {/* every feature, by topic, for visitors who want the details (owner, 2026-12-08: "ทำหมวดฟีเจอร์ต่างๆอีกมากมาย ...
            โชว์ได้เต็มที่เลย แต่ว่าต้องทำเป็นหมวดไป") */}
        <section id="cl-all" className="cl-all" aria-labelledby="cl-all-title">
          <div className="cl-head">
            <span className="cl-eyebrow">{tr('ฟีเจอร์ทั้งหมด')}</span>
            <h2 id="cl-all-title">{keep(tr('ดูทุกอย่างที่เลขากระรอกทำได้'))}</h2>
            <p>{tr('เลือกหมวด แล้วกดแต่ละข้อเพื่อดูตัวอย่างจริง')}</p>
          </div>
          <FeatureShowcase />
        </section>

        {/* 3 · the price (no comparison with hiring a person: owner, accountants will use Krarok too) */}
        <section className="cl-pricing" aria-labelledby="cl-price-title">
          <div className="cl-head">
            <span className="cl-eyebrow">{trc('eyebrow', 'ราคา')}</span>
            <h2 id="cl-price-title">{tr('เลขากระรอก')} <span className="cl-underline gl-nw">{tr('วันละไม่ถึง {0}', formatBaht(Math.ceil(price.price / 30)))}<svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true"><path d="M3 14 C 60 4, 120 18, 180 9 S 270 6, 297 12" /></svg></span></h2>
          </div>
          {/* the plan cards with an example behind every line (v6/PlanCards.tsx, owner 2026-12-08) */}
          <div id="pricing" className="cl-plans-v6"><Plans loginHref={LOGIN} /></div>
        </section>

        {/* the founder's story, in short, leading to /founder (owner, 2026-10-31) */}
        <FounderTeaser />

        {/* three protections that are true today, then the policy (TryLines.tsx) */}
        <SafeData />

        {/* 5 · questions */}
        <section id="cl-faq" className="cl-faq" aria-labelledby="cl-faq-title">
          <div className="cl-faq-side">
            <span className="cl-eyebrow">{trc('eyebrow', 'คำถาม')}</span>
            <h2 id="cl-faq-title">{trc('faq', 'คำถามที่พบบ่อย')}</h2>
            <p>{tr('ทุกอย่างที่ควรรู้ก่อนเริ่มใช้')}</p>
          </div>
          <div className="cl-faq-list">{FAQ.map(item => (
            <details key={item.q} className="cl-glass"><summary>{tr(item.q)}<span aria-hidden="true"><Plus size={18} /></span></summary><div className="cl-faq-a"><p>{tr(item.a, ...(item.args ?? [])).split('\n').map((line, at) => {
              const space = line.indexOf(' ');
              return <span key={at} className="cl-faq-line">{item.named && space > 0 ? <><b>{line.slice(0, space)}</b>{keep(line.slice(space))}</> : keep(line)}</span>;
            })}</p></div></details>
          ))}</div>
        </section>

        {/* 6 · the close */}
        <section className="cl-final" aria-labelledby="cl-final-title">
          <div className="cl-final-card">
            <svg className="cl-ribbon" viewBox="0 0 1200 520" preserveAspectRatio="none" aria-hidden="true">
              <path d="M-40 400 C 160 520, 300 140, 470 230 S 640 520, 820 330 S 1000 40, 1250 170" />
            </svg>
            {[0, 1, 2, 3].map(at => <span key={at} className="cl-coin" aria-hidden="true"><img src="/kv/symbol.svg" alt="" /></span>)}
            <div className="cl-final-in">
              <LiveSquirrel pose="wave" enter="jump" className="v7-final-sq" />
              <h2 id="cl-final-title"><span className="gl-nw">{trc('final', 'ให้เลขากระรอก')}</span><wbr /><span className="gl-nw">{trc('final', 'ช่วยดูแลงานของคุณ')}</span>{' '}<br /><span className="cl-final-em">{tr('ตั้งแต่วันนี้')}</span></h2>
              <Countdown />
              <div className="cl-final-cta"><StartButton light /></div>
            </div>
          </div>
        </section>
      </main>

      {/* The footer: where to follow and reach the team, and the way to the report form (the menu's ช่วยเหลือ lands here). */}
      <footer id="cl-help" className="cl-foot">
        <div className="cl-foot-grid">
          <div className="cl-foot-brand"><BrandLockup size={26} />
            <address className="cl-foot-operator">
              <span>{tr('ผู้ให้บริการ: {0}', OPERATOR.name)}</span>
              <span>{OPERATOR.address}</span>
              <span>LINE Official Account <a href={LINE_ADD} target="_blank" rel="noopener noreferrer">{OPERATOR.line}</a></span>
            </address>
          </div>
          <div className="cl-foot-col">
            <h2>{tr('ติดตามและติดต่อ')}</h2>
            {/* The LINE account and the contact email in full, the same as on the Facebook page (owner, 2026-12-10: LINE's
                verified-badge review found the site's email did not match, and wants the LINE account on the site). */}
            <ul>
              <li><a href={LINE_ADD} target="_blank" rel="noopener noreferrer"><LineLogo size={16} />LINE {OPERATOR.line}</a></li>
              <li>{BRAND_LINKS.instagram
                ? <a href={BRAND_LINKS.instagram} target="_blank" rel="noopener noreferrer"><Instagram size={16} aria-hidden="true" />{tr('ติดตามบน Instagram')}</a>
                : <span className="cl-foot-soon"><Instagram size={16} aria-hidden="true" />{tr('Instagram — เร็ว ๆ นี้')}</span>}</li>
              <li>{BRAND_LINKS.tiktok
                ? <a href={BRAND_LINKS.tiktok} target="_blank" rel="noopener noreferrer"><Music2 size={16} aria-hidden="true" />{tr('ติดตามบน TikTok')}</a>
                : <span className="cl-foot-soon"><Music2 size={16} aria-hidden="true" />{tr('TikTok — เร็ว ๆ นี้')}</span>}</li>
              {BRAND_LINKS.facebook && <li><a href={BRAND_LINKS.facebook} target="_blank" rel="noopener noreferrer"><Facebook size={16} aria-hidden="true" />{tr('ติดตามบน Facebook')}</a></li>}
              <li><a className="cl-foot-mail" href={`mailto:${BRAND_LINKS.email}`} aria-label={`${tr('อีเมลหาเรา')} ${BRAND_LINKS.email}`}><Mail size={16} aria-hidden="true" />{BRAND_LINKS.email}</a></li>
            </ul>
          </div>
          <div className="cl-foot-col">
            <h2>{tr('ช่วยเหลือ')}</h2>
            <ul>
              <li><button type="button" onClick={() => setHelp('bug')}><Bug size={16} aria-hidden="true" />{tr('แจ้งปัญหา / เสนอไอเดีย')}</button></li>
              <li><button type="button" onClick={() => setHelp('general')}><CircleHelp size={16} aria-hidden="true" />{tr('ส่งความคิดเห็นทั่วไป')}</button></li>
              <li><a href="/guides"><BookOpen size={16} aria-hidden="true" />{tr('ความรู้เรื่องงานและเงิน')}</a></li>
            </ul>
          </div>
        </div>
        <div className="cl-foot-legal">
          <span className="cl-foot-links"><a href="/privacy">{tr('นโยบายความเป็นส่วนตัว')}</a><a href="/terms">{tr('ข้อตกลงการใช้งาน')}</a>
            <button type="button" onClick={openCookieSettings}>{tr('ตั้งค่าคุกกี้')}</button></span>
          <span className="cl-foot-copy">{tr('© 2569 Krarok')}</span>
        </div>
      </footer>
      {help && <HelpForm kind={help} onClose={closeHelp} />}
    </div>
  );
}
