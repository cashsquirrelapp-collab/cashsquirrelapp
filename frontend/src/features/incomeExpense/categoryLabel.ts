import { T, tr } from '../../i18n/tr';

// An expense's category as the app names it. Old records keep English keys from before the Thai names; the saved category stays
// Thai (it is data) and is read in the app language. Kept apart from ExpenseDrawer so the report's figures can use it too.
const LEGACY_CATEGORY_LABELS: Record<string, string> = {
  Equipment: T("ค่าอุปกรณ์/ซอฟต์แวร์"),
  Marketing: T("ค่าโฆษณา/ยิงแอด"),
  Travel: T("ค่าเดินทาง/น้ำมัน"),
  Tax: T("ภาษี/ธรรมเนียม"),
  Fixed: T("ค่าบริการ/สาธารณูปโภค"),
  Other: T("อื่นๆ"),
};
export const categoryLabel = (category: string) => LEGACY_CATEGORY_LABELS[category] || category;
export const categoryText = (category: string) => tr(categoryLabel(category));
