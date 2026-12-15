// ปัญหาเลขา (owner, 2026-12-14: "เวลามันมีปัญหา อย่างเช่นข้อความของยูเซอร์ไม่มีการแจ้ง ... รายงานแล้วก็มาบอกกู ... แจ้งเตือนว่า
// วันนี้พิมพ์แล้วติดปัญหา ไม่เข้าใจ ไม่ได้การ์ด ไม่ได้ตามที่สั่ง ไม่ได้ดั่งใจ ... ก็ทำการแก้เลย"). เลขา's answers are checked by
// rules (backend/src/ai/problems.ts, no model, nothing paid); a message that went wrong keeps a short record on its own
// usage row, with personal data masked, and the words are removed after 30 days. Messages that never finished (no answer
// at all) are found from what is already kept. The owner sees them on the admin page (ปัญหาเลขา) and gets one LINE summary
// a day when there were any; the page copies a plain report to hand over for fixing.

export const PROBLEM_KINDS = ['stuck', 'cut_off', 'claimed', 'failed', 'no_card', 'not_understood', 'cant', 'wrong', 'unhappy'] as const;
export type ProblemKind = typeof PROBLEM_KINDS[number];

/** Thai and English names, as the owner put them ("ไม่เข้าใจ ไม่ได้การ์ด ไม่ได้ตามที่สั่ง ไม่ได้ดั่งใจ"). */
export const PROBLEM_LABEL: Record<ProblemKind, [string, string]> = {
  stuck: ['ค้าง ไม่ได้คำตอบ', 'No answer'],
  // Owner, 2026-12-15 ("ทำไมมันขึ้นแบบนี้ให้กับลูกค้า"): the model's own working text, or an answer cut off half-way. The
  // gateway holds it back; this says how often it happens.
  cut_off: ['ตอบไม่จบ หรือเป็นข้อความภายใน (กันไว้ไม่ให้ส่ง)', 'Cut off or internal text (held back)'],
  claimed: ['บอกว่าทำแล้ว แต่ไม่ได้ทำ', 'Said done, nothing done'],
  failed: ['ทำไม่สำเร็จ', 'Failed'],
  no_card: ['สั่งแล้วไม่ได้การ์ด', 'Asked, no card'],
  not_understood: ['เลขาไม่เข้าใจ', 'Not understood'],
  cant: ['เลขาทำให้ไม่ได้', 'Could not do it'],
  wrong: ['ไม่ได้ตามที่สั่ง', 'Not what was asked'],
  unhappy: ['ผู้ใช้ไม่พอใจ', 'User unhappy'],
};

/** What one answer's usage row keeps (routing.problem). The words are masked and removed after PROBLEM_WORDS_DAYS. */
export interface ProblemRecord {
  kind: ProblemKind;
  /** Other problems seen in the same message, most serious first. */
  also?: ProblemKind[];
  /** The person's message, personal data masked (always present while the words are kept, '' for a file alone). */
  said?: string;
  /** เลขา's answer, masked. */
  reply?: string;
  /** The exchange a correction or a complaint was about: the message before and เลขา's answer to it. */
  before?: { said?: string; reply?: string };
  /** What the answer carried, e.g. "รอยืนยัน 2 · บันทึกแล้ว 1". */
  cards?: string;
  files?: number;
  /** No answer: how it failed (an error code, never a message). */
  code?: string;
  /** Set when the words were removed. */
  cleared?: true;
}

/** The words are kept this long (privacy policy); the kind stays for counting. */
export const PROBLEM_WORDS_DAYS = 30;
export const PROBLEM_DAYS = [1, 7, 30] as const;
export type ProblemDays = typeof PROBLEM_DAYS[number];

export interface ProblemItem {
  /** The request id, or the LINE event id when the message never reached an answer. */
  id: string;
  at: string;
  kind: ProblemKind;
  also: ProblemKind[];
  channel: 'app' | 'line' | null;
  /** answer: เลขา answered (or failed) and the record is on its row; unfinished: the work stopped with nothing kept. */
  source: 'answer' | 'unfinished';
  userId: string | null;
  person: { name: string; publicId: string } | null;
  said: string | null;
  reply: string | null;
  before: { said: string | null; reply: string | null } | null;
  cards: string | null;
  files: number;
  code: string | null;
  intent: string | null;
  outcome: string | null;
  version: string | null;
  /** An unfinished LINE event: what was sent (typed, picture, file, voice, tap). */
  sent: string | null;
}

export interface ProblemReport {
  days: number;
  from: string;
  to: string;
  total: number;
  counts: Record<ProblemKind, number>;
  /** Accounts with at least one problem. */
  people: number;
  /** เลขา's answers in the same time, to read the problems against (null when it could not be counted). */
  answers: number | null;
  /** Newest first, at most PROBLEM_LIST_MAX. */
  items: ProblemItem[];
}

export const PROBLEM_LIST_MAX = 300;

export function emptyCounts(): Record<ProblemKind, number> {
  return Object.fromEntries(PROBLEM_KINDS.map(kind => [kind, 0])) as Record<ProblemKind, number>;
}

export const isProblemKind = (value: unknown): value is ProblemKind => typeof value === 'string' && (PROBLEM_KINDS as readonly string[]).includes(value);

/** The report from its items: newest first, counted by main kind. */
export function summarizeProblems(items: ProblemItem[], options: { days: number; from: string; to: string; answers: number | null }): ProblemReport {
  const sorted = [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const counts = emptyCounts();
  for (const item of sorted) counts[item.kind] += 1;
  const people = new Set(sorted.map(item => item.userId).filter(Boolean)).size;
  return { days: options.days, from: options.from, to: options.to, total: sorted.length, counts, people, answers: options.answers, items: sorted.slice(0, PROBLEM_LIST_MAX) };
}

const bangkok = (iso: string) => {
  const at = new Date(Date.parse(iso) + 7 * 3600_000).toISOString();
  return { day: at.slice(0, 10), time: at.slice(11, 16) };
};
const channelName = (channel: ProblemItem['channel']) => (channel === 'line' ? 'LINE' : channel === 'app' ? 'แอป' : '');
const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const SENT: Record<string, string> = { text: 'ข้อความ', image: 'รูป', file: 'ไฟล์', audio: 'เสียง', video: 'วิดีโอ', sticker: 'สติกเกอร์', location: 'ตำแหน่ง', tap: 'การกดปุ่ม', follow: 'การเพิ่มเพื่อน', unfollow: 'การบล็อก' };
export const sentLabel = (sent: string | null) => (sent ? SENT[sent] ?? sent : null);

/** The owner's LINE message (one a day, only when there were problems): counts, three examples and the page's link. */
export function problemDigest(report: ProblemReport, origin: string): string {
  const kinds = PROBLEM_KINDS.filter(kind => report.counts[kind] > 0);
  const out = [`เลขาติดปัญหา ${report.total} ครั้งใน ${report.days === 1 ? '24 ชั่วโมง' : `${report.days} วัน`}ที่ผ่านมา`
    + (report.answers ? ` (จาก ${report.answers.toLocaleString('en-US')} ข้อความ · ${report.people} บัญชี)` : ` (${report.people} บัญชี)`)];
  for (const kind of kinds) out.push(`• ${PROBLEM_LABEL[kind][0]} ${report.counts[kind]}`);
  const examples = report.items.filter(item => item.said || item.source === 'unfinished').slice(0, 3);
  if (examples.length) {
    out.push('ตัวอย่าง');
    for (const item of examples) {
      const { time } = bangkok(item.at);
      const words = item.said ? `“${short(item.said, 60)}”` : `${sentLabel(item.sent) ?? 'ข้อความ'}ที่ไม่ได้คำตอบ`;
      out.push(`– ${PROBLEM_LABEL[item.kind][0]} · ${[channelName(item.channel), time].filter(Boolean).join(' ')} ${words}`);
    }
  }
  out.push('ดูทั้งหมดและคัดลอกรายงานไปแก้ได้ที่ แอดมิน › ข้อความ › ปัญหาเลขา', `${origin}/adminDashboard?view=problems`);
  return out.join('\n');
}

/** The plain report the page copies, to paste where เลขา is fixed: no names or account ids, only what went wrong. */
export function problemReportText(report: ProblemReport, items: ProblemItem[] = report.items): string {
  const head = `รายงานปัญหาเลขา ${report.days === 1 ? '24 ชั่วโมง' : `${report.days} วัน`} (${bangkok(report.from).day} ถึง ${bangkok(report.to).day})`
    + ` · ${items.length} รายการ${report.answers ? ` จาก ${report.answers} ข้อความ` : ''}`;
  const lines = [head, 'ข้อความปิดข้อมูลส่วนตัวแล้ว', ''];
  items.forEach((item, index) => {
    const { day, time } = bangkok(item.at);
    const kinds = [item.kind, ...item.also].map(kind => PROBLEM_LABEL[kind][0]).join(' + ');
    const meta = [item.intent && `intent=${item.intent}`, item.outcome && `outcome=${item.outcome}`, item.cards && `การ์ด=${item.cards}`,
      item.files ? `ไฟล์=${item.files}` : '', item.code && `code=${item.code}`, item.version && `prompt=${item.version}`].filter(Boolean).join(' ');
    lines.push(`[${index + 1}] ${day} ${time} · ${channelName(item.channel) || '-'} · ${kinds}${meta ? ` · ${meta}` : ''}`);
    if (item.before?.said || item.before?.reply) {
      if (item.before.said) lines.push(`  ก่อนหน้า ผู้ใช้: ${item.before.said}`);
      if (item.before.reply) lines.push(`  ก่อนหน้า เลขา: ${item.before.reply}`);
    }
    if (item.source === 'unfinished') lines.push(`  ผู้ใช้ส่ง${sentLabel(item.sent) ?? 'ข้อความ'} แต่ระบบทำไม่จบ ไม่ได้คำตอบ (ไม่มีข้อความเก็บไว้)`);
    else {
      lines.push(`  ผู้ใช้: ${item.said || (item.files ? '(ส่งไฟล์)' : '(ไม่มีข้อความ)')}`);
      lines.push(`  เลขา: ${item.reply || (item.kind === 'stuck' ? '(ไม่ได้คำตอบ)' : '(ไม่มีข้อความ)')}`);
    }
    lines.push('');
  });
  return lines.join('\n').trim();
}
