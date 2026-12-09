import { tr, trServer } from '../i18n/tr';

let currentAccount: string | undefined;
let expired: (() => void) | undefined;
export function setCurrentAccount(id?: string) { currentAccount=id; }
export function getCurrentAccount() { return currentAccount; }
export function onSessionExpired(callback: () => void) { expired=callback; }
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const requestedAccount=currentAccount;
  const headers = new Headers(init.headers); headers.set('X-CSRF-Protection','1');
  if(currentAccount && !headers.has('X-Account-ID')) headers.set('X-Account-ID',currentAccount);
  // JSON for string bodies; raw uploads (Blob/File) keep their own type.
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type','application/json');
  // เลขากระรอก takes up to 5 files, 8 MB together, in one message (2026-10-31); everything else stays within 4 MB.
  if(typeof init.body==='string' && new Blob([init.body]).size>(path==='/api/assistant'?12:4)*1024*1024)throw Object.assign(new Error(tr("ข้อมูลมีขนาดใหญ่เกินไป กรุณาลดขนาดรูปหรือไฟล์แนบ")),{status:413});
  const response=await fetch(path, { ...init, headers, credentials: 'same-origin', cache:'no-store' });
  // An optional background check (the team's message to everyone, 2026-11-03; the consent record, 2026-11-05) never ends the session by itself.
  if(response.status===401 && path!=='/api/auth' && !path.startsWith('/api/broadcast') && !path.startsWith('/api/consent') && !path.startsWith('/api/ads-event') && !path.startsWith('/api/signup-source') && requestedAccount===currentAccount)expired?.();
  return response;
}
export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  let result:any;try{result=await response.json();}catch{throw Object.assign(new Error(response.status===413?tr("ข้อมูลมีขนาดใหญ่เกินไป กรุณาลดรูปหรือไฟล์แนบ"):tr("บริการไม่พร้อมใช้งาน กรุณาลองใหม่")),{status:response.status});}
  // Server messages are Thai; tr() shows the known ones in English (anything else passes through).
  if (!response.ok) throw Object.assign(new Error(typeof result.error === 'string' && result.error ? trServer(result.error) : 'Request failed'), {
    status: response.status,
    code: typeof result.code === 'string' ? result.code : undefined,
    retryAfter: Number(response.headers.get('Retry-After')) || undefined,
  });
  return result;
}
