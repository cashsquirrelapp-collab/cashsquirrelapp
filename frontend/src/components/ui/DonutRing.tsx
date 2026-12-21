import React from 'react';

// A ring of shares (owner's picks, 2026-12-22: รายงาน › หมวดหมู่ on phones, หน้าแรก's spending card, งาน's status summary).
// Colours stay in the warm CI family for spending and in the income greens for money in; the words and amounts beside a
// ring always carry the meaning, never the colour alone.

/** Spending: CI rust, orange, light orange, peach, deep rust, caramel; then a warm grey for the rest. */
export const SPEND_COLORS = ['#C24A16', '#E65F2B', '#F08A4B', '#F5B07C', '#8A3315', '#C98A3B'];
/** Money in: the income green and lighter steps of it. */
export const INCOME_COLORS = ['#12804F', '#3E9E6F', '#7DBE9C', '#B5DAC5', '#0B5E3A', '#5C8F74'];
export const REST_COLOR = '#A8A29E';

const arcPath = (cx: number, cy: number, r: number, from: number, to: number) => {
  const at = (deg: number) => [cx + r * Math.cos(((deg - 90) * Math.PI) / 180), cy + r * Math.sin(((deg - 90) * Math.PI) / 180)];
  const [x0, y0] = at(from); const [x1, y1] = at(to);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

/**
 * A ring of shares with a small surface-coloured gap between pieces, and whatever `children` are in its middle.
 * `label` names it for screen readers; without one it is hidden from them (the words beside it say it all).
 */
export function DonutRing({ values, colors, size, stroke, label, children, className, track = 'var(--donut-track, #EFE8E1)' }: {
  values: number[]; colors: string[]; size: number; stroke: number; label?: string; children?: React.ReactNode; className?: string; track?: string;
}) {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  const r = (size - stroke) / 2; const c = size / 2;
  const shown = values.filter(value => value > 0).length;
  const gap = shown > 1 ? Math.min(3, 360 / shown / 6) : 0;
  let at = 0;
  return (
    <div className={`relative shrink-0 ${className ?? ''}`} style={{ width: size, height: size }} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="absolute inset-0">
        {total <= 0 ? <circle cx={c} cy={c} r={r} fill="none" stroke={track} strokeWidth={stroke} /> : values.map((value, index) => {
          if (value <= 0) return null;
          const span = (value / total) * 360;
          const from = at + gap / 2; const to = at + span - gap / 2;
          at += span;
          if (shown === 1) return <circle key={index} cx={c} cy={c} r={r} fill="none" stroke={colors[index % colors.length]} strokeWidth={stroke} />;
          return <path key={index} d={arcPath(c, c, r, from, Math.max(from + 0.5, to))} fill="none" stroke={colors[index % colors.length]} strokeWidth={stroke} />;
        })}
      </svg>
      {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
    </div>
  );
}

