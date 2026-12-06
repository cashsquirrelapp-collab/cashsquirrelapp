import React from 'react';
import { KsIcon } from './icons';
import { Mascot, MascotPaw, PORTRAIT_VIEWBOX } from '../../components/mascot/Mascot';
import { tr } from '../../i18n/tr';

// เลขากระรอก's box in the rust header (owner's pick, 2026-12-06): the squirrel in the plan's outfit peeks up from behind
// the box's top edge, puts a paw out and taps at it as if to say "type here", then the greeting writes itself in, a
// letter cluster at a time, the way a reply arrives in the chat. With reduced motion everything is simply there. The
// whole box is one button into the chat.
const PERCH = 64;
export function AskBox({ outfit, onOpen, onIdle }: { outfit: 'plus' | 'pro' | 'none'; onOpen: () => void; onIdle?: () => void }) {
  const greeting = tr("มีอะไรให้ช่วยไหมครับ");
  const parts = React.useMemo(() => {
    const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: 'grapheme' }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
    return Seg ? [...new Seg('th', { granularity: 'grapheme' }).segment(greeting)].map(part => part.segment) : [...greeting];
  }, [greeting]);
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = React.useState(still ? parts.length : 0);
  React.useEffect(() => {
    if (still || shown >= parts.length) return;
    // The writing starts once the squirrel has tapped the box.
    const timer = window.setTimeout(() => setShown(count => count + 1), shown === 0 ? 2000 : 55);
    return () => window.clearTimeout(timer);
  }, [shown, parts.length, still]);
  // The chat is fetched while the page is idle, so a tap opens it at once instead of waiting on a download.
  React.useEffect(() => {
    const timer = window.setTimeout(() => onIdle?.(), 1500);
    return () => window.clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ksm-ask-wrap">
      <span className="ksm-ask-peek" aria-hidden="true">
        <span className="ksm-ask-perch"><span className="ksm-ask-body"><Mascot portrait viewBox={PORTRAIT_VIEWBOX} outfit={outfit} mood="happy" animated={false} size={PERCH} eyesClassName="ksm-ask-eyes" /></span></span>
      </span>
      <button type="button" className="ksm-ask" onClick={onOpen} aria-label={tr("ถามเลขากระรอก")}>
        <span className="ksm-ask-text" aria-hidden="true">
          {/* The full line holds the width so nothing moves while it writes. */}
          <span className="ksm-ask-ghost">{greeting}</span>
          <span className="ksm-ask-live">{parts.slice(0, shown).join('')}<i className={shown >= parts.length ? 'is-done' : undefined} /></span>
        </span>
        <span className="ksm-ask-mic" aria-hidden="true"><KsIcon name="mic" size={19} /></span>
        <span className="ksm-ask-go" aria-hidden="true"><KsIcon name="arrowUp" size={18} /></span>
      </button>
      {/* Both paws over the edge, moving with the body; the left one taps toward the words. */}
      <span className="ksm-ask-hands" aria-hidden="true">
        <span className="ksm-ask-paw is-tap"><MascotPaw outfit={outfit} unit={1.5} /></span>
        <span className="ksm-ask-paw is-hold"><MascotPaw outfit={outfit} unit={1.5} /></span>
      </span>
    </div>
  );
}
