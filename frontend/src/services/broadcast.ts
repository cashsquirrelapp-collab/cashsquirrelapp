import type { ProblemDays, ProblemReport } from '../../../shared/assistantProblems';
import type { AdminBroadcastResponse, BroadcastNotice } from '../../../shared/broadcast';
import type { AdminActivitySummary } from '../../../shared/userActivity';
import type { SignupFeed } from '../../../shared/signupFeed';
import type { FunnelSpan, SignupFunnel } from '../../../shared/signupFunnel';
import type { LineActivitySummary } from '../../../shared/lineActivity';
import type { AnalyticsRange } from '../../../shared/adminAnalytics';
import { apiJson } from './api';

// The team's message to everyone and its answers (shared/broadcast.ts), and the admin page's ผู้ใช้งาน view
// (shared/userActivity.ts).
const post = <T>(account: string, body: unknown) => apiJson<T>('/api/broadcast', { method: 'POST', headers: { 'X-Account-ID': account }, body: JSON.stringify(body) });

export const broadcastApi = {
  current(account: string, signal?: AbortSignal) {
    return apiJson<{ broadcast: BroadcastNotice | null }>('/api/broadcast', { signal, headers: { 'X-Account-ID': account } });
  },
  seen: (account: string, id: string) => post<{ ok: true }>(account, { action: 'seen', id }),
  dismiss: (account: string, id: string) => post<{ ok: true }>(account, { action: 'dismiss', id }),
  answer: (account: string, id: string, reply: string, rating?: number) =>
    post<{ ok: true; threadId: string | null }>(account, { action: 'answer', id, reply, ...(rating ? { rating } : {}) }),
  results(account: string, signal?: AbortSignal) {
    return apiJson<AdminBroadcastResponse>('/api/broadcast?scope=admin', { signal, headers: { 'X-Account-ID': account } });
  },
  send: (account: string, body: string, askRating: boolean) => post<{ ok: true; id: string }>(account, { action: 'send', body, askRating }),
  end: (account: string, id: string) => post<{ ok: true }>(account, { action: 'end', id }),
};

/** ส่งทาง LINE (owner only, backend/src/handlers/line-broadcast.ts). */
export interface LineBroadcastRecord { id: string; body: string; at: string; recipients: number; delivered: number; picture?: boolean; pictures?: number;
  thumb?: string; scheduledFor?: string }
/** A post set for a time, waiting. */
export interface LineBroadcastScheduled { id: string; body: string; sendAt: string; pictures: number; thumb?: string }
export const lineBroadcastApi = {
  status(account: string, signal?: AbortSignal) {
    return apiJson<{ recipients: number; left?: number | null; history: LineBroadcastRecord[]; scheduled?: LineBroadcastScheduled[] }>('/api/line-broadcast', { signal, headers: { 'X-Account-ID': account } });
  },
  /** pictures: JPEGs of at most 1 MB as base64 (features/groups/broadcastPicture.ts), in order; thumb: the first one's small
   *  copy for the list. sendAt: an ISO time to send later; absent, now. */
  send: (account: string, body: string, expected: number, pictures: { image: string }[] = [], thumb?: string, sendAt?: string) =>
    apiJson<LineBroadcastRecord & { ok: true; scheduled?: boolean; sendAt?: string }>('/api/line-broadcast', {
      method: 'POST', headers: { 'X-Account-ID': account },
      body: JSON.stringify({ action: 'send', id: crypto.randomUUID(), body, expected, ...(pictures.length ? { images: pictures.map(picture => picture.image), ...(thumb ? { thumb } : {}) } : {}),
        ...(sendAt ? { sendAt } : {}) }),
    }),
  cancel: (account: string, id: string) => apiJson<{ ok: true }>('/api/line-broadcast', {
    method: 'POST', headers: { 'X-Account-ID': account }, body: JSON.stringify({ action: 'cancel', id }),
  }),
};

export const adminActivityApi = {
  /** The live sign-ups card: totals as on the landing, and the newest accounts (name and Public ID only). */
  signups(account: string, signal?: AbortSignal) {
    return apiJson<SignupFeed>('/api/admin-activity?signups=1', { signal, headers: { 'X-Account-ID': account } });
  },
  summary(account: string, range: AnalyticsRange, signal?: AbortSignal) {
    return apiJson<AdminActivitySummary>(`/api/admin-activity?range=${range}`, { signal, headers: { 'X-Account-ID': account } });
  },
  /** ผู้ใช้ LINE: who uses กระรอก in LINE, how much and what they send (counts only, never the words). */
  line(account: string, range: AnalyticsRange, signal?: AbortSignal) {
    return apiJson<LineActivitySummary>(`/api/admin-activity?line=1&range=${range}`, { signal, headers: { 'X-Account-ID': account } });
  },
  /** ผู้ใช้ใหม่ไปถึงขั้นไหน, the owner only: how many sign-ups reached each step (counts only, shared/signupFunnel.ts). */
  funnel(account: string, span: FunnelSpan, signal?: AbortSignal) {
    return apiJson<SignupFunnel>(`/api/admin-activity?funnel=1&span=${span}`, { signal, headers: { 'X-Account-ID': account } });
  },
  /** ปัญหาเลขา, the owner only: what went wrong in people's messages to เลขา, words masked (shared/assistantProblems.ts). */
  problems(account: string, days: ProblemDays, signal?: AbortSignal) {
    return apiJson<ProblemReport>(`/api/admin-activity?problems=1&days=${days}`, { signal, headers: { 'X-Account-ID': account } });
  },
};
