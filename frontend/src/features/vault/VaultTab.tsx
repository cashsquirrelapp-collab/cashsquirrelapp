import { PLAN_LIMITS, spaceLabel } from '../../../../shared/plans';
import React from 'react';
import { Check, ChevronRight, Download, ExternalLink, FileCheck2, FileSignature, Folder, FolderOpen, MoreHorizontal, Pencil, Plus, ReceiptText, Search, Trash2, Upload, X } from 'lucide-react';
import { MobilePageHero } from '../mobile/MobilePageHero';
import { MobileSheet } from '../mobile/MobileHome';
import { KsIcon } from '../mobile/icons';
import '../invoices/docPhone.css';
import type { Expense, Job } from '../../../../shared/types';
import { VAULT_FREE_FILES, VAULT_KIND_LABEL, formatFileSize, type VaultFile, type VaultKind } from '../../../../shared/vault';
import { safeFormatThaiDate } from '../../utils';
import { Drawer } from '../../components/ui/Drawer';
import { RowMenu } from '../../components/ui/RowMenu';
import { vaultFileUrl } from '../../services/vault';
import { FileThumb, useVault } from './VaultProvider';
import { downloadVaultZip } from './zip';
import { useMultiSelect } from '../../hooks/useMultiSelect';

import { tr, T } from '../../i18n/tr';

const vaultSpaceUsed = (vault: { files: { sizeBytes: number }[] }) => vault.files.reduce((sum, file) => sum + (Number(file.sizeBytes) || 0), 0);
import { currentLanguage } from '../../i18n/currentLanguage';
// เอกสาร › คลังเอกสาร: every kept file (50 ทวิ, contracts / POs, expense slips, others), searchable
// and filtered by type and year, each linked to the job (or, for slips, the expense) it belongs to.

type Filter = 'all' | VaultKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: T("ทุกประเภท") },
  { key: 'wht50', label: T("ไฟล์ 50 ทวิ") },
  { key: 'contract', label: T("สัญญา / PO") },
  { key: 'expense', label: T("สลิปรายจ่าย") },
  { key: 'other', label: T("อื่น ๆ") },
];
const thaiYear = (iso: string) => Number(iso.slice(0, 4)) + 543;

export function VaultTab({ jobs, expenses, phone }: {
  jobs: Job[];
  expenses: Expense[];
  /** Phones: this page's own header and the way to 50 ทวิ (VaultPage). */
  phone?: { onBack?: () => void; onOpenWht50: () => void };
}) {
  const vault = useVault();
  const [filter, setFilter] = React.useState<Filter>('all');
  const [query, setQuery] = React.useState('');
  const [year, setYear] = React.useState<number | 'all'>('all');
  const [openId, setOpenId] = React.useState<string | null>(null);

  const years = React.useMemo(() => [...new Set([new Date().getFullYear() + 543, ...vault.files.map(f => thaiYear(f.createdAt))])].sort((a, b) => b - a), [vault.files]);
  const q = query.trim().toLowerCase();
  const shown = vault.files.filter(file =>
    (filter === 'all' || file.kind === filter) &&
    (year === 'all' || thaiYear(file.createdAt) === year) &&
    (!q || [file.fileName, file.jobName, file.client].some(v => v?.toLowerCase().includes(q))));
  const count = (key: Filter) => (key === 'all' ? vault.files.length : vault.files.filter(f => f.kind === key).length);
  const opened = vault.files.find(f => f.id === openId) || null;
  // Choosing several to delete at once (owner, 2026-12-05: "ทำหน้าคลังเอกสารให้เลือกลบหลายไฟล์ได้ด้วย").
  const sel = useMultiSelect();
  const chosen = sel.among(shown.map(file => file.id));
  const deleteChosen = () => vault.removeMany(vault.files.filter(file => chosen.ids.includes(file.id)), sel.stop);
  const [zipping, setZipping] = React.useState(false);
  const [toolsOpen, setToolsOpen] = React.useState(false);
  // Drop files anywhere on the page: the upload dialog opens with them already picked.
  const [pageDragging, setPageDragging] = React.useState(false);
  const pageDepth = React.useRef(0);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');
  const pageDrop = {
    onDragEnter: (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); pageDepth.current += 1; setPageDragging(true); },
    onDragOver: (e: React.DragEvent) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } },
    onDragLeave: () => { pageDepth.current = Math.max(0, pageDepth.current - 1); if (!pageDepth.current) setPageDragging(false); },
    onDrop: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); pageDepth.current = 0; setPageDragging(false);
      const dropped = Array.from(e.dataTransfer.files);
      if (dropped.length) vault.openUpload({ kind: filter === 'all' ? 'wht50' : filter, files: dropped });
    },
  };
  // Everything currently listed (type + year + search) as one ZIP, e.g. all of this year's 50 ทวิ.
  const downloadShown = async () => {
    if (!shown.length) return;
    setZipping(true);
    const kindName = filter === 'all' ? tr("เอกสาร") : filter === 'wht50' ? tr("ใบ50ทวิ") : filter === 'contract' ? tr("สัญญา-PO") : filter === 'expense' ? tr("สลิปรายจ่าย") : tr("อื่นๆ");
    try { await downloadVaultZip(shown, `${kindName}${year === 'all' ? '' : `-${currentLanguage === 'en' ? year - 543 : year}`}.zip`, expenses); }
    catch (err) { window.alert((err as Error).message); }
    finally { setZipping(false); }
  };

  if (!vault.available) {
    return (
      <div className="flex flex-col items-center px-6 py-16 text-center">
        <FolderOpen className="mb-3 h-10 w-10 text-brand-border" />
        <p className="text-[15px] font-medium text-brand-text">{tr("คลังเอกสารใช้ได้กับบัญชีจริง")}</p>
        <p className="mt-1 max-w-sm text-[13px] text-brand-muted">{tr("เก็บใบ 50 ทวิ สัญญา และ PO ไว้กับงาน ออกจากโหมดทดลองแล้วเข้าสู่ระบบเพื่อใช้งาน")}</p>
      </div>
    );
  }

  // Phones (owner, 2026-11-03, the preview's คลังเอกสาร): the header, one add button, search, the four kinds as tiles
  // that filter the list, the files as one grouped list; the year and the ZIP download sit behind ⋯.
  if (phone) {
    const kinds: { key: VaultKind; label: string; icon: React.ReactNode; tile: string }[] = [
      { key: 'wht50', label: tr("ใบ 50 ทวิ"), icon: <FileCheck2 size={17} />, tile: 'is-quotation' },
      { key: 'contract', label: tr("สัญญา / PO"), icon: <FileSignature size={17} />, tile: 'is-taxInvoice' },
      { key: 'expense', label: tr("สลิปรายจ่าย"), icon: <ReceiptText size={17} />, tile: 'is-receipt' },
      { key: 'other', label: tr("อื่น ๆ"), icon: <Folder size={17} />, tile: 'is-neutral' },
    ];
    const hero = (
      <MobilePageHero title={tr("คลังเอกสาร")} onBack={phone.onBack}
        sub={vault.files.length ? tr("{0} ไฟล์ · ใบ 50 ทวิ สัญญา สลิป และหลักฐานของงาน", vault.files.length) : tr("ใบ 50 ทวิ สัญญา PO สลิป และเอกสารอื่นที่อัปโหลดไว้")}
        actions={vault.available ? <button type="button" className={`ksm-toolbtn${year !== 'all' ? ' is-active' : ''}`} onClick={() => setToolsOpen(true)} aria-haspopup="dialog" aria-label={tr("เครื่องมือคลังเอกสาร")}><MoreHorizontal size={19} />{year !== 'all' && <i aria-hidden="true" />}</button> : undefined} />
    );
    if (!vault.available) {
      return (
        <div className="page-content ksm ksm-screen dp">
          {hero}
          <div className="dp-empty"><FolderOpen size={34} aria-hidden="true" /><h3>{tr("คลังเอกสารใช้ได้กับบัญชีจริง")}</h3><p>{tr("เก็บใบ 50 ทวิ สัญญา และ PO ไว้กับงาน ออกจากโหมดทดลองแล้วเข้าสู่ระบบเพื่อใช้งาน")}</p></div>
        </div>
      );
    }
    return (
      <div className="page-content ksm ksm-screen dp" data-testid="vault-page">
        {hero}
        {vault.fileLimit !== null && (
          <p className="dp-quota" data-testid="vault-free-usage">
            <span>{tr("ใช้พื้นที่ไป {0} จาก {1}", spaceLabel(vaultSpaceUsed(vault)), spaceLabel(vault.fileLimit))}</span>
            {vault.offerSpace && <button type="button" onClick={vault.upgrade}>{vault.plusPlan ? tr("Pro เก็บได้ {0}", spaceLabel(PLAN_LIMITS.pro.vaultBytes)) : tr("ซื้อขาดเก็บได้ {0}", spaceLabel(PLAN_LIMITS.plus.vaultBytes))}</button>}
          </p>
        )}
        <button type="button" className="dp-primary dp-block" onClick={() => vault.openUpload({ kind: filter === 'all' ? 'wht50' : filter })}>
          <Upload size={18} aria-hidden="true" />{tr("เพิ่มไฟล์")}</button>
        {sel.active ? (
          <div className="dp-select-bar" role="toolbar" aria-label={tr("เลือกไฟล์")}>
            <button type="button" className="dp-select-close" onClick={sel.stop} aria-label={tr("เลิกเลือก")}><X size={18} strokeWidth={2.4} /></button>
            <b aria-live="polite">{chosen.count ? tr("เลือกแล้ว {0} ไฟล์", chosen.count) : tr("แตะไฟล์เพื่อเลือก")}</b>
            <button type="button" className="dp-select-all" onClick={chosen.all}>{chosen.allPicked ? tr("ไม่เลือกเลย") : tr("เลือกทั้งหมด")}</button>
            <button type="button" className="dp-select-delete" disabled={!chosen.count} onClick={deleteChosen} aria-label={tr("ลบ")}><Trash2 size={16} aria-hidden="true" /><span aria-hidden="true">{tr("ลบ")}</span></button>
          </div>
        ) : (
          <div className="dp-search-row">
            <div className="ksm-search dp-search">
              <KsIcon name="search" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("ค้นหาชื่อไฟล์ งาน หรือลูกค้า")} aria-label={tr("ค้นหาเอกสาร")} enterKeyHint="search" />
            </div>
            {shown.length > 0 && vault.ready && <button type="button" className="dp-select-start" onClick={() => sel.start()}>{tr("เลือก")}</button>}
          </div>
        )}
        <div className="dp-folders" role="group" aria-label={tr("ประเภทไฟล์ที่จัดเก็บ")}>
          {kinds.map(kind => (
            <button key={kind.key} type="button" className="dp-card dp-folder" aria-pressed={filter === kind.key} onClick={() => setFilter(filter === kind.key ? 'all' : kind.key)}>
              <span className="dp-folder-top"><span className={`dp-tile is-small ${kind.tile}`} aria-hidden="true">{kind.icon}</span><b className="dp-money">{count(kind.key)}</b></span>
              <span className="dp-folder-name">{kind.label}</span>
            </button>
          ))}
        </div>
        {vault.error ? (
          <div role="alert" className="dp-status"><span className="is-error">{tr("โหลดคลังเอกสารไม่สำเร็จ: {0}", vault.error)}</span><button type="button" onClick={vault.refresh}>{tr("ลองอีกครั้ง")}</button></div>
        ) : !vault.ready ? (
          <div className="dp-card dp-skeleton" aria-busy="true">{[0, 1, 2].map(i => <span key={i} />)}</div>
        ) : shown.length === 0 ? (
          <div className="dp-empty">
            <FolderOpen size={34} aria-hidden="true" />
            <h3>{vault.files.length ? tr("ไม่พบไฟล์ที่ตรงกับตัวกรอง") : tr("ยังไม่มีเอกสารในคลัง")}</h3>
            <p>{vault.files.length ? tr("ลองเปลี่ยนคำค้นหา ประเภท หรือปี") : tr("แนบใบ 50 ทวิ สัญญา PO หรือสลิปรายจ่าย หาเจอได้ทันทีตอนยื่นภาษี")}</p>
          </div>
        ) : (
          <section aria-label={tr("ไฟล์ในคลัง")}>
            <div className="dp-group-head dp-files-head"><span>{filter === 'all' ? tr("ล่าสุด") : VAULT_KIND_LABEL[filter]}</span><span>{tr("{0} ไฟล์", shown.length)}</span></div>
            <ul className="dp-card">
              {shown.map(file => (
                <li key={file.id}>
                  <button type="button" className={`dp-row dp-filerow${sel.picked.has(file.id) ? ' is-picked' : ''}`} {...sel.row(file.id, () => setOpenId(file.id))}
                    aria-pressed={sel.active ? sel.picked.has(file.id) : undefined}
                    aria-label={sel.active ? tr("เลือก {0}", file.fileName) : tr("เปิด {0}", file.fileName)}>
                    <FileThumb file={file} className="dp-filethumb" />
                    <span className="dp-row-text">
                      <b className="dp-ellipsis">{file.fileName}</b>
                      <span className="dp-ellipsis">{[VAULT_KIND_LABEL[file.kind], file.jobName || file.client].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="dp-muted dp-filedate">{safeFormatThaiDate(file.createdAt.slice(0, 10), { day: 'numeric', month: 'short' })}</span>
                    {sel.active && <span className={`dp-pick${sel.picked.has(file.id) ? ' is-on' : ''}`} aria-hidden="true">{sel.picked.has(file.id) && <Check size={14} strokeWidth={3} />}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {toolsOpen && (
          <MobileSheet title={tr("เครื่องมือคลังเอกสาร")} onClose={() => setToolsOpen(false)}>
            <p className="dp-label">{tr("ปีที่อัปโหลด")}</p>
            <div className="dp-card" role="radiogroup" aria-label={tr("ปีที่อัปโหลด")}>
              {(['all', ...years] as const).map(option => (
                <button key={option} type="button" role="radio" aria-checked={year === option} className={`dp-row${year === option ? ' is-selected' : ''}`} onClick={() => setYear(option)}>
                  <span className="dp-row-text"><b>{option === 'all' ? tr("ทุกปีที่อัปโหลด") : tr("อัปโหลดปี {0}", currentLanguage === 'en' ? option - 543 : option)}</b></span>
                  {year === option && <KsIcon name="check" size={18} />}
                </button>
              ))}
            </div>
            <div className="dp-card dp-sheet-list">
              <button type="button" className="dp-row" disabled={!shown.length || zipping} onClick={() => { setToolsOpen(false); void downloadShown(); }}>
                <span className="dp-tile is-neutral" aria-hidden="true"><Download size={18} /></span>
                <span className="dp-row-text"><b>{zipping ? tr("กำลังรวมไฟล์…") : tr("ดาวน์โหลดไฟล์ที่แสดง ({0})", shown.length)}</b><span>{tr("ไฟล์ ZIP เดียว แยกโฟลเดอร์ตามงาน")}</span></span>
              </button>
              <button type="button" className="dp-row" onClick={() => { setToolsOpen(false); phone.onOpenWht50(); }}>
                <span className="dp-tile is-quotation" aria-hidden="true"><FileCheck2 size={18} /></span>
                <span className="dp-row-text"><b>{tr("ติดตามใบ 50 ทวิ")}</b><span>{tr("งานที่ยังรอใบรับรองหัก ณ ที่จ่าย")}</span></span>
                <ChevronRight size={17} className="dp-chevron" aria-hidden="true" />
              </button>
            </div>
          </MobileSheet>
        )}
        <FileDrawer file={opened} jobs={jobs} expenses={expenses} onClose={() => setOpenId(null)} />
      </div>
    );
  }

  return (
    <div className="relative space-y-4" {...pageDrop} data-testid="vault-page">
      {pageDragging && (
        <div className="pointer-events-none fixed inset-0 z-[150] flex items-center justify-center bg-black/20 p-6 backdrop-blur-[1px]">
          <div className="flex w-full max-w-md flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-[#E65F2B] bg-brand-white px-8 py-12 text-center shadow-xl dark:bg-[#1F2024]">
            <Upload className="h-9 w-9 text-[#C24A16] dark:text-[#FF9A6B]" />
            <p className="text-[17px] font-semibold text-brand-text">{tr("วางไฟล์เพื่อเพิ่มเข้าคลัง")}</p>
            <p className="text-[13px] text-brand-muted">{tr("PDF, JPG, PNG, WEBP ไม่เกิน 10 MB ต่อไฟล์")}</p>
          </div>
        </div>
      )}
      <section className="flex flex-col gap-4 rounded-2xl border border-brand-border bg-brand-white p-4 dark:bg-[#1F2024] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-[16px] font-semibold text-brand-text">{tr("ไฟล์ที่จัดเก็บ")}</h2>
          <p className="mt-0.5 text-[13px] text-brand-muted">{vault.files.length ? tr("{0} ไฟล์ในคลัง · เลือกประเภทหรือปีที่อัปโหลดเพื่อค้นหา", vault.files.length) : tr("ใบ 50 ทวิ สัญญา PO สลิป และเอกสารอื่นที่อัปโหลดไว้")}</p>
          {/* The vault is counted by space (owner, 2026-12-03): Free 100 MB, Plus 1 GB, Pro 5 GB. */}
          {vault.fileLimit !== null && (
            <p className="mt-1 text-[12.5px] leading-[1.5] text-brand-muted" data-testid="vault-free-usage">
              {tr("ใช้พื้นที่ไป {0} จาก {1}", spaceLabel(vaultSpaceUsed(vault)), spaceLabel(vault.fileLimit))}
              {vault.offerSpace && <>{' · '}<button type="button" onClick={vault.upgrade} className="font-medium text-[#C24A16] hover:underline cursor-pointer dark:text-[#FF9A6B]">{vault.plusPlan ? tr("Pro เก็บได้ {0}", spaceLabel(PLAN_LIMITS.pro.vaultBytes)) : tr("ซื้อขาดเก็บได้ {0}", spaceLabel(PLAN_LIMITS.plus.vaultBytes))}</button></>}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <button type="button" onClick={() => void downloadShown()} disabled={!shown.length || zipping}
            title={tr("ดาวน์โหลดทุกไฟล์ที่แสดงอยู่เป็นไฟล์ ZIP เดียว แยกโฟลเดอร์ตามงาน")}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-brand-border bg-brand-white px-3.5 text-[13px] font-medium text-brand-text hover:bg-brand-faint disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer">
            <Download className="h-4 w-4" /><span className="hidden sm:inline">{zipping ? tr("กำลังรวมไฟล์…") : tr("ดาวน์โหลดไฟล์ที่แสดง ({0})", shown.length)}</span><span className="sm:hidden">ZIP ({shown.length})</span>
          </button>
          <button type="button" onClick={() => vault.openUpload({ kind: filter === 'all' ? 'wht50' : filter })}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E65F2B] px-4 text-[13px] font-semibold text-white hover:bg-[#D35221] cursor-pointer">
            <Plus className="h-4 w-4" />{tr("เพิ่มเอกสาร")}</button>
        </div>
      </section>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist" aria-label={tr("ประเภทไฟล์ที่จัดเก็บ")}>
        {FILTERS.map(f => (
          <button key={f.key} type="button" role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors cursor-pointer ${filter === f.key ? 'bg-[#FFF1E8] text-[#C24A16] dark:bg-[#E65F2B]/15 dark:text-[#FF9A6B]' : 'text-brand-muted hover:bg-brand-faint hover:text-brand-text'}`}>
            {tr(f.label)}<span className="text-xs opacity-70">{tr("{0} ไฟล์", count(f.key))}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("ค้นหาชื่อไฟล์ งาน รายจ่าย หรือลูกค้า...")} aria-label={tr("ค้นหาเอกสาร")}
            className="h-10 w-full rounded-xl border border-brand-border bg-brand-white pl-9 pr-3 text-[13px] text-brand-text outline-none placeholder:text-brand-muted focus:border-[#E65F2B]" />
        </div>
        <select value={year} onChange={e => setYear(e.target.value === 'all' ? 'all' : Number(e.target.value))} aria-label={tr("ปีที่อัปโหลด")}
          className="h-10 rounded-xl border border-brand-border bg-brand-white px-3 text-[13px] text-brand-text outline-none focus:border-[#E65F2B] sm:w-36 cursor-pointer">
          <option value="all">{tr("ทุกปีที่อัปโหลด")}</option>
          {years.map(y => <option key={y} value={y}>{tr("อัปโหลดปี {0}", currentLanguage === 'en' ? y - 543 : y)}</option>)}
        </select>
      </div>

      {vault.error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-[#F5C2C2] bg-[#FDEEEE] px-4 py-4 text-[13px] text-[#B83434] dark:border-[#F19A9A]/20 dark:bg-[#F19A9A]/10 dark:text-[#F19A9A] sm:flex-row sm:items-center sm:justify-between">
          <span>{tr("โหลดคลังเอกสารไม่สำเร็จ: {0}", vault.error)}</span>
          <button type="button" onClick={vault.refresh} className="h-9 rounded-xl border border-current/25 px-3 font-semibold hover:bg-white/40 cursor-pointer">{tr("ลองอีกครั้ง")}</button>
        </div>
      ) : !vault.ready ? (
        <ul className="space-y-3" aria-busy="true">{[0, 1, 2].map(i => <li key={i} className="flex items-center gap-4 py-2"><span className="h-14 w-11 animate-pulse rounded-lg bg-brand-faint" /><span className="flex-1 space-y-2"><span className="block h-3 w-48 animate-pulse rounded bg-brand-faint" /><span className="block h-2.5 w-32 animate-pulse rounded bg-brand-faint" /></span></li>)}</ul>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-brand-border px-6 py-14 text-center">
          <FolderOpen className="mb-3 h-9 w-9 text-brand-border" />
          <p className="text-[14px] font-medium text-brand-text">{vault.files.length ? tr("ไม่พบไฟล์ที่ตรงกับตัวกรอง") : tr("ยังไม่มีเอกสารในคลัง")}</p>
          <p className="mt-1 text-[13px] text-brand-muted">{vault.files.length ? tr("ลองเปลี่ยนคำค้นหาหรือปี") : tr("แนบใบ 50 ทวิ สัญญา PO หรือสลิปรายจ่าย หาเจอได้ทันทีตอนยื่นภาษี")}</p>
          {!vault.files.length && (
            <button type="button" onClick={() => vault.openUpload({ kind: 'wht50' })} className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl border border-brand-border px-4 text-[13px] font-medium text-brand-text hover:bg-brand-faint cursor-pointer"><Plus className="h-4 w-4" />{tr("เพิ่มเอกสาร")}</button>
          )}
        </div>
      ) : (
        <section aria-label={tr("ไฟล์ในคลัง")}>
          {sel.active ? (
            <div className="mb-1 flex min-h-9 flex-wrap items-center justify-between gap-2" role="toolbar" aria-label={tr("เลือกไฟล์")}>
              <p className="text-[13px] font-semibold text-brand-text" aria-live="polite">{chosen.count ? tr("เลือกแล้ว {0} ไฟล์", chosen.count) : tr("คลิกไฟล์เพื่อเลือก")}</p>
              <div className="flex items-center gap-1">
                <button type="button" onClick={chosen.all} className="rounded-lg px-2 py-1 text-[13px] font-medium text-[#C24A16] hover:bg-[#FFF5EE] cursor-pointer dark:text-[#FF9A6B] dark:hover:bg-[#E65F2B]/10">{chosen.allPicked ? tr("ไม่เลือกเลย") : tr("เลือกทั้งหมด")}</button>
                <button type="button" onClick={sel.stop} className="rounded-lg px-2 py-1 text-[13px] font-medium text-brand-muted hover:bg-brand-faint cursor-pointer">{tr("ยกเลิก")}</button>
              </div>
            </div>
          ) : (
            <div className="mb-1 flex min-h-9 items-center justify-between gap-2">
              <p className="text-xs font-medium text-brand-muted">{tr("ล่าสุด")}</p>
              <button type="button" onClick={() => sel.start()} className="rounded-lg px-1.5 text-[13px] font-medium text-[#C24A16] hover:underline cursor-pointer dark:text-[#FF9A6B]">{tr("เลือก")}</button>
            </div>
          )}
          <ul className="divide-y divide-brand-border">
            {shown.map(file => (
              <li key={file.id} className={`flex items-center gap-2 rounded-xl ${sel.picked.has(file.id) ? 'bg-[#FFF1E8] dark:bg-[#E65F2B]/12' : ''}`}>
                <button type="button" {...sel.row(file.id, () => setOpenId(file.id))} aria-pressed={sel.active ? sel.picked.has(file.id) : undefined}
                  className="flex min-w-0 flex-1 select-none items-center gap-4 rounded-xl py-3.5 pr-2 text-left transition-colors hover:bg-brand-faint/60 cursor-pointer [-webkit-touch-callout:none]">
                  {sel.active && <span aria-hidden="true" className={`ml-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${sel.picked.has(file.id) ? 'border-[#E65F2B] bg-[#E65F2B] text-white' : 'border-brand-border'}`}>{sel.picked.has(file.id) && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>}
                  <FileThumb file={file} className="h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-brand-border" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-brand-text">{file.fileName}</span>
                    <span className="mt-0.5 block text-xs font-medium text-[#C24A16] dark:text-[#FF9A6B]">{VAULT_KIND_LABEL[file.kind]}</span>
                    {(file.jobName || file.client) && <span className="block truncate text-xs text-brand-muted">{[file.jobName, file.client].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <span className="hidden shrink-0 text-xs text-brand-muted sm:block">{safeFormatThaiDate(file.createdAt.slice(0, 10))}</span>
                </button>
                {!sel.active && <RowMenu label={tr("ตัวเลือกของ {0}", file.fileName)} items={[
                  { label: tr("เปิดดู"), icon: ExternalLink, run: () => window.open(vaultFileUrl(file.id), '_blank', 'noopener') },
                  { label: tr("ดาวน์โหลด"), icon: Download, run: () => { window.location.href = vaultFileUrl(file.id, true); } },
                  { label: tr("แก้ไขข้อมูล"), icon: Pencil, run: () => setOpenId(file.id) },
                  { label: tr("ลบไฟล์"), icon: Trash2, danger: true, run: () => vault.remove(file) },
                ]} />}
              </li>
            ))}
          </ul>
          {sel.active && (
            <div className="sticky bottom-3 z-10 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-brand-border bg-brand-white px-4 py-3 shadow-lg dark:bg-[#1F2024]">
              <p className="text-xs text-brand-muted">{tr("กดค้างหรือคลิกเพื่อเลือกหลายไฟล์")}</p>
              <button type="button" disabled={!chosen.count} onClick={deleteChosen}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#D93B30] px-3.5 text-[13px] font-semibold text-white hover:bg-[#C2332A] disabled:cursor-default disabled:opacity-40 cursor-pointer">
                <Trash2 className="h-4 w-4" />{chosen.count ? tr("ลบ {0} ไฟล์", chosen.count) : tr("ลบ")}</button>
            </div>
          )}
        </section>
      )}

      <FileDrawer file={opened} jobs={jobs} expenses={expenses} onClose={() => setOpenId(null)} />
    </div>
  );
}

function FileDrawer({ file, jobs, expenses, onClose }: { file: VaultFile | null; jobs: Job[]; expenses: Expense[]; onClose: () => void }) {
  const vault = useVault();
  const [kind, setKind] = React.useState<VaultKind>('other');
  const [jobId, setJobId] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');
  React.useEffect(() => { if (file) { setKind(file.kind); setJobId(file.jobId || ''); setError(''); } }, [file]);
  const changed = file && (kind !== file.kind || jobId !== (file.jobId || ''));
  // Slips link to an expense, everything else to a job; switching between them clears the link.
  const forExpense = kind === 'expense';
  const pickKind = (next: VaultKind) => { if ((next === 'expense') !== forExpense) setJobId(''); setKind(next); };
  const sameSide = file ? (file.kind === 'expense') === forExpense : false;
  const save = async () => {
    if (!file) return;
    const job = forExpense ? null : jobs.find(j => j.id === jobId);
    const expense = forExpense ? expenses.find(e => e.id === jobId) : null;
    setSaving(true); setError('');
    // A link to a job or expense that no longer exists is kept as it was unless the user picks another one.
    const keepOld = !job && !expense && jobId !== '' && jobId === file.jobId && sameSide;
    const link = keepOld ? { jobId: file.jobId, jobName: file.jobName, client: file.client }
      : job ? { jobId: job.id, jobName: job.name, client: job.client || null }
      : expense ? { jobId: expense.id, jobName: expense.name, client: null }
      : { jobId: null, jobName: null, client: null };
    try { await vault.update(file, { kind, ...link }); }
    catch (err) { setError((err as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <Drawer open={Boolean(file)} title={file ? VAULT_KIND_LABEL[file.kind] : ''} onClose={onClose} width={460}
      footer={file ? (
        <div className="flex gap-2">
          <a href={vaultFileUrl(file.id)} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E65F2B] text-[14px] font-semibold text-white hover:bg-[#D35221]"><ExternalLink className="h-4 w-4" />{tr("เปิดดู")}</a>
          <a href={vaultFileUrl(file.id, true)} className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-brand-border text-[14px] font-medium text-brand-text hover:bg-brand-faint"><Download className="h-4 w-4" />{tr("ดาวน์โหลด")}</a>
          <button type="button" onClick={() => { vault.remove(file); }} aria-label={tr("ลบไฟล์")} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-brand-border text-[#C43A3A] hover:bg-[#FDEEEE] cursor-pointer dark:text-[#F19A9A] dark:hover:bg-[#F19A9A]/10"><Trash2 className="h-4 w-4" /></button>
        </div>
      ) : undefined}>
      {file && (
        <div className="space-y-5">
          <a href={vaultFileUrl(file.id)} target="_blank" rel="noopener noreferrer" className="mx-auto block aspect-[3/4] max-w-[260px] overflow-hidden rounded-xl border border-brand-border shadow-sm hover:opacity-95">
            <FileThumb file={file} className="h-full w-full" large />
          </a>
          <div className="text-center">
            <p className="break-all text-[14px] font-medium text-brand-text">{file.fileName}</p>
            <p className="text-xs text-brand-muted">{tr("{0} · เพิ่มเมื่อ {1}", formatFileSize(file.sizeBytes), safeFormatThaiDate(file.createdAt.slice(0, 10)))}</p>
          </div>
          <div className="space-y-3 border-t border-brand-border pt-4">
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-brand-text">{tr("ประเภท")}</span>
              <select value={kind} onChange={e => pickKind(e.target.value as VaultKind)} className="h-11 w-full rounded-[10px] border border-brand-border bg-brand-white px-3 text-[14px] text-brand-text outline-none focus:border-[#E65F2B] dark:bg-[#141518]">
                {(Object.keys(VAULT_KIND_LABEL) as VaultKind[]).map(k => <option key={k} value={k}>{VAULT_KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-brand-text">{forExpense ? tr("รายจ่าย") : tr("งาน")}</span>
              <select value={jobId} onChange={e => setJobId(e.target.value)} className="h-11 w-full rounded-[10px] border border-brand-border bg-brand-white px-3 text-[14px] text-brand-text outline-none focus:border-[#E65F2B] dark:bg-[#141518]">
                <option value="">{forExpense ? tr("ไม่ผูกกับรายจ่าย") : tr("ไม่ผูกกับงาน")}</option>
                {sameSide && file.jobId && !(forExpense ? expenses : jobs).some(item => item.id === file.jobId) && <option value={file.jobId}>{file.jobName || (forExpense ? tr("รายจ่ายเดิม") : tr("งานเดิม"))}</option>}
                {forExpense
                  ? [...expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(e => <option key={e.id} value={e.id}>{e.name} · {safeFormatThaiDate(e.date, { day: 'numeric', month: 'short', year: '2-digit' })}</option>)
                  : jobs.map(j => <option key={j.id} value={j.id}>{j.name}{j.client ? ` · ${j.client}` : ''}</option>)}
              </select>
            </label>
            {error && <p className="text-xs text-[#C43A3A] dark:text-[#F19A9A]">{error}</p>}
            {changed && (
              <button type="button" onClick={() => void save()} disabled={saving} className="h-10 w-full rounded-xl border border-[#F3B08C] bg-[#FFF5EE] text-[13px] font-semibold text-[#C24A16] hover:bg-[#FFEBDD] disabled:opacity-50 cursor-pointer dark:bg-[#E65F2B]/10 dark:text-[#FF9A6B]">
                {saving ? tr("กำลังบันทึก…") : tr("บันทึกการเปลี่ยนแปลง")}
              </button>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
