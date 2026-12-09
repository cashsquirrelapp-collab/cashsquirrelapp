import { getSupabaseAdmin } from '../config/supabase.js';
import { safeAvatarUrl } from '../../../shared/signupFeed.js';

// LINE profile pictures on the admin pages (owner, 2026-12-09: "คนที่สมัครในไลน์ทำให้เห็นโปรไฟล์ได้ด้วย"). An account
// opened through LINE has no Google picture, so the admin lists showed only a letter. The picture comes from LINE's own
// profile of the person who added the official account (Messaging API, free) and is kept on the auth user's app_metadata
// (written by the server only, never by the person), asked again after a week so a changed picture shows. A Google picture,
// when there is one, still comes first. Nothing is asked of LINE outside the admin pages, and no picture is shown to customers.

export const LINE_PICTURE_URL = 'line_picture_url';
export const LINE_PICTURE_AT = 'line_picture_at';
const WEEK_MS = 7 * 24 * 3600_000;
/** At most this many people are asked of LINE per page load, and the page waits at most this long for them. Workers Free
 *  allows 50 outside calls per request and each person costs two (LINE, then the save), so the admin page's own reads keep
 *  their room; the rest fill on the next loads (the live sign-ups card asks every 15 seconds). */
export const LINE_PICTURES_PER_LOAD = 10;
const BUDGET_MS = 3000;

export type PictureUser = {
  id: string;
  app_metadata?: Record<string, unknown> | null;
  user_metadata?: { avatar_url?: unknown; picture?: unknown } | null;
};

/** The picture an admin page shows for an auth user: Google's first, then the LINE one kept here. */
export function pictureOf(user: PictureUser): string | null {
  return safeAvatarUrl(user.user_metadata?.avatar_url) ?? safeAvatarUrl(user.user_metadata?.picture) ?? safeAvatarUrl(user.app_metadata?.[LINE_PICTURE_URL]);
}

/** Pure: the linked accounts with no Google picture whose LINE picture was never asked for or was asked over a week ago;
 *  never asked first, then the longest ago. */
export function picturesToAsk(users: PictureUser[], lineOf: ReadonlyMap<string, string>, now: number, limit = LINE_PICTURES_PER_LOAD): { userId: string; lineUserId: string }[] {
  const due: { userId: string; lineUserId: string; at: number }[] = [];
  for (const user of users) {
    const lineUserId = lineOf.get(user.id);
    if (!lineUserId || safeAvatarUrl(user.user_metadata?.avatar_url) || safeAvatarUrl(user.user_metadata?.picture)) continue;
    const asked = Date.parse(String(user.app_metadata?.[LINE_PICTURE_AT] ?? ''));
    const at = Number.isFinite(asked) ? asked : 0;
    if (at && now - at < WEEK_MS) continue;
    due.push({ userId: user.id, lineUserId, at });
  }
  return due.sort((a, b) => a.at - b.at).slice(0, limit).map(({ userId, lineUserId }) => ({ userId, lineUserId }));
}

export interface LinePictureDeps {
  /** The picture LINE gives: an address, null when there is none (no picture, or the person blocked the account), or
   *  undefined when LINE could not be asked (then nothing is written and the next load asks again). */
  ask(lineUserId: string): Promise<string | null | undefined>;
  /** Keeps the picture on the account: one call, on top of the app_metadata the page just read. */
  save(user: PictureUser, url: string | null, at: string): Promise<void>;
  now(): number;
}

/** Asks LINE for the pictures that are due, keeps them, and writes them onto the users given (so this load shows them).
 *  Best effort: anything slower than the budget waits for the next load. Returns the pictures found now. */
export async function fillLinePictures(users: PictureUser[], lineOf: ReadonlyMap<string, string>, deps: LinePictureDeps = linePictureDeps, budgetMs = BUDGET_MS, limit = LINE_PICTURES_PER_LOAD): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const due = picturesToAsk(users, lineOf, deps.now(), limit);
  if (!due.length) return found;
  const byId = new Map(users.map(user => [user.id, user] as const));
  const at = new Date(deps.now()).toISOString();
  const tally = { asked: due.length, pictures: 0, none: 0, unanswered: 0, failed: 0, error: '' };
  const work = Promise.all(due.map(async ({ userId, lineUserId }) => {
    const user = byId.get(userId);
    if (!user) return;
    try {
      const url = await deps.ask(lineUserId);
      if (url === undefined) { tally.unanswered += 1; return; }
      await deps.save(user, url, at);
      const meta: Record<string, unknown> = { ...(user.app_metadata || {}), [LINE_PICTURE_AT]: at };
      if (url) meta[LINE_PICTURE_URL] = url; else delete meta[LINE_PICTURE_URL];
      user.app_metadata = meta;
      if (url) { found.set(userId, url); tally.pictures += 1; } else tally.none += 1;
    } catch (error) {
      // One person's picture never stops the page.
      tally.failed += 1;
      tally.error ||= String((error as { message?: unknown })?.message ?? error).replace(/[^\w .:-]/g, '').slice(0, 80);
    }
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finished = await Promise.race([work.then(() => true), new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), budgetMs); })]);
  if (timer) clearTimeout(timer);
  // Counts only, for the logs: never an id, a name or a picture address.
  console.log(`line-pictures: asked ${tally.asked}, pictures ${tally.pictures}, none ${tally.none}, unanswered ${tally.unanswered}, failed ${tally.failed}${finished ? '' : ', budget ran out'}${tally.error ? ` (${tally.error})` : ''}`);
  return found;
}

/** LINE's profile of a person who added the official account (Messaging API). */
async function askLine(lineUserId: string): Promise<string | null | undefined> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || !/^U[0-9a-f]{32}$/.test(lineUserId)) return undefined;
  const response = await fetch(`https://api.line.me/v2/bot/profile/${lineUserId}`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2500),
  });
  // 404: not a friend any more (blocked), or no such person; kept as "no picture" until next week.
  if (response.status === 404) return null;
  if (!response.ok) { console.error('line-pictures: LINE answered', response.status); return undefined; }
  const profile = (await response.json()) as { pictureUrl?: unknown };
  return safeAvatarUrl(profile.pictureUrl);
}

export const linePictureDeps: LinePictureDeps = {
  ask: askLine,
  async save(user, url, at) {
    // Everything already there stays (the pause and closure marks live here too), as the other writers do
    // (handlers/account.ts, recover-account.ts); read by this same page a moment before.
    const { error } = await getSupabaseAdmin().auth.admin.updateUserById(user.id, { app_metadata: { ...(user.app_metadata || {}), [LINE_PICTURE_URL]: url, [LINE_PICTURE_AT]: at } });
    if (error) throw error;
  },
  now: () => Date.now(),
};
