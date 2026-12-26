import { CalendarDays, ChartNoAxesGantt, Columns3, Table2 } from 'lucide-react';
import { tr, trc } from '../../i18n/tr';

// One page, งาน, looked at four ways (owner, 2026-12-19: "เอาตารางตรงนั้น ... มาใส่ตรงนี้เลย แล้วก็ให้มันสามารถปรับเป็นบอร์ด ... เป็นปฏิทินได้ด้วย ก็คือ
// เอามารวมกับงานนั่นแหละ"): the table (the list of cards on a phone), the board, the calendar and the timeline. The same switch stands in
// the same place whichever is open. ตารางงาน's old address (/calendar?view=) still opens the other three, so links keep working.

export type WorkView = 'table' | 'board' | 'calendar' | 'timeline';
export const WORK_VIEWS: readonly WorkView[] = ['table', 'board', 'calendar', 'timeline'];
export const isWorkView = (value: string | null | undefined): value is WorkView => WORK_VIEWS.includes(value as WorkView);

const ICONS = { table: Table2, board: Columns3, calendar: CalendarDays, timeline: ChartNoAxesGantt };

export function WorkViewSwitch({ view, onSwitch, phone = false }: { view: WorkView; onSwitch: (view: WorkView) => void; phone?: boolean }) {
  const words: Record<WorkView, string> = { table: phone ? trc("schedule", "รายการ") : trc("view", "ตาราง"), board: tr("คัมบัง"), calendar: tr("ปฏิทิน"), timeline: tr("ไทม์ไลน์") };
  return (
    <div className={phone ? 'ksm-views' : 'ios-seg flex w-fit items-center'} role="tablist" aria-label={tr("มุมมองงาน")}>
      {WORK_VIEWS.map(item => {
        const Icon = ICONS[item];
        return (
          <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => onSwitch(item)} className={phone ? undefined : 'ios-seg-item h-9 gap-1.5 px-3.5 text-[13px]'}>
            {!phone && <Icon className="h-4 w-4" aria-hidden="true" />}{phone ? words[item] : <span className="wb-viewword" data-words={words[item]}>{words[item]}</span>}
          </button>
        );
      })}
    </div>
  );
}
