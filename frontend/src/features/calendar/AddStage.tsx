import React from 'react';
import { Plus } from 'lucide-react';
import { STAGE_LABEL_MAX } from '../../../../shared/workStages';
import { tr } from '../../i18n/tr';
import './board.css';

/** เพิ่มสถานะ: a button that becomes a name to type. `stay` keeps it open for the next one (the board). */
export function AddStage({ onAdd, stay = false, className = '' }: { onAdd: (label: string) => void; stay?: boolean; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const [label, setLabel] = React.useState('');
  const form = React.useRef<HTMLFormElement>(null);
  const close = () => { setOpen(false); setLabel(''); };
  React.useEffect(() => { if (open) form.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  if (!open) return <button type="button" className={`wb-newstage ${className}`} onClick={() => setOpen(true)}><Plus aria-hidden="true" />{tr("เพิ่มสถานะ")}</button>;
  return (
    <form ref={form} className={`wb-newform ${className}`}
      onSubmit={event => { event.preventDefault(); event.stopPropagation(); const typed = label.trim(); if (!typed) return; onAdd(typed); if (stay) setLabel(''); else close(); }}
      onBlur={event => { if (!label.trim() && !event.currentTarget.contains(event.relatedTarget as Node)) close(); }}>
      <input autoFocus value={label} maxLength={STAGE_LABEL_MAX} aria-label={tr("ชื่อสถานะใหม่")} placeholder={tr("เช่น รอลูกค้าตรวจ")} enterKeyHint="done"
        onChange={event => setLabel(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); close(); } }} />
      <button type="submit" disabled={!label.trim()}>{tr("เพิ่ม")}</button>
    </form>
  );
}
