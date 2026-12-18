import React from 'react';
import { AlignLeft, ExternalLink, Link2, Loader2, Paperclip, Plus } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { spaceLabel } from '../../../../shared/plans';
import { VAULT_ACCEPT, VAULT_MAX_BYTES } from '../../../../shared/vault';
import { jobFiles } from '../../../../shared/vaultStatus';
import { FileRow, isVaultFileType, readyVaultFiles, useVaultMaybe } from '../vault/VaultProvider';
import { briefLinks, linkWords } from './boardData';
import { tr } from '../../i18n/tr';
import './board.css';

// Inside a job's page (owner, 2026-12-18: "สามารถกดเข้าไปดูไฟล์งานได้ ... กูแนบไฟล์งานในไลน์ มันก็จะเอามาแนบใส่ตรง brief ซึ่งช่องอ่ะ
// กูอยากให้มันเป็นแบบยืดได้"): the brief, a box as tall as its words that can also be pulled taller, the links written in it,
// and the files kept with the job, whether attached here or sent in LINE. The same on computers and phones.

const BRIEF_MAX = 10000;

/** A text box that grows with what is written; pulled taller by hand, it stays at least that tall. */
export function GrowingText({ value, onChange, minHeight, className = '', ...rest }: { value: string; onChange: (value: string) => void; minHeight: number }
  & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const byHand = React.useRef(0);
  const set = React.useRef(0);
  const fit = React.useCallback(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = 'auto';
    const height = Math.max(minHeight, byHand.current, box.scrollHeight + box.offsetHeight - box.clientHeight);
    box.style.height = `${height}px`;
    set.current = height;
  }, [minHeight]);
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
  return (
    <textarea ref={ref} value={value} onChange={event => onChange(event.target.value)} className={className} rows={1}
      onPointerUp={() => { const now = ref.current?.offsetHeight ?? 0; if (Math.abs(now - set.current) > 2) { byHand.current = now; set.current = now; } }} {...rest} />
  );
}

export function JobWorkArea({ job, onSaveNote, flush, phone = false }: {
  job: Job; onSaveNote: (job: Job, note: string) => void; phone?: boolean;
  /** Saves what is typed, before the job form or หน้างาน opens with the job. */
  flush?: React.MutableRefObject<() => void>;
}) {
  const saved = job.note ?? '';
  const [note, setNote] = React.useState(saved);
  const dirty = note !== saved;
  // What was typed is never lost: another job opened, or the page closed, keeps it (บันทึกบรีฟ is still there to press).
  const latest = React.useRef({ job, note, saved, onSaveNote });
  latest.current = { job, note, saved, onSaveNote };
  const before = React.useRef(saved);
  React.useEffect(() => {
    // Saved elsewhere while nothing was being typed here: show it.
    if (latest.current.note === before.current) setNote(saved);
    before.current = saved;
  }, [saved]);
  const kept = React.useRef<string | null>(null);
  const keep = React.useCallback(() => {
    const { job: last, note: typed, saved: was, onSaveNote: save } = latest.current;
    if (typed === was || kept.current === typed) return;
    kept.current = typed;
    save(last, typed);
  }, []);
  if (flush) flush.current = keep;
  React.useEffect(() => keep, [keep]);
  const links = React.useMemo(() => briefLinks(note), [note]);
  const id = React.useId();
  return (
    <div className={`wb-work${phone ? ' is-phone' : ''}`}>
      <section>
        <label htmlFor={id} className="wb-work-title"><AlignLeft aria-hidden="true" />{tr("บรีฟ / หมายเหตุ")}</label>
        <GrowingText id={id} value={note} onChange={setNote} minHeight={phone ? 96 : 140} maxLength={BRIEF_MAX} data-testid="job-brief"
          placeholder={tr("จดบรีฟจากลูกค้า สิ่งที่ต้องส่ง ลิงก์ไฟล์ หรือรายละเอียดอื่นของงานนี้")} className="wb-brief" />
        {dirty && (
          <div className="wb-brief-actions">
            <button type="button" className="wb-btn" onClick={() => setNote(saved)}>{tr("ยกเลิก")}</button>
            <button type="button" className="wb-btn is-strong" onClick={() => onSaveNote(job, note)}>{tr("บันทึกบรีฟ")}</button>
          </div>
        )}
        {links.length > 0 && (
          <ul className="wb-links" aria-label={tr("ลิงก์ในบรีฟ")}>
            {links.map(href => (
              <li key={href}><a href={href} target="_blank" rel="noopener noreferrer"><Link2 aria-hidden="true" /><span>{linkWords(href)}</span><ExternalLink aria-hidden="true" /></a></li>
            ))}
          </ul>
        )}
      </section>
      <JobFiles job={job} />
    </div>
  );
}

function JobFiles({ job }: { job: Job }) {
  const vault = useVaultMaybe();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState<{ done: number; total: number } | null>(null);
  const [problems, setProblems] = React.useState<string[]>([]);
  const [full, setFull] = React.useState(false);
  const [over, setOver] = React.useState(false);
  // A file sent in LINE a moment ago is already with the job on the server: the list is read again as the page opens.
  const reload = vault?.available ? vault.reload : null;
  React.useEffect(() => { void reload?.().catch(() => undefined); }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!vault?.available) return null;
  const files = jobFiles(job, vault.files);
  const attach = async (list: FileList | File[] | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length || busy) return;
    setProblems([]); setFull(false); setBusy({ done: 0, total: picked.length });
    const wrong: string[] = [];
    const ready: File[] = [];
    for (const { file, problem } of await readyVaultFiles(picked)) {
      const said = problem || (!isVaultFileType(file) ? tr("รองรับเฉพาะ PDF, JPG, PNG, WEBP, HEIC") : file.size > VAULT_MAX_BYTES ? tr("ไฟล์ใหญ่เกิน 10 MB") : '');
      if (said) wrong.push(`${file.name}: ${said}`); else ready.push(file);
    }
    const result = ready.length ? await vault.attachToJob(job, ready, (done, total) => setBusy({ done, total })) : { saved: 0, failed: [], proRequired: false };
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
        ? <ul className="wb-filelist">{files.map(file => <FileRow key={file.id} file={file} onRemove={vault.remove} />)}</ul>
        : <p className="wb-files-empty">{vault.ready ? tr("ยังไม่มีไฟล์ ส่งรูปหรือ PDF ให้เลขาใน LINE แล้วเลือกงานนี้ ไฟล์จะมาอยู่ตรงนี้") : tr("กำลังโหลดไฟล์…")}</p>}
      {full && (
        <p role="alert" className="wb-files-note">{tr("คลังเอกสารใช้พื้นที่ครบ {0} แล้ว", spaceLabel(vault.fileLimit ?? 0))}{!vault.isPro && <>{' '}<button type="button" onClick={vault.upgrade}>{tr("ดูแพ็กเกจ")}</button></>}</p>
      )}
      {problems.map(text => <p key={text} role="alert" className="wb-files-note">{text}</p>)}
    </section>
  );
}
