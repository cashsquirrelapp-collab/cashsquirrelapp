import { useCallback, useEffect, useState } from 'react';
import { SkeletonBlock } from '../../components/ui/AppLoadingSkeleton';
import { uiSurface } from '../../components/ui/uiStyles';
import { adminActivityApi } from '../../services/broadcast';
import { FUNNEL_SPANS, isSignupFunnel, type FunnelSpan, type FunnelStepKey, type SignupFunnel } from '../../../../shared/signupFunnel';

// ผู้ใช้ใหม่ไปถึงขั้นไหน on the admin's ผู้ใช้งาน view (owner, 2026-12-15: "สมัครมา 90 กว่าคน ... แทบไม่ใช้เลย กูไม่รู้มันเกิด
// ปัญหาอะไรตรงไหน"): of the sign-ups, how many reached each step, and between which two steps the most people stopped.
// Counts only. The owner only: team admins get a 403 and the card is not shown.

type Copy = (th: string, en: string) => string;

const STEPS: Record<FunnelStepKey, { label: [string, string]; hint: [string, string] }> = {
  signedUp: { label: ['สมัครแล้ว', 'Signed up'], hint: ['ไม่นับทีมงานและบัญชีทดสอบ', 'Without the team and test accounts'] },
  lineLinked: { label: ['เชื่อม LINE แล้ว', 'Linked LINE'], hint: ['สมัครผ่าน LINE หรือเชื่อมบัญชีภายหลัง', 'Signed up in LINE or linked later'] },
  firstRecord: { label: ['บันทึกรายการแรกแล้ว', 'Recorded something'], hint: ['งาน รายจ่าย หรือเอกสาร อย่างน้อย 1 รายการ', 'At least one job, expense or document'] },
  twoDays: { label: ['กลับมาใช้อีกวัน', 'Came back another day'], hint: ['ใช้ 2 วันขึ้นไป', 'Used on 2 days or more'] },
  fiveDays: { label: ['ใช้ประจำ', 'Regular'], hint: ['ใช้ 5 วันขึ้นไป', 'Used on 5 days or more'] },
  paying: { label: ['จ่ายเงินแล้ว', 'Paying'], hint: ['Plus หรือ Pro ที่ยังไม่หมดอายุ', 'Plus or Pro, still running'] },
};
const SPANS: Record<FunnelSpan, [string, string]> = { all: ['ทั้งหมด', 'All'], '30': ['30 วัน', '30 days'], '7': ['7 วัน', '7 days'] };

export default function AdminFunnel({ userId, language, mobile = false }: { userId: string; language: 'th' | 'en'; mobile?: boolean }) {
  const copy: Copy = (th, en) => (language === 'th' ? th : en);
  const pick = (pair: [string, string]) => copy(pair[0], pair[1]);
  const locale = language === 'th' ? 'th-TH' : 'en-GB';
  const [span, setSpan] = useState<FunnelSpan>('all');
  const [data, setData] = useState<SignupFunnel | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'hidden'>('loading');
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setState(current => (current === 'hidden' ? current : 'loading'));
    adminActivityApi.funnel(userId, span, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        if (isSignupFunnel(result)) { setData(result); setState('ready'); } else setState('failed');
      })
      .catch(cause => { if (!controller.signal.aborted) setState((cause as { status?: number }).status === 403 ? 'hidden' : 'failed'); });
    return () => controller.abort();
  }, [userId, span, attempt]);

  if (state === 'hidden') return null;
  const number = (value: number) => value.toLocaleString(locale);
  const share = (value: number) => (data && data.total ? `${Math.round((value / data.total) * 100)}%` : '–');
  const since = data?.lineSince
    ? new Date(`${data.lineSince}T00:00:00+07:00`).toLocaleDateString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' })
    : null;
  const facts: { key: string; label: string; value: number }[] = data ? [
    { key: 'line', label: copy('สมัครผ่าน LINE', 'Signed up in LINE'), value: data.viaLine },
    { key: 'web', label: copy('สมัครผ่านเว็บไซต์', 'Signed up on the website'), value: data.viaWeb },
    { key: 'once', label: copy('ใช้ไม่เกิน 1 วัน', 'Used on 1 day or less'), value: data.oneDayOnly },
    { key: 'week', label: copy('ใช้ใน 7 วันล่าสุด', 'Used in the last 7 days'), value: data.activeWeek },
    { key: 'blocked', label: since ? copy(`บล็อก LINE (นับตั้งแต่ ${since})`, `Blocked LINE (since ${since})`) : copy('บล็อก LINE', 'Blocked LINE'), value: data.blockedLine },
  ] : [];

  return (
    <section className={`aact-funnel${mobile ? ' is-mobile ksm-panel' : ` ${uiSurface}`}`} aria-label={copy('ผู้ใช้ใหม่ไปถึงขั้นไหน', 'How far new users get')} data-testid="signup-funnel">
      <div className="aact-funnel-head">
        <div className="min-w-0">
          <h2>{copy('ผู้ใช้ใหม่ไปถึงขั้นไหน', 'How far new users get')}</h2>
          <p>{data ? copy(`จากผู้สมัคร ${number(data.total)} คน นับเป็นจำนวนเท่านั้น ไม่แสดงชื่อ`, `Of ${number(data.total)} sign-ups, counts only, no names`) : copy('นับเป็นจำนวนเท่านั้น ไม่แสดงชื่อ', 'Counts only, no names')}</p>
        </div>
        <div className="aact-funnel-spans" role="group" aria-label={copy('ช่วงที่สมัคร', 'Signed up within')}>
          {FUNNEL_SPANS.map(key => (
            <button key={key} type="button" className={`aact-chip${span === key ? ' is-picked' : ''}`} aria-pressed={span === key} onClick={() => setSpan(key)}>{pick(SPANS[key])}</button>
          ))}
        </div>
      </div>

      {state === 'loading' && !data && <div className="aact-funnel-wait"><SkeletonBlock className="h-4 w-3/4" /><SkeletonBlock className="mt-3 h-40 w-full" /></div>}
      {state === 'failed' && (
        <div role="alert" className="aact-funnel-error">
          <span>{copy('โหลดตัวเลขไม่สำเร็จ', 'The numbers could not be loaded')}</span>
          <button type="button" className="aact-chip" onClick={retry}>{copy('ลองอีกครั้ง', 'Try again')}</button>
        </div>
      )}

      {data && (
        <div className={state === 'loading' ? 'aact-funnel-body is-busy' : 'aact-funnel-body'} aria-busy={state === 'loading'}>
          {data.biggestDrop && (
            <p className="aact-funnel-drop" data-testid="funnel-drop">
              {copy('หายมากที่สุดระหว่าง ', 'Most people stop between ')}
              <b>{pick(STEPS[data.biggestDrop.from].label)}</b>{copy(' กับ ', ' and ')}<b>{pick(STEPS[data.biggestDrop.to].label)}</b>
              {copy(` ${number(data.biggestDrop.lost)} คน`, `: ${number(data.biggestDrop.lost)} people`)}
            </p>
          )}
          {data.total === 0 ? <p className="aact-note">{copy('ยังไม่มีผู้สมัครในช่วงนี้', 'No sign-ups in this period')}</p> : (
            <ol className="aact-funnel-steps">
              {data.steps.map(step => (
                <li key={step.key} data-step={step.key}>
                  <div className="aact-funnel-line">
                    <span className="aact-funnel-label"><b>{pick(STEPS[step.key].label)}</b><small>{pick(STEPS[step.key].hint)}</small></span>
                    <span className="aact-funnel-count"><b>{number(step.count)}</b><small>{share(step.count)}</small></span>
                  </div>
                  <span className="aact-funnel-bar" aria-hidden="true"><i style={{ width: `${data.total ? Math.max(step.count ? 1.5 : 0, (step.count / data.total) * 100) : 0}%` }} /></span>
                </li>
              ))}
            </ol>
          )}
          <dl className="aact-funnel-facts">
            {facts.map(fact => <div key={fact.key}><dt>{fact.label}</dt><dd>{number(fact.value)}</dd></div>)}
          </dl>
          <p className="aact-note">{copy(
            'วันใช้งานนับจากการเปิดแอป ข้อความหรือการกดใน LINE การใช้เลขา และการเพิ่มหรือแก้งาน แต่ละขั้นนับแยกกัน ผู้ที่บันทึกบนเว็บไซต์โดยไม่เชื่อม LINE ก็นับว่าบันทึกแล้ว',
            'A day of use is a day with the app open, a message or tap in LINE, a question to เลขา, or a job added or edited. Each step is counted on its own: recording on the website without LINE still counts.',
          )}</p>
        </div>
      )}
    </section>
  );
}
