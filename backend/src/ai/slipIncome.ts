import { roundMoney } from '../../../shared/wht.js';
import { nameKey } from './slipFast.js';

// A slip of money that came IN (owner, 2026-12-08, then the same day the three cases: "มีโปรเจกต์ไหนบ้างที่บันทึกไว้ 1,000 บาท
// ก็จะล็อกโปรเจกต์นั้น แต่ถ้ามีโปรเจกต์ C ที่เป็น 1,000 บาทเหมือนกัน ... เอามาถามเราก่อน ... ถ้าไม่พบว่าเป็นของโปรเจกต์ไหนทั้งนั้น
// ก็ให้ถาม ... เป็นรายรับของอะไรครับ"). Which jobs still waiting for money it is, by code, never by a model: the amount left
// to receive, an installment not yet received, or the job's full value (a client who did not withhold).
// - one job to the baht: saved (`sureMatch`), whatever else is merely close;
// - several to the baht: which one, a tap each (`exactMatches`);
// - none to the baht: what the income is, asked; jobs that came close (a fee, a rounding; the payer's name or the slip's
//   note pointing at a job) are offered as taps beside it (`nearMatches`).

export interface IncomeJob {
  id: string; name?: string; client?: string; value?: number; pending?: number; received?: number; whtRate?: number;
  installments?: { label?: string; amount: number; status?: string }[] | null;
}
export interface IncomeSlip { amount: number; sender_name?: string; memo?: string }
export interface IncomeCandidate {
  jobId: string;
  /** How propose_record_payment records it: the rest in full, or one installment / part (`amount`). */
  mode: 'full' | 'partial';
  amount?: number;
  /** What the job expects from this payment. */
  expected: number;
  exact: boolean;
  named: boolean;
  score: number;
}

/** Close enough to offer when nothing matches to the baht: within 10%, within 30% when the payer is the job's client. */
export const NEAR_SHARE = 0.1;
export const NAMED_SHARE = 0.3;
/** At most this many jobs to tap: all that match to the baht (rarely more than two), a few that came close. */
export const MAX_EXACT = 5;
export const MAX_NEAR = 3;

const words = (text: string) => text.normalize('NFC').toLowerCase().split(/[\s,.;:()\-–—/#]+/).filter(word => word.length >= 3 && !/^\d+$/.test(word));

/** The payer is this job's client: the first word of the names agrees (titles and slip masks left out). */
export function sameParty(payer: string | undefined, client: string | undefined): boolean {
  const a = nameKey(payer);
  const b = nameKey(client);
  if (!a || !b) return false;
  return a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b));
}

/** The slip's note names the job (any word of three letters or more in common, either way round). */
export function noteNamesJob(memo: string | undefined, name: string | undefined): boolean {
  const note = (memo ?? '').trim();
  const job = (name ?? '').normalize('NFC').toLowerCase();
  if (!note || !job) return false;
  return words(note).some(word => job.includes(word)) || words(job).some(word => note.toLowerCase().includes(word));
}

export function slipJobCandidates(jobs: IncomeJob[], slip: IncomeSlip, limit = MAX_EXACT + MAX_NEAR): IncomeCandidate[] {
  const amount = roundMoney(slip.amount);
  if (!(amount > 0)) return [];
  const best = new Map<string, IncomeCandidate>();
  const offer = (candidate: IncomeCandidate) => {
    const kept = best.get(candidate.jobId);
    if (!kept || candidate.score < kept.score) best.set(candidate.jobId, candidate);
  };
  for (const job of jobs) {
    const named = sameParty(slip.sender_name, job.client);
    const noted = noteNamesJob(slip.memo, job.name);
    const lift = (named ? 6 : 0) + (noted ? 4 : 0);
    const consider = (expected: number, mode: 'full' | 'partial', part?: number) => {
      if (!(expected > 0)) return;
      const off = Math.abs(amount - expected);
      const share = off / expected;
      const exact = off <= 1;
      if (!exact && share > (named ? NAMED_SHARE : NEAR_SHARE)) return;
      offer({ jobId: job.id, mode, ...(part !== undefined ? { amount: part } : {}), expected: roundMoney(expected), exact, named, score: (exact ? 0 : 10 + share * 100) - lift });
    };
    const open = (job.installments ?? []).filter(row => row.status !== 'paid' && row.amount > 0);
    const left = roundMoney(Math.max(0, Number(job.pending) || 0));
    if (open.length) {
      for (const row of open) consider(row.amount, 'partial', roundMoney(row.amount));
      if (open.length > 1) consider(left, 'full');
      continue;
    }
    consider(left, 'full');
    // A client who paid the whole value without withholding: the job is still received in full.
    const value = roundMoney(Number(job.value) || 0);
    if ((Number(job.received) || 0) === 0 && (job.whtRate || 0) > 0 && value !== left) consider(value, 'full');
    // Part of it (a deposit), only when the payer or the note says which job: nothing received yet, clearly less than the rest.
    if ((named || noted) && (Number(job.received) || 0) === 0 && amount < left * (1 - NEAR_SHARE)) {
      offer({ jobId: job.id, mode: 'partial', amount, expected: amount, exact: false, named, score: 30 - lift });
    }
  }
  return [...best.values()].sort((x, y) => x.score - y.score).slice(0, limit);
}

/** The jobs that match the slip to the baht (ten satang or a baht off still counts), best first. */
export const exactMatches = (candidates: IncomeCandidate[]) => candidates.filter(candidate => candidate.exact).slice(0, MAX_EXACT);
/** One job to the baht: that is the job, saved like a clear slip. Two or more: asked which. */
export function sureMatch(candidates: IncomeCandidate[]): IncomeCandidate | null {
  const exact = exactMatches(candidates);
  return exact.length === 1 ? exact[0] : null;
}
/** Nothing to the baht: the jobs that came close, offered beside the question. */
export const nearMatches = (candidates: IncomeCandidate[]) => candidates.filter(candidate => !candidate.exact).slice(0, MAX_NEAR);
