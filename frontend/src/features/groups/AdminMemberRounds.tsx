import { useEffect, useState } from 'react';
import { Flag, Sparkles, Square } from 'lucide-react';
import { activeRound, ROUND_LUCKY_MAX, ROUND_NAME_MAX } from '../../../../shared/memberRound';
import { uiSurface } from '../../components/ui/uiStyles';
import { useLanguage } from '../../i18n/LanguageContext';
import { adminMemberRoundsApi, type RoundPlace, type RoundSnapshot } from '../../services/adminMemberRounds';
import { primary, secondary } from './groupUi';

// รอบกิจกรรมเลขสมาชิก (owner, 2026-12-05: "ใครที่รันได้ 999 หรือ 99 หรือเลข 9 จะมีของรางวัล"; shared/memberRound.ts). The
// owner names a round and sets when it starts and ends (Bangkok time); everyone who pays for Pro or Plus in it gets a round
// number from 1, shown big after paying. Below: who holds which place, lucky numbers first, so a prize reaches the right
// account. Owner-only, like the AI credit above it.

type Copy = (th: string, en: string) => string;
const BKK = 'Asia/Bangkok';
/** An ISO time as the value of a datetime-local field, in Bangkok time. */
const toField = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: BKK, hour12: false }).replace(' ', 'T').slice(0, 16);
/** A datetime-local value, read as Bangkok time. */
const fromField = (value: string) => new Date(`${value}:00+07:00`).toISOString();

function Places({ title, places, copy, locale }: { title: string; places: RoundPlace[]; copy: Copy; locale: string }) {
  const lucky = places.filter(place => place.lucky);
  const time = (iso: string) => new Date(iso).toLocaleString(locale, { timeZone: BKK, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const row = (place: RoundPlace) => (
    <li key={`${title}-${place.no}`} className={`flex items-baseline gap-3 rounded-lg px-3 py-2 text-[13px] ${place.lucky ? 'bg-amber-50 dark:bg-amber-950/25' : ''}`}>
      <span className="w-16 shrink-0 font-semibold tabular-nums">{copy(`คนที่ ${place.no.toLocaleString(locale)}`, `No. ${place.no.toLocaleString(locale)}`)}</span>
      <span className="min-w-0 flex-1 break-all">{place.email ?? copy('ไม่ทราบอีเมล', 'Email unknown')}</span>
      <span className="shrink-0 text-[12px] text-brand-muted tabular-nums">{time(place.paid_at)}</span>
      {place.lucky && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{copy('เลขสวย', 'Lucky')}</span>}
    </li>
  );
  return <section className="grid min-w-0 content-start gap-2 rounded-xl border border-brand-border/70 p-4" aria-label={title}>
    <h4 className="text-[14px] font-semibold">{title} <span className="font-normal text-brand-muted">· {copy(`${places.length} คน`, `${places.length} people`)}</span></h4>
    {places.length === 0 ? <p className="text-[13px] text-brand-muted">{copy('ยังไม่มีใครชำระในรอบนี้', 'No one has paid in this round yet')}</p> : <>
      {lucky.length > 0 && <ul className="grid gap-1" aria-label={copy('เลขสวย', 'Lucky numbers')}>{lucky.map(row)}</ul>}
      <ul className="grid max-h-72 gap-1 overflow-y-auto" aria-label={copy('ทุกลำดับ', 'Every place')}>{places.map(row)}</ul>
    </>}
  </section>;
}

export default function AdminMemberRounds({ userId }: { userId: string }) {
  const { language } = useLanguage();
  const copy: Copy = (th, en) => language === 'th' ? th : en;
  const locale = language === 'th' ? 'th-TH' : 'en-US';
  const [snapshot, setSnapshot] = useState<RoundSnapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [lucky, setLucky] = useState('');

  const fill = (result: RoundSnapshot) => {
    setSnapshot(result);
    const round = result.round;
    if (round) { setName(round.name); setStarts(toField(round.startsAt)); setEnds(toField(round.endsAt)); setLucky(round.lucky.join(', ')); }
  };
  useEffect(() => {
    const controller = new AbortController();
    adminMemberRoundsApi.get(userId, controller.signal).then(fill).catch(cause => { if (!controller.signal.aborted) setError((cause as Error).message); });
    return () => controller.abort();
  }, [userId]);

  const round = snapshot?.round ?? null;
  const now = Date.now();
  const status = !round ? null : activeRound(round) ? 'on' : Date.parse(round.startsAt) > now ? 'soon' : 'ended';
  const save = async (input: Parameters<typeof adminMemberRoundsApi.save>[1]) => {
    setBusy(true); setError('');
    try { fill(await adminMemberRoundsApi.save(userId, input)); }
    catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  };
  const submit = () => {
    const extra = lucky.split(/[\s,]+/).filter(Boolean).map(Number);
    if (!name.trim()) { setError(copy('ตั้งชื่อรอบก่อน เช่น รอบปีใหม่', 'Name the round first, e.g. New Year round')); return; }
    if (!starts || !ends) { setError(copy('เลือกวันเวลาเริ่มและจบ', 'Choose when it starts and ends')); return; }
    if (Date.parse(fromField(ends)) <= Date.parse(fromField(starts))) { setError(copy('วันจบต้องอยู่หลังวันเริ่ม', 'The end must be after the start')); return; }
    if (extra.some(n => !Number.isSafeInteger(n) || n < 1) || extra.length > ROUND_LUCKY_MAX) { setError(copy(`เลขสวยเพิ่มเติมต้องเป็นจำนวนเต็มบวก ไม่เกิน ${ROUND_LUCKY_MAX} เลข`, `Extra lucky numbers must be whole numbers, up to ${ROUND_LUCKY_MAX}`)); return; }
    void save({ name: name.trim(), startsAt: fromField(starts), endsAt: fromField(ends), lucky: extra });
  };
  const endNow = () => { if (round) void save({ name: round.name, startsAt: round.startsAt, endsAt: new Date().toISOString(), lucky: round.lucky }); };

  if (error && !snapshot) return <div className={`${uiSurface} p-5 text-sm text-brand-muted`} role="status">{copy('รอบกิจกรรม', 'Event rounds')}: {error === 'unreadable' ? copy('อ่านข้อมูลรอบกิจกรรมไม่ได้ในตอนนี้', 'Rounds could not be read right now') : error}</div>;
  if (!snapshot) return null;
  const pill = status === 'on' ? ['กำลังจัดอยู่', 'Running', 'bg-brand-green-bg text-brand-green-acc']
    : status === 'soon' ? ['ยังไม่เริ่ม', 'Not started', 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300']
      : ['จบแล้ว', 'Ended', 'border border-brand-border text-brand-muted'];
  return <section className={`${uiSurface} grid gap-4 p-5 sm:p-6`} aria-labelledby="member-round-title">
    <div className="min-w-0">
      <h3 id="member-round-title" className="flex items-center gap-2 text-[15px] font-semibold"><Flag size={16} aria-hidden="true" />{copy('รอบกิจกรรมเลขสมาชิก', 'Member number rounds')}</h3>
      <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('ระหว่างรอบ ทุกคนที่ชำระ Pro หรือ Plus (สมัครใหม่และต่ออายุ) ได้เลขรอบนับจาก 1 หนึ่งเลขต่อบัญชี เห็นเลขตัวใหญ่หลังชำระ คนที่ตัดบัตรอัตโนมัติจะเห็นตอนเปิดแอปครั้งถัดไป · เลขสวย (9, 99, 777, 1000 …) มีพลุในสีของแพ็กเกจ · การชำระที่คืนเงินไม่ได้เลข · ไม่มีรอบ ระบบแสดงเลขสมาชิกถาวร', 'During a round everyone who pays for Pro or Plus (new and renewing) gets a round number from 1, one per account, shown big after paying; automatic card renewals see it on their next opening · Lucky numbers (9, 99, 777, 1000 …) get fireworks in the plan’s colours · Refunded payments get none · With no round, the member number shows')}</p>
      <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('ก่อนประกาศแจกรางวัลตามลำดับ ควรตรวจสอบว่าต้องขออนุญาตจัดการชิงโชคหรือไม่', 'Before announcing prizes by place, check whether a lucky-draw permit is needed')}</p>
    </div>
    {round && status && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-bg/60 px-4 py-3 text-[13px]">
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${pill[2]}`}>{copy(pill[0], pill[1])}</span>
      <span className="font-semibold">{round.name}</span>
      <span className="text-brand-muted">{new Date(round.startsAt).toLocaleString(locale, { timeZone: BKK, dateStyle: 'medium', timeStyle: 'short' })} – {new Date(round.endsAt).toLocaleString(locale, { timeZone: BKK, dateStyle: 'medium', timeStyle: 'short' })}</span>
      {status === 'on' && <button type="button" className={`${secondary} ml-auto`} onClick={endNow} disabled={busy}><Square size={14} aria-hidden="true" />{copy('จบรอบตอนนี้', 'End the round now')}</button>}
      {status === 'soon' && <button type="button" className={`${secondary} ml-auto`} onClick={() => void save(null)} disabled={busy}><Square size={14} aria-hidden="true" />{copy('ยกเลิกรอบนี้', 'Cancel this round')}</button>}
    </div>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-[12px] font-medium text-brand-muted">{copy('ชื่อรอบ', 'Round name')}
        <input className="ui-input" maxLength={ROUND_NAME_MAX} placeholder={copy('เช่น รอบปีใหม่', 'e.g. New Year round')} value={name} onChange={event => setName(event.target.value)} /></label>
      <label className="grid gap-1 text-[12px] font-medium text-brand-muted">{copy('เลขสวยเพิ่มเติม (คั่นด้วยจุลภาค)', 'Extra lucky numbers (comma-separated)')}
        <input className="ui-input" inputMode="numeric" placeholder="25, 2027" value={lucky} onChange={event => setLucky(event.target.value)} /></label>
      <label className="grid gap-1 text-[12px] font-medium text-brand-muted">{copy('เริ่ม (เวลาไทย)', 'Starts (Bangkok time)')}
        <input className="ui-input" type="datetime-local" value={starts} onChange={event => setStarts(event.target.value)} /></label>
      <label className="grid gap-1 text-[12px] font-medium text-brand-muted">{copy('จบ (เวลาไทย)', 'Ends (Bangkok time)')}
        <input className="ui-input" type="datetime-local" value={ends} onChange={event => setEnds(event.target.value)} /></label>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={primary} onClick={submit} disabled={busy}><Sparkles size={15} aria-hidden="true" />{round && status !== 'ended' && toField(round.startsAt) === starts ? copy('บันทึกการแก้ไข', 'Save changes') : copy('เริ่มรอบนี้', 'Start this round')}</button>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-300">{error}</p>}
    </div>
    {round && <div className="grid gap-3 lg:grid-cols-2">
      <Places title="Pro" places={snapshot.places.pro} copy={copy} locale={locale} />
      <Places title="Plus" places={snapshot.places.plus} copy={copy} locale={locale} />
    </div>}
  </section>;
}
