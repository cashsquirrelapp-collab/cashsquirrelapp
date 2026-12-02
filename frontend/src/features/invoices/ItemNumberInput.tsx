import React, { useEffect, useState } from 'react';
import NumberInput from '../../components/ui/NumberInput';

// A number on a document line (quantity, unit price, discount) that can be left empty (owner, 2026-12-02: "ถ้ากูไม่ใส่
// จำนวนมึงก็ไม่ควรมีเลข0มา มันลบเลข0ไม่ได้"). The field keeps what was typed; the line keeps a number: empty means
// `toValue('')` (0 for amounts, 1 for quantity). A zero is never written into the field by itself, so typing never
// lands beside a stuck "0" (typing 500 in front of it gave 5000, the "discount that adds" the owner saw).

type Props = Omit<React.ComponentProps<typeof NumberInput>, 'value' | 'onChange' | 'allowNegative'> & {
  value: number;
  onValue: (value: number) => void;
  /** The line's number for what is typed; '' when empty. */
  toValue?: (raw: string) => number;
};

export const amountValue = (raw: string): number => { const n = parseFloat(raw); return Number.isFinite(n) && n > 0 ? n : 0; };
export const quantityValue = (raw: string): number => { const n = parseFloat(raw); return Number.isFinite(n) && n > 0 ? n : 1; };

const shown = (value: number, toValue: (raw: string) => number) => (value === toValue('') && value === 0) || !Number.isFinite(value) ? '' : String(value);

export default function ItemNumberInput({ value, onValue, toValue = amountValue, ...rest }: Props) {
  const [text, setText] = useState(() => shown(value, toValue));
  // The line changed from elsewhere (a draft from เลขา, a copied document, a new row): show its number.
  useEffect(() => {
    if (toValue(text) !== value) setText(shown(value, toValue));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <NumberInput {...rest} value={text} allowNegative={false} onChange={raw => { setText(raw); onValue(toValue(raw)); }} />;
}
