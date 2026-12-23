import React, { useState } from 'react';
import { printWithMoney } from '../../moneyPrivacy';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import type { AppSettings, Expense, Job } from '../../../../shared/types';
import { taxExportRowsForYear } from '../../../../shared/tax';
import { formatCurrency, installmentLabel } from '../../utils';
import { TaxGuide } from './TaxGuide';
import { summaryRows, useTaxModel } from './taxModel';
import { requestTaxAsk } from './taxAsk';
import { tr } from '../../i18n/tr';

// The tax page (owner, 2026-12-03, from a tax helper they liked: "ทำหน้าตาให้มันคล้าย ๆ กัน แล้วก็ในสิ่งที่ไม่มีเพิ่มเข้าไป"):
// the year as a switch, a PDF and the files at the top, and one guide below (TaxGuide.tsx). The old step-by-step
// calculator with its own brackets is gone; its saved inputs (outside income, actual expenses, allowances) carry over.

interface TaxTabProps {
  jobs: Job[];
  expenses?: Expense[];
  settings: AppSettings;
  onUpdateSettings: (settings: AppSettings) => void;
  triggerAlert: (title: string, message: string, onConfirm?: () => void) => void;
  triggerConfirm: (title: string, message: string, onConfirm: () => void, onCancel?: () => void) => void;
  /** The account เลขา's chat belongs to (null: no chat), and the way to open the chat page. */
  assistantAccount?: string | null;
  onOpenAssistant?: () => void;
}

const YEARS = [2026, 2025, 2024];

export default function TaxTab({ jobs, expenses = [], settings, onUpdateSettings, triggerAlert, assistantAccount, onOpenAssistant }: TaxTabProps) {
  const [taxYear, setTaxYear] = useState<number>(() => (YEARS.includes(new Date().getFullYear()) ? new Date().getFullYear() : YEARS[0]));
  const [printing, setPrinting] = useState(false);
  const model = useTaxModel({ jobs, expenses, settings, taxYear });
  const ready = model.guide.status === 'ready';

  const download = (name: string, body: string, type: string) => {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const link = document.createElement('a');
    link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCSV = () => {
    const rows = [[tr("สรุปภาษีโดยประมาณ"), tr("ครึ่งปี (ภ.ง.ด.94)"), tr("ทั้งปี (ภ.ง.ด.90)")], ...summaryRows(model)];
    download(tr("ผู้ช่วยภาษี_{0}_รายงานสรุป.csv", taxYear), '﻿' + rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv;charset=utf-8;');
    triggerAlert(tr("ดาวน์โหลด CSV สำเร็จ"), tr("ไฟล์สรุปปีภาษี {0} อยู่ในโฟลเดอร์ดาวน์โหลดแล้ว ตัวเลขเป็นการประมาณการ ไม่ใช่คำปรึกษาทางภาษี", model.guide.be));
  };

  const handleExportExcel = async () => {
    // The spreadsheet writer is much larger than the page; download it only for export.
    let XLSX: typeof import('xlsx');
    try {
      XLSX = await import('xlsx');
    } catch {
      triggerAlert(tr("ดาวน์โหลด Excel ไม่สำเร็จ"), tr("โหลดเครื่องมือสร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง"));
      return;
    }
    const selected = taxExportRowsForYear(jobs, expenses, taxYear);
    const incomeHeaders = [tr("วันรับเงินจริง"), tr("ชื่อโปรเจกต์"), tr("ประเภทงาน"), tr("ลูกค้า"), tr("งวดรับเงิน"), tr("รายได้ก่อนหัก ณ ที่จ่าย (บาท)"), tr("หัก ณ ที่จ่าย (%)"), tr("จำนวนภาษีหัก ณ ที่จ่าย (บาท)"), tr("ยอดรับสุทธิ (บาท)")];
    const incomeRows = selected.incomeRows.map(row => [row.date, row.jobName, row.type || tr("ทั่วไป"), row.client || '-', installmentLabel(row.label), row.gross, row.whtRate, row.wht, row.received]);
    const expenseHeaders = [tr("ชื่อรายการ"), tr("หมวดหมู่"), tr("จำนวนเงิน (บาท)"), tr("วันที่"), tr("หมายเหตุ")];
    const expenseRows = selected.expenseRows.map(e => [e.name, tr(e.category), e.amount || 0, e.date || '-', e.note || '']);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[tr("สรุปภาษีโดยประมาณ"), tr("ครึ่งปี (ภ.ง.ด.94)"), tr("ทั้งปี (ภ.ง.ด.90)")], ...summaryRows(model)]), tr("สรุปภาษี"));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([incomeHeaders, ...incomeRows]), tr("รายรับ"));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([expenseHeaders, ...expenseRows]), tr("รายจ่าย"));
    XLSX.writeFile(wb, tr("บัญชีภาษี_{0}_Krarok.xlsx", taxYear));
    triggerAlert(tr("ดาวน์โหลด Excel สำเร็จ"), tr("ไฟล์สรุปปี {0} รวมเฉพาะรายรับที่รับจริงและรายจ่ายในปีที่เลือก กรุณาตรวจทานกับเอกสารก่อนใช้ยื่นภาษี", taxYear));
  };

  return (
    <div className="page-content space-y-6" id="tax-assistant-container">
      <PageHeader page="tax">
        <div className="tg-years" role="radiogroup" aria-label={tr("ปีภาษี")}>
          {YEARS.map(year => (
            <button key={year} type="button" role="radio" aria-checked={taxYear === year} className={taxYear === year ? 'is-on' : ''} onClick={() => setTaxYear(year)}>{year + 543}</button>
          ))}
        </div>
        <button type="button" onClick={() => setPrinting(true)} className={`${uiSecondaryButton} tg-dl`} disabled={!ready}><FileText className="w-4 h-4" /><span>{tr("ดาวน์โหลด PDF")}</span></button>
        <button type="button" onClick={handleDownloadCSV} className={`${uiSecondaryButton} tg-dl`} disabled={!ready}><Download className="w-4 h-4" /><span>{tr("ดาวน์โหลด CSV")}</span></button>
        <button type="button" onClick={handleExportExcel} className={`${uiPrimaryButton} tg-dl`}><FileSpreadsheet className="w-4 h-4" /><span>{tr("ดาวน์โหลด Excel (.xlsx)")}</span></button>
      </PageHeader>

      <TaxGuide model={model} settings={settings} taxYear={taxYear} onUpdateSettings={onUpdateSettings} onDownload={handleDownloadCSV}
        onAsk={assistantAccount && onOpenAssistant ? text => { requestTaxAsk(assistantAccount, text); onOpenAssistant(); } : undefined} />

      {printing && (
        <div className="tg-print-overlay" role="dialog" aria-modal="true" aria-labelledby="tg-print-title">
          <div className="tg-print print-area" data-testid="tax-print">
            <button type="button" className="tg-print-close print:hidden" onClick={() => setPrinting(false)} aria-label={tr("ปิด")}><X size={18} /></button>
            <h1 id="tg-print-title">{tr("สรุปภาษีโดยประมาณ ปีภาษี {0}", model.guide.be)}</h1>
            <p className="tg-print-sub">{tr("จัดทำจากข้อมูลในแอป Krarok วันที่ {0}", new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
            <table>
              <thead><tr><th>{tr("รายการ")}</th><th>{tr("ครึ่งปี (ภ.ง.ด.94)")}</th><th>{tr("ทั้งปี (ภ.ง.ด.90)")}</th></tr></thead>
              <tbody>{summaryRows(model).slice(1).map(([name, half, year]) => (
                <tr key={name}><td>{name}</td><td>{typeof half === 'number' ? formatCurrency(half) : half}</td><td>{typeof year === 'number' ? formatCurrency(year) : year}</td></tr>
              ))}</tbody>
            </table>
            <p className="tg-print-note">{tr("ตัวเลขทั้งหมดเป็นการประมาณการเบื้องต้น ไม่ใช่คำปรึกษาทางภาษี ตรวจกับเอกสารจริงหรือสำนักงานบัญชีก่อนยื่น ยื่นแบบได้ที่ efiling.rd.go.th")}</p>
            <div className="tg-print-actions print:hidden">
              <button type="button" className={uiSecondaryButton} onClick={() => setPrinting(false)}>{tr("ปิดหน้าต่าง")}</button>
              <button type="button" className={uiPrimaryButton} onClick={printWithMoney}><FileText className="w-4 h-4" /><span>{tr("บันทึกเป็น PDF")}</span></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
