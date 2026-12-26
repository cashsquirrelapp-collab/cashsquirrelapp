import React from 'react';
import { PLAN_LIMITS, spaceLabel } from '../../../../../shared/plans';
import { tr, trc, T } from '../../../i18n/tr';
import { LineChatWindow, type ChatThread } from '../v6/LineChatWindow';
import { Me } from '../v6/lineParts';
import { useMedia } from '../v6/useMedia';
import { DropCard, PhoneScreen, Shot } from './Frames';
import { keep } from './keep';
import { LiveSquirrel } from './LiveSquirrel';
import { gsap, ON_PHONES, ON_WIDE, ScrollTrigger, useGSAP } from './motion';
import type { SquirrelPose } from './SiteSquirrel';
import { VIEWS, type View } from './views';

// One day of a freelancer (owner, 2026-12-22: "One storyline, not a set of separate features ... Scrolling down should feel like a short
// film"): one job from the client's message to the tax paper, on one phone whose clock moves the day on. The same job, client and
// figures all the way: 9,000 for three clips, the third round of edits 500, so 9,500, less 3% withheld (285) = 9,215 received.
// The chats are the cards the server really sends (scripts/make-landing-line-samples.mts), the app's pages real pictures
// (scripts/landing/planner-shots.ts). Krarok reminds the person; the person sends the QR and talks to the client.
//
// Computers and iPads: the words scroll and the phone stays, changing from one scene to the next. Phones: each scene is a tile of its own,
// its words over its own phone. The tiles take the light of the day: pale in the morning, brick at sunset, dark brown at night, and the
// board, the main thing the page sells, on brick. Each scene comes in with the scroll and does one thing of its own when it is there:
// messages arrive, the job drops into the board, the phone buzzes at 16:30, coins jump when the money lands (v7.css, "motion").
type Scene = {
  id: string; time: string; title: string[]; line: string; plan?: [string, ...(string | number)[]]; pose: SquirrelPose;
  /** On phones: how much of the phone's screen is shown (of 888), so short chats leave no empty screen. */
  cut?: number;
  /** The tile's colour: morning when left out. */
  day?: 'board' | 'sunset' | 'night';
  show: { chat: ChatThread } | { client: true } | { views: true } | { shot: string; alt: string };
};
const SCENES: Scene[] = [
  { id: 'come', time: '09:12', title: [T('รับงานผ่านแชต')], line: T('ลูกค้าติดต่อและตกลงราคาตามปกติ'), pose: 'stand', cut: 430, show: { client: true } },
  { id: 'note', time: '09:15', title: [T('แจ้งเลขาเพียง'), T('ประโยคเดียว')], line: T('เลขาบันทึกงานและยอดเงิน พร้อมตั้งการแจ้งเตือนกำหนดส่งใน LINE'), plan: [T('แพ็กเกจ Free ตั้งการแจ้งเตือนได้ {0} ครั้งต่อเดือน'), PLAN_LIMITS.free.timedRemindersPerMonth ?? 0], pose: 'check', cut: 752, show: { chat: 'storyTake' } },
  { id: 'board', time: '09:16', title: [T('งานแสดงบนบอร์ดทันที')], line: T('ติดตามได้ว่างานใดอยู่ระหว่างรับบรีฟ ดำเนินการ หรือส่งมอบแล้ว'), pose: 'wave', cut: 604, day: 'board', show: { views: true } },
  { id: 'edit', time: '14:20', title: [T('ลูกค้าขอแก้ไขเพิ่ม'), T('ยอดเงินปรับอัตโนมัติ')], line: T('ตกลงแก้ไขโดยไม่คิดค่าบริการ 2 ครั้ง ครั้งที่ 3 คิด 500 บาท ยอดรวมจึงเป็น 9,500 บาท'), pose: 'check', cut: 784, show: { shot: 'phone-edit', alt: T('หน้างานตัดคลิปโปรโมตบนมือถือ แก้ 3 ครั้ง คิดเงินเพิ่ม 500 บาท ยอดเป็น 9,500 บาท') } },
  { id: 'send', time: '16:30', title: [T('ถึงกำหนดส่งงาน'), T('เลขาแจ้งเตือนใน LINE')], line: T('ยืนยันการส่งงานด้วยปุ่มเดียว และตั้งการแจ้งเตือนวันรับชำระต่อได้'), pose: 'wave', cut: 610, show: { chat: 'storySend' } },
  { id: 'chase', time: '17:45', title: [T('ติดตามยอดค้างรับ'), T('ได้ครบทุกงาน')], line: T('สร้าง QR พร้อมยอดชำระในแชต แล้วส่งต่อให้ลูกค้าได้ทันที'), pose: 'wave', cut: 690, show: { chat: 'storyChase' } },
  { id: 'paid', time: '18:20', title: [T('ได้รับชำระเรียบร้อย')], line: T('เลขาบันทึกยอดที่ได้รับจริงและภาษีหัก ณ ที่จ่ายให้ครบถ้วน'), pose: 'baht', cut: 690, day: 'sunset', show: { chat: 'storyPaid' } },
  { id: 'tax', time: '20:05', title: [T('ถึงกำหนดยื่นภาษี'), T('เอกสารพร้อมใช้งาน')], line: T('ส่งภาพหนังสือรับรอง 50 ทวิในแชต เลขาจัดเก็บไว้กับงานที่เกี่ยวข้อง'), plan: [T('พื้นที่เก็บไฟล์ Free {0} · ผู้ช่วยภาษีอยู่ใน Pro'), spaceLabel(PLAN_LIMITS.free.vaultBytes)], pose: 'check', cut: 660, day: 'night', show: { chat: 'storyTax' } },
];

/** The client's own chat with the person: Krarok is not in it. */
function ClientChat() {
  const Client = ({ children, at }: { children: React.ReactNode; at: string }) => (
    <div className="fx6-bot"><span className="fx6-avatar v7-client" aria-hidden="true">{tr('ก')}</span><div className="fx6-says"><div className="fx6-says-text">{children}</div></div><span className="fx6-time">{at}</span></div>
  );
  return (
    <LineChatWindow contact={{ name: tr('ร้านกาแฟดี'), icon: <span className="v7-client" aria-hidden="true">{tr('ก')}</span> }}>
      <Client at="09:08">{tr('สวัสดีค่ะ อยากให้ตัดคลิปโปรโมต 3 คลิป ใช้เย็นนี้เลย ทันไหมคะ')}</Client>
      <Me at="09:10">{tr('ทันครับ 9,000 บาท แก้ฟรี 2 ครั้ง หลังจากนั้นครั้งละ 500')}</Me>
      <Client at="09:11">{tr('ตกลงค่ะ ขอไฟล์ก่อน 4 โมงครึ่งนะคะ')}</Client>
      <Me at="09:12">{tr('ได้เลยครับ')}</Me>
    </LineChatWindow>
  );
}

function Screen({ scene, view }: { scene: Scene; view: View }) {
  const { show, time } = scene;
  if ('views' in show || 'shot' in show) {
    return (
      <PhoneScreen time={time} className="v7-stack" tone={'views' in show && view === 'board' ? 'board' : 'app'}>
        {'shot' in show
          ? <Shot name={show.shot} phone className="is-on" alt={tr(show.alt)} />
          : <>{VIEWS.map(item => <Shot key={item.id} name={item.phone} phone className={item.id === view ? 'is-on' : undefined} alt={tr('หน้าตารางงานแบบ{0}บนมือถือ', phoneName(item))} />)}{view === 'board' && <DropCard />}</>}
      </PhoneScreen>
    );
  }
  return <PhoneScreen time={time} tone="chat"><div className="v7-chat cs6-inline">{'client' in show ? <ClientChat /> : <LineChatWindow thread={show.chat} />}</div></PhoneScreen>;
}
const phoneName = (item: (typeof VIEWS)[number]) => (item.phoneName ? trc('schedule', item.phoneName) : tr(item.name));

/** Krarok's coins jumping out from behind the phone when the money is in. */
const Coins = () => <span className="v7-coins" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(at => <img key={at} src="/kv/symbol.svg" alt="" />)}</span>;

export function Story() {
  const wide = useMedia('(min-width: 744px)');
  const [now, setNow] = React.useState(0);
  const [view, setView] = React.useState<View>('board');
  const list = React.useRef<HTMLOListElement>(null);
  // The last scene whose words have reached the middle of the screen is the one on the phone. Counted from the top of the page, so
  // a jump past the story (a press on ราคา in the menu) leaves its last scene there, not its first.
  React.useEffect(() => {
    const steps = list.current;
    if (!wide || !steps || typeof IntersectionObserver === 'undefined') return;
    const reached = new Set<number>();
    const watch = new IntersectionObserver(entries => {
      entries.forEach(entry => { const at = Number((entry.target as HTMLElement).dataset.at); if (entry.isIntersecting) reached.add(at); else reached.delete(at); });
      setNow(Math.max(0, ...reached));
    }, { rootMargin: '1000000px 0px -50% 0px' });
    [...steps.children].forEach(step => watch.observe(step));
    return () => watch.disconnect();
  }, [wide]);
  // The board's tile stays while its four views go by: where it stops depends on its height (v7.css, --tile-h).
  React.useEffect(() => {
    const tile = list.current?.querySelector<HTMLElement>('.v7-tile.is-held');
    if (wide || !tile || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => { tile.style.setProperty('--tile-h', `${tile.offsetHeight}px`); ScrollTrigger.refresh(); });
    watch.observe(tile);
    return () => watch.disconnect();
  }, [wide]);

  useGSAP(() => {
    const steps = list.current;
    if (!steps) return;
    const mm = gsap.matchMedia();
    mm.add(ON_PHONES, () => {
      ([...steps.children] as HTMLElement[]).forEach(scene => {
        const tile = scene.querySelector<HTMLElement>('.v7-tile'), phone = scene.querySelector<HTMLElement>('.v7-scene-phone'), rise = scene.querySelector<HTMLElement>('.v7-rise');
        if (!tile || !phone || !rise) return;
        // the tile grows to its size, its words come up one after another, the phone stands up out of the tile
        gsap.fromTo(tile, { scale: 0.88 }, { scale: 1, ease: 'none', transformOrigin: '50% 0%', scrollTrigger: { trigger: scene, start: 'top bottom', end: 'top 48%', scrub: 0.4 } });
        gsap.fromTo(scene.querySelectorAll('.v7-scene-words > *'), { y: at => 34 + at * 30 }, { y: 0, ease: 'power1.out', scrollTrigger: { trigger: scene, start: 'top 98%', end: 'top 56%', scrub: 0.4 } });
        gsap.fromTo(rise, { y: 190, scale: 0.9, rotationX: 20, transformPerspective: 900 }, { y: 0, scale: 1, rotationX: 0, ease: 'power1.out', transformOrigin: '50% 0%', scrollTrigger: { trigger: phone, start: 'top bottom', end: 'top 54%', scrub: 0.4 } });
        // its own moment, once: when the phone is up, or on the board when the place for the card is on the screen
        const place = scene.querySelector<HTMLElement>('.v7-drop i');
        ScrollTrigger.create({ trigger: place ?? phone, start: place ? 'top 96%' : 'top 58%', once: true, onEnter: () => scene.classList.add('is-live') });
        // messages arrive as the chat comes up the screen; the first is there from the start, so the chat is never empty
        const said = [...scene.querySelectorAll<HTMLElement>('.lc6-thread > *')].slice(1);
        if (!said.length) return;
        gsap.set(said, { opacity: 0, scale: 0.8, y: 22, transformOrigin: (_, el: HTMLElement) => (el.classList.contains('fx6-me') || el.style.justifyContent === 'flex-end' ? '100% 100%' : '0% 100%') });
        ScrollTrigger.batch(said, { start: 'top 90%', once: true, onEnter: group => gsap.to(group, { opacity: 1, scale: 1, y: 0, duration: 0.55, ease: 'back.out(1.6)', stagger: 0.16, clearProps: 'opacity,transform' }) });
      });
      // บอร์ด, ปฏิทิน, รายการ, ไทม์ไลน์ in turn while the tile stays; the board, where the job drops in, for longest
      const tile = steps.querySelector<HTMLElement>('.v7-tile.is-held'), scene = tile?.closest<HTMLElement>('.v7-scene');
      if (tile && scene) {
        let last = 0;
        const top = () => parseFloat(getComputedStyle(tile).top) || 0;
        ScrollTrigger.create({ trigger: scene, start: () => `top top+=${top()}`, end: () => `bottom top+=${top() + tile.offsetHeight}`, invalidateOnRefresh: true,
          onUpdate: self => { const at = Math.min(VIEWS.length - 1, Math.max(0, Math.floor((self.progress - 0.37) / 0.21) + 1)); if (at !== last) { last = at; setView(VIEWS[at].id); } } });
      }
      return () => [...steps.children].forEach(scene => scene.classList.remove('is-live'));
    });
    // Beside the phone that stays, the words come up to the middle and let the next ones take over.
    mm.add(ON_WIDE, () => {
      steps.querySelectorAll<HTMLElement>('.v7-scene-words').forEach((words, at, all) => {
        const scene = words.closest('.v7-scene');
        if (at > 0) gsap.fromTo(words, { scale: 0.86, y: 40 }, { scale: 1, y: 0, ease: 'none', transformOrigin: '0% 50%', scrollTrigger: { trigger: scene, start: 'top 90%', end: 'center 56%', scrub: 0.4 } });
        if (at < all.length - 1) gsap.fromTo(words, { scale: 1, y: 0 }, { scale: 0.86, y: -40, ease: 'none', immediateRender: false, transformOrigin: '0% 50%', scrollTrigger: { trigger: scene, start: 'center 44%', end: 'bottom 10%', scrub: 0.4 } });
      });
    });
    return () => mm.revert();
  }, { dependencies: [wide], revertOnUpdate: true });

  const tabs = (
    <div className="v7-tabs is-phone" role="group" aria-label={tr('มุมมองของตารางงาน')}>
      {VIEWS.map(item => <button key={item.id} type="button" aria-pressed={item.id === view} onClick={() => setView(item.id)}>{phoneName(item)}</button>)}
    </div>
  );
  return (
    <section id="cl-story" className="v7-story" aria-labelledby="cl-story-title">
      <div className="cl-head">
        <h2 id="cl-story-title"><span className="gl-nw">{trc('story', 'หนึ่งวันของฟรีแลนซ์')}</span><wbr /> <span className="gl-nw">{trc('story', 'ที่มีเลขากระรอก')}</span></h2>
      </div>
      <div className="v7-film">
        <ol className="v7-scenes" ref={list}>
          {SCENES.map((scene, at) => {
            const views = 'views' in scene.show;
            const words = (
              <div className="v7-scene-words">
                <time className="gl-num" dateTime={`2026-12-14T${scene.time}+07:00`}>{scene.time}</time>
                <h3>{scene.title.map((part, n) => <React.Fragment key={part}>{n > 0 && <><wbr /> </>}<span className="gl-nw">{tr(part)}</span></React.Fragment>)}</h3>
                <p>{keep(tr(scene.line))}</p>
                {wide && views && tabs}
                {scene.plan && <small className="v7-scene-plan">{tr(scene.plan[0], ...scene.plan.slice(1))}</small>}
              </div>
            );
            return (
              <li key={scene.id} data-at={at} data-scene={scene.id} className={`v7-scene${wide && at === now ? ' is-now' : ''}`}>
                {wide ? words : (
                  <>
                    <div className={`v7-tile${views ? ' is-held' : ''}`} data-day={scene.day}>
                      {words}
                      <div className="v7-scene-phone" style={scene.cut ? { '--cut': scene.cut } as React.CSSProperties : undefined}>
                        <div className="v7-rise">
                          {scene.id === 'paid' && <Coins />}
                          <LiveSquirrel pose={scene.pose} enter={at === 0 ? 'walk' : 'climb'} className="v7-scene-sq" />
                          <div className={scene.cut ? 'v7-scene-cut' : undefined}><Screen scene={scene} view={view} /></div>
                        </div>
                      </div>
                      {views && <div className="v7-tile-foot">{tabs}</div>}
                    </div>
                    {views && <div className="v7-hold" aria-hidden="true" />}
                  </>
                )}
              </li>
            );
          })}
        </ol>
        {wide && (
          <div className="v7-stage">
            <div className="v7-stage-in" data-day={SCENES[now].day}>
              <LiveSquirrel pose={SCENES[now].pose} enter="jump" className="v7-stage-sq" />
              <div className="v7-stage-phones">
                {SCENES.map((scene, at) => <div key={scene.id} className={`v7-stage-phone${at === now ? ' is-on' : ''}`} aria-hidden={at !== now} data-scene={scene.id}>{scene.id === 'paid' && <Coins />}<Screen scene={scene} view={view} /></div>)}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
