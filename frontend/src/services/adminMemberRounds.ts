import type { MemberRound } from '../../../shared/memberRound';
import { apiJson } from './api';

export type RoundPlace = { no: number; email: string | null; paid_at: string; lucky: boolean };
export type RoundSnapshot = { round: MemberRound | null; places: { pro: RoundPlace[]; plus: RoundPlace[] } };
export type RoundInput = { name: string; startsAt: string; endsAt: string; lucky: number[] };

const checked = (result: RoundSnapshot) => {
  if (!result || !result.places || !Array.isArray(result.places.pro) || !Array.isArray(result.places.plus)) throw new Error('unreadable');
  return result;
};
export const adminMemberRoundsApi = {
  get(account: string, signal?: AbortSignal) {
    return apiJson<RoundSnapshot>('/api/admin-member-rounds', { signal, headers: { 'X-Account-ID': account } }).then(checked);
  },
  save(account: string, round: RoundInput | null) {
    return apiJson<RoundSnapshot>('/api/admin-member-rounds', { method: 'POST', body: JSON.stringify({ round }), headers: { 'X-Account-ID': account } }).then(checked);
  },
};
