import { PLAN_LIMITS, type PlanTier } from '../../../shared/plans.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { patchPrivate } from '../repositories/accounts.js';
import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, lineCard } from './lineCards.js';
import { buildLineConnectSheet } from './lineSheetCards.js';

// เริ่มใช้งาน 4 ขั้น (owner, 2026-12-04: "ตัดออกเลย ย้ายไปการ์ด 4 ขั้น ใช้แบบสั้น"): the card a new LINE account gets
// after the one-screen sign-up (and after linking with a code), sent again whenever a step is done. Where old records are
// kept is no longer a sign-up question nobody acts on: step 2 offers to bring them in, and every answer leads somewhere
// (Excel → send the file or import it; Google Sheets → connect for Plus and Pro, the free way for Free; none → next).
// Steps 3 and 4 are read from the account's own records, so they tick themselves.

export type StartStepId = 'linked' | 'old' | 'record' | 'slip';
export type OldPlace = 'excel' | 'sheets' | 'none';
export const START_POSTBACK = /^start:old:(excel|sheets|none)$/;
export const START_COMMAND = /^(เริ่มใช้งาน|ขั้นเริ่มใช้งาน|เริ่มใช้งาน 4 ขั้น)$/;

export interface StartState { old: OldPlace | null; records: number; slips: number; firstShown?: boolean }
export interface StartStep { id: StartStepId; title: string; detail: string; done: boolean }

export function startSteps(state: StartState): StartStep[] {
  return [
    { id: 'linked', title: 'เชื่อมบัญชี', detail: 'LINE นี้ใช้บัญชีเดียวกับแอปแล้ว', done: true },
    { id: 'old', title: 'ย้ายข้อมูลเก่ามาไว้ที่นี่', detail: state.old === 'none' ? 'เริ่มใหม่ ไม่มีข้อมูลเก่า' : state.old ? 'บอกเลขาแล้ว' : 'อยู่โปรแกรมไหนก็ได้ Export ออกมาเป็นไฟล์แล้วย้ายมาได้', done: state.old !== null },
    { id: 'record', title: 'ลองบันทึกรายการแรก', detail: 'กดบันทึกในเมนู หรือพิมพ์ เช่น ค่ากาแฟ 60', done: state.records > 0 },
    { id: 'slip', title: 'ลองส่งสลิป', detail: 'ส่งได้ครั้งละหลายใบ เลขาอ่านยอดให้', done: state.slips > 0 },
  ];
}

const liffLink = (liffId: string | undefined, query: string) => (liffId ? `https://liff.line.me/${liffId}?${query}` : undefined);
const appPath = (liffId: string | undefined, path: string) => liffLink(liffId, `openPath=${encodeURIComponent(path)}`);

function stepRow(step: StartStep, index: number, next: boolean) {
  const mark = step.done
    ? { type: 'box', layout: 'vertical', width: '24px', height: '24px', cornerRadius: '12px', backgroundColor: C.positive, justifyContent: 'center', flex: 0,
      contents: [{ type: 'text', text: '✓', size: 'xs', weight: 'bold', color: C.white, align: 'center' }] }
    : { type: 'box', layout: 'vertical', width: '24px', height: '24px', cornerRadius: '12px', borderWidth: '1.5px', borderColor: next ? C.accent : C.border, justifyContent: 'center', flex: 0,
      contents: [{ type: 'text', text: String(index + 1), size: 'xs', weight: 'bold', color: next ? C.accent : C.muted, align: 'center' }] };
  return { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'lg', contents: [
    mark,
    { type: 'box', layout: 'vertical', flex: 1, contents: [
      { type: 'text', text: step.title, size: 'sm', weight: 'bold', color: step.done ? C.muted : C.text, wrap: true, ...(step.done ? { decoration: 'line-through' } : {}) },
      { type: 'text', text: step.detail, size: 'xs', color: C.muted, wrap: true },
    ] },
  ] };
}

const primary = (label: string, action: Record<string, unknown>) => ({ type: 'button', style: 'primary', height: 'sm', color: C.accent, action: { label, ...action } });
const secondary = (label: string, action: Record<string, unknown>) => ({ type: 'button', style: 'secondary', height: 'sm', color: C.subtle, action: { label, ...action } });

function nextButtons(step: StartStep | undefined, liffId: string | undefined): unknown[] {
  if (!step) {
    const app = appPath(liffId, '/app');
    return app ? [secondary('เปิดแอป', { type: 'uri', uri: app })] : [];
  }
  if (step.id === 'old') return [
    primary('มีไฟล์ข้อมูลเดิม', { type: 'postback', data: 'start:old:excel', displayText: 'ย้ายข้อมูลจากไฟล์เดิม' }),
    primary('มีใน Google Sheets', { type: 'postback', data: 'start:old:sheets', displayText: 'ย้ายข้อมูลจาก Google Sheets' }),
    secondary('ไม่มี เริ่มใหม่', { type: 'postback', data: 'start:old:none', displayText: 'ไม่มีข้อมูลเก่า เริ่มใหม่' }),
  ];
  if (step.id === 'record') {
    const form = liffLink(liffId, 'form=job');
    return form ? [primary('บันทึกรายการแรก', { type: 'uri', uri: form })] : [];
  }
  if (step.id === 'slip') {
    const chat = appPath(liffId, '/assistant?attach=slips');
    return chat ? [primary('เลือกรูปสลิป', { type: 'uri', uri: chat })] : [];
  }
  return [];
}

/** The card itself: every step with a tick or its number, a bar, and the next step's buttons. */
export function buildStartSteps(state: StartState, liffId: string | undefined = process.env.LIFF_ID): LineMessage {
  const steps = startSteps(state);
  const done = steps.filter(step => step.done).length;
  const next = steps.find(step => !step.done);
  const all = done === steps.length;
  const card = lineCard({
    title: all ? 'พร้อมใช้งานครบแล้ว' : 'เริ่มใช้งาน 4 ขั้น', subtitle: all ? 'ครบทุกขั้นแล้วครับ' : `ทำแล้ว ${done} จาก ${steps.length} ขั้น`,
    character: 'guide', compact: true,
    altText: all ? 'เริ่มใช้งานครบ 4 ขั้นแล้ว' : `เริ่มใช้งาน ทำแล้ว ${done} จาก ${steps.length} ขั้น ขั้นต่อไป: ${next?.title}`,
    body: [
      { type: 'box', layout: 'horizontal', height: '6px', cornerRadius: '3px', backgroundColor: C.subtle, contents: [
        { type: 'box', layout: 'vertical', width: `${Math.round((done / steps.length) * 100)}%`, height: '6px', cornerRadius: '3px', backgroundColor: C.accent, contents: [] },
      ] },
      ...steps.map((step, index) => stepRow(step, index, step === next)),
    ],
  }) as Extract<LineMessage, { type: 'flex' }> & { contents: Record<string, unknown> };
  const buttons = nextButtons(next, liffId);
  if (buttons.length) card.contents.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: buttons };
  return card;
}

// Any program's records come in once exported (owner, 2026-12-04: "จะเป็นไฟล์แบบไหนก็ได้สามารถนำเข้ามาได้ถ้า Export ออกมา").
const EXCEL_TEXT = 'ข้อมูลเดิมอยู่โปรแกรมไหนก็ได้ครับ Export ออกมาเป็นไฟล์ แล้วส่งมาในแชทนี้ เลขาอ่านแล้วเตรียมรายการให้ ถ้ารายการเยอะ นำเข้าทีเดียวได้ที่ เมนู งาน › นำเข้าจาก Excel';
const SHEETS_FREE_TEXT = 'การเชื่อม Google Sheets ให้อัปเดตเองใช้ได้ในแพ็กเกจ Plus และ Pro ตอนนี้ย้ายข้อมูลเก่ามาได้ฟรีครับ ในชีตกด ไฟล์ › ดาวน์โหลด แล้วส่งไฟล์มาในแชทนี้ หรือนำเข้าที่ เมนู งาน › นำเข้าจาก Excel';

/** What a step-2 answer leads to, before the card again. */
export function oldAnswer(place: OldPlace, tier: PlanTier, connectSheet: () => LineMessage): LineMessage[] {
  if (place === 'excel') return [{ type: 'text', text: EXCEL_TEXT }];
  if (place === 'sheets') return PLAN_LIMITS[tier].sheets ? [connectSheet()] : [{ type: 'text', text: SHEETS_FREE_TEXT }];
  return [{ type: 'text', text: 'ได้ครับ เริ่มใหม่กันเลย ลองบันทึกรายการแรกได้ที่ขั้นถัดไป' }];
}

export interface StartDeps {
  userOf(lineUserId: string): Promise<string | null>;
  state(userId: string): Promise<StartState>;
  saveOld(userId: string, place: OldPlace): Promise<void>;
  markFirstShown(userId: string): Promise<void>;
  tier(userId: string): Promise<PlanTier>;
  connectSheet(): LineMessage;
}

/** The card for a linked account, or null (not linked, or a failed read: the caller carries on as before). */
export async function startStepsFor(lineUserId: string, deps: StartDeps = startDeps): Promise<LineMessage | null> {
  try {
    const userId = await deps.userOf(lineUserId);
    if (!userId) return null;
    const current = await deps.state(userId);
    // A card that already shows step 3 ticked: the after-first-record card is not needed any more.
    if (current.records > 0 && !current.firstShown) await deps.markFirstShown(userId).catch(() => undefined);
    return buildStartSteps(current);
  } catch {
    console.error('line-start-steps: card not built');
    return null;
  }
}

/**
 * After a record is saved in LINE (the form, a typed record, a slip): the card again, once, the first time the account
 * has a record, so step 3 shows its tick. Later saves send nothing. Never fails the answer it follows.
 */
export async function startStepsAfterFirst(lineUserId: string, deps: StartDeps = startDeps): Promise<LineMessage | null> {
  try {
    const userId = await deps.userOf(lineUserId);
    if (!userId) return null;
    const current = await deps.state(userId);
    if (current.firstShown || current.records === 0) return null;
    await deps.markFirstShown(userId);
    return buildStartSteps(current);
  } catch {
    console.error('line-start-steps: nothing sent after the first record');
    return null;
  }
}

/** A tap on step 2's buttons: kept, answered, and the card again with the step ticked. Null when it is not one of them. */
export async function handleStartTap(lineUserId: string, data: string, deps: StartDeps = startDeps): Promise<LineMessage[] | null> {
  const tap = START_POSTBACK.exec(data);
  if (!tap) return null;
  const userId = await deps.userOf(lineUserId);
  if (!userId) return null;
  const place = tap[1] as OldPlace;
  await deps.saveOld(userId, place);
  const [tier, state] = await Promise.all([deps.tier(userId).catch(() => 'free' as PlanTier), deps.state(userId)]);
  return [...oldAnswer(place, tier, deps.connectSheet), buildStartSteps({ ...state, old: place })];
}

// ---- The database side (no SQL: the account's private state and its own records, as everywhere else) ----

async function userOf(lineUserId: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_line_links').select('user_id').eq('line_user_id', lineUserId).maybeSingle();
  if (error) throw error;
  return (data as { user_id?: string } | null)?.user_id ?? null;
}

const filled = (value: unknown) => (Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== '');

async function state(userId: string): Promise<StartState> {
  const db = getSupabaseAdmin();
  const [privateRow, jobs, expenses] = await Promise.all([
    db.from('cashflow_private_state').select('start:data->lineStart').eq('user_id', userId).maybeSingle(),
    db.from('cashflow_jobs').select('id,refs:data->slipRefs,account:data->account').eq('user_id', userId).limit(1000),
    db.from('cashflow_expenses').select('id,ref:data->slipRef,account:data->account').eq('user_id', userId).limit(1000),
  ]);
  for (const result of [privateRow, jobs, expenses]) if (result.error) throw result.error;
  const start = (privateRow.data as { start?: { old?: unknown; firstShown?: unknown } } | null)?.start;
  const old = start && ['excel', 'sheets', 'none'].includes(String(start.old)) ? start.old as OldPlace : null;
  const jobRows = (jobs.data ?? []) as { refs?: unknown; account?: unknown }[];
  const expenseRows = (expenses.data ?? []) as { ref?: unknown; account?: unknown }[];
  const slips = jobRows.filter(row => filled(row.refs) || filled(row.account)).length + expenseRows.filter(row => filled(row.ref) || filled(row.account)).length;
  return { old, records: jobRows.length + expenseRows.length, slips, firstShown: start?.firstShown === true };
}

async function startOf(userId: string): Promise<Record<string, unknown>> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('start:data->lineStart').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const start = (data as { start?: unknown } | null)?.start;
  return start && typeof start === 'object' && !Array.isArray(start) ? start as Record<string, unknown> : {};
}

const startDeps: StartDeps = {
  userOf,
  state,
  // lineStart is one object in the private state: read it first so a save keeps the other field.
  saveOld: async (userId, place) => patchPrivate(userId, { lineStart: { ...(await startOf(userId)), old: place, at: new Date().toISOString() } }),
  markFirstShown: async userId => patchPrivate(userId, { lineStart: { ...(await startOf(userId)), firstShown: true } }),
  tier: async userId => (await import('./lineAssistant.js')).linePlanTier(userId),
  connectSheet: () => buildLineConnectSheet(process.env.LIFF_ID),
};
