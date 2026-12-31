import type { AdminPopupBanner, PopupEvent, PopupNotice, PopupSaveInput } from '../../../shared/popupBanners';
import { apiJson } from './api';

// แบนเนอร์/โฆษณา (shared/popupBanners.ts, backend/src/handlers/popup-banners.ts).

const SHOWN_KEY = 'krarok_popups';
const KEEP_SHOWN = 60;

export type ShownRecord = Record<string, { at: string; k: string } | undefined>;

/** What this device has shown: when each banner last opened and the random word its counts use. */
export function readShown(): ShownRecord {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SHOWN_KEY) || '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const shown: ShownRecord = {};
    for (const [id, value] of Object.entries(raw as Record<string, { at?: unknown; k?: unknown }>)) {
      if (value && typeof value.at === 'string' && typeof value.k === 'string' && /^[a-z0-9]{12,32}$/.test(value.k)) shown[id] = { at: value.at, k: value.k };
    }
    return shown;
  } catch { return {}; }
}

/** Keeps that a banner opened now; returns the device word for its counts. */
export function markShown(id: string): string {
  const shown = readShown();
  const k = shown[id]?.k ?? Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => (byte % 36).toString(36)).join('');
  shown[id] = { at: new Date().toISOString(), k };
  const kept = Object.entries(shown).sort((a, b) => (b[1]?.at ?? '').localeCompare(a[1]?.at ?? '')).slice(0, KEEP_SHOWN);
  try { window.localStorage.setItem(SHOWN_KEY, JSON.stringify(Object.fromEntries(kept))); } catch { /* private window: shown again next time */ }
  return k;
}

const post = <T>(body: unknown, account?: string) => apiJson<T>('/api/popup-banners', {
  method: 'POST', ...(account ? { headers: { 'X-Account-ID': account } } : {}), body: JSON.stringify(body),
});

export const popupBannersApi = {
  showing(place: 'app' | 'web', signal?: AbortSignal) {
    return apiJson<{ popups?: PopupNotice[] }>(`/api/popup-banners?place=${place}`, { signal });
  },
  /** A count only; a failure changes nothing on the page. */
  event(id: string, event: PopupEvent, device: string) {
    void post<{ ok: true }>({ action: 'event', id, event, device }).catch(() => {});
  },
  /** The New Year card, once an account whatever the device: true the first time it is asked. */
  firstCard: (account: string) => post<{ first?: boolean }>({ action: 'new-year-card' }, account),
  list(account: string, signal?: AbortSignal) {
    return apiJson<{ banners: AdminPopupBanner[] }>('/api/popup-banners?scope=admin', { signal, headers: { 'X-Account-ID': account } });
  },
  save: (account: string, input: Omit<PopupSaveInput, 'action'>) => post<{ ok: true; id: string }>({ action: 'save', ...input }, account),
  pause: (account: string, id: string, paused: boolean) => post<{ ok: true }>({ action: 'pause', id, paused }, account),
  remove: (account: string, id: string) => post<{ ok: true }>({ action: 'delete', id }, account),
};
