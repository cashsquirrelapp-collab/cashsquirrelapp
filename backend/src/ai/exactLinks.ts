// Links are copied by this file, never by a model (owner, 2026-12-19, a LINE screenshot: a Google Docs link put on a job came out with a part
// of its id written twice, so it opened nothing). A model reads LINK1, LINK2 in place of the links of the chat and of the records it looks
// at, and writes the same word where a link goes; this puts the link itself there. One it writes out all the same is put back to the link
// it stands for. Pure.

/** Up to the first space, quote or Thai letter; a sentence's own closing marks are not the link's. */
const LINK = /https?:\/\/[^\s<>"'`“”‘’\u0E00-\u0E7F]+/gi;
const tidy = (link: string) => {
  let out = link.replace(/[.,;:!?…]+$/, '');
  while (/[)\]}]$/.test(out)) {
    const close = out.at(-1)!, open = close === ')' ? '(' : close === ']' ? '[' : '{';
    if (out.split(open).length >= out.split(close).length) break;
    out = out.slice(0, -1).replace(/[.,;:!?…]+$/, '');
  }
  return out;
};
export function linksIn(text: string): string[] {
  return [...new Set((text.match(LINK) ?? []).map(tidy).filter(link => link.length > 10))];
}

export const LINKS_MAX = 60;
/** Enough of a link to say what it is, not enough to copy. */
export const shortLink = (link: string) => {
  const bare = link.replace(/^https?:\/\/(?:www\.)?/i, '');
  return bare.length <= 60 ? bare : `${bare.slice(0, 40)}…${bare.slice(-12)}`;
};

/** On a LINE card: the site and what kind of page it is, short enough for one line; pressing it opens the link itself. */
export const linkLabel = (link: string) => {
  const [host, first = ''] = link.replace(/^https?:\/\/(?:www\.)?/i, '').split(/[/?#]/);
  const label = first && first.length <= 12 ? `${host}/${first}` : host;
  return `${label.length > 30 ? label.slice(0, 29) : label}…`;
};

const bareOf = (link: string) => link.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '');
const hostOf = (link: string) => bareOf(link).split(/[/?#]/)[0].toLowerCase();

/** How many letters have to change between two texts; gives up past `most`. */
function distance(one: string, other: string, most: number): number {
  if (Math.abs(one.length - other.length) > most) return most + 1;
  let row = Array.from({ length: other.length + 1 }, (_, index) => index);
  for (let i = 1; i <= one.length; i += 1) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= other.length; j += 1) {
      const value = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (one[i - 1] === other[j - 1] ? 0 : 1));
      next.push(value);
      if (value < least) least = value;
    }
    if (least > most) return most + 1;
    row = next;
  }
  return row[other.length];
}

/** The link a written one stands for: itself when it is known, the one it is a slip of (same site, clearly the nearest), else null. */
export function exactLink(written: string, known: readonly string[]): string | null {
  if (known.includes(written)) return written;
  const same = known.find(link => bareOf(link) === bareOf(written));
  if (same) return same;
  const near = known.filter(link => hostOf(link) === hostOf(written));
  // Shortened with an ellipsis: the one link that begins and ends the same way.
  const cut = /^(.{8,}?)(?:…|\.{3}|%E2%80%A6)(.*)$/i.exec(written);
  if (cut) {
    const fits = near.filter(link => link.startsWith(cut[1]) && link.endsWith(cut[2]));
    return fits.length === 1 ? fits[0] : null;
  }
  const scored = near.map(link => { const most = Math.ceil(Math.max(link.length, written.length) * 0.25); return { link, off: distance(written, link, most), most }; })
    .filter(item => item.off <= item.most).sort((a, b) => a.off - b.off);
  return scored.length && (scored.length === 1 || scored[0].off * 2 < scored[1].off) ? scored[0].link : null;
}

const WORD = /LINK ?(\d{1,2})(?!\d)/g;
/** What a model writes around the word: [LINK1], (LINK1), never a Markdown link's own brackets. */
const WRAPPED = /\[LINK ?(\d{1,2})\](?!\()/g;

/** The links of one request, numbered as they are met: this message's first. */
export class LinkBook {
  readonly links: string[] = [];
  /** Every link of the text replaced with its word (LINK1), new ones added. A link past the last number stays as it is. */
  hide(text: string): string {
    return text.replace(LINK, raw => {
      const link = tidy(raw);
      if (link.length <= 10) return raw;
      let at = this.links.indexOf(link);
      if (at < 0 && this.links.length < LINKS_MAX) at = this.links.push(link) - 1;
      return at < 0 ? raw : `LINK${at + 1}${raw.slice(link.length)}`;
    });
  }
  /** The same through a tool's answer or any other value. */
  hideIn<T>(value: T): T { return mapText(value, text => this.hide(text)); }
  /** Each word back to its link, and a link written out back to the one it stands for; the ones that stand for none are told. */
  show(text: string): { text: string; unknown: string[] } {
    const unknown: string[] = [];
    const exact = text.replace(LINK, raw => {
      const written = tidy(raw), link = exactLink(written, this.links);
      if (!link) { unknown.push(written); return raw; }
      return link + raw.slice(written.length);
    });
    const put = (word: string, at: string) => this.links[Number(at) - 1] ?? word;
    return { text: this.links.length ? exact.replace(WRAPPED, put).replace(WORD, put) : exact, unknown };
  }
  showIn<T>(value: T): { value: T; unknown: string[] } {
    const unknown: string[] = [];
    return { value: mapText(value, text => { const shown = this.show(text); unknown.push(...shown.unknown); return shown.text; }), unknown };
  }
  /** For the prompt: what each word is. */
  list(): string { return this.links.map((link, index) => `LINK${index + 1} = ${shortLink(link)}`).join('\n'); }
}

function mapText<T>(value: T, change: (text: string) => string): T {
  const walk = (item: unknown): unknown => (typeof item === 'string' ? change(item) : Array.isArray(item) ? item.map(walk)
    : item && typeof item === 'object' && Object.getPrototypeOf(item) === Object.prototype ? Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, walk(entry)])) : item);
  return walk(value) as T;
}

/** Whether a text has the link, with or without its https://. */
export const hasLink = (text: string, link: string) => text.includes(bareOf(link));
