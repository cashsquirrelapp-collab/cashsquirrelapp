import React from 'react';
import type { Job } from '../../../../shared/types';
import { extrasOf, termsUsed } from '../../../../shared/jobExtras';
import { Modal } from '../../components/ui/Modal';
import { JobExtras } from './JobExtras';
import { useSavedLine, type JobEditing } from './JobFields';
import { tr } from '../../i18n/tr';
import './board.css';

// คิดเงินเพิ่ม on its own (owner, 2026-12-19: "มันต้องเข้ามาหลายขั้นตอน ... ทั้งที่หัวข้อมันบอกว่าเป็นตารางงาน มันไม่ใช่แบบว่าเอามาคิดเงิน ... เอาไปไว้ตรงไหนได้บ้าง"):
// opened from where a job's money already is, in หน้างาน and in the money menu of a card of the board, with every งานย่อย of a lot in it.
export function ExtrasDialog({ job, jobs, phone, save, onClose }: {
  job: Job | null; jobs: readonly Job[]; phone: boolean; save: JobEditing['save']; onClose: () => void;
}) {
  const shown = React.useRef<Job | null>(null);
  if (job) shown.current = job;
  const item = job ?? shown.current;
  const { apply, line } = useSavedLine(job, { save, types: [], remindersUsed: () => 0 });
  return (
    <Modal open={Boolean(job)} onClose={onClose} label={tr("คิดเงินเพิ่ม")} width={620}>
      {item && (
        <div className={`wb-pick wb-extrasbox${phone ? ' is-touch' : ''}`} data-testid="extras-dialog">
          <h2>{tr("คิดเงินเพิ่ม")}</h2>
          <p>{item.name}{item.client ? ` · ${item.client}` : ''}</p>
          {/* What it is, where the person lands (owner, 2026-12-22: "คิดเงินเพิ่มคืออะไร"). */}
          <p className="wb-extrasbox-why">{tr("เงินที่เก็บลูกค้าเพิ่มจากราคางาน เช่น แก้งานเกินรอบที่ตกลง หรือชิ้นงานเพิ่ม ยอดจะรวมเข้ามูลค่างานให้เอง")}</p>
          <div className="wb-extrasbox-in">
            <JobExtras key={item.id} job={item} apply={apply} used={on => termsUsed(jobs, on)} phone={phone} start={!extrasOf(item).length} />
          </div>
          {line}
        </div>
      )}
    </Modal>
  );
}
export default ExtrasDialog;
