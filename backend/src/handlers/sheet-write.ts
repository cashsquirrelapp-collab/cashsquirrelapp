import { z } from 'zod';
import { withGuard, HttpError } from '../http/guard.js';
import { writeRecordToSheet } from '../services/sheetWrite.js';

// The sheet write after a save, as a run of its own (services/sheetWrite.ts, sheetWriteElsewhere): only this Worker calls
// it, through its SELF binding, with the cron secret. Owner, 2026-12-13: a save in LINE ran past Workers Free's 50 calls.
const bodySchema = z.object({
  userId: z.string().uuid(),
  proposalId: z.string().min(1).max(200),
  kind: z.enum(['job', 'expense']),
  record: z.record(z.string(), z.unknown()),
});

export default withGuard(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Invalid body');
  const { userId, proposalId, kind, record } = parsed.data;
  res.json({ result: await writeRecordToSheet(userId, proposalId, kind, record, new Date(), true) });
});
