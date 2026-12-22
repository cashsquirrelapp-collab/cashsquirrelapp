import { Mascot, type MascotAction, type MascotMood } from '../../../components/mascot/Mascot';
import './v7.css';

// The landing's one เลขากระรอก: the app's own squirrel (components/mascot/Mascot.tsx), as it is. Owner, 2026-12-22, after a version drawn
// for this page: "Don't draw a new squirrel. Go back to our original squirrel mascot, the one the app already uses ... use that same
// squirrel everywhere on the landing page". So nothing is drawn here: four of its own moods and actions, always without the
// headset, whose ear cup covers the shoulder and makes the raised paw look cut off.
// Its size comes from the stylesheet (--sq), so one place may show it larger on computers.
export type SquirrelPose = 'wave' | 'stand' | 'check' | 'baht';
export const POSES: Record<SquirrelPose, { mood: MascotMood; action: MascotAction }> = {
  wave: { mood: 'wave', action: 'wave' },
  stand: { mood: 'happy', action: 'idle' },
  check: { mood: 'happy', action: 'hold-check' },
  baht: { mood: 'happy', action: 'hold-baht' },
};

export function SiteSquirrel({ pose, className = '' }: { pose: SquirrelPose; className?: string }) {
  return <span className={`v7-sq ${className}`} data-pose={pose} aria-hidden="true"><Mascot {...POSES[pose]} outfit="none" size={200} /></span>;
}
