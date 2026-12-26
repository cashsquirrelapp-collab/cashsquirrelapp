import React from 'react';
import { Check, Plus } from 'lucide-react';
import type { AppSettings } from '../../../../../shared/types';
import { PAID_STAGE, SENT_STAGE, stageTone, workStagesOf } from '../../../../../shared/workStages';
import { endsUnder, putTradeBoard, tradeBoard, type TradeBoard } from '../../../../../shared/tradeBoards';
import { tr, trc } from '../../../i18n/tr';
import { TradeArt } from '../../calendar/TradeArt';
import '../../calendar/stageTones.css';

// The app's own templates (shared/tradeBoards.ts), so what is shown is what is put on: a trade's statuses in their order and colours, its three example
// jobs with their photographs and งานย่อย. The jobs move one status on while a trade is shown, which is what the board is for; then the next trade
// comes, until the visitor presses one.
const ORDER = ['event', 'property', 'photo', 'marketing', 'wedding', 'contractor', 'creator', 'design', 'teaching', 'interior', 'booking', 'software', 'made_to_order', 'editing', 'consulting', 'general'];
const BOARDS = ORDER.map(id => tradeBoard(id)!);
const say = (thai: string) => trc('trade', thai);
const DONE = [1, 3, 5] as const;
/** When the jobs move on, and when the next trade comes. */
const MOVE = 1500, STAY = 5200;

const columnsOf = (board: TradeBoard) => {
  const ends = endsUnder(board, say);
  return [...workStagesOf(putTradeBoard({} as AppSettings, board, { say }).patch), { id: SENT_STAGE, label: ends.sent }, { id: PAID_STAGE, label: ends.paid }];
};

function Board({ board, moved }: { board: TradeBoard; moved: boolean }) {
  const columns = React.useMemo(() => columnsOf(board), [board]), pieces = board.sets[0].pieces.length;
  return (
    <div className="v9-board" role="img" aria-label={tr("ตัวอย่างบอร์ด{0}", say(board.label))}>
      <ol>{columns.map((column, at) => (
        <li key={column.id} className={`wb-tone is-${stageTone(column)}`} style={{ '--n': at } as React.CSSProperties}>
          <b>{at >= columns.length - 2 && <Check aria-hidden="true" />}{column.label}</b>
          <i><Plus aria-hidden="true" />{tr("เพิ่มงาน")}</i>
        </li>
      ))}</ol>
      <div className="v9-jobs">{board.examples.slice(0, 3).map(([, name], at) => {
        const done = Math.min(DONE[at] + (moved ? 2 : 0), pieces);
        return (
          <article key={name} style={{ '--at': at + (moved ? 1 : 0), '--n': at } as React.CSSProperties}>
            <TradeArt board={board.id} at={at} />
            <h4>{say(name)}</h4>
            <p><span>{tr("งานย่อย {0}/{1}", done, pieces)}</span><u><s style={{ width: `${Math.round(done / pieces * 100)}%` }} /></u></p>
          </article>
        );
      })}</div>
    </div>
  );
}

export default function TemplatesStage() {
  const [at, setAt] = React.useState(0);
  const [moved, setMoved] = React.useState(false);
  const [picked, setPicked] = React.useState(false);
  const [seen, setSeen] = React.useState(false);
  const stage = React.useRef<HTMLDivElement>(null), list = React.useRef<HTMLDivElement>(null);
  const still = React.useMemo(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches), []);
  const board = BOARDS[at];
  React.useEffect(() => {
    if (!stage.current || typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.45 });
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, []);
  React.useEffect(() => {
    if (!seen || still) return;
    const go = window.setTimeout(() => setMoved(true), MOVE);
    const next = picked ? 0 : window.setTimeout(() => { setMoved(false); setAt(now => (now + 1) % BOARDS.length); }, STAY);
    return () => { window.clearTimeout(go); window.clearTimeout(next); };
  }, [at, seen, picked, still]);
  // The trade on show stands in the middle of its row; only the row moves, never the page.
  React.useEffect(() => {
    const row = list.current, one = row?.children[at] as HTMLElement | undefined;
    if (row && one) row.scrollTo({ left: one.offsetLeft - (row.clientWidth - one.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
  }, [at, still]);
  return (
    <div className="v9-stage" ref={stage}>
      <div className="v9-trades" ref={list} role="group" aria-label={tr("หมวดสายงาน")}>
        {BOARDS.map((one, n) => (
          <button key={one.id} type="button" aria-pressed={n === at} onClick={() => { setPicked(true); if (n !== at) { setMoved(false); setAt(n); } }}>
            <img src={`/trade-faces/${one.id}.webp`} width={48} height={48} alt="" loading="lazy" decoding="async" draggable={false} />{say(one.label)}
          </button>
        ))}
      </div>
      <div className="v9-window">
        <header><h3>{say(board.label)}</h3><p>{say(board.about)}</p></header>
        <Board key={board.id} board={board} moved={moved} />
      </div>
      <p className="v9-line">{tr("มีให้เลือก {0} แบบ แก้ไขได้ทุกช่อง", BOARDS.length)}</p>
    </div>
  );
}
