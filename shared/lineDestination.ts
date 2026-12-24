const APP_PATHS = new Set(['/', '/app', '/jobs', '/report', '/receivables', '/incomeExpense', '/vault', '/line-documents', '/wht50', '/calendar', '/invoice', '/assistant', '/plans', '/feedback', '/tax', '/settings']);
const DOCUMENT_TYPES = new Set(['quotation', 'invoice', 'receipt', 'taxInvoice']);

/** A destination is navigation only; it never grants access to the named document. */
export function safeLineDestination(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 1500 || !value.startsWith('/') || value.startsWith('//') || /[\\\p{Cc}\p{Cf}]/u.test(value)) return undefined;
  let url: URL;
  try { url = new URL(value, 'https://line-return.invalid'); } catch { return undefined; }
  if (url.origin !== 'https://line-return.invalid' || url.hash || !APP_PATHS.has(url.pathname)) return undefined;
  const query = new URLSearchParams();
  if (url.pathname === '/jobs' && url.searchParams.get('openAddJob') === '1') query.set('openAddJob', '1');
  // Which record to open (owner, 2026-12-03: a slip saved in LINE, แก้ไข pressed, and the page opened without it: "ไม่มีสลิป
  // ที่กูบันทึกไว้" — the id was dropped here, so the page showed the current month only). Navigation only: the page looks
  // for the id among the signed-in account's own records.
  const recordId = (name: string) => { const id = url.searchParams.get(name); return id && /^[A-Za-z0-9_.-]{1,128}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id) ? id : null; };
  if (url.pathname === '/jobs' && recordId('job')) query.set('job', recordId('job')!);
  // A job opened as a page on ตารางงาน, with its brief and files (owner, 2026-12-18), and which of its views.
  if (url.pathname === '/calendar' && recordId('job')) query.set('job', recordId('job')!);
  // And on one งานย่อย of it (owner, 2026-12-24: เปิดบอร์ด goes to the very piece just changed).
  if (url.pathname === '/calendar' && recordId('job') && recordId('part')) query.set('part', recordId('part')!);
  const view = url.searchParams.get('view');
  if (url.pathname === '/calendar' && view && ['calendar', 'board', 'table', 'timeline'].includes(view)) query.set('view', view);
  if (url.pathname === '/incomeExpense' && recordId('expense')) query.set('expense', recordId('expense')!);
  // ดูใบรับรองแทนใบเสร็จ on a saved expense's card (owner, 2026-12-06): the expense's substitute receipt opens.
  if (url.pathname === '/incomeExpense' && recordId('expense') && url.searchParams.get('receipt') === '1') query.set('receipt', '1');
  if (url.pathname === '/line-documents') {
    const file = url.searchParams.get('file');
    const kind = url.searchParams.get('kind');
    if (view === 'filed' || view === 'missing') query.set('view', view);
    if (file && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(file)) {
      query.set('file', file);
      if (kind && ['wht50', 'contract', 'expense', 'other'].includes(kind)) query.set('kind', kind);
    }
    // One job to attach to, from the 50 ทวิ card's แนบใบ 50 ทวิ (owner, 2026-11-04). Navigation only: the page finds the
    // job among the signed-in account's own jobs, or says it is not there.
    // `attach`, not `job`: ?job= anywhere opens that job on the งาน page (App.tsx).
    const attach = url.searchParams.get('attach');
    if (attach && /^[A-Za-z0-9_.-]{1,128}$/.test(attach) && !['__proto__', 'constructor', 'prototype'].includes(attach)) query.set('attach', attach);
  }
  // The calendar's view (the filing reminder opens ยื่นภาษี; the page shows it only to test accounts with it on).
  if (url.pathname === '/calendar') {
    const view = url.searchParams.get('view');
    if (view === 'calendar' || view === 'timeline' || view === 'tax') query.set('view', view);
  }
  if (url.pathname === '/invoice') {
    const type = url.searchParams.get('type');
    const id = url.searchParams.get('document');
    if (type !== null && !DOCUMENT_TYPES.has(type)) return undefined;
    if (id !== null && (!type || !id || id.length > 128 || /[\p{Cc}\p{Cf}]/u.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id))) return undefined;
    if (type) query.set('type', type);
    if (id) query.set('document', id);
    // From the LINE menu's ออกเอกสาร tile (owner, 2026-12-03): the page points at its ออกเอกสาร button for a moment.
    if (url.searchParams.get('hint') === 'new') query.set('hint', 'new');
  }
  // ทำต่อในแอป (backend/src/ai/lineContinue.ts): which LINE conversation to open; the server checks it is this account's own.
  if (url.pathname === '/assistant') {
    const id = url.searchParams.get('continue');
    if (id && /^[A-Za-z0-9_-]{22}$/.test(id)) query.set('continue', id);
    // From the LINE menu's ส่งสลิป tile (owner, 2026-12-03): the chat points at its attach button for several slips at once.
    if (url.searchParams.get('attach') === 'slips') query.set('attach', 'slips');
  }
  // The plans page from LINE's Plus / Pro card (services/lineUpgrade.ts): which plan to show first.
  if (url.pathname === '/plans') {
    const tier = url.searchParams.get('tier');
    if (tier === 'plus' || tier === 'pro') query.set('tier', tier);
  }
  query.set('from', 'line');
  return `${url.pathname}?${query}`;
}
