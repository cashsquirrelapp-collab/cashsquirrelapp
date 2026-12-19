import React from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Job, JobExtra } from '../../../../shared/types';
import { EXTRAS_MAX, EXTRA_NAME_MAX, addExtra, basePrice, editExtra, extraAmount, extrasEdit, extrasOf, extrasTotal, tidyTerms } from '../../../../shared/jobExtras';
import { formatCurrency, toLocalDateKey } from '../../utils';
import NumberInput from '../../components/ui/NumberInput';
import { tr } from '../../i18n/tr';
import type { Apply } from './JobFields';
import { useRemoval, type Removal } from './RemoveMenu';

// คิดเงินเพิ่ม on a job's page (owner, 2026-12-19: "สมมติกูเกินดราฟที่ 4 แล้ว กูจะคิดดราฟละ 300 ... สามารถใส่ยอดเงินได้ด้วย ให้มันดูอิสระ"): each line
// is a name, a price and how many times it was done, with those the price already holds left out. One more time is one press.
// What a line is and what it does to the money owed is in shared/jobExtras.ts.

export type UsedTerms = readonly Pick<JobExtra, 'name' | 'price' | 'free'>[];

/** "ครั้งละ ฿300 หลังครบ 4 ครั้ง" */
export const termsWords = ({ price, free }: Pick<JobExtra, 'price' | 'free'>) => (free ? tr("ครั้งละ {0} หลังครบ {1} ครั้ง", formatCurrency(price), free) : tr("ครั้งละ {0}", formatCurrency(price)));

export function JobExtras({ job, apply, used, phone = false }: { job: Job; /** Without it the lines are only read. */ apply?: Apply; used?: (job: Job) => UsedTerms; phone?: boolean }) {
  const extras = extrasOf(job), total = extrasTotal(job);
  /** A line's id, or 'new'. */
  const [open, setOpen] = React.useState<string | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const save = (next: JobExtra[], words: string) => {
    const edit = extrasEdit(job, next, toLocalDateKey());
    setProblem(edit.problem ? tr("รับเงินส่วนนี้ไว้แล้ว ลดยอดต่ำกว่าที่รับไม่ได้") : null);
    if (edit.patch) apply?.(edit.patch, words, true);
    return Boolean(edit.patch);
  };
  const times = (extra: JobExtra, by: number) => save(editExtra(extras, extra.id, { count: extra.count + by }), tr("{0} {1} ครั้ง", extra.name, extra.count + by));
  const remove = (extra: JobExtra) => save(extras.filter(item => item.id !== extra.id), tr("ลบ {0} แล้ว", extra.name));
  const take = useRemoval();
  const removal = (extra: JobExtra): Removal | undefined => apply && { label: tr("ลบรายการนี้"), run: () => remove(extra),
    ask: extraAmount(extra) ? tr("ลบ {0} หรือไม่ ยอดนี้จะถูกเอาออกจากมูลค่างาน", extra.name) : tr("ลบ {0} หรือไม่", extra.name) };
  const form = (extra?: JobExtra) => (
    <ExtraForm key={extra?.id ?? 'new'} extra={extra} used={extra ? [] : used?.(job) ?? []} onClose={() => setOpen(null)}
      onRemove={extra && (() => { if (remove(extra)) setOpen(null); })}
      onSave={terms => { if (save(extra ? editExtra(extras, extra.id, terms) : addExtra(extras, terms), tr("บันทึก {0} แล้ว", terms.name))) setOpen(null); }} />
  );
  if (!apply && !extras.length) return <div className="wb-still"><span>—</span></div>;
  return (
    <div className={`wb-extras${phone ? ' is-phone' : ''}`} data-testid="job-extras">
      {extras.length > 0 && (
        <ul>
          {extras.map(extra => (open === extra.id ? <li key={extra.id} className="is-open">{form(extra)}</li> : (
            <li key={extra.id} {...take.rightClick(extra.name, () => [removal(extra)])}>
              {apply ? <button type="button" className="wb-extra-name" aria-label={tr("แก้ไข {0}", extra.name)} onClick={() => { setProblem(null); setOpen(extra.id); }}><b>{extra.name}</b><small>{termsWords(extra)}</small></button>
                : <span className="wb-extra-name"><b>{extra.name}</b><small>{termsWords(extra)}</small></span>}
              <span className="wb-times" role="group" aria-label={tr("จำนวนครั้งของ {0}", extra.name)}>
                {apply && <button type="button" disabled={extra.count <= 0} onClick={() => times(extra, -1)} aria-label={tr("ลด {0} หนึ่งครั้ง", extra.name)}><Minus aria-hidden="true" /></button>}
                <output>{tr("{0} ครั้ง", extra.count)}</output>
                {apply && <button type="button" onClick={() => times(extra, 1)} aria-label={tr("เพิ่ม {0} หนึ่งครั้ง", extra.name)}><Plus aria-hidden="true" /></button>}
              </span>
              <span className={`wb-extra-sum${extraAmount(extra) ? '' : ' is-none'}`}>{extraAmount(extra) ? `+${formatCurrency(extraAmount(extra))}` : tr("ยังไม่คิด")}</span>
              {take.x(tr("ลบ {0}", extra.name), removal(extra))}
            </li>
          )))}
        </ul>
      )}
      {take.menu}
      {problem && <p role="alert" className="wb-problem">{problem}</p>}
      {total > 0 && <p className="wb-extras-sum">{tr("ราคางาน {0} รวมคิดเพิ่ม {1} เป็น {2}", formatCurrency(basePrice(job)), formatCurrency(total), formatCurrency(job.value || 0))}</p>}
      {open === 'new' ? form() : apply && extras.length < EXTRAS_MAX && (
        <button type="button" className="wb-extra-add" onClick={() => { setProblem(null); setOpen('new'); }}><Plus aria-hidden="true" />{extras.length ? tr("เพิ่มอีกรายการ") : tr("ใส่ยอดเงินหรือเงื่อนไข")}</button>
      )}
    </div>
  );
}

function ExtraForm({ extra, used, onSave, onRemove, onClose }: { extra?: JobExtra; used: UsedTerms; onSave: (terms: { name: string; price: number; free: number; count: number }) => void; onRemove?: () => void; onClose: () => void }) {
  const [name, setName] = React.useState(extra?.name ?? '');
  const [price, setPrice] = React.useState(extra ? String(extra.price) : '');
  const [free, setFree] = React.useState(extra?.free ? String(extra.free) : '');
  // Until it is typed: once, or as many as are held in the price when there are some, so nothing is charged yet.
  const [count, setCount] = React.useState<string | null>(extra ? String(extra.count) : null);
  const done = count ?? (Number(free) ? '0' : '1');
  const terms = tidyTerms({ name, price: Number(price), free: Number(free), count: Number(done) });
  const box = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const id = React.useId();
  return (
    <form ref={box} className="wb-extraform" onSubmit={event => { event.preventDefault(); if (terms) onSave(terms); }} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); onClose(); } }}>
      {used.length > 0 && !name && !price && (
        <div className="wb-extra-used" role="group" aria-label={tr("เงื่อนไขที่เคยใช้")}>
          {used.map(item => <button key={item.name} type="button" onClick={() => { setName(item.name); setPrice(String(item.price)); setFree(item.free ? String(item.free) : ''); }}><b>{item.name}</b>{termsWords(item)}</button>)}
        </div>
      )}
      <label htmlFor={`${id}n`} className="is-wide"><span>{tr("คิดเพิ่มค่าอะไร")}</span><input id={`${id}n`} autoFocus value={name} maxLength={EXTRA_NAME_MAX} autoComplete="off" enterKeyHint="next" placeholder={tr("เช่น แก้เกินดราฟ หรือค่าเดินทาง")} onChange={event => setName(event.target.value)} /></label>
      <label htmlFor={`${id}p`}><span>{tr("ครั้งละกี่บาท")}</span><NumberInput id={`${id}p`} value={price} onChange={setPrice} maxDecimals={2} allowNegative={false} placeholder="300" enterKeyHint="next" /></label>
      <label htmlFor={`${id}f`}><span>{tr("รวมในราคาแล้วกี่ครั้ง")}</span><NumberInput id={`${id}f`} value={free} onChange={setFree} maxDecimals={0} allowNegative={false} placeholder="0" enterKeyHint="next" /></label>
      <label htmlFor={`${id}c`}><span>{tr("ทำไปแล้วกี่ครั้ง")}</span><NumberInput id={`${id}c`} value={done} onChange={setCount} maxDecimals={0} allowNegative={false} enterKeyHint="done" /></label>
      <p className="is-wide" role="status">{terms ? (
        <>{terms.free ? tr("ตั้งแต่ครั้งที่ {0} คิดครั้งละ {1}", terms.free + 1, formatCurrency(terms.price)) : tr("คิดครั้งละ {0}", formatCurrency(terms.price))} <b>{extraAmount(terms) ? tr("ตอนนี้เพิ่ม {0}", formatCurrency(extraAmount(terms))) : tr("ตอนนี้ยังไม่คิดเพิ่ม")}</b></>
      ) : tr("ยอดนี้รวมเข้ามูลค่างานให้เอง")}</p>
      <div className="wb-extraform-do is-wide">
        {onRemove && <button type="button" className="wb-btn is-remove" onClick={onRemove}>{tr("ลบรายการนี้")}</button>}
        <button type="button" className="wb-btn" onClick={onClose}>{tr("ยกเลิก")}</button>
        <button type="submit" className="wb-btn is-strong" disabled={!terms}>{extra ? tr("บันทึก") : tr("เพิ่ม")}</button>
      </div>
    </form>
  );
}
