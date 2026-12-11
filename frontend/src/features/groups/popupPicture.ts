import { LINE_PICTURE_ACCEPT, PictureError } from './broadcastPicture';

// The picture of a แบนเนอร์/โฆษณา (shared/popupBanners.ts). It opens on the website, the ads' first page, often on a phone's
// mobile data, so it is drawn smaller than a LINE picture: at most 1280 px on its longest side and about 450 KB (never over
// the server's 1 MB), as one JPEG.

export const POPUP_PICTURE_ACCEPT = LINE_PICTURE_ACCEPT;
const ACCEPTED = LINE_PICTURE_ACCEPT.split(',');
const SOURCE_MAX_BYTES = 20 * 1024 * 1024;
const LONGEST_SIDE = 1280;
const TARGET_BYTES = 450_000;
const MAX_BYTES = 1_000_000;

export interface PopupPicture { image: string; preview: string; width: number; height: number; bytes: number }

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new PictureError('เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG', 'This picture cannot be opened. Please choose a JPG or PNG file.')); };
    image.src = url;
  });
}

function jpeg(image: HTMLImageElement, longest: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new PictureError('เบราว์เซอร์นี้ย่อรูปไม่ได้ กรุณาลองในเบราว์เซอร์อื่น', 'This browser cannot shrink the picture. Please try another browser.'));
  // A JPEG has no see-through parts: a PNG's clear areas become white, as on the window's white card.
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob
    ? resolve({ blob, width: canvas.width, height: canvas.height })
    : reject(new PictureError('ย่อรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be shrunk. Please choose another one.'))), 'image/jpeg', quality));
}

const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new PictureError('อ่านรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be read. Please choose another one.'));
  reader.readAsDataURL(blob);
});

export async function preparePopupPicture(file: File): Promise<PopupPicture> {
  if (!ACCEPTED.includes(file.type)) throw new PictureError('เลือกได้เฉพาะไฟล์ JPG, PNG หรือ WebP', 'Choose a JPG, PNG or WebP file.');
  if (file.size > SOURCE_MAX_BYTES) throw new PictureError('รูปใหญ่เกิน 20 MB กรุณาเลือกรูปที่เล็กลง', 'The picture is over 20 MB. Please choose a smaller one.');
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new PictureError('เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG', 'This picture cannot be opened. Please choose a JPG or PNG file.');
  let chosen: Awaited<ReturnType<typeof jpeg>> | null = null;
  let smallest: Awaited<ReturnType<typeof jpeg>> | null = null;
  for (let longest = LONGEST_SIDE; longest >= 480 && !chosen; longest = Math.round(longest * 0.8)) {
    for (const quality of [0.86, 0.78, 0.7]) {
      const drawn = await jpeg(image, longest, quality);
      if (!smallest || drawn.blob.size < smallest.blob.size) smallest = drawn;
      if (drawn.blob.size <= TARGET_BYTES) { chosen = drawn; break; }
    }
  }
  chosen ??= smallest && smallest.blob.size <= MAX_BYTES ? smallest : null;
  if (!chosen) throw new PictureError('ย่อรูปให้เหลือไม่เกิน 1 MB ไม่ได้ กรุณาเลือกรูปที่เล็กลง', 'The picture cannot be made 1 MB or less. Please choose a smaller one.');
  const preview = await dataUrl(chosen.blob);
  return { image: preview.slice(preview.indexOf(',') + 1), preview, width: chosen.width, height: chosen.height, bytes: chosen.blob.size };
}
