import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, lineAppLink } from './lineCards.js';

// What a person who adds the LINE account is shown (owner, 2026-12-24: "ขึ้นภาพกราฟิกยินดีต้อนรับอันใหญ่ๆมาก่อน ... มีรูปภาพสัก 4 ภาพ ... ที่แบบเป็นจุดเด่น
// ของเรา"): the big welcome on the card with the terms (lineLinkCards.ts buildLineNotice), and, once they have a name, four things เลขา does,
// told with one job. Drawn by scripts/render-line-hello.mts.

/** The folder of the pictures. LINE keeps a picture by its address: a changed one gets a new folder. */
export const LINE_HELLO = 'hello-v6';
/** Their size on the card, and how many times larger the file is. */
export const HELLO_PICTURES = {
  welcome: { width: 386, height: 268, scale: 2.7 },
  say: { width: 360, height: 440, scale: 2.5 },
  board: { width: 360, height: 440, scale: 2.5 },
  remind: { width: 360, height: 440, scale: 2.5 },
  papers: { width: 360, height: 440, scale: 2.5 },
} as const;
export type HelloPicture = keyof typeof HELLO_PICTURES;

export const helloHero = (name: HelloPicture): Record<string, unknown> | null => {
  const url = lineAppLink(`/line/${LINE_HELLO}/${name}.jpg`)?.uri;
  const { width, height } = HELLO_PICTURES[name];
  return url ? { type: 'image', url, size: 'full', aspectRatio: `${width}:${height}`, aspectMode: 'cover' } : null;
};

/** One line under each picture, saying what the picture does not. */
const STRONG_POINTS: readonly [HelloPicture, string][] = [
  ['say', 'พิมพ์ หรือส่งรูปสลิปและใบเสร็จก็ได้'],
  ['board', 'เปิดดูได้ทั้งในมือถือและคอมพิวเตอร์'],
  ['remind', 'เตือนทั้งวันส่งงานและวันรับเงิน'],
  ['papers', 'ส่งให้ลูกค้าเป็นไฟล์ PDF หรือลิงก์ได้'],
];

/** The four pictures in one row; none where the site's address is not set. */
export function helloPictures(): LineMessage[] {
  const bubbles = STRONG_POINTS.flatMap(([name, words]) => {
    const hero = helloHero(name);
    return hero ? [{ type: 'bubble', size: 'mega', hero, body: { type: 'box', layout: 'vertical', paddingAll: '12px', paddingStart: '16px', paddingEnd: '16px', contents: [
      { type: 'text', text: words, size: 'sm', color: C.text, wrap: true },
    ] } }] : [];
  });
  return bubbles.length ? [{ type: 'flex', altText: 'เลขาช่วยบันทึกงาน จัดบอร์ด เตือน และออกเอกสารให้ในแชทนี้', contents: { type: 'carousel', contents: bubbles } } as LineMessage] : [];
}

/** The pictures with a first answer: above it, so what the person asked for stays the last thing on a phone with the menu open,
 *  and keeps its quick replies (LINE shows them on the last message only). */
export function putHelloPictures(messages: LineMessage[]): void {
  const pictures = helloPictures();
  if (messages.length && messages.length + pictures.length <= 5) messages.unshift(...pictures);
}
