import type { KsIconName } from './icons';

import { tr, T } from '../../i18n/tr';
// Phone navigation in one place (owner's brief, 2026-10-20): the five slots of the bottom bar and the
// five sections of the "เมนู" screen. This file only decides WHERE things appear on a phone. Whether
// someone may open a page stays with the launch policy in shared/featureAvailability.ts (route guards
// and the sidebar use the same one) and with the backend; App filters every entry through it, so an
// entry listed here never shows to an account that cannot open it.
//
// Releasing a feature later: add it to PHASE_ONE_FEATURES in shared/featureAvailability.ts. If it
// belongs in one of the five sections, also move it out of ADVANCED_MOBILE_TOOLS below.

export type MobileTab = 'dashboard' | 'finance' | 'jobs' | 'calendar' | 'incomeExpense' | 'menu';

export type MobileBottomTab = { key: MobileTab; label: string; icon: KsIconName };

/**
 * Left and right of the add-job button. The fourth slot is ตารางงาน, ปฏิทิน until 2026-12-14 (owner, 2026-10-20: "เอาเมนูปฏิทินมาแทน"
 * รอรับ, now that งาน shows the money still to come and receives it from each card); accounts without
 * the calendar get รับ–จ่าย. เงินรอรับ itself stays: the overview's card, the bell and the menu open it.
 */
export function mobileBottomTabs(canOpenCalendar: boolean): { left: MobileBottomTab[]; right: MobileBottomTab[] } {
  // Owner, 2026-12-06: หน้าแรก (banners and the menu grid) and การเงิน (the month's figures, the overview until then)
  // on the left; งาน and ปฏิทิน on the right. เมนู left the bar: หน้าแรก's "ทั้งหมด" tile opens it.
  return {
    left: [
      { key: 'dashboard', label: tr("หน้าแรก"), icon: 'home' },
      { key: 'finance', label: tr("การเงิน"), icon: 'coins' },
    ],
    right: [
      { key: 'jobs', label: tr("งาน"), icon: 'briefcase' },
      canOpenCalendar
        ? { key: 'calendar', label: tr("ตารางงาน"), icon: 'calendar' }
        : { key: 'incomeExpense', label: tr("รับ–จ่าย"), icon: 'transfer' },
    ],
  };
}

/**
 * The "เมนู" screen's sections, in order (six since เป้าหมาย opened, 2026-12-07). Their entries are built in App, where the handlers live.
 * ปฏิทินและไทม์ไลน์ is not here (owner, 2026-10-20: "เป็นฟีเจอร์หลักของเราอยู่แล้วก็เอาออก"): ปฏิทิน is on
 * the bottom bar and ไทม์ไลน์ is the switch on that page. เงินรอรับ took its place, first.
 */
export const MOBILE_MENU_SECTIONS = [
  { id: 'receivables', number: '01', name: T("เงินรอรับ"), sub: T("ยอดตามวันครบกำหนด และเตือนตามเงิน"), icon: 'wallet' },
  { id: 'expenses', number: '02', name: T("รายจ่าย"), sub: T("บันทึกและดูรายการรายจ่าย"), icon: 'expense' },
  // เป้าหมาย, open to every plan since 2026-12-07 (owner): one tap, right after the money going out.
  { id: 'goals', number: '03', name: T("เป้าหมาย"), sub: T("ตั้งเป้าเก็บเงิน แบ่งเงิน และดูความคืบหน้า"), icon: 'piggy' },
  { id: 'documents', number: '04', name: T("เอกสาร"), sub: T("ใบเสนอราคาและใบเสร็จรับเงิน"), icon: 'document' },
  // LINE is for every account (owner, 2026-12-04: "ไลน์ไม่ใช่แพ็กเกจโปรแล้ว"): the section is LINE and เลขา, not the
  // package; the package and its price moved to บัญชีและการตั้งค่า. (2026-11-01 to 12-04 it was แพ็กเกจ Pro.)
  { id: 'line', number: '05', name: T("LINE และเลขากระรอก"), sub: T("เชื่อม LINE ได้ทุกบัญชี แชท และการแจ้งเตือน"), icon: 'chat' },
  { id: 'account', number: '06', name: T("บัญชีและการตั้งค่า"), sub: T("โปรไฟล์ การแสดงผล และภาษา"), icon: 'settings' },
] as const satisfies readonly { id: string; number: string; name: string; sub: string; icon: KsIconName }[];

export type MobileMenuSectionId = typeof MOBILE_MENU_SECTIONS[number]['id'];

/**
 * Not released to everyone yet (phase 2 and 3). The vault and 50 ทวิ moved to เอกสาร when they opened (2026-10-31), ภาษี
 * on 2026-12-07 (open since 12-03).
 * On a phone they sit together in one admin-only group
 * instead of among the five sections; accounts the launch policy keeps them from never see the group.
 */
export const ADVANCED_MOBILE_TOOLS = [
  { key: 'groups', title: T("ทีมและสมาชิก"), description: T("กลุ่ม คำเชิญ และบทบาท"), icon: 'users', search: 'กลุ่ม ทีม' },
  { key: 'adminDashboard', title: 'Admin Analytics', description: T("ภาพรวมผู้ใช้สำหรับผู้ดูแล"), icon: 'chart', search: 'admin' },
] as const satisfies readonly { key: string; title: string; description: string; icon: KsIconName; search: string }[];
