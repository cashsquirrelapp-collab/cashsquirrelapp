// Every feature, by topic, for visitors who want the details after the story above (owner, 2026-12-08: "ทำหมวดฟีเจอร์
// ต่างๆอีกมากมาย ... โชว์ได้เต็มที่เลย แต่ว่าต้องทำเป็นหมวดไป"). Laid out after the reference the owner sent
// (fastwork.com/selling): a plain list on the left where the line chosen is larger and dark, a large example of the real
// thing on the right. The examples and what each plan gets are the plan cards' (FeatureExamples.tsx, from shared/plans.ts),
// so this part never says more than a plan gives. Phones: the example opens under the line chosen.
import React from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CalendarDays, Check, ChevronDown, HandCoins, MonitorSmartphone, PiggyBank, X } from 'lucide-react';
import type { PlanTier } from '../../../../../shared/plans';
import { tr, T } from '../../../i18n/tr';
import { FEATURES, type FeatureKey } from './FeatureExamples';
import './featureShowcase.css';

const GROUPS: { name: string; keys: FeatureKey[] }[] = [
  { name: T('จดรายรับรายจ่าย'), keys: ['chat', 'slip', 'records', 'import'] },
  { name: T('เอกสาร'), keys: ['docs', 'sign', 'brand', 'vault'] },
  { name: T('เตือนและตามเงิน'), keys: ['remind', 'chase'] },
  { name: T('สรุปและภาษี'), keys: ['monthly', 'report', 'tax'] },
];
/** Things every plan has that need no example of their own. */
const EXTRAS = [
  { icon: CalendarDays, text: T('ปฏิทินเงินเข้า') },
  { icon: HandCoins, text: T('รับเงินบางส่วนหรือแบ่งงวด') },
  { icon: PiggyBank, text: T('เป้าหมายเก็บเงิน') },
  { icon: MonitorSmartphone, text: T('ใช้ได้ทั้งคอม iPad มือถือ และ LINE') },
];
const TIERS: [PlanTier, string][] = [['free', 'Free'], ['plus', 'Plus'], ['pro', 'Pro']];
const WIDE = '(min-width: 900px)';

function useMedia(query: string) {
  const [match, setMatch] = React.useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  React.useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setMatch(list.matches);
    change();
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, [query]);
  return match;
}

/** Which plans have it, as on the plan cards' example window. */
function PlanValues({ feature }: { feature: (typeof FEATURES)[FeatureKey] }) {
  return (
    <div className="fs6-plans">
      <span className="fs6-plans-label">{tr(feature.row)}</span>
      <dl>
        {TIERS.map(([tier, name]) => {
          const value = feature.values[tier];
          return (
            <div key={tier} className={value === false ? 'is-no' : undefined}>
              <dt>{name}</dt>
              <dd>{value === true ? <><Check size={15} strokeWidth={3} aria-hidden="true" />{tr('มี')}</> : value === false ? <><X size={15} strokeWidth={3} aria-hidden="true" />{tr('ไม่มี')}</> : tr(value)}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function FeatureShowcase() {
  const [group, setGroup] = React.useState(0);
  const [pick, setPick] = React.useState<FeatureKey>(GROUPS[0].keys[0]);
  const wide = useMedia(WIDE);
  const root = React.useRef<HTMLDivElement>(null);
  const keys = GROUPS[group].keys;
  const choose = (at: number) => { setGroup(at); setPick(GROUPS[at].keys[0]); };
  const open = (key: FeatureKey, button: HTMLElement) => {
    setPick(key);
    if (wide) return;
    // Phones: the line above may close and move this one up; keep it on screen.
    window.requestAnimationFrame(() => {
      const top = button.getBoundingClientRect().top;
      if (top < 80 || top > window.innerHeight * 0.7) button.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  };
  // The page's scroll motions are measured once; when this part changes height (a phone opening a line, an example
  // loading), they are measured again so the parts below still start where they should.
  React.useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let height = el.offsetHeight, timer = 0;
    const watch = new ResizeObserver(() => {
      if (Math.abs(el.offsetHeight - height) < 2) return;
      height = el.offsetHeight;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    });
    watch.observe(el);
    return () => { watch.disconnect(); window.clearTimeout(timer); };
  }, []);
  const feature = FEATURES[pick];
  return (
    <div className="cs6 cs6-inline fs6" ref={root}>
      <div className="fs6-groups" role="group" aria-label={tr('หมวดฟีเจอร์')}>
        {GROUPS.map((item, at) => (
          <button key={item.name} type="button" className={at === group ? 'is-on' : undefined} aria-pressed={at === group} onClick={() => choose(at)}>
            {tr(item.name)}
          </button>
        ))}
      </div>
      <div className="fs6-body">
        <ul className="fs6-list">
          {keys.map(key => {
            const item = FEATURES[key];
            const on = key === pick;
            return (
              <li key={key} className={on ? 'is-on' : undefined}>
                <button type="button" aria-expanded={on} aria-controls={`fs6-more-${key}`} onClick={event => open(key, event.currentTarget)}>
                  <span>{tr(item.title)}</span><ChevronDown size={22} strokeWidth={2.2} aria-hidden="true" />
                </button>
                <div className="fs6-more" id={`fs6-more-${key}`} aria-hidden={!on} inert={!on}>
                  <div className="fs6-more-in">
                    <div className="fs6-more-body">
                      <p>{tr(item.about)}</p>
                      <PlanValues feature={item} />
                      {on && !wide ? <div className="fs6-stage is-inline">{item.example()}</div> : null}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {wide ? <div className="fs6-stage" key={pick}>{feature.example()}</div> : null}
      </div>
      <div className="fs6-extra">
        <span className="fs6-extra-label">{tr('และยังมี')}</span>
        {EXTRAS.map(({ icon: Icon, text }) => <span key={text} className="fs6-chip"><Icon size={17} strokeWidth={2.2} aria-hidden="true" />{tr(text)}</span>)}
      </div>
    </div>
  );
}
