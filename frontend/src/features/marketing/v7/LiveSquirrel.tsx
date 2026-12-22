import React from 'react';
import { Mascot, type MascotAction } from '../../../components/mascot/Mascot';
import { gsap, MOTION, ScrollTrigger, useGSAP } from './motion';
import { POSES, type SquirrelPose } from './SiteSquirrel';

/** How it comes in: climbing up from behind the phone it stands on, walking along the edge as the page scrolls (it stops when the finger
 *  stops), or a jump where it stands. */
export type SquirrelEntrance = 'climb' | 'walk' | 'jump';
const JUMP = 680;

/** The app's own squirrel, moving: its walk, its jump and its poses are Mascot.tsx's, only where it stands is moved here.
 *  A new pose is taken with a jump, and so is a tap. With reduced motion it stands in its pose from the start. */
export function LiveSquirrel({ pose, enter, className = '' }: { pose: SquirrelPose; enter: SquirrelEntrance; className?: string }) {
  const box = React.useRef<HTMLSpanElement>(null);
  const timer = React.useRef(0);
  const [act, setAct] = React.useState<Extract<MascotAction, 'walk' | 'jump'> | null>(null);
  const play = React.useCallback((next: 'walk' | 'jump', ms: number) => {
    if (!window.matchMedia(MOTION).matches) return;
    window.clearTimeout(timer.current);
    setAct(next);
    timer.current = window.setTimeout(() => setAct(null), ms);
  }, []);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const first = React.useRef(true);
  React.useEffect(() => { if (first.current) first.current = false; else play('jump', JUMP); }, [pose, play]);

  useGSAP(() => {
    const el = box.current, ground = el?.parentElement;
    if (!el || !ground) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      if (enter === 'climb') {
        el.classList.add('is-behind');
        gsap.set(el, { yPercent: 98 });
        ScrollTrigger.create({ trigger: ground, start: 'top 74%', once: true, onEnter: () => {
          gsap.to(el, { yPercent: 0, duration: 0.5, ease: 'back.out(1.7)', onComplete: () => { el.classList.remove('is-behind'); play('jump', JUMP); } });
        } });
        return () => el.classList.remove('is-behind');
      }
      if (enter === 'walk') {
        let there = false;
        gsap.fromTo(el, { x: () => -Math.max(0, el.offsetLeft - 14) }, { x: 0, ease: 'none',
          onUpdate() { if (this.progress() < 1) { there = false; play('walk', 200); } else if (!there) { there = true; play('jump', JUMP); } },
          scrollTrigger: { trigger: ground, start: 'top 86%', end: 'top 34%', scrub: 0.5, invalidateOnRefresh: true } });
        return;
      }
      ScrollTrigger.create({ trigger: el, start: 'top 84%', once: true, onEnter: () => play('jump', JUMP) });
    });
    return () => mm.revert();
  }, { dependencies: [enter], revertOnUpdate: true });

  const { mood, action } = POSES[pose];
  return <span ref={box} className={`v7-sq ${className}`} data-pose={pose} data-act={act ?? undefined} aria-hidden="true" onClick={() => play('jump', JUMP)}><Mascot mood={mood} action={act ?? action} outfit="none" size={200} /></span>;
}
