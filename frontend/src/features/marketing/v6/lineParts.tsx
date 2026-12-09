// The pieces of the LINE cards the server really sends, drawn for the landing (owner, 2026-12-08, with photos of every
// card in LINE: "การ์ดจริงๆแล้วมันเป็นแบบนี้"). Built after backend/src/services/lineCards.ts and friends: a coloured head
// with the card's kind, title and the mascot's pose, a label over a big figure, rows of label and value, and buttons.
import React from 'react';
import { tr } from '../../../i18n/tr';

/** Card text goes through tr() here, so every example reads in English too (keyed by its Thai, i18n/en/landing6.ts). */
const t = <T,>(text: T): T => (typeof text === 'string' ? (tr(text) as T) : text);

export const CI = { rust: '#C24A16', overdue: '#8F3416', green: '#1D7347', red: '#B3261E', ink: '#1C1917', muted: '#6B6560' };

export function Me({ children, at }: { children: React.ReactNode; at: string }) {
  return <div className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />{at}</span><div className="fx6-bubble">{children}</div></div>;
}
export function Bot({ children, at, width = 300, plain }: { children: React.ReactNode; at: string; width?: number; plain?: boolean }) {
  return <div className="fx6-bot"><img src="/landing-v6/profile.png" alt="" className="fx6-avatar" /><div className={plain ? 'fx6-says' : 'fx6-card'} style={plain ? undefined : { width }}>{children}</div><span className="fx6-time">{at}</span></div>;
}

/** The saved card (ai/lineSlipSave.ts, ai/lineBridge.ts): a coloured edge, a tick and what was saved. */
export function Saved({ tone, label, kind, title, lines, button }: { tone: string; label: string; kind: string; title: string; lines: string[]; button: string }) {
  return (
    <div className="fx6-saved">
      <div className="fx6-bar" style={{ background: tone }} />
      <div className="fx6-saved-body">
        <div className="fx6-saved-head"><span className="fx6-tick" style={{ background: tone }}>✓</span><b style={{ color: tone }}>{t(label)}</b><span>{t(kind)}</span></div>
        <div className="fx6-saved-title">{t(title)}</div>
        {lines.map(text => <div key={text} className="fx6-muted">{t(text)}</div>)}
        <div className="fx6-btn is-grey">{t(button)}</div>
      </div>
    </div>
  );
}

/** The cards with a head (reports, reminders, documents, saved from a reminder button). The pose is one of the small copies
 *  in /landing-v6/mascot (the official pictures shrunk for the 44 px corner; add a copy there before using a new pose). */
export function Head({ kind, title, sub, pose, bg = CI.rust, light, pill }: { kind: string; title?: string; sub?: string; pose: string; bg?: string; light?: boolean; pill?: string }) {
  return (
    <div className={`fx6-head${light ? ' is-light' : ''}`} style={{ background: bg }}>
      <b>{t(kind)}{pill && <span className="fx6-pill">{t(pill)}</span>}</b>
      {title && <strong>{t(title)}</strong>}
      {sub && <span>{t(sub)}</span>}
      <img src={`/landing-v6/mascot/${pose}.webp`} alt="" decoding="async" />
    </div>
  );
}
export const Big = ({ label, value, note, tone = CI.rust }: { label: string; value: string; note?: string; tone?: string }) => (
  <div className="fx6-bigblock"><div className="fx6-muted">{t(label)}</div><div className="fx6-big" style={{ color: tone }}>{t(value)}</div>{note && <div className="fx6-muted">{t(note)}</div>}</div>
);
export const KV = ({ k, v, sub, tone, strong }: { k: string; v: string; sub?: string; tone?: string; strong?: boolean }) => (
  <div className="fx6-row"><span>{t(k)}{sub && <small>{t(sub)}</small>}</span><b style={{ color: tone, fontSize: strong ? 16 : undefined, fontWeight: strong ? 700 : undefined }}>{t(v)}</b></div>
);
export const Rule = () => <div className="fx6-rule" />;
export const Btn = ({ children, grey }: { children: React.ReactNode; grey?: boolean }) => <div className={`fx6-btn${grey ? ' is-grey' : ''}`}>{t(children)}</div>;

/** The 08:00 reminder bubbles (services/lineReminders.ts): one line and its buttons, the first one in CI orange. */
export function Ask({ text, buttons, at, pressed }: { text: string; buttons: string[]; at: string; pressed?: number }) {
  return (
    <Bot at={at} width={268}>
      <div className="fx6-pad"><div className="fx6-text">{t(text)}</div>
        <div className="fx6-btns">{buttons.map((label, index) => <span key={label} className={`${index === 0 ? 'is-main' : ''}${index === pressed ? ' is-on' : ''}`}>{t(label)}</span>)}</div>
      </div>
    </Bot>
  );
}
