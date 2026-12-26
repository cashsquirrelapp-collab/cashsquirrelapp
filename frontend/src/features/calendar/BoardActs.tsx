import React from 'react';
import { LayoutTemplate, Palette, Plus } from 'lucide-react';
import { PAID_STAGE, SENT_STAGE, stageTone, type WorkStage } from '../../../../shared/workStages';
import { tr } from '../../i18n/tr';

// The two buttons over ตารางงาน's board, table and timeline (owner, 2026-12-22: "ปุ่มเพิ่มหรือจัดการสถานะมันยังไม่เทคโนโลยีมันยังไม่แกมพอ"):
// both glass pills. จัดการสถานะ wears the board's first three colours, so it shows what it opens; เพิ่มงาน is the brand's orange with a white plus.

export function ManageStagesButton({ stages, onClick }: { stages: readonly WorkStage[]; onClick: () => void }) {
  return <button type="button" className="wb-act" onClick={onClick}><span className="wb-act-dots" aria-hidden="true">{[...stages, { id: SENT_STAGE }, { id: PAID_STAGE }].slice(0, 3).map(stage => <i key={stage.id} className={`wb-tone is-${stageTone(stage)}`} />)}</span>{tr("จัดการสถานะ")}</button>;
}

export function AddJobButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="wb-act is-add" onClick={onClick}><i aria-hidden="true"><Plus /></i>{tr("เพิ่มงาน")}</button>;
}

/** แต่งบอร์ด where no picture stands yet (owner, 2026-12-24: "ใส่ปุ่มแต่งบอร์ดให้"): in each view's bar on a computer, in the header's tools on a
 *  phone. Once there is a picture, the picture carries its own. */
export function DressButton({ onClick, phone = false }: { onClick: () => void; phone?: boolean }) {
  return phone
    ? <button type="button" className="ksm-toolbtn" onClick={onClick} aria-label={tr("แต่งบอร์ด")}><Palette size={20} strokeWidth={1.9} aria-hidden="true" /></button>
    : <button type="button" className="wb-act is-dress" onClick={onClick} title={tr("แต่งบอร์ด")}><Palette aria-hidden="true" /><span>{tr("แต่งบอร์ด")}</span></button>;
}

/** เทมเพลต beside it, in every view (owner, 2026-12-26: "หยน้าเทมเพจยุไหนกูหาไม่เจอ ... เพิ่มปุ่มเทมเพลตด้วย"): the board templates by trade were behind จัดการสถานะ for
 *  whoever already had statuses. */
export function TemplatesButton({ onClick, phone = false }: { onClick: () => void; phone?: boolean }) {
  return phone
    ? <button type="button" className="ksm-toolbtn" onClick={onClick} aria-label={tr("เทมเพลต")}><LayoutTemplate size={20} strokeWidth={1.9} aria-hidden="true" /></button>
    : <button type="button" className="wb-act" onClick={onClick}><LayoutTemplate aria-hidden="true" />{tr("เทมเพลต")}</button>;
}
