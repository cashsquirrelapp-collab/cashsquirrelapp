// What the sign-up link from LINE carries along: a use picked on an older greeting card, and the record tried in the chat, kept as the first one.

export type QuickUse = 'personal' | 'business' | 'company';
export interface QuickKeep { kind: 'expense' | 'income'; name: string; amount: number }

/** The tried record from the sign-up link (made by the server, services/lineTry.ts), for showing only. */
export function readKeep(value: string | null | undefined): QuickKeep | null {
  if (!value || value.length > 600) return null;
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4)), char => char.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as { k?: unknown; n?: unknown; a?: unknown };
    if ((raw.k !== 'e' && raw.k !== 'i') || typeof raw.n !== 'string' || typeof raw.a !== 'number' || !(raw.a > 0)) return null;
    return { kind: raw.k === 'i' ? 'income' : 'expense', name: raw.n.slice(0, 60), amount: raw.a };
  } catch { return null; }
}

export const keepBaht = (amount: number) => `฿${amount.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;
