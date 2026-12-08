import { roundMoney } from '../../../shared/wht.js';
import { nameKey } from './slipFast.js';

// A slip of money that came IN (owner, 2026-12-08: "ลูกค้าโอนตังมาให้แล้วลูกค้าก็ส่งสลิปมาให้แล้ว ... เลขากระรอกก็จะ ... หายอดที่
// ใกล้เคียงหรือโปรเจกต์ที่ใกล้เคียงยอดนั้นเพื่อที่จะบันทึกงานให้เราอัตโนมัติ ... บันทึกให้เลยถ้าส่งสลิปไปแล้ว หรือหายอดที่ใกล้เคียงกัน
// แล้วก็เอามาให้จิ้มมาให้เลือก"). Which jobs still waiting for money it may be, by code, never by a model: the amount left to
// receive, an installment not yet received, or the job's full value (a client who did not withhold); a slip a little off
// (a fee, a rounding) still counts; the payer's name matching the job's client and the slip's note matching the job's name
// lift a job up. One job that matches to the baht and nothing else close: saved like a clear expense slip. Otherwise up
// to three to pick from.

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

/** Close enough to offer: within 10% (or ฿1), within 30% when the payer is the job's client. */
export const NEAR_SHARE = 0.1;
export const NAMED_SHARE = 0.3;
export const MAX_CHOICES = 3;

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

export function slipJobCandidates(jobs: IncomeJob[], slip: IncomeSlip, limit = MAX_CHOICES): IncomeCandidate[] {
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

/** One job to the baht, and no other job close: sure enough to save as a clear slip is saved. */
export function sureMatch(candidates: IncomeCandidate[]): IncomeCandidate | null {
  const exact = candidates.filter(candidate => candidate.exact);
  return exact.length === 1 && candidates.length === 1 ? exact[0] : null;
}
