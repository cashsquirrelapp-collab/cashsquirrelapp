import React from 'react';
import {
  BadgePercent, Briefcase, Camera, Car, Clapperboard, Code, Coffee, FileText, GraduationCap, Handshake, House, Landmark, Laptop,
  Megaphone, Mic, PenTool, Receipt, Smartphone, Wifi, type LucideIcon,
} from 'lucide-react';
import { EVERYDAY_FOOD, EXPENSE_CATEGORY, guessExpenseCategory } from '../../../../shared/expenseCategory';
export { DonutRing, INCOME_COLORS, REST_COLOR, SPEND_COLORS } from '../../components/ui/DonutRing';

// Pictures for รายงาน › หมวดหมู่ (owner's picks, 2026-12-22: phone design 3 "วงโดนัท", computer formal design 3 "แนวโน้ม 6
// เดือน"): a picture per category and small bars per month. The ring itself lives in components/ui/DonutRing.

const EXPENSE_ICONS: Record<string, LucideIcon> = {
  [EXPENSE_CATEGORY.equipment]: Laptop,
  [EXPENSE_CATEGORY.ads]: Megaphone,
  [EXPENSE_CATEGORY.travel]: Car,
  [EXPENSE_CATEGORY.food]: Coffee,
  [EXPENSE_CATEGORY.outsource]: Handshake,
  [EXPENSE_CATEGORY.tax]: Landmark,
  [EXPENSE_CATEGORY.service]: Wifi,
  [EVERYDAY_FOOD]: Coffee,
};

const INCOME_RULES: [RegExp, LucideIcon][] = [
  [/ตัดต่อ|วิดีโอ|วีดีโอ|คลิป|video|edit/i, Clapperboard],
  [/ถ่าย|ภาพ|รูป|photo/i, Camera],
  [/โพสต์|รีวิว|sponsor|influenc|content|คอนเทนต์|ไลฟ์|live/i, Smartphone],
  [/ออกแบบ|กราฟิก|design|โลโก้|วาด|illustrat/i, PenTool],
  [/สอน|ติว|คอร์ส|โค้ช|teach|tutor|course|coach/i, GraduationCap],
  [/เขียน|แปล|บทความ|write|translat|copy/i, FileText],
  [/เว็บ|แอป|โปรแกรม|โค้ด|web|app|dev|code/i, Code],
  [/พากย์|เสียง|ร้อง|ดนตรี|เพลง|พิธีกร|music|voice|\bmc\b/i, Mic],
  [/แอดมิน|ค่าคอม|คอมมิชชั่น|admin|commission/i, BadgePercent],
];

/** The picture for an expense category: the app's own seven by name, an account's own by what its name means. */
export function expenseIcon(label: string): LucideIcon {
  const own = EXPENSE_ICONS[label];
  if (own) return own;
  if (/เช่า|rent/i.test(label)) return House;
  const guessed = guessExpenseCategory(label);
  return (guessed && EXPENSE_ICONS[guessed]) || Receipt;
}

/** The picture for a kind of work (the account's own job types), a briefcase when its name says nothing known. */
export function incomeIcon(label: string): LucideIcon {
  return INCOME_RULES.find(([rule]) => rule.test(label))?.[1] ?? Briefcase;
}

/** Small bars for one category across the months; the period on show is drawn in `color`, the others in a quiet warm grey. */
export function MiniBars({ values, highlight, color, width = 84, height = 48 }: { values: number[]; highlight: number | null; color: string; width?: number; height?: number }) {
  const max = Math.max(1, ...values);
  const gap = values.length > 8 ? 2 : 4;
  const bar = (width - gap * (values.length - 1)) / values.length;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      {values.map((value, index) => {
        const h = value > 0 ? Math.max(3, (value / max) * (height - 2)) : 2;
        const on = highlight === null || index === highlight;
        return <rect key={index} x={index * (bar + gap)} y={height - h} width={bar} height={h} rx={Math.min(3, bar / 2)}
          fill={on ? color : 'var(--minibar-rest, #E8DFD6)'} />;
      })}
    </svg>
  );
}
