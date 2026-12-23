import React from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import type { Job, JobExtra, JobPart } from '../../../../shared/types';
import { EXTRAS_MAX, EXTRA_COUNT_MAX, EXTRA_NAME_MAX, PIECE_TIMES_MAX, addExtra, addPieceExtra, basePrice, chargedPieces, countEach, countPiece, dropPieces, editExtra, extraAmount, extrasEdit, extrasOf, extrasTotal, pieceAmount, pieceExtras, pieceTimes, pieceTotal, tidyTerms, type ExtraTerms } from '../../../../shared/jobExtras';
import { partsOf } from '../../../../shared/jobParts';
import { formatCurrency, toLocalDateKey } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { tr } from '../../i18n/tr';
import type { Apply } from './JobFields';
import { useRemoval, type Removal } from './RemoveMenu';
import './board.css';

// คิดเงินเพิ่ม on a job's page (owner, 2026-12-19: "สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย ให้มันดูอิสระมากกว่าเดิม"): a line
// is a name, a price and how many times it was done, with those the price already holds left out. One more time is one press.
// On a งานย่อย's own page (`part`; owner, same day: "คลิป 1 คลิป 2 คลิป 3 ไม่มีในการคิดเงินเพิ่ม"): the same lines, counted for that piece alone.
// What a line is and what it does to the money owed is in shared/jobExtras.ts.

export type UsedTerms = readonly Pick<JobExtra, 'name' | 'price' | 'free'>[];

/** "ครั้งละ ฿300 หลังครบ 4 ครั้ง" */
export const termsWords = ({ price, free }: Pick<JobExtra, 'price' | 'free'>) => (free ? tr("ครั้งละ {0} หลังครบ {1} ครั้ง", formatCurrency(price), free) : tr("ครั้งละ {0}", formatCurrency(price)));
/** A long lot shows the pieces counted so far until all of them are asked for. */
const PIECES_SHOWN = 6;

interface Props {
  job: Job;
  /** Without it the lines are only read. */
  apply?: Apply;
  used?: (job: Job) => UsedTerms;
  phone?: boolean;
  /** On this piece's own page. */
  part?: JobPart;
  /** Nothing there yet: the form is open at once. */
  start?: boolean;
}

export function JobExtras({ job, apply, used, phone = false, part, start = false }: Props) {
  const all = extrasOf(job), parts = partsOf(job), piece = part?.id;
  const extras = piece ? pieceExtras(job, piece) : all, total = piece ? pieceTotal(job, piece) : extrasTotal(job);
  // A condition counted on the job as a whole counts nothing here until it is told to.
  const whole = piece ? all.filter(extra => !extra.each && !extra.stage && extra.free > 0) : [];
  /** A line's id, or 'new'. */
  const [open, setOpen] = React.useState<string | null>(start && !extras.length && !whole.length ? 'new' : null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const save = (next: JobExtra[], words: string) => {
    const edit = extrasEdit(job, next, toLocalDateKey());
    setProblem(edit.problem ? tr("รับเงินส่วนนี้ไว้แล้ว ลดยอดต่ำกว่าที่รับไม่ได้") : null);
    if (edit.patch) apply?.(edit.patch, words, true);
    return Boolean(edit.patch);
  };
  const count = (extra: JobExtra, times: number) => save(editExtra(all, extra.id, { count: times }), tr("{0} {1} ครั้ง", extra.name, times));
  const countOn = (extra: JobExtra, on: string, name: string, times: number) => save(countPiece(all, extra.id, on, times), tr("{0} {1} ครั้ง", `${name} · ${extra.name}`, times));
  const gone = (extra: JobExtra) => tr("ลบ {0} แล้ว", extra.name);
  const remove = (extra: JobExtra) => save(all.filter(item => item.id !== extra.id), gone(extra));
  /** Only what it added to this piece: an amount of its own, or a status it came to. */
  const own = (extra: JobExtra) => Boolean(piece) && (!extra.each || !extra.free);
  const takeOff = (extra: JobExtra) => (own(extra) ? save(dropPieces(all, [piece!], extra.id), gone(extra)) : remove(extra));
  const take = useRemoval();
  const removal = (extra: JobExtra): Removal | undefined => {
    if (!apply) return undefined;
    const amount = piece && own(extra) ? pieceAmount(extra, piece) : extraAmount(extra);
    if (piece && !own(extra)) return { label: tr("ลบเงื่อนไขนี้"), run: () => takeOff(extra), always: true,
      ask: amount ? tr("ลบ {0} ของทุกชิ้นหรือไม่ ยอด {1} จะถูกเอาออกจากมูลค่างาน", extra.name, formatCurrency(amount)) : tr("ลบ {0} ของทุกชิ้นหรือไม่", extra.name) };
    return { label: tr("ลบรายการนี้"), run: () => takeOff(extra), ask: amount ? tr("ลบ {0} หรือไม่ ยอดนี้จะถูกเอาออกจากมูลค่างาน", extra.name) : tr("ลบ {0} หรือไม่", extra.name) };
  };

  const offers = (): UsedTerms => {
    const here = piece ? all.filter(extra => extra.each && !extras.includes(extra)) : [];
    return [...here, ...(used?.(job) ?? [])].slice(0, 4);
  };
  const keep = (extra: JobExtra | undefined, terms: ExtraTerms, each: boolean) => {
    const on = piece ? [piece] : [];
    if (!extra) return each ? addPieceExtra(all, terms, on) : addExtra(all, terms);
    const { count: times, ...rest } = terms, turned = countEach(all, extra.id, each);
    if (!each) return editExtra(turned, extra.id, extra.each ? rest : terms);
    const next = editExtra(turned, extra.id, rest);
    return piece ? countPiece(next, extra.id, piece, times) : next;
  };
  const form = (extra?: JobExtra) => (
    <ExtraForm key={extra?.id ?? 'new'} extra={extra} part={part} choice={!piece && parts.length > 0} used={extra ? [] : offers()} onClose={() => setOpen(null)}
      times={extra && (piece ? pieceTimes(extra, piece) : extra.count)}
      onRemove={extra && (() => { if (takeOff(extra)) setOpen(null); })} removeWords={extra && piece && !own(extra) ? tr("ลบเงื่อนไขนี้") : tr("ลบรายการนี้")}
      onSave={(terms, each) => { if (save(keep(extra, terms, each), tr("บันทึก {0} แล้ว", terms.name))) setOpen(null); }} />
  );
  const name = (extra: JobExtra, small: React.ReactNode, still = false) => (apply && !still
    ? <button type="button" className="wb-extra-name" aria-label={tr("แก้ไข {0}", extra.name)} onClick={() => { setProblem(null); setOpen(extra.id); }}><b>{extra.name}</b><small>{small}</small></button>
    : <span className="wb-extra-name"><b>{extra.name}</b><small>{small}</small></span>);
  const sum = (amount: number) => <span className={`wb-extra-sum${amount ? '' : ' is-none'}`}>{amount ? `+${formatCurrency(amount)}` : tr("ยังไม่คิด")}</span>;

  if (!apply && !extras.length) return <div className="wb-still"><span>—</span></div>;
  return (
    <div className={`wb-extras${phone ? ' is-phone' : ''}`} data-testid="job-extras">
      {extras.length > 0 && (
        <ul>
          {extras.map(extra => (open === extra.id ? <li key={extra.id} className="is-open">{form(extra)}</li> : (
            <li key={extra.id} data-extra={extra.id} {...take.rightClick(extra.name, () => [removal(extra)])}>
              {piece ? <>
                {extra.each ? name(extra, termsWords(extra)) : name(extra, tr("คิดเมื่อมาสถานะนี้"), true)}
                {extra.each ? <Times name={extra.name} times={pieceTimes(extra, piece)} most={PIECE_TIMES_MAX} onSet={apply && (times => countOn(extra, piece, part!.name, times))} /> : <span className="wb-times" />}
                {sum(pieceAmount(extra, piece))}
              </> : <>
                {name(extra, extra.each ? <>{termsWords(extra)} · {tr("นับแยกแต่ละชิ้น")}</> : extra.from && chargedPieces(job, extra).names.length ? chargedPieces(job, extra).names.join(', ') : termsWords(extra))}
                {extra.each ? <span className="wb-times" /> : <Times name={extra.name} times={extra.count} most={EXTRA_COUNT_MAX} onSet={apply && (times => count(extra, times))} />}
                {sum(extraAmount(extra))}
              </>}
              {take.x(tr("ลบ {0}", extra.name), removal(extra))}
              {!piece && extra.each && <PieceTimes extra={extra} parts={parts} sum={sum} onSet={apply && ((on, label, times) => countOn(extra, on, label, times))} />}
            </li>
          )))}
        </ul>
      )}
      {take.menu}
      {problem && <p role="alert" className="wb-problem">{problem}</p>}
      {whole.map(extra => (
        <div key={extra.id} className="wb-extra-whole">
          <span><b>{extra.name}</b><small>{termsWords(extra)} · {tr("นับรวมทั้งงาน")}</small></span>
          {apply && <button type="button" className="wb-btn" onClick={() => save(countEach(all, extra.id, true, piece), tr("{0} นับแยกแต่ละชิ้นแล้ว", extra.name))}>{tr("นับแยกแต่ละชิ้น")}</button>}
        </div>
      ))}
      {total > 0 && <p className="wb-extras-sum">{piece ? tr("ชิ้นนี้คิดเพิ่ม {0} รวมอยู่ในมูลค่างาน {1} แล้ว", formatCurrency(total), formatCurrency(job.value || 0))
        : tr("ราคางาน {0} รวมคิดเพิ่ม {1} เป็น {2}", formatCurrency(basePrice(job)), formatCurrency(total), formatCurrency(job.value || 0))}</p>}
      {open === 'new' ? form() : apply && all.length < EXTRAS_MAX && (
        <button type="button" className="wb-extra-add" onClick={() => { setProblem(null); setOpen('new'); }}><Plus aria-hidden="true" />{extras.length ? tr("เพิ่มอีกรายการ") : tr("ใส่ยอดเงินหรือเงื่อนไข")}</button>
      )}
    </div>
  );
}

/** − 5 ครั้ง + */
function Times({ name, times, most, onSet }: { name: string; times: number; most: number; onSet?: (times: number) => void }) {
  return (
    <span className="wb-times" role="group" aria-label={tr("จำนวนครั้งของ {0}", name)}>
      {onSet && <button type="button" disabled={times <= 0} onClick={() => onSet(times - 1)} aria-label={tr("ลด {0} หนึ่งครั้ง", name)}><Minus aria-hidden="true" /></button>}
      <output>{tr("{0} ครั้ง", times)}</output>
      {onSet && <button type="button" disabled={times >= most} onClick={() => onSet(times + 1)} aria-label={tr("เพิ่ม {0} หนึ่งครั้ง", name)}><Plus aria-hidden="true" /></button>}
    </span>
  );
}

/** Under a condition of the lot: its pieces, each with its own times, so none has to be opened to count one more. */
function PieceTimes({ extra, parts, sum, onSet }: { extra: JobExtra; parts: readonly JobPart[]; sum: (amount: number) => React.ReactNode; onSet?: (piece: string, name: string, times: number) => void }) {
  const [all, setAll] = React.useState(false);
  // Money received for a piece that was then deleted keeps its line.
  const lost = Object.keys(extra.each ?? {}).filter(id => !parts.some(part => part.id === id)).map(id => ({ id, name: tr("งานย่อยที่ลบแล้ว") }));
  const rows = [...parts, ...lost], counted = rows.filter(row => pieceTimes(extra, row.id) > 0), long = rows.length > PIECES_SHOWN && onSet;
  const shown = onSet && (all || !long) ? rows : counted;
  return (
    <div className="wb-eachlist">
      {shown.length > 0 && (
        <ul>
          {shown.map(row => (
            <li key={row.id} data-piece={row.id}>
              <span className="wb-each-name">{row.name}</span>
              <Times name={`${extra.name} · ${row.name}`} times={pieceTimes(extra, row.id)} most={PIECE_TIMES_MAX} onSet={onSet && (times => onSet(row.id, row.name, times))} />
              {sum(pieceAmount(extra, row.id))}
            </li>
          ))}
        </ul>
      )}
      {long && <button type="button" className="wb-extra-add" aria-expanded={all} onClick={() => setAll(!all)}>{all ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{all ? tr("ดูเฉพาะชิ้นที่นับแล้ว") : counted.length ? tr("ดูครบทั้ง {0} ชิ้น", rows.length) : tr("นับให้แต่ละชิ้น {0} ชิ้น", rows.length)}</button>}
    </div>
  );
}

function ExtraForm({ extra, times, part, choice, used, onSave, onRemove, removeWords, onClose }: {
  extra?: JobExtra; times?: number; part?: JobPart;
  /** In a lot: counted on each piece by itself, or on the job as a whole. */
  choice: boolean;
  used: UsedTerms; onSave: (terms: ExtraTerms, each: boolean) => void; onRemove?: () => void; removeWords: string; onClose: () => void;
}) {
  const [name, setName] = React.useState(extra?.name ?? '');
  const [price, setPrice] = React.useState(extra ? String(extra.price) : '');
  const [free, setFree] = React.useState(extra?.free ? String(extra.free) : '');
  const [picked, setPicked] = React.useState<boolean | null>(extra ? Boolean(extra.each) : null);
  // Drafts and the like are included piece by piece; an amount alone (ค่าเดินทาง) is the whole job's, until it is said.
  const each = part ? true : choice ? picked ?? Number(free) > 0 : Boolean(extra?.each);
  // Until it is typed: once, or as many as are held in the price when there are some, so nothing is charged yet.
  const [count, setCount] = React.useState<string | null>(times === undefined ? null : String(times));
  const done = count ?? (Number(free) ? '0' : '1'), counts = Boolean(part) || !each;
  const terms = tidyTerms({ name, price: Number(price), free: Number(free), count: Number(done) });
  const box = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const id = React.useId();
  return (
    <form ref={box} className="wb-extraform" onSubmit={event => { event.preventDefault(); if (terms) onSave(terms, each); }} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); event.preventDefault(); onClose(); } }}>
      {used.length > 0 && !name && !price && (
        <div className="wb-extra-used" role="group" aria-label={tr("เงื่อนไขที่เคยใช้")}>
          {used.map(item => <button key={`${item.name}${item.price}`} type="button" onClick={() => { setName(item.name); setPrice(String(item.price)); setFree(item.free ? String(item.free) : ''); }}><b>{item.name}</b>{termsWords(item)}</button>)}
        </div>
      )}
      <label htmlFor={`${id}n`} className="is-wide"><span>{tr("คิดเพิ่มค่าอะไร")}</span><input id={`${id}n`} autoFocus value={name} maxLength={EXTRA_NAME_MAX} autoComplete="off" enterKeyHint="next" placeholder={tr("เช่น แก้เกินดราฟ หรือค่าเดินทาง")} onChange={event => setName(event.target.value)} /></label>
      <label htmlFor={`${id}p`}><span>{tr("ครั้งละกี่บาท")}</span><NumberInput id={`${id}p`} value={price} onChange={setPrice} maxDecimals={2} allowNegative={false} placeholder="300" enterKeyHint="next" /></label>
      <label htmlFor={`${id}f`}><span>{tr("รวมในราคาแล้วกี่ครั้ง")}</span><NumberInput data-not-money id={`${id}f`} value={free} onChange={setFree} maxDecimals={0} allowNegative={false} placeholder="0" enterKeyHint={counts ? 'next' : 'done'} /></label>
      {counts && <label htmlFor={`${id}c`}><span>{part ? tr("ชิ้นนี้ทำไปแล้วกี่ครั้ง") : tr("ทำไปแล้วกี่ครั้ง")}</span><NumberInput data-not-money id={`${id}c`} value={done} onChange={setCount} maxDecimals={0} allowNegative={false} enterKeyHint="done" /></label>}
      {choice && !part && (
        <div className="wb-eachpick is-wide" role="group" aria-label={tr("นับจำนวนครั้ง")}>
          <button type="button" aria-pressed={each} onClick={() => setPicked(true)}>{tr("นับแยกแต่ละชิ้น")}</button>
          <button type="button" aria-pressed={!each} onClick={() => setPicked(false)}>{tr("นับรวมทั้งงาน")}</button>
        </div>
      )}
      <p className="is-wide" role="status">{terms ? (
        <>{terms.free ? tr("ตั้งแต่ครั้งที่ {0} คิดครั้งละ {1}", terms.free + 1, formatCurrency(terms.price)) : tr("คิดครั้งละ {0}", formatCurrency(terms.price))}{' '}
          {each && (part ? terms.free > 0 && <>{tr("ใช้กับทุกชิ้นในงานนี้ แต่ละชิ้นนับของตัวเอง")}{' '}</> : tr("แต่ละชิ้นนับของตัวเอง กดบวกที่ชิ้นนั้นเมื่อทำเพิ่ม"))}
          {counts && <b>{extraAmount(terms) ? tr("ตอนนี้เพิ่ม {0}", formatCurrency(extraAmount(terms))) : tr("ตอนนี้ยังไม่คิดเพิ่ม")}</b>}</>
      ) : tr("ยอดนี้รวมเข้ามูลค่างานให้เอง")}</p>
      <div className="wb-extraform-do is-wide">
        {onRemove && <button type="button" className="wb-btn is-remove" onClick={onRemove}>{removeWords}</button>}
        <button type="button" className="wb-btn" onClick={onClose}>{tr("ยกเลิก")}</button>
        <button type="submit" className="wb-btn is-strong" disabled={!terms}>{extra ? tr("บันทึก") : tr("เพิ่ม")}</button>
      </div>
    </form>
  );
}
