import { linksIn } from './exactLinks.js';

// A brief kept in order (owner, 2026-12-24, of a draft's link put loose under a piece's brief: "จัดระเบียบไฟล์ด้วยว่าอันนี้คือลิงก์ดราฟหนึ่ง
// อันนี้ลิงก์สอง เขียนหัวข้อไว้ดีๆ"): each link stands on its own line under a heading that says what it is, the numbered ones in their order.
//
//   ลิงก์ดราฟต์ 1
//   https://…
//
//   ลิงก์ดราฟต์ 2
//   https://…
//
// What the person wrote is never changed: only the link just given, when it lay loose, is taken under its heading. Pure.

const HEADING_MAX = 60;
/** A draft however it is typed: draft 2, Draft2, ดราฟที่ 2, ดราฟท์ 2, ดาฟ 2. */
const DRAFT = /(?:\bdraft|ดราฟ(?:ต์|ท์|ต|ท)?|ดร๊าฟ(?:ต์|ท์)?|ดาฟ)\s*(?:ที่|no\.?|#)?\s*(\d{1,3})(?!\d)/i;
const LINK_WORD = /^(?:ลิ้?งก?ค?์?|link)\s*(?=[\s:]|ดราฟต์)/i;
/** What stands around a heading and says nothing: "อันนี้คือ", bullets, a colon at the end. */
const LEAD = /^(?:[-–—•*·>#\s]+|(?:นี่|อันนี้|ตัวนี้)(?:คือ|เป็น)?\s*)+/, TAIL = /[\s:：.,;\-–—=>·(\[]+$/;
/** The heading of a link nobody named. */
const UNNAMED = 'ลิงก์';

const plain = (text: string) => text.toLowerCase().replace(/[\s:：]+/g, '');

/** The heading a link goes under, from the words it came with; `own` are names said already (the piece, the job). Empty when they say nothing. */
export function linkHeading(words: string, own: readonly string[] = []): string {
  let text = words.replace(/[([{]\s*[)\]}]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const name of own) if (name.trim()) text = text.split(name.trim()).join(' ');
  text = text.replace(/\s+/g, ' ').replace(LEAD, '').replace(TAIL, '').trim();
  const draft = DRAFT.exec(text);
  if (!draft) return text;
  const rest = `${text.slice(0, draft.index)} ${text.slice(draft.index + draft[0].length)}`.replace(/\s+/g, ' ').trim().replace(LINK_WORD, '').replace(/^(?:ลิงก์|ลิ้งค์|ลิงค์|ลิ้งก์|link)$/i, '').replace(LEAD, '').replace(TAIL, '').trim();
  return `ลิงก์ดราฟต์ ${Number(draft[1])}${rest ? ` ${rest}` : ''}`;
}

const isLink = (line: string) => linksIn(line)[0] === line.trim();
const hasLink = (line: string) => linksIn(line).length > 0;
/** A line of its own that names what is under it. */
const isHeading = (lines: readonly string[], at: number) => at + 1 < lines.length && Boolean(lines[at].trim()) && !hasLink(lines[at]) && lines[at].trim().length <= HEADING_MAX && isLink(lines[at + 1]);
/** "ลิงก์ดราฟต์ 2" is the second of "ลิงก์ดราฟต์". */
const numbered = (heading: string) => { const found = /^(\D+?)\s*(\d{1,3})(?!\d)/.exec(linkHeading(heading)); return found ? { of: plain(found[1]), at: Number(found[2]) } : null; };

interface Section { heading: string; /** Its first line and the one after its last. */ from: number; to: number }
function sectionsOf(lines: readonly string[]): Section[] {
  const starts = lines.flatMap((line, at) => {
    if (isHeading(lines, at)) return [{ heading: line.trim(), from: at }];
    // Typed by the person on one line: "draft 1 https://…".
    const [link] = linksIn(line), words = link ? line.slice(0, line.indexOf(link)).trim() : '';
    return words && words.length <= HEADING_MAX ? [{ heading: words, from: at }] : [];
  });
  return starts.map((start, index) => {
    const end = starts[index + 1]?.from ?? lines.length, blank = lines.findIndex((line, at) => at > start.from && at < end && !line.trim());
    return { ...start, to: blank < 0 ? end : blank };
  });
}

/** One link under its heading; the same words again join the link that is there. */
function putLink(lines: string[], heading: string, link: string): string[] {
  const sections = sectionsOf(lines), same = sections.find(section => plain(linkHeading(section.heading)) === plain(heading));
  if (same) {
    let after = same.from + 1;
    while (after < same.to && isLink(lines[after])) after += 1;
    return [...lines.slice(0, after), link, ...lines.slice(after)];
  }
  const own = numbered(heading), row = own ? sections.map(section => ({ ...section, number: numbered(section.heading) })).filter(section => section.number?.of === own.of) : [];
  const next = row.find(section => section.number!.at > own!.at), last = row.at(-1);
  const at = next ? next.from : last ? last.to : lines.length, before = lines.slice(0, at), rest = lines.slice(at);
  return [...before, ...(before.length && before.at(-1)!.trim() ? [''] : []), heading, link, ...(rest.length && rest[0].trim() ? [''] : []), ...rest];
}

/** A heading that surely names its link; other words above a link may only be the brief it was dropped under. */
const names = (heading: string) => plain(heading) !== plain(UNNAMED) && (Boolean(numbered(heading)) || /[:：]\s*$|^(?:ลิ้?ง|link|ไฟล์|file)/i.test(heading.trim()));
/** A link that lay loose, or under no name, taken out to be put under its own; a heading left with nothing goes with it. Null when it has a name already. */
function takeLoose(lines: readonly string[], link: string): string[] | null {
  const sections = sectionsOf(lines);
  for (const [at, line] of lines.entries()) {
    if (line.trim() !== link) continue;
    const section = sections.find(item => item.from <= at && at < item.to);
    if (section && names(section.heading)) continue;
    const bare = section && plain(section.heading) === plain(UNNAMED) && section.to - section.from === 2;
    const before = lines.slice(0, bare ? section.from : at), after = lines.slice(at + 1);
    while (bare && after.length && !after[0].trim()) after.shift();
    return [...before, ...after];
  }
  return null;
}

/** What was put in: a link by its heading, or words. */
export interface Filed { heading?: string; link?: string; text?: string }
/**
 * What is given put under a brief. A line with a link goes under the heading of the words it came with (or of the short line above it), else
 * `known`, what the piece stands at ("Draft2"), when that is a numbered thing; other lines are words, kept as they are. What is there already is not
 * written twice.
 */
export function fileInBrief(note: string | null | undefined, added: string, { own = [], known = '' }: { own?: readonly string[]; known?: string } = {}): { note: string; filed: Filed[] } {
  const start = (note ?? '').trimEnd();
  let lines = start ? start.split('\n') : [];
  const given = added.split('\n').map(line => line.trim()).filter(Boolean), filed: Filed[] = [];
  const standing = numbered(known) ? linkHeading(known).replace(/^(?!ลิงก์)/, 'ลิงก์') : '';
  let heading = '', under = '';
  for (const [index, line] of given.entries()) {
    const [link] = linksIn(line), words = link ? line.split(link).join(' ').trim() : line;
    if (!link) {
      if (isHeading(given, index)) { heading = linkHeading(line, own); continue; }
      heading = '';
      if (lines.join('\n').includes(line)) continue;
      // Words about the link just given stay with it; other words never look like a part of the last link's.
      const section = under ? sectionsOf(lines).find(item => plain(item.heading) === plain(under)) : undefined;
      if (section) lines = [...lines.slice(0, section.to), line, ...lines.slice(section.to)];
      else {
        const last = sectionsOf(lines).at(-1);
        lines = [...lines, ...(last && last.to === lines.length ? [''] : []), line];
      }
      filed.push({ text: line });
      continue;
    }
    // A sentence with a link in it, or two links on a line, is the person's own line.
    if (words.length > HEADING_MAX || hasLink(words)) {
      heading = under = '';
      if (!lines.join('\n').includes(line)) { lines = [...lines, line]; filed.push({ text: line }); }
      continue;
    }
    const said = linkHeading(words, own) || heading || standing, title = said || UNNAMED;
    // Sent again: it stays where it is, unless it has a name now. One link may be two drafts (the same file, sent for each).
    if (lines.some(entry => linksIn(entry).includes(link))) {
      const holds = (section: Section) => lines.slice(section.from, section.to).some(entry => linksIn(entry).includes(link));
      if (!said || sectionsOf(lines).some(section => plain(linkHeading(section.heading)) === plain(title) && holds(section))) continue;
      lines = takeLoose(lines, link) ?? lines;
    }
    lines = putLink(lines, title, link);
    under = title;
    filed.push({ heading: title, link });
  }
  return { note: filed.length ? lines.join('\n').trimEnd() : start, filed };
}
