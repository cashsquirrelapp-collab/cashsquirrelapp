import { useSyncExternalStore } from 'react';
import type { MascotOutfitName } from './MascotOutfit';

// What เลขากระรอก wears follows the account's plan (owner, 2026-12-05): Pro in its suit, Plus in its white shirt, Free
// the plain squirrel. App.tsx sets it from the plan; every assistant squirrel (any Mascot with gear) reads it, so no
// screen has to pass it on. Landing and sign-in pages, with no account, see the plain squirrel.
let current: MascotOutfitName | null = null;
const listeners = new Set<() => void>();

export function setAssistantOutfit(next: MascotOutfitName | null) {
  if (next === current) return;
  current = next;
  listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useAssistantOutfit = () => useSyncExternalStore(subscribe, () => current, () => null);
