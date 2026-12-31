// อวยพรวันเทศกาล (owner, 2026-12-25: "ทุกเทศกาลเราจะทักไปยินดีเองโดยที่กูไม่ต้องพิมเอง ... เช่น ปีใหม่ สงกรานต์ ... เซ็ตค่าไว้เลย ทักลงไลน์
// user"): on these days เลขา wishes everyone linked to LINE well, once, with nobody typing (backend/src/services/lineFestivals.ts).
// The days are the ones people really wish each other on. Left out on purpose: Buddhist holy days (not everyone's, and not a day
// for "สุขสันต์"), royal days, วันแม่ / วันพ่อ (some have lost theirs), and Christmas (a week before New Year).
// 07:50 Bangkok: before the 08:00 reminders and reports, so the first words of the day are the greeting. A minute the job
// reminders' run has (cloudflare/schedule.ts); not one of its quarter hours.
// Every message counts in LINE's monthly allowance, so there are few of them, and none asks for anything.
// New Year is said to each person by name and in their own way (owner, 2026-12-31; shared/newYearWishes.ts); the words here
// then stand for it in the admin list and for anyone past the run's outside calls.

export interface FestivalGreeting { id: string; name: string; day: string; sendAt: string; body: string;
  /** Written for each person (shared/newYearWishes.ts). */
  personal?: true;
  /** Sent the evening before, for the day about to begin. */
  eve?: true }

interface Festival { key: string; name: string;
  /** MM-DD every year, or the date of each year for those that follow the moon. */
  day: string | Readonly<Record<number, string>>;
  /** Even years the first, odd years the second, so last year's words are not above this year's in the chat. */
  words: readonly [string, string];
  personal?: true }

const TIME = '07:50';
/** How long after its time a greeting may still go out (a missed run); later than this the morning has gone. */
const LATE_MINUTES = 60;
/**
 * New Year 2027 goes out on the evening of 31 December (owner, 2026-12-31: "อวยพรตอนนี้เลย"). Same id, same claim: whoever is
 * greeted then is not greeted again at 07:50, and an evening that could not send leaves it to the morning.
 */
const EVES: Readonly<Record<string, { from: string; until: string; body: string }>> = {
  'greeting-newyear-2027': { from: '2026-12-31T19:10:00+07:00', until: '2026-12-31T22:30:00+07:00',
    body: 'สวัสดีปีใหม่ 2027 ล่วงหน้าครับ ขอให้ปีหน้าสุขภาพร่างกายแข็งแรง หน้าที่การงานก้าวหน้า มีอนาคตที่สดใส และเป็นที่รักของทุกคน มีแต่เรื่องดี ๆ เข้ามาตลอดปีนะครับ' },
};

const FESTIVALS: readonly Festival[] = [
  { key: 'newyear', name: 'วันขึ้นปีใหม่', day: '01-01', personal: true, words: [
    // One plain wish (owner, 2026-12-31: "อวยพรเบสิกเลย"); each person's own is shared/newYearWishes.ts.
    'สวัสดีปีใหม่ครับ ขอให้ปีนี้สุขภาพแข็งแรง การงานมั่นคง มีอนาคตที่สดใส เป็นที่รักของทุกคน และมีความสุขตลอดทั้งปีนะครับ',
    'สวัสดีปีใหม่ครับ ขอให้ปีนี้สุขภาพร่างกายแข็งแรง หน้าที่การงานก้าวหน้า มีอนาคตที่สดใส และเป็นที่รักของทุกคน มีแต่เรื่องดี ๆ เข้ามาตลอดปีนะครับ',
  ] },
  // The first day of the Chinese year (Hong Kong Observatory's tables).
  { key: 'chinesenewyear', name: 'วันตรุษจีน', day: { 2027: '02-06', 2028: '01-26', 2029: '02-13' }, words: [
    'สวัสดีวันตรุษจีนครับ ซินเจียยู่อี่ ซินนี้ฮวดไช้ ขอให้ปีนี้เฮง ๆ รวย ๆ สุขภาพดีกันทั้งบ้านนะครับ',
    'ซินเจียยู่อี่ ซินนี้ฮวดไช้ครับ ขอให้เฮงทั้งปี ลูกค้าดี ๆ เข้ามาเรื่อย ๆ อั่งเปาหนักกว่าปีที่แล้วนะครับ',
  ] },
  { key: 'songkran', name: 'วันสงกรานต์', day: '04-13', words: [
    'สวัสดีวันสงกรานต์ครับ ขอให้ปีใหม่ไทยนี้ชุ่มฉ่ำทั้งใจทั้งกระเป๋า เที่ยวให้สนุก ขับรถระวัง ๆ นะครับ',
    'สุขสันต์วันสงกรานต์ครับ ขอให้ได้พักเต็มที่ เดินทางปลอดภัย และอย่าลืมซองกันน้ำให้มือถือด้วยนะครับ งานที่จดไว้เดี๋ยวกระรอกเฝ้าให้ครับ',
  ] },
  { key: 'labourday', name: 'วันแรงงาน', day: '05-01', words: [
    'สวัสดีวันแรงงานครับ เก่งมากที่ดูแลงานเองมาถึงวันนี้ ขอให้ได้หยุดพักสักวัน แล้วเจองานดี ๆ ต่อนะครับ',
    'สุขสันต์วันแรงงานครับ วันนี้เป็นวันของคนทำงานทุกคน ถ้าพอพักได้ก็พักบ้างนะครับ เรื่องที่ต้องจำ ฝากกระรอกไว้ก่อนได้ครับ',
  ] },
  // ขึ้น 15 ค่ำ เดือน 12 of the Thai calendar, a day before the astronomical full moon that travel sites give for these years.
  { key: 'loykrathong', name: 'วันลอยกระทง', day: { 2027: '11-13', 2028: '11-01', 2029: '11-20' }, words: [
    'สวัสดีวันลอยกระทงครับ คืนนี้พระจันทร์เต็มดวง ขอให้เรื่องหนักใจเบาลง แล้วมีเรื่องดี ๆ ลอยเข้ามาแทนนะครับ',
    'สุขสันต์วันลอยกระทงครับ คืนนี้ขอให้เรื่องเหนื่อย ๆ ลอยไปกับกระทง เหลือไว้แต่งานดี ๆ กับลูกค้าน่ารักนะครับ',
  ] },
];

function greetingOf(festival: Festival, year: number): FestivalGreeting | null {
  const day = typeof festival.day === 'string' ? festival.day : festival.day[year];
  if (!day) return null;
  return { id: `greeting-${festival.key}-${year}`, name: festival.name, day: `${year}-${day}`,
    sendAt: new Date(`${year}-${day}T${TIME}:00+07:00`).toISOString(), body: festival.words[Math.abs(year) % 2]!,
    ...(festival.personal ? { personal: true as const } : {}) };
}
/** The greeting as said the evening before, for one set so (EVES). */
function eveOf(greeting: FestivalGreeting): FestivalGreeting | null {
  const eve = EVES[greeting.id];
  return eve ? { ...greeting, body: eve.body, sendAt: new Date(eve.from).toISOString(), eve: true } : null;
}
/** The eve's greeting while it is that evening (from its time until midnight), and until when it may still go out. */
function eveNow(now: Date): { greeting: FestivalGreeting; open: boolean } | null {
  const tomorrow = today(new Date(now.getTime() + 86_400_000)), greeting = tomorrow && eveOf(tomorrow);
  if (!greeting || now.getTime() < Date.parse(greeting.sendAt)) return null;
  return { greeting, open: now.getTime() < Date.parse(EVES[greeting.id]!.until) };
}

/** The greetings still to come within a year, soonest first. */
export function nextGreetings(now: Date): FestivalGreeting[] {
  const year = new Date(now.getTime() + 7 * 3_600_000).getUTCFullYear(), until = now.getTime() + 365 * 86_400_000;
  return [year, year + 1].flatMap(at => FESTIVALS.map(festival => greetingOf(festival, at)))
    .map(item => item && (eveOf(item) ?? item))
    .filter((item): item is FestivalGreeting => item !== null && Date.parse(item.sendAt) > now.getTime() && Date.parse(item.sendAt) <= until)
    .sort((a, b) => a.sendAt.localeCompare(b.sendAt));
}

const today = (now: Date) => {
  const day = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);
  return FESTIVALS.map(festival => greetingOf(festival, Number(day.slice(0, 4)))).find(item => item?.day === day) ?? null;
};
/** The greeting whose time has come, for the hour after it. */
export function greetingDue(now: Date): FestivalGreeting | null {
  const eve = eveNow(now);
  if (eve) return eve.open ? eve.greeting : null;
  const item = today(now), late = item ? now.getTime() - Date.parse(item.sendAt) : -1;
  return item && late >= 0 && late < LATE_MINUTES * 60_000 ? item : null;
}
/** Today's greeting once its time has passed, so เลขา knows what "เช่นกันครับ" answers (ai/prompt.ts). */
export function greetingSaid(now: Date): FestivalGreeting | null {
  const item = today(now), eve = eveNow(now)?.greeting;
  if (eve) return { ...eve, name: `วันก่อน${eve.name}` };
  return item && (EVES[item.id] || now.getTime() >= Date.parse(item.sendAt)) ? item : null;
}
/** Whether this Bangkok day has a greeting: nothing else says hello first on it. */
export const isGreetingDay = (now: Date): boolean => today(now) !== null;
