import React from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { labOn } from '../../../../shared/labs';
import type { GoogleStatus } from '../../../../shared/googleSheets';
import type { AppSettings, Expense, Job } from '../../../../shared/types';
import { tr } from '../../i18n/tr';
import { googleApi } from '../../services/google';
import { useLabs, useLabsLoaded } from '../../services/labs';
import { PartnerLogo } from '../../components/brand/PartnerLogo';
import { LineLogo } from '../../components/ui/LineLogo';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { fromWeb } from '../labs/sheetFromWeb';
import { markSetup, useSetupFlag } from './setupFlags';
import '../notifications/push.css';
import './setup.css';

/** Someone with this many jobs has already brought their records in, or is typing them happily. */
export const RECORDS_DONE_AT = 10;

export type SetupPlace = 'sidebar' | 'bar' | 'phone';
export interface SetupWheelProps {
  account: string;
  /** Where the wheel sits: the computer's sidebar, the iPad's top corner, the phone's top bar. */
  place: SetupPlace;
  jobs: Job[];
  expenses: Expense[];
  settings: AppSettings;
  onImport: () => void;
  /** LINE linked to this account (owner, 2026-12-04: LINE is for every account; ask everyone to connect it). */
  lineLinked?: boolean;
  /** Opens Settings › LINE, where one press connects it. */
  onConnectLine?: () => void;
}

/** Automated browsers see it only when they ask, so the rest of the suite keeps its fixed screens. */
const wanted = () => { try { return !navigator.webdriver || localStorage.getItem('krarok.setup') === '1'; } catch { return !navigator.webdriver; } };

function Ring({ done, total, size }: { done: number; total: number; size: number }) {
  const radius = 15, around = 2 * Math.PI * radius;
  return (
    <svg className="setup-ring" viewBox="0 0 36 36" width={size} height={size} aria-hidden="true" focusable="false">
      <circle className="setup-ring-track" cx="18" cy="18" r={radius} />
      {done > 0 && <circle className="setup-ring-done" cx="18" cy="18" r={radius} strokeDasharray={`${(around * done) / total} ${around}`} transform="rotate(-90 18 18)" />}
      <text x="18" y="18" dy="0.36em" textAnchor="middle">{done}/{total}</text>
    </svg>
  );
}

/**
 * ตั้งค่าให้ครบ (owner, 2026-12-02: "ทำเป็นขั้นตอนวงกลม…ไว้ในมุมไหนมุมหนึ่ง ให้ทุกคนทำให้ทุกคนเชื่อม"): a small progress wheel in a
 * corner of every page until each step is done. A press lists the steps: LINE, the bookkeeping
 * sheet (a Google Sheet made for them, which then fills itself, or an Excel file to download), and records they already
 * keep. Gone by itself when all are done. Notifications on this device left the wheel (owner, 2026-12-04: "เอาการแจ้งเตือน
 * อันนี้ออก ... ไม่ต้องการแล้ว"): LINE brings the reminders; Settings › การแจ้งเตือน still turns them on.
 */
export default function SetupWheel(props: SetupWheelProps) {
  return wanted() ? <Wheel {...props} /> : null;
}

function Wheel({ account, place, jobs, expenses, settings, onImport, lineLinked, onConnectLine }: SetupWheelProps) {
  const labs = useLabs(account);
  const labsLoaded = useLabsLoaded(account);
  const sheetsOpen = labOn(labs, 'sheets') && labOn(labs, 'templates');
  const [google, setGoogle] = React.useState<GoogleStatus | null>(null);
  const brought = useSetupFlag(account, 'records');
  const excel = useSetupFlag(account, 'excel');
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!sheetsOpen) return;
    let live = true;
    // Unreadable: the sheet step offers the Excel file alone.
    googleApi.status(account).then(status => { if (live) setGoogle(status); }).catch(() => { if (live) setGoogle({ configured: false, connected: false }); });
    return () => { live = false; };
  }, [account, sheetsOpen]);
  const close = React.useCallback(() => { setOpen(false); trigger.current?.focus(); }, []);

  const sheetCounts = labOn(labs, 'templates');
  const lineCounts = Boolean(onConnectLine);
  const steps = [
    ...(lineCounts ? [Boolean(lineLinked)] : []),
    ...(sheetCounts ? [Boolean(google?.file) || excel] : []),
    brought || jobs.length >= RECORDS_DONE_AT,
  ];
  const done = steps.filter(Boolean).length, total = steps.length;
  // Wait for every answer, so the wheel arrives once with the right figure.
  if (!labsLoaded || (sheetsOpen && !google)) return null;
  if (done === total && !open) return null;
  const left = total - done;
  return (
    <>
      <button ref={trigger} type="button" className={`setup-trigger is-${place}`} data-testid="setup-wheel" aria-haspopup="dialog" aria-expanded={open}
        aria-label={tr("ตั้งค่าให้ครบ ทำแล้ว {0} จาก {1} ขั้นตอน", done, total)} title={tr("ตั้งค่าให้ครบ")} onClick={() => setOpen(true)}>
        <Ring done={done} total={total} size={place === 'sidebar' ? 36 : 32} />
        {place === 'sidebar' && (
          <span className="setup-trigger-text">
            <b>{tr("ตั้งค่าให้ครบ")}</b>
            <small>{left ? tr("เหลือ {0} ขั้นตอน", left) : tr("ครบแล้ว")}</small>
          </span>
        )}
      </button>
      {open && createPortal(
        <Steps anchor={trigger.current} place={place} done={done} total={total} onClose={close}>
          {lineCounts && <LineStep linked={Boolean(lineLinked)} onConnect={() => { close(); onConnectLine?.(); }} />}
          {sheetCounts && <SheetStep account={account} google={sheetsOpen ? google : null} excel={excel} jobs={jobs} expenses={expenses} settings={settings} />}
          <RecordsStep account={account} google={sheetsOpen ? google : null} finished={brought || jobs.length >= RECORDS_DONE_AT}
            onImport={() => { close(); onImport(); }} />
        </Steps>, document.body)}
    </>
  );
}

/** The list: beside the wheel on computers and iPads, a sheet from the bottom on phones. */
function Steps({ anchor, place, done, total, onClose, children }: { anchor: HTMLElement | null; place: SetupPlace; done: number; total: number; onClose: () => void; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const closing = React.useRef(onClose);
  closing.current = onClose;
  React.useEffect(() => {
    box.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') closing.current(); };
    const resize = () => closing.current();
    document.addEventListener('keydown', key);
    if (place !== 'phone') window.addEventListener('resize', resize);
    return () => { document.removeEventListener('keydown', key); window.removeEventListener('resize', resize); };
  }, [place]);
  const rect = anchor?.getBoundingClientRect();
  // Beside the sidebar the list ends level with the wheel, but never starts above the screen.
  React.useLayoutEffect(() => {
    const panel = box.current;
    if (place !== 'sidebar' || !panel || !anchor) return;
    const level = window.innerHeight - anchor.getBoundingClientRect().bottom;
    panel.style.bottom = `${Math.max(12, Math.min(level, window.innerHeight - panel.offsetHeight - 12))}px`;
  });
  const position: React.CSSProperties = place === 'phone' || !rect ? {}
    : place === 'sidebar' ? { left: rect.right + 14 }
    : { right: Math.max(12, window.innerWidth - rect.right), top: rect.bottom + 8 };
  return (
    <div className={`setup-scrim is-${place}`} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={box} className="setup-panel" style={position} role="dialog" aria-modal="true" aria-label={tr("ตั้งค่าให้ครบ")} tabIndex={-1} data-testid="setup-panel">
        <div className="setup-panel-head">
          <Ring done={done} total={total} size={44} />
          <span>
            <h2>{tr("ตั้งค่าให้ครบ")}</h2>
            <p>{done === total ? tr("ครบทุกขั้นตอนแล้ว") : tr("ทำแล้ว {0} จาก {1} ขั้นตอน", done, total)}</p>
          </span>
          <button type="button" className="setup-close" onClick={onClose} aria-label={tr("ปิด")}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        <ol className="setup-steps">{children}</ol>
      </div>
    </div>
  );
}

function Step({ id, icon, title, text, finished, children }: { id: string; icon: React.ReactNode; title: string; text: React.ReactNode; finished: string | null; children?: React.ReactNode }) {
  return (
    <li className={`setup-step${finished ? ' is-done' : ''}`} data-testid={id}>
      <span className="setup-step-icon" aria-hidden="true">{finished ? <span className="setup-check"><Check className="h-4 w-4" /></span> : icon}</span>
      <div className="setup-step-body">
        <h3>{title}</h3>
        <p>{finished ?? text}</p>
        {!finished && children}
      </div>
    </li>
  );
}

/** LINE first (owner, 2026-12-04: "ไลน์ก็คือทุกคนสามารถเชื่อมได้ ... อยากให้เขาเชื่อมต่อ LINE"): free for every account. */
function LineStep({ linked, onConnect }: { linked: boolean; onConnect: () => void }) {
  return (
    <Step id="setup-line" icon={<LineLogo size={32} />} title={tr("เชื่อม LINE")}
      text={tr("จดงาน ส่งสลิป และรับแจ้งเตือนในแชท LINE ใช้ได้ทุกบัญชี")} finished={linked ? tr("เชื่อมแล้ว") : null}>
      <div className="setup-actions"><button type="button" className={uiPrimaryButton} onClick={onConnect} data-testid="setup-line-connect">{tr("เชื่อม LINE")}</button></div>
    </Step>
  );
}

function SheetStep({ account, google, excel, jobs, expenses, settings }: { account: string; google: GoogleStatus | null; excel: boolean; jobs: Job[]; expenses: Expense[]; settings: AppSettings }) {
  const [busy, setBusy] = React.useState<'google' | 'excel' | null>(null);
  const [error, setError] = React.useState('');
  const canGoogle = Boolean(google?.configured);
  const makeSheet = async () => {
    setBusy('google'); setError('');
    fromWeb.set();
    // Already allowed: straight to the page that makes it. Otherwise Google asks once, then it is made.
    if (google?.connected) { window.location.assign('/connect-sheets?new=1&google=connected'); return; }
    try { window.location.assign(await googleApi.start(account, 'connect_new')); }
    catch (failure) { setError((failure as Error).message); setBusy(null); }
  };
  const download = async () => {
    setBusy('excel'); setError('');
    try {
      const { downloadMyWorkbook } = await import('../labs/myWorkbook');
      downloadMyWorkbook(jobs, expenses, settings);
      markSetup(account, 'excel');
    } catch { setError(tr("สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง")); }
    finally { setBusy(null); }
  };
  return (
    <Step id="setup-sheet" icon={<span className="setup-logo"><PartnerLogo kind={canGoogle ? 'sheets' : 'excel'} size={22} /></span>} title={tr("ชีตบัญชีของคุณ")}
      text={canGoogle ? tr("ระบบสร้าง Google Sheet ให้ และเพิ่มรายการเองทุกครั้งที่บันทึกในแอป")
        : tr("ดาวน์โหลดไฟล์ Excel ที่ใส่รายการของปีนี้ให้แล้ว ไฟล์ไม่อัปเดตเอง")}
      finished={google?.file ? tr("เชื่อม Google Sheet แล้ว") : excel ? tr("ดาวน์โหลด Excel แล้ว") : null}>
      <div className="setup-actions">
        {canGoogle && <button type="button" className={uiPrimaryButton} disabled={busy !== null} onClick={() => void makeSheet()}><PartnerLogo kind="sheets" size={16} className="setup-on-button" />{busy === 'google' ? tr("กำลังเปิด…") : tr("สร้าง Google Sheet")}</button>}
        {/* Google Sheet only (owner, 2026-12-04: "ให้แค่สร้าง Google Sheet ก็พอแต่ปุ่ม Download Excel เอาออก"); the Excel file
            stays only where Google cannot be used at all, so the step never has no button. */}
        {!canGoogle && <button type="button" className={uiPrimaryButton} disabled={busy !== null} onClick={() => void download()}><PartnerLogo kind="excel" size={16} className="setup-on-button" />{tr("ดาวน์โหลด Excel")}</button>}
      </div>
      {error && <p role="alert" className="push-note is-red">{error}</p>}
    </Step>
  );
}

function RecordsStep({ account, google, finished, onImport }: { account: string; google: GoogleStatus | null; finished: boolean; onImport: () => void }) {
  return (
    <Step id="setup-records" title={tr("ข้อมูลเดิมของคุณ")} text={tr("ข้อมูลอยู่โปรแกรมไหนก็ได้ Export ออกมาเป็นไฟล์แล้วนำเข้าได้เลย หรือใช้ Google Sheet เดิม ไม่ต้องกรอกใหม่")} finished={finished ? tr("เรียบร้อยแล้ว") : null}
      icon={<span className="setup-logo"><PartnerLogo kind="excel" size={22} /></span>}>
      <div className="setup-actions">
        <button type="button" className={uiSecondaryButton} onClick={onImport}>{tr("นำเข้าไฟล์")}</button>
        {google?.configured && !google.file && <button type="button" className={uiSecondaryButton} onClick={() => { fromWeb.set(); window.location.assign('/connect-sheets'); }}>{tr("ใช้ Google Sheet เดิม")}</button>}
      </div>
      <button type="button" className="setup-skip" onClick={() => markSetup(account, 'records')}>{tr("ไม่มีข้อมูลเดิม")}</button>
    </Step>
  );
}
