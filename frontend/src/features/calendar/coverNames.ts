import type { BoardCoverId } from '../../../../shared/boardLook';
import { T } from '../../i18n/tr';

/** What the app's covers are called: in แต่งบอร์ด's panel and on the landing. */
export const COVER_NAMES: Record<BoardCoverId, string> = {
  seadesk: T("โต๊ะริมทะเล"), camera: T("กล้อง"), coffee: T("กาแฟ"), lamp: T("แดดบ่าย"), peaks: T("ทิวเขา"), dusk: T("ทะเลยามเย็น"), sandbar: T("หาดทราย"), harbor: T("หน้าต่างริมทะเล"),
  sunrise: T("เช้าวันใหม่"), calendar: T("ปฏิทิน"), coins: T("เงินเข้า"), receipts: T("บิล"), hills: T("ยอดเขา"), path: T("เส้นทาง"), desk: T("โต๊ะทำงาน"), acorns: T("ลูกโอ๊ก"),
};
