import React from 'react';
import { useReducedMotion } from 'motion/react';
import { Mascot, type MascotAction } from '../../components/mascot/Mascot';
import { apiJson } from '../../services/api';
import { tr } from '../../i18n/tr';
import './memberArrival.css';

// After paying for Plus or Pro (owner, 2026-12-05, chosen from three ideas: "เอาแบบ 3 กับแบบ 2 มารวมกัน ... ชอบที่มันเป็น
// บัตรเครดิต"): the member's own card rises with their member number ("โปรคนที่เท่าไหร่ ... โปรคนแรกของแอป"), lies down as a
// stage, a spotlight finds it, and เลขากระรอก arrives on it in the plan's clothes with the plan's personality:
//  Plus, the eager worker in a white shirt: runs in, hops onto the card, takes a keyboard from behind its back and types,
//    puts it back, brings an invoice up from behind, it is stamped, puts it away, waves.
//  Pro, the boss in a suit: a yellow spotlight, walks in slowly, takes its sunglasses off to look at you and puts them
//    back on, a glint, gold dust, waves.
// At the end it stays, waving under the member's number, until the member taps (owner, 2026-12-05: "ไม่ต้องออกถ้าทุกคน
// ไม่ได้แตะ ... เผื่อทุกคนอยากแคปแล้วแท็กสตอรี่ ... มีแอนิเมชันตัวเลขขึ้นมาด้วยว่าเป็นคนที่เท่าไหร่"): a big number counts up
// above the squirrel, so the screen is worth a screenshot; a tap (or Enter, Space, Escape) sends it to its corner.
// Nothing appears from nowhere: what it holds comes from behind its back and goes back there ("หยิบออกมาจากกระเป๋า ...
// เก็บก็เอาซ่อนเข้าไปข้างหลัง"). Then "สวัสดีครับ คุณ{name}" and it flies to the corner squirrel, as the door scene did.
// The squirrel is never redrawn: the poses are its own, the clothes are drawn over it (MascotOutfit). Pro wears its
// sunglasses from the first step (owner, 2026-12-05: "มันต้องมีแว่นตั้งแต่แรก"): its own pair while it walks, swapped for
// this scene's pair (same place) once it stands, so the paw can take them off. An arm never vanishes: the resting arm
// stays until the raised one has come in, and comes back before it goes (owner: "แขนหายแขนหนึ่ง").

type Tier = 'plus' | 'pro';
type Props = { tier: Tier; name?: string; accountId?: string; target: () => DOMRect | null; onDone: () => void };
type Pose = 'walk' | 'jump' | 'idle' | 'arm' | 'type';

const POSE_ACTION: Record<Pose, MascotAction> = { walk: 'walk', jump: 'jump', idle: 'idle', arm: 'wave', type: 'typing' };
const TWINKLE = 'M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z';
const FLY_FOR = 1100;

function graphemes(text: string): string[] {
  const Segmenter = (Intl as any).Segmenter;
  if (typeof Segmenter === 'function') return Array.from(new Segmenter('th', { granularity: 'grapheme' }).segment(text), (part: any) => part.segment as string);
  return Array.from(text);
}

function Keyboard() {
  return (
    <g>
      <rect x="31" y="70" width="38" height="8" rx="2.2" fill="#3A3F45" />
      <rect x="31" y="70" width="38" height="2" rx="1" fill="#4B5158" />
      {[0, 1, 2, 3, 4, 5].map(i => <rect key={`k${i}`} x={34 + i * 5.4} y="72.6" width="3.6" height="1.6" rx="0.5" fill={i === 3 ? '#F4B63F' : '#6B727A'} className={i === 3 ? 'ma-key' : undefined} />)}
      {[0, 1, 2, 3, 4].map(i => <rect key={`j${i}`} x={36.6 + i * 5.4} y="75" width="3.6" height="1.5" rx="0.5" fill="#6B727A" />)}
    </g>
  );
}

export default function MemberArrival({ tier, name, accountId, target, onDone }: Props) {
  const reduce = useReducedMotion();
  const [flags, setFlags] = React.useState<Record<string, boolean>>({});
  const [pose, setPose] = React.useState<Pose | null>(null);
  const [arm, setArmState] = React.useState<{ deg: number; t: number }>({ deg: 0, t: 0.6 });
  const [kbBack, setKbBack] = React.useState('');
  const [kbFront, setKbFront] = React.useState('');
  const [memberNo, setMemberNo] = React.useState<number | null | undefined>(undefined);
  const [shown, setShown] = React.useState(0);
  const [big, setBig] = React.useState(0);
  const [flight, setFlight] = React.useState<{ x: number; y: number; scale: number } | null>(null);
  const heroRef = React.useRef<HTMLDivElement>(null);
  const done = React.useRef(false);
  const targetRef = React.useRef(target); targetRef.current = target;
  const onDoneRef = React.useRef(onDone); onDoneRef.current = onDone;
  const finish = React.useCallback(() => { if (done.current) return; done.current = true; onDoneRef.current(); }, []);
  const on = (key: string, value = true) => setFlags(prev => (prev[key] === value ? prev : { ...prev, [key]: value }));
  // The 400×640 scene shrinks to fit short or narrow screens.
  // Computers and iPads (744px and wider) show it larger, up to 1.4×; phones never above 1×.
  const fitOf = () => (typeof window === 'undefined' ? 1 : Math.min(window.innerWidth >= 744 ? 1.4 : 1, (window.innerHeight - 24) / 640, (window.innerWidth - 16) / 400));
  const [fit, setFit] = React.useState(fitOf);
  React.useEffect(() => {
    const onResize = () => setFit(fitOf());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Its two typefaces, loaded only for this scene.
  React.useEffect(() => {
    const id = 'krarok-member-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Anuphan:wght@500;700&family=Unbounded:wght@600;800&display=swap';
    document.head.appendChild(link);
  }, []);

  // The member's place among everyone on the plan; the card counts up to it once it is known (no number if unknown).
  React.useEffect(() => {
    let alive = true;
    void apiJson<{ member_no: number | null }>(`/api/billing?member=${tier}`, accountId ? { headers: { 'X-Account-ID': accountId } } : {})
      .then(result => { if (alive) setMemberNo(typeof result?.member_no === 'number' ? result.member_no : null); })
      .catch(() => { if (alive) setMemberNo(null); });
    return () => { alive = false; };
  }, [tier, accountId]);
  React.useEffect(() => {
    if (!flags.count || !memberNo) return;
    if (reduce) { setShown(memberNo); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      setShown(Math.round(memberNo * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [flags.count, memberNo, reduce]);
  // The big number: counts up fast, slows into the member's place and lands with a small bounce.
  React.useEffect(() => {
    if (!flags.badge || !memberNo) return;
    if (reduce) { setBig(memberNo); on('landed'); return; }
    let raf = 0; const t0 = performance.now(); const span = memberNo === 1 ? 700 : 1500;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / span);
      setBig(Math.max(1, Math.round(memberNo * (1 - Math.pow(1 - p, 4)))));
      if (p < 1) raf = requestAnimationFrame(step); else on('landed');
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [flags.badge, memberNo, reduce]);

  const fly = React.useCallback(() => {
    if (done.current) return;
    const from = heroRef.current?.getBoundingClientRect();
    const to = targetRef.current();
    on('leaving');
    if (!from || !to) { window.setTimeout(finish, 600); return; }
    const k = fitOf(); // the flight runs inside the scaled scene
    setFlight({
      x: (to.left + to.width / 2 - (from.left + from.width / 2)) / k,
      y: (to.top + to.height / 2 - (from.top + from.height / 2)) / k,
      scale: Math.max(0.15, Math.min(to.width, to.height) / from.width),
    });
    window.setTimeout(finish, FLY_FOR + 80);
  }, [finish]);

  React.useEffect(() => {
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const setArm = (deg: number, t = 0.6) => setArmState({ deg, t });
    // The arm comes up from the resting paw only when it is used, and goes back down to it.
    const armUp = (deg: number) => { setArm(deg, 0.01); setPose('arm'); on('armctl'); on('lower', false); on('lift'); at(460, () => on('lift', false)); };
    const armDown = (rest: Pose, ms: number) => { on('lift', false); on('lower'); at(400, () => { on('lower', false); on('armctl', false); setPose(rest); }); void ms; };
    if (reduce) {
      setFlags({ on: true, cardIn: true, lay: true, lit: true, shown: true, grounded: true, said: true, done: true, count: true, badge: true, shades: tier === 'pro' });
      setPose('idle');
      at(1200, () => on('waiting'));
      return () => timers.forEach(window.clearTimeout);
    }
    on('on'); on('cardIn');
    if (tier === 'plus') {
      at(850, () => { on('sheen'); on('count'); });
      at(2700, () => { on('lay'); on('lit'); });
      at(3500, () => { setPose('walk'); on('enter'); });
      at(4550, () => setPose('jump'));
      at(5200, () => { on('enter', false); on('shown'); on('grounded'); setPose('idle'); });
      at(5500, () => on('lean'));
      at(5800, () => setKbBack('a'));
      at(6300, () => { setKbBack(''); setKbFront('b'); on('lean', false); });
      at(6800, () => { setKbFront('hold'); setPose('type'); on('sway'); });
      at(8600, () => { on('sway', false); setPose('idle'); on('lean'); setKbFront('c'); });
      at(9050, () => { setKbFront(''); setKbBack('d'); });
      at(9500, () => { setKbBack(''); on('lean', false); });
      at(9900, () => { armUp(0); on('docOn'); });
      at(10600, () => { on('stamped'); on('said'); });
      at(12300, () => { on('docOn', false); on('docOff'); armDown('idle', 0); });
      at(12800, () => { on('docOff', false); on('stamped', false); });
      at(12000, () => on('badge'));
      at(13200, () => { armUp(0); at(480, () => on('armctl', false)); });
      at(14600, () => on('waiting'));
    } else {
      at(1500, () => { on('sheen'); on('count'); });
      at(3500, () => { on('lay'); on('lit'); });
      at(4300, () => { setPose('walk'); on('enter'); });
      at(5600, () => on('grounded'));
      at(6700, () => { on('enter', false); on('shown'); on('shades'); setPose('idle'); });
      at(7100, () => armUp(-35));
      at(7700, () => { on('held'); setArm(6, 0.8); });
      at(9500, () => setArm(-35, 0.8));
      at(10350, () => { on('held', false); armDown('idle', 0); on('glint'); });
      at(10900, () => { on('said'); on('dust'); on('sway'); on('glint', false); });
      at(12200, () => { on('badge'); on('glint', false); });
      at(13000, () => { on('sway', false); armUp(0); at(480, () => on('armctl', false)); });
      at(14400, () => { on('waiting'); on('glint'); });
    }
    return () => timers.forEach(window.clearTimeout);
  }, [tier, reduce, fly, finish]);

  // The greeting: the member's name letter by letter, then a shine runs across it.
  const greetName = name ? tr('คุณ{0}', name) : '';
  const letters = React.useMemo(() => graphemes(greetName), [greetName]);
  React.useEffect(() => {
    if (!flags.said || reduce) return;
    const id = window.setTimeout(() => on('done'), 350 + letters.length * 60 + 700);
    return () => window.clearTimeout(id);
  }, [flags.said, letters.length, reduce]);

  // Once it waits, a tap anywhere (or Enter, Space, Escape) lets it go to its corner.
  const waiting = !!flags.waiting && !flags.leaving;
  React.useEffect(() => {
    if (!waiting) return;
    const onKey = (event: KeyboardEvent) => { if (['Enter', ' ', 'Escape'].includes(event.key)) { event.preventDefault(); fly(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [waiting, fly]);

  const tierName = tier === 'pro' ? 'Pro' : 'Plus';
  const memberLine = memberNo === 1 ? tr('สมาชิก {0} คนแรกของกระรอกตุนเงิน', tierName)
    : memberNo ? tr('สมาชิก {0} คนที่ {1}', tierName, memberNo.toLocaleString('th-TH'))
    : tr('สมาชิก {0} ของกระรอกตุนเงิน', tierName);
  const cls = (base: string, ...keys: string[]) => [base, ...keys.filter(key => flags[key]).map(key => `is-${key}`)].join(' ');
  const heroStyle = { '--ma-arm': `${arm.deg}deg`, '--ma-t': `${arm.t}s` } as React.CSSProperties;

  return (
    <div className={cls(`ma-stage is-${tier}`, 'on', 'lit', 'grounded', 'said', 'done', 'leaving', 'dust', 'waiting')} role="dialog" aria-modal="true"
      aria-label={tr('ยินดีต้อนรับสู่สมาชิก {0}', tierName)} onClick={waiting ? fly : undefined} style={{ '--ma-fit': fit } as React.CSSProperties}>
      <div className="ma-bg" aria-hidden="true" />
      <div className="ma-beam is-l" aria-hidden="true" /><div className="ma-beam is-r" aria-hidden="true" />
      {memberNo ? (
        // Computers and iPads: the member's number fills the stage behind the squirrel (owner, 2026-12-05 picked C).
        <div className={cls('ma-giant', 'badge', 'landed')} aria-live="polite">
          <span className="ma-giant-k">{tr('คุณคือสมาชิก {0} คนที่', tierName)}</span>
          {memberNo === 1 && <span className="ma-giant-first">{tr('คนแรกของกระรอกตุนเงิน')}</span>}
          <b className="ma-giant-n" aria-label={String(memberNo)}
            style={{ fontSize: `min(56vh, ${(92 / (0.82 * memberNo.toLocaleString('th-TH').length + 0.3)).toFixed(1)}vw)` }}>{big.toLocaleString('th-TH')}</b>
        </div>
      ) : null}
      <div className="ma-col">
        <div className="ma-pool" aria-hidden="true" />
        <div className={cls('ma-card', 'cardIn', 'sheen', 'lay')}>
          <div className="ma-card-row"><span>{tr('กระรอกตุนเงิน')}</span><span className="ma-chip" aria-hidden="true" /></div>
          <div className="ma-card-row"><span className="ma-tier">{tier === 'pro' ? 'PRO' : 'PLUS'}</span>{memberNo ? <span className="ma-num">No. {String(shown).padStart(3, '0')}</span> : null}</div>
          <div className="ma-who">{memberLine}{name ? <> · {tr('คุณ{0}', name)}</> : null}</div>
        </div>
        <div className="ma-ground" aria-hidden="true" />
        <div className="ma-flyer" style={flight ? { transform: `translate(${flight.x}px, ${flight.y}px) scale(${flight.scale})`, transition: `transform ${FLY_FOR}ms cubic-bezier(.55,0,.25,1)` } : undefined}>
          <div ref={heroRef} className={cls('ma-hero', 'enter', 'shown', 'armctl', 'lift', 'lower', 'shades', 'held', 'docOn', 'docOff', 'stamped')} style={heroStyle} aria-hidden="true">
            <div className={cls('ma-rig', 'lean')}>
              <svg className="ma-layer" viewBox="0 0 100 100">
                <g className="ma-att"><g className="ma-doc">
                  <rect x="69" y="25" width="16" height="20" rx="1.8" fill="#fff" stroke="#3B2A22" strokeWidth="1" />
                  <path d="M72 29.5h7" stroke="#E65F2B" strokeWidth="1.4" strokeLinecap="round" />
                  <path d="M72 33h10M72 36h10M72 39h6" stroke="#3B2A22" strokeWidth="0.8" strokeLinecap="round" />
                  <g className="ma-stamp"><circle cx="78" cy="38" r="5" fill="none" stroke="#E65F2B" strokeWidth="1.1" /><path d="M75.8 38.2l1.6 1.6 3-3.4" fill="none" stroke="#E65F2B" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></g>
                </g></g>
                <g className={`ma-kb ${kbBack ? `is-${kbBack}` : ''}`}><Keyboard /></g>
              </svg>
              <div className={cls('ma-body', 'sway')}>
                {pose && <Mascot outfit={tier} outfitShades={tier === 'pro' && !flags.shades} mood="happy" action={POSE_ACTION[pose]} typingKit={false} size={210} />}
              </div>
              <svg className="ma-layer" viewBox="0 0 100 100">
                <g className={`ma-kb ${kbFront ? `is-${kbFront}` : ''}`}><Keyboard /></g>
                {tier === 'pro' && <g className="ma-shades">
                  <rect x="35.2" y="42.6" width="11.4" height="7.2" rx="2.4" fill="#1C1817" /><rect x="53.4" y="42.6" width="11.4" height="7.2" rx="2.4" fill="#1C1817" />
                  <path d="M33.6 43.4L66.4 43.4" stroke="#1C1817" strokeWidth="1.3" strokeLinecap="round" />
                  <path d="M37.4 48.4L41.6 43.8M55.6 48.4L59.8 43.8" stroke="#fff" strokeOpacity="0.32" strokeWidth="1.1" strokeLinecap="round" />
                </g>}
              </svg>
            </div>
            {tier === 'pro' && <svg className={cls('ma-glint', 'glint')} viewBox="0 0 24 24"><path d={TWINKLE} /></svg>}
          </div>
        </div>
        {memberNo ? (
          <div className={cls('ma-badge', 'badge', 'landed')} aria-live="polite">
            <span className="ma-badge-k">{tr('คุณคือสมาชิก {0} คนที่', tierName)}</span>
            {memberNo === 1 && <span className="ma-badge-first">{tr('คนแรกของกระรอกตุนเงิน')}</span>}
            <b className="ma-badge-n" aria-label={String(memberNo)} style={{ fontSize: Math.min(230, Math.round(360 / (0.82 * memberNo.toLocaleString('th-TH').length + 0.3))) }}>{big.toLocaleString('th-TH')}</b>
          </div>
        ) : null}
        <div className="ma-words" aria-live="polite">
          <span className="ma-hi">{tr('สวัสดีครับ')}</span>
          {greetName && <h2 className="ma-name" aria-label={greetName}>
            {letters.map((letter, i) => <i key={i} aria-hidden="true" style={{ animationDelay: flags.done ? '0s, .1s' : `${0.35 + i * 0.06}s` }}>{letter}</i>)}
          </h2>}
          <span className="ma-line">{tr('ยินดีต้อนรับสู่สมาชิก {0}', tierName)}</span>
        </div>
        <span className="ma-tap" aria-hidden={!waiting}>{tr('แตะเพื่อไปต่อ')}</span>
      </div>
      {flags.dust && <div className="ma-fx" aria-hidden="true">{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, ['--y' as string]: `${380 + ((i * 53) % 260)}px`, ['--d' as string]: `${3 + ((i * 7) % 25) / 10}s`, animationDelay: `${((i * 11) % 30) / 10}s` }} />)}</div>}
    </div>
  );
}
