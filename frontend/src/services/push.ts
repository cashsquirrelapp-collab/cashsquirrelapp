import React from 'react';
import { apiJson } from './api';

// Web notifications on this device (owner, 2026-12-02; backend/src/handlers/push.ts). The browser keeps the subscription;
// the server keeps where to send. A browser has one subscription, so it belongs to one account at a time: signing out
// turns it off.

/** ios-install: iPhone and iPad allow web notifications only from the home-screen app. in-app: LINE's or Facebook's own browser. */
export type PushSupport = 'ready' | 'ios-install' | 'in-app' | 'unsupported' | 'blocked';
export type PushStatus = 'loading' | 'off' | 'on' | Exclude<PushSupport, 'ready'>;

const OWNER_KEY = 'krarok.push.account';
// Names and amounts on this device's notifications: shown unless switched off here.
const DETAIL_KEY = 'krarok.push.counts-only';
const readDetail = () => { try { return localStorage.getItem(DETAIL_KEY) !== '1'; } catch { return true; } };
const keepDetail = (detail: boolean) => { try { if (detail) localStorage.removeItem(DETAIL_KEY); else localStorage.setItem(DETAIL_KEY, '1'); } catch { /* the server still keeps it */ } };
const readOwner = () => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } };
const keepOwner = (account: string | null) => { try { if (account) localStorage.setItem(OWNER_KEY, account); else localStorage.removeItem(OWNER_KEY); } catch { /* asked again next visit */ } };

export function pushSupport(): PushSupport {
  const agent = navigator.userAgent;
  if (/\bLine\/|FBAN|FBAV|Instagram/.test(agent)) return 'in-app';
  const apple = /iPad|iPhone|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (apple && !installed) return 'ios-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return Notification.permission === 'denied' ? 'blocked' : 'ready';
}

const post = (account: string, body: object) => apiJson('/api/push', { method: 'POST', headers: { 'X-Account-ID': account }, body: JSON.stringify(body) });
const within = <T,>(promise: Promise<T>, ms: number) => new Promise<T>((resolve, reject) => {
  const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
  promise.then(value => { window.clearTimeout(timer); resolve(value); }, error => { window.clearTimeout(timer); reject(error); });
});

async function subscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

const bytesOf = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=')), char => char.charCodeAt(0));
const sameKey = (have: ArrayBuffer | null | undefined, want: Uint8Array) => {
  if (!have) return true;
  const bytes = new Uint8Array(have);
  return bytes.length === want.length && bytes.every((byte, index) => byte === want[index]);
};

async function statusFor(account: string): Promise<PushStatus> {
  const support = pushSupport();
  if (support !== 'ready') return support;
  if (Notification.permission !== 'granted' || readOwner() !== account) return 'off';
  return (await subscription().catch(() => null)) ? 'on' : 'off';
}

/** Asks the browser, subscribes and tells the server. Must be called straight from a press (Safari). */
export async function enablePush(account: string): Promise<PushStatus> {
  const support = pushSupport();
  if (support !== 'ready') return support;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const { key } = await apiJson<{ key: string }>('/api/push', { headers: { 'X-Account-ID': account } });
  const wanted = bytesOf(key);
  await navigator.serviceWorker.register('/sw.js');
  const registration = await within(navigator.serviceWorker.ready, 10_000);
  let current = await registration.pushManager.getSubscription();
  // A subscription made with another key could never be sent to.
  if (current && !sameKey(current.options?.applicationServerKey, wanted)) { await current.unsubscribe(); current = null; }
  current ??= await within(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted }), 20_000);
  const json = current.toJSON();
  await post(account, { action: 'subscribe', detail: readDetail(), subscription: { endpoint: current.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } } });
  keepOwner(account);
  return 'on';
}

export async function disablePush(account: string): Promise<PushStatus> {
  const current = await subscription();
  if (current) {
    await post(account, { action: 'unsubscribe', endpoint: current.endpoint });
    await current.unsubscribe();
  }
  keepOwner(null);
  return 'off';
}

/** Whether this device's notifications name the client and the amount. */
export async function setPushDetail(account: string, detail: boolean): Promise<void> {
  const current = await subscription();
  if (current) await post(account, { action: 'detail', endpoint: current.endpoint, detail });
  keepDetail(detail);
}
export const pushDetail = readDetail;

export async function testPush(account: string): Promise<void> {
  const current = await subscription();
  if (current) await post(account, { action: 'test', endpoint: current.endpoint });
}

/** Signing out: this device stops getting this account's notifications. Never holds up the sign-out. */
export async function releasePush(account: string): Promise<void> {
  if (readOwner() !== account) return;
  await within(disablePush(account), 4000).catch(async () => { await (await subscription())?.unsubscribe().catch(() => undefined); keepOwner(null); });
}

const states = new Map<string, PushStatus>();
const listeners = new Set<() => void>();
const set = (account: string, status: PushStatus) => { states.set(account, status); listeners.forEach(listener => listener()); };
const watch = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** This device's notification state for the account, shared by the overview card and Settings. */
export function usePush(account: string) {
  const status = React.useSyncExternalStore(watch, () => states.get(account) ?? 'loading', () => 'loading' as PushStatus);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    // Read again each time a page asks: the browser's permission can change outside the app.
    void statusFor(account).then(next => set(account, next)).catch(() => set(account, 'unsupported'));
  }, [account]);
  const run = async (work: () => Promise<PushStatus>) => {
    setBusy(true); setError(null);
    try { set(account, await work()); return true; }
    // '' means the browser itself refused (no push service, a private window): the caller says it in its own words.
    catch (failure) { setError((failure as { status?: number }).status ? (failure as Error).message : ''); return false; }
    finally { setBusy(false); }
  };
  return { status, busy, error, enable: () => run(() => enablePush(account)), disable: () => run(() => disablePush(account)) };
}
