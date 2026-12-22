import { readableFile } from '../../utils/heic';
import { tr } from '../../i18n/tr';

// A person's own picture on their board, made small before it goes up: a cover is shown about 1,100 px wide and a pinned one
// at most 160, so a 10 MB phone photo would only be slow to open and take up their space in คลังเอกสาร.

export const PICTURE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
const SOURCE_MAX_BYTES = 25 * 1024 * 1024;
const LONGEST = { cover: 1920, pin: 720 };

export async function boardPicture(picked: File, use: 'cover' | 'pin'): Promise<File> {
  if (picked.size > SOURCE_MAX_BYTES) throw new Error(tr("รูปใหญ่เกิน 25 MB กรุณาเลือกรูปที่เล็กลง"));
  const file = await readableFile(picked).catch(() => { throw new Error(tr("เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG")); });
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(tr("เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG"));
  const image = await createImageBitmap(file).catch(() => { throw new Error(tr("เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG")); });
  try {
    const scale = Math.min(1, LONGEST[use] / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error(tr("ประมวลผลภาพไม่สำเร็จ"));
    // A JPEG has no see-through parts: a PNG's clear areas become white.
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.84));
    if (!blob) throw new Error(tr("ประมวลผลภาพไม่สำเร็จ"));
    return new File([blob], use === 'cover' ? 'ปกบอร์ด.jpg' : 'รูปบนบอร์ด.jpg', { type: 'image/jpeg' });
  } finally { image.close(); }
}
