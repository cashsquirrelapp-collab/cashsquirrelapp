import React from 'react';
import { AlignLeft, Check, Loader2, Paperclip, Plus } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { spaceLabel } from '../../../../shared/plans';
import { VAULT_ACCEPT, VAULT_MAX_BYTES, type VaultFile } from '../../../../shared/vault';
import { jobFiles } from '../../../../shared/vaultStatus';
import { PART_FILES_MAX, partsOf } from '../../../../shared/jobParts';
import { FileRow, isVaultFileType, readyVaultFiles, useVaultMaybe } from '../vault/VaultProvider';
import { briefParts } from './boardData';
import { useRemoval, type Removal } from './RemoveMenu';
import { tr } from '../../i18n/tr';
import './board.css';

// Inside a job's page (owner, 2026-12-18: "สามารถกดเข้าไปดูไฟล์งานได้ ... กูแนบไฟล์งานในไลน์ มันก็จะเอามาแนบใส่ตรง brief ซึ่งช่องอ่ะ
// กูอยากให้มันเป็นแบบยืดได้"): the brief, an open white page to write on that grows with its words (same day: "ไว้หน้าโล่งๆขาวๆไว้ ...
// เว้นไว้ให้คนพิมพ์ ... เอาลิงก์อะไรมาใส่ ... สามารถมาคลิกดูได้ตรงนั้นเลย"), each link opened by a press where it is written, and the
// files kept with the job, whether attached here or sent in LINE. The same on computers and phones.
// What is typed is kept by itself (owner, 2026-12-19: "ทำไมต้องกดว่าบันทึกบรีฟด้วย ในเมื่อกูพิมพ์ลงไปแล้ว"): once the typing rests, or the box is left.

const BRIEF_MAX = 10000;
/** How long the typing rests before it is kept. */
const BRIEF_REST = 1000;

/** A text box as tall as its words; its least height is the stylesheet's. */
export function GrowingText({ value, onChange, className = '', ...rest }: { value: string; onChange: (value: string) => void }
  & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const fit = React.useCallback(() => {
    const box = ref.current, around = box?.parentElement;
    if (!box || !around) return;
    // What holds it keeps its height while it is measured, so a long page does not jump as it is typed on.
    around.style.minHeight = `${around.offsetHeight}px`;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
    around.style.minHeight = '';
  }, []);
  React.useLayoutEffect(fit, [fit, value]);
  // The page made wider or narrower changes how many lines the same words take.
  React.useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    let width = box.clientWidth;
    const watch = new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; fit(); } });
    watch.observe(box);
    return () => watch.disconnect();
  }, [fit]);
  return <textarea ref={ref} value={value} onChange={event => onChange(event.target.value)} className={className} rows={1} {...rest} />;
}

/** On a piece's page (งานย่อย): its files go in the vault under the job, and the piece keeps their ids. */
export interface PieceFiles { job: Job; files: readonly string[]; onAttached: (ids: string[]) => void }

export function JobWorkArea({ job, onSaveNote, flush, phone = false, noteMax = BRIEF_MAX, piece }: {
  job: Job; onSaveNote: (job: Job, note: string) => void; phone?: boolean;
  /** Saves what is typed, before the job form or หน้างาน opens with the job. */
  flush?: React.MutableRefObject<() => void>;
  noteMax?: number; piece?: PieceFiles;
}) {
  const saved = job.note ?? '';
  const [note, setNote] = React.useState(saved);
  const latest = React.useRef({ job, note, onSaveNote });
  latest.current = { job, note, onSaveNote };
  const before = React.useRef(saved), sent = React.useRef(saved);
  React.useEffect(() => {
    // Saved elsewhere while nothing was being typed here: show it.
    if (latest.current.note === before.current) setNote(saved);
    before.current = sent.current = saved;
  }, [saved]);
  // The words as they were when this round of typing began, for เลิกทำ; a round ends when the box is left.
  const round = React.useRef<string | null>(null);
  const [undo, setUndo] = React.useState<string | null>(null);
  const keep = React.useCallback(() => {
    const { job: last, note: typed, onSaveNote: save } = latest.current;
    if (typed === sent.current) return;
    sent.current = typed;
    setUndo(round.current);
    save(last, typed);
  }, []);
  const change = (typed: string) => { round.current ??= note; setNote(typed); };
  React.useEffect(() => {
    if (note === sent.current) return;
    const rest = window.setTimeout(keep, BRIEF_REST);
    return () => window.clearTimeout(rest);
  }, [note, keep]);
  if (flush) flush.current = keep;
  // Nothing typed is lost: the page closed, another job opened, or the phone's app put away keeps it at once.
  React.useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') keep(); };
    document.addEventListener('visibilitychange', away);
    return () => { document.removeEventListener('visibilitychange', away); keep(); };
  }, [keep]);
  const back = () => {
    if (undo === null) return;
    latest.current = { ...latest.current, note: undo };
    setNote(undo);
    keep();
    round.current = null;
    setUndo(null);
  };
  const parts = React.useMemo(() => briefParts(note), [note]);
  const linked = parts.some(part => part.href);
  const id = React.useId();
  return (
    <div className={`wb-work${phone ? ' is-phone' : ''}`}>
      <section className="wb-briefpart">
        <div className="wb-brief-head">
          <label htmlFor={id} className="wb-work-title"><AlignLeft aria-hidden="true" />{tr("บรีฟ / หมายเหตุ")}</label>
          <p className="wb-saved" role="status" data-testid="brief-saved">
            {note !== saved ? <span>{tr("กำลังบันทึก…")}</span> : undo !== null && <><Check aria-hidden="true" /><span>{tr("บันทึกแล้ว")}</span><button type="button" onMouseDown={event => event.preventDefault()} onClick={back}>{tr("เลิกทำ")}</button></>}
          </p>
        </div>
        <div className={`wb-note${linked ? ' is-linked' : ''}`}>
          <GrowingText id={id} value={note} onChange={change} onBlur={() => { keep(); round.current = null; }} maxLength={noteMax} data-testid="job-brief"
            placeholder={piece ? tr("จดบรีฟ ลิงก์ดราฟ หรือรายละเอียดของชิ้นนี้") : tr("จดบรีฟจากลูกค้า สิ่งที่ต้องส่ง ลิงก์ไฟล์ หรือรายละเอียดอื่นของงานนี้")} className="wb-brief" />
          {/* The same words over the box, letter for letter, for its links to be pressed; every other press reaches the box. */}
          {linked && <div className="wb-ink" data-testid="job-brief-ink">{parts.map((part, index) => part.href
            ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" title={tr("เปิดลิงก์")}>{part.text}</a>
            : <span key={index} aria-hidden="true">{part.text}</span>)}</div>}
        </div>
      </section>
      <JobFiles job={job} piece={piece} />
    </div>
  );
}

function JobFiles({ job, piece }: { job: Job; piece?: PieceFiles }) {
  const vault = useVaultMaybe();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = React.useState<string[]>([]);
  const [full, setFull] = React.useState(false);
  const [over, setOver] = React.useState(false);
  // A file sent in LINE a moment ago is already with the job on the server: the list is read again as the page opens.
  const reload = vault?.available ? vault.reload : null;
  React.useEffect(() => { void reload?.().catch(() => undefined); }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const take = useRemoval();
  if (!vault?.available) return null;
  // The app asks before a file goes.
  const removal = (file: VaultFile): Removal => ({ label: tr("ลบไฟล์"), run: () => vault.remove(file) });
  // What belongs to a piece is on the piece's own page; a file sent in LINE is the job's.
  const inPieces = new Set(partsOf(job).flatMap(part => part.files ?? []));
  const files = piece ? vault.files.filter(file => piece.files.includes(file.id)) : jobFiles(job, vault.files).filter(file => !inPieces.has(file.id));
  const attach = async (list: FileList | File[] | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length || busy) return;
    if (piece && files.length + picked.length > PART_FILES_MAX) { setFull(false); setProblems([tr("แนบได้ไม่เกิน {0} ไฟล์ต่องานย่อย", PART_FILES_MAX)]); return; }
    setProblems([]); setFull(false); setBusy({ done: 0, total: picked.length });
    const wrong: string[] = [];
    const ready: File[] = [];
    for (const { file, problem } of await readyVaultFiles(picked)) {
      const said = problem || (!isVaultFileType(file) ? tr("รองรับเฉพาะ PDF, JPG, PNG, WEBP, HEIC") : file.size > VAULT_MAX_BYTES ? tr("ไฟล์ใหญ่เกิน 10 MB") : '');
      if (said) wrong.push(`${file.name}: ${said}`); else ready.push(file);
    }
    const result = ready.length ? await vault.attachToJob(piece?.job ?? job, ready, (done, total) => setBusy({ done, total })) : { saved: 0, ids: [], failed: [], proRequired: false };
    if (result.ids.length) piece?.onAttached(result.ids);
    setBusy(null);
    setFull(result.proRequired);
    setProblems([...wrong, ...result.failed]);
  };
  const drop = {
    onDragOver: (event: React.DragEvent) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } },
    onDragLeave: (event: React.DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false); },
    onDrop: (event: React.DragEvent) => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); setOver(false); void attach(event.dataTransfer.files); },
  };
  return (
    <section className={`wb-files${over ? ' is-over' : ''}`} data-testid="job-files" {...drop}>
      <div className="wb-files-head">
        <h3 className="wb-work-title"><Paperclip aria-hidden="true" />{tr("ไฟล์งาน")}{files.length > 0 && <small>{tr("{0} ไฟล์", files.length)}</small>}</h3>
        <button type="button" className="wb-btn" disabled={Boolean(busy)} onClick={() => input.current?.click()}>
          {busy ? <><Loader2 className="animate-spin" aria-hidden="true" />{tr("กำลังแนบ {0}/{1}", busy.done, busy.total)}</> : <><Plus aria-hidden="true" />{tr("แนบไฟล์")}</>}
        </button>
        <input ref={input} type="file" accept={VAULT_ACCEPT} multiple hidden data-testid="job-file-input"
          onChange={event => { const list = event.target.files ? Array.from(event.target.files) : []; event.target.value = ''; void attach(list); }} />
      </div>
      {files.length > 0
        ? <ul className="wb-filelist">{files.map(file => <FileRow key={file.id} file={file} onRemove={vault.remove} {...take.rightClick(file.fileName, () => [removal(file)])} after={take.x(tr("ลบ {0}", file.fileName), removal(file))} />)}</ul>
        : <p className="wb-files-empty">{vault.ready ? piece ? tr("ยังไม่มีไฟล์ แนบรูปหรือ PDF ของชิ้นนี้ได้ที่นี่") : tr("ยังไม่มีไฟล์ ส่งรูปหรือ PDF ให้เลขาใน LINE แล้วเลือกงานนี้ ไฟล์จะมาอยู่ตรงนี้") : tr("กำลังโหลดไฟล์…")}</p>}
      {take.menu}
      {full && (
        <p role="alert" className="wb-files-note">{tr("คลังเอกสารใช้พื้นที่ครบ {0} แล้ว", spaceLabel(vault.fileLimit ?? 0))}{!vault.isPro && <>{' '}<button type="button" onClick={vault.upgrade}>{tr("ดูแพ็กเกจ")}</button></>}</p>
      )}
      {problems.map(text => <p key={text} role="alert" className="wb-files-note">{text}</p>)}
    </section>
  );
}
