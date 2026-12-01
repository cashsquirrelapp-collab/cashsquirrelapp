import React from 'react';

// Steps of ตั้งค่าให้ครบ that only this device can know about: records brought in (or none to bring), and an Excel
// workbook downloaded.
export type SetupFlag = 'records' | 'excel';
const key = (account: string, flag: SetupFlag) => `krarok.setup.${flag}.${account}`;
const listeners = new Set<() => void>();

export function markSetup(account: string, flag: SetupFlag): void {
  try { localStorage.setItem(key(account, flag), '1'); } catch { /* asked again next visit */ }
  listeners.forEach(listener => listener());
}

const read = (account: string, flag: SetupFlag) => { try { return localStorage.getItem(key(account, flag)) === '1'; } catch { return false; } };

export function useSetupFlag(account: string, flag: SetupFlag): boolean {
  return React.useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => read(account, flag), () => false);
}
