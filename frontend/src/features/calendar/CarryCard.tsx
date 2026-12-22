import React from 'react';
import { createPortal } from 'react-dom';
import type { BoardCoverId } from '../../../../shared/boardLook';
import { stageTone } from '../../../../shared/workStages';
import type { BoardColumn } from './boardData';
import { JobThumb } from './JobPicture';
import { stageWords } from './StageTag';
import { tr } from '../../i18n/tr';

// A card carried by a finger (owner, 2026-12-23: "เวลาย้ายโปรเจคในมือถือขอให้มันลากง่ายกว่านี้หน่อย"). On a phone one column fills the
// screen, so a drag only slid the board. Held for a moment, a card now lifts and follows the finger, and every status comes up at
// the foot of the screen, within the thumb's reach, to let go on. Taken to the edge, the board turns to the next column, and
// letting go there works too. A tap still opens the job and a swipe still turns the board.

const HOLD_MS = 200;
/** Still held after this, the statuses come up even if the finger has not moved. */
const SHOW_MS = 260;
/** Further than this before the hold is over, it is a swipe or a scroll. */
const STILL_PX = 8;
/** A status under the finger as it lifts is not chosen until the finger has gone somewhere. */
const MEANT_PX = 16;
/** Let go this soon without having moved, it was a slow tap: the job opens. */
const TAP_MS = 480;
const EDGE_PX = 34;
const EDGE_MS = 520;

export interface Carried { id: string; from: string; shown: boolean }

interface Touching { id: string; from: string; x: number; y: number; nowX: number; nowY: number; at: number; held: boolean; shown: boolean; meant: boolean }

const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* not every phone */ } };

/** `onDrop`: let go on a status other than its own. `onTurn`: held at an edge; false when there is no column that way. */
export function useCarry(rail: React.RefObject<HTMLElement | null>, { on, onDrop, onTurn }: {
  on: boolean; onDrop: (id: string, stageId: string) => void; onTurn: (by: -1 | 1) => boolean;
}) {
  const [carried, setCarried] = React.useState<Carried | null>(null);
  const [over, setOver] = React.useState<string | null>(null);
  // Over the list of statuses rather than the board: the card shrinks, to leave their names in sight.
  const [listed, setListed] = React.useState(false);
  const ghost = React.useRef<HTMLDivElement>(null);
  const point = React.useRef({ x: 0, y: 0 });
  const latest = React.useRef({ onDrop, onTurn });
  latest.current = { onDrop, onTurn };

  // Moved by hand, not by a render: it stays under the finger on a slow phone.
  const place = React.useCallback(() => {
    const box = ghost.current;
    if (!box) return;
    const { x, y } = point.current, wide = box.offsetWidth, tall = box.offsetHeight;
    box.style.transform = `translate3d(${Math.max(8, Math.min(window.innerWidth - wide - 8, x - wide / 2))}px, ${Math.max(8, y - tall - 18)}px, 0) rotate(-1.5deg)`;
  }, []);
  React.useLayoutEffect(place, [place, carried?.shown]);

  React.useEffect(() => {
    const box = rail.current;
    if (!on || !box) return;
    let touch: Touching | null = null, hold = 0, show = 0, turn = 0, side = 0, frame = 0;
    const clear = () => { window.clearTimeout(hold); window.clearTimeout(show); window.clearTimeout(turn); cancelAnimationFrame(frame); side = 0; frame = 0; };
    const stop = () => { clear(); touch = null; setCarried(null); setOver(null); setListed(false); };
    const under = (): string | null => {
      if (!touch?.meant) return null;
      const spot = document.elementFromPoint(touch.nowX, touch.nowY);
      const tray = spot?.closest('.wb-drop');
      const stage = tray ? spot?.closest<HTMLElement>('[data-drop]')?.dataset.drop : box.contains(spot ?? null) ? spot?.closest<HTMLElement>('.wb-col[data-stage]')?.dataset.stage : undefined;
      return stage && stage !== touch.from ? stage : null;
    };
    const inList = () => Boolean(touch && document.elementFromPoint(touch.nowX, touch.nowY)?.closest('.wb-drop'));
    const aim = () => { setOver(under()); setListed(inList()); };
    const reveal = () => {
      if (!touch || touch.shown) return;
      touch.shown = true;
      window.clearTimeout(show);
      setCarried({ id: touch.id, from: touch.from, shown: true });
    };
    const wait = () => {
      const next = !touch?.meant || inList() ? 0 : touch.nowX < EDGE_PX ? -1 : touch.nowX > window.innerWidth - EDGE_PX ? 1 : 0;
      if (next === side) return;
      window.clearTimeout(turn);
      side = next;
      if (!side) return;
      const go = () => { if (touch && side && latest.current.onTurn(side as -1 | 1)) { buzz(6); turn = window.setTimeout(go, EDGE_MS + 260); } };
      turn = window.setTimeout(go, EDGE_MS);
    };
    // Many statuses: the list moves on by itself while the finger rests at its top or foot.
    const creep = () => {
      frame = 0;
      const list = document.querySelector<HTMLElement>('.wb-drop > div');
      if (!touch || !list || list.scrollHeight <= list.clientHeight) return;
      const at = list.getBoundingClientRect(), by = touch.nowY > at.bottom - 34 ? 7 : touch.nowY > at.top && touch.nowY < at.top + 30 ? -7 : 0;
      if (!by) return;
      const was = list.scrollTop;
      list.scrollTop += by;
      if (list.scrollTop !== was) { aim(); frame = requestAnimationFrame(creep); }
    };
    const start = (event: TouchEvent) => {
      if (event.touches.length > 1) { if (touch) stop(); return; }
      const target = event.target as Element, card = target.closest<HTMLElement>('.wb-card[data-job]'), from = card?.closest<HTMLElement>('.wb-col[data-stage]')?.dataset.stage;
      if (!card?.dataset.job || !from || target.closest('input, textarea, select')) return;
      const { clientX: x, clientY: y } = event.touches[0];
      clear();
      touch = { id: card.dataset.job, from, x, y, nowX: x, nowY: y, at: Date.now(), held: false, shown: false, meant: false };
      hold = window.setTimeout(() => {
        if (!touch) return;
        touch.held = true;
        point.current = { x: touch.nowX, y: touch.nowY };
        buzz(12);
        setCarried({ id: touch.id, from: touch.from, shown: false });
        show = window.setTimeout(reveal, SHOW_MS);
      }, HOLD_MS);
    };
    const move = (event: TouchEvent) => {
      if (!touch) return;
      touch.nowX = event.touches[0].clientX; touch.nowY = event.touches[0].clientY;
      const gone = Math.hypot(touch.nowX - touch.x, touch.nowY - touch.y);
      if (!touch.held) { if (gone > STILL_PX) { clear(); touch = null; } return; }
      // The page and the board stay where they are under a card being carried.
      if (event.cancelable) event.preventDefault();
      point.current = { x: touch.nowX, y: touch.nowY };
      if (gone > STILL_PX) reveal();
      if (gone > MEANT_PX) touch.meant = true;
      place(); aim(); wait();
      if (!frame) frame = requestAnimationFrame(creep);
    };
    const end = (event: TouchEvent) => {
      if (!touch) return;
      const { held, id, at, meant } = touch, stage = held ? under() : null;
      // A press this long is not a press on the card's buttons, unless it was a slow tap.
      if (held && (meant || Date.now() - at > TAP_MS) && event.cancelable) event.preventDefault();
      stop();
      if (stage) { buzz(10); latest.current.onDrop(id, stage); }
    };
    // Android's own long press would open the card's delete list and end the touch.
    const menu = (event: Event) => { if (touch) { event.preventDefault(); event.stopPropagation(); } };
    const turned = () => { if (touch?.shown) aim(); };
    box.addEventListener('touchstart', start, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('touchend', end, { passive: false });
    box.addEventListener('touchcancel', stop);
    box.addEventListener('contextmenu', menu, true);
    box.addEventListener('scroll', turned, { passive: true });
    window.addEventListener('blur', stop);
    return () => {
      clear();
      box.removeEventListener('touchstart', start);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('touchend', end);
      box.removeEventListener('touchcancel', stop);
      box.removeEventListener('contextmenu', menu, true);
      box.removeEventListener('scroll', turned);
      window.removeEventListener('blur', stop);
    };
  }, [on, rail, place]);

  return { carried, over, listed, ghost };
}

/** The card under the finger and the statuses to let it go on. For a finger only: the card's own status button does the same for everyone else. */
export function CarryLayer({ name, picture, carried, over, listed, ghost, columns }: {
  name: string; picture?: BoardCoverId; carried: Carried; over: string | null; listed: boolean; ghost: React.RefObject<HTMLDivElement | null>; columns: readonly BoardColumn[];
}) {
  if (!carried.shown) return null;
  return createPortal(
    <>
      <div className={`wb-drop${columns.length > 8 ? ' is-many' : ''}`} data-testid="board-drop" aria-hidden="true">
        <p>{tr("ปล่อยการ์ดที่สถานะที่ต้องการ")}</p>
        <div>
          {columns.map(column => (
            <span key={column.id} data-drop={column.id} className={`wb-tone is-${stageTone(column)}${column.id === carried.from ? ' is-here' : ''}${column.id === over ? ' is-over' : ''}`}>
              <b><i />{stageWords(column)}</b>
            </span>
          ))}
        </div>
      </div>
      <div className={`wb-ghost${listed ? ' is-small' : ''}`} ref={ghost} data-testid="board-ghost" aria-hidden="true"><span><JobThumb picture={picture} /><b>{name}</b></span></div>
    </>,
    document.body,
  );
}
