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
/** At most this many people are asked of LINE per page load, and the page waits at most this long for them. */
export const LINE_PICTURES_PER_LOAD = 30;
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
  save(userId: string, url: string | null, at: string): Promise<void>;
  now(): number;
}

/** Asks LINE for the pictures that are due, keeps them, and writes them onto the users given (so this load shows them).
 *  Best effort: anything slower than the budget waits for the next load. Returns the pictures found now. */
export async function fillLinePictures(users: PictureUser[], lineOf: ReadonlyMap<string, string>, deps: LinePictureDeps = linePictureDeps, budgetMs = BUDGET_MS): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const due = picturesToAsk(users, lineOf, deps.now());
  if (!due.length) return found;
  const byId = new Map(users.map(user => [user.id, user] as const));
  const at = new Date(deps.now()).toISOString();
  const work = Promise.all(due.map(async ({ userId, lineUserId }) => {
    try {
      const url = await deps.ask(lineUserId);
      if (url === undefined) return;
      await deps.save(userId, url, at);
      const user = byId.get(userId);
      if (user) {
        const meta: Record<string, unknown> = { ...(user.app_metadata || {}), [LINE_PICTURE_AT]: at };
        if (url) meta[LINE_PICTURE_URL] = url; else delete meta[LINE_PICTURE_URL];
        user.app_metadata = meta;
      }
      if (url) found.set(userId, url);
    } catch { /* one person's picture never stops the page */ }
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise<void>(resolve => { timer = setTimeout(resolve, budgetMs); })]);
  if (timer) clearTimeout(timer);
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
  if (!response.ok) return undefined;
  const profile = (await response.json()) as { pictureUrl?: unknown };
  return safeAvatarUrl(profile.pictureUrl);
}

export const linePictureDeps: LinePictureDeps = {
  ask: askLine,
  async save(userId, url, at) {
    // Read just before writing and keep everything already there (the pause and closure marks live here too), as the
    // other writers do (handlers/account.ts, recover-account.ts).
    const admin = getSupabaseAdmin();
    const current = await admin.auth.admin.getUserById(userId);
    if (current.error || !current.data.user) throw current.error ?? new Error('no such account');
    const { error } = await admin.auth.admin.updateUserById(userId, { app_metadata: { ...current.data.user.app_metadata, [LINE_PICTURE_URL]: url, [LINE_PICTURE_AT]: at } });
    if (error) throw error;
  },
  now: () => Date.now(),
};
