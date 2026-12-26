import React from 'react';
import { ArrowLeft, Calculator, Check, ChevronRight, Search, X } from 'lucide-react';
import type { AppSettings, Job } from '../../../../shared/types';
import { PAID_STAGE, SENT_STAGE, stageTone, workStagesOf, type WorkStage } from '../../../../shared/workStages';
import { TRADE_BOARDS, TRADE_GROUPS, endsUnder, putTradeBoard, tradeBoard, tradesFor, unusedReady, type TradeBoard, type TradeGroupId, type TradePatch, type TradeReason } from '../../../../shared/tradeBoards';
import { FACES, TradeArt, TradeFaces } from './TradeArt';
import { Modal } from '../../components/ui/Modal';
import { uiPrimaryButton } from '../../components/ui/uiStyles';
import { T, tr, trc } from '../../i18n/tr';
import './stageTones.css';
import './tradeBoards.css';

// เทมเพลตบอร์ดตามสายงาน (owner, 2026-12-26: "เวลา user เข้ามาใหม่ๆ มึงก็จะแนะนำให้เขาได้ว่าควรจัดบอร์ดอะไรยังไง ให้เห็นภาพ แล้วก็ง่ายต่อการทำงานมากขึ้น").
// The first one stood on งาน as a whole board above the person's own ("โคตรรก ... จัดองค์ประกอบเลือกเทมเพลตดีๆ ... เป็นเทมเพลตเอาไว้ให้เขาเลือก"), so the page keeps one
// thin line, and the boards are templates in a window of their own: pictures to choose from, then one of them opened whole before it is put on. Nothing is put
// on by itself, and what is put on is the person's own from then on (shared/tradeBoards.ts).

/** A board's words in the language of the page: what is saved is what was seen. */
const say = (thai: string) => trc('trade', thai);
const WHY: Record<TradeReason, string> = { about: T("แนะนำจากลักษณะงานที่แจ้งไว้"), signup: T("แนะนำจากสายงานที่แจ้งไว้ตอนสมัคร"), jobs: T("แนะนำจากชื่องานที่บันทึกไว้") };
/** How many of an example job's งานย่อย are done, by its place: the further along the board, the more. */
const DONE = [1, 3, 5] as const;
const stagesUnder = (settings: AppSettings, board: TradeBoard, jobs: readonly Job[], leave: readonly string[] = [], clear = false) => workStagesOf(putTradeBoard(settings, board, { leave, clear, jobs, say }).patch);

/** An example job as its card stands on the board: the photograph of the work, its name, and how far its งานย่อย are. */
function JobCard({ board, at }: { board: TradeBoard; at: number }) {
  const pieces = board.sets[0].pieces.length, done = Math.min(DONE[at], pieces - 3 + at);
  return <span className="tb-job"><TradeArt board={board.id} at={at} /><span>{say(board.examples[at][1])}</span><small>{tr("งานย่อย {0}/{1}", done, pieces)}<i><u style={{ width: `${Math.round(done / pieces * 100)}%` }} /></i></small></span>;
}

/** A template as a picture (owner, 2026-12-26: "ให้มันชัดเจนมากขึ้นว่าจะมีอะไร ภาพที่โชว์ควรจะเป็นอาชีพนั้นๆ"): its first columns by their names, a job of the trade on each. The edge of the next
    one says the board goes on, without a word that would be cut. */
function Thumb({ board, stages }: { board: TradeBoard; stages: readonly WorkStage[] }) {
  return (
    <span className="tb-thumb" aria-hidden="true">
      {stages.slice(0, 4).map((stage, at) => <span key={stage.id} className={`tb-col wb-tone is-${stageTone(stage)}`}><span className="tb-tag">{at < 3 ? stage.label : ''}</span>{at < 3 && <JobCard board={board} at={at} />}</span>)}
    </span>
  );
}

/** The board as it will stand: every column with its name, the example jobs on them, and the two groups every board ends in. */
export function MiniBoard({ board, stages }: { board: TradeBoard; stages: readonly WorkStage[] }) {
  const ends = endsUnder(board, say);
  return (
    <div className="tb-board" role="img" aria-label={tr("ตัวอย่างบอร์ด{0}", say(board.label))}>
      <ol>
        {stages.map(stage => {
          const at = board.examples.findIndex(([step]) => say(board.stages[step]) === stage.label);
          return <li key={stage.id} className={`wb-tone is-${stageTone(stage)}`}><b><span>{stage.label}</span></b>{at >= 0 && <JobCard board={board} at={at} />}</li>;
        })}
        {([[SENT_STAGE, ends.sent], [PAID_STAGE, ends.paid]] as const).map(([id, label]) => <li key={id} className={`wb-tone is-${stageTone({ id })}`}><b><span><Check aria-hidden="true" />{label}</span></b></li>)}
      </ol>
    </div>
  );
}

export interface TradeBoardsProps {
  settings: AppSettings; jobs: readonly Job[]; phone?: boolean;
  /** Puts the board on, with its name for the words said about it. */
  onTake?: (made: TradePatch, label: string) => void;
  /** The recommendation is closed for good. */
  onCloseTip?: () => void;
  /** Hands it to เลขา, with what was typed when no board matched. */
  onAsk?: (about?: string) => void;
}

/** The line that recommends, the templates, and what opens them; each is nothing where the board cannot be changed. */
export function useTradeBoards({ settings, jobs, phone = false, onTake, onCloseTip, onAsk }: TradeBoardsProps) {
  const [open, setOpen] = React.useState<{ board?: string } | null>(null);
  const bare = !workStagesOf(settings).length;
  const matches = React.useMemo(() => tradesFor(settings, jobs), [settings.workAbout, settings.onboarding, jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = (board: TradeBoard, leave: readonly string[] = [], clear = false) => { setOpen(null); onTake?.(putTradeBoard(settings, board, { leave, clear, jobs, say }), say(board.label)); };
  const first = matches[0]?.board;
  const tip = onTake && bare && !settings.tradeTipClosed ? (
    <section className={`tb-tip${phone ? ' is-phone' : ''}`} data-testid="trade-tip" aria-label={tr("เทมเพลตบอร์ด")}>
      <button type="button" className="tb-go" onClick={() => setOpen({ board: first?.id })}>
        <TradeFaces boards={first ? [first.id, ...FACES.filter(id => id !== first.id)].slice(0, 3) : FACES} />
        <span className="tb-words"><b>{first ? (phone ? say(first.label) : tr("เทมเพลตแนะนำ: {0}", say(first.label))) : tr("เลือกเทมเพลตบอร์ดตามสายงาน")}</b><small>{first ? (phone ? tr("เทมเพลตแนะนำสำหรับคุณ") : say(first.about)) : tr("กระดานคัมบังสำเร็จรูป {0} แบบ ปรับแก้ได้ทุกรายการ", TRADE_BOARDS.length)}</small></span>
        {phone ? <ChevronRight className="tb-more" aria-hidden="true" /> : <span className="tb-see">{tr("ดูเทมเพลต")}</span>}
      </button>
      {onCloseTip && <button type="button" className="tb-x" onClick={onCloseTip} aria-label={tr("ปิดคำแนะนำบอร์ด")}><X aria-hidden="true" /></button>}
    </section>
  ) : null;
  return {
    tip,
    /** Opens the templates; nothing where a board cannot be put on. */
    choose: onTake && (() => setOpen({})),
    chooser: onTake ? <TradeChooser at={open} settings={settings} jobs={jobs} phone={phone} matches={matches} onClose={() => setOpen(null)} onTake={take} onAsk={onAsk} /> : null,
  };
}

const plain = (text: string) => text.toLowerCase().replace(/[\s/·,.-]+/g, '');
/** Every word of a board, so ปิดงบ or โฉนด finds the trade it belongs to. */
const wordsOf = (board: TradeBoard) => plain([board, ...TRADE_GROUPS.filter(group => group.id === board.group)].flatMap(one => [one.label, say(one.label)]).concat(board.stages, board.stages.map(say), board.examples.flatMap(([, name]) => [name, say(name)]), board.sets.flatMap(set => [set.name, ...set.pieces])).join(' '));

function TradeChooser({ at, settings, jobs, phone, matches, onClose, onTake, onAsk }: {
  at: { board?: string } | null; settings: AppSettings; jobs: readonly Job[]; phone: boolean; matches: ReturnType<typeof tradesFor>;
  onClose: () => void; onTake: (board: TradeBoard, leave: readonly string[], clear: boolean) => void; onAsk?: (about?: string) => void;
}) {
  const [picked, setPicked] = React.useState<string | null>(null);
  const [group, setGroup] = React.useState<TradeGroupId | null>(null);
  const [typed, setTyped] = React.useState('');
  const [choosing, setChoosing] = React.useState(false);
  const [leave, setLeave] = React.useState<readonly string[]>([]);
  const [clear, setClear] = React.useState(true);
  const body = React.useRef<HTMLDivElement>(null), stood = React.useRef(0);
  const open = Boolean(at);
  const show = (id: string | null) => {
    if (id) stood.current = body.current?.scrollTop ?? 0;
    setPicked(id); setLeave([]); setClear(true); setChoosing(false);
    // Back on the templates, the person is where they were.
    requestAnimationFrame(() => { if (body.current) body.current.scrollTop = id ? 0 : stood.current; });
  };
  React.useEffect(() => { if (at) { stood.current = 0; setGroup(null); setTyped(''); show(tradeBoard(at.board)?.id ?? null); } }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const board = tradeBoard(picked), words = typed.trim(), suited = matches.slice(0, 2).map(match => match.board);
  const ordered = [...suited, ...TRADE_BOARDS.filter(one => !suited.includes(one))];
  const found = words ? ordered.filter(one => wordsOf(one).includes(plain(words))) : ordered.filter(one => !group || one.group === group);
  const looks = React.useMemo(() => new Map(open ? TRADE_BOARDS.map(one => [one.id, stagesUnder({} as AppSettings, one, [])]) : []), [open]);
  const old = React.useMemo(() => (board && open ? unusedReady(settings, board, jobs, say) : null), [board, open, settings, jobs]);
  const oldCount = old ? old.stages.length + old.columns.length + old.sets.length : 0;
  const stages = React.useMemo(() => (board && open ? stagesUnder(settings, board, jobs, leave, clear) : []), [board, open, settings, jobs, leave, clear]);
  const why = matches.find(match => match.board === board)?.from;
  const out = (word: string) => leave.includes(word);
  /** One thing the template brings; while choosing, a tick beside it keeps it or leaves it out. */
  const part = (word: string, inside: React.ReactNode) => (
    <li key={word}>{choosing
      ? <label className={out(word) ? 'is-out' : undefined}><span>{inside}</span><input type="checkbox" checked={!out(word)} onChange={() => setLeave(now => (now.includes(word) ? now.filter(one => one !== word) : [...now, word]))} /></label>
      : <span>{inside}</span>}</li>
  );
  const tone = (word: string) => stageTone(looks.get(board!.id)?.[board!.stages.indexOf(word)] ?? { id: SENT_STAGE });
  const tab = (id: TradeGroupId | null, label: string) => <button key={id ?? 'all'} type="button" role="tab" aria-selected={!words && group === id} onClick={() => { setTyped(''); setGroup(id); if (body.current) body.current.scrollTop = 0; }}>{label}</button>;
  return (
    <Modal open={open} onClose={onClose} label={tr("เลือกเทมเพลตบอร์ด")} width={1120}>
      <div className={`tb-chooser${phone ? ' is-phone' : ''}`} data-testid="trade-chooser">
        <header>
          {board
            ? <button type="button" className="tb-back" onClick={() => show(null)}><ArrowLeft aria-hidden="true" />{tr("เทมเพลตทั้งหมด")}</button>
            : <><h2>{tr("เลือกเทมเพลตบอร์ด")}</h2>
              <label className="tb-search"><Search aria-hidden="true" /><input type="text" value={typed} onChange={event => setTyped(event.target.value)} placeholder={tr("ค้นหาสายงาน")} aria-label={tr("ค้นหาสายงาน")} /></label></>}
        </header>
        {!board && <div className="tb-tabs" role="tablist" aria-label={tr("หมวดสายงาน")}>{tab(null, tr("ทั้งหมด"))}{TRADE_GROUPS.map(one => tab(one.id, say(one.label)))}</div>}
        <div className={`tb-body${board ? ' is-one' : ''}`} ref={body}>
          {!board ? <>
            <div className="tb-grid">
              {found.map(one => (
                <button key={one.id} type="button" className="tb-card" onClick={() => show(one.id)}>
                  <Thumb board={one} stages={looks.get(one.id) ?? []} />
                  <span className="tb-words"><b>{say(one.label)}</b><small>{say(one.about)}</small><small className="tb-has">{tr("{0} สถานะ, {1} ช่องข้อมูล, {2} ชุดงานย่อย", one.stages.length, one.columns.length, one.sets.length)}</small>{suited.includes(one) && <em>{tr("แนะนำสำหรับคุณ")}</em>}</span>
                </button>
              ))}
            </div>
            {!found.length && <p className="tb-nothing">{tr("ไม่พบสายงาน “{0}”", words)}</p>}
            {onAsk && <p className="tb-help">{tr("ไม่พบสายงานของคุณ")} <button type="button" onClick={() => { onClose(); onAsk(words || undefined); }}>{tr("ให้เลขาจัดบอร์ดให้")}</button></p>}
          </> : <>
            <div className="tb-stage"><MiniBoard board={board} stages={stages} /><p>{tr("งานในภาพเป็นตัวอย่าง ไม่ถูกเพิ่มลงในบอร์ดของคุณ")}</p></div>
            <div className="tb-side">
              <h3>{say(board.label)}</h3>
              <p>{say(board.about)}</p>
              {why && <p className="tb-why">{tr(WHY[why])}</p>}
              <section><h4>{tr("สถานะงาน {0} ขั้นตอน", board.stages.filter(word => !out(word)).length)}
                <button type="button" aria-pressed={choosing} onClick={() => setChoosing(now => !now)}>{choosing ? tr("เสร็จ") : tr("เลือกบางรายการ")}</button></h4>
                <ol>{board.stages.map(word => part(word, <><i className={`wb-tone is-${tone(word)}`} />{say(word)}</>))}</ol></section>
              <section><h4>{tr("ช่องข้อมูลของงาน")}</h4><ul>{board.columns.map(column => part(column.label, <>{say(column.label)}{column.kind === 'formula' && <Calculator aria-label={tr("คำนวณให้อัตโนมัติ")} />}</>))}</ul></section>
              <section><h4>{tr("ชุดงานย่อย")}</h4><ul>{board.sets.map(set => part(set.name, <>{say(set.name)}<small>{tr("{0} งานย่อย", set.pieces.length)}</small></>))}</ul></section>
            </div>
          </>}
        </div>
        {board && (
          <footer>
            {oldCount > 0
              ? <label className="tb-clear"><input type="checkbox" checked={clear} onChange={event => setClear(event.target.checked)} /><span>{tr("นำสิ่งที่ไม่ได้ใช้จากบอร์ดเดิมออก ({0} รายการ)", oldCount)}</span></label>
              : <p>{tr("เปลี่ยนชื่อ เพิ่ม หรือลบได้ทุกรายการหลังเริ่มใช้")}</p>}
            <button type="button" className={uiPrimaryButton} disabled={board.stages.every(out)} onClick={() => onTake(board, leave, clear)}>{tr("ใช้เทมเพลตนี้")}</button>
          </footer>
        )}
      </div>
    </Modal>
  );
}
