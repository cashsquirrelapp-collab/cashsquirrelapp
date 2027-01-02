// The plan cards on the landing (owner, 2026-12-08: "เอาแค่ตัวการ์ด" like the app's plans page, not its hero or background).
// Since 3 Jan 2570 (shared/salesSystem.ts): the website is free, and Pro, by the month, has LINE and เลขา. What each gives and leaves out comes from shared/planPitch.ts and the prices from the checkout's own files, so
// the landing never says another price than the checkout.
import React from 'react';
import { AlarmClock, BarChart3, BellRing, Calculator, ChevronRight, FileSpreadsheet, FileText, FolderOpen, KanbanSquare, Layers, MessageCircle, Minus, NotebookPen, PenLine, Receipt } from 'lucide-react';
import { PLAN_PITCH, SOLD_PLANS, type SoldPlan } from '../../../../../shared/planPitch';
import { formatBaht, proPriceDetails } from '../../../../../shared/proPricing';
import { planExamples } from '../../billing/planExamples';
import { keep } from '../v7/keep';
import { SiteSquirrel, type SquirrelPose } from '../v7/SiteSquirrel';
import { tr } from '../../../i18n/tr';
import { FeaturePeek, type FeatureKey } from './FeatureExamples';

type Icon = React.ComponentType<{ size?: number; strokeWidth?: number }>;
const ICONS: Record<SoldPlan, Icon[]> = {
  free: [KanbanSquare, NotebookPen, FileSpreadsheet, FileText, BellRing, FolderOpen, PenLine],
  pro: [Layers, MessageCircle, AlarmClock, Receipt, FileText, BarChart3, Calculator, FolderOpen],
};
const BADGE: Record<SoldPlan, string> = { free: 'ไม่มีค่าใช้จ่าย', pro: 'แนะนำ' };
// The landing's own extra line after the shared pitch (owner, 2026-12-08: the client sign-off link is worth showing here).
const EXTRA: Record<SoldPlan, { text: string; example: FeatureKey }[]> = { free: [{ text: 'ส่งลิงก์ให้ลูกค้าเซ็นยืนยันใบเสนอราคาได้ทันที', example: 'sign' }], pro: [] };
/** A card's lines, and which example each opens (planExamples order, then the extra ones). */
const LINES: Record<SoldPlan, (FeatureKey | null)[]> = { free: ['board', 'cats', 'records', null, null, 'vault'], pro: ['chat', 'alarm', 'slipPro', 'brand', 'report', 'tax', 'vault'] };
const keysOf = (plan: SoldPlan): FeatureKey[] => [...planExamples(plan), ...EXTRA[plan].map(item => item.example)];

/** One squirrel on the whole landing, a pose per plan (owner, 2026-12-22); the app's plans page keeps its outfits. */
const POSE: Record<SoldPlan, SquirrelPose> = { free: 'check', pro: 'baht' };

export function PlanCards({ loginHref }: { loginHref: string; lineHref?: string }) {
  const [peek, setPeek] = React.useState<{ plan: SoldPlan; index: number } | null>(null);
  const closePeek = React.useCallback(() => setPeek(null), []);
  const movePeek = React.useCallback((index: number) => setPeek(current => (current ? { ...current, index } : current)), []);
  const cta = (plan: SoldPlan) => (plan === 'free' ? tr('เริ่มใช้ฟรี') : tr('ทดลอง Pro ฟรี 7 วัน'));
  return (
    <div className="pc6">
      <p className="pc6-hint">{tr('กดที่แต่ละข้อเพื่อดูตัวอย่างว่าใช้งานจริงเป็นอย่างไร')}</p>
      <div className="pc6-cards">
        {SOLD_PLANS.map(plan => {
          const pitch = PLAN_PITCH[plan], keys = keysOf(plan);
          const lines: { text: string; example: FeatureKey | null; lead?: boolean; extra?: boolean }[] = [
            ...(pitch.from ? [{ text: tr(pitch.from), example: null, lead: true }] : []),
            ...pitch.lines.map((line, index) => ({ text: tr(line.text, ...line.args), example: LINES[plan][index] ?? null })),
            ...EXTRA[plan].map(item => ({ text: tr(item.text), example: item.example, extra: true })),
          ];
          return (
            <article key={plan} className={`pc6-card is-${plan}`} data-tier={plan}>
              <div className="pc6-hero">
                <span className="pc6-glow" aria-hidden="true" />
                <SiteSquirrel pose={POSE[plan]} className="pc6-char" />
                <span className="pc6-badge">{tr(BADGE[plan])}</span>
                <h3 className="pc6-name">{plan === 'free' ? tr('ฟรี') : 'Pro'}</h3>
                <p className="pc6-for">{tr(pitch.lead)}</p>
                <p className="pc6-price"><span className="pc6-figure">{formatBaht(plan === 'free' ? 0 : proPriceDetails('month')!.price)}</span>
                  <span className="pc6-per">{tr('/ เดือน')}</span></p>
              </div>
              <ul className="pc6-list">
                {lines.map((line, index) => {
                  const ItemIcon = ICONS[plan][index] ?? FileText;
                  const inner = <><span className="pc6-icon" aria-hidden="true"><ItemIcon size={16} strokeWidth={2.2} /></span><span className="pc6-text">{keep(line.text)}</span></>;
                  return (
                    <li key={line.text} className={line.lead ? 'is-lead' : undefined}>
                      {!line.example ? inner : (
                        <button type="button" className="pc6-peek" onClick={() => setPeek({ plan, index: keys.indexOf(line.example!) })}>
                          {inner}<span className="pc6-see"><span className="pc6-sr">{tr('ดูตัวอย่าง')}</span><ChevronRight size={14} strokeWidth={2.6} aria-hidden="true" /></span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {pitch.without && <ul className="pc6-without">{pitch.without.map(line => <li key={line.text}><Minus size={15} strokeWidth={2.4} aria-hidden="true" /><span>{keep(tr(line.text, ...line.args))}</span></li>)}</ul>}
              <a className="pc6-cta" href={loginHref}>{cta(plan)}</a>
            </article>
          );
        })}
      </div>
      <p className="pc6-note">{tr('สมาชิกใหม่ใช้ Pro ได้ฟรี 7 วัน หลังจากนั้นใช้บนเว็บต่อได้ฟรี')}<br />{tr('Pro สแกนจ่ายได้ทีละเดือน ไม่ต้องผูกบัตร')}</p>
      {peek && <FeaturePeek keys={keysOf(peek.plan)} index={peek.index} onMove={movePeek} onClose={closePeek} ctaHref={loginHref} ctaLabel={cta(peek.plan)} />}
    </div>
  );
}
