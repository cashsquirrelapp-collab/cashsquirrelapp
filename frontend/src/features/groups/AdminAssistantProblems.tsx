import { useEffect, useMemo, useState } from 'react';
import { Check, Copy as CopyIcon } from 'lucide-react';
import { PROBLEM_DAYS, PROBLEM_KINDS, PROBLEM_LABEL, problemReportText, sentLabel, type ProblemDays, type ProblemItem, type ProblemKind, type ProblemReport } from '../../../../shared/assistantProblems';
import { SkeletonBlock } from '../../components/ui/AppLoadingSkeleton';
import { uiSurface } from '../../components/ui/uiStyles';
import { adminActivityApi } from '../../services/broadcast';
import './adminActivity.css';

// ปัญหาเลขา (owner, 2026-12-14: "เวลามันมีปัญหา ... รายงานแล้วก็มาบอกกู แล้วกูจะทำการแก้ทันที"; shared/assistantProblems.ts).
// The owner only. Each message to เลขา that went wrong: what kind (with its words, never a colour alone), when, where, who,
// and the exchange itself with personal data masked; unfinished messages say so. คัดลอกรายงาน copies the list shown as plain
// text without names, to paste where เลขา is fixed. Computers and iPads get one wide list; phones the same as cards.

type Copy = (th: string, en: string) => string;
type Filter = ProblemKind | 'all';
/** What the person asked for, as the router read it (backend/src/ai/routingPolicy.ts Intent); the code stays in the copied report. */
const INTENT: Record<string, [string, string]> = {
  chat: ['คุยทั่วไป', 'Chat'], feature_help: ['ถามวิธีใช้แอป', 'How to use the app'], memory: ['ให้จำหรือลืม', 'Remember or forget'],
  read: ['ถามข้อมูลของตัวเอง', 'Asked about own data'], analysis: ['ให้สรุปหรือวิเคราะห์', 'Summary or analysis'], create: ['บันทึกรายการใหม่', 'New record'],
  payment: ['รับหรือจ่ายเงิน', 'Payment'], update: ['แก้ไขรายการ', 'Change a record'], delete: ['ลบรายการ', 'Delete a record'],
  document: ['ทำเอกสาร', 'Document'], import: ['นำเข้าข้อมูล', 'Import'], external: ['งานนอกแอป', 'Outside the app'], file: ['ส่งไฟล์', 'File'],
};
const GROUP: Record<ProblemKind, 'serious' | 'missed' | 'reaction'> = {
  stuck: 'serious', cut_off: 'serious', claimed: 'serious', failed: 'serious', no_card: 'missed', not_understood: 'missed', cant: 'missed', wrong: 'reaction', unhappy: 'reaction',
};

function KindChip({ kind, copy }: { kind: ProblemKind; copy: Copy }) {
  return <span className={`aprob-kind is-${GROUP[kind]}`}><i aria-hidden="true" />{copy(...PROBLEM_LABEL[kind])}</span>;
}

/** The exchange: the message before (for a correction or a complaint), what the person sent and what เลขา answered. */
function Exchange({ item, copy }: { item: ProblemItem; copy: Copy }) {
  const meta = [
    item.cards && copy(`การ์ด: ${item.cards}`, `Cards: ${item.cards}`),
    item.files ? copy(`ไฟล์ ${item.files}`, `${item.files} files`) : '',
    item.intent && copy(`คำขอ: ${INTENT[item.intent]?.[0] ?? item.intent}`, `Request: ${INTENT[item.intent]?.[1] ?? item.intent}`),
    item.code && copy(`รหัส: ${item.code}`, `Code: ${item.code}`),
  ].filter(Boolean).join(' · ');
  return (
    <div className="aprob-exchange">
      {item.before && (item.before.said || item.before.reply) && (
        <div className="aprob-before">
          <span className="aprob-before-label">{copy('ก่อนหน้า', 'Before')}</span>
          {item.before.said && <p><b>{copy('ผู้ใช้', 'User')}</b>{item.before.said}</p>}
          {item.before.reply && <p><b>{copy('เลขา', 'เลขา')}</b>{item.before.reply}</p>}
        </div>
      )}
      {item.source === 'unfinished' ? (
        <p className="aprob-line is-missing">{copy(`ผู้ใช้ส่ง${sentLabel(item.sent) ?? 'ข้อความ'} แต่ระบบทำไม่จบ ผู้ใช้ไม่ได้คำตอบ`, `The user sent ${item.sent ?? 'a message'}, but it never finished; no answer.`)}<small>{copy('ไม่มีข้อความเก็บไว้ ดูเวลาและบัญชีเพื่อตามต่อ', 'No words are kept; use the time and account to follow up.')}</small></p>
      ) : (
        <>
          <p className="aprob-line"><b>{copy('ผู้ใช้', 'User')}</b>{item.said || (item.files ? copy('(ส่งไฟล์)', '(sent a file)') : copy('(ข้อความถูกลบตามกำหนด 30 วัน)', '(words removed after 30 days)'))}</p>
          <p className="aprob-line is-assistant"><b>{copy('เลขา', 'เลขา')}</b>{item.reply || (item.kind === 'stuck' ? copy('(ไม่ได้คำตอบ)', '(no answer)') : '—')}</p>
        </>
      )}
      {meta && <p className="aprob-meta">{meta}</p>}
    </div>
  );
}

export default function AdminAssistantProblems({ userId, revision = 0, language, mobile = false }: {
  userId: string; revision?: number; language: 'th' | 'en'; mobile?: boolean;
}) {
  const copy: Copy = (th, en) => (language === 'th' ? th : en);
  const locale = language === 'th' ? 'th-TH' : 'en-GB';
  const [days, setDays] = useState<ProblemDays>(7);
  const [data, setData] = useState<ProblemReport | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setData(null);
    adminActivityApi.problems(userId, days, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(cause => { if (!controller.signal.aborted) setError((cause as Error).message); });
    return () => controller.abort();
  }, [userId, days, revision]);

  const items = useMemo(() => (data?.items ?? []).filter(item => filter === 'all' || item.kind === filter), [data, filter]);
  const n = (value: number) => value.toLocaleString(locale);
  const when = (at: string) => new Date(at).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const channel = (item: ProblemItem) => (item.channel === 'line' ? 'LINE' : item.channel === 'app' ? copy('แอป', 'App') : copy('ไม่ทราบช่องทาง', 'Unknown channel'));
  const rate = data?.answers ? Math.round((data.total / data.answers) * 1000) / 10 : null;
  const dayLabel = (value: ProblemDays) => (value === 1 ? copy('24 ชม.', '24 h') : copy(`${value} วัน`, `${value} days`));
  const kinds = PROBLEM_KINDS.filter(kind => (data?.counts[kind] ?? 0) > 0 || kind === filter);
  const filterLabel = (key: Filter) => (key === 'all' ? copy(`ทั้งหมด ${data?.total ?? ''}`.trim(), `All ${data?.total ?? ''}`.trim()) : `${copy(...PROBLEM_LABEL[key])} ${data?.counts[key] ?? 0}`);
  const copyReport = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(problemReportText(data, items));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setError(copy('คัดลอกไม่สำเร็จ เบราว์เซอร์ไม่อนุญาตให้คัดลอก', 'Could not copy: the browser refused.')); }
  };
  const note = copy('ข้อความปิดข้อมูลส่วนตัวแล้ว (อีเมล เบอร์โทร เลขบัญชี ลิงก์ ชื่อที่มีคำนำหน้า ที่อยู่) และลบอัตโนมัติเมื่อครบ 30 วัน · เห็นได้เฉพาะผู้ดูแล · สรุปส่งเข้า LINE ทุกวัน 20:10 น. เมื่อมีปัญหา',
    'Personal data is masked (emails, phone and account numbers, links, titled names, addresses) and the words are removed after 30 days · owner only · a summary goes to LINE daily at 20:10 when there are problems');
  const copyButton = (
    <button type="button" onClick={copyReport} disabled={!items.length} className={mobile ? 'aprob-copy' : 'ui-button ui-button-secondary aprob-copy'}>
      {copied ? <Check size={15} aria-hidden="true" /> : <CopyIcon size={15} aria-hidden="true" />}
      {copied ? copy('คัดลอกแล้ว', 'Copied') : copy(`คัดลอกรายงาน (${items.length})`, `Copy report (${items.length})`)}
    </button>
  );
  const failed = error && <div role="alert" className={mobile ? 'ksm-empty ksm-admin-error' : 'rounded-2xl border border-red-300/60 bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-300'}>{mobile ? <><h3>{copy('โหลดปัญหาเลขาไม่สำเร็จ', 'Could not load the problems')}</h3><p>{error}</p></> : error}</div>;
  const empty = (
    <div className={mobile ? 'ksm-empty' : 'px-5 py-10 text-center'}>
      <h3 className={mobile ? undefined : 'text-[15px] font-semibold text-brand-text'}>{filter === 'all' ? copy('ไม่พบปัญหาในช่วงนี้', 'No problems in this period') : copy('ไม่มีปัญหาประเภทนี้', 'None of this kind')}</h3>
      <p className={mobile ? undefined : 'mt-1 text-xs leading-relaxed text-brand-muted'}>{copy('เลขาตรวจทุกคำตอบอัตโนมัติ เมื่อพบปัญหาจะขึ้นที่นี่', 'Every answer is checked automatically; problems show up here.')}</p>
    </div>
  );

  if (mobile) {
    return (
      <div className="aprob is-mobile" data-testid="admin-assistant-problems">
        <div className="ksm-scope" role="tablist" aria-label={copy('ช่วงเวลา', 'Period')}>
          {PROBLEM_DAYS.map(value => <button key={value} type="button" role="tab" aria-selected={days === value} onClick={() => setDays(value)}>{dayLabel(value)}</button>)}
        </div>
        {failed}
        {!data && !error && <SkeletonBlock className="mt-3 h-48 w-full rounded-2xl" />}
        {data && (
          <>
            <section className="ksm-metrics" aria-label={copy('สรุปปัญหาเลขา', 'Summary')}>
              <div className="ksm-metric"><small>{copy('ปัญหาทั้งหมด', 'Problems')}</small><b>{n(data.total)}</b>{rate !== null && <small>{copy(`จาก ${n(data.answers ?? 0)} ข้อความ · ${rate}%`, `of ${n(data.answers ?? 0)} messages · ${rate}%`)}</small>}</div>
              <div className="ksm-metric"><small>{copy('ค้าง ไม่ได้คำตอบ', 'No answer')}</small><b>{n(data.counts.stuck)}</b><small>{copy(`${n(data.people)} บัญชีที่เจอปัญหา`, `${n(data.people)} accounts`)}</small></div>
            </section>
            <div className="ksm-chips ksm-admin-chips" role="tablist" aria-label={copy('กรองตามประเภทปัญหา', 'Filter by kind')}>
              {(['all', ...kinds] as Filter[]).map(key => <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}>{filterLabel(key)}</button>)}
            </div>
            <div className="aprob-tools">{copyButton}</div>
            {items.length ? (
              <div className="aprob-list">
                {items.map(item => (
                  <article key={`${item.source}-${item.id}`} className="ksm-panel aprob-card">
                    <div className="aprob-card-head"><KindChip kind={item.kind} copy={copy} /><small>{when(item.at)} · {channel(item)}</small></div>
                    {item.also.length > 0 && <p className="aprob-also">{copy('พบด้วย: ', 'Also: ')}{item.also.map(kind => copy(...PROBLEM_LABEL[kind])).join(' · ')}</p>}
                    {item.person && <p className="aprob-person">{item.person.name} · {item.person.publicId}</p>}
                    <Exchange item={item} copy={copy} />
                  </article>
                ))}
              </div>
            ) : empty}
            <p className="ksm-micro">{note}</p>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="aprob space-y-4" data-testid="admin-assistant-problems">
      {failed}
      {!data && !error && <div className={`${uiSurface} p-5`}><SkeletonBlock className="h-5 w-48" /><SkeletonBlock className="mt-6 h-56 w-full" /></div>}
      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { key: 'total', label: copy('ปัญหาทั้งหมด', 'Problems'), value: data.total, detail: rate !== null ? copy(`จาก ${n(data.answers ?? 0)} ข้อความที่เลขาตอบ · ${rate}%`, `Of ${n(data.answers ?? 0)} answers · ${rate}%`) : copy(`ใน ${dayLabel(days)}`, `In ${dayLabel(days)}`) },
              { key: 'people', label: copy('บัญชีที่เจอปัญหา', 'Accounts affected'), value: data.people, detail: copy('นับบัญชีละครั้ง', 'Each account once') },
              { key: 'stuck', label: copy('ค้าง ไม่ได้คำตอบ', 'No answer'), value: data.counts.stuck, detail: copy('ผู้ใช้ไม่ได้คำตอบเลย ควรแก้ก่อน', 'Got no answer at all: fix first') },
              { key: 'reaction', label: copy('ผู้ใช้บอกว่าไม่ตรงหรือไม่พอใจ', 'User said wrong or unhappy'), value: data.counts.wrong + data.counts.unhappy, detail: copy(`ไม่ได้ตามที่สั่ง ${n(data.counts.wrong)} · ไม่พอใจ ${n(data.counts.unhappy)}`, `${n(data.counts.wrong)} wrong · ${n(data.counts.unhappy)} unhappy`) },
            ].map(tile => (
              <div key={tile.key} className={`${uiSurface} min-w-0 p-4`}>
                <span className="block text-[13px] leading-relaxed text-brand-muted">{tile.label}</span>
                <span className="mt-1.5 block text-2xl font-semibold tabular-nums text-brand-text">{n(tile.value)}</span>
                <span className="mt-1 block text-[11px] leading-relaxed text-brand-muted">{tile.detail}</span>
              </div>
            ))}
          </div>

          <section className={`${uiSurface} overflow-hidden`}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border/60 p-5">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold">{copy('ข้อความที่เลขาติดปัญหา', 'Messages เลขา got wrong')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('ใหม่สุดก่อน · คัดลอกรายงานแล้ววางในแชตกับ Claude เพื่อแก้ได้ทันที', 'Newest first · copy the report and paste it to Claude to fix')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1.5" role="tablist" aria-label={copy('ช่วงเวลา', 'Period')}>
                  {PROBLEM_DAYS.map(value => <button key={value} type="button" role="tab" aria-selected={days === value} onClick={() => setDays(value)} className={`aact-chip ${days === value ? 'is-picked' : ''}`}>{dayLabel(value)}</button>)}
                </div>
                {copyButton}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 border-b border-brand-border/60 px-5 py-3" role="tablist" aria-label={copy('กรองตามประเภทปัญหา', 'Filter by kind')}>
              {(['all', ...kinds] as Filter[]).map(key => (
                <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => setFilter(key)} className={`aact-chip ${filter === key ? 'is-picked' : ''}`}>{filterLabel(key)}</button>
              ))}
            </div>
            {items.length ? (
              <ul className="aprob-rows">
                {items.map(item => (
                  <li key={`${item.source}-${item.id}`} className="aprob-row">
                    <div className="aprob-side">
                      <KindChip kind={item.kind} copy={copy} />
                      {item.also.length > 0 && <p className="aprob-also">{copy('พบด้วย: ', 'Also: ')}{item.also.map(kind => copy(...PROBLEM_LABEL[kind])).join(' · ')}</p>}
                      <p className="aprob-when">{when(item.at)} · {channel(item)}</p>
                      {item.person && <p className="aprob-person"><span>{item.person.name}</span><small>{item.person.publicId}</small></p>}
                    </div>
                    <Exchange item={item} copy={copy} />
                  </li>
                ))}
              </ul>
            ) : empty}
            <p className="border-t border-brand-border/60 px-5 py-3 text-[11px] leading-relaxed text-brand-muted">{note}</p>
          </section>
        </>
      )}
    </div>
  );
}
