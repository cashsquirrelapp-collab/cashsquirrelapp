import React from 'react';

/** The board's columns slide to their new places when their order changes; with less motion asked for, they are simply there. */
export function useSlide(rail: React.RefObject<HTMLElement | null>, order: string) {
  const places = React.useRef(new Map<string, number>());
  React.useLayoutEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, before = places.current, now = new Map<string, number>();
    for (const column of Array.from(rail.current?.querySelectorAll<HTMLElement>('.wb-col[data-stage]') ?? [])) {
      const id = column.dataset.stage!, left = column.offsetLeft, was = before.get(id);
      now.set(id, left);
      if (was !== undefined && was !== left && !still) column.animate?.([{ transform: `translateX(${was - left}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    places.current = now;
  }, [rail, order]);
}
