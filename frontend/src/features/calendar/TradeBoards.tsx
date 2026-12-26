import React from 'react';
import { ArrowLeft, Calculator, Check, ChevronRight, LayoutTemplate, Search, X } from 'lucide-react';
import type { AppSettings, Job } from '../../../../shared/types';
import type { BoardCoverId } from '../../../../shared/boardLook';
import { PAID_STAGE, SENT_STAGE, stageTone, workStagesOf, type WorkStage } from '../../../../shared/workStages';
import { TRADE_BOARDS, TRADE_GROUPS, endsUnder, putTradeBoard, tradeBoard, tradesFor, unusedReady, type TradeBoard, type TradeGroupId, type TradePatch, type TradeReason } from '../../../../shared/tradeBoards';
import { BoardArt } from './BoardArt';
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
/** The photograph on each of a board's example jobs, in their order: what the job is about, and none twice on templates that stand near each other. */
const PICTURES: Record<string, readonly BoardCoverId[]> = {
  property: ['lamp', 'bangkok', 'harbor'], contractor: ['road', 'seacafe', 'garden'], interior: ['cat', 'music', 'seadesk'],
  event: ['resort', 'filmset', 'notes'], wedding: ['flowers', 'dusk', 'roses'], booking: ['watarun', 'camera', 'surfers'],
  photo: ['camera', 'coffee', 'clay'], editing: ['seacafe', 'bangkok', 'peaks'], design: ['music', 'notes', 'roses'], creator: ['flowers', 'sandbar', 'coffee'],
  marketing: ['bangkok', 'seacafe', 'flight'], software: ['notes', 'resort', 'seadesk'], teaching: ['harbor', 'camera', 'notes'], consulting: ['coffee', 'bangkok', 'seadesk'],
  made_to_order: ['clay', 'surfers', 'flowers'], general: ['notes', 'lake', 'rain'],
};
/** How many plain cards stand under each column's first one, so no two templates side by side have the same outline. */
const UNDER = [[2, 0, 1], [0, 2, 1], [1, 0, 2], [0, 1, 2], [1, 2, 0]] as const;
const picturesOf = (board: TradeBoard) => PICTURES[board.id] ?? PICTURES.general;
const stagesUnder = (settings: AppSettings, board: TradeBoard, jobs: readonly Job[], leave: readonly string[] = [], clear = false) => workStagesOf(putTradeBoard(settings, board, { leave, clear, jobs, say }).patch);

/** A template at a glance: the steps its example jobs stand at, each with its photograph. No words, so it stays a picture at any size. */
function Thumb({ board, stages }: { board: TradeBoard; stages: readonly WorkStage[] }) {
  const at = board.examples.map(([step]) => step), under = UNDER[TRADE_BOARDS.indexOf(board) % UNDER.length];
  return (
    <span className="tb-thumb" aria-hidden="true">
      {at.map((step, column) => (
        <span key={column} className={`tb-col wb-tone is-${stageTone(stages[step] ?? { id: SENT_STAGE })}`}>
          <i />
          <span className="tb-mini"><BoardArt cover={picturesOf(board)[column]} card /><u /></span>
          {Array.from({ length: under[column] }, (_, card) => <span key={card} className="tb-mini"><u /><u /></span>)}
        </span>
      ))}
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
          return (
            <li key={stage.id} className={`wb-tone is-${stageTone(stage)}`}>
              <b><span>{stage.label}</span></b>
              {at >= 0 && <span className="tb-job"><BoardArt cover={picturesOf(board)[at]} card /><span>{say(board.examples[at][1])}</span></span>}
            </li>
          );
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
        <LayoutTemplate aria-hidden="true" />
        <span className="tb-words"><b>{first ? tr("เทมเพลตบอร์ดสำหรับสายงาน{0}", say(first.label)) : tr("เลือกเทมเพลตบอร์ดตามสายงาน")}</b><small>{first ? say(first.about) : tr("มีให้เลือก {0} แบบ แก้ไขได้ทุกรายการ", TRADE_BOARDS.length)}</small></span>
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
                  <span className="tb-words"><b>{say(one.label)}</b><small>{say(one.about)}</small>{suited.includes(one) && <em>{tr("แนะนำสำหรับคุณ")}</em>}</span>
                </button>
              ))}
            </div>
            {!found.length && <p className="tb-nothing">{tr("ไม่พบสายงาน “{0}”", words)}</p>}
            {onAsk && <p className="tb-help">{tr("ไม่มีสายงานของคุณ")} <button type="button" onClick={() => { onClose(); onAsk(words || undefined); }}>{tr("ให้เลขาจัดบอร์ดให้")}</button></p>}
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
              : <p>{tr("ใช้แล้วเปลี่ยนชื่อ เพิ่ม หรือลบได้ทุกรายการ")}</p>}
            <button type="button" className={uiPrimaryButton} disabled={board.stages.every(out)} onClick={() => onTake(board, leave, clear)}>{tr("ใช้เทมเพลตนี้")}</button>
          </footer>
        )}
      </div>
    </Modal>
  );
}
