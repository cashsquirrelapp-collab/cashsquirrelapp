import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { Check, ImagePlus, Loader2, StickyNote, Trash2, X } from 'lucide-react';
import { BOARD_COVERS, BOARD_GOAL_MAX, BOARD_LINE_MAX, BOARD_NOTE_MAX, BOARD_NOTE_TONES, BOARD_PAPERS, BOARD_PINS_MAX, BOARD_TITLE_MAX, hasCover, lookFiles, newPinId, ownCover, type BoardCoverId, type BoardLook, type BoardPaper, type BoardPin } from '../../../../shared/boardLook';
import { vaultFileUrl } from '../../services/vault';
import { useVaultMaybe } from '../vault/VaultProvider';
import { COVER_NAMES } from './coverNames';
import NumberInput from '../../components/ui/NumberInput';
import { BoardArt } from './BoardArt';
import { PICTURE_ACCEPT, boardPicture } from './boardPicture';
import { T, tr } from '../../i18n/tr';
import './boardLook.css';

// แต่งบอร์ด (owner, 2026-12-22): the cover, the name, the paper and what is pinned, each kept the moment it is chosen, as everywhere else on
// ตารางงาน. Small on purpose (owner, same day: "มันใหญ่ไปแล้วมันก็ดูไม่ค่อยแกม"): one thing at a time behind four tabs, a glass panel beside
// the board on computers and half a sheet on phones, so the board itself is what shows each change.

const PAPER_NAMES: Record<BoardPaper, string> = { plain: T("เรียบ"), dots: T("จุด"), grid: T("ตาราง"), lines: T("เส้น") };

type DressTab = 'cover' | 'words' | 'pins' | 'paper';
const TABS: readonly { id: DressTab; label: string }[] = [{ id: 'cover', label: T("ปก") }, { id: 'words', label: T("ข้อความ") }, { id: 'pins', label: T("ของแปะ") }, { id: 'paper', label: T("พื้น") }];

const tidyWords = (typed: string) => typed.replace(/\s+/g, ' ').trim();
const tidyBaht = (typed: string) => { const baht = Math.min(BOARD_GOAL_MAX, Math.round(Number(typed) || 0)); return baht > 0 ? String(baht) : ''; };

/** What is typed is kept a moment after the last letter, and at once when the field is left. */
function useKept(value: string, tidy: (typed: string) => string, onKeep: (value: string) => void) {
  const [typed, setTyped] = React.useState(value);
  const kept = React.useRef(value), keep = React.useRef(onKeep);
  keep.current = onKeep;
  // Changed elsewhere (another device, ลบปก): shown, unless this field is what changed it.
  React.useEffect(() => { if (value !== kept.current) { kept.current = value; setTyped(value); } }, [value]);
  const save = React.useCallback((next: string) => { const clean = tidy(next); if (clean !== kept.current) { kept.current = clean; keep.current(clean); } }, [tidy]);
  React.useEffect(() => { const wait = window.setTimeout(() => save(typed), 350); return () => window.clearTimeout(wait); }, [typed, save]);
  const last = React.useRef(typed); last.current = typed;
  React.useEffect(() => () => save(last.current), [save]);
  return { typed, setTyped, field: { onBlur: () => save(typed), onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur(); } } };
}

function Words({ label, value, max, placeholder, onKeep, bare = false }: { /** The label is only read out: what is beside the field says it. */ bare?: boolean; label: string; value: string; max: number; placeholder: string; onKeep: (value: string) => void }) {
  const { typed, setTyped, field } = useKept(value, tidyWords, onKeep);
  return <label className="bd-words"><span className={bare ? 'sr-only' : undefined}>{label}</span><input value={typed} maxLength={max} placeholder={placeholder} autoComplete="off" enterKeyHint="done" onChange={event => setTyped(event.target.value)} {...field} /></label>;
}

/** The month's goal, in whole baht. Emptied, the bar leaves the cover. */
function Goal({ value, onKeep }: { value?: number; onKeep: (goal: number | undefined) => void }) {
  const { typed, setTyped, field } = useKept(value ? String(value) : '', tidyBaht, next => onKeep(Number(next) || undefined));
  return <label className="bd-words"><span>{tr("เป้ารายได้ต่อเดือน (บาท)")}</span><NumberInput value={typed} onChange={setTyped} maxDecimals={0} maxIntegerDigits={9} allowNegative={false} placeholder={tr("เช่น 40,000")} autoComplete="off" enterKeyHint="done" {...field} /></label>;
}

export function BoardDresser({ open, look, phone = false, onChange, onClose }: {
  open: boolean; look: BoardLook; phone?: boolean;
  /** Worked out on the latest look, so two quick changes never lose one. */
  onChange: (change: (look: BoardLook) => Partial<BoardLook>) => void;
  onClose: () => void;
}) {
  const vault = useVaultMaybe();
  const canUpload = Boolean(vault?.available && vault.ready);
  const [busy, setBusy] = React.useState<'cover' | 'pin' | null>(null);
  const [problem, setProblem] = React.useState('');
  const [note, setNote] = React.useState<{ text: string; tone: number } | null>(null);
  const [clearing, setClearing] = React.useState(false);
  const [tab, setTab] = React.useState<DressTab>('cover');
  const pull = useDragControls();
  const coverInput = React.useRef<HTMLInputElement>(null), pinInput = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { if (open) { setProblem(''); setNote(null); setClearing(false); setTab('cover'); } }, [open]);
  const own = ownCover(look), pins = look.pins ?? [], full = pins.length >= BOARD_PINS_MAX;

  /** A picture taken off the board is the board's own file: it leaves คลังเอกสาร too, unless it is used twice. */
  const drop = (id: string | undefined, left: readonly (string | undefined)[]) => {
    const file = id && !left.includes(id) ? vault?.files.find(item => item.id === id) : undefined;
    if (file) void vault?.removeQuietly(file).catch(() => { /* stays in คลังเอกสาร */ });
  };
  const take = async (picked: File | undefined, use: 'cover' | 'pin') => {
    if (!picked || !vault) return;
    setBusy(use); setProblem('');
    try {
      const file = await vault.keepBoardPicture(await boardPicture(picked, use));
      if (use === 'cover') { const before = look.picture; onChange(() => ({ picture: file.id, focus: 50, cover: undefined })); drop(before, pins.map(pin => pin.file)); }
      else onChange(now => ({ pins: [...(now.pins ?? []), { id: newPinId(), file: file.id }] }));
    } catch (error) { setProblem((error as Error).message); }
    finally { setBusy(null); }
  };
  const clearPicture = () => { const before = look.picture; onChange(() => ({ picture: undefined, focus: undefined })); drop(before, pins.map(pin => pin.file)); };
  const pinWords = (id: string, text: string) => onChange(now => ({ pins: (now.pins ?? []).flatMap((pin): BoardPin[] => (pin.id !== id ? [pin] : pin.file || text ? [{ ...pin, text: text || undefined }] : [pin])) }));
  const unpin = (pin: BoardPin) => { const left = pins.filter(item => item.id !== pin.id); onChange(now => ({ pins: (now.pins ?? []).filter(item => item.id !== pin.id) })); drop(pin.file, [look.picture, ...left.map(item => item.file)]); };
  const keepNote = () => { const text = note?.text.replace(/\s+/g, ' ').trim(); if (note && text) onChange(now => ({ pins: [...(now.pins ?? []), { id: newPinId(), text, tone: note.tone }] })); setNote(null); };
  /** Back to the board as it was before any of this, its own pictures taken out of คลังเอกสาร. */
  const clearAll = () => {
    const files = new Set(lookFiles(look));
    onChange(() => ({ cover: undefined, picture: undefined, focus: undefined, title: undefined, line: undefined, hideMoney: undefined, goal: undefined, paper: undefined, pins: undefined }));
    files.forEach(id => drop(id, []));
    setClearing(false);
  };
  const pictureOf = (event: React.ChangeEvent<HTMLInputElement>, use: 'cover' | 'pin') => { const file = event.target.files?.[0]; event.target.value = ''; void take(file, use); };

  const dressed = hasCover(look) || Boolean(look.paper || look.goal);
  const tabKeys = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (TABS.findIndex(item => item.id === tab) + step + TABS.length) % TABS.length;
    setTab(TABS[next].id);
    (event.currentTarget.children[next] as HTMLElement).focus();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={`bd-shell${phone ? ' is-phone' : ''}`}>
          <div className="bd-away" onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={tr("แต่งบอร์ด")} className={`bd${phone ? ' is-phone' : ''}`}
            initial={phone ? { y: '100%' } : { opacity: 0, x: 24, scale: 0.98 }} animate={phone ? { y: 0 } : { opacity: 1, x: 0, scale: 1 }} exit={phone ? { y: '100%' } : { opacity: 0, x: 24, scale: 0.98 }}
            transition={phone ? { type: 'spring', damping: 30, stiffness: 300 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            drag={phone ? 'y' : false} dragListener={false} dragControls={pull} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 80 || info.velocity.y > 600) onClose(); }}>
            <header onPointerDown={phone ? event => pull.start(event) : undefined}>
              <h2>{tr("แต่งบอร์ด")}</h2>
              {dressed && <button type="button" className="bd-round" onClick={() => setClearing(true)} aria-label={tr("ล้างที่แต่งไว้")} title={tr("ล้างที่แต่งไว้")}><Trash2 aria-hidden="true" /></button>}
              <button type="button" className="bd-round" onClick={onClose} aria-label={tr("ปิด")}><X aria-hidden="true" /></button>
            </header>
            <div className="bd-tabs" role="tablist" aria-label={tr("แต่งบอร์ด")} onKeyDown={tabKeys}>
              {TABS.map(item => <button key={item.id} type="button" role="tab" id={`bd-tab-${item.id}`} aria-selected={tab === item.id} aria-controls="bd-body" tabIndex={tab === item.id ? 0 : -1} onClick={() => { setTab(item.id); setClearing(false); }}>{tr(item.label)}</button>)}
            </div>
            <div className="bd-body" role="tabpanel" id="bd-body" aria-labelledby={`bd-tab-${tab}`}>
              {problem && <p className="bd-problem" role="alert">{problem}</p>}
              {clearing ? (
                <div className="bd-clear" role="group" aria-label={tr("ล้างที่แต่งไว้")}>
                  <p>{tr("เอาปก ข้อความ เป้ารายได้ และของที่แปะออกทั้งหมด งานบนบอร์ดยังอยู่ครบ")}</p>
                  <div><button type="button" className="bd-quiet" onClick={() => setClearing(false)}>{tr("ยกเลิก")}</button><button type="button" className="bd-strong" onClick={clearAll}>{tr("เอาออกทั้งหมด")}</button></div>
                </div>
              ) : tab === 'cover' ? (
                <>
                  <div className="bd-covers">
                    {canUpload && (
                      <button type="button" className="bd-mine" disabled={busy !== null} onClick={() => coverInput.current?.click()}>
                        {busy === 'cover' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}<span>{busy === 'cover' ? tr("กำลังใส่รูป") : look.picture ? tr("เปลี่ยนรูปปก") : tr("ใช้รูปของฉัน")}</span>
                      </button>
                    )}
                    {look.picture && <button type="button" aria-pressed={Boolean(own)} aria-label={tr("ปกรูปของฉัน")} onClick={() => onChange(() => ({ cover: undefined }))}><img src={vaultFileUrl(look.picture)} alt="" />{own && <i aria-hidden="true"><Check /></i>}</button>}
                    {/* The chosen one pressed again, or pressed twice, stays (owner, 2026-12-24, of a cover gone from the board: "มึงห้ามเปลี่ยนเอง"): until then
                        it came off without a word. It comes off by เอาปกออก alone. */}
                    {BOARD_COVERS.map(cover => {
                      const chosen = look.cover === cover;
                      return <button key={cover} type="button" aria-pressed={chosen} aria-label={tr("ปก {0}", tr(COVER_NAMES[cover]))} onClick={() => onChange(() => ({ cover }))}><BoardArt cover={cover} small />{chosen && <i aria-hidden="true"><Check /></i>}</button>;
                    })}
                  </div>
                  {look.cover && !look.picture && <div className="bd-own is-app"><button type="button" onClick={() => onChange(() => ({ cover: undefined }))}><Trash2 aria-hidden="true" />{tr("เอาปกออก")}</button></div>}
                  {own && (
                    <div className="bd-own">
                      <label><span>{tr("เลื่อนรูปขึ้นลง")}</span><input type="range" min={0} max={100} value={look.focus ?? 50} onChange={event => { const focus = Number(event.target.value); onChange(() => ({ focus })); }} /></label>
                      <button type="button" onClick={clearPicture}><Trash2 aria-hidden="true" />{tr("เอารูปออก")}</button>
                    </div>
                  )}
                </>
              ) : tab === 'words' ? (
                <>
                  <Words label={tr("ชื่อบอร์ด")} value={look.title ?? ''} max={BOARD_TITLE_MAX} placeholder={tr("เช่น งานของฉัน 2570")} onKeep={title => onChange(() => ({ title: title || undefined }))} />
                  <Words label={tr("ข้อความใต้ชื่อ")} value={look.line ?? ''} max={BOARD_LINE_MAX} placeholder={tr("เช่น ปีนี้เลือกรับแต่งานที่อยากทำ")} onKeep={line => onChange(() => ({ line: line || undefined }))} />
                  <label className="bd-switch"><span>{tr("แสดงยอดเงินบนปก")}</span><input type="checkbox" role="switch" checked={!look.hideMoney} onChange={event => { const hide = !event.target.checked; onChange(() => ({ hideMoney: hide || undefined })); }} /></label>
                  {!look.hideMoney && <Goal value={look.goal} onKeep={goal => onChange(() => ({ goal }))} />}
                </>
              ) : tab === 'pins' ? (
                <>
                  {note ? (
                    <form className="bd-note" onSubmit={event => { event.preventDefault(); keepNote(); }}>
                      <input autoFocus className={`is-n${note.tone}`} value={note.text} maxLength={BOARD_NOTE_MAX} placeholder={tr("เช่น เก็บเงินซื้อกล้องใหม่")} aria-label={tr("ข้อความที่จะแปะ")} onChange={event => { const text = event.target.value; setNote(now => now && { ...now, text }); }} />
                      <div>
                        <span role="group" aria-label={tr("สีกระดาษ")}>{Array.from({ length: BOARD_NOTE_TONES }, (_, tone) => <button key={tone} type="button" className={`bd-paper is-n${tone}`} aria-pressed={note.tone === tone} aria-label={tr("กระดาษสีที่ {0}", tone + 1)} onClick={() => setNote(now => now && { ...now, tone })} />)}</span>
                        <button type="button" className="bd-quiet" onClick={() => setNote(null)}>{tr("ยกเลิก")}</button>
                        <button type="submit" className="bd-strong" disabled={!note.text.trim()}>{tr("แปะ")}</button>
                      </div>
                    </form>
                  ) : !full && (
                    <div className="bd-adds">
                      {canUpload && <button type="button" className="bd-add" disabled={busy !== null} onClick={() => pinInput.current?.click()}>{busy === 'pin' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}{busy === 'pin' ? tr("กำลังใส่รูป") : tr("แปะรูป")}</button>}
                      <button type="button" className="bd-add" onClick={() => setNote({ text: '', tone: pins.length % BOARD_NOTE_TONES })}><StickyNote aria-hidden="true" />{tr("แปะข้อความ")}</button>
                    </div>
                  )}
                  {pins.length > 0 ? (
                    <ul className="bd-pins">
                      {pins.map(pin => (
                        <li key={pin.id}>
                          {pin.file ? <img src={vaultFileUrl(pin.file)} alt="" /> : <span className={`bd-paper is-n${pin.tone ?? 0}`} aria-hidden="true" />}
                          <Words bare label={pin.file ? tr("คำใต้รูป") : tr("ข้อความ")} value={pin.text ?? ''} max={BOARD_NOTE_MAX} placeholder={pin.file ? tr("ใส่คำใต้รูปได้") : tr("พิมพ์ข้อความ")} onKeep={text => pinWords(pin.id, text)} />
                          <button type="button" onClick={() => unpin(pin)} aria-label={pin.text ? tr("เอา {0} ออก", pin.text) : tr("เอารูปนี้ออก")}><X aria-hidden="true" /></button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="bd-hint">{tr("รูปของที่อยากได้ ที่ที่อยากไป หรือคำที่อยากเห็นทุกวันตอนทำงาน")}</p>}
                </>
              ) : (
                <>
                <div className="bd-papers">
                  {BOARD_PAPERS.map(paper => <button key={paper} type="button" aria-pressed={(look.paper ?? 'plain') === paper} onClick={() => onChange(() => ({ paper }))}><i className={`is-${paper}`} aria-hidden="true" />{tr(PAPER_NAMES[paper])}</button>)}
                </div>
                <label className="bd-switch"><span>{tr("ใส่ภาพให้ทุกงานอัตโนมัติ")}</span><input type="checkbox" role="switch" checked={!look.noPictures} onChange={event => { const none = !event.target.checked; onChange(() => ({ noPictures: none || undefined })); }} /></label>
                </>
              )}
              {canUpload && !clearing && (tab === 'cover' || tab === 'pins') && <p className="bd-hint">{tr("รูปของคุณเป็นไฟล์ส่วนตัว เก็บในคลังเอกสาร")}</p>}
            </div>
            <input ref={coverInput} type="file" accept={PICTURE_ACCEPT} hidden onChange={event => pictureOf(event, 'cover')} data-testid="board-cover-file" />
            <input ref={pinInput} type="file" accept={PICTURE_ACCEPT} hidden onChange={event => pictureOf(event, 'pin')} data-testid="board-pin-file" />
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
