import { tr } from '../../i18n/tr';
import { Note, RowText, rowShell } from './SettingsParts';
import { uiSurface } from '../../components/ui/uiStyles';

// Settings › Google Sheets และ Excel. Tidied on 2026-12-05 (owner: "ทำให้มันเป็นระเบียบดีๆ ... ตัดสิ่งที่มันไม่จำเป็นออก"): the
// three things a person does here, each with one button. The old ฟีเจอร์ทดลอง list (switches, "กำลังสร้าง") is gone; a
// feature not released stays off for everyone (shared/labs.ts).

export type SheetTool = 'sheets' | 'excel' | 'templates';

const TOOLS: { id: SheetTool; title: string; desc: string; action: string }[] = [
  { id: 'sheets', title: 'Google Sheets', desc: 'เลือกไฟล์บัญชีจาก Google Drive ให้เลขากระรอกอ่านและบันทึกลงชีตเมื่อคุณยืนยัน', action: 'เชื่อม' },
  { id: 'excel', title: 'ไฟล์ Excel', desc: 'เลือกไฟล์จากเครื่องให้เลขากระรอกอ่าน ไฟล์อ่านในเครื่องของคุณ ไม่ส่งขึ้นเซิร์ฟเวอร์', action: 'เลือกไฟล์' },
  { id: 'templates', title: 'สร้างชีตใหม่', desc: 'ตอบคำถามสั้น ๆ แล้วได้ชีตบัญชีที่ตรงกับธุรกิจของคุณ', action: 'สร้าง' },
];

export function LabsSettings({ onOpen }: { onOpen: (id: SheetTool) => void }) {
  return (
    <>
      <div className={`${uiSurface} divide-y divide-brand-border overflow-hidden`} data-testid="tools-list">
        {TOOLS.map(tool => (
          <div key={tool.id} className={rowShell} data-testid={`tool-${tool.id}`}>
            <RowText title={tr(tool.title)} desc={tr(tool.desc)} />
            <button type="button" onClick={() => onOpen(tool.id)} data-testid={`lab-open-${tool.id}`}
              className="shrink-0 whitespace-nowrap rounded-full border border-brand-border bg-brand-white px-3.5 py-1.5 text-[13px] font-semibold leading-[1.5] text-brand-text hover:bg-brand-faint">{tr(tool.action)}</button>
          </div>
        ))}
      </div>
      <Note>{tr("เมื่อเชื่อมชีตแล้ว หน้างานและหน้ารายจ่ายแสดงรายการจากชีตของคุณ แก้ในชีตหรือในแอป อีกฝั่งอัปเดตตาม")}</Note>
    </>
  );
}
