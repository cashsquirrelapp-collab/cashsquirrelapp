import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { AnalyticsRange } from '../../../../shared/adminAnalytics';
import { LINE_STATUSES, sentOf, type LineActivitySummary, type LineStatus, type LineUser } from '../../../../shared/lineActivity';
import { SkeletonBlock } from '../../components/ui/AppLoadingSkeleton';
import { uiSurface } from '../../components/ui/uiStyles';
import { adminActivityApi } from '../../services/broadcast';
import { MobileSheet } from '../mobile/MobileHome';
import { KsIcon } from '../mobile/icons';
import { Avatar } from './AdminActivity';
import { planLabels } from './adminLabels';
import './adminActivity.css';

// The admin page's ผู้ใช้ LINE view (owner, 2026-12-08: "ผู้ใช้ LINE กูอยากรู้ว่ามันมีคนมาแอคทีฟไหม ... กูอยากระบุได้เลย
// แต่ละคนเลยว่า ... ไม่แอคทีฟอะไรยังไงเท่าไหร่พิมพ์ไหม"). Each person linked to LINE: when they last wrote, on how many
// days, what they sent (typed, pictures, files, voice, taps) and how often เลขา answered with AI. Counts only: the words
// people send are never kept. Computers and iPads get a table and a side panel; phones a list and a sheet.

type Copy = (th: string, en: string) => string;
type Filter = LineStatus | 'all';

const STATUS: Record<LineStatus, [string, string]> = {
  today: ['ใช้วันนี้', 'Used today'], week: ['ใช้ใน 7 วัน', 'Within 7 days'], month: ['ห่างหาย 8–30 วัน', 'Away 8–30 days'],
  quiet: ['หายไปเกิน 30 วัน', 'Away 30+ days'], silent: ['เชื่อมแล้ว ยังไม่เคยพิมพ์', 'Linked, never wrote'], blocked: ['บล็อกหรือลบเพื่อนแล้ว', 'Blocked or removed'],
};
const FILTERS: Filter[] = ['all', ...LINE_STATUSES];

function relative(at: string | null, now: number, copy: Copy, locale: string): string {
  if (!at) return copy('ยังไม่เคยส่งข้อความ', 'Never wrote');
  const minutes = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  if (minutes < 2) return copy('เมื่อสักครู่', 'Just now');
  if (minutes < 60) return copy(`${minutes} นาทีที่แล้ว`, `${minutes} min ago`);
  const hours = Math.round(minutes / 60);
  if (hours < 24) return copy(`${hours} ชั่วโมงที่แล้ว`, `${hours} h ago`);
  const days = Math.round(hours / 24);
  if (days === 1) return copy('เมื่อวาน', 'Yesterday');
  return copy(`${days.toLocaleString(locale)} วันที่แล้ว`, `${days} days ago`);
}

function StatusChip({ status, copy }: { status: LineStatus; copy: Copy }) {
  return <span className={`aact-status is-${status}`}><i aria-hidden="true" />{copy(...STATUS[status])}</span>;
}

/** Messages and taps per day over the last two weeks, one bar a day. */
function Spark({ values, copy }: { values: number[]; copy: Copy }) {
  const max = Math.max(1, ...values);
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <span className="aline-spark" role="img" aria-label={copy(`14 วันล่าสุด รวม ${total} ครั้ง`, `Last 14 days, ${total} in all`)}>
      {values.map((value, index) => <i key={index} className={value ? 'is-on' : ''} style={{ height: `${value ? Math.max(18, (value / max) * 100) : 8}%` }} />)}
    </span>
  );
}

/** People who used LINE each day of the range (one hue; the count of what they sent is on hover). */
function DailyBars({ data, copy, locale, compact = false }: { data: LineActivitySummary; copy: Copy; locale: string; compact?: boolean }) {
  const max = Math.max(1, ...data.daily.map(day => day.people));
  const label = (date: string) => new Date(`${date}T12:00:00+07:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const first = data.daily[0]?.date; const last = data.daily[data.daily.length - 1]?.date;
  return (
    <div className={`aline-daily${compact ? ' is-compact' : ''}`}>
      <div className="aline-daily-bars" role="list" aria-label={copy('จำนวนคนที่ใช้ LINE ในแต่ละวัน', 'People using LINE each day')}>
        {data.daily.map(day => (
          <span key={day.date} role="listitem" className="aline-daily-col"
            title={copy(`${label(day.date)} · ${day.people} คน · ส่งมา ${day.sent} ข้อความ`, `${label(day.date)} · ${day.people} people · ${day.sent} messages`)}
            aria-label={copy(`${label(day.date)} ${day.people} คน ส่งมา ${day.sent} ข้อความ`, `${label(day.date)} ${day.people} people ${day.sent} messages`)}>
            <i style={{ height: `${day.people ? Math.max(6, (day.people / max) * 100) : 0}%` }} />
          </span>
        ))}
      </div>
      {first && last && <div className="aline-daily-axis" aria-hidden="true"><span>{label(first)}</span><span>{copy(`สูงสุด ${max.toLocaleString(locale)} คน`, `Peak ${max} people`)}</span><span>{label(last)}</span></div>}
    </div>
  );
}

function Detail({ user, data, copy, lang, locale, now }: { user: LineUser; data: LineActivitySummary; copy: Copy; lang: 0 | 1; locale: string; now: number }) {
  const when = (at: string) => new Date(at).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const n = (value: number) => value.toLocaleString(locale);
  const rows: [string, string][] = [
    [copy('ส่งล่าสุด', 'Last message'), user.lastAt ? `${relative(user.lastAt, now, copy, locale)} · ${when(user.lastAt)}` : copy('ยังไม่เคยส่งข้อความ', 'Never wrote')],
    [copy('วันที่ใช้', 'Days used'), copy(`${user.activeDays} จาก ${data.range} วัน`, `${user.activeDays} of ${data.range} days`)],
    [copy('พิมพ์ข้อความ', 'Typed'), copy(`${n(user.counts.typed)} ข้อความ`, `${n(user.counts.typed)} messages`)],
    [copy('ส่งรูปหรือวิดีโอ', 'Pictures or video'), n(user.counts.pictures)],
    [copy('ส่งไฟล์', 'Files'), n(user.counts.files)],
    [copy('ข้อความเสียง', 'Voice messages'), n(user.counts.voice)],
    [copy('สติกเกอร์', 'Stickers'), n(user.counts.stickers)],
    [copy('กดปุ่มในการ์ด', 'Button taps'), n(user.counts.taps)],
    [copy('เลขาตอบด้วย AI', 'AI answers'), user.ai.answers ? copy(`${n(user.ai.answers)} ครั้ง · ${n(user.ai.tokens)} โทเคน`, `${n(user.ai.answers)} · ${n(user.ai.tokens)} tokens`) : '—'],
  ];
  return (
    <div className="aact-detail">
      <div className="aact-detail-tags"><StatusChip status={user.status} copy={copy} /><span className="aact-plan">{planLabels[user.plan][lang]}</span><small>{user.publicId}</small></div>
      {user.email && <p className="aact-note">{user.email}</p>}
      <dl className="aact-facts">{rows.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
      <p className="aact-subhead">{copy('14 วันล่าสุด', 'Last 14 days')}</p>
      <Spark values={user.spark} copy={copy} />
    </div>
  );
}

export default function AdminLineActivity({ userId, range, revision = 0, language, mobile = false }: {
  userId: string; range: AnalyticsRange; revision?: number; language: 'th' | 'en'; mobile?: boolean;
}) {
  const copy: Copy = (th, en) => (language === 'th' ? th : en);
  const lang: 0 | 1 = language === 'th' ? 0 : 1;
  const locale = language === 'th' ? 'th-TH' : 'en-GB';
  const [data, setData] = useState<LineActivitySummary | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    adminActivityApi.line(userId, range, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setData(result); setNow(Date.now()); } })
      .catch(cause => { if (!controller.signal.aborted) setError((cause as Error).message); });
    return () => controller.abort();
  }, [userId, range, revision]);

  const counts = useMemo(() => {
    const by = Object.fromEntries(LINE_STATUSES.map(status => [status, 0])) as Record<LineStatus, number>;
    for (const user of data?.users ?? []) by[user.status] += 1;
    return by;
  }, [data]);
  const users = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (data?.users ?? []).filter(user => (filter === 'all' || user.status === filter) && (!text || `${user.displayName} ${user.publicId} ${user.email ?? ''}`.toLowerCase().includes(text)));
  }, [data, filter, query]);
  const user = data?.users.find(item => item.userId === selected) ?? null;
  const n = (value: number) => value.toLocaleString(locale);
  const day = (date: string) => new Date(`${date}T12:00:00+07:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const notes = data ? [
    data.countingSince
      ? copy(`จำนวนข้อความเริ่มนับตั้งแต่ ${day(data.countingSince)} ก่อนหน้านั้นเห็นเฉพาะวันที่เข้ามาใช้`, `Message counts start ${day(data.countingSince)}; before that only the days used are known.`)
      : copy('จำนวนข้อความเริ่มนับตั้งแต่รุ่นนี้ ก่อนหน้านั้นเห็นเฉพาะวันที่เข้ามาใช้', 'Message counts start with this release; before that only the days used are known.'),
    copy('นับเฉพาะจำนวนและชนิดของข้อความ ไม่เก็บเนื้อหาที่ผู้ใช้พิมพ์', 'Only the number and kind of messages are counted; what people write is not kept.'),
  ] : [];
  const unlinkedLine = data && data.totals.unlinked.people > 0
    ? copy(`เพื่อน LINE ที่ยังไม่ได้เชื่อมบัญชี ${n(data.totals.unlinked.people)} คน ส่งมา ${n(data.totals.unlinked.sent)} ข้อความในช่วงนี้`, `${n(data.totals.unlinked.people)} LINE friends without a linked account sent ${n(data.totals.unlinked.sent)} messages in this period`)
    : null;
  const tiles = data ? [
    { key: 'linked', th: 'เชื่อม LINE แล้ว', en: 'Linked to LINE', value: data.totals.linked, detail: copy(`บล็อกแล้ว ${n(data.totals.blocked)} · ยังไม่เคยพิมพ์ ${n(data.totals.silent)}`, `${n(data.totals.blocked)} blocked · ${n(data.totals.silent)} never wrote`) },
    { key: 'active', th: 'ใช้ใน 7 วัน', en: 'Used within 7 days', value: data.totals.active7, detail: copy(`วันนี้ ${n(data.totals.activeToday)} คน · ใน ${data.range} วัน ${n(data.totals.activeRange)} คน`, `${n(data.totals.activeToday)} today · ${n(data.totals.activeRange)} in ${data.range} days`) },
    { key: 'sent', th: `ข้อความที่ส่งมา (${data.range} วัน)`, en: `Messages sent (${data.range} days)`, value: data.totals.sent, detail: copy(`พิมพ์ ${n(data.totals.typed)} · รูป ${n(data.totals.pictures)} · กดปุ่ม ${n(data.totals.taps)}`, `${n(data.totals.typed)} typed · ${n(data.totals.pictures)} pictures · ${n(data.totals.taps)} taps`) },
    { key: 'ai', th: 'เลขาตอบด้วย AI', en: 'AI answers', value: data.totals.aiAnswers, detail: copy(`ใน ${data.range} วันล่าสุด`, `Last ${data.range} days`) },
  ] : [];
  const filterLabel = (key: Filter) => (key === 'all' ? copy(`ทั้งหมด ${data?.users.length ?? ''}`.trim(), `All ${data?.users.length ?? ''}`.trim()) : `${copy(...STATUS[key])} ${counts[key]}`);
  const failed = error && <div role="alert" className={mobile ? 'ksm-empty ksm-admin-error' : 'rounded-2xl border border-red-300/60 bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-300'}>{mobile ? <><h3>{copy('โหลดข้อมูลผู้ใช้ LINE ไม่สำเร็จ', 'Could not load LINE users')}</h3><p>{error}</p></> : error}</div>;
  const lastLine = (item: LineUser) => item.lastAt ? relative(item.lastAt, now, copy, locale) : copy('ยังไม่เคยส่งข้อความ', 'Never wrote');

  if (mobile) {
    return (
      <div className="aact aline is-mobile" data-testid="admin-line-activity">
        {failed}
        {!data && !error && <SkeletonBlock className="mt-3 h-48 w-full rounded-2xl" />}
        {data && (
          <>
            <section className="ksm-metrics" aria-label={copy('สรุปผู้ใช้ LINE', 'LINE summary')}>
              {tiles.map(tile => <div key={tile.key} className="ksm-metric"><small>{copy(tile.th, tile.en)}</small><b>{n(tile.value)}</b></div>)}
            </section>
            <section className="ksm-panel ksm-admin-card" aria-label={copy('คนที่ใช้ LINE ต่อวัน', 'People using LINE each day')}>
              <div className="ksm-admin-cardhead"><b>{copy('คนที่ใช้ LINE ต่อวัน', 'People using LINE each day')}</b><small>{copy(`${data.range} วันล่าสุด`, `Last ${data.range} days`)}</small></div>
              <DailyBars data={data} copy={copy} locale={locale} compact />
            </section>
            <div className="ksm-search">
              <KsIcon name="search" />
              <input type="text" inputMode="search" autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} placeholder={copy('ค้นหาชื่อหรือ Public ID', 'Search name or public ID')} aria-label={copy('ค้นหาผู้ใช้ LINE', 'Search LINE users')} />
              {query && <button type="button" className="ksm-search-clear" onClick={() => setQuery('')} aria-label={copy('ล้างคำค้น', 'Clear search')}><KsIcon name="close" size={17} /></button>}
            </div>
            <div className="ksm-chips ksm-admin-chips" role="tablist" aria-label={copy('กรองตามการใช้งาน', 'Filter by activity')}>
              {FILTERS.filter(key => key === 'all' || counts[key] > 0 || key === filter).map(key => <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>{filterLabel(key)}</button>)}
            </div>
            {users.length ? (
              <div className="ksm-list ksm-moneylist" style={{ marginTop: 0 }}>
                {users.map(item => (
                  <button key={item.userId} type="button" onClick={() => setSelected(item.userId)} aria-label={`${item.displayName} ${copy(...STATUS[item.status])}`}>
                    <Avatar name={item.displayName} url={item.avatarUrl} className={`ksm-list-icon ksm-admin-initial aact-initial is-${item.status}`} />
                    <span className="ksm-grow"><b>{item.displayName}</b><p>{lastLine(item)} · {copy(`พิมพ์ ${n(item.counts.typed)}`, `${n(item.counts.typed)} typed`)}</p></span>
                    <span className="ksm-admin-side"><strong>{n(sentOf(item.counts) + item.counts.taps)}</strong><small>{copy('ครั้ง', 'times')}</small></span>
                  </button>
                ))}
              </div>
            ) : <div className="ksm-empty"><h3>{copy('ไม่มีผู้ใช้ในกลุ่มนี้', 'No one here')}</h3></div>}
            {unlinkedLine && <p className="ksm-micro">{unlinkedLine}</p>}
            <p className="ksm-micro">{notes.join(' · ')}</p>
          </>
        )}
        {user && data && (
          <MobileSheet title={user.displayName} onClose={() => setSelected(null)}>
            <Detail user={user} data={data} copy={copy} lang={lang} locale={locale} now={now} />
          </MobileSheet>
        )}
      </div>
    );
  }

  return (
    <div className="aact aline space-y-4" data-testid="admin-line-activity">
      {failed}
      {!data && !error && <div className={`${uiSurface} p-5`}><SkeletonBlock className="h-5 w-48" /><SkeletonBlock className="mt-6 h-56 w-full" /></div>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map(tile => (
              <div key={tile.key} className={`${uiSurface} min-w-0 p-4`}>
                <span className="block text-[13px] leading-relaxed text-brand-muted">{copy(tile.th, tile.en)}</span>
                <span className="mt-1.5 block text-2xl font-semibold tabular-nums text-brand-text">{n(tile.value)}</span>
                <span className="mt-1 block text-[11px] leading-relaxed text-brand-muted">{tile.detail}</span>
              </div>
            ))}
          </div>

          <section className={`${uiSurface} p-5 sm:p-6`}>
            <h2 className="text-[15px] font-semibold">{copy('คนที่ใช้ LINE ต่อวัน', 'People using LINE each day')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy(`${data.range} วันล่าสุด · ชี้ที่แท่งเพื่อดูจำนวนข้อความของวันนั้น`, `Last ${data.range} days · point at a bar for that day's messages`)}</p>
            <DailyBars data={data} copy={copy} locale={locale} />
          </section>

          <section className={`${uiSurface} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border/60 p-5">
              <div><h2 className="text-[15px] font-semibold">{copy('รายคน', 'People')}</h2><p className="mt-1 text-xs text-brand-muted">{copy(`พบ ${n(users.length)} คน · เรียงจากที่ส่งมามากที่สุด`, `${users.length} people · most messages first`)}</p></div>
              <label className="relative block w-full sm:w-64">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-muted" aria-hidden="true" />
                <input className="ui-input !pl-9" value={query} onChange={event => setQuery(event.target.value)} placeholder={copy('ค้นหาชื่อหรือ Public ID', 'Search name or public ID')} aria-label={copy('ค้นหาผู้ใช้ LINE', 'Search LINE users')} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 border-b border-brand-border/60 px-5 py-3" role="tablist" aria-label={copy('กรองตามการใช้งาน', 'Filter by activity')}>
              {FILTERS.filter(key => key === 'all' || counts[key] > 0 || key === filter).map(key => (
                <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={`aact-chip ${filter === key ? 'is-picked' : ''}`}>{filterLabel(key)}</button>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] table-fixed text-left text-sm">
                <thead className="bg-brand-bg/70 text-xs text-brand-muted">
                  <tr>
                    <th className="w-[22%] px-5 py-3 font-semibold">{copy('บัญชี', 'Account')}</th>
                    <th className="w-[16%] px-3 py-3 font-semibold">{copy('สถานะ', 'Status')}</th>
                    <th className="w-[12%] px-3 py-3 font-semibold">{copy('ส่งล่าสุด', 'Last message')}</th>
                    <th className="w-[8%] px-3 py-3 text-right font-semibold">{copy('วันที่ใช้', 'Days')}</th>
                    <th className="w-[7%] px-3 py-3 text-right font-semibold">{copy('พิมพ์', 'Typed')}</th>
                    <th className="w-[8%] px-3 py-3 text-right font-semibold">{copy('รูป · ไฟล์', 'Pics · files')}</th>
                    <th className="w-[7%] px-3 py-3 text-right font-semibold">{copy('กดปุ่ม', 'Taps')}</th>
                    <th className="w-[9%] px-3 py-3 text-right font-semibold">{copy('เลขาตอบ', 'AI answers')}</th>
                    <th className="w-[11%] px-5 py-3 font-semibold">{copy('14 วัน', '14 days')}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(item => (
                    <tr key={item.userId} onClick={() => setSelected(item.userId)} className={`cursor-pointer border-t border-brand-border/60 transition-colors hover:bg-brand-faint/60 ${selected === item.userId ? 'bg-brand-faint/70' : ''}`}>
                      <td className="px-5 py-3"><button type="button" className="flex w-full min-w-0 items-center gap-3 text-left" onClick={event => { event.stopPropagation(); setSelected(item.userId); }}><Avatar name={item.displayName} url={item.avatarUrl} className="aact-avatar" /><span className="min-w-0"><span className="block truncate font-medium text-brand-text">{item.displayName}</span><span className="mt-0.5 block truncate text-[11px] text-brand-muted">{item.email ? `${item.email} · ` : ''}{item.publicId} · {planLabels[item.plan][lang]}</span></span></button></td>
                      <td className="px-3 py-3"><StatusChip status={item.status} copy={copy} /></td>
                      <td className="truncate px-3 py-3 text-brand-muted">{lastLine(item)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{item.activeDays}<span className="text-brand-muted">/{data.range}</span></td>
                      <td className="px-3 py-3 text-right tabular-nums">{n(item.counts.typed)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{n(item.counts.pictures)} · {n(item.counts.files)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{n(item.counts.taps)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{item.ai.answers ? n(item.ai.answers) : '—'}</td>
                      <td className="px-5 py-3"><Spark values={item.spark} copy={copy} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!users.length && <p className="px-5 py-8 text-center text-sm text-brand-muted">{copy('ไม่มีผู้ใช้ในกลุ่มนี้', 'No one here')}</p>}
            </div>
            <div className="space-y-1 border-t border-brand-border/60 px-5 py-3 text-[11px] leading-relaxed text-brand-muted">
              {unlinkedLine && <p>{unlinkedLine}</p>}
              {notes.map(note => <p key={note}>{note}</p>)}
            </div>
          </section>
        </>
      )}

      {user && data && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]" onClick={() => setSelected(null)}>
          <aside role="dialog" aria-modal="true" aria-label={user.displayName} onClick={event => event.stopPropagation()}
            className="aact-panel h-full w-full max-w-[420px] overflow-y-auto border-l border-brand-border bg-brand-white p-6 shadow-2xl dark:bg-[#141414]">
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="min-w-0 truncate text-lg font-semibold">{user.displayName}</h2>
              <button type="button" onClick={() => setSelected(null)} aria-label={copy('ปิด', 'Close')} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[rgba(118,118,128,0.12)] text-brand-text/70 hover:bg-[rgba(118,118,128,0.2)]"><X size={16} /></button>
            </div>
            <Detail user={user} data={data} copy={copy} lang={lang} locale={locale} now={now} />
          </aside>
        </div>
      )}
    </div>
  );
}
