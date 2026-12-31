import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Eye, ImagePlus, MessageSquare, Send, Star, X } from 'lucide-react';
import { BROADCAST_DAYS, BROADCAST_MAX, type BroadcastResult } from '../../../../shared/broadcast';
import { BrandLogo } from '../../components/brand/BrandLogo';
import { SkeletonBlock } from '../../components/ui/AppLoadingSkeleton';
import { uiSurface } from '../../components/ui/uiStyles';
import { broadcastApi, lineBroadcastApi, type LineBroadcastRecord, type LineBroadcastScheduled } from '../../services/broadcast';
import { LineLogo } from '../../components/ui/LineLogo';
import { BroadcastWindow } from '../broadcast/BroadcastPrompt';
import type { Confirm } from './groupUi';
import { LINE_PICTURE_ACCEPT, PictureError, prepareBroadcastPicture, type BroadcastPicture } from './broadcastPicture';
import './adminBroadcast.css';

/** Pictures in one LINE send (backend/src/handlers/line-broadcast.ts LINE_BROADCAST_PICTURES). */
const LINE_PICTURES = 4;
const AHEAD_DAYS = 60;
/** A time as a datetime-local field holds it, in the computer's own zone (Bangkok for the owner). */
function localInput(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
/** An hour from now, on the next five minutes. */
function defaultSendAt(): string {
  const at = new Date(Date.now() + 60 * 60_000);
  at.setMinutes(Math.ceil(at.getMinutes() / 5) * 5, 0, 0);
  return localInput(at);
}

// ส่งข้อความถึงผู้ใช้ (owner, 2026-11-03: "พิมพ์ไปหา user ทุกคนได้ ... ขึ้นหน้าจอในเว็บเขา ... ให้เขาตอบกลับเราได้ด้วย"). The owner
// writes one message; every account that existed when it was sent sees it once, the next time it opens the app, and can
// score the app and answer. The answers and the scores come back here; a written answer is also a conversation in
// ข้อความจากผู้ใช้, where the team can answer it.

type Copy = (th: string, en: string) => string;

function Stars({ value, size = 13 }: { value: number; size?: number }) {
  return <span className="abc-stars" aria-hidden="true">{[1, 2, 3, 4, 5].map(score => <Star key={score} size={size} className={score <= value ? 'is-on' : ''} />)}</span>;
}

function Result({ result, copy, locale, onEnd, onOpenFeedback, onPreview, mobile, past = false }: {
  result: BroadcastResult; copy: Copy; locale: string; onEnd?: () => void; onOpenFeedback?: () => void; onPreview?: () => void; mobile: boolean; past?: boolean;
}) {
  const when = (at: string) => new Date(at).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const scored = result.ratings.reduce((sum, count) => sum + count, 0);
  const maxScore = Math.max(1, ...result.ratings);
  const tiles: [string, string, number | string][] = [
    ['ส่งถึง', 'Sent to', result.audience], ['เห็นแล้ว', 'Seen', result.seen], ['ตอบแล้ว', 'Answered', result.answered], ['ปิดไป', 'Closed', result.dismissed],
  ];
  return (
    <div className={`abc-result${mobile ? ' is-mobile' : ''}`}>
      <div className="abc-result-head">
        <span className={`abc-state${result.endedAt ? '' : ' is-live'}`}>{result.endedAt ? copy('หยุดแสดงแล้ว', 'Stopped') : copy('กำลังแสดง', 'Showing')}</span>
        <small>{copy(`ส่งเมื่อ ${when(result.createdAt)}`, `Sent ${when(result.createdAt)}`)}{result.endedAt ? ` · ${copy(`หยุดเมื่อ ${when(result.endedAt)}`, `stopped ${when(result.endedAt)}`)}` : ''}</small>
      </div>
      <p className="abc-body">{result.body}</p>
      <div className="abc-tiles">
        {tiles.map(([th, en, value]) => <div key={th}><small>{copy(th, en)}</small><b>{Number(value).toLocaleString(locale)}</b></div>)}
        <div><small>{copy('คะแนนเฉลี่ย', 'Average score')}</small><b>{result.average === null ? '—' : result.average.toLocaleString(locale, { minimumFractionDigits: 1 })}</b>{scored > 0 && <em>{copy(`จาก ${scored} คน`, `${scored} scores`)}</em>}</div>
      </div>
      {result.askRating && scored > 0 && (
        <div className="abc-dist" role="img" aria-label={copy('จำนวนคนที่ให้แต่ละคะแนน', 'How many gave each score')}>
          {[5, 4, 3, 2, 1].map(score => (
            <div key={score} className="abc-dist-row"><span>{score}</span><Star size={12} className="is-on" aria-hidden="true" /><i><b style={{ width: `${(result.ratings[score - 1] / maxScore) * 100}%` }} /></i><em>{result.ratings[score - 1]}</em></div>
          ))}
        </div>
      )}
      {!past && !result.endedAt && onEnd && (
        <div className="abc-result-actions">
          {onPreview && <button type="button" className="ui-button ui-button-secondary" onClick={onPreview}><Eye size={16} aria-hidden="true" />{copy('ดูหน้าต่างจริง', 'Open the real window')}</button>}
          <button type="button" className="ui-button ui-button-secondary" onClick={onEnd}>{copy('หยุดแสดงข้อความนี้', 'Stop showing this message')}</button>
        </div>
      )}
      <h3 className="abc-subhead">{copy(`คำตอบ ${result.replies.length.toLocaleString(locale)} รายการ`, `${result.replies.length} answers`)}</h3>
      {result.replies.length ? (
        <ul className="abc-replies">
          {result.replies.map(reply => (
            <li key={reply.userId}>
              <div className="abc-reply-head"><b>{reply.name}</b><small>{reply.publicId} · {when(reply.at)}</small></div>
              {reply.rating && <div className="abc-reply-score"><Stars value={reply.rating} /><span>{copy(`${reply.rating} จาก 5`, `${reply.rating} of 5`)}</span></div>}
              {reply.reply && <p>{reply.reply}</p>}
              {reply.threadId && onOpenFeedback && <button type="button" className="abc-link" onClick={onOpenFeedback}><MessageSquare size={14} aria-hidden="true" />{copy('ตอบกลับในข้อความจากผู้ใช้', 'Reply in User feedback')}</button>}
            </li>
          ))}
        </ul>
      ) : <p className="abc-empty">{copy('ยังไม่มีคำตอบ คำตอบจะขึ้นที่นี่เมื่อผู้ใช้เปิดแอปและตอบกลับ', 'No answers yet. They appear here once people open the app and answer.')}</p>}
    </div>
  );
}

export default function AdminBroadcast({ userId, triggerConfirm, language, onOpenFeedback, mobile = false, owner = false }: {
  userId: string; triggerConfirm: Confirm; language: 'th' | 'en'; onOpenFeedback?: () => void; mobile?: boolean; owner?: boolean;
}) {
  const copy: Copy = (th, en) => (language === 'th' ? th : en);
  const locale = language === 'th' ? 'th-TH' : 'en-GB';
  const [results, setResults] = useState<BroadcastResult[] | null>(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [askRating, setAskRating] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  // The real window people see, opened here (an admin account is never shown its own message).
  const [preview, setPreview] = useState<{ body: string; askRating: boolean; createdAt: string } | null>(null);
  const [previewKey, setPreviewKey] = useState(0);

  // ส่งทาง LINE (owner, 2026-12-07): the same words as เลขา's chat message to every account linked to LINE, owner only.
  const [lineSent, setLineSent] = useState<LineBroadcastRecord[]>([]);
  const [lineWaiting, setLineWaiting] = useState<LineBroadcastScheduled[]>([]);
  const loadLine = useCallback((signal?: AbortSignal) => (owner
    ? lineBroadcastApi.status(userId, signal).then(result => {
      if (!signal?.aborted) { setLineSent(Array.isArray(result?.history) ? result.history : []); setLineWaiting(Array.isArray(result?.scheduled) ? result.scheduled : []); }
      return { recipients: Number(result?.recipients) || 0, left: typeof result?.left === 'number' ? result.left : null };
    })
    : Promise.resolve({ recipients: 0, left: null })), [owner, userId]);
  useEffect(() => { const controller = new AbortController(); loadLine(controller.signal).catch(() => undefined); return () => controller.abort(); }, [loadLine]);
  // Pictures for LINE only (owner, 2026-12-11: banners and ads, then "อยากให้มันเพิ่มได้หลายรูป"): up to four, each shrunk here
  // to a JPEG LINE accepts, sent above the words in the order chosen.
  const [pictures, setPictures] = useState<BroadcastPicture[]>([]);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [pictureError, setPictureError] = useState('');
  const pictureInput = useRef<HTMLInputElement>(null);
  const choosePicture = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    const room = LINE_PICTURES - pictures.length;
    setPictureError(files.length > room ? copy(`เลือกได้อีก ${room} รูป (สูงสุด ${LINE_PICTURES} รูป) ใช้ ${room} รูปแรกที่เลือก`, `${room} more fit (at most ${LINE_PICTURES}); the first ${room} chosen are used.`) : '');
    setPictureBusy(true);
    try {
      for (const file of files.slice(0, Math.max(0, room))) {
        const prepared = await prepareBroadcastPicture(file);
        setPictures(current => (current.length < LINE_PICTURES ? [...current, prepared] : current));
      }
    } catch (cause) { setPictureError(cause instanceof PictureError ? copy(cause.message, cause.en) : copy('เตรียมรูปไม่สำเร็จ กรุณาเลือกรูปใหม่', 'The picture could not be prepared. Please choose another.')); }
    finally { setPictureBusy(false); }
  };
  // A time to send (owner, 2026-12-11: "ตั้งเวลาลงได้ ... ลงโพสต์กูตั้งไว้ก่อน").
  const [scheduleOn, setScheduleOn] = useState(false);
  const [sendAt, setSendAt] = useState('');

  const load = useCallback((signal?: AbortSignal) => {
    setError('');
    return broadcastApi.results(userId, signal)
      .then(result => { if (!signal?.aborted) setResults(result.results); })
      .catch(cause => { if (!signal?.aborted) setError((cause as Error).message); });
  }, [userId]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const active = results?.find(result => !result.endedAt) ?? null;
  const past = (results ?? []).filter(result => result !== active);
  const text = body.trim();
  const send = () => {
    if (!text || busy) return;
    triggerConfirm(copy('ส่งข้อความถึงผู้ใช้ทุกคน', 'Send to everyone'),
      copy(`ข้อความนี้จะขึ้นบนหน้าจอของทุกบัญชีครั้งถัดไปที่เปิดแอป${active ? ' และข้อความที่แสดงอยู่ตอนนี้จะหยุดแสดง' : ''}`, `This shows on every account's screen the next time it opens the app${active ? ', and the message showing now stops' : ''}.`),
      async () => {
        setBusy(true); setNotice('');
        try { await broadcastApi.send(userId, text, askRating); setBody(''); setNotice(copy('ส่งข้อความแล้ว ผู้ใช้จะเห็นเมื่อเปิดแอปครั้งถัดไป', 'Sent. People see it the next time they open the app.')); await load(); }
        catch (cause) { setError((cause as Error).message); }
        finally { setBusy(false); }
      });
  };
  const sendLine = async () => {
    if ((!text && !pictures.length) || busy || pictureBusy) return;
    setNotice(''); setError('');
    const at = scheduleOn ? new Date(sendAt) : null;
    if (at && (!sendAt || Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 2 * 60_000)) {
      setError(copy('เลือกเวลาส่งที่ยังไม่ถึง อย่างน้อย 2 นาทีจากนี้', 'Choose a time at least 2 minutes from now.')); return;
    }
    if (at && at.getTime() > Date.now() + AHEAD_DAYS * 86_400_000) { setError(copy(`ตั้งเวลาล่วงหน้าได้ไม่เกิน ${AHEAD_DAYS} วัน`, `At most ${AHEAD_DAYS} days ahead.`)); return; }
    setBusy(true);
    let recipients = 0, left: number | null = null;
    try { ({ recipients, left } = await loadLine()); } catch (cause) { setError((cause as Error).message); setBusy(false); return; }
    setBusy(false);
    if (!recipients && !at) { setError(copy('ยังไม่มีบัญชีที่เชื่อม LINE ให้ส่งถึง', 'No account linked to LINE to send to yet.')); return; }
    if (left === 0 && !at) { setError(copy('โควตาข้อความ LINE ของเดือนนี้หมดแล้ว กรุณาส่งอีกครั้งเมื่อเริ่มโควตาเดือนใหม่', 'This month\'s LINE messages are used up. Please send again when the new month\'s allowance starts.')); return; }
    // As many people as the month's LINE messages still cover (owner, 2026-12-31: "โควต้าเหลือ 15 ข้อความ ... ก็ส่งไปแค่ 15 คน").
    const reach = left === null ? recipients : Math.min(left, recipients), short = !at && reach < recipients;
    const count = pictures.length;
    const what = count ? (text ? `รูป ${count} รูปและข้อความนี้` : `รูป ${count} รูปนี้`) : 'ข้อความนี้';
    const whatEn = count ? (text ? `These ${count} picture(s) and the message` : `These ${count} picture(s)`) : 'This message';
    const people = recipients.toLocaleString(locale);
    const time = at ? when(at.toISOString()) : '';
    const covered = reach.toLocaleString(locale), missed = (recipients - reach).toLocaleString(locale);
    triggerConfirm(at ? copy(`ตั้งเวลาส่งทาง LINE ${time}`, `Send in LINE at ${time}`) : short ? copy(`ส่งทาง LINE ถึง ${covered} จาก ${people} คน`, `Send in LINE to ${covered} of ${people} people`) : copy(`ส่งทาง LINE ถึง ${people} คน`, `Send in LINE to ${people} people`),
      at ? copy(`${what}จะไปขึ้นในแชต LINE ของเลขากระรอก ${time} ถึงทุกบัญชีที่เชื่อม LINE ในเวลานั้น (ตอนนี้ ${people} คน) ยกเว้นคนที่ขอไม่ให้ทักก่อน ใช้โควตาข้อความของ LINE OA คนละ 1 ข้อความ ยกเลิกได้ในรายการ รอส่งตามเวลา ก่อนถึงเวลา`,
        `${whatEn} will appear in เลขากระรอก's LINE chat at ${time}, for every account linked to LINE then (${people} now), except those who asked not to be messaged first. It uses one of the LINE OA's monthly messages per person. You can cancel it under Waiting to send before then.`)
        : short ? copy(`โควตาข้อความของ LINE OA เดือนนี้เหลือ ${covered} ข้อความ ${what}จึงส่งถึง ${covered} คนแรกในรายชื่อ อีก ${missed} คนจะไม่ได้รับ และข้อความเตือนใน LINE จะส่งไม่ได้จนกว่าจะเริ่มโควตาเดือนใหม่ ส่งแล้วถอนคืนไม่ได้`,
          `The LINE OA has ${covered} messages left this month, so this goes to the first ${covered} people on the list; ${missed} will not get it, and LINE reminders cannot go out until the new month's allowance starts. It cannot be taken back.`)
        : copy(`${what}จะไปขึ้นในแชต LINE ของเลขากระรอกทันที ถึงทุกบัญชีที่เชื่อม LINE ไว้ (ยกเว้นคนที่ขอไม่ให้ทักก่อน) ใช้โควตาข้อความของ LINE OA ${people} ข้อความ ส่งแล้วถอนคืนไม่ได้`,
          `${whatEn} will appear in เลขากระรอก's LINE chat right away, for every account linked to LINE (except those who asked not to be messaged first). It uses ${people} of the LINE OA's monthly messages and cannot be taken back.`),
      async () => {
        setBusy(true);
        try {
          const sent = await lineBroadcastApi.send(userId, text, recipients, pictures, pictures[0]?.thumb || undefined, at?.toISOString());
          setBody(''); setPictures([]); setPictureError(''); setScheduleOn(false); setSendAt('');
          setNotice(sent.scheduled
            ? copy(`ตั้งเวลาส่งทาง LINE แล้ว ${when(sent.sendAt ?? at!.toISOString())} ยกเลิกได้ในรายการ รอส่งตามเวลา`, `Set to send in LINE at ${when(sent.sendAt ?? at!.toISOString())}. You can cancel it under Waiting to send.`)
            : copy(`ส่งทาง LINE แล้ว ถึง ${sent.delivered.toLocaleString(locale)} จาก ${sent.recipients.toLocaleString(locale)} คน`, `Sent in LINE to ${sent.delivered} of ${sent.recipients} people.`));
          await loadLine();
        } catch (cause) { setError((cause as Error).message); }
        finally { setBusy(false); }
      });
  };
  const cancelLine = (item: LineBroadcastScheduled) => triggerConfirm(copy('ยกเลิกการส่งตามเวลา', 'Cancel the timed send'),
    copy(`ข้อความที่ตั้งเวลาไว้ ${when(item.sendAt)} จะไม่ถูกส่งทาง LINE`, `The post set for ${when(item.sendAt)} will not be sent in LINE.`), async () => {
      setBusy(true); setNotice(''); setError('');
      try { await lineBroadcastApi.cancel(userId, item.id); setNotice(copy('ยกเลิกการส่งตามเวลาแล้ว', 'The timed send is cancelled.')); await loadLine(); }
      catch (cause) { setError((cause as Error).message); }
      finally { setBusy(false); }
    });
  const when = (at: string) => new Date(at).toLocaleString(locale, { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const pictureCount = (item: LineBroadcastRecord) => item.pictures ?? (item.picture ? 1 : 0);
  const lineHistory = owner && lineSent.length > 0 && (
    <div className="abc-line-history">
      <h3 className="abc-subhead">{copy('ส่งทาง LINE แล้ว', 'Sent in LINE')}</h3>
      <ul>{lineSent.map(item => (
        <li key={item.id} className={item.thumb ? 'has-thumb' : undefined}>
          {item.thumb && <img className="abc-line-thumb" src={item.thumb} alt={copy('รูปที่ส่ง', 'Picture sent')} />}
          <div>{item.body ? <p>{item.body}</p> : <p className="is-muted">{copy('ส่งเฉพาะรูป', 'Picture only')}</p>}<small>{when(item.at)}{pictureCount(item) ? copy(` · รูป ${pictureCount(item)} รูป`, ` · ${pictureCount(item)} picture(s)`) : ''}{item.scheduledFor ? copy(' · ส่งตามเวลาที่ตั้ง', ' · timed') : ''} · {copy(`ถึง ${item.delivered.toLocaleString(locale)} จาก ${item.recipients.toLocaleString(locale)} คน`, `${item.delivered} of ${item.recipients} people`)}</small></div></li>
      ))}</ul>
    </div>
  );
  const lineWaitingList = owner && lineWaiting.length > 0 && (
    <div className="abc-line-history abc-line-waiting" data-testid="admin-line-waiting">
      <h3 className="abc-subhead">{copy('รอส่งตามเวลา', 'Waiting to send')}</h3>
      <ul>{lineWaiting.map(item => (
        <li key={item.id} className={item.thumb ? 'has-thumb' : undefined}>
          {item.thumb && <img className="abc-line-thumb" src={item.thumb} alt={copy('รูปที่จะส่ง', 'Picture to send')} />}
          <div>
            {item.body ? <p>{item.body}</p> : <p className="is-muted">{copy('ส่งเฉพาะรูป', 'Picture only')}</p>}
            <small>{copy(`ส่ง ${when(item.sendAt)}`, `Sends ${when(item.sendAt)}`)}{item.pictures ? copy(` · รูป ${item.pictures} รูป`, ` · ${item.pictures} picture(s)`) : ''}</small>
            <button type="button" className="ui-button ui-button-secondary abc-line-cancel" disabled={busy} onClick={() => cancelLine(item)}><X size={15} aria-hidden="true" />{copy('ยกเลิกการส่ง', 'Cancel')}</button>
          </div>
        </li>
      ))}</ul>
    </div>
  );
  const end = (id: string) => triggerConfirm(copy('หยุดแสดงข้อความนี้', 'Stop showing this message'), copy('คนที่ยังไม่เห็นจะไม่เห็นข้อความนี้แล้ว คำตอบที่ได้รับยังอยู่ครบ', 'People who have not seen it will not see it. The answers you have stay.'), async () => {
    setBusy(true);
    try { await broadcastApi.end(userId, id); await load(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  });

  const composer = (
    <div className={`abc-compose${mobile ? ' is-mobile' : ''}`}>
      <div className="abc-compose-form">
        <label className="abc-field">
          <span>{copy('ข้อความ', 'Message')}</span>
          <textarea className="ui-input" rows={mobile ? 4 : 5} maxLength={BROADCAST_MAX} value={body} onChange={event => setBody(event.target.value)}
            placeholder={copy('เช่น สวัสดีครับ ช่วงนี้ใช้แอปเป็นอย่างไรบ้างครับ มีอะไรอยากให้เราปรับไหมครับ', 'e.g. Hello! How is the app working for you? Anything you would like us to improve?')} />
          <small className="abc-count">{body.length.toLocaleString(locale)}/{BROADCAST_MAX.toLocaleString(locale)}</small>
        </label>
        {owner && (
          <div className="abc-picture">
            <span className="abc-picture-label">{copy(`รูปภาพสำหรับ LINE (ไม่บังคับ สูงสุด ${LINE_PICTURES} รูป ตั้งแต่ 2 รูปขึ้นไปจะแสดงเป็นการ์ดให้ปัดดูตามลำดับ)`, `Pictures for LINE (optional, up to ${LINE_PICTURES}; two or more show as cards to swipe, in order)`)}</span>
            {pictures.length > 0 && (
              <ol className="abc-picture-grid" data-testid="admin-line-pictures">
                {pictures.map((picture, index) => (
                  <li key={`${index}-${picture.bytes}-${picture.width}`} className="abc-picture-tile">
                    <div className="abc-picture-frame">
                      <img src={picture.preview} alt={copy(`รูปที่ ${index + 1} ที่จะส่งทาง LINE`, `Picture ${index + 1} to send in LINE`)} />
                      <span className="abc-picture-no" aria-hidden="true">{index + 1}</span>
                      <button type="button" className="abc-picture-remove" disabled={busy} aria-label={copy(`เอารูปที่ ${index + 1} ออก`, `Remove picture ${index + 1}`)}
                        onClick={() => { setPictures(current => current.filter((_, at) => at !== index)); setPictureError(''); }}><X size={15} aria-hidden="true" /></button>
                    </div>
                    <small>{`${picture.width.toLocaleString(locale)} × ${picture.height.toLocaleString(locale)} px`}<br />{`${Math.max(1, Math.round(picture.bytes / 1024)).toLocaleString(locale)} KB`}</small>
                  </li>
                ))}
              </ol>
            )}
            {pictures.length < LINE_PICTURES && (
              <button type="button" className="ui-button ui-button-secondary abc-picture-button" disabled={busy || pictureBusy} onClick={() => pictureInput.current?.click()} data-testid="admin-line-picture-pick">
                <ImagePlus size={16} aria-hidden="true" />{pictureBusy ? copy('กำลังเตรียมรูป…', 'Preparing the picture…') : pictures.length ? copy(`เพิ่มรูป (อีก ${LINE_PICTURES - pictures.length} รูป)`, `Add pictures (${LINE_PICTURES - pictures.length} more)`) : copy('เลือกรูป', 'Choose pictures')}
              </button>
            )}
            <input ref={pictureInput} type="file" accept={LINE_PICTURE_ACCEPT} multiple hidden onChange={event => { void choosePicture(event); }} data-testid="admin-line-picture" />
            {pictureError && <p className="abc-picture-error" role="alert">{pictureError}</p>}
          </div>
        )}
        {owner && (
          <div className="abc-schedule">
            <label className="abc-check"><input type="checkbox" checked={scheduleOn} disabled={busy} data-testid="admin-line-schedule"
              onChange={event => { setScheduleOn(event.target.checked); if (event.target.checked && !sendAt) setSendAt(defaultSendAt()); }} /><span>{copy('ตั้งเวลาส่งทาง LINE', 'Set a time to send in LINE')}</span></label>
            {scheduleOn && (
              <label className="abc-field abc-schedule-time">
                <span>{copy('วันและเวลาที่จะส่ง', 'Date and time to send')}</span>
                <input type="datetime-local" className="ui-input" value={sendAt} step={300} min={localInput(new Date(Date.now() + 2 * 60_000))}
                  max={localInput(new Date(Date.now() + AHEAD_DAYS * 86_400_000))} onChange={event => setSendAt(event.target.value)} data-testid="admin-line-send-at" />
              </label>
            )}
          </div>
        )}
        <label className="abc-check"><input type="checkbox" checked={askRating} onChange={event => setAskRating(event.target.checked)} /><span>{copy('ขอให้ให้คะแนนแอป 1–5 ดาวด้วย', 'Also ask for a 1–5 star score')}</span></label>
        <div className="abc-buttons">
          <button type="button" className="ui-button ui-button-primary abc-send" disabled={!text || busy} onClick={send}><Send size={16} aria-hidden="true" />{copy('ส่งถึงทุกคน', 'Send to everyone')}</button>
          {owner && <button type="button" className="ui-button ui-button-secondary abc-send" disabled={(!text && !pictures.length) || busy || pictureBusy} onClick={() => { void sendLine(); }} data-testid="admin-line-broadcast"><LineLogo size={18} />{scheduleOn ? copy('ตั้งเวลาส่งทาง LINE', 'Send in LINE later') : copy('ส่งทาง LINE', 'Send in LINE')}</button>}
          <button type="button" className="ui-button ui-button-secondary abc-send" disabled={!text} onClick={() => { setPreviewKey(key => key + 1); setPreview({ body: text, askRating, createdAt: new Date().toISOString() }); }}><Eye size={16} aria-hidden="true" />{copy('ดูหน้าต่างจริง', 'Open the real window')}</button>
        </div>
        <p className="abc-hint">{copy(`ขึ้นบนหน้าจอของทุกบัญชีครั้งถัดไปที่เปิดแอปหรือกลับมาที่แอป บัญชีละครั้ง นาน ${BROADCAST_DAYS} วันหรือจนกว่าจะหยุดแสดง ส่งใหม่เมื่อใด ข้อความเดิมจะหยุดแสดง บัญชีแอดมินจะไม่เห็นข้อความของตัวเองตอนเปิดแอป กด ดูหน้าต่างจริง เพื่อดูแบบที่ผู้ใช้เห็น`, `Shows once on every account's screen the next time it opens or comes back to the app, for ${BROADCAST_DAYS} days or until you stop it. A new message replaces the one showing. Admin accounts are not shown their own message; use Open the real window to see what people see.`)}</p>
        {owner && <p className="abc-hint">{copy('ส่งทาง LINE: ข้อความไปขึ้นในแชตของเลขากระรอกทันที ถึงทุกบัญชีที่เชื่อม LINE พร้อมปุ่ม ส่งสลิป จดรายการ เสนอฟีเจอร์ และ ไม่ต้องทักนะ (ข้อเสนอที่พิมพ์มาเข้ากล่องแจ้งปัญหา) รูปภาพส่งเฉพาะทาง LINE ได้สูงสุด 4 รูป ขึ้นก่อนข้อความตามลำดับ และไม่แสดงในหน้าต่างข้อความในแอป ตั้งเวลาส่งล่วงหน้าได้ไม่เกิน 60 วัน ระบบส่งภายในประมาณ 1 นาทีหลังเวลาที่ตั้ง', 'Send in LINE: the message appears in เลขากระรอก\'s chat right away for every account linked to LINE, with ส่งสลิป, จดรายการ, เสนอฟีเจอร์ and ไม่ต้องทักนะ taps (suggestions typed after เสนอฟีเจอร์ arrive in the แจ้งปัญหา inbox). Up to 4 pictures go in LINE only, above the message in order; they are not shown in the in-app window. A send can be set up to 60 days ahead and goes out within about a minute of its time.')}</p>}
        {notice && <p className="abc-notice" role="status">{notice}</p>}
        {lineWaitingList}
        {lineHistory}
      </div>
      <div className="abc-preview" aria-label={copy('ตัวอย่างที่ผู้ใช้เห็น', 'What people see')}>
        <small className="abc-preview-label">{copy('ตัวอย่างที่ผู้ใช้เห็น', 'What people see')}</small>
        <div className="abc-preview-card">
          <div className="abc-preview-head"><span aria-hidden="true"><BrandLogo size={18} /></span><b>{copy('ข้อความจากทีมกระรอก', 'A message from the Krarok team')}</b></div>
          <p className={text ? '' : 'is-placeholder'}>{text || copy('ข้อความของคุณจะแสดงตรงนี้', 'Your message shows here')}</p>
          {askRating && <div className="abc-preview-stars"><Stars value={0} size={20} /></div>}
          <div className="abc-preview-input">{copy('ตอบทีมงาน', 'Answer the team')}</div>
          <div className="abc-preview-button">{copy('ส่งคำตอบ', 'Send answer')}</div>
        </div>
      </div>
    </div>
  );

  const previewWindow = preview && (
    <BroadcastWindow key={previewKey} open notice={{ id: 'preview', ...preview }} onClose={() => setPreview(null)} onAnswer={async () => { /* a preview sends nothing */ }} />
  );
  const failed = error && <div role="alert" className={mobile ? 'ksm-empty ksm-admin-error' : 'rounded-2xl border border-red-300/60 bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-300'}>{mobile ? <><h3>{copy('โหลดข้อความไม่สำเร็จ', 'Could not load messages')}</h3><p>{error}</p></> : error}</div>;
  const loading = !results && !error && <SkeletonBlock className="h-40 w-full rounded-2xl" />;

  if (mobile) {
    return (
      <div className="abc is-mobile">
        <div className="ksm-group-title"><h3>{copy('เขียนข้อความใหม่', 'New message')}</h3></div>
        <div className="ksm-panel abc-panel">{composer}</div>
        {failed}{loading}
        {active && <><div className="ksm-group-title"><h3>{copy('ข้อความที่แสดงอยู่', 'Showing now')}</h3></div><div className="ksm-panel abc-panel"><Result result={active} copy={copy} locale={locale} onEnd={() => end(active.id)} onPreview={() => { setPreviewKey(key => key + 1); setPreview({ body: active.body, askRating: active.askRating, createdAt: active.createdAt }); }} onOpenFeedback={onOpenFeedback} mobile /></div></>}
        {previewWindow}
        {past.length > 0 && <><div className="ksm-group-title"><h3>{copy('ข้อความก่อนหน้า', 'Earlier messages')}</h3></div>{past.map(result => <div key={result.id} className="ksm-panel abc-panel"><Result result={result} copy={copy} locale={locale} onOpenFeedback={onOpenFeedback} mobile past /></div>)}</>}
      </div>
    );
  }

  return (
    <div className="abc space-y-4">
      {previewWindow}
      <section className={`${uiSurface} p-5 sm:p-6`}>
        <h2 className="text-[15px] font-semibold">{copy('ส่งข้อความถึงผู้ใช้ทุกคน', 'Message everyone')}</h2>
        <p className="mt-1 text-xs leading-relaxed text-brand-muted">{copy('ข้อความขึ้นบนหน้าจอเมื่อผู้ใช้เปิดแอป เขาให้คะแนนและตอบกลับได้ คำตอบที่เป็นข้อความจะเข้า ข้อความจากผู้ใช้ ด้วย เพื่อให้ตอบกลับได้', 'The message shows when people open the app. They can score the app and answer; written answers also arrive in User feedback, where you can reply.')}</p>
        {composer}
      </section>
      {failed}{loading}
      {active && <section className={`${uiSurface} p-5 sm:p-6`}><h2 className="mb-3 text-[15px] font-semibold">{copy('ข้อความที่แสดงอยู่', 'Showing now')}</h2><Result result={active} copy={copy} locale={locale} onEnd={() => end(active.id)} onPreview={() => { setPreviewKey(key => key + 1); setPreview({ body: active.body, askRating: active.askRating, createdAt: active.createdAt }); }} onOpenFeedback={onOpenFeedback} mobile={false} /></section>}
      {past.length > 0 && (
        <section className={`${uiSurface} p-5 sm:p-6`}>
          <h2 className="mb-3 text-[15px] font-semibold">{copy('ข้อความก่อนหน้า', 'Earlier messages')}</h2>
          <div className="space-y-3">{past.map(result => (
            <details key={result.id} className="abc-past"><summary><span className="truncate">{result.body}</span><small>{copy(`ตอบ ${result.answered} · คะแนน ${result.average ?? '—'}`, `${result.answered} answers · score ${result.average ?? '—'}`)}</small></summary>
              <Result result={result} copy={copy} locale={locale} onOpenFeedback={onOpenFeedback} mobile={false} past /></details>
          ))}</div>
        </section>
      )}
    </div>
  );
}
