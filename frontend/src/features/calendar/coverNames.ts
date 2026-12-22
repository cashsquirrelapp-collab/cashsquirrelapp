import type { BoardCoverId } from '../../../../shared/boardLook';
import { T } from '../../i18n/tr';

/** What the drawn covers are called: in แต่งบอร์ด's panel and on the landing. */
export const COVER_NAMES: Record<BoardCoverId, string> = { sunrise: T("เช้าวันใหม่"), calendar: T("ปฏิทิน"), coins: T("เงินเข้า"), receipts: T("บิล"), hills: T("ยอดเขา"), path: T("เส้นทาง"), desk: T("โต๊ะทำงาน"), acorns: T("ลูกโอ๊ก") };
