import { CalendarDays, ChartNoAxesGantt, Columns3, List, Table2 } from 'lucide-react';
import { T } from '../../../i18n/tr';

/** ตารางงาน's four views and their pictures: the story's phone (Story.tsx) and the computer after it (BigBoard.tsx). */
export type View = 'board' | 'calendar' | 'table' | 'timeline';
export const VIEWS: { id: View; name: string; phoneName?: string; icon: typeof List; line: string; pc: string; phone: string }[] = [
  { id: 'board', name: T('คัมบัง'), icon: Columns3, line: T('กระดานคัมบัง (Kanban) แสดงงานตามสถานะ เลื่อนการ์ดเมื่องานคืบหน้า กำหนดชื่อและสีของสถานะได้เอง'), pc: 'board', phone: 'phone-board' },
  { id: 'calendar', name: T('ปฏิทิน'), icon: CalendarDays, line: T('แสดงกำหนดส่งงานและกำหนดรับชำระ พร้อมยอดเงินของแต่ละวัน'), pc: 'calendar', phone: 'phone-calendar' },
  { id: 'table', name: T('ตาราง'), phoneName: T('รายการ'), icon: Table2, line: T('แก้ไขสถานะ กำหนดส่ง และยอดเงินได้โดยตรงจากหน้านี้'), pc: 'table', phone: 'phone-list' },
  { id: 'timeline', name: T('ไทม์ไลน์'), icon: ChartNoAxesGantt, line: T('แสดงลำดับเวลาของทุกงาน ช่วยวางแผนก่อนกำหนดการซ้อนกัน'), pc: 'timeline', phone: 'phone-timeline' },
];
