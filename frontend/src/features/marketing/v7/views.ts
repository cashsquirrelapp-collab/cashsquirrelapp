import { CalendarDays, ChartNoAxesGantt, Columns3, List, Table2 } from 'lucide-react';
import { T } from '../../../i18n/tr';

/** ตารางงาน's four views and their pictures: the story's phone (Story.tsx) and the computer after it (BigBoard.tsx). */
export type View = 'board' | 'calendar' | 'table' | 'timeline';
export const VIEWS: { id: View; name: string; phoneName?: string; icon: typeof List; line: string; pc: string; phone: string }[] = [
  { id: 'board', name: T('บอร์ด'), icon: Columns3, line: T('งานขยับ ก็เลื่อนการ์ดไปช่องถัดไป ตั้งชื่อช่องและเลือกสีเองได้'), pc: 'board', phone: 'phone-board' },
  { id: 'calendar', name: T('ปฏิทิน'), icon: CalendarDays, line: T('รู้ว่าวันไหนต้องส่งงาน และวันไหนเงินจะเข้าเท่าไร'), pc: 'calendar', phone: 'phone-calendar' },
  { id: 'table', name: T('ตาราง'), phoneName: T('รายการ'), icon: Table2, line: T('แก้ได้ทุกช่องตรงนั้น ทั้งสถานะ กำหนดส่ง และยอดเงิน'), pc: 'table', phone: 'phone-list' },
  { id: 'timeline', name: T('ไทม์ไลน์'), icon: ChartNoAxesGantt, line: T('เห็นทุกงานเรียงตามเวลา งานไหนซ้อนกันเห็นก่อน'), pc: 'timeline', phone: 'phone-timeline' },
];
