import { safeLineDestination } from '../../../shared/lineDestination.js';

/** `web`: the website itself, for a chat that has no account linked any more. The address of a page or picture of the app for a LINE card; undefined where the app has no address (tests, a bare computer). */
export function lineAppLink(path: string, label = 'ดูรายละเอียดในแอป', where: 'line' | 'web' = 'line'): { label: string; uri: string } | undefined {
  try {
    if (!process.env.APP_URL) return undefined;
    const origin = new URL(process.env.APP_URL);
    if (origin.protocol !== 'https:') return undefined;
    const target = new URL(path, origin.origin);
    if (target.origin !== origin.origin) return undefined;
    const destination = safeLineDestination(path);
    const liffId = process.env.LIFF_ID;
    if (where === 'line' && destination && liffId && /^[A-Za-z0-9-]+$/.test(liffId)) {
      return { label, uri: `https://liff.line.me/${liffId}?openPath=${encodeURIComponent(destination)}` };
    }
    return { label, uri: target.href };
  } catch { return undefined; }
}
