import React from 'react';
import { Eraser, Trash2, X } from 'lucide-react';
import type { WorkStage } from '../../../../shared/workStages';
import { Anchored, type Spot, type StageEditing } from './StageMenu';
import { tr } from '../../i18n/tr';

// Taking things out one at a time, where they are seen (owner, 2026-12-19: "ลบทีละรายการได้ด้วยโดยการคลิกขวา ในมือถือก็มีปุ่มกา ... ลบเป็น
// รายคลิปรายย่อย ลบได้หมดทุกๆอย่าง ... ไม่ว่าจะกดเข้าไปช่องไหนก็แล้วแต่"): the right button of a mouse opens a small list at the pointer,
// a ✕ stands on the thing itself where there is no such button (phones, iPads). In a field it also empties that field alone.

export interface Removal {
  /** "ลบงานย่อย", "ล้างชื่อลูกค้า" */
  label: string;
  run: () => void;
  /** Asked before its ✕ does it, as a finger slips. From the list, the second press already says so, unless `always`. */
  ask?: string;
  /** Nothing brings it back: asked from the list too. */
  always?: boolean;
  /** Empties a field; the thing itself stays. */
  clears?: boolean;
}
type Maybe = Removal | null | undefined | false;

const onMarkedWords = ({ clientX: x, clientY: y }: React.MouseEvent) => {
  const marked = window.getSelection();
  return Boolean(marked && !marked.isCollapsed && marked.rangeCount) && [...marked!.getRangeAt(0).getClientRects()].some(box => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
};

/** The keyboard starts at the list, with nothing chosen yet. */
const first = (list: HTMLDivElement | null) => list?.focus({ preventScroll: true });

export function useRemoval() {
  const [at, setAt] = React.useState<{ spot: Spot; label: string; list: Removal[]; sure: Removal | null } | null>(null);
  const close = () => setAt(null);
  const run = (item: Removal) => { close(); item.run(); };
  return {
    /** Spread on the thing; `list` is given what was pressed inside it. */
    rightClick: (label: string, list: (on: Element) => Maybe[]) => ({
      // The right button opens the list; it does not start typing in the field under it.
      onMouseDownCapture: (event: React.MouseEvent) => {
        const on = event.target as Node;
        if ((event.button === 2 || event.ctrlKey) && event.currentTarget.contains(on) && on !== document.activeElement) event.preventDefault();
      },
      onContextMenu: (event: React.MouseEvent) => {
        const on = event.target as Element;
        // A list opened from inside it is not it; a field being typed in, and words marked to be copied, keep the browser's own list.
        if (!event.currentTarget.contains(on) || (on === document.activeElement && on.matches('input, textarea')) || onMarkedWords(event)) return;
        const items = list(on).filter((item): item is Removal => Boolean(item));
        if (!items.length) return;
        event.preventDefault();
        event.stopPropagation();
        const { clientX, clientY } = event, was = document.activeElement as HTMLElement | null;
        // Closed again, the keyboard is back where it was.
        setAt({ spot: { getBoundingClientRect: () => new DOMRect(clientX, clientY, 0, 0), focus: options => was?.focus?.(options) }, label, list: items, sure: null });
      },
    }),
    /** Drawn only where nothing can be pressed with a right button (board.css). */
    x: (label: string, item: Maybe) => item && (
      <button type="button" className="wb-x" aria-label={label} title={item.label}
        onClick={event => { event.stopPropagation(); if (item.ask) setAt({ spot: event.currentTarget, label, list: [item], sure: item }); else item.run(); }}><X aria-hidden="true" /></button>
    ),
    menu: at && (
      <Anchored anchor={at.spot} onClose={close} label={tr("ตัวเลือกของ {0}", at.label)} width={at.sure ? 280 : 220}>
        {at.sure ? (
          <div className="wb-partmenu is-sure">
            <p role="alert">{at.sure.ask}</p>
            <div><button type="button" className="wb-btn" onClick={close}>{tr("ยกเลิก")}</button><button type="button" className="wb-btn is-danger" onClick={() => run(at.sure!)}>{tr("ลบ")}</button></div>
          </div>
        ) : (
          <div className="wb-partmenu" data-testid="remove-menu" tabIndex={-1} ref={first}>
            {at.list.map(item => (
              <button key={item.label} type="button" className={item.clears ? undefined : 'is-danger'} onClick={() => (item.ask && item.always ? setAt({ ...at, sure: item }) : run(item))}>
                {item.clears ? <Eraser aria-hidden="true" /> : <Trash2 aria-hidden="true" />}{item.label}
              </button>
            ))}
          </div>
        )}
      </Anchored>
    ),
  };
}

/** A status taken off the account's list, by its heading or its name; null for the app's own two. */
export function stageRemoval(id: string | undefined, stages: readonly WorkStage[], editing: StageEditing | undefined): Removal | null {
  if (!editing || !stages.some(stage => stage.id === id)) return null;
  const used = editing.count(id!);
  return { label: tr("ลบสถานะ"), run: () => editing.save(stages.filter(stage => stage.id !== id)), always: true, ask: used ? tr("งาน {0} งานที่ใช้สถานะนี้ยังอยู่ครบ แต่ช่องสถานะจะว่าง", used) : undefined };
}
