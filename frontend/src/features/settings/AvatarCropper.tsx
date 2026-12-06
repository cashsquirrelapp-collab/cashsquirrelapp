import React from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { uiPrimaryButton, uiSecondaryButton } from '../../components/ui/uiStyles';
import { tr } from '../../i18n/tr';

// Placing the profile picture (owner, 2026-12-06: "อยากให้มันขยับโพรไฟล์ได้อิสระหน่อยเวลาเขาตั้งค่ารูป"). The picture sits
// under a round window: drag it with a finger or the mouse, pinch, scroll or use the slider to zoom, arrow keys to
// nudge. What shows in the circle is what is saved, as a square the app draws round everywhere.

const VIEW = 264;
const OUT = 512;
const MAX_ZOOM = 4;

type Spot = { x: number; y: number; zoom: number };

export function AvatarCropper({ src, onCancel, onDone }: { src: string; onCancel: () => void; onDone: (canvas: HTMLCanvasElement) => void }) {
  const [image, setImage] = React.useState<HTMLImageElement | null>(null);
  const [spot, setSpot] = React.useState<Spot>({ x: 0, y: 0, zoom: 1 });
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const pinch = React.useRef<{ distance: number; zoom: number } | null>(null);

  React.useEffect(() => {
    const img = new Image();
    img.onload = () => setImage(img);
    img.src = src;
  }, [src]);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  // At zoom 1 the picture's short side just fills the circle; it can never leave a gap inside it.
  const base = image ? VIEW / Math.min(image.naturalWidth, image.naturalHeight) : 1;
  const size = (zoom: number) => image ? { w: image.naturalWidth * base * zoom, h: image.naturalHeight * base * zoom } : { w: VIEW, h: VIEW };
  const settle = React.useCallback((next: Spot): Spot => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, next.zoom));
    const { w, h } = size(zoom);
    const maxX = (w - VIEW) / 2, maxY = (h - VIEW) / 2;
    return { zoom, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image]);
  const zoomTo = (zoom: number) => setSpot(current => settle({ ...current, x: current.x * zoom / current.zoom, y: current.y * zoom / current.zoom, zoom }));

  const onPointerDown = (event: React.PointerEvent) => {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: spot.zoom };
    }
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomTo(pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.distance);
      return;
    }
    setSpot(current => settle({ ...current, x: current.x + event.clientX - last.x, y: current.y + event.clientY - last.y }));
  };
  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onWheel = (event: React.WheelEvent) => zoomTo(spot.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 24 : 8;
    const move: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (move[event.key]) { event.preventDefault(); setSpot(c => settle({ ...c, x: c.x + move[event.key][0], y: c.y + move[event.key][1] })); }
    if (event.key === '+' || event.key === '=') zoomTo(spot.zoom * 1.1);
    if (event.key === '-') zoomTo(spot.zoom / 1.1);
  };

  const save = () => {
    if (!image) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUT; canvas.height = OUT;
    const context = canvas.getContext('2d');
    if (!context) return;
    const { w, h } = size(spot.zoom);
    const ratio = OUT / VIEW;
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, OUT, OUT);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (VIEW / 2 - w / 2 + spot.x) * ratio, (VIEW / 2 - h / 2 + spot.y) * ratio, w * ratio, h * ratio);
    onDone(canvas);
  };

  const { w, h } = size(spot.zoom);
  return createPortal(
    <div className="fixed inset-0 z-[400] grid place-items-center p-4">
      <div className="absolute inset-0 bg-[rgba(20,18,16,0.5)]" onClick={onCancel} />
      <div role="dialog" aria-modal="true" aria-labelledby="avatar-crop-title"
        className="relative w-full max-w-[360px] rounded-[24px] bg-brand-white p-5 shadow-[0_24px_60px_rgba(20,18,16,0.28)] dark:bg-[#1B1C20]">
        <h2 id="avatar-crop-title" className="text-[17px] font-semibold leading-[1.45] text-brand-text">{tr("จัดรูปโปรไฟล์")}</h2>
        <p className="mt-0.5 text-[13px] leading-[1.5] text-brand-muted">{tr("ลากเพื่อย้ายตำแหน่ง ซูมเพื่อขยาย")}</p>

        <div className="mt-4 flex justify-center">
          <div tabIndex={0} role="application" aria-label={tr("ตำแหน่งรูป ใช้ลูกศรเพื่อย้าย")} data-avatar-crop
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onWheel={onWheel} onKeyDown={onKeyDown}
            className="relative cursor-grab touch-none select-none overflow-hidden rounded-[20px] bg-[#1C1917] outline-none focus-visible:ring-2 focus-visible:ring-[#E65F2B] active:cursor-grabbing"
            style={{ width: VIEW, height: VIEW }}>
            {image && <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none"
              style={{ width: w, height: h, left: VIEW / 2 - w / 2 + spot.x, top: VIEW / 2 - h / 2 + spot.y }} />}
            {/* Outside the circle is dimmed; a thin white ring marks the edge. */}
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(20,18,16,0.55)] ring-2 ring-white/90" />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          <button type="button" onClick={() => zoomTo(spot.zoom / 1.2)} aria-label={tr("ย่อ")} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-brand-muted hover:bg-brand-faint hover:text-brand-text"><Minus className="h-4 w-4" /></button>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={spot.zoom} onChange={event => zoomTo(Number(event.target.value))}
            aria-label={tr("ซูม")} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#E65F2B]" />
          <button type="button" onClick={() => zoomTo(spot.zoom * 1.2)} aria-label={tr("ขยาย")} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-brand-muted hover:bg-brand-faint hover:text-brand-text"><Plus className="h-4 w-4" /></button>
          <button type="button" onClick={() => setSpot({ x: 0, y: 0, zoom: 1 })} aria-label={tr("กลับตำแหน่งเดิม")} className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-brand-muted hover:bg-brand-faint hover:text-brand-text"><RotateCcw className="h-4 w-4" /></button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className={uiSecondaryButton}>{tr("ยกเลิก")}</button>
          <button type="button" onClick={save} disabled={!image} className={uiPrimaryButton}>{tr("ใช้รูปนี้")}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
