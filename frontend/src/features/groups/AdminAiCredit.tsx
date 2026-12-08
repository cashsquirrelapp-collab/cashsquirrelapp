import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, CircleAlert, ExternalLink, Plus, Save } from 'lucide-react';
import type { AiCreditSnapshot, CreditProvider, CreditStatus } from '../../../../shared/aiCredit';
import { uiSurface } from '../../components/ui/uiStyles';
import { useLanguage } from '../../i18n/LanguageContext';
import { adminAiCreditApi } from '../../services/adminAiCredit';
import { primary, secondary } from './groupUi';

// เครดิต AI และเงินสำรอง (owner, 2026-10-25: "ต้องมีเงินสำรองประมาณนี้เพื่อไปเติม API ของตัวนี้ ... ให้มันบาลานซ์ ไม่ใช่ว่า
// หมดแล้วค่อยเติม"). Each provider's credit left (the balance after the latest top-up − the spend since: Anthropic's own
// figures when the admin key is set, 2026-12-08, else what the app measured), the days it lasts at the recent pace, the
// reserve for 30 days and what to top up. The owner records only the amount of each top-up (no provider lets an app read
// it); a correction to the console's balance stays tucked away. LINE warns when a week is left, or at once when a
// provider says the credit is out.

type Copy = (th: string, en: string) => string;
const REFRESH_MS = 5 * 60_000;
const NAME: Record<CreditProvider, string> = { anthropic: 'Claude (Anthropic)', google: 'Gemini (Google)' };
const CONSOLE: Record<CreditProvider, string> = { anthropic: 'https://console.anthropic.com/settings/billing', google: 'https://aistudio.google.com/usage' };

function useMoney(language: string, rate4: number | null) {
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const usd = (micro: number) => `$${(micro / 1_000_000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const both = (micro: number) => rate4 === null ? usd(micro) : `${usd(micro)} (฿${Math.round((micro / 1_000_000) * (rate4 / 10_000)).toLocaleString(locale)})`;
  const date = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00+07:00` : value).toLocaleDateString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const time = (value: string) => new Date(value).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return { usd, both, date, time };
}

const STATUS: Record<CreditStatus['status'], [string, string, string]> = {
  ok: ['พอใช้', 'Enough', 'bg-brand-green-bg text-brand-green-acc'],
  watch: ['ควรเติมเร็ว ๆ นี้', 'Top up soon', 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'],
  low: ['ใกล้หมด', 'Running low', 'bg-red-50 text-red-700 dark:bg-red-950/20 dark:text-red-300'],
  out: ['หมดหรือใช้ไม่ได้', 'Out or blocked', 'bg-red-50 text-red-700 dark:bg-red-950/20 dark:text-red-300'],
  unknown: ['ยังไม่ได้บันทึกยอด', 'No balance recorded', 'border border-brand-border text-brand-muted'],
};

/** A strip above the admin tabs when a provider is running low or out (shown on every tab). */
export function AiCreditBanner({ userId, onOpen }: { userId: string; onOpen: () => void }) {
  const { language } = useLanguage();
  const copy: Copy = (th, en) => language === 'th' ? th : en;
  const [snapshot, setSnapshot] = useState<AiCreditSnapshot | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { if (!document.hidden) adminAiCreditApi.get(userId, controller.signal).then(setSnapshot).catch(() => undefined); };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [userId]);
  const [busy, setBusy] = useState(false);
  const [turnError, setTurnError] = useState('');
  const urgent = snapshot?.providers.filter(status => status.status === 'low' || status.status === 'out') ?? [];
  // The owner's button (2026-11-12): only the owner turns it on, and it stays on until turned off (nothing switches by
  // itself). Offered while Gemini is low or out and Claude's key is set and Claude itself is not out.
  const smart = snapshot?.smartSwitch;
  const geminiShort = urgent.some(status => status.provider === 'google');
  const claudeOut = snapshot?.providers.some(status => status.provider === 'anthropic' && status.status === 'out') ?? false;
  const turn = async (on: boolean) => {
    setBusy(true); setTurnError('');
    try { setSnapshot(await adminAiCreditApi.setSmartForLight(userId, on)); }
    catch (cause) { setTurnError((cause as Error).message || copy('สลับไม่สำเร็จ กรุณาลองใหม่', 'Could not switch, please try again')); }
    finally { setBusy(false); }
  };
  const since = smart?.at ? new Date(smart.at).toLocaleString(language === 'th' ? 'th-TH' : 'en-US', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const switchStrip = smart?.on ? <div role="status" className="grid gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/20 dark:text-amber-200">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex min-w-0 items-start gap-2 leading-relaxed"><ArrowLeftRight size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{copy(`เลขากำลังใช้ Claude ตอบแทน Gemini ทุกข้อความ ทั้งในแอปและ LINE${since ? ` ตั้งแต่ ${since}` : ''} ค่าใช้จ่ายต่อข้อความสูงกว่าปกติ เติมเครดิต Gemini แล้วกดกลับได้เลย`,
          `เลขา is answering every message with Claude instead of Gemini, in the app and LINE${since ? ` since ${since}` : ''}. Each message costs more than usual. Switch back once Gemini is topped up.`)}</span></p>
      <button type="button" className={secondary} onClick={() => void turn(false)} disabled={busy}>{copy('กลับไปใช้ Gemini', 'Back to Gemini')}</button>
    </div>
    {turnError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{turnError}</p>}
  </div> : null;
  if (!urgent.length) return switchStrip;
  const offer = !smart?.on && geminiShort && smart?.ready === true && !claudeOut;
  return <div className="grid gap-2">
  {switchStrip}
  <div role="alert" className="grid gap-2 rounded-2xl border border-red-300/60 bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950/20 dark:text-red-200">
  <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="flex min-w-0 items-start gap-2 leading-relaxed"><AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{urgent.map(status => status.issues.length
      ? copy(`${NAME[status.provider]} แจ้งว่าเครดิตหรือโควตาไม่พอแล้ว`, `${NAME[status.provider]} says its credit or quota has run out`)
      : status.status === 'out' ? copy(`${NAME[status.provider]} เครดิตน่าจะหมดแล้ว`, `${NAME[status.provider]} credit is probably used up`)
        : copy(`${NAME[status.provider]} เหลือใช้ได้อีกราว ${status.runwayDays} วัน`, `${NAME[status.provider]} lasts about ${status.runwayDays} more days`)).join(' · ')}</span></p>
    <div className="flex flex-wrap items-center gap-2">
      {offer && <button type="button" className={primary} onClick={() => void turn(true)} disabled={busy}><ArrowLeftRight size={15} aria-hidden="true" />{copy('ใช้ Claude แทนชั่วคราว', 'Use Claude for now')}</button>}
      <button type="button" className={secondary} onClick={onOpen}>{copy('ดูและบันทึกยอด', 'View and record')}</button>
    </div>
  </div>
  {offer && <p className="text-xs leading-relaxed">{copy('ระหว่างนี้ลูกค้าที่ถามเลขาจะเห็นว่าเลขาพักให้บริการ กดปุ่มนี้แล้วเลขาจะใช้ Claude ตอบทุกข้อความจนกว่าจะกดกลับ', 'Meanwhile customers see that เลขา is paused. Press this and เลขา answers every message with Claude until you switch back.')}</p>}
  {!smart?.on && turnError && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{turnError}</p>}
  </div>
  </div>;
}

/** Where the spend figure comes from, in one line under the balance. */
function sourceLine(status: CreditStatus, copy: Copy, money: ReturnType<typeof useMoney>): string {
  const source = status.source;
  if (!source) return '';
  const who = status.provider === 'google' ? 'Google' : 'Anthropic';
  if (source.kind === 'provider') {
    const through = source.through ? money.time(source.through) : null;
    const app = source.appSameWindowMicro !== null && source.appSameWindowMicro !== undefined
      ? copy(` · ช่วงเดียวกันแอปนับได้ ${money.usd(source.appSameWindowMicro)}`, ` · the app counted ${money.usd(source.appSameWindowMicro)} for the same hours`) : '';
    return through
      ? copy(`ค่าใช้จ่ายจริงจาก ${who} ถึง ${through} รวมกับที่แอปนับหลังจากนั้น ${money.usd(source.gapMicro)}${app}`, `${who}'s own figures to ${through}, plus ${money.usd(source.gapMicro)} the app counted after${app}`)
      : copy(`${who} ยังไม่ส่งยอดของช่วงนี้มา ระหว่างนี้ใช้ตัวเลขที่แอปนับ`, `${who} has no figures for this period yet; the app’s count is used meanwhile`);
  }
  if (source.reason === 'no_api') return copy('Google ไม่มีช่องให้แอปอ่านยอดจริง จึงใช้ตัวเลขที่แอปนับจากจำนวนโทเคนที่ Google ส่งกลับมา', 'Google offers no way to read the real figure, so this uses the app’s count from the tokens Google reports');
  if (source.reason === 'no_key') return status.provider === 'google'
    ? copy('ตอนนี้ใช้ตัวเลขที่แอปนับเอง เมื่อเชื่อมข้อมูลบิลของ Google (BigQuery) แล้ว ระบบจะดึงค่าใช้จ่ายจริงมาเอง', 'Using the app’s own count; once Google’s billing export (BigQuery) is connected, the real spend is read by itself')
    : copy('ตอนนี้ใช้ตัวเลขที่แอปนับเอง เมื่อตั้งคีย์แอดมินของ Anthropic แล้ว ระบบจะดึงค่าใช้จ่ายจริงมาเอง', 'Using the app’s own count; once the Anthropic admin key is set, the real spend is read by itself');
  return copy(`ดึงค่าใช้จ่ายจริงจาก ${who} ไม่ได้ในตอนนี้ จึงใช้ตัวเลขที่แอปนับแทน`, `${who}’s figures could not be read just now; the app’s count is used instead`);
}

const dollars = (value: string) => Number(value.replace(/[,$\s]/g, ''));

function ProviderCard({ status, copy, money, onTopUp, onCorrect }: { status: CreditStatus; copy: Copy; money: ReturnType<typeof useMoney>;
  onTopUp: (provider: CreditProvider, topUpUsd: number) => Promise<void>; onCorrect: (provider: CreditProvider, balanceUsd: number) => Promise<void> }) {
  const [added, setAdded] = useState('');
  const [balance, setBalance] = useState('');
  const [busy, setBusy] = useState<'topup' | 'correct' | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const label = STATUS[status.status];
  const run = async (kind: 'topup' | 'correct') => {
    const amount = dollars(kind === 'topup' ? added : balance);
    const empty = (kind === 'topup' ? added : balance).trim() === '';
    if (empty || !Number.isFinite(amount) || (kind === 'topup' ? amount <= 0 || amount >= 100_000 : amount < 0 || amount >= 1_000_000)) {
      setError(kind === 'topup' ? copy('กรอกยอดที่เติมเป็นดอลลาร์ เช่น 25', 'Enter the amount added in dollars, e.g. 25') : copy('กรอกยอดเป็นดอลลาร์ เช่น 25.50', 'Enter the balance in dollars, e.g. 25.50'));
      return;
    }
    setBusy(kind); setError(''); setDone('');
    try {
      if (kind === 'topup') { await onTopUp(status.provider, amount); setAdded(''); setDone(copy(`บันทึกยอดที่เติม $${amount.toFixed(2)} แล้ว`, `Top-up of $${amount.toFixed(2)} recorded`)); }
      else { await onCorrect(status.provider, amount); setBalance(''); setDone(copy('แก้ยอดคงเหลือแล้ว', 'Balance corrected')); }
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(null); }
  };
  const id = `credit-${status.provider}`;
  const real = status.source?.kind === 'provider';
  const rounds = (status.topUps ?? []).slice(0, 5);
  return <section className="grid min-w-0 content-start gap-3 rounded-xl border border-brand-border/70 p-4" aria-labelledby={`${id}-title`} data-testid={`credit-${status.provider}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 id={`${id}-title`} className="text-[14px] font-semibold">{NAME[status.provider]}</h4>
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${label[2]}`}>{copy(label[0], label[1])}</span>
    </div>
    {status.issues.length > 0 && <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700 dark:bg-red-950/20 dark:text-red-300"><CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{copy(`ผู้ให้บริการแจ้งปัญหาการเงิน ${status.issues.reduce((sum, item) => sum + item.times, 0)} ครั้งใน 24 ชั่วโมง ล่าสุด ${money.date(status.issues[0].lastAt)}`, `The provider reported a billing problem ${status.issues.reduce((sum, item) => sum + item.times, 0)} times in 24 hours, last ${money.date(status.issues[0].lastAt)}`)}</span></p>}
    <div>
      <p className="text-xs text-brand-muted">{real ? copy('เครดิตคงเหลือ', 'Credit left') : copy('เครดิตคงเหลือโดยประมาณ', 'Estimated credit left')}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums">{status.remainingMicro === null ? copy('ยังไม่ทราบ', 'Not known yet') : status.remainingMicro <= 0 ? copy('หมดแล้ว', 'Used up') : money.both(status.remainingMicro)}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-brand-muted">{status.recorded
        ? copy(`ยอดตั้งต้น ${money.usd(status.recorded.balanceMicro)} เมื่อ ${money.date(status.recorded.at)} · ใช้ไปแล้ว ${money.usd(status.spentSinceMicro ?? 0)}`, `Starting balance ${money.usd(status.recorded.balanceMicro)} on ${money.date(status.recorded.at)} · used since ${money.usd(status.spentSinceMicro ?? 0)}`)
        : status.provider === 'google'
          ? copy('ถ้าบัญชี Google ตัดบัตรรายเดือน ไม่ต้องบันทึก ดูยอดที่ต้องเตรียมจ่ายด้านล่างแทน', 'If Google bills your card monthly, nothing to record: see what to keep ready below')
          : copy('เมื่อเติมเงินครั้งถัดไป บันทึกยอดที่เติมไว้ด้านล่าง ระบบจะนับถอยหลังให้เอง', 'Next time you top up, record the amount below and the app counts down by itself')}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-brand-muted" data-testid={`credit-source-${status.provider}`}>{sourceLine(status, copy, money)}</p>
    </div>
    <dl className="grid gap-1.5 text-[13px]">
      {[
        [copy('ใช้ได้อีกราว', 'Lasts about'), status.runwayDays === null ? '—' : copy(`${status.runwayDays} วัน${status.runOutOn ? ` (ถึง ${money.date(status.runOutOn)})` : ''}`, `${status.runwayDays} days${status.runOutOn ? ` (to ${money.date(status.runOutOn)})` : ''}`)],
        [copy('ใช้ต่อวันตอนนี้', 'Daily pace now'), money.usd(status.dailyMicro)],
        [copy('ใช้ 7 วัน / 30 วันล่าสุด', 'Last 7 / 30 days'), `${money.usd(status.spend7Micro)} / ${money.usd(status.spend30Micro)}`],
        [copy('เงินสำรองที่ควรมี (30 วัน +30%)', 'Reserve to keep (30 days +30%)'), money.both(status.reserve30Micro)],
        [copy('ควรเติมเพิ่ม', 'Top up'), status.topUpMicro === null ? '—' : status.topUpMicro === 0 ? copy('ยังไม่ต้องเติม', 'Not needed yet') : money.both(status.topUpMicro)],
      ].map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-3"><dt className="text-brand-muted">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>)}
    </dl>
    <div className="grid gap-2 border-t border-brand-border/60 pt-3">
      <label className="text-[12px] font-medium" htmlFor={`${id}-added`}>{copy('เติมเงินแล้ว บันทึกยอดที่เติม (ดอลลาร์)', 'Topped up? Record the amount added (USD)')}</label>
      <div className="flex flex-wrap gap-2">
        <input id={`${id}-added`} className="ui-input !w-32" inputMode="decimal" placeholder="25.00" value={added} onChange={event => setAdded(event.target.value)} />
        <button type="button" className={primary} onClick={() => void run('topup')} disabled={busy !== null}><Plus size={15} aria-hidden="true" />{copy('บันทึกยอดที่เติม', 'Record top-up')}</button>
      </div>
      <p className="text-[11px] leading-relaxed text-brand-muted">{copy('ใส่เฉพาะยอดที่เพิ่งเติม ระบบบวกกับยอดที่เหลืออยู่ แล้วหักตามที่ใช้จริงให้เอง ไม่ต้องเปิดหน้า console มาดูยอด', 'Enter only the amount just added: it is added to what is left, then reduced by real use, with no need to open the console')}</p>
      {rounds.length > 0 && <ul className="grid gap-1 text-[12px]" aria-label={copy('รอบที่เติม', 'Top-ups')}>
        {rounds.map(round => <li key={round.at} className="flex items-baseline justify-between gap-3"><span className="text-brand-muted">{money.date(round.at)}</span>
          <span className="tabular-nums">{copy(`เติม ${money.usd(round.addedMicro)} · ยอดหลังเติม ${money.usd(round.balanceMicro)}`, `Added ${money.usd(round.addedMicro)} · balance after ${money.usd(round.balanceMicro)}`)}</span></li>)}
      </ul>}
      <details className="text-[12px]">
        <summary className="cursor-pointer font-medium text-brand-muted">{copy('ยอดไม่ตรงกับหน้า console แก้ยอดคงเหลือ', 'Balance differs from the console? Correct it')}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <input id={`${id}-amount`} className="ui-input !w-32" inputMode="decimal" placeholder="25.00" aria-label={copy('ยอดคงเหลือในหน้า console (ดอลลาร์)', 'Balance in the console (USD)')} value={balance} onChange={event => setBalance(event.target.value)} />
          <button type="button" className={secondary} onClick={() => void run('correct')} disabled={busy !== null}><Save size={15} aria-hidden="true" />{copy('แก้ยอด', 'Correct')}</button>
          <a className="inline-flex items-center gap-1 self-center text-xs font-medium text-brand-blue-acc" href={CONSOLE[status.provider]} target="_blank" rel="noreferrer">{copy('เปิดหน้ายอดเครดิต', 'Open billing')}<ExternalLink size={12} aria-hidden="true" /></a>
        </div>
      </details>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{error}</p>}
      {done && <p role="status" className="text-xs text-brand-green-acc">{done}</p>}
    </div>
  </section>;
}

export default function AdminAiCredit({ userId, payingMembers }: { userId: string; payingMembers: number | null }) {
  const { language } = useLanguage();
  const copy: Copy = (th, en) => language === 'th' ? th : en;
  const [snapshot, setSnapshot] = useState<AiCreditSnapshot | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { if (!document.hidden) adminAiCreditApi.get(userId, controller.signal).then(result => { setSnapshot(result); setError(''); }).catch(cause => { if (!controller.signal.aborted) setError((cause as Error).message); }); };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [userId]);
  const money = useMoney(language, snapshot?.rate4 ?? null);
  const topUp = async (provider: CreditProvider, topUpUsd: number) => { setSnapshot(await adminAiCreditApi.topUp(userId, { provider, topUpUsd })); };
  const correct = async (provider: CreditProvider, balanceUsd: number) => { setSnapshot(await adminAiCreditApi.save(userId, { provider, balanceUsd, note: 'แก้ยอดตามหน้า console' })); };
  if (error && !snapshot) return <div className={`${uiSurface} p-5 text-sm text-brand-muted`} role="status">{copy('เครดิต AI', 'AI credit')}: {error === 'unreadable' ? copy('อ่านข้อมูลเครดิต AI ไม่ได้ในตอนนี้', 'AI credit could not be read right now') : error}</div>;
  if (!snapshot) return null;
  const reserve = snapshot.providers.reduce((sum, status) => sum + status.reserve30Micro, 0);
  // Each paid plan's own tokens; members not on one (owner grants, older subscriptions) the default allowance.
  const allowance = snapshot.allowance;
  const worstTokens = payingMembers === null || !allowance ? null
    : (allowance.planTokens ?? 0) + Math.max(0, payingMembers - (allowance.planAccounts ?? 0)) * allowance.proTokens;
  const worst = worstTokens === null || !allowance ? null : Math.round(worstTokens * allowance.tokenUsd * 1_000_000);
  return <section className={`${uiSurface} grid gap-4 p-5 sm:p-6`} aria-labelledby="ai-credit-title">
    <div className="min-w-0">
      <h3 id="ai-credit-title" className="text-[15px] font-semibold">{copy('เครดิต AI และเงินสำรอง', 'AI credit and reserve')}</h3>
      <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('ยอดคงเหลือ คือยอดหลังเติมครั้งล่าสุด ลบค่าใช้จ่ายตั้งแต่นั้น (Claude ใช้ยอดจริงจาก Anthropic เมื่อตั้งคีย์แอดมินแล้ว และ Gemini ใช้ยอดจริงจาก Google เมื่อเชื่อมข้อมูลบิลแล้ว) · LINE จะเตือนตอน 08:00 เมื่อเหลือใช้ไม่ถึง 7 วัน และเตือนทันทีถ้าผู้ให้บริการแจ้งว่าเครดิตหรือโควตาหมด', 'Credit left is the balance after the latest top-up minus the spend since (Claude uses Anthropic’s own figures once the admin key is set, and Gemini uses Google’s once its billing export is connected) · LINE warns at 08:00 when under 7 days are left, and at once when a provider says the credit or quota is out')}</p>
    </div>
    <div className="grid gap-3 lg:grid-cols-2">{snapshot.providers.map(status => <ProviderCard key={status.provider} status={status} copy={copy} money={money} onTopUp={topUp} onCorrect={correct} />)}</div>
    <p className="rounded-xl bg-brand-bg/60 px-4 py-3 text-[13px] leading-relaxed">
      {copy(`ควรเตรียมเงินสำหรับ AI ใน 30 วันข้างหน้า รวม ${money.both(reserve)} ตามการใช้จริงตอนนี้ (+30%)`, `Keep ${money.both(reserve)} ready for AI over the next 30 days at the current pace (+30%)`)}
      {worst !== null && <> · {copy(`ถ้าสมาชิกที่จ่ายเงินทั้ง ${payingMembers} คนใช้เต็มโควตา: ${money.both(worst)}`, `if all ${payingMembers} paying members use their full allowance: ${money.both(worst)}`)}</>}
      {' · '}{copy(`เพดานรวมของแอป: ${money.both(snapshot.ceiling.capMonthlyMicro)} ต่อเดือน`, `the app's own cap: ${money.both(snapshot.ceiling.capMonthlyMicro)} a month`)}
    </p>
  </section>;
}
