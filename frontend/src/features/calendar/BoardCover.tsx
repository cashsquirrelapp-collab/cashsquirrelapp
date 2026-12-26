import React from 'react';
import { LayoutTemplate, Palette } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { boardFigures, goalPercent, ownCover, type BoardLook, type BoardPin } from '../../../../shared/boardLook';
import { vaultFileUrl } from '../../services/vault';
import { formatCurrency, toLocalDateKey } from '../../utils';
import { Modal } from '../../components/ui/Modal';
import { BoardArt, coverWash } from './BoardArt';
import { boardWash } from './boardWash';
import { tr } from '../../i18n/tr';
import './boardLook.css';

// The top of a dressed board (owner, 2026-12-22): the cover, a white label on it with the board's name, a line of the person's own
// and where the work and the money stand, and what they pinned. The label is solid, so its words are read on any picture. Everything stands in
// the flow: the label and the pins never lie on each other.

const NO_JOBS: readonly Job[] = [];

/** A picture from คลังเอกสาร; one deleted there is simply not on the board any more. */
function Picture({ id, src = vaultFileUrl(id), className, style, alt, onGone }: { id: string; src?: string; className?: string; style?: React.CSSProperties; alt: string; onGone: (id: string) => void }) {
  return <img className={className} style={style} src={src} alt={alt} decoding="async" draggable={false} onError={() => onGone(id)} />;
}

/** How far the page is set in from the edges of what scrolls, so the picture can run to them. The cover is the page's first thing. */
function useEdges(on: boolean) {
  const ref = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const at = ref.current, page = at?.closest<HTMLElement>('#main-content');
    if (!on || !at || !page) return;
    const measure = () => {
      const pad = getComputedStyle(page);
      at.style.setProperty('--edge-top', pad.paddingTop);
      at.style.setProperty('--edge-left', pad.paddingLeft);
      at.style.setProperty('--edge-right', pad.paddingRight);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(page);
    return () => seen.disconnect();
  }, [on]);
  return ref;
}

/** While the cover is the page's top, the page stands on the cover's colours (boardWash.ts; index.css and boardLook.css paint them). */
function useWash(src: string | null) {
  React.useEffect(() => {
    if (!src) return;
    const root = document.documentElement.style;
    let on = true;
    void boardWash(src).then(wash => {
      if (!on || !wash) return;
      root.setProperty('--wash-light', wash.light);
      root.setProperty('--wash-dark', wash.dark);
    });
    return () => { on = false; };
  }, [src]);
  const worn = Boolean(src);
  React.useEffect(() => (worn ? () => { for (const name of ['--wash-light', '--wash-dark']) document.documentElement.style.removeProperty(name); } : undefined), [worn]);
}

export function BoardCover({ look, jobs = NO_JOBS, phone = false, onDress, onTemplates, sample, top = false, late = 0 }: {
  look: BoardLook; jobs?: readonly Job[]; phone?: boolean; onDress?: () => void; onTemplates?: () => void;
  /** The cover is the top of the page (owner, 2026-12-22, with a TikTok profile: "ทำให้มันขึ้นไฮไลท์สวยๆเลยแบบ tiktok ... ด้านบนอ่ะ"): the
   *  picture runs to the edges and behind the bar, then fades into the page, where the name and the figures stand. */
  top?: boolean;
  /** Jobs past their delivery day, said under ยังไม่ส่ง while the cover stands in for the page's header. */
  late?: number;
  /** The landing's example board (marketing/v7/DressStage.tsx): its own figures, and where its pictures are. */
  sample?: { figures: ReturnType<typeof boardFigures>; src: (id: string) => string };
}) {
  const [gone, setGone] = React.useState<readonly string[]>([]);
  const lost = (id: string) => setGone(list => (list.includes(id) ? list : [...list, id]));
  const [large, setLarge] = React.useState<BoardPin | null>(null);
  const counted = React.useMemo(() => boardFigures(jobs, toLocalDateKey().slice(0, 7)), [jobs]);
  const figures = sample?.figures ?? counted;
  const own = ownCover(look), picture = own && !gone.includes(own) ? own : null;
  const pins = (look.pins ?? []).filter(pin => !pin.file || !gone.includes(pin.file));
  const reached = look.goal && !look.hideMoney ? goalPercent(figures.received, look.goal) : null;
  const label = top || look.title || look.line || !look.hideMoney;
  const edges = useEdges(top);
  useWash(top ? (picture ? vaultFileUrl(picture) : look.cover ? coverWash(look.cover) : null) : null);
  return (
    <section ref={edges} className={`bc${phone ? ' is-phone' : ''}${top ? ' is-top' : ''}${pins.length > 0 ? ' has-pins' : ''}${pins.length > 4 ? ' has-many' : ''}${picture || look.cover ? '' : ' is-bare'}`} data-testid="board-cover" aria-label={look.title || tr("ปกบอร์ด")}>
      <div className="bc-art">
        {picture ? <Picture id={picture} alt="" onGone={lost} style={{ objectPosition: `50% ${look.focus ?? 50}%` }} /> : look.cover && <BoardArt cover={look.cover} tall={top && phone} wide={top && !phone} />}
      </div>
      {(onDress || onTemplates) && (
        <div className="bc-acts">
          {onDress && <button type="button" className="bc-dress" onClick={onDress} aria-label={tr("แต่งบอร์ด")}><Palette aria-hidden="true" />{!phone && <span>{tr("แต่งบอร์ด")}</span>}</button>}
          {onTemplates && <button type="button" className="bc-dress is-templates" onClick={onTemplates} aria-label={tr("เลือกเทมเพลต")}><LayoutTemplate aria-hidden="true" /><span>{tr("เทมเพลต")}</span></button>}
        </div>
      )}
      <div className="bc-on">
        {label && (
          <div className="bc-label">
            {(look.title || top) && <h2>{look.title || tr("งานของฉัน")}</h2>}
            {look.line && <p>{look.line}</p>}
            {(top || !look.hideMoney) && (
              <dl>
                {!look.hideMoney && <div><dt>{tr("รับแล้วเดือนนี้")}</dt><dd className="is-in">{formatCurrency(figures.received)}</dd></div>}
                {!look.hideMoney && <div><dt>{tr("รอรับ")}</dt><dd>{formatCurrency(figures.owed)}</dd></div>}
                <div className="is-open"><dt>{top && late > 0 ? <span className="is-late">{tr("เลยกำหนดส่ง {0} งาน", late)}</span> : tr("ยังไม่ส่ง")}</dt><dd>{tr("{0} งาน", figures.open)}</dd></div>
              </dl>
            )}
            {reached !== null && (
              <div className="bc-goal">
                <span><b>{reached}%</b> {tr("ของเป้าเดือนละ {0}", formatCurrency(look.goal!))}</span>
                <i role="progressbar" aria-label={tr("รายได้เดือนนี้เทียบกับเป้า")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, reached)} aria-valuetext={`${reached}%`}><i style={{ width: `${Math.min(100, reached)}%` }} /></i>
              </div>
            )}
          </div>
        )}
        {pins.length > 0 && (
          <ul className="bc-pins" aria-label={tr("ที่แปะไว้บนบอร์ด")}>
            {pins.map(pin => (
              <li key={pin.id} className={pin.file ? 'is-picture' : `is-note is-n${pin.tone ?? 0}`}>
                {pin.file
                  ? <button type="button" onClick={() => setLarge(pin)} aria-label={pin.text ? tr("ดูรูป {0}", pin.text) : tr("ดูรูปที่แปะไว้")}><Picture id={pin.file} src={sample?.src(pin.file)} alt="" onGone={lost} />{pin.text && <span>{pin.text}</span>}</button>
                  : <p>{pin.text}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Modal open={Boolean(large)} onClose={() => setLarge(null)} label={large?.text || tr("รูปที่แปะไว้")} width={640}>
        {large?.file && <figure className="bc-large"><Picture id={large.file} alt={large.text || tr("รูปที่แปะไว้")} onGone={lost} />{large.text && <figcaption>{large.text}</figcaption>}</figure>}
      </Modal>
    </section>
  );
}
