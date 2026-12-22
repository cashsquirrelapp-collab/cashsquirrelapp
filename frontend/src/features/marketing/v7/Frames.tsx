import type React from 'react';

/** The app's pictures (scripts/landing/planner-shots.ts): taken from the real app with made-up jobs, Free plan. */
export const shot = (name: string) => `/landing-v7/${name}.webp`;

/** A computer window round a picture of the app's page, never cut at the sides: the picture sets the window's height. */
export function AppScreen({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`v7-window ${className}`}><span className="v7-window-bar" aria-hidden="true"><i /><i /><i /></span><div className="v7-window-page">{children}</div></div>;
}
/** A phone (its width is --pn, a bare number, so a chat inside can be sized from it). With `time`, its clock shows it: in the story
 *  the clock is what moves the day on. `tone` colours the clock's strip like the page under it. */
export function PhoneScreen({ children, className = '', time, tone = 'app' }: { children: React.ReactNode; className?: string; time?: string; tone?: 'app' | 'board' | 'chat' }) {
  return (
    <div className={`v7-phone ${className}`}>
      <div className="v7-phone-page">
        {time && <span className={`v7-clock is-${tone}`} aria-hidden="true"><b>{time}</b><i /><u /></span>}
        {children}
      </div>
    </div>
  );
}
export function Shot({ name, alt, phone = false, eager = false, className }: { name: string; alt: string; phone?: boolean; eager?: boolean; className?: string }) {
  return <img className={className} src={shot(name)} alt={alt} width={phone ? 1170 : 2312} height={phone ? 2532 : 1544} loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : {})} />;
}

/** The story's job dropping into its column: the card is cut out of the board's own picture (phone-board.webp), so once it lands it is the
 *  picture. Drawn only while motion is on; the part it lies in decides when (.is-live, .is-on). */
export function DropCard() {
  return <span className="v7-drop" aria-hidden="true"><i /><b style={{ backgroundImage: `url(${shot('phone-board')})` }} /></span>;
}
