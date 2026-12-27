// เลขาทักก่อน (owner, 2026-12-07: "ข้อความอัตโนมัติทักหา user ... เวลาที่ไม่ค่อยมา active"): when an account linked to LINE has
// not been seen for three weeks, เลขา sends one short message in its own voice: how are you, a small squirrel moment, a
// nudge to send slips, or a guide to read. Owner's choices (2026-12-07): playful but never asking for
// personal information (no "มีแฟนยัง" — PDPA); pre-written lines, no AI to write them (฿0 per message).
// Rules kept here so the job, the webhook and the tests agree. Nothing here reads or writes the database.

/** Three weeks, counted from the day the person was last here (owner, 2026-12-27: "3 อาทิตย์ครั้งหนึ่งก็ได้ ไม่ต้องทุกอาทิตย์
 *  คนจะเริ่มรำคาญ ... เขาพิมพ์วันที่ 10 ล่าสุด ก็คือนับจากวันที่ 10 ไปเลย ... เขาทักมา ก็นับของอาทิตย์หน้าไปอีก 3 อาทิตย์"). Every
 *  visit starts the count again. It was three days away and once a week until then. */
export const REENGAGE_AWAY_DAYS = 21;
/** Still away after a message: the next one is three weeks after it. */
export const REENGAGE_REPEAT_DAYS = 21;
/** Three messages in a row with no visit in between: from then on at most one a month, until the person comes back. */
export const REENGAGE_QUIET_AFTER = 3;
export const REENGAGE_QUIET_DAYS = 30;
/** Before the feature started nobody's LINE visits were recorded, so the start counts as a visit for everyone. */
export const REENGAGE_START = '2026-12-08T00:00:00+07:00';
export const REENGAGE_OFF = 'reengage:off';
export const REENGAGE_ON = 'reengage:on';
const DAY = 86_400_000;

export interface ReengageState {
  /** Last message or tap in LINE (stamped by the webhook at most once a day). */
  lineSeenAt?: string;
  /** Last time the app was open (the presence heartbeat). */
  appSeenAt?: string | null;
  reengageSentAt?: string;
  /** Messages in a row without a visit in between. */
  reengageStreak?: number;
  /** Ids of the last lines sent, newest first, so none comes back soon. */
  reengageRecent?: string[];
  reengageOff?: boolean;
}

const time = (value: string | null | undefined) => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : 0;
};

/** The last sign of the person: LINE, the app, or the feature's start. */
export function lastSeen(state: ReengageState): number {
  return Math.max(time(state.lineSeenAt), time(state.appSeenAt), time(REENGAGE_START));
}

/** The streak as it stands now: a visit after the last message starts it again. */
export function currentStreak(state: ReengageState): number {
  const sent = time(state.reengageSentAt);
  if (!sent || lastSeen(state) > sent) return 0;
  return Math.max(0, Math.floor(state.reengageStreak ?? 0));
}

/** Days between two times as the calendar in Bangkok counts them: from any hour of the 10th to any hour of the 31st is 21. */
const daysBetween = (from: number, to: number) => Math.floor((to + 7 * 3_600_000) / DAY) - Math.floor((from + 7 * 3_600_000) / DAY);

/** Whether to message this account now. */
export function reengageDue(state: ReengageState, now: Date): boolean {
  if (state.reengageOff) return false;
  const nowAt = now.getTime();
  const seen = lastSeen(state);
  if (daysBetween(seen, nowAt) < REENGAGE_AWAY_DAYS) return false;
  const sent = time(state.reengageSentAt);
  if (!sent || seen > sent) return true;
  const gap = currentStreak(state) >= REENGAGE_QUIET_AFTER ? REENGAGE_QUIET_DAYS : REENGAGE_REPEAT_DAYS;
  return daysBetween(sent, nowAt) >= gap;
}

export type ReengageKind = 'checkin' | 'squirrel' | 'money' | 'guide' | 'monthStart' | 'monthEnd' | 'weekend';
export interface ReengageLine { id: string; kind: ReengageKind; text: string; guide?: string }

// เลขา's voice (prompt v52): polite ครับ, everyday Thai, a squirrel's life (a drey, an office in a tree hollow, up at first
// light, nuts kept in many places) as small pictures, short, never 🐿️, at most one emoji, ending on something easy to answer
// or tap. Nothing asks for personal details; nothing guilts the person for being away.
export const REENGAGE_LINES: readonly ReengageLine[] = [
  // how are you
  { id: 'c1', kind: 'checkin', text: 'สวัสดีครับ ไม่ได้คุยกันสักพักเลย ช่วงนี้งานเยอะไหมครับ เหนื่อยก็พักบ้างนะครับ เรื่องจดเงินปล่อยให้กระรอกช่วยได้' },
  { id: 'c2', kind: 'checkin', text: 'วันนี้เป็นยังไงบ้างครับ กระรอกแวะมาทักเฉย ๆ ครับ มีอะไรอยากเล่าหรืออยากให้ช่วยจด พิมพ์มาได้เลย' },
  { id: 'c3', kind: 'checkin', text: 'ช่วงนี้สบายดีไหมครับ หวังว่างานจะราบรื่นนะครับ ถ้ามีงานใหม่เข้ามา บอกกระรอกประโยคเดียวพอ เดี๋ยวจดให้ครบ' },
  { id: 'c4', kind: 'checkin', text: 'คิดถึงครับ ไม่ได้เห็นกันสักพัก วันนี้ได้พักกินข้าวให้ตรงเวลาหรือยังครับ' },
  { id: 'c5', kind: 'checkin', text: 'ทักมาถามข่าวครับ อาทิตย์นี้ยุ่งไหมครับ ถ้ายุ่งมาก ส่งสลิปทิ้งไว้ก่อนได้ กระรอกเก็บให้ ค่อยมาดูทีหลัง' },
  { id: 'c6', kind: 'checkin', text: 'สวัสดีครับ วันนี้มีเรื่องดี ๆ เกิดขึ้นบ้างไหมครับ เรื่องเล็ก ๆ ก็นับนะครับ' },
  { id: 'c7', kind: 'checkin', text: 'แวะมาส่งกำลังใจครับ งานอิสระเหนื่อยตรงที่ต้องทำเองทุกอย่าง เรื่องเงินให้กระรอกแบ่งไปช่วยบ้างนะครับ' },
  { id: 'c8', kind: 'checkin', text: 'วันนี้อากาศเป็นยังไงบ้างครับแถวนั้น ดูแลสุขภาพด้วยนะครับ' },
  // a squirrel's day
  { id: 's1', kind: 'squirrel', text: 'เช้านี้กระรอกตื่นตั้งแต่ไก่โห่เหมือนเดิมครับ นั่งนับเกาลัดในโพรงเสร็จก็นึกถึงคุณ วันนี้มีเงินเข้าบ้างไหมครับ จะได้จดเก็บไว้ด้วยกัน' },
  { id: 's2', kind: 'squirrel', text: 'กระรอกเพิ่งย้ายวอลนัทไปซ่อนอีกที่ครับ กระจายไว้หลายที่จะได้ไม่หายทีเดียว เงินก็เหมือนกันนะครับ วันนี้อยากจดอะไรไหมครับ' },
  { id: 's3', kind: 'squirrel', text: 'ข้างนอกลมแรง กระรอกเลยนั่งทำงานในโพรงทั้งวันครับ ถ้ามีสลิปค้างอยู่ ส่งมาให้กระรอกเก็บใส่โพรงไว้ก่อนได้เลย' },
  { id: 's4', kind: 'squirrel', text: 'วันนี้กระรอกกินของที่เก็บไว้นานที่สุดก่อนครับ ของเก่าต้องใช้ก่อน บิลเก่าก็เหมือนกันนะครับ มีลูกค้าคนไหนยังไม่จ่ายไหมครับ' },
  { id: 's5', kind: 'squirrel', text: 'รู้ไหมครับ ลูกเกาลัดที่กระรอกลืนไว้ บางลูกงอกเป็นต้นไม้ได้ เงินที่จดไว้ดี ๆ วันนี้ ก็งอกเป็นภาพรวมที่ชัดขึ้นได้เหมือนกันครับ' },
  { id: 's6', kind: 'squirrel', text: 'กระรอกนั่งจัดโพรงอยู่ครับ เจอเฮเซลนัทที่ลืมไว้ตั้งแต่เดือนก่อน ดีใจเลย ใครมีเงินเล็ก ๆ ที่ลืมจด ส่งมาได้นะครับ' },
  { id: 's7', kind: 'squirrel', text: 'หางตั้งเลยครับ เพิ่งได้ยินเสียงกุก ๆ จากต้นข้าง ๆ ว่าใกล้หน้าหนาวแล้ว ตุนไว้ก่อนดีกว่าครับ วันนี้มีรายจ่ายอะไรให้จดไหมครับ' },
  { id: 's8', kind: 'squirrel', text: 'บ่ายนี้กระรอกขอพักแป๊บนึงบนกิ่งไม้ครับ คุณก็พักบ้างนะครับ ถ้าพักแล้วนึกขึ้นได้ว่าจ่ายอะไรไป พิมพ์บอกกระรอกได้เลย' },
  // money, lightly
  { id: 'm1', kind: 'money', text: 'มีสลิปค้างอยู่ในมือถือบ้างไหมครับ ส่งมาได้เลยครับ หลายใบก็ได้ กระรอกเก็บให้ แล้วรอคุณกดยืนยันก่อนบันทึก' },
  { id: 'm2', kind: 'money', text: 'ช่วงนี้มีงานใหม่เข้ามาไหมครับ บอกแค่ชื่อลูกค้า ค่าจ้าง และวันจ่าย เดี๋ยวกระรอกจดและจำวันรับเงินไว้ให้' },
  { id: 'm3', kind: 'money', text: 'ค่ากาแฟ ค่าเดินทาง ค่าส่งของ เรื่องเล็ก ๆ พวกนี้รวมกันแล้วไม่เล็กเลยครับ พิมพ์มาเป็นประโยคเดียว เช่น "แท็กซี่ 120 กาแฟ 65" กระรอกแยกให้' },
  { id: 'm4', kind: 'money', text: 'มีลูกค้าคนไหนยังไม่โอนบ้างไหมครับ บอกกระรอกได้ เดี๋ยวช่วยจดไว้ ไม่ต้องจำเองให้เหนื่อย' },
  { id: 'm5', kind: 'money', text: 'เคยไหมครับ ทำงานทั้งเดือนแต่ไม่แน่ใจว่าเหลือเท่าไร จดผ่านกระรอกวันละนิด สิ้นเดือนก็เห็นกำไรเองครับ' },
  { id: 'm6', kind: 'money', text: 'ได้ใบเสร็จหรือใบ 50 ทวิมาบ้างไหมครับ ถ่ายรูปส่งมาได้เลย กระรอกเก็บไว้ในคลังเอกสาร ถึงเวลายื่นภาษีจะได้ไม่ต้องหา' },
  { id: 'm7', kind: 'money', text: 'ไม่ต้องพิมพ์ให้เป๊ะนะครับ เล่าเหมือนเล่าให้เพื่อนฟัง เช่น "วันนี้ได้ค่างาน 3,000 จากร้านข้าวมันไก่" กระรอกเข้าใจครับ' },
  // a guide to read (shared/guides.ts)
  { id: 'g1', kind: 'guide', guide: 'freelance-accounting', text: 'มีบทความสั้น ๆ มาฝากครับ ทำบัญชีฟรีแลนซ์แบบไม่ปวดหัว อ่านจบในไม่กี่นาที' },
  { id: 'g2', kind: 'guide', guide: 'wht-50-tawi', text: 'เคยงงไหมครับว่าใบ 50 ทวิคืออะไร ต้องเก็บไว้ทำไม กระรอกสรุปไว้ให้อ่านง่าย ๆ ครับ' },
  { id: 'g3', kind: 'guide', guide: 'quotation', text: 'ใบเสนอราคาที่ดีช่วยให้ลูกค้าตัดสินใจง่ายขึ้นครับ มีบทความสั้น ๆ มาฝาก เผื่อมีงานใหม่เร็ว ๆ นี้' },
  { id: 'g4', kind: 'guide', guide: 'receivables', text: 'ตามเงินลูกค้ายังไงให้ได้เงินและยังรักษาน้ำใจกันไว้ กระรอกมีบทความมาฝากครับ' },
  // the start of a month (days 1–5)
  { id: 'a1', kind: 'monthStart', text: 'ต้นเดือนแล้วครับ เดือนใหม่เริ่มใหม่ มีค่าใช้จ่ายประจำอะไรตัดไปแล้วบ้างไหมครับ ค่าเน็ต ค่าโปรแกรม บอกกระรอกได้เลย' },
  { id: 'a2', kind: 'monthStart', text: 'เดือนใหม่มาแล้วครับ ขอให้เดือนนี้งานเข้าเยอะ ๆ นะครับ ได้งานแรกของเดือนเมื่อไร บอกกระรอกด้วยนะครับ' },
  { id: 'a3', kind: 'monthStart', text: 'ต้นเดือนเป็นช่วงที่กระรอกชอบนับของในโพรงครับ คุณก็ลองแวะดูภาพรวมเดือนที่แล้วในแอปไหมครับ ได้เท่าไร จ่ายไปเท่าไร เห็นในหน้าเดียว' },
  // the end of a month (day 25 on)
  { id: 'e1', kind: 'monthEnd', text: 'ใกล้สิ้นเดือนแล้วครับ มีลูกค้าที่ต้องโอนก่อนสิ้นเดือนไหมครับ บอกกระรอกได้ เดี๋ยวช่วยจดไว้' },
  { id: 'e2', kind: 'monthEnd', text: 'อีกไม่กี่วันก็สิ้นเดือนครับ ก่อนปิดเดือน มีสลิปหรือรายจ่ายที่ยังไม่ได้จดไหมครับ ส่งมาทีเดียวได้เลย' },
  { id: 'e3', kind: 'monthEnd', text: 'สิ้นเดือนนี้อยากรู้ไหมครับว่าเหลือกำไรเท่าไร จดที่ค้างไว้ให้ครบก่อน แล้วจะเห็นตัวเลขชัด ๆ ในหน้าภาพรวมครับ' },
  // weekends
  { id: 'w1', kind: 'weekend', text: 'วันหยุดแล้วครับ พักให้เต็มที่นะครับ ถ้าระหว่างนี้จ่ายอะไรไป พิมพ์ทิ้งไว้ได้ กระรอกจดให้ ไม่ต้องรีบ' },
  { id: 'w2', kind: 'weekend', text: 'สุดสัปดาห์นี้มีแผนไปไหนไหมครับ กระรอกคงนั่งเก็บลูกเกาลัดเหมือนเดิม ขอให้วันหยุดสนุกนะครับ' },
  { id: 'w3', kind: 'weekend', text: 'วันหยุดแบบนี้เหมาะกับการเคลียร์ของค้างครับ มีสลิปในมือถือที่ยังไม่ได้จดไหมครับ ส่งมาให้กระรอกเก็บได้เลย' },
];

const bangkok = (now: Date) => new Date(now.getTime() + 7 * 3_600_000);

/** Which kinds fit today, Bangkok time: the month's ends and weekends add their own lines to the everyday ones. */
export function kindsFor(now: Date): ReengageKind[] {
  const day = bangkok(now);
  const date = day.getUTCDate(); const weekday = day.getUTCDay();
  const kinds: ReengageKind[] = ['checkin', 'squirrel', 'money', 'guide'];
  if (date <= 5) kinds.push('monthStart');
  if (date >= 25) kinds.push('monthEnd');
  if (weekday === 0 || weekday === 6) kinds.push('weekend');
  return kinds;
}

const hash = (text: string) => {
  let value = 2166136261;
  for (let at = 0; at < text.length; at += 1) value = Math.imul(value ^ text.charCodeAt(at), 16777619) >>> 0;
  return value;
};

/** A line that fits today and was not among the last ones sent. Same account and day, same line (a retried run agrees).
 *  A day-specific line (month start or end, weekend) is preferred when one fits and was not sent lately. */
export function pickLine(userId: string, recent: readonly string[] | undefined, now: Date): ReengageLine {
  const seen = new Set((recent ?? []).slice(0, 12));
  const kinds = kindsFor(now);
  const fits = REENGAGE_LINES.filter(line => kinds.includes(line.kind) && !seen.has(line.id));
  const special = fits.filter(line => line.kind === 'monthStart' || line.kind === 'monthEnd' || line.kind === 'weekend');
  const pool = special.length ? special : fits.length ? fits : REENGAGE_LINES.filter(line => kinds.includes(line.kind));
  const day = bangkok(now).toISOString().slice(0, 10);
  return pool[hash(`${userId}:${day}`) % pool.length];
}

/** Promotions to add under a message, when there are any (owner, 2026-12-07: "อัปเดตโปรโมชั่น ... ในอนาคต"). Each runs
 *  between two dates (Bangkok, inclusive) and rides at most every other message, so เลขา never sounds like an advert. */
export interface ReengagePromo { id: string; from: string; to: string; text: string }
export const REENGAGE_PROMOS: readonly ReengagePromo[] = [];

export function promoFor(now: Date, streak: number, promos: readonly ReengagePromo[] = REENGAGE_PROMOS): ReengagePromo | null {
  if (streak % 2 === 1) return null;
  const day = bangkok(now).toISOString().slice(0, 10);
  return promos.find(promo => promo.from <= day && day <= promo.to) ?? null;
}

// Lines from the person's own records (owner, 2026-12-07: "รู้ลักษณะนิสัยเขา ... ทักไปในสิ่งที่เขาเป็น"), ฿0: money due in
// the next two weeks, money already late, the last client, how much was recorded this month. Every figure comes from the
// records as they are; nothing is guessed. They take turns with the pre-written lines (never two messages in a row).

export interface ReengageJob { name?: string; client?: string; value?: number; pending?: number; received?: number; paymentStatus?: string; payDate?: string | null; dueDate?: string | null; startDate?: string; postDate?: string; lastActivityAt?: string; deletedAt?: string | null }
export interface ReengageFacts {
  dueSoon?: { client: string; name: string; amount: number; date: string };
  late?: { count: number; total: number };
  lastClient?: string;
  thisMonth: number;
}

const bangkokDay = (now: Date) => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
const clean = (value: unknown, max = 40) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const owed = (job: ReengageJob) => {
  if (job.paymentStatus === 'paid') return 0;
  const pending = Number(job.pending);
  return Number.isFinite(pending) && pending > 0 ? pending : 0;
};

export function reengageFacts(jobs: unknown, now: Date): ReengageFacts {
  const list = (Array.isArray(jobs) ? jobs : []).filter((job): job is ReengageJob => !!job && typeof job === 'object' && !(job as ReengageJob).deletedAt);
  const today = bangkokDay(now);
  const soon = bangkokDay(new Date(now.getTime() + 14 * DAY));
  const month = today.slice(0, 7);
  const facts: ReengageFacts = { thisMonth: 0 };
  let late = 0; let lateTotal = 0; let lastAt = '';
  for (const job of list) {
    const amount = owed(job);
    const date = String(job.payDate || job.dueDate || '').slice(0, 10);
    if (amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      if (date < today) { late += 1; lateTotal += amount; }
      else if (date <= soon && (!facts.dueSoon || date < facts.dueSoon.date)) facts.dueSoon = { client: clean(job.client), name: clean(job.name), amount, date };
    }
    const started = String(job.startDate || job.postDate || '').slice(0, 10);
    if (started.startsWith(month)) facts.thisMonth += 1;
    const at = String(job.lastActivityAt || started);
    if (clean(job.client) && at > lastAt) { lastAt = at; facts.lastClient = clean(job.client); }
  }
  if (late) facts.late = { count: late, total: Math.round(lateTotal) };
  return facts;
}

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const thaiShortDate = (iso: string) => `${Number(iso.slice(8, 10))} ${THAI_MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''}`.trim();
export const baht = (amount: number) => `฿${Math.round(amount).toLocaleString('en-US')}`;
export const PERSONAL_IDS = ['p-due', 'p-late', 'p-client', 'p-month'] as const;

/** One line from the person's records, or null when there is nothing worth saying (or the last message was already personal). */
export function personalLine(facts: ReengageFacts, recent: readonly string[] | undefined): ReengageLine | null {
  if (recent?.[0] && (PERSONAL_IDS as readonly string[]).includes(recent[0])) return null;
  const due = facts.dueSoon;
  if (due) {
    const what = due.client ? `จาก${due.client}` : due.name ? `จากงาน${due.name}` : '';
    return { id: 'p-due', kind: 'money', text: `สวัสดีครับ แวะมาบอกว่ามีเงิน ${baht(due.amount)} ${what} ครบกำหนดรับวันที่ ${thaiShortDate(due.date)} ครับ ถ้าได้รับแล้ว ส่งสลิปมาได้เลย กระรอกจะบันทึกให้`.replace(/\s+/g, ' ') };
  }
  if (facts.late) return { id: 'p-late', kind: 'money', text: `สวัสดีครับ ตอนนี้มีเงินที่เลยกำหนดรับแล้ว ${facts.late.count} งาน รวม ${baht(facts.late.total)} ครับ ถ้าได้รับแล้วส่งสลิปมาได้เลย หรือถ้าอยากให้ช่วยร่างข้อความตามเงินแบบสุภาพ พิมพ์บอกกระรอกได้ครับ` };
  if (facts.lastClient) return { id: 'p-client', kind: 'checkin', text: `สวัสดีครับ ช่วงนี้งานกับ${facts.lastClient}เป็นยังไงบ้างครับ ถ้ามีงานใหม่หรือรับเงินแล้ว บอกกระรอกประโยคเดียว เดี๋ยวจดให้ครบครับ` };
  if (facts.thisMonth >= 2) return { id: 'p-month', kind: 'money', text: `เดือนนี้จดงานไปแล้ว ${facts.thisMonth} งานครับ เก่งมากเลย มีงานไหนยังไม่ได้จด หรือมีสลิปค้างอยู่ ส่งมาได้เลยครับ` };
  return null;
}
