import { Eye, EyeOff } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { toggleMoneyHidden, useMoneyHidden } from '../../moneyPrivacy';

/** The eye: covers every amount in the app, and shows them again (moneyPrivacy.ts). */
export function MoneyEye({ className }: { className: string }) {
  const hidden = useMoneyHidden();
  const label = hidden ? tr("แสดงยอดเงิน") : tr("ซ่อนยอดเงิน");
  const Icon = hidden ? EyeOff : Eye;
  return (
    <button type="button" className={className} onClick={toggleMoneyHidden} aria-label={label} title={label} aria-pressed={hidden} data-testid="money-eye">
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
