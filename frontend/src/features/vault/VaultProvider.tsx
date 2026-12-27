import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Camera, CheckCircle2, Download, ExternalLink, FileText, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { readableFile } from '../../utils/heic';
import type { Expense, Job } from '../../../../shared/types';
import { PLAN_LIMITS, spaceLabel, type PlanTier } from '../../../../shared/plans';
import { VAULT_ACCEPT, VAULT_FREE_FILES, VAULT_KIND_LABEL, VAULT_MAX_BYTES, fixedSlipSteps, formatFileSize, type VaultFile, type VaultKind } from '../../../../shared/vault';
import { isEWhtJob, jobWhtAmount, jobNetReceivable } from '../../../../shared/wht';
import { formatCurrency, safeFormatThaiDate } from '../../utils';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { RowMenu } from '../../components/ui/RowMenu';
import { deleteVault, listVault, updateVault, uploadVault, vaultFileUrl, type VaultMeta } from '../../services/vault';
import { EXPENSE_DELETED_EVENT, FIXED_COST_REMOVED_EVENT, JOB_DELETED_EVENT, expenseFiles, isWht50Trackable, wht50Files, wht50StatusOf } from './vaultStatus';
import { VAULT_ATTACHED_EVENT, VAULT_ATTACH_EVENT, type VaultAttachRequest } from '../assistant/chatFiles';

import { tr } from '../../i18n/tr';
// The document vault for the finance workspace that is open: one list of files shared by the
// Documents, Jobs and Tax pages, plus the dialogs those pages open (upload, the 50 ทวิ prompt
// after a payment, and a job's files).

interface UploadRequest {
  kind: VaultKind;
  job?: Job | null;
  /** Slip / receipt for this expense (kind 'expense'). */
  expense?: Expense | null;
  /** Files dropped on a page before the dialog opened. */
  files?: File[];
  /** A file handed over from เลขา's chat: its card is told when the file is kept. */
  requestId?: string;
}

interface VaultApi {
  /** Signed-in account (not guest): the vault works here. */
  available: boolean;
  isPro: boolean;
  /** Files a Free or Plus account can still add (5 or 50 in all, shared/plans.ts); null for Pro, which has no limit. */
  /** Bytes still free in the plan's space. */
  freeLeft: number | null;
  /** Files this plan keeps: 5 (Free) or 50 (Plus); null for Pro. */
  fileLimit: number | null;
  /** Plus (owner, 2026-11-15): the limit is the plan's, not a free account's. */
  plusPlan: boolean;
  /** Whether the space line offers the larger plan's space beside it. */
  offerSpace: boolean;
  /** Opens the plans page. */
  upgrade: () => void;
  files: VaultFile[];
  loading: boolean;
  /** The current finance workspace's file list completed successfully. */
  ready: boolean;
  error: string;
  refresh: () => void;
  openUpload: (request: UploadRequest) => void;
  openJob: (job: Job) => void;
  promptAfterPayment: (job: Job) => void;
  remove: (file: VaultFile) => void;
  /** Deletes without asking: only files the app made by itself (a substitute receipt no longer needed). */
  /** Reads the list again from the server (another device may have added files) and returns it. */
  reload: () => Promise<VaultFile[]>;
  removeQuietly: (file: VaultFile) => Promise<void>;
  /** Several at once after one confirm (owner, 2026-12-05); `after` runs once the deletes are done. */
  removeMany: (files: VaultFile[], after?: () => void) => void;
  update: (file: VaultFile, patch: Partial<VaultMeta>) => Promise<void>;
  /** Keeps slips with an expense straight from its form (admins, 2026-10-29); the expense may be seconds old. */
  attachToExpense: (expense: Pick<Expense, 'id' | 'name'>, files: File[], onProgress?: (done: number, total: number) => void) => Promise<{ saved: number; failed: string[]; proRequired: boolean }>;
  /** Keeps a picture the person put on their board (shared/boardLook.ts), under อื่น ๆ with no job. */
  keepBoardPicture: (file: File) => Promise<VaultFile>;
  /** Keeps work files with a job straight from its page on ตารางงาน (owner, 2026-12-18). */
  attachToJob: (job: Pick<Job, 'id' | 'name' | 'client'>, files: File[], onProgress?: (done: number, total: number) => void) => Promise<{ saved: number; ids: string[]; failed: string[]; proRequired: boolean }>;
}

const VaultContext = React.createContext<VaultApi | null>(null);
export function useVault(): VaultApi {
  const value = React.useContext(VaultContext);
  if (!value) throw new Error('useVault must be used inside VaultProvider');
  return value;
}
/** The vault when the page has one (forms that may open outside it). */
export function useVaultMaybe(): VaultApi | null {
  return React.useContext(VaultContext);
}

export function VaultProvider({ financeKey, available, tier, newcomer = false, jobs, expenses, onUpgrade, triggerConfirm, triggerAlert, children }: {
  financeKey: string;
  available: boolean;
  /** Free 5 files, Plus 50, Pro (and a trial) no limit (shared/plans.ts). */
  tier: PlanTier;
  /** The account's first week (shared/firstWeek.ts): the larger plan's space is offered only once this one is nearly full. */
  newcomer?: boolean;
  jobs: Job[];
  expenses: Expense[];
  onUpgrade: () => void;
  triggerConfirm: (title: string, message: string, onConfirm: () => void) => void;
  triggerAlert: (title: string, message: string) => void;
  children: React.ReactNode;
}) {
  const [files, setFiles] = React.useState<VaultFile[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadedFinanceKey, setLoadedFinanceKey] = React.useState('');
  const [error, setError] = React.useState('');
  const [revision, setRevision] = React.useState(0);
  const [upload, setUpload] = React.useState<UploadRequest | null>(null);
  const [jobView, setJobView] = React.useState<Job | null>(null);
  const [paidPrompt, setPaidPrompt] = React.useState<Job | null>(null);

  React.useEffect(() => {
    setFiles([]); setError(''); setLoadedFinanceKey('');
    if (!available || !financeKey) return;
    let cancelled = false;
    setLoading(true);
    listVault(financeKey)
      .then(list => { if (!cancelled) { setFiles(list); setLoadedFinanceKey(financeKey); } })
      .catch(err => { if (!cancelled) setError((err as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [financeKey, available, revision]);

  const remove = React.useCallback((file: VaultFile) => {
    triggerConfirm(tr("ลบไฟล์นี้?"), tr("{0} จะถูกลบออกจากคลังเอกสารถาวร", file.fileName), () => {
      deleteVault(financeKey, file.id)
        .then(() => setFiles(list => list.filter(item => item.id !== file.id)))
        .catch(err => triggerAlert(tr("ลบไฟล์ไม่สำเร็จ"), (err as Error).message));
    });
  }, [financeKey, triggerConfirm, triggerAlert]);

  const reload = React.useCallback(async () => {
    const list = await listVault(financeKey);
    setFiles(list);
    return list;
  }, [financeKey]);

  const removeQuietly = React.useCallback(async (file: VaultFile) => {
    await deleteVault(financeKey, file.id);
    setFiles(list => list.filter(item => item.id !== file.id));
  }, [financeKey]);

  const removeMany = React.useCallback((list: VaultFile[], after?: () => void) => {
    if (!list.length) return;
    if (list.length === 1) { remove(list[0]); after?.(); return; }
    triggerConfirm(tr("ลบ {0} ไฟล์?", list.length), tr("ไฟล์ที่เลือกทั้ง {0} ไฟล์จะถูกลบออกจากคลังเอกสารถาวร", list.length), () => {
      void (async () => {
        const failed: string[] = [];
        for (const file of list) {
          try { await deleteVault(financeKey, file.id); setFiles(current => current.filter(item => item.id !== file.id)); }
          catch { failed.push(file.fileName); }
        }
        after?.();
        if (failed.length) triggerAlert(tr("ลบไฟล์ไม่สำเร็จ"), tr("ลบไม่ได้ {0} ไฟล์: {1} ลองอีกครั้งภายหลัง", failed.length, failed.join(', ')));
      })();
    });
  }, [financeKey, remove, triggerConfirm, triggerAlert]);

  const update = React.useCallback(async (file: VaultFile, patch: Partial<VaultMeta>) => {
    const next = await updateVault(financeKey, file.id, patch);
    setFiles(list => list.map(item => (item.id === next.id ? next : item)));
  }, [financeKey]);

  const keepWith = React.useCallback(async (meta: VaultMeta, list: File[], onProgress?: (done: number, total: number) => void) => {
    let saved = 0; const failed: string[] = [], ids: string[] = [];
    for (const [index, file] of list.entries()) {
      try {
        const stored = await uploadVault(financeKey, file, meta);
        setFiles(current => [stored, ...current.filter(item => item.id !== stored.id)]);
        saved += 1; ids.push(stored.id);
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'pro_required' || code === 'vault_free_full') return { saved, ids, failed, proRequired: true };
        failed.push(`${file.name}: ${(err as Error).message}`);
      }
      onProgress?.(index + 1, list.length);
    }
    return { saved, ids, failed, proRequired: false };
  }, [financeKey]);
  const attachToExpense = React.useCallback<VaultApi['attachToExpense']>((expense, list, onProgress) =>
    keepWith({ kind: 'expense', jobId: expense.id, jobName: expense.name, client: null }, list, onProgress), [keepWith]);
  const attachToJob = React.useCallback<VaultApi['attachToJob']>((job, list, onProgress) =>
    keepWith({ kind: 'other', jobId: job.id, jobName: job.name.slice(0, 200), client: job.client?.slice(0, 200) || null }, list, onProgress), [keepWith]);

  const keepBoardPicture = React.useCallback<VaultApi['keepBoardPicture']>(async file => {
    const stored = await uploadVault(financeKey, file, { kind: 'other' });
    setFiles(current => [stored, ...current.filter(item => item.id !== stored.id)]);
    return stored;
  }, [financeKey]);

  // The vault is counted by space (owner, 2026-12-03): Free 100 MB, Plus 1 GB, Pro 5 GB (shared/plans.ts). The server
  // checks it too. `fileLimit` is the plan's space in bytes, `freeLeft` the bytes still free.
  const isPro = tier === 'pro';
  const plusPlan = tier === 'plus';
  const fileLimit = PLAN_LIMITS[tier].vaultBytes;
  const spaceUsed = files.reduce((sum, file) => sum + (Number(file.sizeBytes) || 0), 0);
  const freeLeft = Math.max(0, fileLimit - spaceUsed);
  const api: VaultApi = {
    available, isPro, freeLeft, fileLimit, plusPlan, offerSpace: !isPro && (!newcomer || freeLeft < fileLimit * 0.2), upgrade: onUpgrade, files, loading, ready: available && loadedFinanceKey === financeKey, error,
    refresh: () => setRevision(n => n + 1),
    openUpload: request => setUpload(request),
    openJob: job => setJobView(job),
    // Only worth asking when the workspace can actually keep the file.
    // 1% is e-WHT: there is no certificate to ask for (see isEWhtJob).
    promptAfterPayment: job => { if (available && freeLeft !== 0 && jobWhtAmount(job) > 0 && !isEWhtJob(job) && job.wht50NotNeeded !== true) setPaidPrompt(job); },
    remove, removeQuietly, reload, removeMany, update, attachToExpense, attachToJob, keepBoardPicture,
  };
  // เลขา's attach card hands over the file sent in the chat (2026-10-31): open the upload window with it and its link.
  const jobsRef = React.useRef(jobs); jobsRef.current = jobs;
  const expensesRef = React.useRef(expenses); expensesRef.current = expenses;
  React.useEffect(() => {
    const onAttach = (event: Event) => {
      const detail = (event as CustomEvent<VaultAttachRequest>).detail;
      if (!detail?.file || !available) return;
      // A record prepared in the same answer has no id yet: its name finds it once it is saved (the latest one).
      const byName = <T extends { name: string }>(list: T[], name?: string) => (name ? [...list].reverse().find(row => row.name === name) : undefined);
      const job = detail.kind === 'expense' ? null : jobsRef.current.find(row => row.id === detail.jobId) || byName(jobsRef.current, detail.jobName) || null;
      const expense = detail.kind === 'expense' ? expensesRef.current.find(row => row.id === detail.expenseId) || byName(expensesRef.current, detail.expenseName) || null : null;
      setUpload({ kind: detail.kind, job, expense, files: [detail.file], requestId: detail.requestId });
    };
    window.addEventListener(VAULT_ATTACH_EVENT, onAttach);
    return () => window.removeEventListener(VAULT_ATTACH_EVENT, onAttach);
  }, [available]);

  // An expense deleted takes its slips out of the vault with it (owner, 2026-12-05: "ถ้ากูลบออก รูปภาพก็ต้องออกด้วย"). The
  // deletion itself was already confirmed, so nothing more is asked; a list not loaded yet is read first.
  const filesRef = React.useRef(files); filesRef.current = files;
  const readyRef = React.useRef(false); readyRef.current = api.ready;
  React.useEffect(() => {
    const onDeleted = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (!available || !financeKey || !Array.isArray(ids) || !ids.length) return;
      void (async () => {
        const list = readyRef.current ? filesRef.current : await listVault(financeKey).catch(() => [] as VaultFile[]);
        const slips = ids.flatMap(id => expenseFiles({ id }, list));
        for (const file of slips) {
          try { await deleteVault(financeKey, file.id); setFiles(current => current.filter(item => item.id !== file.id)); }
          catch (err) {
            // Already gone (the server deletes slips with an expense deleted through เลขา): out of the list too.
            if ((err as { status?: number }).status === 404) setFiles(current => current.filter(item => item.id !== file.id));
            /* otherwise the file stays; it can still be deleted in คลังเอกสาร */
          }
        }
      })();
    };
    window.addEventListener(EXPENSE_DELETED_EVENT, onDeleted);
    return () => window.removeEventListener(EXPENSE_DELETED_EVENT, onDeleted);
  }, [available, financeKey]);

  // A job deleted takes every file kept with it (owner, 2026-12-06: "มันไม่ลบออกพร้อมกันเอง กูต้องเข้ามาลบในคลังเองอีกรอบนึง").
  React.useEffect(() => {
    const onJobDeleted = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      if (!available || !financeKey || !Array.isArray(ids) || !ids.length) return;
      void (async () => {
        const list = readyRef.current ? filesRef.current : await listVault(financeKey).catch(() => [] as VaultFile[]);
        const gone = new Set(ids);
        for (const file of list.filter(item => item.jobId && gone.has(item.jobId))) {
          try { await deleteVault(financeKey, file.id); setFiles(current => current.filter(item => item.id !== file.id)); }
          catch (err) {
            if ((err as { status?: number }).status === 404) setFiles(current => current.filter(item => item.id !== file.id));
          }
        }
      })();
    };
    window.addEventListener(JOB_DELETED_EVENT, onJobDeleted);
    return () => window.removeEventListener(JOB_DELETED_EVENT, onJobDeleted);
  }, [available, financeKey]);

  // A fixed monthly cost deleted takes its slips too (owner, 2026-12-05: "ลบสลิปรายจ่ายประจำตอนลบรายการด้วย"); a month
  // already recorded as paid keeps them on that expense (shared/vault.ts fixedSlipSteps).
  React.useEffect(() => {
    const onRemoved = (event: Event) => {
      const items = (event as CustomEvent<{ id: string; name: string }[]>).detail;
      if (!available || !financeKey || !Array.isArray(items)) return;
      void (async () => {
        const list = readyRef.current ? filesRef.current : await listVault(financeKey).catch(() => [] as VaultFile[]);
        for (const step of fixedSlipSteps(list, items, expensesRef.current)) {
          try {
            if (step.relink) {
              const moved = await updateVault(financeKey, step.fileId, { jobId: step.relink.jobId, jobName: step.relink.jobName });
              setFiles(current => current.map(item => (item.id === step.fileId ? moved : item)));
            } else {
              await deleteVault(financeKey, step.fileId);
              setFiles(current => current.filter(item => item.id !== step.fileId));
            }
          } catch { /* the file stays; it can still be handled in คลังเอกสาร */ }
        }
      })();
    };
    window.addEventListener(FIXED_COST_REMOVED_EVENT, onRemoved);
    return () => window.removeEventListener(FIXED_COST_REMOVED_EVENT, onRemoved);
  }, [available, financeKey]);

  // App announces a job that just got fully paid; ask for its 50 ทวิ when tax was withheld.
  const promptRef = React.useRef(api.promptAfterPayment);
  promptRef.current = api.promptAfterPayment;
  React.useEffect(() => {
    const onPaid = (event: Event) => { const job = (event as CustomEvent<Job>).detail; if (job) promptRef.current(job); };
    window.addEventListener('cash-squirrel:wht-paid', onPaid);
    return () => window.removeEventListener('cash-squirrel:wht-paid', onPaid);
  }, []);

  // Keep an open job drawer in step with the latest job data.
  const liveJobView = jobView ? jobs.find(j => j.id === jobView.id) || jobView : null;

  return (
    <VaultContext.Provider value={api}>
      {children}
      <WhtPaidPrompt
        job={paidPrompt}
        onAttach={() => { const job = paidPrompt; setPaidPrompt(null); if (job) setUpload({ kind: 'wht50', job }); }}
        onClose={() => setPaidPrompt(null)}
      />
      <UploadDialog
        request={upload}
        financeKey={financeKey}
        available={available}
        freeLeft={freeLeft}
        fileLimit={fileLimit}
        plusPlan={plusPlan}
        jobs={jobs}
        expenses={expenses}
        existing={files}
        onUpgrade={() => { setUpload(null); onUpgrade(); }}
        onUploaded={file => {
          setFiles(list => [file, ...list.filter(item => item.id !== file.id)]);
          if (upload?.requestId) window.dispatchEvent(new CustomEvent(VAULT_ATTACHED_EVENT, { detail: { requestId: upload.requestId } }));
        }}
        onRemove={remove}
        onClose={() => setUpload(null)}
      />
      <JobFilesDrawer
        job={liveJobView}
        files={liveJobView ? wht50Files(liveJobView, files) : []}
        onAdd={() => liveJobView && setUpload({ kind: 'wht50', job: liveJobView })}
        onRemove={remove}
        onClose={() => setJobView(null)}
      />
    </VaultContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------
// Small shared pieces
// ---------------------------------------------------------------------------------------------

/** A file's picture: the image itself, or a PDF page icon. */
export function FileThumb({ file, className = '', large = false }: { file: Pick<VaultFile, 'id' | 'mimeType' | 'fileName'>; className?: string; large?: boolean }) {
  if (file.mimeType.startsWith('image/')) {
    return <img src={vaultFileUrl(file.id)} alt="" loading="lazy" className={`object-cover ${className}`} />;
  }
  return <PdfIcon className={className} large={large} />;
}

export function PdfIcon({ className = '', large = false }: { className?: string; large?: boolean }) {
  return (
    <span className={`relative flex items-center justify-center bg-[#F6F4F1] dark:bg-[#2A2B2F] ${className}`} aria-hidden>
      <FileText className={`${large ? 'h-10 w-10' : 'h-5 w-5'} text-brand-muted`} strokeWidth={1.5} />
      <span className={`absolute rounded bg-[#E5484D] font-bold text-white ${large ? 'bottom-3 right-3 px-1.5 py-0.5 text-[10px]' : 'bottom-1 right-1 px-1 text-[8px] leading-tight'}`}>PDF</span>
    </span>
  );
}

const typeLabel = (file: Pick<VaultFile, 'mimeType'>) => (file.mimeType === 'application/pdf' ? 'PDF' : file.mimeType.replace('image/', '').toUpperCase().replace('JPEG', 'JPG'));

/** One file row with open / download / delete. */
/** `after`: a button of the page it is on, past its own list of choices. */
export function FileRow({ file, onRemove, after, ...row }: { file: VaultFile; onRemove?: (file: VaultFile) => void; after?: React.ReactNode } & React.LiHTMLAttributes<HTMLLIElement>) {
  return (
    <li {...row} className="flex items-center gap-3 py-2.5">
      <a href={vaultFileUrl(file.id)} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:opacity-90">
        <FileThumb file={file} className="h-12 w-10 shrink-0 overflow-hidden rounded-md border border-brand-border" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-brand-text">{file.fileName}</span>
          <span className="block text-xs text-brand-muted">{typeLabel(file)} · {formatFileSize(file.sizeBytes)}</span>
        </span>
      </a>
      <RowMenu label={tr("ตัวเลือกของ {0}", file.fileName)} items={[
        { label: tr("เปิดดู"), icon: ExternalLink, run: () => window.open(vaultFileUrl(file.id), '_blank', 'noopener') },
        { label: tr("ดาวน์โหลด"), icon: Download, run: () => { window.location.href = vaultFileUrl(file.id, true); } },
        ...(onRemove ? [{ label: tr("ลบไฟล์"), icon: Trash2, danger: true, run: () => onRemove(file) }] : []),
      ]} />
      {after}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// 1. After a payment on a job with withholding tax
// ---------------------------------------------------------------------------------------------

function WhtPaidPrompt({ job, onAttach, onClose }: { job: Job | null; onAttach: () => void; onClose: () => void }) {
  const wht = job ? jobWhtAmount(job) : 0;
  return (
    <Modal open={Boolean(job)} onClose={onClose} label={tr("รับเงินเรียบร้อยแล้ว")} width={420}>
      {job && (
        <div className="p-6">
          <div className="flex items-start gap-3 pr-8">
            <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#18A66A]" />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-brand-text">{tr("รับเงินเรียบร้อยแล้ว")}</p>
              <p className="mt-0.5 font-mono text-[24px] font-semibold leading-tight text-brand-text">{formatCurrency(jobNetReceivable(job))}</p>
              <p className="mt-0.5 truncate text-[13px] text-brand-muted">{job.name}{job.client ? ` · ${job.client}` : ''}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-brand-border pt-3 text-[13px]">
            <span className="text-brand-muted">{tr("หัก ณ ที่จ่าย {0}%", job.whtRate || 0)}</span>
            <span className="font-mono font-medium text-brand-text">{formatCurrency(wht)}</span>
          </div>
          <div className="mt-4 rounded-2xl bg-[#FFF5EE] p-4 dark:bg-[#E65F2B]/10">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-brand-text"><FileText className="h-4 w-4 text-[#C24A16] dark:text-[#FF9A6B]" />{tr("ใบ 50 ทวิ")}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-brand-muted">{tr("ได้รับหนังสือรับรองการหักภาษี ณ ที่จ่ายจากลูกค้ารายนี้หรือยัง? เก็บไว้ใช้เครดิตภาษีตอนยื่นแบบ")}</p>
            <button type="button" onClick={onAttach} className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white transition-colors hover:bg-[#D35221] cursor-pointer">
              <Upload className="h-4 w-4" />{tr("แนบใบ 50 ทวิ")}</button>
            <button type="button" onClick={onClose} className="mt-2 h-11 w-full rounded-xl border border-brand-border bg-brand-white text-[13px] font-medium text-brand-text transition-colors hover:bg-brand-faint cursor-pointer dark:bg-transparent">
              {tr("ยังไม่ได้ — ไว้ตามทีหลัง")}</button>
          </div>
          <p className="mt-3 text-center text-xs text-brand-muted">{tr("งานนี้จะขึ้นสถานะ “รอใบ 50 ทวิ” จนกว่าจะแนบไฟล์")}</p>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// 2–3. Upload (pick files or take a photo) and the success state
// ---------------------------------------------------------------------------------------------

interface Picked { key: string; file: File; preview: string | null; error: string }
const okType = (file: File) => /^(application\/pdf|image\/(jpeg|png|webp))$/.test(file.type) || /\.(pdf|jpe?g|png|webp)$/i.test(file.name);
export const isVaultFileType = okType;

/** Picked files ready for the vault, one by one: an iPhone photo (HEIC) becomes a JPEG here, so it shows its picture and
 *  passes the type check (owner, 2026-11-04). A HEIC that cannot be read keeps a note instead. */
export async function readyVaultFiles(list: File[]): Promise<{ file: File; problem: string }[]> {
  const ready: { file: File; problem: string }[] = [];
  for (const file of list) {
    try { ready.push({ file: await readableFile(file), problem: '' }); }
    catch { ready.push({ file, problem: tr("เปิดรูป HEIC นี้ไม่ได้ ลองบันทึกเป็น JPG แล้วแนบใหม่") }); }
  }
  return ready;
}

/** Expense choices for linking a slip: newest first, with date and amount to tell them apart. */
const expenseOptionLabel = (e: Expense) => `${e.name} · ${safeFormatThaiDate(e.date, { day: 'numeric', month: 'short', year: '2-digit' })} · ${formatCurrency(e.amount)}`;

const isProSpace = (bytes: number) => bytes >= PLAN_LIMITS.pro.vaultBytes;

function UploadDialog({ request, financeKey, available, freeLeft, fileLimit, plusPlan, jobs, expenses, existing, onUpgrade, onUploaded, onRemove, onClose }: {
  request: UploadRequest | null;
  financeKey: string;
  available: boolean;
  /** Bytes still free in the plan's space. */
  freeLeft: number | null;
  /** The plan's space in bytes. */
  fileLimit: number;
  plusPlan: boolean;
  jobs: Job[];
  expenses: Expense[];
  existing: VaultFile[];
  onUpgrade: () => void;
  onUploaded: (file: VaultFile) => void;
  onRemove: (file: VaultFile) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = React.useState<Picked[]>([]);
  const [kind, setKind] = React.useState<VaultKind>('wht50');
  const [jobId, setJobId] = React.useState('');
  const [busy, setBusy] = React.useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = React.useState<string[]>([]);
  const [doneIds, setDoneIds] = React.useState<string[] | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const cameraInput = React.useRef<HTMLInputElement>(null);

  const [dragging, setDragging] = React.useState(false);
  const dragDepth = React.useRef(0);
  // Image previews live until the dialog closes (or the file is taken out of the list).
  const previews = React.useRef<string[]>([]);
  const releasePreviews = () => { previews.current.forEach(url => URL.revokeObjectURL(url)); previews.current = []; };
  React.useEffect(() => {
    if (!request) return;
    setPicked([]); setFailures([]); setDoneIds(null); setBusy(null); setDragging(false); dragDepth.current = 0;
    setKind(request.kind); setJobId(request.job?.id || request.expense?.id || '');
    if (request.files?.length) add(request.files);
    return releasePreviews;
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const fixedJob = request?.job || null;
  const fixedExpense = request?.expense || null;
  const fixed = fixedJob || fixedExpense;
  // A slip links to an expense; every other kind links to a job. Both use the same link fields.
  const forExpense = kind === 'expense';
  const job = forExpense ? null : fixedJob || jobs.find(j => j.id === jobId) || null;
  const expense = forExpense ? fixedExpense || expenses.find(e => e.id === jobId) || null : null;
  const link = job ? { jobId: job.id, jobName: job.name, client: job.client || null } : expense ? { jobId: expense.id, jobName: expense.name, client: null } : { jobId: null, jobName: null, client: null };
  const sortedExpenses = React.useMemo(() => [...expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [expenses]);
  const title = kind === 'wht50' ? tr("แนบใบ 50 ทวิ") : forExpense ? tr("แนบสลิป / ใบเสร็จ") : tr("เพิ่มเอกสาร");
  const pickKind = (next: VaultKind) => { if ((next === 'expense') !== forExpense) setJobId(''); setKind(next); };

  const [converting, setConverting] = React.useState(0);
  const add = async (list: FileList | File[] | null) => {
    if (!list) return;
    const files = Array.from(list);
    setConverting(count => count + 1);
    const ready = await readyVaultFiles(files).finally(() => setConverting(count => count - 1));
    const next = ready.map(({ file, problem }, i): Picked => {
      const preview = !problem && file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      if (preview) previews.current.push(preview);
      return {
      key: `${Date.now()}-${i}-${file.name}`,
      file,
      preview,
      error: problem || (!okType(file) ? tr("รองรับเฉพาะ PDF, JPG, PNG, WEBP, HEIC") : file.size > VAULT_MAX_BYTES ? tr("ไฟล์ใหญ่เกิน 10 MB") : ''),
      };
    });
    setPicked(current => [...current, ...next]);
  };
  // Drag files from the computer straight into the dialog.
  const dropHandlers = {
    onDragEnter: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); dragDepth.current += 1; setDragging(true); },
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); dragDepth.current = 0; setDragging(false); if (!busy) add(e.dataTransfer.files); },
  };

  // A picked file that would not fit the plan's space waits with a note instead of being sent.
  let room = freeLeft ?? Infinity;
  const checked = picked.map(p => {
    if (p.error) return p;
    if (p.file.size > room) return { ...p, error: tr("พื้นที่คลังเอกสาร {0} ไม่พอสำหรับไฟล์นี้", spaceLabel(fileLimit)) };
    room -= p.file.size;
    return p;
  });

  const save = async () => {
    const ready = checked.filter(p => !p.error);
    if (!ready.length) return;
    setBusy({ done: 0, total: ready.length }); setFailures([]);
    const ids: string[] = []; const failed: string[] = [];
    for (const [index, item] of ready.entries()) {
      try {
        const file = await uploadVault(financeKey, item.file, { kind, ...link });
        onUploaded(file); ids.push(file.id);
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === 'pro_required') { setBusy(null); onUpgrade(); return; }
        failed.push(`${item.file.name}: ${(err as Error).message}`);
        if (code === 'vault_free_full') break;
      }
      setBusy({ done: index + 1, total: ready.length });
    }
    setBusy(null);
    setFailures(failed);
    if (ids.length) { setPicked([]); setDoneIds(ids); }
  };

  const doneFiles = doneIds ? (link.jobId ? existing.filter(f => f.jobId === link.jobId && f.kind === kind) : existing.filter(f => doneIds.includes(f.id))) : [];

  return (
    <Modal open={Boolean(request)} onClose={busy ? () => {} : onClose} label={title}>
      {!available ? (
        <div className="p-6 pr-12">
          <p className="text-[16px] font-semibold text-brand-text">{title}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-brand-muted">{tr("คลังเอกสารเก็บไฟล์ไว้ในบัญชีของคุณ จึงใช้ได้กับบัญชีจริงเท่านั้น ออกจากโหมดทดลองแล้วเข้าสู่ระบบเพื่อใช้งาน")}</p>
        </div>
      ) : freeLeft === 0 && !doneIds ? (
        <div className="p-6 pr-12" data-testid="vault-free-full">
          <p className="text-[16px] font-semibold text-brand-text">{tr("คลังเอกสารใช้พื้นที่ครบ {0} แล้ว", spaceLabel(fileLimit))}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-brand-muted">{plusPlan
            ? tr("ลบไฟล์ที่ไม่ใช้แล้วเพื่อเพิ่มไฟล์ใหม่ หรืออัปเกรดเป็น Pro เพื่อเก็บได้ {0}", spaceLabel(PLAN_LIMITS.pro.vaultBytes))
            : isProSpace(fileLimit) ? tr("ลบไฟล์ที่ไม่ใช้แล้วเพื่อเพิ่มไฟล์ใหม่")
            : tr("ลบไฟล์ที่ไม่ใช้แล้วเพื่อเพิ่มไฟล์ใหม่ หรืออัปเกรดเป็น Plus เพื่อเก็บได้ {0}", spaceLabel(PLAN_LIMITS.plus.vaultBytes))}</p>
          {!isProSpace(fileLimit) && <button type="button" onClick={onUpgrade} className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white hover:bg-[#D35221] cursor-pointer">{tr("ดูแพ็กเกจ")}</button>}
        </div>
      ) : doneIds ? (
        <div className="p-6">
          <div className="flex flex-col items-center text-center">
            <CheckCircle2 className="h-12 w-12 text-[#18A66A]" />
            <p className="mt-3 text-[16px] font-semibold text-[#12804F] dark:text-[#6FD3A3]">{tr("แนบเอกสารเรียบร้อยแล้ว")}</p>
            <p className="mt-1 text-[13px] text-brand-muted">{job ? tr("ไฟล์ถูกเก็บไว้กับงานนี้เรียบร้อย ดูหรือเพิ่มไฟล์ได้ตลอด") : expense ? tr("ไฟล์ถูกเก็บไว้กับรายจ่ายนี้เรียบร้อย ดูหรือเพิ่มไฟล์ได้ตลอด") : tr("ไฟล์ถูกเก็บในคลังเอกสารเรียบร้อย ดูหรือเพิ่มไฟล์ได้ตลอด")}</p>
          </div>
          {failures.length > 0 && <ul className="mt-4 space-y-1 rounded-xl bg-[#FDEEEE] p-3 text-xs text-[#B83434] dark:bg-[#F19A9A]/10 dark:text-[#F19A9A]">{failures.map(f => <li key={f}>{f}</li>)}</ul>}
          <div className="mt-5 rounded-2xl border border-brand-border px-4 pt-3">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-brand-text">{tr("{0} · {1} ไฟล์", VAULT_KIND_LABEL[kind], doneFiles.length)}</p>
              <button type="button" onClick={() => setDoneIds(null)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#C24A16] hover:bg-[#FFF5EE] cursor-pointer dark:text-[#FF9A6B] dark:hover:bg-[#E65F2B]/10"><Plus className="h-3.5 w-3.5" />{tr("เพิ่มไฟล์")}</button>
            </div>
            <ul className="divide-y divide-brand-border">{doneFiles.map(file => <FileRow key={file.id} file={file} onRemove={onRemove} />)}</ul>
          </div>
          <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white hover:bg-[#D35221] cursor-pointer">{tr("เสร็จสิ้น")}</button>
        </div>
      ) : (
        <>
          <div className="relative min-h-0 flex-1 overflow-y-auto p-6" {...dropHandlers} data-testid="vault-drop-zone">
            {dragging && (
              <div className="pointer-events-none absolute inset-3 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#E65F2B] bg-[#FFF5EE]/95 text-center dark:bg-[#2A1F1A]/95">
                <Upload className="h-7 w-7 text-[#C24A16] dark:text-[#FF9A6B]" />
                <p className="text-[15px] font-semibold text-[#C24A16] dark:text-[#FF9A6B]">{tr("วางไฟล์ที่นี่")}</p>
                <p className="text-xs text-brand-muted">{tr("PDF, JPG, PNG, WEBP ไม่เกิน 10 MB ต่อไฟล์")}</p>
              </div>
            )}
            <div className="pr-8 text-center">
              <p className="text-[17px] font-semibold text-brand-text">{title}</p>
              <p className="mt-1 text-[13px] text-brand-muted">{tr("ลากไฟล์มาวาง เลือกจากเครื่อง หรือถ่ายรูปเอกสาร แนบได้มากกว่า 1 ไฟล์")}</p>
              {fixedJob && <p className="mt-2 truncate text-xs text-brand-muted"><span className="font-medium text-brand-text">{fixedJob.name}</span>{fixedJob.client ? ` · ${fixedJob.client}` : ''}</p>}
              {fixedExpense && <p className="mt-2 truncate text-xs text-brand-muted"><span className="font-medium text-brand-text">{fixedExpense.name}</span> · {formatCurrency(fixedExpense.amount)}</p>}
            </div>

            {!fixed && (
              <div className="mt-5 space-y-3">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label={tr("ประเภทเอกสาร")}>
                  {(Object.keys(VAULT_KIND_LABEL) as VaultKind[]).map(k => (
                    <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => pickKind(k)}
                      className={`h-10 rounded-full border text-[13px] font-medium transition-colors cursor-pointer ${kind === k ? 'border-[#E65F2B] bg-[#E65F2B] text-white' : 'border-brand-border text-brand-text hover:bg-brand-faint'}`}>
                      {VAULT_KIND_LABEL[k]}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-brand-text">{forExpense ? tr("ผูกกับรายจ่าย (ไม่บังคับ)") : tr("ผูกกับงาน (ไม่บังคับ)")}</span>
                  <select value={jobId} onChange={e => setJobId(e.target.value)} className="h-11 w-full rounded-[10px] border border-brand-border bg-brand-white px-3 text-[14px] text-brand-text outline-none focus:border-[#E65F2B] dark:bg-[#141518]">
                    {forExpense ? <>
                      <option value="">{tr("ไม่ผูกกับรายจ่าย")}</option>
                      {sortedExpenses.map(e => <option key={e.id} value={e.id}>{expenseOptionLabel(e)}</option>)}
                    </> : <>
                      <option value="">{tr("ไม่ผูกกับงาน")}</option>
                      {jobs.map(j => <option key={j.id} value={j.id}>{j.name}{j.client ? ` · ${j.client}` : ''}</option>)}
                    </>}
                  </select>
                </label>
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => fileInput.current?.click()} className="flex flex-col items-center gap-1 rounded-2xl border border-brand-border px-3 py-4 text-center transition-colors hover:border-[#F3B08C] hover:bg-[#FFF8F2] cursor-pointer dark:hover:bg-[#E65F2B]/10">
                <Upload className="h-5 w-5 text-brand-text" />
                <span className="text-[13px] font-medium text-brand-text">{tr("ลากมาวาง หรือเลือกไฟล์")}</span>
                <span className="text-[11px] text-brand-muted">JPG, PNG, WEBP, PDF</span>
              </button>
              <button type="button" onClick={() => cameraInput.current?.click()} className="flex flex-col items-center gap-1 rounded-2xl border border-brand-border px-3 py-4 text-center transition-colors hover:border-[#F3B08C] hover:bg-[#FFF8F2] cursor-pointer dark:hover:bg-[#E65F2B]/10">
                <Camera className="h-5 w-5 text-brand-text" />
                <span className="text-[13px] font-medium text-brand-text">{tr("ถ่ายรูปเอกสาร")}</span>
                <span className="text-[11px] text-brand-muted">{tr("(มือถือ)")}</span>
              </button>
            </div>
            <input ref={fileInput} type="file" accept={VAULT_ACCEPT} multiple className="hidden" onChange={e => { add(e.target.files); e.target.value = ''; }} data-testid="vault-file-input" />
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { add(e.target.files); e.target.value = ''; }} />
            <p className="mt-2 text-xs text-brand-muted">{tr("ขนาดไม่เกิน 10 MB ต่อไฟล์")}</p>
            {/* Files often carry other people's details (owner, 2026-11-05): one line, never a block. */}
            <p className="mt-1 text-xs leading-[1.6] text-brand-muted" data-testid="vault-privacy-note">{tr("ไฟล์เก็บในพื้นที่ส่วนตัวของบัญชี สำเนาบัตรหรือเอกสารของผู้อื่น อัปโหลดเฉพาะที่จำเป็นและได้รับอนุญาตจากเจ้าของ")}</p>
            {freeLeft !== null && <p className="mt-1 text-xs leading-[1.5] text-brand-muted" data-testid="vault-free-left">{tr("เหลือพื้นที่ {0} จาก {1}", spaceLabel(freeLeft), spaceLabel(fileLimit))}</p>}

            {converting > 0 && <p role="status" className="mt-3 flex items-center gap-2 text-[13px] text-brand-muted"><Loader2 size={15} className="animate-spin" aria-hidden="true" />{tr("กำลังเตรียมรูปจาก iPhone…")}</p>}
            {picked.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[13px] font-medium text-brand-text">{tr("ไฟล์ที่เลือก ({0})", picked.length)}</p>
                <ul className="grid grid-cols-3 gap-2.5">
                  {checked.map(p => (
                    <li key={p.key} className="relative">
                      <span className={`block aspect-[3/4] overflow-hidden rounded-xl border ${p.error ? 'border-[#E95454]' : 'border-brand-border'}`}>
                        {p.preview ? <img src={p.preview} alt="" className="h-full w-full object-cover" /> : <PdfIcon className="h-full w-full" />}
                      </span>
                      <button type="button" onClick={() => { if (p.preview) URL.revokeObjectURL(p.preview); setPicked(list => list.filter(item => item.key !== p.key)); }} aria-label={tr("เอา {0} ออก", p.file.name)}
                        className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-brand-border bg-brand-white text-brand-muted shadow-sm hover:text-brand-text cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                      <p className="mt-1 truncate text-[11px] text-brand-text">{p.file.name}</p>
                      <p className={`text-[10.5px] ${p.error ? 'text-[#C43A3A] dark:text-[#F19A9A]' : 'text-brand-muted'}`}>{p.error || formatFileSize(p.file.size)}</p>
                    </li>
                  ))}
                  <li>
                    <button type="button" onClick={() => fileInput.current?.click()} className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-brand-border text-[12px] text-[#C24A16] hover:bg-[#FFF8F2] cursor-pointer dark:text-[#FF9A6B] dark:hover:bg-[#E65F2B]/10">
                      <Plus className="h-4 w-4" />{tr("เพิ่มไฟล์")}</button>
                  </li>
                </ul>
              </div>
            )}
            {failures.length > 0 && <ul className="mt-3 space-y-1 rounded-xl bg-[#FDEEEE] p-3 text-xs text-[#B83434] dark:bg-[#F19A9A]/10 dark:text-[#F19A9A]">{failures.map(f => <li key={f}>{f}</li>)}</ul>}
          </div>
          <div className="flex gap-2 border-t border-brand-border px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={onClose} disabled={Boolean(busy)} className="h-11 flex-1 rounded-xl border border-brand-border text-[14px] font-medium text-brand-text hover:bg-brand-faint disabled:opacity-50 cursor-pointer">{tr("ยกเลิก")}</button>
            <button type="button" onClick={() => void save()} disabled={Boolean(busy) || converting > 0 || !checked.some(p => !p.error)}
              className="h-11 flex-[1.4] rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white hover:bg-[#D35221] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer">
              {busy ? tr("กำลังอัปโหลด {0}/{1}…", busy.done, busy.total) : tr("บันทึก")}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// 6. A job's 50 ทวิ files
// ---------------------------------------------------------------------------------------------

function JobFilesDrawer({ job, files, onAdd, onRemove, onClose }: { job: Job | null; files: VaultFile[]; onAdd: () => void; onRemove: (file: VaultFile) => void; onClose: () => void }) {
  const latest = files[0];
  return (
    <Drawer open={Boolean(job)} title={tr("ใบ 50 ทวิ")} onClose={onClose} width={460}
      footer={latest ? (
        <div className="flex gap-2">
          <a href={vaultFileUrl(latest.id)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white hover:bg-[#D35221]"><ExternalLink className="h-4 w-4" />{tr("ดูเอกสาร")}</a>
          <a href={vaultFileUrl(latest.id, true)} className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-brand-border text-[14px] font-medium text-brand-text hover:bg-brand-faint"><Download className="h-4 w-4" />{tr("ดาวน์โหลด")}</a>
        </div>
      ) : undefined}>
      {job && (
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${files.length ? 'bg-[#18A66A]' : 'bg-[#E79A24]'}`} />
            <div className="min-w-0">
              <p className="truncate text-[16px] font-semibold text-brand-text">{job.client || job.name}</p>
              <p className="truncate text-[13px] text-brand-muted">{job.name}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-brand-faint/70 p-4 text-[13px]">
            <div><dt className="text-brand-muted">{tr("ยอดงาน")}</dt><dd className="mt-0.5 font-mono text-[15px] font-semibold text-brand-text">{formatCurrency(job.value || 0)}</dd></div>
            <div className="text-right"><dt className="text-brand-muted">{tr("หัก ณ ที่จ่าย ({0}%)", job.whtRate || 0)}</dt><dd className="mt-0.5 font-mono text-[15px] font-semibold text-brand-text">{formatCurrency(jobWhtAmount(job))}</dd></div>
          </dl>
          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[14px] font-semibold text-brand-text">{tr("ไฟล์เอกสาร ({0})", files.length)}</p>
              <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-[#C24A16] hover:bg-[#FFF5EE] cursor-pointer dark:text-[#FF9A6B] dark:hover:bg-[#E65F2B]/10"><Plus className="h-4 w-4" />{tr("เพิ่มไฟล์")}</button>
            </div>
            {files.length === 0 ? (
              <button type="button" onClick={onAdd} className="flex w-full flex-col items-center gap-1.5 rounded-2xl border border-dashed border-brand-border px-4 py-8 text-center hover:bg-brand-faint cursor-pointer">
                <Upload className="h-5 w-5 text-brand-muted" />
                <span className="text-[13px] font-medium text-brand-text">{tr("ยังไม่มีใบ 50 ทวิ")}</span>
                <span className="text-xs text-brand-muted">{tr("กดเพื่อแนบไฟล์หรือถ่ายรูปเอกสาร")}</span>
              </button>
            ) : (
              <ul className="grid grid-cols-2 gap-3">
                {files.map(file => (
                  <li key={file.id} className="relative">
                    <a href={vaultFileUrl(file.id)} target="_blank" rel="noopener noreferrer" className="block aspect-[3/4] overflow-hidden rounded-xl border border-brand-border hover:opacity-90">
                      <FileThumb file={file} className="h-full w-full" large />
                    </a>
                    <button type="button" onClick={() => onRemove(file)} aria-label={tr("ลบ {0}", file.fileName)}
                      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/70 cursor-pointer"><X className="h-4 w-4" /></button>
                    <p className="mt-1.5 truncate text-[12px] font-medium text-brand-text">{file.fileName}</p>
                    <p className="text-[11px] text-brand-muted">{typeLabel(file)} · {formatFileSize(file.sizeBytes)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {latest && (
            <dl className="space-y-1.5 border-t border-brand-border pt-4 text-[13px]">
              <div className="flex justify-between gap-3"><dt className="text-brand-muted">{tr("แนบไฟล์เมื่อ")}</dt><dd className="text-brand-text">{safeFormatThaiDate(latest.createdAt.slice(0, 10))}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-brand-muted">{tr("ชื่อไฟล์")}</dt><dd className="truncate text-brand-text">{latest.fileName}</dd></div>
            </dl>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** Small 50 ทวิ status under a job's payment badge; nothing for jobs without withholding tax, or 1% (e-WHT) jobs without a file. */
export function Wht50Chip({ job }: { job: Job }) {
  const vault = useVault();
  const status = wht50StatusOf(job, vault.files);
  if (!vault.available || !isWht50Trackable(job) || status === 'eWht' || status === 'notNeeded') return null;
  const files = wht50Files(job, vault.files);
  return files.length ? (
    <button type="button" onClick={(e) => { e.stopPropagation(); vault.openJob(job); }}
      className="inline-flex items-center gap-1 rounded-full bg-[#E9F7F0] px-2 py-0.5 text-[11px] font-medium text-[#12804F] hover:bg-[#DDF2E8] cursor-pointer dark:bg-[#6FD3A3]/10 dark:text-[#6FD3A3]">
      <CheckCircle2 className="h-3 w-3" />{tr("50 ทวิ{0}", files.length > 1 ? ` (${files.length})` : '')}</button>
  ) : (
    <button type="button" onClick={(e) => { e.stopPropagation(); vault.openUpload({ kind: 'wht50', job }); }}
      className="inline-flex items-center gap-1 rounded-full border border-[#E8BE67] px-2 py-0.5 text-[11px] font-medium text-[#93620A] hover:bg-[#FFF4D8] cursor-pointer dark:border-[#F2B84B]/40 dark:text-[#F2C66D] dark:hover:bg-[#F2B84B]/10">
      <span className="h-1.5 w-1.5 rounded-full bg-current" />{tr("รอใบ 50 ทวิ")}</button>
  );
}
