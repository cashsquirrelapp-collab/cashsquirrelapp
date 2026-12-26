import React from 'react';
import { tr, trc } from '../../../i18n/tr';

const TemplatesStage = React.lazy(() => import('./TemplatesStage'));

// The board templates by trade (owner, 2026-12-27: "หน้าเทมเพลตเอาไปไว้ใน landing page ไปทำใหม่สวยๆ ... เรามีเทมเพลตให้เลือกเยอะมาก ไม่ว่าคุณจะเป็นงานไหน คุณสามารถเลือก
// ตามแบบงานของคุณได้เลย ... เอาไว้แทร็กกิ้งงาน ให้มันดูเป็นระบบมากขึ้น"). On a computer after the big board, on a phone right after the problems: the visitor finds their own
// trade before the day of a freelancer.
export function Templates() {
  return (
    <section id="cl-templates" className="v9-tpl" aria-labelledby="cl-templates-title">
      <div className="cl-head">
        <h2 id="cl-templates-title"><span className="gl-nw">{trc('templates', 'กระดานคัมบังสำเร็จรูป')}</span><br /><span className="gl-nw cl-grad">{trc('templates', 'ตามสายอาชีพของคุณ')}</span></h2>
        <p>{[tr('เลือกเทมเพลตตามสายอาชีพ'), tr('ติดตามความคืบหน้าของทุกงาน'), tr('ใช้ได้ทุกแพ็กเกจ')].map(words => <React.Fragment key={words}><span className="gl-nw">{words}</span>{' '}</React.Fragment>)}</p>
      </div>
      <React.Suspense fallback={<div className="v9-wait" aria-hidden="true" />}><TemplatesStage /></React.Suspense>
    </section>
  );
}
