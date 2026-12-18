import { Check } from 'lucide-react';
import { NO_STAGE, SENT_STAGE, stageTone } from '../../../../shared/workStages';
import { tr } from '../../i18n/tr';
import './board.css';

/** The name to show: the board's own two groups in the language of the page, the person's words as they typed them. */
export const stageWords = (stage: { id: string; label: string }) => (stage.id === NO_STAGE || stage.id === SENT_STAGE ? tr(stage.label) : stage.label);

/** A status as it is seen everywhere: its name on its own colour. */
export function StageTag({ stage, className = '' }: { stage: { id: string; label: string; tone?: number }; className?: string }) {
  return <span className={`wb-tag wb-tone is-${stageTone(stage)} ${className}`}>{stage.id === SENT_STAGE && <Check aria-hidden="true" />}<span>{stageWords(stage)}</span></span>;
}
