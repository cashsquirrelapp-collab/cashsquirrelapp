import React from 'react';

// Choosing several rows to delete at once (owner, 2026-12-05: "กดแช่แล้วก็สามารถเลือกหรือไล่ลบเยอะๆได้ ... มันต้องมาลบทีละอัน
// มันเหนื่อย"). Holding a row starts choosing with that row picked; while choosing, a tap picks or unpicks a row instead of
// opening it. A button can start it too (`start()`), for a mouse.

const HOLD_MS = 450;
const MOVE_PX = 10;

export function useMultiSelect() {
  const [active, setActive] = React.useState(false);
  const [picked, setPicked] = React.useState<ReadonlySet<string>>(() => new Set());
  const timer = React.useRef<number | null>(null);
  const origin = React.useRef<{ x: number; y: number } | null>(null);
  const held = React.useRef(false);

  const cancelHold = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } origin.current = null; };
  React.useEffect(() => cancelHold, []);

  const toggle = React.useCallback((id: string) => setPicked(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);
  const start = React.useCallback((id?: string) => { setActive(true); setPicked(id ? new Set([id]) : new Set()); }, []);
  const stop = React.useCallback(() => { setActive(false); setPicked(new Set()); }, []);
  const setAll = React.useCallback((ids: readonly string[]) => setPicked(new Set(ids)), []);

  /** Props for one row: hold to start choosing, tap to pick while choosing, otherwise `open`. */
  const row = (id: string, open: () => void) => ({
    onPointerDown: (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      held.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      cancelHoldTimerOnly();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        held.current = true;
        if (active) toggle(id); else start(id);
        try { navigator.vibrate?.(12); } catch { /* not every device */ }
      }, HOLD_MS);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > MOVE_PX) cancelHold();
    },
    onPointerUp: cancelHold,
    onPointerLeave: cancelHold,
    onPointerCancel: cancelHold,
    onContextMenu: (event: React.MouseEvent) => { if (held.current || active) event.preventDefault(); },
    onClick: (event: React.MouseEvent) => {
      if (held.current) { held.current = false; event.preventDefault(); return; }
      if (active) { event.preventDefault(); toggle(id); return; }
      open();
    },
  });
  function cancelHoldTimerOnly() { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } }

  /** What is picked among the rows shown now (rows deleted, filtered away or on another tab do not count). */
  const among = (ids: readonly string[]) => {
    const shown = ids.filter(id => picked.has(id));
    const allPicked = ids.length > 0 && shown.length === ids.length;
    return { ids: shown, count: shown.length, allPicked, all: () => setAll(allPicked ? [] : ids) };
  };

  return { active, picked, toggle, start, stop, row, among };
}
