import React from 'react';
import type { BoardCoverId, BoardLook } from '../../../../../shared/boardLook';
import { T, tr } from '../../../i18n/tr';
import { BoardArt } from '../../calendar/BoardArt';
import { BoardCover } from '../../calendar/BoardCover';
import { COVER_NAMES } from '../../calendar/coverNames';
import { useMedia } from '../v6/useMedia';

// แต่งบอร์ด on the landing (owner, 2026-12-22: "บอร์ดเป็นจุดขายหลักของหน้า landing ด้วย เลยอยากให้ส่วนนี้สวยที่สุด"): the app's own cover, not a
// picture of it, dressed eight ways by eight made-up people. The covers go by one by one until a visitor presses one.
const CAMERA = 'camera', SEA = 'sea';
/** Eight of the app's photographs, one after another (shared/boardLook.ts). */
const SHOWN = ['seadesk', 'bangkok', 'seacafe', 'camera', 'mist', 'music', 'road', 'notes'] as const satisfies readonly BoardCoverId[];
type Shown = typeof SHOWN[number];
const LOOKS: Record<Shown, { title: string; line: string; pins: { file?: string; text: string; tone?: number }[] }> = {
  music: { title: T('สตูดิโอของฉัน'), line: T('เริ่มและเลิกงานตรงเวลา'), pins: [{ text: T('หยุดทุกวันอาทิตย์'), tone: 4 }, { file: CAMERA, text: T('กล้องใหม่') }, { text: T('ลูกค้าประจำ 5 ราย'), tone: 3 }] },
  notes: { title: T('แผนงานปีหน้า'), line: T('รับงานเดือนละ 8 งาน'), pins: [{ file: SEA, text: T('ทริปทะเล') }, { text: T('รับงานถึงวันที่ 20'), tone: 1 }, { text: T('หยุดทุกวันอาทิตย์'), tone: 2 }] },
  camera: { title: T('เป้าหมายปีนี้ กล้องใหม่'), line: T('ออมจากรายได้ทุกเดือน'), pins: [{ file: CAMERA, text: T('กล้องใหม่') }, { text: T('ออมเดือนละ 3,000'), tone: 1 }, { file: SEA, text: T('งานริมทะเล') }] },
  bangkok: { title: T('รับชำระครบทุกงาน'), line: T('วางบิลในวันส่งงาน'), pins: [{ text: T('รับมัดจำก่อนเริ่มงาน'), tone: 0 }, { text: T('ลูกค้าประจำ 5 ราย'), tone: 3 }, { file: CAMERA, text: T('กล้องใหม่') }] },
  mist: { title: T('ปี 2570'), line: T('ท่องเที่ยวภาคเหนือ 1 ครั้ง'), pins: [{ text: T('ลาพักร้อน 10 วัน'), tone: 1 }, { file: CAMERA, text: T('กล้องใหม่') }, { file: SEA, text: T('ทริปทะเล') }] },
  road: { title: T('จากฟรีแลนซ์สู่สตูดิโอ'), line: T('เติบโตอย่างเป็นขั้นตอน'), pins: [{ text: T('เพิ่มทีมตัดต่อ 1 คน'), tone: 4 }, { file: CAMERA, text: T('กล้องใหม่') }, { text: T('เช่าสำนักงาน'), tone: 1 }] },
  seadesk: { title: T('แผนงานของมิ้นท์ 2570'), line: T('คัดเลือกงานที่ถนัด'), pins: [{ file: CAMERA, text: T('กล้องใหม่') }, { text: T('เสร็จงานก่อน 17:00 น.'), tone: 1 }, { file: SEA, text: T('ทริปทะเล') }] },
  seacafe: { title: T('บอร์ดของมิ้นท์'), line: T('งานมีคุณภาพ พักผ่อนเพียงพอ'), pins: [{ file: SEA, text: T('ทริปทะเล') }, { text: T('เข้านอนก่อนเที่ยงคืน'), tone: 4 }, { file: CAMERA, text: T('กล้องใหม่') }] },
};
// The figures of the same made-up December as the board's picture above (scripts/landing/plannerData.ts).
const SAMPLE = { figures: { received: 43500, owed: 93100, open: 6 }, src: (id: string) => `/landing-v7/pins/${id}.webp` };
const lookOf = (cover: Shown): BoardLook => {
  const { title, line, pins } = LOOKS[cover];
  return { cover, title: tr(title), line: tr(line), pins: pins.map((pin, at) => ({ id: `pin-${cover}${at}`, ...pin, text: tr(pin.text) })) };
};
/** How long each cover stays while nobody has pressed one. */
const STAY = 3200, TURN = 700;

export default function DressStage() {
  const phone = useMedia('(max-width: 743px)');
  const [cover, setCover] = React.useState<Shown>('seadesk');
  /** The cover before, kept under the new one while that one opens over it. */
  const [under, setUnder] = React.useState<Shown | null>(null);
  const [picked, setPicked] = React.useState(false);
  const [seen, setSeen] = React.useState(false);
  const stage = React.useRef<HTMLDivElement>(null);
  const show = React.useCallback((next: Shown) => { setUnder(cover); setCover(next); }, [cover]);
  React.useEffect(() => {
    if (!stage.current || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.6 });
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, []);
  React.useEffect(() => {
    if (!under) return;
    const timer = window.setTimeout(() => setUnder(null), TURN);
    return () => window.clearTimeout(timer);
  }, [under, cover]);
  React.useEffect(() => {
    if (picked || !seen || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => show(SHOWN[(SHOWN.indexOf(cover) + 1) % SHOWN.length]), STAY);
    return () => window.clearTimeout(timer);
  }, [cover, picked, seen, show]);
  const layer = (id: Shown, className: string) => <div key={id} className={className} inert aria-hidden="true"><BoardCover look={lookOf(id)} phone={phone} sample={SAMPLE} /></div>;
  return (
    <>
      <div className="v7-dress-stage" ref={stage} role="img" aria-label={tr('ตัวอย่างบอร์ดที่แต่งแล้ว ปก {0}', tr(COVER_NAMES[cover]))}>
        {under && under !== cover && layer(under, 'v7-dress-layer is-under')}
        {layer(cover, `v7-dress-layer${under ? ' is-new' : ''}`)}
      </div>
      <div className="v7-dress-covers" role="group" aria-label={tr('ปก')}>
        {SHOWN.map(id => (
          <button key={id} type="button" aria-pressed={id === cover} aria-label={tr('ปก {0}', tr(COVER_NAMES[id]))} onClick={() => { setPicked(true); if (id !== cover) show(id); }}><BoardArt cover={id} /></button>
        ))}
      </div>
    </>
  );
}
