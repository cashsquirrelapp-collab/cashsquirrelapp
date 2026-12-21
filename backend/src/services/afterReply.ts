import { AsyncLocalStorage } from 'node:async_hooks';

// Work that may wait until LINE's answer has gone out (owner, 2026-12-17: "บันทึกงานในไลน์ไปมันไม่ขึ้น … แล้วมันขึ้นช้ามาก").
// A job or an expense typed in LINE is saved at once; its row in the person's sheet is written right after the reply, so the
// reply is never slower and the sheet no longer waits for the app to be opened. Only inside a scope the LINE webhook opens;
// elsewhere nothing is queued (the LINE form writes its own row, handlers/liff-submit.ts).

type Task = () => Promise<unknown>;
const queue = new AsyncLocalStorage<Task[]>();

/** Runs `work` with a queue for after the reply; the queued tasks are in `tasks` once it ends. */
export function withAfterReply<T>(tasks: Task[], work: () => Promise<T>): Promise<T> {
  return queue.run(tasks, work);
}

/** Queues a task for after the reply. False when no reply is being prepared (the caller then does nothing extra). `first`:
 *  ahead of what is queued already (the chat's history, which the next message reads, before a sheet's row). */
export function afterReply(task: Task, options: { first?: boolean } = {}): boolean {
  const tasks = queue.getStore();
  if (!tasks) return false;
  if (options.first) tasks.unshift(task);
  else tasks.push(task);
  return true;
}

/** Runs the queued tasks one after another; a failure never stops the rest or reaches the person. */
export async function runAfterReply(tasks: Task[]): Promise<void> {
  for (const task of tasks.splice(0)) {
    try { await task(); } catch { console.error('after-reply: a task failed'); }
  }
}

/** The row of a record just saved from LINE, written into the account's connected sheet and linked back to the record
 *  (services/sheetLinkSave.ts), the same as a record saved from the LINE form. Only when บันทึกลงชีตของคุณ is on. */
export async function writeSavedRecordToSheet(userId: string, kind: 'job' | 'expense', record: Record<string, unknown>) {
  const [{ loadLabs }, { labState }, { isOwnerUserId }, { saveAppRecord }] = await Promise.all([
    import('../repositories/labs.js'), import('../../../shared/labs.js'), import('../repositories/roles.js'), import('./sheetWrite.js')]);
  const [labs, owner] = await Promise.all([loadLabs(userId), isOwnerUserId(userId)]);
  if (!labState(labs, owner).on.includes('sheetWrite')) return null;
  const result = await saveAppRecord(userId, { kind, record });
  if (result?.status === 'written' && typeof record.id === 'string') {
    const { linkSavedRows } = await import('./sheetLinkSave.js');
    await linkSavedRows(userId, kind, [{ id: record.id, row: result.row }], { fileId: result.fileId, tab: result.tab, gid: result.gid });
  }
  if (result?.status === 'failed') console.error('after-reply: the saved record was not written to the sheet');
  return result;
}
