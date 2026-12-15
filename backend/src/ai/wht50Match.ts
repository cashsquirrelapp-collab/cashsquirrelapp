import { jobWhtAmount, roundMoney, whtAmountFor } from '../../../shared/wht.js';
import { receivedPaymentDateOf, wht50Files, type WhtTrackingJob } from '../../../shared/vaultStatus.js';
import type { VaultFile } from '../../../shared/vault.js';
import { sameParty } from './slipIncome.js';

// A ใบ 50 ทวิ sent in LINE finds its job by code, never by a model (owner, 2026-12-15: "แนบไปปุ๊บก็จะถามว่าโปรเจกต์ไหน ...
// ถ้าไม่รู้ หรือจะหาจับคู่กับราคาที่มันใกล้เคียงกัน ... ถ้ามีอันไหนที่ใกล้เคียงกันแค่อันเดียวก็จับคู่เลย หรือถ้ามี 2 อันก็จะเอามาถามว่า
// อันไหน"). The certificate's amount paid (before tax) against each job that has withholding on it:
// - one job fits: kept with that job at once;
// - several fit: which one, a tap each;
// - none fits: which job it is, asked, with the jobs still waiting for a certificate to tap.
// Several that fit are narrowed first by what else the certificate says: a job with no certificate yet, the payer being
// the job's client, the month the money came in.

/** What the short read copies from a certificate (slipFast.ts). */
export interface CertRead { payer: string; paid: number | null; tax: number | null; date: string | null }
export type CertJob = WhtTrackingJob & { name?: string; client?: string };
export type CertMatch =
  /** `near`: the amount is close, not to the baht (said, so it is checked). */
  | { how: 'sure'; job: CertJob; near: boolean }
  /** `several`: more than one job fits; `has`: the one that fits already holds a certificate; `none`: nothing fits. */
  | { how: 'ask'; jobs: CertJob[]; reason: 'several' | 'has' | 'none' };

/** Close enough when nothing fits to the baht: within 10%, within 30% when the payer is the job's client (as for slips). */
export const CERT_NEAR = 0.1;
export const CERT_NAMED = 0.3;
/** At most this many jobs on the card to tap. */
export const CERT_MAX = 5;

interface Fit { job: CertJob; exact: boolean; named: boolean; month: boolean; has: boolean; off: number }

/** How far the certificate is from this job: null when it is not close at all. */
function fitOf(cert: CertRead, job: CertJob): { exact: boolean; off: number } | null {
  const named = sameParty(cert.payer, job.client);
  const rate = job.whtRate || 0;
  // What a certificate for this job would show as paid: the whole value, or one installment of it.
  const parts = [job.value || 0, ...(job.installments ?? []).map(row => row.amount)].filter(amount => amount > 0);
  let best: { exact: boolean; off: number } | null = null;
  const take = (exact: boolean, off: number) => { if (!best || (exact && !best.exact) || (exact === best.exact && off < best.off)) best = { exact, off }; };
  for (const part of parts) {
    const tax = part === (job.value || 0) ? jobWhtAmount(job) : whtAmountFor(part, rate);
    if (cert.paid !== null) {
      const off = Math.abs(roundMoney(cert.paid) - part);
      const share = off / part;
      // To the baht on the amount paid; or the tax to the baht with the amount close (a value saved with VAT in it).
      if (off <= 1 || (cert.tax !== null && Math.abs(cert.tax - tax) <= 1 && share <= CERT_NEAR)) take(true, share);
      else if (share <= (named ? CERT_NAMED : CERT_NEAR)) take(false, share);
    } else if (cert.tax !== null && tax > 0) {
      const off = Math.abs(cert.tax - tax);
      const share = off / tax;
      if (off <= 1) take(true, share);
      else if (share <= (named ? CERT_NAMED : CERT_NEAR)) take(false, share);
    }
  }
  return best;
}

/** One of several that fit, by what else the certificate says; null when it still cannot be told. */
function narrow(fits: Fit[]): Fit[] {
  let pool = fits;
  for (const keep of [(fit: Fit) => !fit.has, (fit: Fit) => fit.named, (fit: Fit) => fit.month]) {
    const kept = pool.filter(keep);
    if (kept.length === 1) return kept;
    if (kept.length) pool = kept;
  }
  return pool;
}

const order = (fits: Fit[]) => [...fits].sort((a, b) => Number(b.named) - Number(a.named) || Number(b.month) - Number(a.month) || a.off - b.off);

/** `jobs` as the account keeps them (the newest last); `files`: its vault, to know which jobs hold a certificate already. */
export function matchCert(cert: CertRead, jobs: CertJob[], files: VaultFile[] = []): CertMatch {
  const month = cert.date?.slice(0, 7) ?? '';
  const withTax = jobs.filter(job => job.id && jobWhtAmount(job) > 0);
  const has = (job: CertJob) => wht50Files(job, files).length > 0;
  const fits: Fit[] = withTax.flatMap(job => {
    const fit = fitOf(cert, job);
    return fit ? [{ job, ...fit, named: sameParty(cert.payer, job.client), month: Boolean(month) && receivedPaymentDateOf(job)?.slice(0, 7) === month, has: has(job) }] : [];
  });
  for (const exact of [true, false]) {
    const pool = fits.filter(fit => fit.exact === exact);
    if (!pool.length) continue;
    const left = narrow(pool);
    if (left.length === 1) {
      // The only one that fits holds a certificate already and was paid in another month: asked, not stacked on it.
      if (left[0].has && month && !left[0].month) return { how: 'ask', jobs: [left[0].job], reason: 'has' };
      return { how: 'sure', job: left[0].job, near: !exact };
    }
    return { how: 'ask', jobs: order(left).slice(0, CERT_MAX).map(fit => fit.job), reason: 'several' };
  }
  // Nothing fits: the jobs still without a certificate (the payer's own first, the newest first), then any other job.
  const newest = [...jobs].filter(job => job.id).reverse();
  const waiting = newest.filter(job => jobWhtAmount(job) > 0 && !has(job));
  const named = (job: CertJob) => sameParty(cert.payer, job.client);
  const listed = [...waiting.filter(named), ...waiting.filter(job => !named(job)), ...newest.filter(job => !waiting.includes(job) && named(job)),
    ...newest.filter(job => !waiting.includes(job) && !named(job))];
  return { how: 'ask', jobs: listed.slice(0, CERT_MAX), reason: 'none' };
}
