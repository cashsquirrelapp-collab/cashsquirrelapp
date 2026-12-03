// "ถามเลขาเรื่องนี้" on the tax page (owner, 2026-12-03: "อยากให้มีเอเจนต์ AI ที่สามารถคุยเรื่องภาษีได้ด้วย"): a typed question
// is handed to เลขา's chat as a draft, never sent by itself, so nothing costs anything until the person presses send. Kept
// for this tab (it survives the page load a new build may do on the way), taken once by the chat, for the same account,
// within two minutes. The ready answers under each step never come here: they are shown on the page at no cost.

const KEY = 'krarok.taxAsk';
const EVENT = 'krarok:tax-ask';
const FRESH = 2 * 60_000;
type Pending = { account: string; text: string; at: number };
let memory: Pending | null = null;

export function requestTaxAsk(account: string, text: string): void {
  memory = { account, text, at: Date.now() };
  try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* the in-memory copy still works on this page */ }
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function takeTaxAsk(account: string | undefined, now = Date.now()): string | null {
  if (!account) return null;
  let pending = memory;
  try { const kept = sessionStorage.getItem(KEY); if (kept) pending = JSON.parse(kept) as Pending; } catch { /* use the in-memory copy */ }
  if (!pending || pending.account !== account || now - pending.at > FRESH || typeof pending.text !== 'string') return null;
  memory = null;
  try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
  return pending.text;
}

export function onTaxAsk(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
