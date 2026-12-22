import type { BoardCoverId } from '../../../../shared/boardLook';
import { T } from '../../i18n/tr';

/** What the app's covers are called: in แต่งบอร์ด's panel and on the landing. */
export const COVER_NAMES: Record<BoardCoverId, string> = {
  seadesk: T("โต๊ะริมทะเล"), notes: T("สมุดจดงาน"), seacafe: T("คาเฟ่ริมทะเล"), bangkok: T("กรุงเทพยามเย็น"), surfers: T("นักโต้คลื่น"), camera: T("กล้อง"), garden: T("กาแฟริมหน้าต่าง"),
  watarun: T("วัดอรุณ"), mist: T("ดอยเช้าหมอก"), roses: T("ช่อกุหลาบ"), clay: T("ปั้นดิน"), music: T("ห้องอัดเพลง"), resort: T("ริมสระ"), dusk: T("ทะเลยามเย็น"), road: T("ถนนขึ้นเขา"),
  filmset: T("กองถ่าย"), coffee: T("กาแฟ"), flowers: T("กระเช้าดอกไม้"), flight: T("บนเครื่องบิน"), peaks: T("ทิวเขา"), sandbar: T("หาดทราย"), cat: T("แมวบนโซฟา"), lamp: T("แดดบ่าย"),
  summit: T("บนยอดเขา"), rain: T("ถนนหลังฝน"), harbor: T("หน้าต่างริมทะเล"), lake: T("ทะเลสาบ"),
};
