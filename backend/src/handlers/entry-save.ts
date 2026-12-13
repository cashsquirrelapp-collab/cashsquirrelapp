import { z } from 'zod';
import { withGuard, HttpError } from '../http/guard.js';
import { countCalls } from '../security/callCount.js';
import { saveHere, writeRoundToSheet, ROUND_SIZE, type EntryDone } from '../ai/entrySave.js';
import { saveAppRecords } from '../services/sheetWrite.js';
import { confirmProposal } from '../ai/service.js';
import { supabaseAssistantDb } from '../ai/supabaseDb.js';

// Pasted records saved as a run of their own (ai/entrySave.ts): only this Worker calls it, through its SELF binding, with
// the cron secret. Each record goes through the same confirm as its button, for this account only.
const bodySchema = z.object({
  userId: z.string().uuid(),
  channel: z.enum(['app', 'line']),
  ids: z.array(z.string().min(1).max(200)).min(1).max(ROUND_SIZE),
});

export default withGuard(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Invalid body');
  const { userId, channel, ids } = parsed.data;
  // Saved without a sheet write each, then their rows written in one go (entrySave.ts writeRoundToSheet).
  res.json(await countCalls(`entry-save ${ids.length}`, async () => {
    const round = await saveHere(ids, async id => (await confirmProposal(supabaseAssistantDb, userId, id, { channel, sheet: false })) as EntryDone);
    await writeRoundToSheet(userId, round.saved, { on: async () => Boolean(await supabaseAssistantDb.labOn?.(userId, 'sheetWrite')), write: saveAppRecords });
    return round;
  }));
});
