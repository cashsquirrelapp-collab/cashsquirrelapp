import React from 'react';

// เพิ่ม Krarok ไปหน้าจอโฮม (owner, 2027-01-02: "ให้น้อยขั้นตอนที่สุด"). Android and computers with Chrome hand the page an
// install prompt: one press opens it. iPhone and iPad have none, so a small guide points at the share button; inside LINE,
// TikTok or Instagram the page has to be opened in the real browser first. This module is loaded with the app, before the
// browser's event can arrive.

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

/** installed: nothing to do. prompt: one press. ios: the guide with the arrow. in-line / in-app: another app's own browser. menu: the browser's menu. */
export type InstallWay = 'installed' | 'prompt' | 'ios' | 'in-line' | 'in-app' | 'menu' | 'none';
export interface InstallDevice { agent: string; apple: boolean; tablet: boolean; standalone: boolean; prompt: boolean }

export function installWay({ agent, apple, standalone, prompt }: InstallDevice): InstallWay {
  if (standalone) return 'installed';
  if (/\bLine\//.test(agent)) return 'in-line';
  if (/FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Barcelona/i.test(agent)) return 'in-app';
  if (prompt) return 'prompt';
  if (apple) return 'ios';
  return /Android/.test(agent) ? 'menu' : 'none';
}
/** Where the share button is: under the thumb in Safari on an iPhone, behind ⋯ since Safari 26, top right on iPad and in Chrome. */
export function shareSpot({ agent, tablet }: Pick<InstallDevice, 'agent' | 'tablet'>): 'bottom' | 'bottom-more' | 'top' {
  if (tablet || /CriOS|EdgiOS|FxiOS/.test(agent)) return 'top';
  return Number(/Version\/(\d+)/.exec(agent)?.[1] ?? 0) >= 26 ? 'bottom-more' : 'bottom';
}

let waiting: InstallPrompt | null = null;
let installed = false;
let guide = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(listener => listener());
const watch = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); waiting = event as InstallPrompt; changed(); });
  window.addEventListener('appinstalled', () => { waiting = null; installed = true; guide = false; changed(); });
}

export function installDevice(): InstallDevice {
  const agent = navigator.userAgent;
  const ipad = /iPad/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = installed || Boolean(window.matchMedia?.('(display-mode: standalone)').matches) || (navigator as { standalone?: boolean }).standalone === true;
  return { agent, apple: ipad || /iPhone|iPod/.test(agent), tablet: ipad, standalone, prompt: waiting !== null };
}
const wayNow = () => installWay(installDevice());

/** Straight from a press: the browser's own install window when there is one, else the guide. */
export async function addToHomeScreen(): Promise<void> {
  const prompt = waiting;
  if (wayNow() !== 'prompt' || !prompt) { guide = true; changed(); return; }
  // A prompt can be shown once; the browser sends a new one if it was dismissed.
  waiting = null;
  try { await prompt.prompt(); if ((await prompt.userChoice).outcome === 'accepted') installed = true; }
  catch { guide = true; }
  changed();
}
export const closeInstallGuide = () => { guide = false; changed(); };
export const useInstallGuide = () => React.useSyncExternalStore(watch, () => guide, () => false);
/** How this device adds Krarok; 'none' and 'installed' show no button. */
export const useInstallWay = (): InstallWay => React.useSyncExternalStore(watch, wayNow, () => 'none');

/** This page, opened by the phone's own browser with the guide already up. */
export function outsideLink(way: InstallWay, agent = navigator.userAgent, origin = window.location.origin): string | null {
  const page = new URL('/', origin);
  page.searchParams.set('install', '1');
  if (way === 'in-line') { page.searchParams.set('openExternalBrowser', '1'); return page.href; }
  // Android hands a page to Chrome by an intent; an iPhone has no such link, so the guide says which button to press.
  return /Android/.test(agent) ? `intent://${page.host}${page.pathname}${page.search}#Intent;scheme=https;package=com.android.chrome;end` : null;
}
