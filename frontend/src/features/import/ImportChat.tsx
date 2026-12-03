import React from 'react';
import { AlertTriangle, ArrowUp, Check, CheckCircle2, Download, FileSpreadsheet, Info, Loader2, Paperclip, RefreshCw, ShieldCheck, Undo2, Upload, XCircle } from 'lucide-react';
import type { Expense, Job, StatusOption } from '../../../../shared/types';
import { roundMoney } from '../../../../shared/wht';
import { Modal } from '../../components/ui/Modal';
import { Mascot } from '../../components/mascot/Mascot';
import { formatCurrency } from '../../utils';
import { tr, T } from '../../i18n/tr';
import { useMobileLayout } from '../mobile/useMobileLayout';
import { applySuggestions, askColumns, columnsToAsk } from './aiColumns';
import {
  analyzeSheet, buildImportPlan, compareMetrics, defaultIncluded, planDetails, planTotals, splitSideBySide, MAX_IMPORT_ROWS,
  type ColumnTarget, type DataKind, type ImportRow, type ImportSource, type IssueCode,
} from './sheetImport';
import { fileFingerprint, fileKind, readWorkbook } from './readWorkbook';
import { downloadImportTemplate } from './importTemplate';
import { importedLabel } from './importBatches';
import {
  FIELD_LABELS, FIELDS_FOR, ISSUE_LABELS, KIND_LABELS, METRIC_LABELS, applyRemembered, columnLetter, editedRow, rememberMapping, sourceLink, todayKey,
  type ImportCommit, type ImportResult, type RowEdit, type SaveOutcome, type SheetState,
} from './importShared';
import {
  CHAT_LIMIT_PER_FILE, applyActions, applyGroupFix, columnsWaiting, issueGroups, primaryIssue, sheetReports, withConfirmed, withTarget,
  type ChatState, type ColumnLine, type GroupFix, type IssueGroup, type SheetReport,
} from './importChatModel';
import { askImportChat } from './importChatApi';
import { buildCommit } from './importCommit';
import { ImportReview, type ReviewFilter } from './ImportReview';
import { ImportSteps, useStepReveal, type ImportStep } from './ImportSteps';
import { ImportRowList, listedRow } from './ImportRowList';
import './importChat.css';
import { AiConsentCard } from '../assistant/AiConsent';
import { consentGiven, consentMissing, useConsents } from '../../services/consent';

// "ย้ายข้อมูลเข้าแอป" as a chat with เลขากระรอก (owner, 2026-10-31: "ทำให้มันเป็นแบบแชทที่ทุกคนสามารถเอาข้อมูลมาใส่ตรงนี้ได้
// แล้วก็เราก็จะทำการดึงข้อมูลให้อัตโนมัติ ตรงไหนที่ไม่สามารถดึงได้มันก็ทำการแจ้งเขาเลย"; the mockup of 2026-10-30). A file
// dropped in the chat is read in the browser by the import's rules; เลขา says which columns matched, which it guessed,
// which the app has no place for, and which rows need a decision, each with fixes to tap. Typing to เลขา is free for
// every account, 10 messages a file and 3 files a day (owner's answer, 2026-10-31); its answer is applied by the same
// rules and can be taken back. Nothing is saved until นำเข้า, and the whole import can be undone for 7 days.
// Computers and iPads see a centred window; phones a sheet from the bottom (owner: "ทำมือถือด้วยเลย").
// Owner, 2026-11-01 ("มันเยอะเกินไป ... อยากให้มันมีแค่แบบว่าบันทึกได้กับไม่ได้"): the chat says only what saves, asks only
// what it is unsure of, and names what looks wrong. The columns that matched are not listed; ตั้งค่าคอลัมน์ shows them all.

export type { ImportCommit, ImportResult, SaveOutcome } from './importShared';

interface Props {
  open: boolean;
  /** A file to read as the window opens: "บันทึกทั้งหมด" on a checked file in the เลขากระรอก chat (2026-11-04). */
  initialFile?: File | null;
  onClose: () => void;
  jobs: Job[];
  expenses: Expense[];
  statuses: StatusOption[];
  jobTypes: string[];
  onImport: (commit: ImportCommit) => ImportResult;
  onRetrySave: (batchId: string) => Promise<SaveOutcome>;
  onRestoreBackup?: (text: string) => void;
  onUndo: (batchId: string) => void;
  onViewJobs: () => void;
  /** The signed-in account (none for a guest): เลขา's column suggestions and typed messages need it. */
  accountId?: string;
}

interface Talk { id: number; who: 'me' | 'bot'; text: string; applied?: number; mark?: number; failed?: boolean }
interface Resolved { issue: IssueCode; count: number; label: string; mark: number }

const FIX_LABELS: Record<GroupFix, string> = {
  confirm: T("นำเข้าตามที่อ่านได้"), today: T("ใช้วันนี้"), monthStart: T("ใช้วันแรกของเดือน"), monthEnd: T("ใช้วันสิ้นเดือน"), date: T("ใช้วันที่ที่เลือก"),
  skip: T("ข้ามแถวเหล่านี้"), include: T("นำเข้าด้วย"), update: T("อัปเดตรายการเดิม"), noUpdate: T("ไม่อัปเดต"), review: T("ดูแถว"),
};
const GUESSED_DATE: IssueCode[] = ['monthOnly', 'dateFromSheet'];
/** The window's bar: where the person is (owner, 2026-11-04: "ไม่รู้กูจะกดตรงไหนต่อจะทำอะไรต่อ"). */
const STAGES = [T("เลือกไฟล์"), T("ตรวจไฟล์"), T("ตอบคำถาม"), T("นำเข้า")];
const STATE_WORDS: Record<IssueGroup['state'], string> = { confirm: T("รอคำตอบ"), skip: T("บันทึกไม่ได้"), check: T("บันทึกพร้อมหมายเหตุ") };
/** A group is a question when its rows wait for the person's choice; the rest (saved with a note, or left out) look wrong. */
const isQuestion = (group: IssueGroup) => group.state === 'confirm';
const NOT_IMPORTED: Record<NonNullable<SheetReport['notImported']>, string> = {
  monthsAcross: T("แท็บ “{0}” เป็นตารางสรุปรายเดือน มีแต่ยอดรวม จึงนำเข้าเป็นรายการไม่ได้"),
  summary: T("แท็บ “{0}” ดูเป็นหน้าสรุปหรือคำอธิบาย จึงยังไม่ได้นำเข้า"),
  lookup: T("แท็บ “{0}” เป็นรายชื่อสำหรับแปลงรหัส เลขาใช้แปลงรหัสในแท็บอื่นเป็นชื่อให้แล้ว"),
  empty: T("แท็บ “{0}” ไม่มีข้อมูล"),
};
const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const rowList = (rows: ImportRow[], multiSheet: boolean) => {
  const shown = rows.slice(0, 6).map(row => (multiSheet ? `${row.sheet} ${row.rowNumber}` : String(row.rowNumber))).join(', ');
  return rows.length > 6 ? tr("แถว {0} และอีก {1} แถว", shown, rows.length - 6) : tr("แถว {0}", shown);
};

function Bot({ children, face = true, mood = 'happy', testId }: { children: React.ReactNode; face?: boolean; mood?: 'happy' | 'thinking' | 'worried' | 'celebrate' | 'waiting'; testId?: string }) {
  const phone = useMobileLayout();
  return (
    <div className="ic-row" data-testid={testId}>
      {face ? <span className="ic-face" aria-hidden="true"><Mascot gear={phone ? 'pro' : 'none'} mood={mood} animated={false} size={30} viewBox="12 8 76 76" /></span> : <span className="ic-face is-blank" aria-hidden="true" />}
      <div className="ic-body">{children}</div>
    </div>
  );
}
const Me = ({ children }: { children: React.ReactNode }) => <div className="ic-row is-me"><div className="ic-bubble">{children}</div></div>;

export function ImportChat({ open, initialFile, onClose, jobs, expenses, statuses, jobTypes, onImport, onRetrySave, onRestoreBackup, onUndo, onViewJobs, accountId }: Props) {
  const phone = useMobileLayout();
  const [fileName, setFileName] = React.useState('');
  const [fileSize, setFileSize] = React.useState(0);
  const [fingerprint, setFingerprint] = React.useState('');
  const [sheets, setSheets] = React.useState<SheetState[]>([]);
  const [amountsAreNet, setAmountsAreNet] = React.useState(false);
  const [reading, setReading] = React.useState(false);
  const [error, setError] = React.useState('');
  const [dragging, setDragging] = React.useState(false);
  const [included, setIncluded] = React.useState<Record<string, boolean>>({});
  const [includePersonal, setIncludePersonal] = React.useState(true);
  const [edits, setEdits] = React.useState<Record<string, RowEdit>>({});
  const [history, setHistory] = React.useState<ChatState[]>([]);
  const [resolved, setResolved] = React.useState<Resolved[]>([]);
  const [talk, setTalk] = React.useState<Talk[]>([]);
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [used, setUsed] = React.useState(0);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [whtAnswered, setWhtAnswered] = React.useState(false);
  const [changing, setChanging] = React.useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [reviewFilter, setReviewFilter] = React.useState<ReviewFilter>('all');
  const [result, setResult] = React.useState<ImportResult | null>(null);
  // เลขา reads the column names and answers typed messages only after the account agreed to it (AiConsent.tsx,
  // 2026-11-05); until then the import works by its own rules and the box offers the agreement.
  const aiConsent = useConsents(accountId).given('ai');
  const aiAllowed = () => Boolean(accountId) && consentGiven(accountId!, 'ai') === true;
  const [consentOpen, setConsentOpen] = React.useState(false);
  const [saveState, setSaveState] = React.useState<'saving' | SaveOutcome>('saving');
  const [undone, setUndone] = React.useState(false);
  const [aiAsking, setAiAsking] = React.useState(false);
  /** This file has columns เลขา is asked about: the check shows that step. */
  const [aiStep, setAiStep] = React.useState(false);
  /** A new run of the step-by-step check for each file read. */
  const [checkRun, setCheckRun] = React.useState('');
  const aiRun = React.useRef(0);
  const talkId = React.useRef(0);
  const scroller = React.useRef<HTMLDivElement>(null);
  const reviewRef = React.useRef<HTMLDivElement>(null);
  const settingsRef = React.useRef<HTMLDivElement>(null);

  // ── reading the file ──────────────────────────────────────────────────────────────────────────────────────────────
  const suggestColumns = async (list: SheetState[], account: string, print = fingerprint) => {
    const run = ++aiRun.current;
    const targets = list.map((sheet, index) => ({ sheet, index })).filter(({ sheet }) => sheet.include && columnsToAsk(sheet.analysis).length).slice(0, 4);
    if (!targets.length) return;
    setAiAsking(true);
    await Promise.all(targets.map(async ({ sheet, index }) => {
      try {
        const answer = await askColumns(account, sheet.grid.name, sheet.analysis, undefined, print);
        if (run !== aiRun.current || !answer.columns.length) return;
        setSheets(current => current.map((item, i) => (i === index && item.grid === sheet.grid ? { ...item, analysis: applySuggestions(item.analysis, answer.columns).analysis } : item)));
      } catch { /* the import goes on with its own guesses */ }
    }));
    if (run === aiRun.current) setAiAsking(false);
  };

  // Agreed while a file is open: เลขา reads its column names now.
  const consentBefore = React.useRef(aiConsent);
  React.useEffect(() => {
    const was = consentBefore.current; consentBefore.current = aiConsent;
    if (was === true || aiConsent !== true || !accountId || !sheets.length || result) return;
    setConsentOpen(false);
    setAiStep(sheets.some(sheet => sheet.include && columnsToAsk(sheet.analysis).length > 0));
    void suggestColumns(sheets, accountId);
  }, [aiConsent]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    aiRun.current += 1; setAiAsking(false); setAiStep(false); setCheckRun('');
    setFileName(''); setFileSize(0); setFingerprint(''); setSheets([]); setAmountsAreNet(false); setError(''); setIncluded({}); setEdits({}); setIncludePersonal(true);
    setHistory([]); setResolved([]); setTalk([]); setDraft(''); setUsed(0); setSettingsOpen(false); setWhtAnswered(false); setChanging(null); setReviewOpen(false); setReviewFilter('all');
    setResult(null); setSaveState('saving'); setUndone(false);
  };
  const close = () => { reset(); onClose(); };

  const readFile = async (file: File) => {
    setError('');
    if (onRestoreBackup && /\.json$/i.test(file.name)) {
      if (file.size > 8 * 1024 * 1024) { setError(tr("ไฟล์มีขนาดใหญ่เกินไป")); return; }
      const text = await file.text();
      try { JSON.parse(text); } catch { setError(tr("ไฟล์ที่อัปโหลดไม่ใช่รูปแบบ JSON ที่ถูกต้อง โปรดตรวจสอบอีกครั้ง")); return; }
      close();
      onRestoreBackup(text);
      return;
    }
    if (!/\.(xlsx|xlsm|xls|csv|ods|txt|numbers)$/i.test(file.name)) { setError(onRestoreBackup ? tr("รองรับไฟล์ Excel (.xlsx .xls) CSV .ods และไฟล์สำรอง .json") : tr("รองรับไฟล์ Excel (.xlsx .xls) CSV และ .ods")); return; }
    if (file.size > 15 * 1024 * 1024) { setError(tr("ไฟล์ใหญ่เกิน 15 MB กรุณาแบ่งเป็นหลายไฟล์")); return; }
    reset();
    setFileName(file.name); setFileSize(file.size);
    setReading(true);
    try {
      const data = await file.arrayBuffer();
      if (!fileKind(data, file.name)) { setError(tr("ไฟล์นี้ไม่ใช่ไฟล์ Excel หรือ CSV ที่อ่านได้ กรุณาเลือกไฟล์ที่บันทึกจาก Excel, Google Sheets หรือ Numbers")); setFileName(''); return; }
      const XLSX = await import('xlsx');
      const grids = readWorkbook(XLSX, data, file.name).filter(grid => grid.rows.some(row => row.some(cell => cell.text))).flatMap(splitSideBySide);
      if (!grids.length) { setError(tr("ไม่พบข้อมูลในไฟล์นี้")); setFileName(''); return; }
      const next = grids.map(grid => {
        const analysis = applyRemembered(analyzeSheet(grid));
        return { grid, analysis, include: defaultIncluded(analysis) };
      });
      const print = await fileFingerprint(data).catch(() => '');
      setFingerprint(print);
      setSheets(next);
      setAiStep(aiAllowed() && next.some(sheet => sheet.include && columnsToAsk(sheet.analysis).length > 0));
      setCheckRun(`${file.name}:${file.size}:${Date.now()}`);
      if (accountId && aiAllowed()) void suggestColumns(next, accountId, print);
    } catch {
      setError(tr("เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสียหายหรือมีรหัสผ่าน ลองบันทึกเป็น .xlsx หรือ .csv แล้วเลือกใหม่"));
      setFileName('');
    } finally {
      setReading(false);
    }
  };
  const pickFile = (list: FileList | null | undefined) => { const file = list?.[0]; if (file) void readFile(file); };
  // The chat's file, read once as the window opens, exactly as if it had been dropped here.
  const readInitial = React.useRef<File | null>(null);
  React.useEffect(() => {
    if (!open || !initialFile || readInitial.current === initialFile) return;
    readInitial.current = initialFile;
    void readFile(initialFile);
  }, [open, initialFile]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── what the rules found ──────────────────────────────────────────────────────────────────────────────────────────
  const earlier = React.useMemo(() => {
    if (!fingerprint) return null;
    const row = [...jobs, ...expenses].find(item => (item as { importSource?: ImportSource }).importSource?.fingerprint === fingerprint) as { importedAt?: string } | undefined;
    return row ? row.importedAt || '' : null;
  }, [fingerprint, jobs, expenses]);
  const plan = React.useMemo(() => (sheets.length
    ? buildImportPlan(sheets.filter(s => s.include), { amountsAreNet, today: todayKey(), ...(fingerprint ? { source: { fileName, fingerprint } } : {}) },
      { statuses, jobTypes, existingJobs: jobs, existingExpenses: expenses }, sheets.map(s => s.grid))
    : null), [sheets, amountsAreNet, fingerprint]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = React.useMemo(() => (plan ? plan.rows.map(row => editedRow(row, edits[row.key])) : []), [plan, edits]);
  const isIncluded = React.useCallback((row: ImportRow) => row.kind !== 'skip'
    && (included[row.key] ?? ((row.state === 'ready' || row.state === 'check') && (includePersonal || row.use !== 'personal'))), [included, includePersonal]);
  const totals = React.useMemo(() => planTotals(rows, isIncluded), [rows, isIncluded]);
  const details = React.useMemo(() => planDetails(rows, isIncluded), [rows, isIncluded]);
  const groups = React.useMemo(() => issueGroups(rows, included), [rows, included]);
  const reports = React.useMemo(() => sheetReports(sheets), [sheets]);
  const waiting = columnsWaiting(sheets);
  const multiSheet = sheets.filter(s => s.include).length > 1;
  const totalRows = sheets.filter(s => s.include).reduce((sum, s) => sum + s.analysis.dataRows.length, 0);
  const hasWht = sheets.some(s => s.include && s.analysis.columns.some(c => c.target === 'whtRate' || c.target === 'whtAmount'));
  const reconciliation = React.useMemo(() => {
    if (!plan) return [];
    const byTotalRow = plan.checks.map(check => ({ key: `t:${check.sheet}:${check.field}`, label: tr("แถวรวม แท็บ {0} · {1}", check.sheet, tr(FIELD_LABELS[check.field])), file: check.fileTotal, imported: check.rowsTotal, ok: check.ok, count: false }));
    const byMetric = compareMetrics(plan.metrics, totals, details, plan.transfersTotal).map(check => ({ key: `m:${check.sheet}:${check.label}`, label: tr("แท็บ {0} · {1} ({2})", check.sheet, check.label, tr(METRIC_LABELS[check.field])), file: check.fileValue, imported: check.importValue, ok: check.ok, count: check.field === 'jobs' }));
    return [...byTotalRow, ...byMetric];
  }, [plan, totals, details]);
  const missingExpenseDates = rows.filter(row => isIncluded(row) && row.expense && !row.update && !row.expense.date).length;
  const personalRows = rows.filter(row => row.expense && row.use === 'personal' && row.state !== 'skip');
  const personalTotal = roundMoney(personalRows.reduce((sum, row) => sum + row.expense!.amount, 0));
  const newExpenses = Math.max(0, totals.expenses - missingExpenseDates);
  const notImportedRows = rows.filter(row => !isIncluded(row)).length;
  const blocked = waiting.length > 0 || reports.some(report => report.include && (report.missingName || report.missingAmount));

  // ── fixes (each kept so เปลี่ยนกลับ can restore what was there) ────────────────────────────────────────────────────────
  const snapshot = (): ChatState => ({ sheets, edits, included, amountsAreNet });
  const restore = (state: ChatState) => { setSheets(state.sheets); setEdits(state.edits); setIncluded(state.included); setAmountsAreNet(state.amountsAreNet); };
  const change = (next: ChatState) => { setHistory(list => [...list.slice(-29), snapshot()]); restore(next); return history.length + 1; };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(list => list.slice(0, -1));
    setResolved(list => list.filter(item => item.mark < history.length));
    restore(last);
  };
  const updateSheet = (index: number, update: (sheet: SheetState) => SheetState) => change({ ...snapshot(), sheets: sheets.map((sheet, i) => (i === index ? update(sheet) : sheet)) });
  const fixGroup = (group: IssueGroup, fix: GroupFix) => {
    if (fix === 'review') {
      setReviewFilter(`issue:${group.issue}`); setReviewOpen(true);
      requestAnimationFrame(() => reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    }
    const before = snapshot();
    const next = applyGroupFix(before, rows, group.issue, fix, todayKey());
    if (next === before) return;
    const mark = change(next);
    setResolved(list => [...list.filter(item => item.issue !== group.issue), { issue: group.issue, count: group.rows.length, label: FIX_LABELS[fix], mark }]);
  };

  // ── typing to เลขา ────────────────────────────────────────────────────────────────────────────────────────────────
  const say = (item: Omit<Talk, 'id'>) => setTalk(list => [...list, { ...item, id: ++talkId.current }]);
  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending || !accountId || !sheets.length || used >= CHAT_LIMIT_PER_FILE) return;
    setDraft('');
    say({ who: 'me', text });
    setSending(true);
    try {
      const answer = await askImportChat(accountId, text, fingerprint, todayKey(), sheets, groups);
      setUsed(n => n + 1);
      if (!answer.available) { say({ who: 'bot', text: tr("ตอนนี้เลขายังตอบข้อความไม่ได้ แตะปุ่มด้านบนเพื่อแก้ได้เลยครับ") }); return; }
      const { state: next, applied } = applyActions(snapshot(), rows, answer.actions, todayKey());
      const mark = applied ? change(next) : undefined;
      say({ who: 'bot', text: answer.reply || (applied ? tr("แก้ให้แล้วครับ") : tr("เลขายังทำตามข้อความนี้ไม่ได้ ลองแตะปุ่มแก้ด้านบน หรือแก้แถวนั้นในตารางได้ครับ")), applied, mark });
    } catch (failure) {
      if ((failure as { code?: string } | null)?.code === 'ai_consent_required') { consentMissing(accountId, 'ai'); setTalk(list => list.slice(0, -1)); setDraft(text); return; }
      const limited = (failure as { status?: number } | null)?.status === 429;
      if (limited) setUsed(CHAT_LIMIT_PER_FILE);
      say({ who: 'bot', failed: !limited, text: limited ? tr("คุยเรื่องไฟล์นี้ครบแล้วสำหรับวันนี้ แตะปุ่มแก้ด้านบน หรือแก้ในตารางต่อได้เลยครับ") : tr("ส่งข้อความไม่สำเร็จ ลองใหม่อีกครั้งครับ") });
    } finally {
      setSending(false);
    }
  };

  // ── importing ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const commit = () => {
    for (const sheet of sheets) if (sheet.include) rememberMapping(sheet.analysis);
    const next = onImport(buildCommit(rows.filter(isIncluded), plan?.newJobTypes || [], [...jobs, ...expenses]));
    setResult(next);
    setSaveState('saving');
    void next.saved.then(setSaveState);
  };
  const retrySave = () => {
    if (!result) return;
    setSaveState('saving');
    void onRetrySave(result.batchId).then(setSaveState);
  };


  // ── pieces ────────────────────────────────────────────────────────────────────────────────────────────────────────
  const columnName = (header: string, index: number) => header || tr("คอลัมน์ {0}", columnLetter(index));
  const fieldSelect = (report: SheetReport, column: number, target: ColumnTarget, onPick: (target: ColumnTarget) => void) => (
    <select aria-label={tr("ใช้คอลัมน์ {0} เป็น", columnName(sheets[report.index].analysis.columns.find(c => c.index === column)?.header ?? '', column))} value={target}
      onChange={e => onPick(e.target.value as ColumnTarget)} className="ic-select">
      {[...new Set([...FIELDS_FOR[report.kind], target])].map(option => <option key={option} value={option}>{tr(FIELD_LABELS[option])}</option>)}
    </select>
  );

  const openSettings = () => {
    setSettingsOpen(true);
    requestAnimationFrame(() => settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  /** Every column of a tab and the tab's own settings, shown only under ตั้งค่าคอลัมน์. */
  const settingsCard = (report: SheetReport) => {
    const sheet = sheets[report.index];
    return (
      <section className="ic-card" key={`cols-${report.index}`} aria-label={tr("คอลัมน์ของแท็บ {0}", report.name)} data-testid="import-columns-all">
        <header className="ic-card-head"><span className="ic-card-title">{tr("แท็บ “{0}” · คอลัมน์ในไฟล์ → ช่องในแอป", report.name)}</span></header>
        <div className="ic-all">
          <div className="ic-settings">
            <label><span>{tr("ข้อมูลในแท็บนี้คือ")}</span>
              <select className="ic-select" value={sheet.analysis.kind} onChange={e => updateSheet(report.index, s => ({ ...s, analysis: { ...s.analysis, kind: e.target.value as DataKind } }))}>
                {(['jobs', 'expenses', 'mixed'] as DataKind[]).map(kind => <option key={kind} value={kind}>{tr(KIND_LABELS[kind])}</option>)}
              </select></label>
            <label><span>{tr("หัวตารางอยู่แถวที่")}</span>
              <select className="ic-select" value={sheet.analysis.headerRow ?? -1} onChange={e => { const value = Number(e.target.value); updateSheet(report.index, s => ({ ...s, analysis: analyzeSheet(s.grid, { headerRow: value < 0 ? null : value }) })); }}>
                <option value={-1}>{tr("ไม่มีหัวตาราง")}</option>
                {sheet.grid.rows.slice(0, 15).map((_, r) => <option key={r} value={r}>{tr("แถว {0}", r + 1)}</option>)}
              </select></label>
          </div>
          <ul className="ic-columns">
            {sheet.analysis.columns.map(column => (
              <li key={column.index}>
                <span className="min-w-0"><b className="block truncate">{columnName(column.header, column.index)}</b><span className="block truncate text-[12px] text-brand-muted" title={column.samples.join(' · ')}>{column.samples.join(' · ') || '—'}</span></span>
                {fieldSelect(report, column.index, column.target, target => updateSheet(report.index, s => withTarget(s, column.index, target)))}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  };

  /** A column the rules or เลขา guessed, where money or dates come from: asked as a question, ใช่ or เปลี่ยน. */
  const columnAsk = (report: SheetReport, column: ColumnLine) => {
    const key = `${report.index}:${column.index}`;
    return (
      <div className="ic-ask" key={key} data-testid="import-column-ask">
        <p><b>{columnName(column.header, column.index)}</b>{column.samples.length > 0 && <span className="text-brand-muted"> {tr("เช่น {0}", column.samples.slice(0, 2).map(sample => `“${sample}”`).join(', '))}</span>} → <b className="text-[#C24A16] dark:text-[#FFA473]">{tr(FIELD_LABELS[column.target])}</b> {tr("ใช่ไหม")}
          {column.reason === 'ai' && <span className="ic-tag">{tr("เลขาแนะนำ")}</span>}
          {multiSheet && <span className="block text-[12.5px] text-brand-muted">{tr("แท็บ “{0}”", report.name)}</span>}</p>
        {changing === key ? fieldSelect(report, column.index, column.target, target => { updateSheet(report.index, s => withTarget(s, column.index, target)); setChanging(null); }) : (
          <div className="ic-chips">
            <button type="button" className="ic-chip is-main" onClick={() => updateSheet(report.index, s => withConfirmed(s, column.index))} aria-label={tr("ยืนยันว่าคอลัมน์ {0} คือ {1}", columnName(column.header, column.index), tr(FIELD_LABELS[column.target]))}>{tr("ใช่")}</button>
            <button type="button" className="ic-chip" onClick={() => setChanging(key)}>{tr("เปลี่ยน")}</button>
          </div>
        )}
      </div>
    );
  };

  /** A tab with no column for the name or the amount: nothing in it can be saved until one is chosen. */
  const missingAsk = (report: SheetReport) => (
    <div className="ic-ask" key={`missing-${report.index}`} data-testid="import-column-missing">
      <p role="alert">{report.missingName ? tr("แท็บ “{0}”: คอลัมน์ไหนคือชื่องานหรือรายการครับ", report.name) : tr("แท็บ “{0}”: คอลัมน์ไหนคือยอดเงินครับ", report.name)}</p>
      <div className="ic-chips"><button type="button" className="ic-chip is-main" onClick={openSettings}>{tr("เลือกคอลัมน์")}</button></div>
    </div>
  );

  const groupRow = (group: IssueGroup) => {
    const label = group.issue === 'noDate' ? tr("{0} แถวไม่มีวันที่", group.rows.length) : tr("{0} · {1} แถว", tr(ISSUE_LABELS[group.issue]), group.rows.length);
    const done = resolved.find(item => item.issue === group.issue);
    return (
      <div className="ic-issue" key={group.issue} data-testid="import-issue" data-issue={group.issue}>
        <div className="ic-issue-head">
          <p className="ic-issue-title">{label}</p>
          <span className={`ic-pill ${group.decided ? 'is-ok' : group.state === 'check' ? '' : 'is-wait'}`}>{group.decided && done ? tr(done.label) : tr(STATE_WORDS[group.state])}</span>
        </div>
        <p className="ic-issue-rows">{rowList(group.rows, multiSheet)}</p>
        <div className="ic-chips">
          {group.fixes.map((fix, at) => (
            <button key={fix} type="button" className={`ic-chip ${at === 0 && fix !== 'review' ? 'is-soft' : ''}`} onClick={() => fixGroup(group, fix)}>
              {fix === 'confirm' && GUESSED_DATE.includes(group.issue) ? tr("ใช้วันที่ที่ระบบเดา") : fix === 'skip' ? tr("ข้าม {0} แถวนี้", group.rows.length) : tr(FIX_LABELS[fix])}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const fixedRows = resolved.filter(item => !groups.some(group => group.issue === item.issue));
  const tabsRead = reports.filter(report => report.include);
  // Only tabs the person may have meant to bring in; a list of names used for codes, or an empty tab, is not a problem.
  const tabsLeft = reports.filter(report => !report.include && (report.notImported === 'summary' || report.notImported === 'monthsAcross'));
  const left = Math.max(0, CHAT_LIMIT_PER_FILE - used);
  const importCount = totals.jobs + newExpenses + details.updates;
  const allMatch = reconciliation.length > 0 && reconciliation.every(check => check.ok);
  const mismatch = reconciliation.filter(check => !check.ok);

  // What to ask (guessed columns, a tab with no name or amount column, before or after tax, rows waiting for a choice)
  // and what looks wrong (rows saved with a note or left out, tabs not read, totals that differ from the file).
  const columnAsks = tabsRead.flatMap(report => report.toConfirm.map(column => ({ report, column })));
  const missingTabs = tabsRead.filter(report => report.missingName || report.missingAmount);
  const questionGroups = groups.filter(isQuestion);
  const problemGroups = groups.filter(group => !isQuestion(group));
  const openQuestions = columnAsks.length + missingTabs.length + (hasWht && !whtAnswered ? 1 : 0) + questionGroups.filter(group => !group.decided).length;
  const showQuestions = columnAsks.length + missingTabs.length + questionGroups.length + fixedRows.length > 0 || hasWht;
  const problems = problemGroups.length + (mismatch.length ? 1 : 0);
  const heldRows = rows.filter(row => !isIncluded(row) && primaryIssue(row)).length;
  const readLine = openQuestions ? tr("ขอถามก่อน {0} ข้อ", openQuestions)
    : !importCount && !problems ? tr("ไม่มีรายการใหม่ที่ต้องบันทึก")
      : problems ? tr("ส่วนที่ถูกต้องบันทึกได้เลย") : tr("ทุกอย่างถูกต้อง บันทึกได้เลย");
  const setNet = (value: boolean) => { setWhtAnswered(true); if (value !== amountsAreNet) change({ ...snapshot(), amountsAreNet: value }); };

  // ── the check, step by step, and the verdict ──────────────────────────────────────────────────────────────────────
  const includedColumns = sheets.filter(sheet => sheet.include).flatMap(sheet => sheet.analysis.columns);
  const matchedColumns = includedColumns.filter(column => column.target !== 'keep' && column.target !== 'ignore').length;
  const aiSuggested = includedColumns.filter(column => column.reason === 'ai').length;
  const duplicates = rows.filter(row => row.issues.includes('duplicate') || row.issues.includes('alreadyImported')).length;
  const checkSteps: ImportStep[] = plan ? [
    { key: 'read', label: tr("อ่านไฟล์"), detail: tr("{0} แท็บ · {1} แถว", tabsRead.length, totalRows) },
    { key: 'columns', label: tr("จับคู่คอลัมน์กับช่องในแอป"), detail: columnAsks.length + missingTabs.length ? tr("ใช้ได้ {0} คอลัมน์ · ต้องถาม {1} ข้อ", matchedColumns, columnAsks.length + missingTabs.length) : tr("ใช้ได้ {0} คอลัมน์", matchedColumns) },
    ...(aiStep ? [{ key: 'ai', label: tr("ให้เลขาช่วยดูคอลัมน์ที่ระบบไม่รู้จัก"), detail: aiAsking ? undefined : aiSuggested ? tr("เลขาแนะนำ {0} คอลัมน์", aiSuggested) : tr("ไม่มีคอลัมน์ที่ต้องเพิ่ม"), waiting: aiAsking }] : []),
    { key: 'totals', label: tr("ตรวจยอดกับแถวรวมในไฟล์"), detail: !reconciliation.length ? tr("ไฟล์ไม่มีแถวรวมให้เทียบ") : allMatch ? tr("ตรงทุกยอด ({0} ยอด)", reconciliation.length) : tr("ไม่ตรง {0} จาก {1} ยอด", mismatch.length, reconciliation.length) },
    { key: 'existing', label: tr("เทียบกับรายการที่มีในแอป"), detail: earlier !== null ? tr("ไฟล์นี้เคยนำเข้าแล้ว จะไม่นำเข้าซ้ำ") : duplicates ? tr("มีอยู่แล้ว {0} รายการ จะไม่บันทึกซ้ำ", duplicates) : details.updates ? tr("อัปเดตรายการเดิม {0} รายการ", details.updates) : tr("ไม่ซ้ำกับรายการเดิม") },
    { key: 'sum', label: tr("สรุปผล"), detail: blocked ? tr("ต้องตอบคำถามก่อน") : tr("บันทึกได้ {0} รายการ", importCount) },
  ] : [];
  const stepsDone = useStepReveal(checkSteps, checkRun);
  const checking = Boolean(plan) && stepsDone < checkSteps.length;
  // ผ่าน / ต้องตอบ / ควรดู / ยังนำเข้าไม่ได้: the one word on top of the report.
  const verdict: 'ok' | 'wait' | 'note' | 'fail' | 'none' = missingTabs.length ? 'fail' : blocked || openQuestions ? 'wait'
    : !importCount ? 'none' : problems || heldRows ? 'note' : 'ok';
  const verdictLabel = verdict === 'ok' ? tr("ผ่าน") : verdict === 'fail' ? tr("ยังนำเข้าไม่ได้") : verdict === 'none' ? tr("ไม่มีรายการใหม่")
    : verdict === 'note' ? tr("ผ่าน · มีจุดที่ควรดู") : tr("ต้องตอบ {0} ข้อ", openQuestions || waiting.length);
  const foundRows = rows.filter(listedRow).length;
  const jobsWithWht = rows.some(row => isIncluded(row) && row.job && (row.job.whtAmount || 0) > 0);
  // One line for the box of what to check, from what the rules found (the details are listed under it).
  const noticeLine = [
    mismatch.length ? tr("ยอดรวมไม่ตรงกับไฟล์ {0} ยอด", mismatch.length) : '',
    heldRows ? tr("ยังไม่ได้เลือก {0} แถวที่ต้องตรวจ", heldRows) : '',
    ...problemGroups.map(group => tr("{0} {1} แถว", tr(ISSUE_LABELS[group.issue]), group.rows.length)),
    missingExpenseDates ? tr("รายจ่าย {0} รายการไม่มีวันที่", missingExpenseDates) : '',
    totalRows > MAX_IMPORT_ROWS ? tr("เกิน {0} แถว", MAX_IMPORT_ROWS.toLocaleString('en-US')) : '',
  ].filter(Boolean).slice(0, 3).join(' · ');
  const hasNotes = aiAsking || totalRows > MAX_IMPORT_ROWS || tabsLeft.length > 0 || problemGroups.length > 0 || heldRows > 0 || personalRows.length > 0 || missingExpenseDates > 0;
  const canImport = !blocked && importCount > 0;
  const nextText = missingTabs.length ? tr("เลือกคอลัมน์ชื่องานหรือยอดเงินในการ์ดด้านบนก่อน แล้วปุ่มนำเข้าจะกดได้")
    : blocked ? tr("ตอบคำถามในการ์ดด้านบนก่อน แล้วปุ่มนำเข้าจะกดได้")
      : !importCount ? tr("ไม่มีรายการใหม่ให้นำเข้า ลองเลือกไฟล์อื่น หรือดูทุกแถว")
        : questionGroups.some(group => !group.decided) ? tr("กดนำเข้าเพื่อบันทึก {0} รายการที่พร้อมแล้ว แถวที่ยังรอคำตอบจะยังไม่ถูกบันทึก", importCount)
          : openQuestions ? tr("ตอบคำถามด้านบน แล้วกดนำเข้าเพื่อบันทึก {0} รายการ", importCount)
            : tr("ตรวจเสร็จแล้ว กดนำเข้าเพื่อบันทึก {0} รายการ", importCount);
  // Where the person is: เลือกไฟล์ → ตรวจไฟล์ → ตอบคำถาม → นำเข้า (shown in the window's bar).
  const stage = result ? STAGES.length : !fileName ? 0 : reading || checking || !plan ? 1 : blocked || openQuestions ? 2 : 3;

  // Each new message, each step of the check and the file once read, scroll into view.
  React.useEffect(() => {
    const el = scroller.current;
    if (el) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }));
  }, [talk.length, sheets.length > 0, result !== null, reading, stepsDone, checking]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal open={open} onClose={close} label={tr("ย้ายข้อมูลเข้าแอป")} width={860}>
      <div className={`ic ${phone ? 'is-phone' : ''}`} data-testid="import-wizard"
        onDragEnter={e => { e.preventDefault(); setDragging(true); }} onDragOver={e => e.preventDefault()}
        onDragLeave={e => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={e => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files); }}>
        <header className="ic-head">
          <div className="min-w-0">
            <h2>{tr("ย้ายข้อมูลเข้าแอป")}</h2>
            <p>{tr("คุยกับเลขากระรอก · ยังไม่มีอะไรบันทึกจนกว่าจะกดนำเข้า")}</p>
          </div>
          {sheets.length > 0 && !result && accountId && <span className="ic-count" data-testid="import-chat-left">{tr("คุยเรื่องไฟล์นี้ได้อีก {0} ข้อความ", left)}</span>}
          <ol className="ic-stages" aria-label={tr("ขั้นตอนการนำเข้า")} data-testid="import-stages">
            {STAGES.map((label, index) => (
              <li key={label} className={index < stage ? 'is-done' : index === stage ? 'is-now' : ''} aria-current={index === stage ? 'step' : undefined}>
                <span className="ic-stage-dot" aria-hidden="true">{index < stage ? <Check className="h-3 w-3" /> : index + 1}</span>
                <span className="ic-stage-label">{tr(label)}</span>
              </li>
            ))}
          </ol>
        </header>

        <div className="ic-scroll" ref={scroller}>
          <div className="ic-thread">
            <Bot>
              <p className="ic-text">{tr("สวัสดีครับ ย้ายข้อมูลจากแอปอื่นหรือไฟล์ Excel มาได้เลย ลากไฟล์มาวางในแชทนี้ เลขาจะดึงข้อมูลให้อัตโนมัติ และบอกว่าตรงไหนใช้ได้ทันที ตรงไหนต้องเลือกเพิ่มนิดหน่อย")}</p>
              {!fileName && (<>
                <input type="file" id="import-sheet-file" accept={`.xlsx,.xlsm,.xls,.csv,.ods,.txt${onRestoreBackup ? ',.json' : ''}`} className="sr-only" tabIndex={-1}
                  onChange={e => { const list = e.target.files; pickFile(list); e.target.value = ''; }} />
                <label htmlFor="import-sheet-file" className={`ic-drop ${dragging ? 'is-over' : ''}`} data-testid="import-drop">
                  <span className="ic-drop-icon" aria-hidden="true"><Upload className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-medium text-brand-text">{phone ? tr("แตะเพื่อเลือกไฟล์") : tr("ลากไฟล์มาวางตรงนี้ หรือกดเพื่อเลือกไฟล์")}</span>
                    <span className="block text-[12.5px] text-brand-muted">{tr("Excel (.xlsx .xls) · CSV · .ods · Google Sheets: ดาวน์โหลดเป็น .xlsx ก่อน")}</span>
                    {onRestoreBackup && <span className="block text-[12.5px] text-brand-muted">{tr("ไฟล์สำรอง .json ของแอป: ระบบจะถามยืนยันก่อนแทนที่ข้อมูล")}</span>}
                  </span>
                  <span className="ic-drop-button">{tr("เลือกไฟล์")}</span>
                </label>
                <p className="ic-meta">{tr("ยังไม่มีไฟล์ หรืออยากให้ตรงที่สุด")} <button type="button" className="ic-link" onClick={() => void downloadImportTemplate()}><Download className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> {tr("ดาวน์โหลดไฟล์ตัวอย่าง")}</button></p>
              </>)}
              {error && <p role="alert" className="ic-alert is-error"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>}
            </Bot>

            {fileName && (
              <Me>
                <span className="ic-file"><span className="ic-file-icon" aria-hidden="true"><FileSpreadsheet className="h-[18px] w-[18px]" /></span>
                  <span className="min-w-0"><span className="block truncate font-medium">{fileName}</span>
                    <span className="block text-[12.5px] text-[#8A6A55] dark:text-brand-muted">{sheets.length ? `${tr("{0} แท็บ", sheets.length)} · ${tr("{0} แถว", sheets.reduce((sum, s) => sum + s.analysis.dataRows.length, 0))} · ` : ''}{sizeLabel(fileSize)}</span></span></span>
              </Me>
            )}

            {reading && <Bot mood="thinking"><p className="ic-text ic-typing" role="status"><Loader2 className="h-4 w-4 animate-spin text-[#E65F2B]" aria-hidden="true" />{tr("กำลังอ่านไฟล์…")}</p></Bot>}

            {sheets.length > 0 && plan && (<>
              {/* เลขา works through the file step by step, then reports in a few short cards (owner, 2026-11-04: "ขึ้นสถานะแล้วก็แจ้ง
                  มาว่าอะไรเป็นยังไงบ้าง แจ้งการ์ดแบบเป็นสวยๆดูง่ายๆหลายอันได้เลย แล้วก็รายงานว่ามันผ่านไม่ผ่าน"): the result with
                  what passed, what to answer, what to know, and the one next step. */}
              <Bot testId="import-checking" mood={checking ? 'thinking' : 'happy'}>
                <ImportSteps steps={checkSteps} done={stepsDone} />
              </Bot>

              {!checking && (<>
                <Bot face={false} testId="import-read">
                  <p className="ic-text">{tr("อ่านไฟล์แล้วครับ")} {readLine}</p>
                </Bot>

                {!result && showQuestions && (
                  <Bot face={false}>
                    <section className="ic-card ic-part" aria-label={tr("คำถามก่อนบันทึก")} data-testid="import-questions">
                      <header className="ic-part-head">
                        <p className="ic-card-title">{tr("ต้องตอบก่อนนำเข้า")}</p>
                        <span className={`ic-badge ${openQuestions ? 'is-wait' : 'is-ok'}`}>{openQuestions ? tr("รอคำตอบ {0} ข้อ", openQuestions) : <><Check className="h-3.5 w-3.5" aria-hidden="true" />{tr("ตอบครบแล้ว")}</>}</span>
                      </header>
                      {missingTabs.map(missingAsk)}
                      {columnAsks.map(({ report, column }) => columnAsk(report, column))}
                      {hasWht && (
                        <div className="ic-ask is-stack" data-testid="import-wht-ask">
                          <p>{tr("ยอดเงินในไฟล์เป็นยอดก่อนหรือหลังหัก ณ ที่จ่ายครับ")}</p>
                          <div className="ic-segment" role="radiogroup" aria-label={tr("ยอดเงินในไฟล์")}>
                            <button type="button" role="radio" aria-checked={!amountsAreNet} onClick={() => setNet(false)}>{tr("ยอดเต็มก่อนหัก")}</button>
                            <button type="button" role="radio" aria-checked={amountsAreNet} onClick={() => setNet(true)}>{tr("หลังหักแล้ว")}</button>
                          </div>
                          <p className="ic-meta">{tr("เช่น งาน 10,000 บาท หัก 3% แล้วกรอกไว้ 9,700 ให้เลือก หลังหักแล้ว ระบบจะคำนวณมูลค่างานก่อนหักให้")}</p>
                        </div>
                      )}
                      {questionGroups.map(groupRow)}
                      {fixedRows.map(item => (
                        <div className="ic-issue is-done" key={`done-${item.issue}`}>
                          <div className="ic-issue-head"><p className="ic-issue-title">{tr("{0} · {1} แถว", tr(ISSUE_LABELS[item.issue]), item.count)}</p><span className="ic-pill is-ok"><Check className="h-3 w-3" aria-hidden="true" />{tr(item.label)}</span></div>
                        </div>
                      ))}
                    </section>
                  </Bot>
                )}

                {/* The report as one card (owner, 2026-11-04, with a picture: "อยากให้มันเป็นการ์ดแบบนี้ดูง่ายดี"): the file and its
                    word, ตรวจสอบก่อนนำเข้า with how many go in, four money tiles, one box of what to check, the rows by tab
                    with a tick each, and the import button at the foot. */}
                {!result && (
                  <Bot face={false}>
                    <section className={`ic-card ic-sheet is-${verdict}`} aria-label={tr("ผลตรวจไฟล์")} data-testid="import-summary" data-verdict={verdict}>
                      <div className="ic-sheet-file">
                        <span className="ic-sheet-icon" aria-hidden="true"><FileSpreadsheet className="h-5 w-5" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="ic-sheet-name">{fileName}</p>
                          <p className="ic-sheet-meta">{tr("{0} แท็บ · พบข้อมูล {1} รายการ", tabsRead.length, foundRows)}</p>
                        </div>
                        <span className={`ic-badge is-${verdict}`} data-testid="import-verdict">
                          {verdict === 'ok' ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : verdict === 'fail' ? <XCircle className="h-4 w-4" aria-hidden="true" /> : verdict === 'none' ? <Info className="h-4 w-4" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4" aria-hidden="true" />}
                          {verdictLabel}
                        </span>
                      </div>

                      <div className="ic-sheet-title">
                        <div className="min-w-0">
                          <h3>{tr("ตรวจสอบก่อนนำเข้า")}</h3>
                          <p>{blocked ? tr("ตอบคำถามด้านบนก่อน แล้วจึงบันทึกได้") : tr("เลือกข้อมูลที่ต้องการบันทึกเข้าแอป")}</p>
                        </div>
                        <span className="ic-count-pill" data-testid="import-picked">{tr("{0}/{1} รายการ", importCount, foundRows)}</span>
                      </div>

                      <div className="ic-metrics">
                        <div><span>{tr("มูลค่างานทั้งหมด")}</span><b>{formatCurrency(totals.value)}</b><em data-testid="import-job-count">{tr("{0} งานที่เลือก", totals.jobs)}</em></div>
                        <div><span>{tr("เงินค้างรับ")}</span><b>{formatCurrency(totals.pending)}</b><em>{jobsWithWht ? tr("หลังหัก ณ ที่จ่าย") : tr("ยังไม่ได้รับ")}</em></div>
                        <div><span>{tr("รับเงินแล้ว")}</span><b className="is-in">{formatCurrency(totals.received)}</b></div>
                        <div><span>{tr("รายจ่ายทั้งหมด")}</span><b>{formatCurrency(totals.expenseAmount)}</b><em data-testid="import-expense-count">{tr("{0} รายการ", newExpenses)}</em></div>
                      </div>

                      <div className={`ic-notice ${noticeLine ? 'is-warn' : 'is-ok'}`} data-testid="import-notes">
                        <div className="ic-notice-head">
                          {noticeLine ? <AlertTriangle className="h-5 w-5" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                          <div className="min-w-0">
                            <p className="ic-notice-title">{noticeLine ? tr("มีข้อมูลที่ควรตรวจสอบ") : tr("ตรวจแล้ว ไม่พบจุดผิดปกติ")}</p>
                            {noticeLine && <p className="ic-notice-text">{noticeLine}</p>}
                          </div>
                        </div>
                        <ul className="ic-report-notes">
                          {allMatch && <li className="is-ok"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /><span data-testid="import-total-check">{reconciliation.length === 1 ? tr("ตรงกับยอดในไฟล์ {0}", reconciliation[0].count ? String(reconciliation[0].file) : formatCurrency(reconciliation[0].file)) : tr("ตรงกับยอดในไฟล์ทุกตัว ({0} ยอด)", reconciliation.length)}</span></li>}
                          {mismatch.length > 0 && <li className="is-fail"><XCircle className="h-4 w-4" aria-hidden="true" /><span data-testid="import-total-check" data-state="mismatch">{tr("ยอดรวมไม่ตรงกับไฟล์ {0} จาก {1} ยอด: {2}", mismatch.length, reconciliation.length, mismatch.map(check => check.label).slice(0, 3).join(', '))}</span></li>}
                          {earlier !== null && <li><RefreshCw className="h-4 w-4" aria-hidden="true" /><span data-testid="import-seen-before">{earlier ? tr("ไฟล์นี้เคยนำเข้าแล้วเมื่อ {0} แถวที่นำเข้าไปแล้วจะไม่ถูกนำเข้าซ้ำ", importedLabel(earlier)) : tr("ไฟล์นี้เคยนำเข้าแล้ว แถวที่นำเข้าไปแล้วจะไม่ถูกนำเข้าซ้ำ")}</span></li>}
                          {details.updates > 0 && <li><RefreshCw className="h-4 w-4" aria-hidden="true" /><span>{tr("อัปเดตรายการเดิม {0} รายการ", details.updates)}</span></li>}
                          {aiAsking && <li role="status"><Loader2 className="h-4 w-4 animate-spin text-[#E65F2B]" aria-hidden="true" /><span>{tr("เลขากระรอกกำลังช่วยดูคอลัมน์ที่ระบบยังไม่รู้จัก")}</span></li>}
                          {totalRows > MAX_IMPORT_ROWS && <li className="is-warn"><AlertTriangle className="h-4 w-4" aria-hidden="true" /><span>{tr("นำเข้าได้ครั้งละไม่เกิน {0} แถว แถวที่เกินจะยังไม่นำเข้า", MAX_IMPORT_ROWS.toLocaleString('en-US'))}</span></li>}
                          {tabsLeft.length > 0 && (
                            <li data-testid="import-tabs-left"><Info className="h-4 w-4" aria-hidden="true" />
                              <span className="ic-report-note">{tabsLeft.some(report => report.notImported === 'summary') ? tr("แท็บที่เป็นหน้าสรุปหรือคำอธิบายไม่ได้นำเข้า แตะชื่อแท็บถ้าต้องการนำเข้าด้วย") : tr("แท็บที่เป็นหน้าสรุปหรือคำอธิบายไม่ได้นำเข้า")}
                                <span className="ic-chips">
                                  {tabsLeft.map(report => (report.notImported === 'summary'
                                    ? <button key={report.index} type="button" className="ic-chip is-small" data-testid="import-tab-left" title={tr(NOT_IMPORTED.summary, report.name)} aria-label={tr("นำเข้าแท็บ {0} ด้วย", report.name)} onClick={() => updateSheet(report.index, s => ({ ...s, include: true }))}>+ {report.name}</button>
                                    : <span key={report.index} className="ic-pill" data-testid="import-tab-left" title={tr(NOT_IMPORTED.monthsAcross, report.name)}>{report.name}</span>))}
                                </span>
                              </span>
                            </li>
                          )}
                          {heldRows > 0 && <li className="is-warn" data-testid="import-held"><AlertTriangle className="h-4 w-4" aria-hidden="true" /><span>{tr("ยังไม่บันทึก {0} แถว รอคำตอบหรือผิดปกติ ติ๊กในรายการด้านล่างถ้าต้องการนำเข้า", heldRows)}</span></li>}
                          {missingExpenseDates > 0 && <li className="is-warn"><AlertTriangle className="h-4 w-4" aria-hidden="true" /><span>{tr("รายจ่าย {0} รายการยังไม่มีวันที่ ใส่วันที่ก่อน ไม่อย่างนั้นจะยังไม่นำเข้า", missingExpenseDates)}</span></li>}
                          {personalRows.length > 0 && (
                            <li><Info className="h-4 w-4" aria-hidden="true" />
                              <label className="ic-tick">
                                <input type="checkbox" checked={includePersonal} onChange={e => { setIncludePersonal(e.target.checked); setIncluded(all => Object.fromEntries(Object.entries(all).filter(([key]) => !personalRows.some(row => row.key === key)))); }} className="accent-[#E65F2B]" />
                                <span>{tr("นำเข้ารายจ่ายส่วนตัวด้วย ({0} รายการ {1})", personalRows.length, formatCurrency(personalTotal))}</span>
                              </label>
                            </li>
                          )}
                        </ul>
                        {problemGroups.length > 0 && <div className="ic-report-issues" data-testid="import-problems">{problemGroups.map(groupRow)}</div>}
                      </div>

                      <ImportRowList rows={rows} isIncluded={isIncluded} setIncluded={change2 => setIncluded(change2)} multiSheet={multiSheet} today={todayKey()} />

                      <div className="ic-sheet-foot" data-testid="import-next">
                        <p className="ic-next-text" data-testid="import-next-text">{nextText}</p>
                        <button type="button" className="ic-button is-primary" onClick={commit} disabled={!canImport} data-testid="import-commit">
                          <Upload className="h-4 w-4" aria-hidden="true" />{tr("นำเข้า {0} รายการ", importCount)}
                        </button>
                        <p className="ic-meta">{tr("ยังไม่ได้บันทึกจนกว่าจะกดนำเข้า · ยกเลิกทั้งชุดได้ภายใน 7 วัน")}
                          {' · '}<button type="button" className="ic-link" aria-expanded={reviewOpen} onClick={() => { setReviewFilter('all'); setReviewOpen(shown => !shown); }}>{reviewOpen ? tr("ซ่อนตาราง") : tr("แก้ไขแบบตาราง")}</button>
                          {' · '}<button type="button" className="ic-link" aria-expanded={settingsOpen} onClick={() => (settingsOpen ? setSettingsOpen(false) : openSettings())}>{settingsOpen ? tr("ซ่อนการตั้งค่าคอลัมน์") : tr("ตั้งค่าคอลัมน์")}</button>
                          {history.length > 0 && <>{' · '}<button type="button" className="ic-link" onClick={undo}><Undo2 className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> {tr("เปลี่ยนกลับการแก้ล่าสุด")}</button></>}</p>
                      </div>
                    </section>
                    {settingsOpen && <div ref={settingsRef} className="ic-review ic-settings-list">{tabsRead.map(settingsCard)}</div>}
                    {reviewOpen && (
                      <div ref={reviewRef} className="ic-review">
                        <ImportReview rows={rows} isIncluded={isIncluded} included={included} setIncluded={change2 => setIncluded(change2)} edits={edits} setEdits={change2 => setEdits(change2)}
                          multiSheet={multiSheet} filter={reviewFilter} setFilter={setReviewFilter} phone={phone} />
                      </div>
                    )}
                  </Bot>
                )}
              </>)}

              {talk.map(item => (item.who === 'me' ? <Me key={item.id}>{item.text}</Me> : (
                <Bot key={item.id} mood={item.failed ? 'worried' : 'happy'}>
                  <p className="ic-text" data-testid="import-chat-reply">{item.text}</p>
                  {item.applied ? <p className="ic-meta">{tr("แก้แล้ว {0} อย่าง", item.applied)}{item.mark === history.length && <> · <button type="button" className="ic-link" onClick={undo}>{tr("เปลี่ยนกลับ")}</button></>}</p> : null}
                </Bot>
              )))}
              {sending && <Bot mood="thinking"><p className="ic-text ic-typing" role="status"><span className="ic-dots" aria-hidden="true"><i /><i /><i /></span>{tr("เลขากำลังดูให้…")}</p></Bot>}

              {result && (
                <Bot mood={undone ? 'happy' : saveState === 'saving' ? 'waiting' : saveState.state === 'failed' ? 'worried' : 'celebrate'}>
                  <div data-testid="import-save-state" data-state={undone ? 'undone' : saveState === 'saving' ? 'saving' : saveState.state}>
                    <p className="ic-text font-medium">{undone ? tr("ยกเลิกการนำเข้าแล้ว") : saveState === 'saving' ? tr("กำลังบันทึกขึ้นระบบ…") : saveState.state === 'failed' ? tr("บันทึกขึ้นระบบไม่สำเร็จ") : tr("นำเข้าเรียบร้อยครับ")}</p>
                    <p className="ic-text">{undone
                      ? tr("รายการจากไฟล์นี้ถูกนำออก และรายการที่ไฟล์นี้อัปเดตกลับเป็นค่าเดิมแล้ว")
                      : saveState === 'saving' ? tr("เพิ่ม {0} งาน และ {1} รายจ่าย อย่าเพิ่งปิดหน้านี้", result.jobs, result.expenses)
                        : saveState.state === 'failed' ? tr("{0} รายการยังอยู่ในหน้านี้ ลองบันทึกอีกครั้ง หรือยกเลิกการนำเข้านี้", saveState.error)
                          : `${tr("เพิ่ม {0} งาน และ {1} รายจ่าย จาก {2} ถ้าไม่ถูกต้อง ยกเลิกการนำเข้านี้ได้ที่นี่ หรือที่ ตั้งค่า > สำรอง & นำเข้าข้อมูล ภายใน 7 วัน", result.jobs, result.expenses, fileName)}${result.updates ? tr(" อัปเดตรายการเดิม {0} รายการ", result.updates) : ''}${saveState.state === 'local' ? tr(" บันทึกไว้ในเครื่องนี้ (โหมดทดลอง)") : ''}`}</p>
                    <div className="ic-actions is-start">
                      {!undone && saveState !== 'saving' && saveState.state === 'failed' && <button type="button" onClick={retrySave} className="ic-button is-primary"><RefreshCw className="h-4 w-4" aria-hidden="true" />{tr("ลองบันทึกอีกครั้ง")}</button>}
                      {!undone && saveState !== 'saving' && saveState.state !== 'failed' && <button type="button" onClick={() => { close(); onViewJobs(); }} className="ic-button is-primary">{tr("ดูงานที่นำเข้า")}</button>}
                      {!undone && <button type="button" onClick={() => { onUndo(result.batchId); setUndone(true); }} className="ic-button">{tr("ยกเลิกการนำเข้านี้")}</button>}
                      <button type="button" onClick={close} className="ic-button">{tr("ปิด")}</button>
                    </div>
                  </div>
                </Bot>
              )}
            </>)}
          </div>
        </div>

        {!result && (
          <footer className="ic-composer">
            {accountId && aiConsent === false ? (consentOpen ? <div className="ic-consent-card"><AiConsentCard accountId={accountId} /></div> : (
              <div className="ic-consent" data-testid="import-ai-consent">
                <ShieldCheck className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <p>{tr("ให้เลขาช่วยอ่านชื่อคอลัมน์และตอบข้อความได้ หลังกดยินยอมการใช้เลขากระรอก ระหว่างนี้ระบบอ่านไฟล์ตามกฎของแอป")}</p>
                <button type="button" className="ic-button" onClick={() => setConsentOpen(true)}>{tr("อ่านและยินยอม")}</button>
              </div>
            )) : (
            <form className="ic-input" onSubmit={send}>
              <input type="file" id="import-sheet-file-again" accept={`.xlsx,.xlsm,.xls,.csv,.ods,.txt${onRestoreBackup ? ',.json' : ''}`} className="sr-only" tabIndex={-1}
                onChange={e => { const list = e.target.files; pickFile(list); e.target.value = ''; }} />
              <label htmlFor={fileName ? 'import-sheet-file-again' : 'import-sheet-file'} className="ic-attach" aria-label={fileName ? tr("เลือกไฟล์อื่น") : tr("แนบไฟล์")}><Paperclip className="h-5 w-5" aria-hidden="true" /></label>
              <label htmlFor="import-chat-input" className="sr-only">{tr("ข้อความถึงเลขากระรอก")}</label>
              <input id="import-chat-input" value={draft} onChange={e => setDraft(e.target.value.slice(0, 400))} maxLength={400} autoComplete="off"
                disabled={!sheets.length || !accountId || left === 0 || sending}
                placeholder={!sheets.length ? tr("วางไฟล์ก่อน แล้วพิมพ์บอกเลขาได้") : !accountId ? tr("เข้าสู่ระบบเพื่อพิมพ์บอกเลขา") : left === 0 ? tr("คุยเรื่องไฟล์นี้ครบแล้ว แตะปุ่มแก้ด้านบนได้") : phone ? tr("พิมพ์บอกเลขา") : tr("พิมพ์บอกเลขา เช่น คอลัมน์ C คือชื่อลูกค้า")} />
              <button type="submit" className="ic-send" aria-label={tr("ส่งข้อความ")} disabled={!draft.trim() || !sheets.length || !accountId || left === 0 || sending}><ArrowUp className="h-[18px] w-[18px]" aria-hidden="true" /></button>
            </form>
            )}
            <p className="ic-foot">{tr("ก่อนส่งให้เลขา ระบบปิดอีเมล เบอร์โทร เลขบัตร เลขบัญชี ที่อยู่ และชื่อบุคคลบนเครื่องของคุณ · ตัวเลขทุกช่องระบบอ่านเองตามกฎ")}</p>
          </footer>
        )}
      </div>
    </Modal>
  );
}
