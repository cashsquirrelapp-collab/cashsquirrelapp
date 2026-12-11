import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Eye, ImagePlus, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import {
  bangkokInputToIso, isoToBangkokInput, popupLinkKind, POPUP_BODY_MAX, POPUP_BUTTON_MAX, POPUP_LINK_MAX, POPUP_PLANS, POPUP_TITLE_MAX,
  type AdminPopupBanner, type PopupFrequency, type PopupLine, type PopupPlace, type PopupPlan, type PopupStatus,
} from '../../../../shared/popupBanners';
import { SkeletonBlock } from '../../components/ui/AppLoadingSkeleton';
import { uiSurface } from '../../components/ui/uiStyles';
import { popupBannersApi } from '../../services/popupBanners';
import { PopupCard, PopupWindow } from '../popups/PopupBanners';
import type { Confirm } from './groupUi';
import { PictureError } from './broadcastPicture';
import { POPUP_PICTURE_ACCEPT, preparePopupPicture } from './popupPicture';
import '../popups/popupBanner.css';
import './adminPopupBanners.css';

// แบนเนอร์/โฆษณา (owner, 2026-12-11: "แนบรูปภาพแล้วก็ขึ้นได้เลย แล้วกำหนดได้เลยว่าจะขึ้นอะไรยังไงกี่วัน หรือสำหรับยูเซอร์
// คนไหน"): the owner attaches a picture, adds words and a button if wanted, and chooses where, when, how often and for whom.
// The preview beside the form is the real card; ดูหน้าต่างจริง opens the real window. The owner alone sees this page.

type Copy = (th: string, en: string) => string;
type Age = 'any' | 'new' | 'old';
interface Draft {
  id?: string;
  picture: { image?: string; preview: string; width: number; height: number; bytes?: number } | null;
  title: string; body: string; buttonLabel: string; buttonLink: string;
  place: PopupPlace; starts: string; ends: string; frequency: PopupFrequency; priority: number;
  plans: PopupPlan[]; line: PopupLine; age: Age; ageDays: string; paused: boolean;
}

const DAY = 86_400_000;
const DURATIONS = [1, 3, 7, 14, 30];
const PLAN_WORDS: Record<PopupPlan, [string, string]> = { free: ['Free', 'Free'], trial: ['ทดลองใช้ฟรี', 'Free trial'], plus: ['Plus', 'Plus'], pro: ['Pro', 'Pro'] };
const PLACE_WORDS: Record<PopupPlace, [string, string]> = { app: ['ในแอป', 'In the app'], web: ['หน้าเว็บไซต์', 'Website'], both: ['ทั้งสองที่', 'Both'] };
const FREQUENCY_WORDS: Record<PopupFrequency, [string, string]> = { once: ['ครั้งเดียวต่อคน', 'Once per person'], daily: ['วันละครั้ง', 'Once a day'], always: ['ทุกครั้งที่เปิด', 'Every visit'] };
const LINE_WORDS: Record<PopupLine, [string, string]> = { any: ['ทุกคน', 'Everyone'], linked: ['เชื่อม LINE แล้ว', 'LINE connected'], unlinked: ['ยังไม่เชื่อม LINE', 'No LINE yet'] };
const PRIORITY_WORDS: [string, string][] = [['ปกติ', 'Normal'], ['สูง', 'High'], ['สูงสุด', 'Highest']];
const STATUS_WORDS: Record<PopupStatus, [string, string]> = { live: ['กำลังแสดง', 'Showing'], scheduled: ['ตั้งเวลาไว้', 'Scheduled'], paused: ['หยุดชั่วคราว', 'Paused'], ended: ['หมดเวลาแล้ว', 'Ended'] };

const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
function newDraft(): Draft {
  const start = minuteNow();
  return {
    picture: null, title: '', body: '', buttonLabel: '', buttonLink: '', place: 'both',
    starts: isoToBangkokInput(new Date(start).toISOString()), ends: isoToBangkokInput(new Date(start + 7 * DAY).toISOString()),
    frequency: 'once', priority: 0, plans: [...POPUP_PLANS], line: 'any', age: 'any', ageDays: '7', paused: false,
  };
}
function draftOf(banner: AdminPopupBanner): Draft {
  return {
    id: banner.id, picture: { preview: banner.picture, width: banner.width, height: banner.height },
    title: banner.title, body: banner.body, buttonLabel: banner.buttonLabel, buttonLink: banner.buttonLink, place: banner.place,
    starts: isoToBangkokInput(banner.startsAt), ends: isoToBangkokInput(banner.endsAt), frequency: banner.frequency, priority: banner.priority,
    plans: banner.plans, line: banner.line,
    age: banner.newWithinDays !== null ? 'new' : banner.olderThanDays !== null ? 'old' : 'any',
    ageDays: String(banner.newWithinDays ?? banner.olderThanDays ?? 7), paused: banner.paused,
  };
}

/** What is wrong with the form, in the page's language; empty when it can be saved. */
function problem(draft: Draft, copy: Copy): string {
  if (!draft.picture) return copy('กรุณาเลือกรูปแบนเนอร์', 'Please choose a banner picture.');
  if (!draft.buttonLabel.trim() !== !draft.buttonLink.trim()) return copy('กรุณาใส่ทั้งข้อความบนปุ่มและลิงก์ หรือเว้นว่างทั้งคู่', 'Fill in both the button words and its link, or leave both empty.');
  if (draft.buttonLink.trim() && !popupLinkKind(draft.buttonLink.trim())) return copy('ลิงก์ต้องเป็นหน้าในแอป เช่น /plans หรือที่อยู่เว็บที่ขึ้นต้นด้วย https://', 'The link must be an app page such as /plans or an address starting with https://.');
  const starts = bangkokInputToIso(draft.starts); const ends = bangkokInputToIso(draft.ends);
  if (!starts || !ends) return copy('กรุณาเลือกวันและเวลาเริ่มและสิ้นสุด', 'Please choose the start and end dates and times.');
  if (Date.parse(ends) <= Date.parse(starts)) return copy('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม', 'The end must be after the start.');
  if (Date.parse(ends) <= Date.now()) return copy('เวลาสิ้นสุดผ่านไปแล้ว กรุณาเลือกเวลาใหม่', 'The end time has passed. Please choose a later one.');
  if (Date.parse(ends) - Date.parse(starts) > 366 * DAY) return copy('แสดงได้ไม่เกิน 366 วันต่อครั้ง', 'A banner can show for at most 366 days.');
  if (draft.place !== 'web' && !draft.plans.length) return copy('กรุณาเลือกแพ็กเกจอย่างน้อย 1 แพ็กเกจ', 'Choose at least one plan.');
  const days = Number(draft.ageDays);
  if (draft.place !== 'web' && draft.age !== 'any' && (!Number.isInteger(days) || days < 1 || days > 3650)) return copy('จำนวนวันของอายุบัญชีต้องเป็น 1 ถึง 3,650 วัน', 'Account age must be 1 to 3,650 days.');
  return '';
}

function Choice<T extends string>({ label, value, options, onChange, words, copy }: {
  label: string; value: T; options: readonly T[]; onChange: (value: T) => void; words: Record<T, [string, string]>; copy: Copy;
}) {
  return (
    <fieldset className="apb-field">
      <legend>{label}</legend>
      <div className="apb-chips" role="radiogroup" aria-label={label}>
        {options.map(option => (
          <button key={option} type="button" role="radio" aria-checked={value === option} className={`apb-chip${value === option ? ' is-on' : ''}`} onClick={() => onChange(option)}>
            {copy(words[option][0], words[option][1])}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function AdminPopupBanners({ userId, triggerConfirm, language, mobile = false }: {
  userId: string; triggerConfirm: Confirm; language: 'th' | 'en'; mobile?: boolean;
}) {
  const copy: Copy = (th, en) => (language === 'th' ? th : en);
  const locale = language === 'th' ? 'th-TH' : 'en-GB';
  const [banners, setBanners] = useState<AdminPopupBanner[] | null>(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [preview, setPreview] = useState<Draft | AdminPopupBanner | null>(null);
  const pictureInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft(current => ({ ...current, [key]: value })); setFormError(''); setNotice(''); };

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await popupBannersApi.list(userId, signal);
      if (!signal?.aborted) { setBanners(result.banners); setError(''); }
    } catch (cause) {
      if (!signal?.aborted) setError((cause as Error).message || 'โหลดแบนเนอร์ไม่สำเร็จ');
    }
  }, [userId]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const choosePicture = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPictureBusy(true); setFormError('');
    try {
      const picture = await preparePopupPicture(file);
      set('picture', picture);
    } catch (cause) {
      setFormError(cause instanceof PictureError ? (language === 'th' ? cause.message : cause.en) : copy('เตรียมรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be prepared. Please choose another one.'));
    } finally { setPictureBusy(false); }
  };

  const setDuration = (days: number) => {
    const starts = bangkokInputToIso(draft.starts) ?? new Date(minuteNow()).toISOString();
    set('ends', isoToBangkokInput(new Date(Date.parse(starts) + days * DAY).toISOString()));
  };
  const startsIso = bangkokInputToIso(draft.starts);
  const endsIso = bangkokInputToIso(draft.ends);
  const spanDays = startsIso && endsIso && Date.parse(endsIso) > Date.parse(startsIso) ? (Date.parse(endsIso) - Date.parse(startsIso)) / DAY : null;

  const save = () => {
    const wrong = problem(draft, copy);
    if (wrong) { setFormError(wrong); return; }
    const days = Number(draft.ageDays);
    const appAudience = draft.place !== 'web';
    const input = {
      ...(draft.id ? { id: draft.id } : {}),
      ...(draft.picture?.image ? { image: draft.picture.image } : {}),
      width: draft.picture!.width, height: draft.picture!.height,
      title: draft.title, body: draft.body, buttonLabel: draft.buttonLabel.trim(), buttonLink: draft.buttonLink.trim(),
      place: draft.place, startsAt: startsIso!, endsAt: endsIso!, frequency: draft.frequency, priority: draft.priority,
      plans: appAudience ? draft.plans : [...POPUP_PLANS], line: appAudience ? draft.line : 'any' as PopupLine,
      newWithinDays: appAudience && draft.age === 'new' ? days : null, olderThanDays: appAudience && draft.age === 'old' ? days : null,
      paused: draft.paused,
    };
    const run = async () => {
      setBusy(true); setFormError('');
      try {
        await popupBannersApi.save(userId, input);
        setNotice(draft.id ? copy('บันทึกการแก้ไขแล้ว', 'Changes saved.') : copy('สร้างแบนเนอร์แล้ว แบนเนอร์จะแสดงตามเวลาที่ตั้งไว้', 'Banner created. It shows at the times set.'));
        setDraft(newDraft());
        await load();
      } catch (cause) { setFormError((cause as Error).message); }
      finally { setBusy(false); }
    };
    if (draft.id) { void run(); return; }
    const startsLater = Date.parse(startsIso!) > Date.now() + 60_000;
    triggerConfirm(copy('เริ่มแสดงแบนเนอร์นี้', 'Start this banner'),
      copy(`แบนเนอร์จะขึ้นเป็นหน้าต่าง${({ app: 'ในแอป', web: 'บนหน้าเว็บไซต์', both: 'ในแอปและบนหน้าเว็บไซต์' } as const)[draft.place]} ${startsLater ? `ตั้งแต่ ${when(startsIso!)}` : 'ตั้งแต่ตอนนี้'} ถึง ${when(endsIso!)} หยุดหรือลบได้ทุกเมื่อ`,
        `The banner opens as a window ${({ app: 'in the app', web: 'on the website', both: 'in the app and on the website' } as const)[draft.place]} ${startsLater ? `from ${when(startsIso!)}` : 'from now'} until ${when(endsIso!)}. You can pause or delete it at any time.`),
      () => { void run(); });
  };

  const when = (iso: string) => new Date(iso).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const pause = async (banner: AdminPopupBanner) => {
    setBusy(true); setError('');
    try { await popupBannersApi.pause(userId, banner.id, !banner.paused); await load(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  };
  const remove = (banner: AdminPopupBanner) => triggerConfirm(copy('ลบแบนเนอร์นี้', 'Delete this banner'),
    copy('แบนเนอร์ รูป และสถิติของแบนเนอร์นี้จะถูกลบ และจะไม่แสดงอีก', 'The banner, its picture and its counts are deleted, and it stops showing.'), async () => {
      setBusy(true); setError('');
      try { await popupBannersApi.remove(userId, banner.id); if (draft.id === banner.id) setDraft(newDraft()); await load(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
    });
  const edit = (banner: AdminPopupBanner) => {
    setDraft(draftOf(banner)); setFormError(''); setNotice('');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const audienceText = (item: Pick<Draft, 'plans' | 'line'> & { newWithinDays: number | null; olderThanDays: number | null }) => [
    item.plans.length === POPUP_PLANS.length ? copy('ทุกแพ็กเกจ', 'Every plan') : item.plans.map(plan => copy(...PLAN_WORDS[plan])).join(', '),
    ...(item.line !== 'any' ? [copy(...LINE_WORDS[item.line])] : []),
    ...(item.newWithinDays !== null ? [copy(`สมัครไม่เกิน ${item.newWithinDays} วัน`, `Joined within ${item.newWithinDays} days`)] : []),
    ...(item.olderThanDays !== null ? [copy(`สมัครมาแล้วเกิน ${item.olderThanDays} วัน`, `Joined over ${item.olderThanDays} days ago`)] : []),
  ].join(' · ');

  const card = draft.picture ? { ...draft, picture: draft.picture.preview, width: draft.picture.width, height: draft.picture.height }
    : { ...draft, picture: '', width: 4, height: 3 };
  const previewBlock = (
    <div className="apb-preview" aria-label={copy('ตัวอย่างที่ผู้ใช้เห็น', 'What people see')}>
      <small className="apb-label">{copy('ตัวอย่างที่ผู้ใช้เห็น', 'What people see')}</small>
      <div className="apb-preview-stage"><PopupCard banner={card} preview /></div>
    </div>
  );
  const form = (
    <div ref={formRef} className={`apb-compose${mobile ? ' is-mobile' : ''}`}>
      <div className="apb-form">
        {draft.id && <p className="apb-editing">{copy('กำลังแก้ไขแบนเนอร์ที่มีอยู่', 'Editing an existing banner')}</p>}
        <div className="apb-field">
          <span className="apb-label">{copy('รูปแบนเนอร์', 'Banner picture')}</span>
          <div className="apb-picture-row">
            <button type="button" className="ui-button ui-button-secondary apb-button" disabled={busy || pictureBusy} onClick={() => pictureInput.current?.click()} data-testid="popup-picture-pick">
              <ImagePlus size={16} aria-hidden="true" />{pictureBusy ? copy('กำลังเตรียมรูป…', 'Preparing the picture…') : draft.picture ? copy('เปลี่ยนรูป', 'Change picture') : copy('เลือกรูป', 'Choose a picture')}
            </button>
            {draft.picture && <small>{`${draft.picture.width.toLocaleString(locale)} × ${draft.picture.height.toLocaleString(locale)} px${draft.picture.bytes ? ` · ${Math.max(1, Math.round(draft.picture.bytes / 1024)).toLocaleString(locale)} KB` : ''}`}</small>}
          </div>
          <input ref={pictureInput} type="file" accept={POPUP_PICTURE_ACCEPT} hidden onChange={event => { void choosePicture(event); }} data-testid="popup-picture" />
          <small className="apb-hint">{copy('JPG, PNG หรือ WebP แอปย่อรูปให้เอง แนะนำรูปจัตุรัสหรือแนวตั้ง 4:5', 'JPG, PNG or WebP; the app shrinks it. Square or 4:5 upright works best.')}</small>
        </div>
        <label className="apb-field">
          <span className="apb-label">{copy('หัวข้อ (ไม่บังคับ)', 'Title (optional)')}</span>
          <input className="ui-input" maxLength={POPUP_TITLE_MAX} value={draft.title} onChange={event => set('title', event.target.value)} placeholder={copy('เช่น ฟีเจอร์ใหม่ ออกบิลพร้อม QR', 'e.g. New: invoices with a QR code')} />
        </label>
        <label className="apb-field">
          <span className="apb-label">{copy('ข้อความ (ไม่บังคับ)', 'Text (optional)')}</span>
          <textarea className="ui-input" rows={3} maxLength={POPUP_BODY_MAX} value={draft.body} onChange={event => set('body', event.target.value)} placeholder={copy('ข้อความสั้น ๆ ใต้รูป', 'A few words under the picture')} />
          <small className="apb-count">{draft.body.length.toLocaleString(locale)}/{POPUP_BODY_MAX.toLocaleString(locale)}</small>
        </label>
        <div className="apb-pair">
          <label className="apb-field">
            <span className="apb-label">{copy('ข้อความบนปุ่ม (ไม่บังคับ)', 'Button words (optional)')}</span>
            <input className="ui-input" maxLength={POPUP_BUTTON_MAX} value={draft.buttonLabel} onChange={event => set('buttonLabel', event.target.value)} placeholder={copy('เช่น ดูรายละเอียด', 'e.g. Learn more')} />
          </label>
          <label className="apb-field">
            <span className="apb-label">{copy('ลิงก์ของปุ่ม', 'Button link')}</span>
            <input className="ui-input" inputMode="url" maxLength={POPUP_LINK_MAX} value={draft.buttonLink} onChange={event => set('buttonLink', event.target.value)} placeholder="/plans" />
          </label>
        </div>
        <small className="apb-hint">{copy('หน้าในแอป เช่น /plans หรือ /settings?view=line · เว็บอื่นใช้ https:// และจะเปิดในแท็บใหม่', 'An app page such as /plans or /settings?view=line · other sites use https:// and open in a new tab')}</small>

        <Choice label={copy('แสดงที่', 'Show on')} value={draft.place} options={['app', 'web', 'both'] as const} onChange={value => set('place', value)} words={PLACE_WORDS} copy={copy} />

        <fieldset className="apb-field">
          <legend>{copy('ช่วงเวลาที่แสดง (เวลาประเทศไทย)', 'When it shows (Thai time)')}</legend>
          <div className="apb-pair">
            <label className="apb-sub"><span>{copy('เริ่ม', 'Starts')}</span><input className="ui-input" type="datetime-local" value={draft.starts} onChange={event => set('starts', event.target.value)} /></label>
            <label className="apb-sub"><span>{copy('สิ้นสุด', 'Ends')}</span><input className="ui-input" type="datetime-local" value={draft.ends} onChange={event => set('ends', event.target.value)} /></label>
          </div>
          <div className="apb-chips" aria-label={copy('จำนวนวัน', 'Number of days')}>
            {DURATIONS.map(days => (
              <button key={days} type="button" className={`apb-chip${spanDays === days ? ' is-on' : ''}`} onClick={() => setDuration(days)}>{copy(`${days} วัน`, `${days} ${days === 1 ? 'day' : 'days'}`)}</button>
            ))}
          </div>
          {spanDays !== null && <small className="apb-hint">{copy(`แสดงทั้งหมด ${Number(spanDays.toFixed(1)).toLocaleString(locale)} วัน`, `Shows for ${Number(spanDays.toFixed(1))} days in all`)}</small>}
        </fieldset>

        <Choice label={copy('ความถี่', 'How often')} value={draft.frequency} options={['once', 'daily', 'always'] as const} onChange={value => set('frequency', value)} words={FREQUENCY_WORDS} copy={copy} />

        {draft.place !== 'web' && (
          <fieldset className="apb-field apb-audience">
            <legend>{copy('ใครเห็นในแอป', 'Who sees it in the app')}</legend>
            <div className="apb-chips" role="group" aria-label={copy('แพ็กเกจ', 'Plans')}>
              {POPUP_PLANS.map(plan => {
                const on = draft.plans.includes(plan);
                return <button key={plan} type="button" aria-pressed={on} className={`apb-chip${on ? ' is-on' : ''}`} onClick={() => set('plans', on ? draft.plans.filter(item => item !== plan) : POPUP_PLANS.filter(item => item === plan || draft.plans.includes(item)))}>{copy(...PLAN_WORDS[plan])}</button>;
              })}
            </div>
            <small className="apb-hint">{copy('ไม่ให้คนที่จ่ายเงินแล้วเห็น: เอา Plus และ Pro ออก', 'To hide it from paying people, untick Plus and Pro.')}</small>
            <div className="apb-pair">
              <label className="apb-sub"><span>{copy('LINE', 'LINE')}</span>
                <select className="ui-input" value={draft.line} onChange={event => set('line', event.target.value as PopupLine)}>
                  {(['any', 'linked', 'unlinked'] as const).map(value => <option key={value} value={value}>{copy(...LINE_WORDS[value])}</option>)}
                </select>
              </label>
              <label className="apb-sub"><span>{copy('อายุบัญชี', 'Account age')}</span>
                <select className="ui-input" value={draft.age} onChange={event => set('age', event.target.value as Age)}>
                  <option value="any">{copy('ทุกบัญชี', 'Every account')}</option>
                  <option value="new">{copy('สมัครไม่เกิน … วัน', 'Joined within … days')}</option>
                  <option value="old">{copy('สมัครมาแล้วเกิน … วัน', 'Joined over … days ago')}</option>
                </select>
              </label>
            </div>
            {draft.age !== 'any' && (
              <label className="apb-sub apb-days"><span>{copy('จำนวนวัน', 'Days')}</span><input className="ui-input" type="number" inputMode="numeric" min={1} max={3650} value={draft.ageDays} onChange={event => set('ageDays', event.target.value)} /></label>
            )}
            {draft.place === 'both' && <small className="apb-hint">{copy('หน้าเว็บไซต์แสดงกับผู้เยี่ยมชมทุกคน (ยังไม่ได้เข้าสู่ระบบ)', 'On the website it shows to every visitor (not signed in).')}</small>}
          </fieldset>
        )}

        <label className="apb-field">
          <span className="apb-label">{copy('ความสำคัญ', 'Priority')}</span>
          <select className="ui-input" value={draft.priority} onChange={event => set('priority', Number(event.target.value))}>
            {PRIORITY_WORDS.map((words, index) => <option key={index} value={index}>{copy(...words)}</option>)}
          </select>
          <small className="apb-hint">{copy('ถ้ามีหลายแบนเนอร์พร้อมกัน แสดงทีละหนึ่ง อันที่สำคัญกว่าก่อน ถ้าเท่ากันแสดงอันใหม่กว่า', 'When several could show, one opens: the higher priority, then the newest.')}</small>
        </label>

        {/* Phones: the preview comes before the buttons, so it is seen before saving. */}
        {mobile && previewBlock}
        {formError && <p className="apb-error" role="alert">{formError}</p>}
        {notice && <p className="apb-notice" role="status">{notice}</p>}
        <div className="apb-buttons">
          <button type="button" className="ui-button ui-button-primary apb-button" disabled={busy || pictureBusy} onClick={save} data-testid="popup-save">
            {draft.id ? copy('บันทึกการแก้ไข', 'Save changes') : copy('สร้างแบนเนอร์', 'Create banner')}
          </button>
          <button type="button" className="ui-button ui-button-secondary apb-button" disabled={!draft.picture} onClick={() => setPreview(draft)}><Eye size={16} aria-hidden="true" />{copy('ดูหน้าต่างจริง', 'Open the real window')}</button>
          {draft.id && <button type="button" className="ui-button ui-button-secondary apb-button" disabled={busy} onClick={() => { setDraft(newDraft()); setFormError(''); }}>{copy('ยกเลิกการแก้ไข', 'Cancel editing')}</button>}
        </div>
      </div>
      {!mobile && previewBlock}
    </div>
  );

  const rows = banners && banners.length > 0 && (
    <ul className="apb-list">
      {banners.map(banner => {
        const clicked = banner.stats.view ? Math.round((banner.stats.click / banner.stats.view) * 100) : 0;
        return (
          <li key={banner.id} className="apb-item" data-testid="popup-row">
            <img className="apb-thumb" src={banner.picture} alt="" loading="lazy" />
            <div className="apb-item-main">
              <div className="apb-item-head">
                <b>{banner.title || copy('ไม่มีหัวข้อ', 'No title')}</b>
                <span className={`apb-state is-${banner.status}`}>{copy(...STATUS_WORDS[banner.status])}</span>
              </div>
              <p>{copy(...PLACE_WORDS[banner.place])} · {copy(...FREQUENCY_WORDS[banner.frequency])}{banner.priority ? ` · ${copy('ความสำคัญ', 'Priority')} ${copy(...PRIORITY_WORDS[banner.priority])}` : ''}</p>
              <p>{when(banner.startsAt)} – {when(banner.endsAt)}</p>
              {banner.place !== 'web' && <p>{copy('ในแอป', 'In the app')}: {audienceText(banner)}</p>}
              <p className="apb-stats">
                {copy(`เห็น ${banner.stats.view.toLocaleString(locale)} เครื่อง`, `Seen on ${banner.stats.view} devices`)} · {copy(`กดปุ่ม ${banner.stats.click.toLocaleString(locale)}`, `${banner.stats.click} taps`)}{banner.stats.view ? ` (${clicked}%)` : ''} · {copy(`กดปิด ${banner.stats.close.toLocaleString(locale)}`, `${banner.stats.close} closed`)}
              </p>
              <div className="apb-actions">
                <button type="button" className="ui-button ui-button-secondary apb-small" disabled={busy} onClick={() => edit(banner)}><Pencil size={14} aria-hidden="true" />{copy('แก้ไข', 'Edit')}</button>
                {banner.status !== 'ended' && <button type="button" className="ui-button ui-button-secondary apb-small" disabled={busy} onClick={() => { void pause(banner); }}>{banner.paused ? <><Play size={14} aria-hidden="true" />{copy('แสดงต่อ', 'Resume')}</> : <><Pause size={14} aria-hidden="true" />{copy('หยุดชั่วคราว', 'Pause')}</>}</button>}
                <button type="button" className="ui-button ui-button-secondary apb-small" onClick={() => setPreview(banner)}><Eye size={14} aria-hidden="true" />{copy('ดูหน้าต่างจริง', 'Open the real window')}</button>
                <button type="button" className="ui-button ui-button-secondary apb-small apb-danger" disabled={busy} onClick={() => remove(banner)}><Trash2 size={14} aria-hidden="true" />{copy('ลบ', 'Delete')}</button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
  const empty = banners && banners.length === 0 && <p className="apb-empty">{copy('ยังไม่มีแบนเนอร์ สร้างแบนเนอร์แรกได้จากฟอร์มด้านบน', 'No banners yet. Create the first one with the form above.')}</p>;
  const failed = error && <p className="apb-error" role="alert">{error}</p>;
  const loading = !banners && !error && <SkeletonBlock className="h-32 w-full rounded-2xl" />;
  const previewCard = preview && ('status' in preview
    ? preview
    : { ...preview, picture: preview.picture?.preview ?? '', width: preview.picture?.width ?? 4, height: preview.picture?.height ?? 3 });
  const previewWindow = previewCard && <PopupWindow banner={previewCard} onClose={() => setPreview(null)} onOpen={() => setPreview(null)} />;
  const listNote = <p className="apb-hint">{copy('นับเครื่องละครั้งต่อแบนเนอร์ ไม่เก็บว่าเป็นบัญชีใด', 'Each device counts once per banner; no account is recorded.')}</p>;

  if (mobile) {
    return (
      <div className="apb is-mobile">
        {previewWindow}
        <div className="ksm-group-title"><h3>{draft.id ? copy('แก้ไขแบนเนอร์', 'Edit banner') : copy('สร้างแบนเนอร์ใหม่', 'New banner')}</h3></div>
        <div className="ksm-panel apb-panel">{form}</div>
        <div className="ksm-group-title"><h3>{copy('แบนเนอร์ทั้งหมด', 'All banners')}</h3></div>
        {failed}{loading}
        {(rows || empty) && <div className="ksm-panel apb-panel">{rows}{empty}{listNote}</div>}
      </div>
    );
  }
  return (
    <div className="apb space-y-4">
      {previewWindow}
      <section className={`${uiSurface} p-5 sm:p-6`}>
        <div className="apb-section-head">
          <div>
            <h2 className="text-[15px] font-semibold">{draft.id ? copy('แก้ไขแบนเนอร์', 'Edit banner') : copy('สร้างแบนเนอร์ใหม่', 'New banner')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('รูปพร้อมข้อความและปุ่ม ขึ้นเป็นหน้าต่างเมื่อผู้ใช้เปิดแอปหรือเปิดหน้าเว็บไซต์ ตามเวลาและกลุ่มคนที่เลือก', 'A picture with words and a button, opening as a window when people open the app or the website, at the times and for the people chosen.')}</p>
          </div>
          {draft.id && <button type="button" className="ui-button ui-button-secondary apb-small" onClick={() => setDraft(newDraft())}><Plus size={14} aria-hidden="true" />{copy('แบนเนอร์ใหม่', 'New banner')}</button>}
        </div>
        {form}
      </section>
      <section className={`${uiSurface} p-5 sm:p-6`}>
        <h2 className="mb-3 text-[15px] font-semibold">{copy('แบนเนอร์ทั้งหมด', 'All banners')}</h2>
        {failed}{loading}{rows}{empty}
        {banners && banners.length > 0 && listNote}
      </section>
    </div>
  );
}
