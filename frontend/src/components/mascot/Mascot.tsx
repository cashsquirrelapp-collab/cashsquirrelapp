import React from 'react';
import { isChristmas } from '../../features/season/season';
import { MascotOutfit, type MascotOutfitName } from './MascotOutfit';
import { useAssistantOutfit } from './assistantOutfit';
import { PRO_GEAR_CSS, ProGearBack, ProGearDefs, ProGearFront } from './MascotProGear';

export type MascotMood =
  | 'happy'
  | 'alert'
  | 'celebrate'
  | 'sleepy'
  | 'wave'
  | 'proud'
  | 'thinking'
  | 'worried'
  | 'relieved'
  | 'excited'
  | 'received-money'
  | 'checking'
  | 'waiting'
  | 'error'
  /** Being petted: the happy colours with the closed "^ ^" eyes celebrate already uses. */
  | 'blissful'
  /** Something did not work (owner, 2026-11-23: "ทำหน้าเสียใจ ไม่ใช่โกรธ"): the usual brown, round eyes looking down,
   *  brows raised in the middle, a small frown and one tear. Only the face changes. */
  | 'sad';

export type MascotAction =
  | 'idle'
  | 'wave'
  | 'hold-coin'
  | 'hold-baht'
  | 'hold-calendar'
  | 'hold-document'
  | 'hold-phone'
  | 'celebrate'
  | 'sleep'
  /** Both paws tapping a little keyboard, a document filling in beside it (loading documents). */
  | 'typing'
  /** The hold-baht arm raising a round red sign with a white cross (confirming a deletion). */
  | 'hold-cross'
  /** The same arm raising a round green sign with a white tick (owner, 2026-11-23: good news shows a tick, as bad
   *  news shows the cross). Only the sign is new; the squirrel is unchanged. */
  | 'hold-check'
  /** Walking toward you: the feet take turns stepping, the body shifts its weight and the paws swing (owner,
   *  2026-10-23: legs that really walk, like a person). Only the existing shapes move. */
  | 'walk'
  /** One real jump: crouch, push off, feet tucked in the air, feet out to land, a small squash. */
  | 'jump';

export type MascotProp = 'none' | 'coin' | 'calendar' | 'document' | 'phone' | 'clipboard' | 'chart' | 'warning';

interface MascotProps {
  mood?: MascotMood;
  action?: MascotAction;
  prop?: MascotProp;
  animated?: boolean;
  className?: string;
  size?: number | 'sm' | 'md' | 'lg';
  /** Crop of the 100x100 artwork (e.g. a tighter square for icons). The drawing never changes. */
  viewBox?: string;
  /** An outfit drawn over the unchanged squirrel: 'pro' is เลขากระรอก's headset, aura and star (MascotProGear).
   *  'pro-front' is the same outfit without the aura and ring behind it, for the squirrel climbing out of its ring.
   *  'headset' is the headset alone at any size (no aura, ring, star or sparkles): the formal look on computers. */
  gear?: 'none' | 'pro' | 'pro-front' | 'headset';
  /** A plan's clothes over the unchanged squirrel (MascotOutfit): Plus's shirt, glasses and tie, Pro's suit and sunglasses.
   *  Left out, an assistant squirrel (any gear) wears the account's plan outfit. With clothes on there is no headset:
   *  it is the plan's character from the arrival (owner, 2026-12-05: "จะใส่หูฟังทำแปะอะไร ... แว่นดำหายไปไหน"). */
  outfit?: MascotOutfitName | 'none';
  /** Pro's sunglasses (default on); the member arrival draws its own pair to take off once it stands still. */
  outfitShades?: boolean;
  /** false hides the thinking face's three trailing thought dots (owner, 2026-10-27, for เลขากระรอก's window). */
  thoughtDots?: boolean;
  /** false leaves out the typing pose's little keyboard and paper (props, not the squirrel), for a screen of the page's
   *  own in front of it: the Credit Radar's hologram (owner, 2026-10-30). */
  typingKit?: boolean;
  /** For 'wave' and 'typing': how far the arm has come from resting (0) to the pose (1), so a scene can move it there
   *  smoothly instead of switching (owner, 2026-12-09: "อยู่เฉยก็ยกแขนขึ้นมาแบบรวดเร็ว ... ต้องมีมูฟเมนต์ที่ดี"). Nothing new
   *  is drawn: the frames in between blend the resting arm into the pose's own arm. Left out, the pose as always. */
  armBlend?: number;
  /** The happy eyes look left and right now and then, as if checking something (the Credit Radar, owner 2026-10-30:
   *  "มองซ้ายมองขวาแล้วก็พิมพ์"). Only the eyes move. */
  glance?: boolean;
  /** Chest up, for a round profile picture (owner, 2026-12-06: "เห็นน้องในระดับอก ... ใส่ชุดสูท หรือแต่งตามธีม"): the
   *  same head, ears, face and the plan's clothes (Pro suit, Plus shirt, Free its own fur); the tail, arms, feet, shadow
   *  and props are simply not drawn. Nothing is redrawn. Pair it with PORTRAIT_VIEWBOX. */
  portrait?: boolean;
  /** A class for the round eyes (happy moods), so a page can move where the squirrel looks, e.g. toward a box. */
  eyesClassName?: string;
}

/** The crop that frames `portrait`: from the ear tips down to the chest (the tie), centred. */
export const PORTRAIT_VIEWBOX = '22 15 56 56';

const SIZE_PRESETS: Record<'sm' | 'md' | 'lg', number> = { sm: 48, md: 88, lg: 140 };

// Color presets based on mood. New moods reuse an existing base palette (character lock:
// body/head/ear/tail/belly shapes never change across moods, only color + face + pose do)
// and only shift the accessory tint so each reads as a distinct, purposeful state. Exported so MascotClimb's
// paws wear the same fur.
export function mascotColors(mood: MascotMood) {
  switch (mood) {
    case 'alert':
      return {
        body: '#C17817', // Caramel Orange
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#9E5B0F',
        accessory: '#A63F1B',
      };
    case 'celebrate':
      return {
        body: '#E65F2B', // Vibrant brand acorn orange
        belly: '#FBF2E4',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#A63F1B',
        accessory: '#C17817',
      };
    case 'sleepy':
      return {
        body: '#7A5C43', // Hazelnut slate brown
        belly: '#F5EFE6',
        cheeks: '#CBD5E1',
        eyes: '#3D2314',
        tail: '#5C4430',
        accessory: '#94A3B8',
      };
    case 'wave':
      return {
        body: '#C27A3F', // Warm squirrel brown-orange
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419',
        accessory: '#F59E0B',
      };
    case 'proud':
      return {
        body: '#D97706', // Rich golden caramel
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#92400E',
        accessory: '#F59E0B',
      };
    case 'thinking':
      return {
        body: '#C27A3F',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419',
        accessory: '#94A3B8', // neutral slate, matches a thought/question mark
      };
    case 'worried':
      return {
        body: '#C17817',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#9E5B0F',
        accessory: '#60A5FA', // cool blue sweat-drop tint
      };
    case 'relieved':
      return {
        body: '#C27A3F',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419',
        accessory: '#86EFAC', // soft green, tension resolved
      };
    case 'excited':
      return {
        body: '#E65F2B',
        belly: '#FBF2E4',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#A63F1B',
        accessory: '#EAB308',
      };
    case 'received-money':
      return {
        body: '#D97706',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#92400E',
        accessory: '#EAB308',
      };
    case 'checking':
      return {
        body: '#C27A3F',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419',
        accessory: '#94A3B8',
      };
    case 'waiting':
      return {
        body: '#C27A3F',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419',
        accessory: '#C17817',
      };
    case 'error':
      return {
        body: '#C17817',
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#9E5B0F',
        accessory: '#EF4444',
      };
    case 'happy':
    default:
      return {
        body: '#C27A3F', // Warm squirrel brown-orange
        belly: '#FDF6EC',
        cheeks: '#FCA5A5',
        eyes: '#3D2314',
        tail: '#7A4419', // Chestnut brown
        accessory: '#C17817',
      };
  }
}

/** The sleeve of a plan outfit (Pro's dark suit, Plus's white shirt) or the squirrel's own fur, and its edge. */
function sleeveColours(wear: 'plus' | 'pro' | undefined, body: string) {
  return {
    sleeve: wear === 'pro' ? '#3A2A22' : wear === 'plus' ? '#FBF6EF' : body,
    sleeveEdge: wear === 'pro' ? '#120C09' : wear === 'plus' ? '#D9C6B2' : undefined,
  };
}

/** An arm as one curve (start at the shoulder, two controls, the end at the paw), its width and its paw (centre, radii). */
type ArmShape = { c: number[]; w: number; paw: [number, number, number, number] };
// The resting arms in a plan outfit: a long sleeve from inside the shoulder down to the paw, kept inside the body's
// outline, and the paw the squirrel always had (34,64 / 66,64). The poses' own arms, as drawn below.
const REST_L: ArmShape = { c: [32.7, 58.8, 33.1, 60.4, 33.6, 61.8, 34.2, 63.4], w: 4.8, paw: [34, 64, 3.5, 3.5] };
const REST_R: ArmShape = { c: [67.3, 58.8, 66.9, 60.4, 66.4, 61.8, 65.8, 63.4], w: 4.8, paw: [66, 64, 3.5, 3.5] };
const WAVE_R: ArmShape = { c: [64, 62, 68, 56, 73, 49, 76, 46], w: 5, paw: [76, 46, 4.5, 4.5] };
const TYPE_L: ArmShape = { c: [36, 61, 37, 65, 39, 68, 41, 70], w: 4, paw: [41.5, 71, 3.6, 2.6] };
const TYPE_R: ArmShape = { c: [64, 61, 63, 65, 61, 68, 59, 70], w: 4, paw: [58.5, 71, 3.6, 2.6] };
const armPath = (c: number[]) => `M${c[0]} ${c[1]}C${c[2]} ${c[3]} ${c[4]} ${c[5]} ${c[6]} ${c[7]}`;

/** The arm part way (t: 0..1) from `a` to `b`: the paw goes round the shoulder the short way, and the curve keeps its
 *  shape along the way. `swing`: the arm turns out first and reaches after, so a raised paw rises in one arc from the
 *  side instead of dipping. */
function blendArm(a: ArmShape, b: ArmShape, t: number, swing = false): ArmShape {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const lerp = (x: number, y: number) => x + (y - x) * t;
  // each shape in its own frame: along the shoulder-to-paw line (u) and across it (v), as fractions of its length
  const frame = (s: ArmShape) => {
    const [sx, sy] = s.c, dx = s.c[6] - sx, dy = s.c[7] - sy, len = Math.hypot(dx, dy) || 1;
    const local = (x: number, y: number) => [((x - sx) * dx + (y - sy) * dy) / (len * len), ((y - sy) * dx - (x - sx) * dy) / (len * len)];
    return { sx, sy, len, angle: Math.atan2(dy, dx), c1: local(s.c[2], s.c[3]), c2: local(s.c[4], s.c[5]), paw: local(s.paw[0], s.paw[1]) };
  };
  const fa = frame(a), fb = frame(b);
  let turn = fb.angle - fa.angle;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  const turned = swing ? 1 - (1 - t) * (1 - t) : t, reached = swing ? t * t : t;
  const angle = fa.angle + turn * turned, len = fa.len + (fb.len - fa.len) * reached, sx = lerp(fa.sx, fb.sx), sy = lerp(fa.sy, fb.sy);
  const dx = Math.cos(angle) * len, dy = Math.sin(angle) * len;
  const place = (p: number[], q: number[]) => { const u = lerp(p[0], q[0]), v = lerp(p[1], q[1]); return [sx + u * dx - v * dy, sy + u * dy + v * dx]; };
  const round = (n: number) => Math.round(n * 100) / 100;
  const [c1x, c1y] = place(fa.c1, fb.c1), [c2x, c2y] = place(fa.c2, fb.c2), [px, py] = place(fa.paw, fb.paw);
  return {
    c: [sx, sy, c1x, c1y, c2x, c2y, sx + dx, sy + dy].map(round),
    w: round(lerp(a.w, b.w)),
    paw: [round(px), round(py), round(lerp(a.paw[2], b.paw[2])), round(lerp(a.paw[3], b.paw[3]))],
  };
}

/** A paw over an edge for `portrait` (owner, 2026-12-06: the squirrel peeks over the ask box and points at it): a short
 *  sleeve (the plan's outfit, or fur) and the round paw the full drawing uses, hanging down over the edge. Drawn on its
 *  own so it can sit in front of the box the squirrel hides behind. `unit` is px per drawing unit. */
export function MascotPaw({ outfit = 'none', unit, mood = 'happy' }: { outfit?: 'plus' | 'pro' | 'none'; unit: number; mood?: MascotMood }) {
  const { body } = mascotColors(mood);
  const { sleeve, sleeveEdge } = sleeveColours(outfit === 'none' ? undefined : outfit, body);
  const d = 'M5 1.6V6.2';
  return (
    <svg width={10 * unit} height={12.5 * unit} viewBox="0 0 10 12.5" fill="none" aria-hidden="true">
      {sleeveEdge && <path d={d} stroke={sleeveEdge} strokeWidth={6.2} strokeLinecap="round" />}
      <path d={d} stroke={sleeve} strokeWidth={4.8} strokeLinecap="round" />
      <circle cx="5" cy="8.6" r="3.6" fill={body} />
    </svg>
  );
}

export function Mascot({
  mood = 'happy',
  action = 'idle',
  prop = 'none',
  animated = true,
  className = '',
  size = 120,
  viewBox = '0 0 100 100',
  gear = 'none',
  outfit,
  outfitShades,
  typingKit = true,
  armBlend,
  glance = false,
  thoughtDots = true,
  portrait = false,
  eyesClassName,
}: MascotProps) {
  const resolvedSize = typeof size === 'number' ? size : SIZE_PRESETS[size];
  // Each drawing gets its own gradient ids, so a hidden copy never breaks another one's colours.
  const gearUid = `mpg${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const hasGear = gear !== 'none';
  const fullGear = resolvedSize >= 40;

  const colors = mascotColors(mood);
  const planOutfit = useAssistantOutfit();
  const wear = outfit === 'none' ? undefined : outfit ?? (gear !== 'none' ? planOutfit ?? undefined : undefined);
  // With a plan outfit on, the arms wear its sleeves (owner, 2026-12-05: a suit has long sleeves): Pro's dark suit,
  // Plus's white shirt. Only the colour of the arm strokes changes; the paws stay the squirrel's own.
  // A sleeve has an edge, so a dark sleeve still shows over the dark jacket (owner, 2026-12-05: "แขนหาย").
  const { sleeve, sleeveEdge } = sleeveColours(wear, colors.body);

  // Animation CSS injected into a local style tag to keep tail-wagging simple, performant, and reliable
  const tailAnimationClass = animated ? 'squirrel-tail-wag' : '';
  const eyesAnimationClass = mood === 'sleepy' ? '' : (animated ? 'squirrel-blink' : '');
  const isWaveAction = action === 'wave' || (action === 'idle' && mood === 'wave');
  const isCelebrateAction = action === 'celebrate';
  const isHoldAction = action === 'hold-coin' || action === 'hold-baht' || action === 'hold-calendar' || action === 'hold-document' || action === 'hold-phone';
  const isTypingAction = action === 'typing';
  // Walking and jumping move the existing shapes in groups: the body (with the tail, face, arms and outfit),
  // each foot, each paw and the shadow. Nothing is redrawn.
  const rig = animated && (action === 'walk' || action === 'jump') ? action : null;
  const rigClass = (part: string) => (rig ? `squirrel-${rig}-${part}` : undefined);
  // the body group keeps a name of its own when it is not walking or jumping, so a scene can ease it (MemberArrival)
  const bodyClass = rigClass('body') ?? 'squirrel-body';
  // Holding the ฿ coin (the logo pose) fills the paw, so the mood's floating accessory is dropped.
  const santaHat = resolvedSize >= 28 && viewBox === '0 0 100 100' && isChristmas();
  const showMoodAccessory = action !== 'hold-baht' && action !== 'hold-check' && !isTypingAction;

  // The sleeves grow out of the clothes (owner, 2026-12-09: "แขนตัวทุกอย่างต้องเชื่อมกันไม่ตัด"). An arm that comes out of
  // the jacket or shirt (resting, raised, waving) has its edge drawn under the clothes, so the edge shows only where the
  // sleeve is over fur or in the air and the sleeve runs on from the clothes with no seam. An arm in front of the clothes
  // (typing, hands on the hips) keeps its edge on top so it still shows, minus the rounded end at the shoulder.
  // A pose's arm part way from resting (armBlend), for a scene that moves it there.
  const blend = armBlend === undefined ? 1 : Math.max(0, Math.min(1, armBlend));
  const proudIdle = action === 'idle' && mood === 'proud';
  const raisedR = isCelebrateAction || isHoldAction || action === 'hold-cross' || action === 'hold-check';
  const typeL = isTypingAction ? blendArm(REST_L, TYPE_L, blend) : null;
  const typeR = isTypingAction ? blendArm(REST_R, TYPE_R, blend) : null;
  const waveR = isWaveAction ? blendArm(REST_R, WAVE_R, blend, true) : null;
  // [path, width, edge on top (0..1)] of the sleeve on each side
  const sleeveL: [string, number, number] = typeL ? [armPath(typeL.c), typeL.w, blend] : isCelebrateAction ? ['M36 60C32 55 30 50 30 46', 4, 0]
    : proudIdle ? ['M34 62C30 63 32 68 35 66', 3.5, 1] : [armPath(REST_L.c), REST_L.w, 0];
  const sleeveR: [string, number, number] = typeR ? [armPath(typeR.c), typeR.w, blend] : waveR ? [armPath(waveR.c), waveR.w, 0]
    : raisedR ? ['M64 60C68 55 70 50 70 46', 4, 0] : proudIdle ? ['M66 62C70 63 68 68 65 66', 3.5, 1] : [armPath(REST_R.c), REST_R.w, 0];
  const tapClass = (side: 'l' | 'r') => (animated && isTypingAction && blend >= 1 ? `squirrel-type-${side}` : '');
  const sleeveFill = ([d, width]: [string, number, number]) => <path d={d} stroke={sleeve} strokeWidth={width} strokeLinecap="round" />;
  // The edge on top of the clothes, without its rounded end at the shoulder (a circle a little behind that end takes it).
  const sleeveTopEdge = ([d, width, show]: [string, number, number], slot: string) => {
    if (!sleeveEdge || show <= 0) return null;
    const [x0, y0, x1, y1] = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const along = Math.hypot(x1 - x0, y1 - y0) || 1, half = width / 2, id = `${gearUid}-join-${slot}`;
    const cx = x0 - ((x1 - x0) / along) * half * 0.5, cy = y0 - ((y1 - y0) / along) * half * 0.5;
    return (
      <>
        <mask id={id} maskUnits="userSpaceOnUse" x="-60" y="-60" width="220" height="220">
          <rect x="-60" y="-60" width="220" height="220" fill="#fff" /><circle cx={cx} cy={cy} r={half * 1.5 + 0.9} fill="#000" />
        </mask>
        <path d={d} stroke={sleeveEdge} strokeWidth={width + 1.4} strokeLinecap="round" mask={`url(#${id})`} opacity={show < 1 ? show : undefined} />
      </>
    );
  };
  // The sleeve over the clothes: its top edge if it has one, then the sleeve. Without clothes, the fur arm as always.
  const arm = (side: 'l' | 'r') => {
    const s = side === 'l' ? sleeveL : sleeveR;
    return <>{sleeveTopEdge(s, side)}{sleeveFill(s)}</>;
  };
  const paw = (shape: ArmShape) => <ellipse cx={shape.paw[0]} cy={shape.paw[1]} rx={shape.paw[2]} ry={shape.paw[3]} fill={colors.body} />;
  // With clothes on, a resting arm is a long sleeve from the shoulder down to the paw (owner, 2026-12-05: "สูทแขนยาว ...
  // เสื้อเชิ้ตก็แขนยาว"); without, the paw alone as always.
  const restL = <>{wear && sleeveFill([armPath(REST_L.c), REST_L.w, 0])}{paw(REST_L)}</>;
  const restR = <>{wear && sleeveFill([armPath(REST_R.c), REST_R.w, 0])}{paw(REST_R)}</>;
  const armGroupR = waveR && animated ? 'squirrel-wave-arm' : tapClass('r');

  return (
    <div
      className={`inline-flex flex-col items-center justify-center select-none ${className}`}
      style={{ width: resolvedSize, height: resolvedSize }}
    >
      <style>{`
        @keyframes tailWag {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(10deg); }
        }
        @keyframes squirrelBlink {
          0%, 90%, 100% { transform: scaleY(1); }
          95% { transform: scaleY(0.1); }
        }
        @keyframes floatAcc {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-3px) rotate(5deg); }
        }
        @keyframes squirrelWave {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(-15deg); }
        }
        @keyframes squirrelGlance {
          0%, 34%, 72%, 100% { transform: translateX(0); }
          40%, 50% { transform: translateX(-1.6px); }
          56%, 66% { transform: translateX(1.6px); }
        }
        .squirrel-glance { animation: squirrelGlance 7s ease-in-out infinite; }
        @keyframes zzzFloat {
          0% { transform: translateY(0px); opacity: 0.4; }
          50% { transform: translateY(-4px); opacity: 1; }
          100% { transform: translateY(0px); opacity: 0.4; }
        }
        .squirrel-tail-wag {
          animation: tailWag 2.5s ease-in-out infinite;
          transform-origin: 45px 75px;
        }
        .squirrel-blink {
          animation: squirrelBlink 4s linear infinite;
          transform-origin: center;
        }
        .squirrel-accessory {
          animation: floatAcc 2s ease-in-out infinite;
        }
        .squirrel-rest-arm { display: none; }
        .squirrel-wave-arm {
          animation: squirrelWave 0.8s ease-in-out infinite;
          transform-origin: 66px 64px;
        }
        .squirrel-zzz {
          animation: zzzFloat 2.4s ease-in-out infinite;
        }
        @keyframes typeTap {
          0%, 100% { transform: translateY(0px); }
          45% { transform: translateY(1.8px); }
        }
        @keyframes keyGlow {
          0%, 100% { opacity: 0.2; }
          50% { opacity: 1; }
        }
        @keyframes docLine {
          0% { stroke-dashoffset: 9; opacity: 1; }
          35%, 88% { stroke-dashoffset: 0; opacity: 1; }
          100% { stroke-dashoffset: 0; opacity: 0; }
        }
        @keyframes docFloat {
          0%, 100% { transform: translateY(0px) rotate(4deg); }
          50% { transform: translateY(-1.5px) rotate(2deg); }
        }
        .squirrel-type-l { animation: typeTap 0.42s ease-in-out infinite; }
        .squirrel-type-r { animation: typeTap 0.42s ease-in-out infinite; animation-delay: 0.21s; }
        .squirrel-key { animation: keyGlow 0.84s ease-in-out infinite; }
        .squirrel-doc { animation: docFloat 2.6s ease-in-out infinite; transform-origin: 80px 46px; }
        /* Walk cycle (0.56 s, two steps): lift-and-place each foot in turn; the body dips at each contact, rises
           over the planted foot and leans toward it; the paws swing opposite the feet. */
        @keyframes walkBody {
          0%, 50%, 100% { transform: translate(0px, 1px) rotate(0deg); }
          25% { transform: translate(1.8px, -2.6px) rotate(3deg); }
          75% { transform: translate(-1.8px, -2.6px) rotate(-3deg); }
        }
        /* The lifted foot also comes a little toward you (it grows), as a step does when walking to the camera. */
        @keyframes walkFootL {
          0%, 50%, 100% { transform: translate(0px, 0px) rotate(0deg) scale(1); }
          25% { transform: translate(-1.2px, -8.5px) rotate(-14deg) scale(1.14); }
        }
        @keyframes walkFootR {
          0%, 50%, 100% { transform: translate(0px, 0px) rotate(0deg) scale(1); }
          75% { transform: translate(1.2px, -8.5px) rotate(14deg) scale(1.14); }
        }
        @keyframes walkArmL { 0%, 50%, 100% { transform: translateY(0px); } 25% { transform: translateY(1.8px); } 75% { transform: translateY(-3px); } }
        @keyframes walkArmR { 0%, 50%, 100% { transform: translateY(0px); } 25% { transform: translateY(-3px); } 75% { transform: translateY(1.8px); } }
        @keyframes walkShadow { 0%, 50%, 100% { transform: scaleX(1); } 25%, 75% { transform: scaleX(0.92); } }
        .squirrel-walk-body { animation: walkBody 0.56s ease-in-out infinite; transform-origin: 50px 86px; }
        .squirrel-walk-foot-l { animation: walkFootL 0.56s ease-in-out infinite; transform-origin: 40px 85px; }
        .squirrel-walk-foot-r { animation: walkFootR 0.56s ease-in-out infinite; transform-origin: 60px 85px; }
        .squirrel-walk-arm-l { animation: walkArmL 0.56s ease-in-out infinite; }
        .squirrel-walk-arm-r { animation: walkArmR 0.56s ease-in-out infinite; }
        .squirrel-walk-shadow { animation: walkShadow 0.56s ease-in-out infinite; transform-origin: 50px 90px; }
        /* One jump (0.65 s): crouch with bent knees, stretch to push off, feet tucked at the top, feet reaching
           down before landing, a squash on landing, then standing again. */
        @keyframes jumpBody {
          0% { transform: translateY(0px) scale(1, 1); }
          22% { transform: translateY(4px) scale(1.07, 0.86); }
          36% { transform: translateY(-6px) scale(0.94, 1.1); }
          58% { transform: translateY(-28px) scale(1, 1); }
          78% { transform: translateY(-8px) scale(0.97, 1.05); }
          88% { transform: translateY(3px) scale(1.08, 0.88); }
          100% { transform: translateY(0px) scale(1, 1); }
        }
        @keyframes jumpFeet {
          0% { transform: translate(0px, 0px); }
          22% { transform: translate(var(--squirrel-spread, 0px), 0px); }
          36% { transform: translate(0px, -3px); }
          58% { transform: translate(0px, -23px); }
          78% { transform: translate(0px, -5px); }
          88%, 100% { transform: translate(0px, 0px); }
        }
        @keyframes jumpArms {
          0% { transform: translateY(0px); }
          22% { transform: translateY(2.5px); }
          45%, 62% { transform: translateY(-7px); }
          88% { transform: translateY(1px); }
          100% { transform: translateY(0px); }
        }
        @keyframes jumpShadow { 0%, 100% { transform: scale(1); opacity: 1; } 22% { transform: scale(1.08); } 58% { transform: scale(0.55); opacity: 0.45; } 88% { transform: scale(1.1); opacity: 1; } }
        .squirrel-jump-body { animation: jumpBody 0.65s ease-in-out both; transform-origin: 50px 86px; }
        .squirrel-jump-foot-l { --squirrel-spread: -1.5px; animation: jumpFeet 0.65s ease-in-out both; }
        .squirrel-jump-foot-r { --squirrel-spread: 1.5px; animation: jumpFeet 0.65s ease-in-out both; }
        .squirrel-jump-arm-l, .squirrel-jump-arm-r { animation: jumpArms 0.65s ease-in-out both; }
        .squirrel-jump-shadow { animation: jumpShadow 0.65s ease-in-out both; transform-origin: 50px 90px; }
        .squirrel-doc-line { stroke-dasharray: 9; animation: docLine 2.6s ease-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .squirrel-glance,
          .squirrel-tail-wag,
          .squirrel-blink,
          .squirrel-accessory,
          .squirrel-wave-arm,
          .squirrel-zzz,
          .squirrel-type-l,
          .squirrel-type-r,
          .squirrel-key,
          .squirrel-doc,
          .squirrel-doc-line,
          [class^="squirrel-walk-"],
          [class^="squirrel-jump-"] {
            animation: none !important;
          }
        }
      `}</style>
      {hasGear && <style>{PRO_GEAR_CSS}</style>}

      <svg
        viewBox={viewBox}
        className={`w-full h-full${hasGear && !animated ? ' mpg-still' : ''}`}
        style={rig || isChristmas() ? { overflow: 'visible' } : undefined}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {hasGear && <><ProGearDefs uid={gearUid} />{gear === 'pro' && !wear && <g className={rigClass('body')}><ProGearBack uid={gearUid} full={fullGear} /></g>}</>}
        {/* Shadow */}
        {!portrait && <ellipse cx="50" cy="90" rx="25" ry="5" fill="black" fillOpacity="0.08" className={rigClass('shadow')} />}

        <g className={bodyClass}>

        {/* Tail */}
        {!portrait && <g className={tailAnimationClass}>
          {/* Big fluffy squirrel tail */}
          <path
            d="M48 76C40 76 30 72 26 65C22 58 24 45 32 38C40 31 52 28 58 35C64 42 61 54 54 62C49 68 52 73 54 75"
            stroke={colors.tail}
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M48 76C42 76 33 72 30 66C27 60 28 49 34 43C40 37 49 35 54 40C59 45 57 53 52 59"
            stroke={colors.body}
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>}

        {/* Under the Santa hat the ears are tucked in: the shapes are as they were, only not shown (owner, 2026-12-02). */}
        <g className={santaHat ? 'xm-ears' : undefined}>
        {/* Left Ear */}
        <path
          d="M38 35C35 25 39 18 42 18C45 18 45 27 42 35"
          fill={colors.body}
        />
        <path
          d="M39 32C37 26 39 21 41 21C43 21 43 27 41 32"
          fill={colors.cheeks}
        />

        {/* Right Ear */}
        <path
          d="M62 35C65 25 61 18 58 18C55 18 55 27 58 35"
          fill={colors.body}
        />
        <path
          d="M61 32C63 26 61 21 59 21C57 21 57 27 59 32"
          fill={colors.cheeks}
        />
        </g>

        {/* Main Body & Head */}
        <circle cx="50" cy="52" r="22" fill={colors.body} />
        {mood === 'proud' && (
          // Proud chest puffed
          <ellipse cx="50" cy="56" rx="16" ry="17" fill={colors.body} />
        )}
        {mood !== 'proud' && (
          <ellipse cx="50" cy="56" rx="14" ry="16" fill={colors.body} />
        )}

        {/* Belly (Cream center) */}
        <ellipse cx="50" cy="62" rx="11" ry="11" fill={colors.belly} />

        {/* Happy rosy cheeks */}
        <circle cx="37" cy="54" r="3.5" fill={colors.cheeks} fillOpacity="0.8" />
        <circle cx="63" cy="54" r="3.5" fill={colors.cheeks} fillOpacity="0.8" />

        {/* Eyes based on mood */}
        {(mood === 'happy' || mood === 'wave' || mood === 'proud' || mood === 'relieved' || mood === 'received-money') && (
          <>
            {/* Bright happy curved eyes or circular eyes */}
            <g className={[glance && animated ? 'squirrel-glance' : '', eyesClassName ?? ''].filter(Boolean).join(' ') || undefined}>
            <circle cx="41" cy="46" r="3" fill={colors.eyes} className={eyesAnimationClass} />
            <circle cx="59" cy="46" r="3" fill={colors.eyes} className={eyesAnimationClass} />
            {/* Eye shines */}
            <circle cx="42" cy="45" r="1" fill="white" className={eyesAnimationClass} />
            <circle cx="60" cy="45" r="1" fill="white" className={eyesAnimationClass} />
            </g>
          </>
        )}

        {(mood === 'celebrate' || mood === 'blissful') && (
          <>
            {/* Excited "^" "^" eyes */}
            <path
              d="M38 48L41 44L44 48"
              stroke={colors.eyes}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M56 48L59 44L62 48"
              stroke={colors.eyes}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {mood === 'excited' && (
          <>
            {/* Wide sparkling eyes */}
            <circle cx="41" cy="46" r="3.8" fill={colors.eyes} />
            <circle cx="42.3" cy="44.5" r="1.2" fill="white" />
            <circle cx="59" cy="46" r="3.8" fill={colors.eyes} />
            <circle cx="60.3" cy="44.5" r="1.2" fill="white" />
          </>
        )}

        {mood === 'alert' && (
          <>
            {/* Circular wide alert eyes */}
            <circle cx="41" cy="46" r="3.5" fill={colors.eyes} />
            <circle cx="59" cy="46" r="3.5" fill={colors.eyes} />
            <circle cx="42" cy="45" r="1.2" fill="white" />
            <circle cx="60" cy="45" r="1.2" fill="white" />
            {/* Tense eyebrows */}
            <path d="M37 40L45 42" stroke={colors.eyes} strokeWidth="2" strokeLinecap="round" />
            <path d="M63 40L55 42" stroke={colors.eyes} strokeWidth="2" strokeLinecap="round" />
          </>
        )}

        {mood === 'error' && (
          <>
            {/* Wide confused eyes, tenser eyebrows than alert */}
            <circle cx="41" cy="46" r="3.5" fill={colors.eyes} />
            <circle cx="42" cy="45" r="1.2" fill="white" />
            <circle cx="59" cy="46" r="3.5" fill={colors.eyes} />
            <circle cx="60" cy="45" r="1.2" fill="white" />
            <path d="M36 39L45 42" stroke={colors.eyes} strokeWidth="2" strokeLinecap="round" />
            <path d="M64 39L55 42" stroke={colors.eyes} strokeWidth="2" strokeLinecap="round" />
          </>
        )}

        {mood === 'sleepy' && (
          <>
            {/* Closed sleeping curves "u" "u" */}
            <path
              d="M38 46C39 49 43 49 44 46"
              stroke={colors.eyes}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M56 46C57 49 61 49 62 46"
              stroke={colors.eyes}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        )}

        {mood === 'thinking' && (
          <>
            {/* One normal eye, one squinting -- classic "pondering" asymmetry */}
            <circle cx="41" cy="46" r="3" fill={colors.eyes} />
            <circle cx="42" cy="45" r="1" fill="white" />
            <path d="M56 46.5C57.5 45 60.5 45 62 46.5" stroke={colors.eyes} strokeWidth="2" strokeLinecap="round" />
            <path d="M55 41L63 39" stroke={colors.eyes} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}

        {mood === 'worried' && (
          <>
            <circle cx="41" cy="47" r="2.8" fill={colors.eyes} />
            <circle cx="59" cy="47" r="2.8" fill={colors.eyes} />
            <circle cx="42" cy="46" r="0.9" fill="white" />
            <circle cx="60" cy="46" r="0.9" fill="white" />
            {/* Inner-up worried eyebrows */}
            <path d="M37 41L44 44" stroke={colors.eyes} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M63 41L56 44" stroke={colors.eyes} strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}

        {mood === 'sad' && (
          <>
            <circle cx="41" cy="47.5" r="2.8" fill={colors.eyes} />
            <circle cx="59" cy="47.5" r="2.8" fill={colors.eyes} />
            <circle cx="41.6" cy="48.4" r="0.9" fill="white" />
            <circle cx="59.6" cy="48.4" r="0.9" fill="white" />
            {/* Brows raised where they meet: sad, not cross */}
            <path d="M37 43.5L44 40.5" stroke={colors.eyes} strokeWidth="1.7" strokeLinecap="round" />
            <path d="M63 43.5L56 40.5" stroke={colors.eyes} strokeWidth="1.7" strokeLinecap="round" />
            {/* One tear below the left eye */}
            <path d="M38.6 51.2Q37.2 53.6 38.6 54.8Q40 53.6 38.6 51.2Z" fill="#60A5FA" />
          </>
        )}

        {mood === 'checking' && (
          <>
            {/* Focused, slightly narrowed eyes */}
            <ellipse cx="41" cy="47" rx="2.6" ry="3" fill={colors.eyes} />
            <ellipse cx="59" cy="47" rx="2.6" ry="3" fill={colors.eyes} />
            <path d="M37 41L45 42" stroke={colors.eyes} strokeWidth="1.6" strokeLinecap="round" />
            <path d="M63 41L55 42" stroke={colors.eyes} strokeWidth="1.6" strokeLinecap="round" />
          </>
        )}

        {mood === 'waiting' && (
          <>
            {/* Calm, neutral dot eyes -- no eyebrows, no tension. Shine dots match every other
                round-eyed mood (happy, alert, etc.) so they read as alive, not flat/dull. */}
            <circle cx="41" cy="46" r="3" fill={colors.eyes} />
            <circle cx="59" cy="46" r="3" fill={colors.eyes} />
            <circle cx="42" cy="45" r="1" fill="white" />
            <circle cx="60" cy="45" r="1" fill="white" />
          </>
        )}

        {/* Tiny Nose */}
        <polygon points="48,51 52,51 50,53.5" fill={colors.eyes} />

        {/* Mouth based on mood */}
        {(mood === 'happy' || mood === 'wave' || mood === 'proud' || mood === 'relieved' || mood === 'received-money' || mood === 'blissful') && (
          <path
            d="M47 55C48 57 52 57 53 55"
            stroke={colors.eyes}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        )}
        {(mood === 'celebrate' || mood === 'excited') && (
          <path
            d="M46 54C47 58 53 58 54 54"
            fill={colors.eyes}
          />
        )}
        {(mood === 'alert' || mood === 'error') && (
          <path
            d="M47 56H53"
            stroke={colors.eyes}
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
        {mood === 'sleepy' && (
          <path
            d="M48 55C49 56 51 56 52 55"
            stroke={colors.eyes}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        )}
        {mood === 'thinking' && (
          <path d="M46 56L52 55" stroke={colors.eyes} strokeWidth="1.5" strokeLinecap="round" />
        )}
        {mood === 'worried' && (
          <path d="M46 56Q48 54 50 56T54 56" stroke={colors.eyes} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        )}
        {mood === 'checking' && (
          <path d="M47 56H53" stroke={colors.eyes} strokeWidth="1.5" strokeLinecap="round" />
        )}
        {mood === 'sad' && (
          <path d="M46.5 57.2Q50 54.6 53.5 57.2" stroke={colors.eyes} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        )}
        {mood === 'waiting' && (
          <path d="M47 56Q50 57 53 56" stroke={colors.eyes} strokeWidth="1.4" fill="none" strokeLinecap="round" />
        )}

        {isTypingAction && typingKit && !portrait && (
          <>
            {/* The document being keyed in, lines appearing one after another */}
            <g className={animated ? 'squirrel-doc' : ''}>
              <rect x="72" y="30" width="16" height="21" rx="1.8" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1.1" />
              <path d="M75 34.5h7" stroke="#E65F2B" strokeWidth="1.4" strokeLinecap="round" />
              {[38.5, 42, 45.5].map((y, i) => (
                <path key={y} d={`M75 ${y}h${i === 2 ? 6 : 9}`} stroke={colors.eyes} strokeWidth="0.9" strokeLinecap="round"
                  className={animated ? 'squirrel-doc-line' : ''} style={animated ? { animationDelay: `${i * 0.55}s` } : undefined} />
              ))}
            </g>
            {/* Little keyboard in front of the belly */}
            <rect x="31" y="70" width="38" height="8" rx="2.2" fill="#3A3F45" />
            <rect x="31" y="70" width="38" height="2" rx="1" fill="#4B5158" />
            {[0, 1, 2, 3, 4, 5].map(i => <rect key={`k${i}`} x={34 + i * 5.4} y="72.6" width="3.6" height="1.6" rx="0.5" fill="#6B727A" />)}
            {[0, 1, 2, 3, 4].map(i => <rect key={`j${i}`} x={36.6 + i * 5.4} y="75" width="3.6" height="1.5" rx="0.5" fill="#6B727A" />)}
            <rect x="50.8" y="72.6" width="3.6" height="1.6" rx="0.5" fill="#F4B63F" className={animated ? 'squirrel-key' : ''} />
          </>
        )}

        {/* The sleeves' edges under the clothes: they show only where a sleeve is over fur or in the air (see sleeveL). */}
        {wear && sleeveEdge && !portrait && (['l', 'r'] as const).map(side => {
          const [d, width] = side === 'l' ? sleeveL : sleeveR;
          return (
            <g key={side} className={rigClass(`arm-${side}`)}>
              <g className={side === 'r' ? armGroupR : tapClass('l')}><path d={d} stroke={sleeveEdge} strokeWidth={width + 1.4} strokeLinecap="round" /></g>
            </g>
          );
        })}
        {wear && <MascotOutfit outfit={wear} uid={gearUid} shades={outfitShades !== false} shoulders={!portrait} />}

        {/* Paws */}
        {/* Left arm */}
        <g className={rigClass('arm-l')} display={portrait ? 'none' : undefined}>
        {isTypingAction ? (
          // tapping starts once the paws are on the keys (armBlend)
          <g className={tapClass('l')}>{arm('l')}{paw(typeL!)}</g>
        ) : isCelebrateAction ? (
          <>
            {arm('l')}
            <circle cx="30" cy="44" r="4" fill={colors.body} />
          </>
        ) : action === 'idle' && mood === 'proud' ? (
          <>{arm('l')}</>
        ) : restL}
        </g>

        {/* Right arm */}
        <g className={rigClass('arm-r')} display={portrait ? 'none' : undefined}>
        {isTypingAction ? (
          <g className={armGroupR}>{arm('r')}{paw(typeR!)}</g>
        ) : isWaveAction ? (
          <>
          {armBlend === undefined && <g className="squirrel-rest-arm">{restR}</g>}
          {/* Waving hand; with armBlend, the resting arm on its way up to it */}
          <g className={armGroupR}>{arm('r')}{paw(waveR!)}</g>
          </>
        ) : isCelebrateAction ? (
          <>
            {arm('r')}
            <circle cx="70" cy="44" r="4" fill={colors.body} />
          </>
        ) : action === 'hold-baht' ? (
          <>
            {/* Same raised arm as the other hold poses, gripping a flat Thai Baht coin. */}
            {arm('r')}
            <circle cx="75.5" cy="40" r="8.5" fill="#F4B63F" stroke="#C98A0B" strokeWidth="1.2" />
            <circle cx="75.5" cy="40" r="6.2" stroke="#E2A12A" strokeWidth="0.8" />
            <path
              d="M72.7 36.3H75.9Q78 36.3 78 38.15Q78 40 75.9 40H72.7M72.7 40H76.3Q78.5 40 78.5 41.95Q78.5 43.9 76.3 43.9H72.7V36.3M75.5 34.9V45.3"
              stroke="#8A5A00"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="70" cy="44" r="4" fill={colors.body} />
          </>
        ) : action === 'hold-cross' ? (
          <>
            {/* The same raised arm as hold-baht, holding up a round "no" sign: red with a white cross. */}
            {arm('r')}
            <circle cx="75.5" cy="40" r="8.5" fill="#E95454" stroke="#B83434" strokeWidth="1.2" />
            <path d="M72.4 36.9l6.2 6.2M78.6 36.9l-6.2 6.2" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="70" cy="44" r="4" fill={colors.body} />
          </>
        ) : action === 'hold-check' ? (
          <>
            {/* The same raised arm as hold-cross, holding up a round "done" sign: green with a white tick. */}
            {arm('r')}
            <circle cx="75.5" cy="40" r="8.5" fill="#3E9B5A" stroke="#2A7442" strokeWidth="1.2" />
            <path d="M71.8 40.3l2.6 2.7l5-5.4" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="70" cy="44" r="4" fill={colors.body} />
          </>
        ) : isHoldAction ? (
          <>
            {arm('r')}
            <circle cx="70" cy="44" r="4" fill={colors.body} />
            {action === 'hold-coin' && (
              <circle cx="70" cy="44" r="4.5" fill="#EAB308" stroke="#B45309" strokeWidth="0.8" />
            )}
            {action === 'hold-calendar' && (
              <>
                <rect x="66.5" y="40.5" width="7" height="7" rx="1.2" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1" />
                <path d="M66.5 43.5h7" stroke={colors.eyes} strokeWidth="1" />
              </>
            )}
            {action === 'hold-document' && (
              <>
                <rect x="67" y="40" width="6" height="8" rx="1" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1" />
                <path d="M68.5 43h3M68.5 45h3" stroke={colors.eyes} strokeWidth="0.8" />
              </>
            )}
            {action === 'hold-phone' && (
              <rect x="67.5" y="39.5" width="5" height="9" rx="1.3" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1" />
            )}
          </>
        ) : action === 'idle' && mood === 'proud' ? (
          <>{arm('r')}</>
        ) : restR}
        </g>
        </g>

        {/* Feet */}
        <g className={rigClass('foot-l')} display={portrait ? 'none' : undefined}><ellipse cx="40" cy="85" rx="5" ry="3" fill={colors.body} /></g>
        <g className={rigClass('foot-r')} display={portrait ? 'none' : undefined}><ellipse cx="60" cy="85" rx="5" ry="3" fill={colors.body} /></g>

        <g className={bodyClass}>

        {/* Prop overlay takes priority over the mood's default floating accessory, so a caller
            asking for a specific prop always sees it; omitting prop preserves the exact old
            per-mood accessory that existing call sites already rely on. */}
        {portrait ? null : prop !== 'none' ? (
          <g className="squirrel-accessory">
            {prop === 'coin' && (
              <>
                <circle cx="76" cy="30" r="6" fill="#EAB308" stroke="#B45309" strokeWidth="1" />
                <path d="M73 30h6" stroke="#B45309" strokeWidth="1.2" />
              </>
            )}
            {prop === 'calendar' && (
              <>
                <rect x="70" y="22" width="14" height="13" rx="2" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1.3" />
                <path d="M70 27h14" stroke={colors.eyes} strokeWidth="1.3" />
                <path d="M74 20v4M80 20v4" stroke={colors.eyes} strokeWidth="1.3" strokeLinecap="round" />
              </>
            )}
            {prop === 'document' && (
              <>
                <rect x="71" y="20" width="12" height="16" rx="1.5" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1.2" />
                <path d="M74 25h6M74 28h6M74 31h4" stroke={colors.eyes} strokeWidth="1" />
              </>
            )}
            {prop === 'phone' && (
              <>
                <rect x="73" y="18" width="10" height="18" rx="2.5" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1.3" />
                <circle cx="78" cy="33" r="0.8" fill={colors.eyes} />
              </>
            )}
            {prop === 'clipboard' && (
              <>
                <rect x="71" y="20" width="12" height="16" rx="1.5" fill="#FFFFFF" stroke={colors.eyes} strokeWidth="1.2" />
                <rect x="74" y="18" width="6" height="3" rx="1" fill={colors.eyes} />
                <path d="M74 26l2 2 4-4" stroke="#16A34A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </>
            )}
            {prop === 'chart' && (
              <>
                <rect x="68" y="30" width="4" height="6" fill={colors.eyes} />
                <rect x="74" y="26" width="4" height="10" fill={colors.eyes} />
                <rect x="80" y="20" width="4" height="16" fill={colors.eyes} />
              </>
            )}
            {prop === 'warning' && (
              <>
                <path d="M76 20L84 34H68Z" fill="#FBBF24" stroke="#B45309" strokeWidth="1" />
                <path d="M76 25v4" stroke="#78350F" strokeWidth="1.4" strokeLinecap="round" />
                <circle cx="76" cy="31.5" r="0.9" fill="#78350F" />
              </>
            )}
          </g>
        ) : showMoodAccessory && (
          <>
            {mood === 'celebrate' && (
              <g className="squirrel-accessory">
                {/* Sparkle or coin */}
                <circle cx="75" cy="30" r="3" fill="#EAB308" />
                <path d="M75 24V36M69 30H81" stroke="#EAB308" strokeWidth="1.5" strokeLinecap="round" />
              </g>
            )}
            {(mood === 'alert' || mood === 'error') && (
              <g className="squirrel-accessory">
                {/* Exclamation point */}
                <path d="M75 25V33" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="75" cy="38" r="1.5" fill="#EF4444" />
              </g>
            )}
            {mood === 'sleepy' && (
              <g className="squirrel-accessory squirrel-zzz">
                {/* Zzz... bubbles */}
                <path d="M72 26H77L72 32H77" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M80 18H83L80 22H83" stroke="#64748B" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            {(mood === 'happy' || mood === 'wave' || mood === 'received-money') && (
              <g className="squirrel-accessory">
                {/* A small golden acorn */}
                <path d="M72 32C72 28 78 28 78 32C78 35 75 38 75 38C75 38 72 35 72 32Z" fill="#CA8A04" />
                <path d="M71 29C74 27 76 27 79 29L75 29" stroke="#78350F" strokeWidth="2.5" strokeLinecap="round" />
              </g>
            )}
            {mood === 'proud' && (
              <g className={animated ? 'squirrel-accessory' : ''}>
                {/* Little golden crown on head */}
                <path
                  d="M44 26L47 30L50 25L53 30L56 26L54 32H46L44 26Z"
                  fill="#F59E0B"
                  stroke="#B45309"
                  strokeWidth="1"
                  strokeLinejoin="round"
                />
                {/* Little sparkle above */}
                <circle cx="50" cy="22" r="1.5" fill="#F59E0B" />
              </g>
            )}
            {mood === 'thinking' && thoughtDots && (
              <g className="squirrel-accessory">
                {/* Small trailing thought dots */}
                <circle cx="74" cy="30" r="1.6" fill="#94A3B8" />
                <circle cx="79" cy="25" r="1.2" fill="#94A3B8" />
                <circle cx="83" cy="21" r="0.9" fill="#94A3B8" />
              </g>
            )}
            {mood === 'worried' && (
              <g className="squirrel-accessory">
                {/* Sweat drop */}
                <path d="M76 22Q72 28 76 32Q80 28 76 22Z" fill="#60A5FA" />
              </g>
            )}
            {mood === 'relieved' && (
              <g className="squirrel-accessory">
                {/* Small resolved checkmark */}
                <circle cx="76" cy="28" r="7" fill="#DCFCE7" />
                <path d="M72.5 28l2.5 2.5 5-5" stroke="#16A34A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </g>
            )}
            {mood === 'excited' && (
              <g className="squirrel-accessory">
                <path d="M75 22V32M69 27H81" stroke="#EAB308" strokeWidth="1.8" strokeLinecap="round" />
              </g>
            )}
            {mood === 'checking' && (
              <g className="squirrel-accessory">
                {/* Magnifying glass */}
                <circle cx="76" cy="26" r="5" fill="none" stroke="#94A3B8" strokeWidth="1.8" />
                <path d="M80 30l4 4" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
              </g>
            )}
            {mood === 'waiting' && (
              <g className="squirrel-accessory">
                {/* Small clock */}
                <circle cx="76" cy="27" r="6.5" fill="#FFFFFF" stroke="#C17817" strokeWidth="1.3" />
                <path d="M76 23V27L79 29" stroke="#C17817" strokeWidth="1.3" strokeLinecap="round" />
              </g>
            )}
          </>
        )}
        {hasGear && !wear && <ProGearFront uid={gearUid} full={fullGear && gear !== 'headset'} />}
        {/* The Santa hat of the Christmas theme, over the unchanged squirrel like its other outfits. */}
        {santaHat && <image className="xm-mascot-hat" href="/season/hat.svg" x="27" y="3" width="52" height="40.300" transform="rotate(-4 50 34)" />}
        </g>
      </svg>
    </div>
  );
}
