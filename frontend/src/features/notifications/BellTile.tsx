/** Notifications' own mark: a white bell on the brand orange with an unread dot, as a phone shows an app asking. */
export function BellTile({ size = 52 }: { size?: number }) {
  return (
    <span className="bell-tile" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 32 32" width={size * 0.62} height={size * 0.62} focusable="false">
        <g className="bell-swing" fill="#fff">
          <path d="M16 3.6a1.9 1.9 0 0 1 1.9 1.9v.7c3.9.85 6.6 4.2 6.6 8.4v4.2c0 1.35.5 2.4 1.5 3.4.85.86.25 2.3-.96 2.3H6.96c-1.2 0-1.81-1.44-.96-2.3 1-1 1.5-2.05 1.5-3.4v-4.2c0-4.2 2.7-7.55 6.6-8.4v-.7A1.9 1.9 0 0 1 16 3.6Z" />
          <path d="M12.7 25.9h6.6a3.3 3.3 0 0 1-6.6 0Z" />
        </g>
      </svg>
      <i />
    </span>
  );
}
