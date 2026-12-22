import React from 'react';
import { Plus } from 'lucide-react';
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
