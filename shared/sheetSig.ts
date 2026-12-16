import type { Expense, Job } from './types.js';
import { roundMoney } from './wht.js';

// The short fingerprints a record's sheetLink keeps (frontend/src/features/labs/sheetSync.ts decides from them which side
// changed). Shared since 2026-12-16, when the server began linking the records it writes into the sheet itself.

/** FNV-1a, base 36. */
export const hashOf = (text: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(36);
};

export const fingerprint = (record: object, fields: string[]) => hashOf(JSON.stringify(fields.map(field => {
  const value = (record as Record<string, unknown>)[field];
  return typeof value === 'number' ? roundMoney(value) : typeof value === 'string' ? value.trim() : value ?? '';
})));

/** What the app writes over a row (App.tsx writeToSheet, sendRecordsToSheet): every column a sheet may keep. */
export const JOB_SHEET_FIELDS: (keyof Job)[] = ['name', 'client', 'type', 'value', 'whtRate', 'whtAmount', 'received', 'pending', 'status', 'paymentStatus', 'postDate', 'payDate', 'dueDate', 'creditTerm', 'note', 'installments', 'depositAmount', 'depositDate'];
export const EXPENSE_SHEET_FIELDS: (keyof Expense)[] = ['name', 'amount', 'category', 'date', 'note'];

/**
 * The record as it was written over its row, kept on the link as `wrote` (owner, 2026-11-24: "แก้ไขในเว็บหรือชีต … ลิ้งกัน
 * โดยไม่เด้งกลับ"). A write used to leave the link with no fingerprint at all, so if the record changed again before a
 * reading found app and sheet agreeing (in LINE, by เลขา, on another device), that reading took the sheet's older values
 * back. Now: the app changed since the write → its values go to the row again; unchanged → the sheet's are taken.
 */
export function writtenSig(kind: 'job' | 'expense', record: object): string {
  return fingerprint(record, (kind === 'job' ? JOB_SHEET_FIELDS : EXPENSE_SHEET_FIELDS) as string[]);
}
