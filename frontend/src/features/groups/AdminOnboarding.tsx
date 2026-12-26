import React from 'react';
import { uiSurface } from '../../components/ui/uiStyles';
import { tradeBoard } from '../../../../shared/tradeBoards';
import type { AdminAnalyticsSummary } from '../../../../shared/adminAnalytics';
import { tradeBoards as TRADE_EN } from '../../i18n/en/tradeBoards';
import { GOALS, LEGACY_GOALS, OCCUPATIONS, RECORD_PLACES, WORK_TYPES, type OnboardingAnalytics, type OnboardingSegment } from '../../../../shared/onboarding';

// Welcome Onboarding V1 for the admin (owner brief, 2026-10-28): who signs up (work type, occupation), what they want
// from Krarok, and what each group really does: made a job, a document, an expense, asked เลขา, came back, bought Pro.
// Groups only, never people; the counts come from each account's own records (how many, not what they hold).

const EN: Record<string, string> = {
  freelance: 'Freelance / independent', employee: 'Full-time employee', student: 'Student', business_owner: 'Business owner / agency / production', other: 'Other',
  accounting_office: 'Accounting office / bookkeeper', accounting: 'Accounting / finance',
  content_creator: 'Content creator', video_graphic: 'Video editing / graphics', developer_digital: 'Developer / digital work', marketing: 'Marketing / ads',
  photo_video: 'Photo / video', teacher_coach: 'Teacher / tutor / coach', trade_owner: 'Trade / shop owner', real_estate: 'Property / agent', event: 'Events', construction: 'Contracting / interiors / repairs',
  cashflow_overview: 'Profit this month', receivables: 'Money clients still owe', projects: 'Jobs and projects', documents: 'Quotations, invoices, receipts',
  exploring: 'Not sure, trying it first', record_chat: 'Record income and spending in LINE', receipts: 'Receipts and documents in one place',
  tax: 'Tax and withholding', my_sheet: 'Fill in the sheet or Excel I use', accountant: 'Send the accountant everything monthly',
  google_sheets: 'Google Sheets', excel: 'Excel', notebook: 'Notebook / phone notes', other_app: 'Another accounting app', by_accountant: 'An accountant does it', none: 'Not recording yet',
};
const label = (list: readonly { id: string; label: string }[], id: string, th: boolean) => (th ? list.find(item => item.id === id)?.label.replace(' (โปรดระบุ)', '') : EN[id]) ?? id;
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');

type Copy = (th: string, en: string) => string;
const COLUMNS = (copy: Copy) => [
  { key: 'returned', title: copy('กลับมาใช้', 'Came back') },
  { key: 'project_created', title: copy('สร้างงาน', 'Made a job') },
  { key: 'document_created', title: copy('ออกเอกสาร', 'Made a document') },
  { key: 'expense_created', title: copy('บันทึกรายจ่าย', 'Logged an expense') },
  { key: 'ai_message_sent', title: copy('ใช้เลขา', 'Asked เลขา') },
  { key: 'pro_subscription_activated', title: copy('สมัคร Pro', 'Bought Pro') },
] as const;

function SegmentTable({ title, note, rows, list, total, copy, th }: { title: string; note: string; rows: OnboardingSegment[]; list: readonly { id: string; label: string }[]; total: number; copy: Copy; th: boolean }) {
  const columns = COLUMNS(copy);
  const sorted = [...rows].sort((a, b) => b.accounts - a.accounts);
  return (
    <section className={`${uiSurface} overflow-hidden`} aria-label={title}>
      <div className="border-b border-brand-border/60 px-5 py-4 sm:px-6">
        <h2 className="text-[15px] font-semibold leading-[1.45]">{title}</h2>
        <p className="mt-1 text-xs leading-[1.55] text-brand-muted">{note}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-brand-bg/70 text-xs text-brand-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">{copy('กลุ่ม', 'Group')}</th>
              <th className="px-3 py-3 text-right font-semibold">{copy('บัญชี', 'Accounts')}</th>
              {columns.map(column => <th key={column.key} className="px-3 py-3 text-right font-semibold">{column.title}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-border/60">
            {sorted.map(row => (
              <tr key={row.id}>
                <td className="px-5 py-3 font-medium leading-[1.45]">{label(list, row.id, th)}</td>
                <td className="px-3 py-3 text-right tabular-nums"><span className="font-semibold">{row.accounts}</span><span className="ml-1.5 text-xs text-brand-muted">{share(row.accounts, total)}</span></td>
                {columns.map(column => <td key={column.key} className="px-3 py-3 text-right tabular-nums">{row.accounts ? share(row[column.key], row.accounts) : '–'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SegmentCards({ title, note, rows, list, total, copy, th }: { title: string; note: string; rows: OnboardingSegment[]; list: readonly { id: string; label: string }[]; total: number; copy: Copy; th: boolean }) {
  const columns = COLUMNS(copy);
  return (
    <section aria-label={title} className="space-y-2">
      <div className="px-1"><h2 className="text-[15px] font-semibold leading-[1.45]">{title}</h2><p className="mt-1 text-xs leading-[1.55] text-brand-muted">{note}</p></div>
      {[...rows].sort((a, b) => b.accounts - a.accounts).map(row => (
        <article key={row.id} className={`${uiSurface} p-4`}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 text-[14.5px] font-semibold leading-[1.45]">{label(list, row.id, th)}</p>
            <p className="shrink-0 tabular-nums"><span className="text-[15px] font-semibold">{row.accounts}</span><span className="ml-1 text-xs text-brand-muted">{copy('บัญชี', 'accounts')} · {share(row.accounts, total)}</span></p>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2">
            {columns.map(column => (
              <div key={column.key} className="min-w-0"><dt className="truncate text-[11.5px] leading-[1.45] text-brand-muted">{column.title}</dt><dd className="text-[14px] font-semibold tabular-nums leading-[1.45]">{row.accounts ? share(row[column.key], row.accounts) : '–'}</dd></div>
            ))}
          </dl>
        </article>
      ))}
    </section>
  );
}

/** บอร์ดตามสายงาน (shared/tradeBoards.ts, 2026-12-26): which boards the accounts' own answers point to, and which are put on. */
function TradeBoardCounts({ use, copy, th }: { use: NonNullable<AdminAnalyticsSummary['tradeBoards']>; copy: Copy; th: boolean }) {
  const rows = use.boards.filter(row => row.suits || row.chosen).sort((a, b) => b.chosen - a.chosen || b.suits - a.suits), title = copy('บอร์ดตามสายงาน', 'Boards by line of work');
  const name = (id: string) => { const word = tradeBoard(id)?.label ?? id; return th ? word : TRADE_EN[`trade|${word}`] ?? word; };
  return (
    <section className={`${uiSurface} p-5`} aria-label={title}>
      <h2 className="text-[15px] font-semibold leading-[1.45]">{title}</h2>
      <p className="mt-1 text-xs leading-[1.55] text-brand-muted">{copy(`ใช้บอร์ดที่แนะนำ ${use.chosen} บัญชี · ตั้งสถานะเอง ${use.ownBoard} บัญชี · ยังไม่ทราบสายงาน ${use.unknown} บัญชี`, `${use.chosen} accounts use a ready-made board · ${use.ownBoard} made their own · ${use.unknown} with no known work`)}</p>
      {rows.length ? (
        <ul className="mt-3 divide-y divide-brand-border/60 text-sm">
          {rows.map(row => <li key={row.id} className="flex items-baseline justify-between gap-3 py-2"><span className="min-w-0 break-words leading-[1.5]">{name(row.id)}</span><span className="shrink-0 text-xs tabular-nums text-brand-muted">{copy(`เหมาะกับ ${row.suits} · ใช้แล้ว ${row.chosen} · มีงานแล้ว ${row.working}`, `suits ${row.suits} · in use ${row.chosen} · with jobs ${row.working}`)}</span></li>)}
        </ul>
      ) : <p className="mt-2 text-sm leading-[1.55] text-brand-muted">{copy('ยังไม่มี', 'None yet')}</p>}
    </section>
  );
}

export default function AdminOnboarding({ data, boards, language, mobile = false }: { data: OnboardingAnalytics | undefined; boards?: AdminAnalyticsSummary['tradeBoards']; language: 'th' | 'en'; mobile?: boolean }) {
  const th = language === 'th';
  const copy: Copy = (thText, enText) => (th ? thText : enText);
  if (!data) return <section className={`${uiSurface} p-6 text-sm text-brand-muted`}>{copy('ยังไม่มีข้อมูลแบบสอบถาม', 'No questionnaire data yet')}</section>;
  const answered = data.completed + data.skipped;
  const Segments = mobile ? SegmentCards : SegmentTable;
  const kpis = [
    { label: copy('ตอบครบ', 'Completed'), value: data.completed, detail: share(data.completed, data.eligible) },
    { label: copy('กดข้าม', 'Skipped'), value: data.skipped, detail: share(data.skipped, data.eligible) },
    { label: copy('ยังไม่ได้ตอบ', 'Not answered yet'), value: data.pending, detail: share(data.pending, data.eligible) },
    { label: copy('บัญชีใหม่ที่ถามได้', 'New accounts asked'), value: data.eligible, detail: copy('สมัครตั้งแต่ 28 ต.ค. 2569', 'Signed up since 28 Oct 2026') },
  ];
  const others = [
    { title: copy('รูปแบบงานที่พิมพ์เอง', 'Typed work types'), rows: data.otherWorkTypes },
    { title: copy('สายงานที่พิมพ์เอง', 'Typed occupations'), rows: data.otherOccupations },
  ];
  const note = copy('กลับมาใช้ = ใช้แอป 2 วันขึ้นไปในช่วงที่เลือก · อื่น ๆ นับทั้งหมดที่เคยทำ', 'Came back = used the app on 2+ days in the period · the rest count everything so far');
  return (
    <div className="space-y-4" data-testid="admin-onboarding">
      <div className={`grid gap-3 ${mobile ? 'grid-cols-2' : 'sm:grid-cols-4'}`}>
        {kpis.map(kpi => (
          <article key={kpi.label} className={`${uiSurface} min-w-0 p-4`}>
            <p className="text-xs leading-[1.45] text-brand-muted">{kpi.label}</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums leading-[1.45]">{kpi.value.toLocaleString(th ? 'th-TH' : 'en-US')}</p>
            <p className="text-[11.5px] leading-[1.45] text-brand-muted">{kpi.detail}</p>
          </article>
        ))}
      </div>
      <Segments title={copy('รูปแบบการทำงาน', 'Work type')} note={`${copy('จากคนที่ตอบ', 'Of those who answered')} ${answered.toLocaleString()} ${copy('บัญชี', 'accounts')} · ${note}`}
        rows={data.workTypes} list={WORK_TYPES} total={answered} copy={copy} th={th} />
      <Segments title={copy('สายงาน', 'Occupation')} note={`${copy('เลือกได้หลายข้อ', 'Several per account')} · ${note}`} rows={data.occupations} list={OCCUPATIONS} total={answered} copy={copy} th={th} />
      {boards && <TradeBoardCounts use={boards} copy={copy} th={th} />}
      <Segments title={copy('อยากให้ Krarok ช่วยเรื่องไหน', 'What they want from Krarok')} note={`${copy('เลือกได้หลายข้อ', 'Several per account')} · ${note}`} rows={data.goals} list={GOALS} total={answered} copy={copy} th={th} />
      {(data.legacyGoals ?? []).some(row => row.accounts > 0) && (
        <Segments title={copy('คำตอบชุดเก่า (ก่อน 13 พ.ย.)', 'Earlier answers (before 13 Nov)')} note={copy('ตัวเลือกที่ไม่ได้ถามแล้ว รวมไว้ใน "รู้ว่าเดือนนี้ได้กำไรเท่าไร"', 'Options no longer asked, now part of "profit this month"')}
          rows={data.legacyGoals} list={LEGACY_GOALS} total={answered} copy={copy} th={th} />
      )}
      {data.recordsIn && (
        <Segments title={copy('ตอนนี้จดรายรับรายจ่ายไว้ที่ไหน', 'Where they keep records today')} note={`${copy('เลือก 1 ข้อ · ถามตั้งแต่ 13 พ.ย.', 'One pick · asked since 13 Nov')} · ${copy('จากคนที่ได้คำถามนี้', 'Of those asked')} ${(data.recordsAsked ?? 0).toLocaleString()} ${copy('บัญชี', 'accounts')}`}
          rows={data.recordsIn} list={RECORD_PLACES} total={data.recordsAsked ?? 0} copy={copy} th={th} />
      )}
      <div className={`grid gap-3 ${mobile ? '' : 'sm:grid-cols-2'}`}>
        {others.map(group => (
          <section key={group.title} className={`${uiSurface} p-5`} aria-label={group.title}>
            <h2 className="text-[15px] font-semibold leading-[1.45]">{group.title}</h2>
            {group.rows.length ? (
              <ul className="mt-3 divide-y divide-brand-border/60 text-sm">
                {group.rows.map(row => <li key={row.text} className="flex items-baseline justify-between gap-3 py-2"><span className="min-w-0 break-words leading-[1.5]">{row.text}</span><span className="shrink-0 tabular-nums text-brand-muted">{row.accounts}</span></li>)}
              </ul>
            ) : <p className="mt-2 text-sm leading-[1.55] text-brand-muted">{copy('ยังไม่มี', 'None yet')}</p>}
          </section>
        ))}
      </div>
      <p className="px-1 text-[11px] leading-relaxed text-brand-muted">{copy('นับจากข้อมูลของแต่ละบัญชีเป็นจำนวนเท่านั้น ไม่เปิดดูเนื้อหางาน เอกสาร หรือรายจ่ายของผู้ใช้ และแสดงเป็นกลุ่ม ไม่แสดงรายบุคคล', 'Counted from each account’s records as numbers only; nobody’s jobs, documents or expenses are opened, and only groups are shown.')}</p>
    </div>
  );
}
