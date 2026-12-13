import { z } from 'zod';
import { withGuard, HttpError } from '../http/guard.js';
import { countCalls } from '../security/callCount.js';
import { saveHere } from '../ai/entrySave.js';
import { confirmProposal } from '../ai/service.js';
import { supabaseAssistantDb } from '../ai/supabaseDb.js';

// Pasted records saved as a run of their own (ai/entrySave.ts): only this Worker calls it, through its SELF binding, with
// the cron secret. Each record goes through the same confirm as its button, for this account only.
const bodySchema = z.object({
  userId: z.string().uuid(),
  channel: z.enum(['app', 'line']),
  ids: z.array(z.string().min(1).max(200)).min(1).max(40),
});

export default withGuard(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized');
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Invalid body');
  const { userId, channel, ids } = parsed.data;
  res.json(await countCalls(`entry-save ${ids.length}`, () => saveHere(ids, id => confirmProposal(supabaseAssistantDb, userId, id, { channel }))));
});
