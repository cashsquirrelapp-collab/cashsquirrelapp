import { z } from 'zod';

// แบนเนอร์/โฆษณา (owner, 2026-12-11: "ทำหลังบ้านที่สามารถเอาไว้ทำแบนเนอร์หรือโฆษณาตอนที่ยูเซอร์เข้าแอปมาหรือเข้าเว็บไซต์มา
// ... กูสามารถแนบรูปภาพแล้วก็ขึ้นได้เลย แล้วกำหนดได้เลยว่าจะขึ้นอะไรยังไงกี่วัน หรือสำหรับยูเซอร์คนไหน ... สมมุติแบบเขาสมัคร
// ไปแล้วก็ไม่ต้องขึ้น"). The owner attaches a picture on the admin page, with optional words and a button, and picks where it
// shows (in the app, on the website, or both), from when until when, how often, and who sees it in the app (plan, LINE,
// how old the account is). It opens as one centred window when the app or the website opens.
// Nothing new in the database: the list lives in the owner's private state (`popupBanners`), the picture in the
// document-pictures storage, and each view, tap and close is one row in cashflow_delivery_claims
// (`popup:{banner}:{device}:{event}`, a device counted once per banner; no account id is kept).

export const POPUP_TITLE_MAX = 60;
export const POPUP_BODY_MAX = 240;
export const POPUP_BUTTON_MAX = 24;
export const POPUP_LINK_MAX = 300;
/** Banners kept on the admin page at once; older ones are deleted by the owner. */
export const POPUP_KEEP = 30;
export const POPUP_MAX_DAYS = 366;
export const POPUP_PICTURE_MAX_BYTES = 1_000_000;

export const POPUP_PLACES = ['app', 'web', 'both'] as const;
export const POPUP_FREQUENCIES = ['once', 'daily', 'always'] as const;
/** Plans in the app: the trial apart from a paid Pro, so "already paying" can be left out. */
export const POPUP_PLANS = ['free', 'trial', 'plus', 'pro'] as const;
export const POPUP_LINE = ['any', 'linked', 'unlinked'] as const;
export const POPUP_EVENTS = ['view', 'click', 'close'] as const;

export type PopupPlace = typeof POPUP_PLACES[number];
export type PopupFrequency = typeof POPUP_FREQUENCIES[number];
export type PopupPlan = typeof POPUP_PLANS[number];
export type PopupLine = typeof POPUP_LINE[number];
export type PopupEvent = typeof POPUP_EVENTS[number];

/** Who sees a banner in the app. A website visitor has no account, so the website shows it to every visitor. */
export interface PopupAudience {
  plans: PopupPlan[];
  line: PopupLine;
  /** Only accounts made at most this many days ago. */
  newWithinDays: number | null;
  /** Only accounts made more than this many days ago. */
  olderThanDays: number | null;
}

export interface PopupBanner extends PopupAudience {
  id: string;
  title: string;
  body: string;
  buttonLabel: string;
  /** An app path (/plans) or an https:// address; empty with no button. */
  buttonLink: string;
  place: PopupPlace;
  startsAt: string;
  endsAt: string;
  frequency: PopupFrequency;
  /** 0 normal, 1 high, 2 highest: the highest shows first when several could. */
  priority: number;
  paused: boolean;
  width: number;
  height: number;
  /** When the picture was last replaced; part of its address, so a new picture is fetched again. */
  pictureAt: string;
  createdAt: string;
  updatedAt: string;
}

/** What a page is given for a banner that is showing. */
export interface PopupNotice extends PopupAudience {
  id: string;
  title: string;
  body: string;
  buttonLabel: string;
  buttonLink: string;
  place: PopupPlace;
  frequency: PopupFrequency;
  priority: number;
  width: number;
  height: number;
  picture: string;
  createdAt: string;
}

export type PopupStatus = 'live' | 'scheduled' | 'paused' | 'ended';
export interface PopupStats { view: number; click: number; close: number }
export interface AdminPopupBanner extends PopupBanner { picture: string; status: PopupStatus; stats: PopupStats }

const DAY = 86_400_000;
const isDate = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

/** 'path' for a page of this site, 'url' for an https:// address, null for anything else (javascript:, //host, spaces). */
export function popupLinkKind(link: string): 'path' | 'url' | null {
  if (!link || link.length > POPUP_LINK_MAX || /[\s\\<>"'`\u0000-\u001f\u007f]/.test(link)) return null;
  if (link.startsWith('/')) return link.startsWith('//') ? null : 'path';
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password ? 'url' : null;
  } catch { return null; }
}

const line = (max: number) => z.string().max(max * 2).transform(value => value.replace(/\s+/g, ' ').trim()).pipe(z.string().max(max));
const text = (max: number) => z.string().max(max * 2).transform(value => value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()).pipe(z.string().max(max));
const days = z.number().int().min(1).max(3650).nullable();

/** A banner as the admin page sends it (create: no id and a picture; edit: the id, a picture only when replaced). */
export const popupSaveSchema = z.object({
  action: z.literal('save'),
  id: z.uuid().optional(),
  /** The JPEG as base64 (the admin page shrinks the chosen file first). */
  image: z.string().max(Math.ceil(POPUP_PICTURE_MAX_BYTES / 3) * 4).optional(),
  width: z.number().int().min(16).max(4000),
  height: z.number().int().min(16).max(4000),
  title: line(POPUP_TITLE_MAX).default(''),
  body: text(POPUP_BODY_MAX).default(''),
  buttonLabel: line(POPUP_BUTTON_MAX).default(''),
  buttonLink: z.string().max(POPUP_LINK_MAX).transform(value => value.trim()).default(''),
  place: z.enum(POPUP_PLACES),
  startsAt: z.string().refine(isDate),
  endsAt: z.string().refine(isDate),
  frequency: z.enum(POPUP_FREQUENCIES),
  priority: z.number().int().min(0).max(2).default(0),
  plans: z.array(z.enum(POPUP_PLANS)).min(1).max(POPUP_PLANS.length).transform(list => POPUP_PLANS.filter(plan => list.includes(plan))),
  line: z.enum(POPUP_LINE).default('any'),
  newWithinDays: days.default(null),
  olderThanDays: days.default(null),
  paused: z.boolean().default(false),
}).strict()
  .refine(value => !value.buttonLink || popupLinkKind(value.buttonLink) !== null, { message: 'bad_link', path: ['buttonLink'] })
  .refine(value => !value.buttonLabel === !value.buttonLink, { message: 'button_needs_both', path: ['buttonLabel'] })
  .refine(value => Date.parse(value.endsAt) > Date.parse(value.startsAt), { message: 'ends_before_start', path: ['endsAt'] })
  .refine(value => Date.parse(value.endsAt) - Date.parse(value.startsAt) <= POPUP_MAX_DAYS * DAY, { message: 'too_long', path: ['endsAt'] })
  .refine(value => value.newWithinDays === null || value.olderThanDays === null || value.newWithinDays > value.olderThanDays, { message: 'bad_age', path: ['newWithinDays'] });
export const popupPauseSchema = z.object({ action: z.literal('pause'), id: z.uuid(), paused: z.boolean() }).strict();
export const popupDeleteSchema = z.object({ action: z.literal('delete'), id: z.uuid() }).strict();
/** A page saw, tapped or closed a banner; `device` is a random word kept with that banner on the device. */
export const popupEventSchema = z.object({ action: z.literal('event'), id: z.uuid(), event: z.enum(POPUP_EVENTS), device: z.string().regex(/^[a-z0-9]{12,32}$/) }).strict();
export type PopupSaveInput = z.infer<typeof popupSaveSchema>;

/** The Thai words for a refused banner, by the first problem found. */
export function popupSaveError(issues: { message: string }[]): string {
  const codes = new Set(issues.map(issue => issue.message));
  if (codes.has('bad_link')) return 'ลิงก์ต้องเป็นหน้าในแอป เช่น /plans หรือที่อยู่เว็บที่ขึ้นต้นด้วย https://';
  if (codes.has('button_needs_both')) return 'กรุณาใส่ทั้งข้อความบนปุ่มและลิงก์ หรือเว้นว่างทั้งคู่';
  if (codes.has('ends_before_start')) return 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม';
  if (codes.has('too_long')) return `แสดงได้ไม่เกิน ${POPUP_MAX_DAYS} วันต่อครั้ง`;
  if (codes.has('bad_age')) return 'ช่วงอายุบัญชีไม่ถูกต้อง';
  return 'ข้อมูลแบนเนอร์ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
}

const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => (list.includes(value as T) ? value as T : fallback);
const dayCount = (value: unknown) => (Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 3650 ? value as number : null);
const words = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/** The owner's saved list, checked item by item (anything broken is left out), newest first. */
export function readPopupBanners(raw: unknown): PopupBanner[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(item => {
    const value = item as Partial<PopupBanner> | null;
    if (!value || typeof value.id !== 'string' || !isDate(value.startsAt) || !isDate(value.endsAt) || !isDate(value.createdAt)) return [];
    const link = typeof value.buttonLink === 'string' && popupLinkKind(value.buttonLink) ? value.buttonLink : '';
    const label = link ? words(value.buttonLabel, POPUP_BUTTON_MAX) : '';
    const plans = Array.isArray(value.plans) ? POPUP_PLANS.filter(plan => value.plans!.includes(plan)) : [...POPUP_PLANS];
    return [{
      id: value.id, title: words(value.title, POPUP_TITLE_MAX), body: words(value.body, POPUP_BODY_MAX),
      buttonLabel: label, buttonLink: label ? link : '',
      place: pick(POPUP_PLACES, value.place, 'app'), startsAt: value.startsAt, endsAt: value.endsAt,
      frequency: pick(POPUP_FREQUENCIES, value.frequency, 'once'),
      priority: Number.isInteger(value.priority) ? Math.min(2, Math.max(0, value.priority as number)) : 0,
      paused: value.paused === true,
      width: Number.isInteger(value.width) && value.width! > 0 ? value.width! : 1080,
      height: Number.isInteger(value.height) && value.height! > 0 ? value.height! : 1080,
      pictureAt: isDate(value.pictureAt) ? value.pictureAt : value.createdAt,
      createdAt: value.createdAt, updatedAt: isDate(value.updatedAt) ? value.updatedAt : value.createdAt,
      plans: plans.length ? plans : [...POPUP_PLANS], line: pick(POPUP_LINE, value.line, 'any'),
      newWithinDays: dayCount(value.newWithinDays), olderThanDays: dayCount(value.olderThanDays),
    }];
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function popupStatus(banner: Pick<PopupBanner, 'paused' | 'startsAt' | 'endsAt'>, now = new Date()): PopupStatus {
  if (Date.parse(banner.endsAt) <= now.getTime()) return 'ended';
  if (banner.paused) return 'paused';
  return Date.parse(banner.startsAt) > now.getTime() ? 'scheduled' : 'live';
}

/** Where a banner's picture is served (same site, so the page's picture rules need no new address). */
export function popupPictureUrl(banner: Pick<PopupBanner, 'id' | 'pictureAt'>): string {
  return `/api/popup-banners?picture=${banner.id}&v=${Date.parse(banner.pictureAt).toString(36)}`;
}

/** The banners showing now on this kind of page, as pages get them. */
export function activePopups(list: PopupBanner[], place: Exclude<PopupPlace, 'both'>, now = new Date()): PopupNotice[] {
  return list.filter(banner => popupStatus(banner, now) === 'live' && (banner.place === place || banner.place === 'both')).map(banner => ({
    id: banner.id, title: banner.title, body: banner.body, buttonLabel: banner.buttonLabel, buttonLink: banner.buttonLink,
    place: banner.place, frequency: banner.frequency, priority: banner.priority, width: banner.width, height: banner.height,
    picture: popupPictureUrl(banner), createdAt: banner.createdAt,
    plans: banner.plans, line: banner.line, newWithinDays: banner.newWithinDays, olderThanDays: banner.olderThanDays,
  }));
}

/** The person in the app, as the app knows them. */
export interface PopupViewer { plan: PopupPlan; lineLinked: boolean; createdAt: string | null }

export function audienceMatches(audience: PopupAudience, viewer: PopupViewer, now = new Date()): boolean {
  if (!audience.plans.includes(viewer.plan)) return false;
  if (audience.line === 'linked' && !viewer.lineLinked) return false;
  if (audience.line === 'unlinked' && viewer.lineLinked) return false;
  if (audience.newWithinDays === null && audience.olderThanDays === null) return true;
  if (!isDate(viewer.createdAt)) return false;
  const age = (now.getTime() - Date.parse(viewer.createdAt)) / DAY;
  if (audience.newWithinDays !== null && age > audience.newWithinDays) return false;
  if (audience.olderThanDays !== null && age <= audience.olderThanDays) return false;
  return true;
}

const bangkokDay = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);

/** Whether a banner may show again on this device: once ever, once a Thai calendar day, or on every visit. */
export function frequencyAllows(frequency: PopupFrequency, lastShownAt: string | undefined, now = new Date()): boolean {
  if (!isDate(lastShownAt)) return true;
  if (frequency === 'once') return false;
  if (frequency === 'daily') return bangkokDay(Date.parse(lastShownAt)) !== bangkokDay(now.getTime());
  return true;
}

/** The one banner to open: allowed here, for this person, by its frequency; the highest priority, then the newest. */
export function pickPopup(list: PopupNotice[], options: { place: Exclude<PopupPlace, 'both'>; viewer?: PopupViewer | null; shown: Record<string, { at: string } | undefined>; now?: Date }): PopupNotice | null {
  const now = options.now ?? new Date();
  return list
    .filter(item => item.place === options.place || item.place === 'both')
    .filter(item => options.place === 'web' || (options.viewer ? audienceMatches(item, options.viewer, now) : false))
    .filter(item => frequencyAllows(item.frequency, options.shown[item.id]?.at, now))
    .sort((a, b) => b.priority - a.priority || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/** The plan word the audience uses, from what the app knows: a trial apart from a paid Pro. */
export function popupPlanOf(input: { trial: boolean; paidTier: 'plus' | 'pro' | null }): PopupPlan {
  if (input.paidTier) return input.paidTier;
  return input.trial ? 'trial' : 'free';
}

export const popupEventKey = (id: string, device: string, event: PopupEvent) => `popup:${id}:${device}:${event}`;
export const POPUP_EVENT_FROM = 'popup:';
export const POPUP_EVENT_TO = 'popup;';

/** Views, taps and closes per banner, from the claim keys. */
export function countPopupEvents(keys: string[]): Map<string, PopupStats> {
  const counts = new Map<string, PopupStats>();
  for (const key of keys) {
    const [prefix, id, , event] = key.split(':');
    if (prefix !== 'popup' || !id || !(POPUP_EVENTS as readonly string[]).includes(event)) continue;
    const stats = counts.get(id) ?? { view: 0, click: 0, close: 0 };
    stats[event as PopupEvent] += 1;
    counts.set(id, stats);
  }
  return counts;
}

/** The owner's list after a save: an edit keeps its place and creation time; a new one goes first. */
export function withSavedPopup(list: PopupBanner[], banner: PopupBanner): PopupBanner[] {
  return list.some(item => item.id === banner.id) ? list.map(item => (item.id === banner.id ? banner : item)) : [banner, ...list];
}

/** A Thai date and time typed in the admin form (YYYY-MM-DDTHH:mm, Bangkok time) as an ISO time, and back. */
export function bangkokInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00+07:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
export function isoToBangkokInput(iso: string): string {
  return new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 16);
}
