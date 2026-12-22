import React from 'react';
import { Palette } from 'lucide-react';
import type { Job } from '../../../../shared/types';
import { boardFigures, ownCover, type BoardLook, type BoardPin } from '../../../../shared/boardLook';
import { vaultFileUrl } from '../../services/vault';
import { formatCurrency, toLocalDateKey } from '../../utils';
import { Modal } from '../../components/ui/Modal';
import { BoardArt } from './BoardArt';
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

export function BoardCover({ look, jobs = NO_JOBS, phone = false, onDress, sample }: {
  look: BoardLook; jobs?: readonly Job[]; phone?: boolean; onDress?: () => void;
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
  const label = look.title || look.line || !look.hideMoney;
  return (
    <section className={`bc${phone ? ' is-phone' : ''}${pins.length > 0 ? ' has-pins' : ''}${pins.length > 4 ? ' has-many' : ''}${picture || look.cover ? '' : ' is-bare'}`} data-testid="board-cover" aria-label={look.title || tr("ปกบอร์ด")}>
      <div className="bc-art">
        {picture ? <Picture id={picture} alt="" onGone={lost} style={{ objectPosition: `50% ${look.focus ?? 50}%` }} /> : look.cover && <BoardArt cover={look.cover} />}
      </div>
      {onDress && <button type="button" className="bc-dress" onClick={onDress} aria-label={tr("แต่งบอร์ด")}><Palette aria-hidden="true" />{!phone && <span>{tr("แต่งบอร์ด")}</span>}</button>}
      <div className="bc-on">
        {label && (
          <div className="bc-label">
            {look.title && <h2>{look.title}</h2>}
            {look.line && <p>{look.line}</p>}
            {!look.hideMoney && (
              <dl>
                <div><dt>{tr("รับแล้วเดือนนี้")}</dt><dd className="is-in">{formatCurrency(figures.received)}</dd></div>
                <div><dt>{tr("รอรับ")}</dt><dd>{formatCurrency(figures.owed)}</dd></div>
                <div className="is-open"><dt>{tr("ยังไม่ส่ง")}</dt><dd>{tr("{0} งาน", figures.open)}</dd></div>
              </dl>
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
