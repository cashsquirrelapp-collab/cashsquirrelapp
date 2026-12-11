// A picture for ส่งทาง LINE (owner, 2026-12-11: "ส่งรูปภาพได้ด้วย ... ป้ายแบนเนอร์ป้ายโฆษณา"). LINE shows a picture from a
// link and its preview must be a JPEG or PNG of at most 1 MB, so the admin page draws the chosen file again here as one
// JPEG within that size (the server keeps it and gives LINE the link), plus a small copy for the list of what was sent.

export const LINE_PICTURE_MAX_BYTES = 1_000_000;
const SOURCE_MAX_BYTES = 20 * 1024 * 1024;
const LONGEST_SIDE = 2000;
const THUMB_SIDE = 240;
const THUMB_MAX_CHARS = 11_500;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
export const LINE_PICTURE_ACCEPT = ACCEPTED.join(',');

export interface BroadcastPicture {
  /** The JPEG as base64, without the data: prefix, as the server takes it. */
  image: string;
  /** The same picture as a data: link, shown on the page before it is sent. */
  preview: string;
  /** A small data: JPEG kept with what was sent. */
  thumb: string;
  width: number;
  height: number;
  bytes: number;
}

/** A reason the picture cannot be used, in Thai (message) and English (en). */
export class PictureError extends Error {
  constructor(th: string, readonly en: string) { super(th); }
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new PictureError('เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG', 'This picture cannot be opened. Please choose a JPG or PNG file.')); };
    image.src = url;
  });
}

function draw(image: HTMLImageElement, longest: number): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new PictureError('เบราว์เซอร์นี้ย่อรูปไม่ได้ กรุณาลองในเบราว์เซอร์อื่น', 'This browser cannot resize pictures. Please try another browser.');
  // A JPEG has no see-through parts: a PNG's clear areas become white, as they look on LINE's light chat.
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function jpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new PictureError('ย่อรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be resized. Please choose another.'))), 'image/jpeg', quality));
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new PictureError('อ่านรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be read. Please choose another.'));
    reader.readAsDataURL(blob);
  });
}

/** The chosen file as one JPEG LINE accepts: as large as fits in 1 MB, never wider or taller than 2000 px. */
export async function prepareBroadcastPicture(file: File): Promise<BroadcastPicture> {
  if (!ACCEPTED.includes(file.type)) throw new PictureError('เลือกได้เฉพาะไฟล์ JPG, PNG หรือ WebP', 'Choose a JPG, PNG or WebP file.');
  if (file.size > SOURCE_MAX_BYTES) throw new PictureError('รูปใหญ่เกิน 20 MB กรุณาเลือกรูปที่เล็กลง', 'The picture is over 20 MB. Please choose a smaller one.');
  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new PictureError('เปิดรูปนี้ไม่ได้ กรุณาเลือกไฟล์ JPG หรือ PNG', 'This picture cannot be opened. Please choose a JPG or PNG file.');

  let chosen: { blob: Blob; canvas: HTMLCanvasElement } | null = null;
  for (let longest = LONGEST_SIDE; longest >= 400 && !chosen; longest = Math.round(longest * 0.8)) {
    const canvas = draw(image, longest);
    for (const quality of [0.9, 0.82, 0.74]) {
      const blob = await jpeg(canvas, quality);
      if (blob.size <= LINE_PICTURE_MAX_BYTES) { chosen = { blob, canvas }; break; }
    }
  }
  if (!chosen) throw new PictureError('ย่อรูปให้เหลือไม่เกิน 1 MB ไม่ได้ กรุณาเลือกรูปที่เล็กลง', 'The picture cannot be brought under 1 MB. Please choose a smaller one.');

  let thumb = '';
  for (const [side, quality] of [[THUMB_SIDE, 0.72], [THUMB_SIDE, 0.55], [180, 0.55], [120, 0.5]] as const) {
    thumb = await dataUrl(await jpeg(draw(image, side), quality));
    if (thumb.length <= THUMB_MAX_CHARS) break;
  }
  const preview = await dataUrl(chosen.blob);
  return {
    image: preview.slice(preview.indexOf(',') + 1), preview, thumb: thumb.length <= THUMB_MAX_CHARS ? thumb : '',
    width: chosen.canvas.width, height: chosen.canvas.height, bytes: chosen.blob.size,
  };
}
