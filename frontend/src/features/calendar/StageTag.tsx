import { Check } from 'lucide-react';
import { NO_STAGE, NO_STAGE_LABEL, SENT_LABEL, SENT_STAGE, stageTone } from '../../../../shared/workStages';
import { formatCurrency } from '../../utils';
import { tr } from '../../i18n/tr';
import './stageTones.css';

/** The name to show: the board's own two groups in the language of the page while they keep their usual names, the person's words as they typed them. */
export const stageWords = (stage: { id: string; label: string }) => ((stage.id === NO_STAGE && stage.label === NO_STAGE_LABEL) || (stage.id === SENT_STAGE && stage.label === SENT_LABEL) ? tr(stage.label) : stage.label);

/** A status as it is seen everywhere: its name on its own colour. */
export function StageTag({ stage, className = '' }: { stage: { id: string; label: string; tone?: number }; className?: string }) {
  return <span className={`wb-tag wb-tone is-${stageTone(stage)} ${className}`}>{stage.id === SENT_STAGE && <Check aria-hidden="true" />}<span>{stageWords(stage)}</span></span>;
}

/** The money a job gets when it is moved to this status, beside its name; nothing without one. */
export function StageCharge({ stage }: { stage: { charge?: number } }) {
  return stage.charge ? <em className="wb-charge" title={tr("คิดเงินเพิ่มเมื่อย้ายมาสถานะนี้")}>+{formatCurrency(stage.charge)}</em> : null;
}
