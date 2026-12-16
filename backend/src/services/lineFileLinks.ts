import { getSupabaseAdmin } from '../config/supabase.js';
import { afterReply } from './afterReply.js';
import { patchPrivate } from '../repositories/accounts.js';
import { deleteVaultFile } from './vault.js';
import type { AssistantCard } from '../ai/types.js';
import { LINE_PENDING } from '../../../shared/vault.js';

// A picture or PDF sent in LINE that เลขากระรอก read (owner, 2026-11-06: "ในไลน์สามารถทำให้อ่านไฟล์ PDF อ่านรูปภาพได้ไหม
// แล้วก็แกะออกมาเพื่อบันทึกรายจ่ายหรือรายรับ ... เหมือนแบบในเลขากระรอกเลยในแอป"). The file is kept in คลังเอกสาร at once; the
// cards เลขา prepared from it remember it, and the first one confirmed gets the file attached to its record. Kept under
// lineFileProposals in cashflow_private_state (a table only server code reads); a card finds its file for a day. A link
// older than that is kept until the morning clean-up (cleanStaleLineFiles, owner, 2026-12-05 "ข.ลบ"): a picture whose
// cards were never confirmed nor cancelled leaves คลังเอกสาร after a day, unless it was attached to something.

type Links = Record<string, { fileId: string; at: string }>;
const KEY = 'lineFileProposals';
const DAY_MS = 86_400_000;
const PROPOSAL_ID = /^p_[0-9a-f-]{36}$/;
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function readLinks(userId: string): Promise<Links> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('links:data->lineFileProposals').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const raw = (data as { links?: unknown } | null)?.links;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Links : {};
}

const wellFormed = (id: string, link: Links[string] | undefined) => PROPOSAL_ID.test(id) && Boolean(link) && typeof link!.fileId === 'string'
  && FILE_ID.test(link!.fileId) && typeof link!.at === 'string' && Number.isFinite(Date.parse(link!.at));
/** Only well-formed links younger than a day. */
function fresh(links: Links, now: number): Links {
  return Object.fromEntries(Object.entries(links).filter(([id, link]) => wellFormed(id, link) && now - Date.parse(link.at) < DAY_MS));
}
/** Well-formed links a day old or more: their cards no longer find them, the clean-up still does. */
function stale(links: Links, now: number): Links {
  return Object.fromEntries(Object.entries(links).filter(([id, link]) => wellFormed(id, link) && now - Date.parse(link.at) >= DAY_MS));
}
const KEEP_STALE = 40;
const newest = (links: Links, count: number) => Object.fromEntries(Object.entries(links).sort((a, b) => Date.parse(b[1].at) - Date.parse(a[1].at)).slice(0, count));

/** The cards เลขา prepared from this file remember it. */
export async function rememberFileProposals(userId: string, fileId: string, proposalIds: string[], now = new Date()): Promise<void> {
  await rememberFileLinks(userId, proposalIds.map(proposalId => ({ proposalId, fileId })), now);
}

/** Each card remembers its own file (several pictures sent at once: one picture per card), in one write. */
export async function rememberFileLinks(userId: string, pairs: { proposalId: string; fileId: string }[], now = new Date()): Promise<void> {
  const valid = pairs.filter(pair => PROPOSAL_ID.test(pair.proposalId) && FILE_ID.test(pair.fileId));
  if (!valid.length) return;
  const raw = await readLinks(userId);
  const links = fresh(raw, now.getTime());
  for (const pair of valid) links[pair.proposalId] = { fileId: pair.fileId, at: now.toISOString() };
  await patchPrivate(userId, { [KEY]: { ...newest(stale(raw, now.getTime()), KEEP_STALE), ...newest(links, 20) } });
}

/** The file a confirmed card came from, taken off every card of that file so it is attached once. */
export async function takeFileForProposal(userId: string, proposalId: string, now = new Date()): Promise<string | null> {
  return (await takeFilesForProposals(userId, [proposalId], now)).get(proposalId) ?? null;
}

/** The files of several confirmed cards (บันทึกทั้งหมด), taken in one read and one write. */
export async function takeFilesForProposals(userId: string, proposalIds: string[], now = new Date()): Promise<Map<string, string>> {
  const ids = proposalIds.filter(id => PROPOSAL_ID.test(id));
  const taken = new Map<string, string>();
  if (!ids.length) return taken;
  const raw = await readLinks(userId);
  const links = fresh(raw, now.getTime());
  for (const id of ids) if (links[id]?.fileId) taken.set(id, links[id].fileId);
  if (!taken.size) return taken;
  const files = new Set(taken.values());
  // Every link of a taken file goes, the old ones too: that file belongs to a record now.
  await patchPrivate(userId, { [KEY]: Object.fromEntries(Object.entries(raw).filter(([, link]) => !files.has(link?.fileId))) });
  return taken;
}

/**
 * Cards cancelled (owner, 2026-12-05: "ถ้ากูลบออก รูปภาพก็ต้องออกด้วย"): the picture they were prepared from leaves
 * คลังเอกสาร too, once no other card still waits for it and it was never attached to a record (still "other", no link).
 * Returns how many files were removed.
 */
export async function dropFilesOfCancelled(userId: string, proposalIds: string[], remove: (userId: string, fileId: string) => Promise<boolean> = removeUnattachedFile): Promise<number> {
  const ids = new Set(proposalIds.filter(id => PROPOSAL_ID.test(id)));
  if (!ids.size) return 0;
  const links = await readLinks(userId);
  const files = new Set(Object.entries(links).filter(([id]) => ids.has(id)).map(([, link]) => link?.fileId).filter((id): id is string => typeof id === 'string' && FILE_ID.test(id)));
  if (!files.size) return 0;
  // A held file's own clean-up link (p_<file id>) is no card: it goes with the cancelled cards and never keeps the file.
  const left = Object.fromEntries(Object.entries(links).filter(([id, link]) => !ids.has(id) && !(id === `p_${link?.fileId}` && files.has(link?.fileId))));
  await patchPrivate(userId, { [KEY]: left });
  const stillWaiting = new Set(Object.values(left).map(link => link?.fileId));
  let removed = 0;
  for (const fileId of files) {
    if (stillWaiting.has(fileId)) continue;
    try { if (await remove(userId, fileId)) removed += 1; }
    catch { console.error('line-files: a cancelled card\'s file was not removed'); }
  }
  return removed;
}

/**
 * The morning clean-up (owner, 2026-12-05, "ข.ลบ"): a picture sent in LINE whose cards waited a day without ยืนยัน or
 * ยกเลิก leaves คลังเอกสาร, unless it was attached to a record (no longer "other", or linked). Keeps to a budget of outgoing
 * requests (Workers Free allows 50 an invocation); what is left waits for the next morning.
 */
export async function cleanStaleLineFiles(options: { now?: Date; budget?: number; remove?: (userId: string, fileId: string) => Promise<boolean>;
  rows?: () => Promise<{ user_id: string; links: unknown }[]>; patch?: typeof patchPrivate } = {}): Promise<{ users: number; removed: number; left: number }> {
  const now = (options.now ?? new Date()).getTime();
  let budget = (options.budget ?? 44) - 1;
  const rows = await (options.rows ?? readAllLinkRows)();
  let users = 0, removed = 0, left = 0;
  for (const row of rows) {
    const raw = row.links && typeof row.links === 'object' && !Array.isArray(row.links) ? row.links as Links : {};
    const old = stale(raw, now);
    if (!Object.keys(old).length) continue;
    const waiting = new Set(Object.values(fresh(raw, now)).map(link => link.fileId));
    const files = [...new Set(Object.values(old).map(link => link.fileId))].filter(fileId => !waiting.has(fileId));
    if (budget < 5) { left += files.length; continue; }
    const done = new Set<string>();
    for (const fileId of files) {
      if (budget < 5) { left += 1; continue; }
      budget -= 4;
      try { if (await (options.remove ?? removeUnattachedFile)(row.user_id, fileId)) removed += 1; done.add(fileId); }
      catch { console.error('line-files: an old picture was not removed'); }
    }
    // The links of files handled (removed, or attached so kept) go; a waiting card's file is left to its card.
    const keep = Object.fromEntries(Object.entries(raw).filter(([id, link]) => !(id in old && (done.has(link.fileId) || waiting.has(link.fileId)))));
    budget -= 1;
    try { await (options.patch ?? patchPrivate)(row.user_id, { [KEY]: keep }); users += 1; }
    catch { console.error('line-files: links not tidied'); }
  }
  return { users, removed, left };
}

async function readAllLinkRows(): Promise<{ user_id: string; links: unknown }[]> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('user_id, links:data->lineFileProposals').not('data->lineFileProposals', 'is', null).limit(500);
  if (error) throw error;
  return (data ?? []) as { user_id: string; links: unknown }[];
}

async function removeUnattachedFile(userId: string, fileId: string): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files').select('kind, job_id').eq('id', fileId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const row = data as { kind?: string; job_id?: string | null } | null;
  // Only a file still held (never agreed to, never attached): one the person kept or attached stays (owner, 2026-12-06).
  if (!row || row.job_id !== LINE_PENDING) return false;
  await deleteVaultFile({ kind: 'user', id: userId }, fileId);
  return true;
}

const EXPENSE_KINDS = new Set(['add_expense', 'edit_expense']);
const JOB_KINDS = new Set(['add_job', 'edit_job', 'record_payment']);

/** Attaches the file to the record the confirmed card saved (a bill or slip to its expense, anything else to its job).
 *  Returns the record's name, or null when this kind of card has no record to attach to. */
export async function attachFileToRecord(userId: string, fileId: string, done: { kind: string; jobId?: string; recordId?: string }): Promise<string | null> {
  return (await attachFilesToRecords(userId, [{ fileId, done }]))[0] ?? null;
}

/** Several files, each to its record (บันทึกทั้งหมด): the records' names in one read a table, then one write a file, so
 *  five pictures stay well inside the server's limit on calls per message. Returns each record's name, or null. */
export async function attachFilesToRecords(userId: string, items: { fileId: string; done: { kind: string; jobId?: string; recordId?: string } }[]): Promise<(string | null)[]> {
  const targets = items.map(({ fileId, done }) => {
    const expense = EXPENSE_KINDS.has(done.kind);
    const id = expense ? done.recordId : JOB_KINDS.has(done.kind) ? done.jobId : undefined;
    return id && FILE_ID.test(fileId) ? { fileId, id, expense } : null;
  });
  const names = new Map<string, { name: string | null; client: string | null }>();
  for (const expense of [true, false]) {
    const ids = [...new Set(targets.flatMap(target => (target && target.expense === expense ? [target.id] : [])))];
    if (!ids.length) continue;
    const { data } = await getSupabaseAdmin().from(expense ? 'cashflow_expenses' : 'cashflow_jobs').select('id, data').eq('user_id', userId).in('id', ids);
    for (const row of (data ?? []) as { id: string; data?: { name?: unknown; client?: unknown } }[]) {
      const name = typeof row.data?.name === 'string' && row.data.name.trim() ? row.data.name.trim().slice(0, 200) : null;
      const client = typeof row.data?.client === 'string' && row.data.client.trim() ? row.data.client.trim().slice(0, 200) : null;
      names.set(`${expense}:${row.id}`, { name, client });
    }
  }
  const out: (string | null)[] = [];
  const certJobs = new Set<string>();
  for (const target of targets) {
    if (!target) { out.push(null); continue; }
    const record = names.get(`${target.expense}:${target.id}`) ?? { name: null, client: null };
    // The account's own file only (the same columns updateVaultFile writes); one that fails leaves the others attached.
    const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files')
      // A job's file keeps the kind it was held as: "other", or ใบ 50 ทวิ when the read said so (lineCerts.ts markHeldCert).
      .update({ ...(target.expense ? { kind: 'expense' } : {}), job_id: target.id, job_name: record.name, client: record.client })
      .eq('id', target.fileId).eq('user_id', userId).select('id, kind');
    if (error || !(data as unknown[] | null)?.length) { console.error('line-assistant: a file was not attached'); out.push(null); continue; }
    if (!target.expense && (data as { kind?: string }[])[0]?.kind === 'wht50') certJobs.add(target.id);
    out.push(record.name ?? 'รายการนี้');
  }
  // A ใบ 50 ทวิ now with its job: the job's sheet row says ได้แล้ว, after LINE's answer (after the row itself is written).
  if (certJobs.size) afterReply(async () => (await import('./sheetWrite.js')).syncSheetDocsIfOn(userId, [...certJobs]));
  return out;
}

/** One file onto the record a slip was just saved as, in one call: the record's name is already known from the save, so
 *  nothing is read first (owner, 2026-12-03: "ต้องแนบสลิปอัตโนมัติ"; the two-call way ran out of the server's call limit). */
export async function attachFileToSaved(userId: string, fileId: string, done: { kind: string; jobId?: string; recordId?: string; name?: string; client?: string }): Promise<boolean> {
  const expense = EXPENSE_KINDS.has(done.kind);
  const id = expense ? done.recordId : JOB_KINDS.has(done.kind) ? done.jobId : undefined;
  if (!id || !FILE_ID.test(fileId)) return false;
  const { data, error } = await getSupabaseAdmin().from('cashflow_vault_files')
    .update({ kind: expense ? 'expense' : 'other', job_id: id, job_name: done.name?.slice(0, 200) ?? null, client: done.client?.slice(0, 200) ?? null })
    .eq('id', fileId).eq('user_id', userId).select('id');
  return !error && Boolean((data as unknown[] | null)?.length);
}

const EXPENSE_CARD = /รายจ่าย/;
/** The rows of a card that name its record (an expense's รายการ, a job's งาน). */
const NAME_LABELS = new Set(['รายการ', 'งาน', 'ชื่องาน']);
const plain = (value: string) => value.toLowerCase().replace(/[\s"'“”‘’()[\]{}.,:;!?\-–—_/\\]+/g, '');

/**
 * Which picture goes with which card, from the attach_file cards เลขา gave with them (each names its picture and the
 * record it belongs to, as in the app's chat). A bill or slip of money paid out goes with an expense card, a slip of
 * money received with a job's card, matched by the record's name (the same name, else one inside the other); two
 * cards of one name take their pictures in order. A picture no attach card names, or a ใบ 50 ทวิ or contract, is left
 * in คลังเอกสาร as it is: never a guess.
 */
export function linkCardsToFiles(cards: AssistantCard[], files: { name: string; fileId: string }[]): { proposalId: string; fileId: string }[] {
  const confirms = cards.filter((card): card is Extract<AssistantCard, { kind: 'confirm' }> => card.kind === 'confirm');
  const fileIds = new Map(files.map(file => [file.name, file.fileId]));
  const taken = new Set<string>();
  const used = new Set<string>();
  const pairs: { proposalId: string; fileId: string }[] = [];
  for (const attach of cards) {
    if (attach.kind !== 'attach' || (attach.fileKind !== 'expense' && attach.fileKind !== 'other')) continue;
    const fileId = fileIds.get(attach.fileName);
    const name = plain(attach.fileKind === 'expense' ? attach.expenseName ?? '' : attach.jobName ?? '');
    if (!fileId || used.has(fileId) || name.length < 2) continue;
    const score = (card: Extract<AssistantCard, { kind: 'confirm' }>) => {
      if (taken.has(card.id) || EXPENSE_CARD.test(card.title) !== (attach.fileKind === 'expense')) return 0;
      const values = card.changes.filter(change => NAME_LABELS.has(change.label)).map(change => plain(change.value)).filter(value => value.length >= 2);
      return values.includes(name) ? 2 : values.some(value => value.includes(name) || name.includes(value)) ? 1 : 0;
    };
    const best = confirms.reduce<{ card?: Extract<AssistantCard, { kind: 'confirm' }>; score: number }>((top, card) => {
      const points = score(card);
      return points > top.score ? { card, score: points } : top;
    }, { score: 0 });
    if (!best.card) continue;
    taken.add(best.card.id);
    used.add(fileId);
    pairs.push({ proposalId: best.card.id, fileId });
  }
  return pairs;
}

// Several pictures sent at once (owner, 2026-11-06: "ส่งหลายรูปพร้อมกันให้รวมเป็นการ์ดเดียวได้ไหม", then "การ์ดเดียว +
// บันทึกทั้งหมด"). LINE marks them as one imageSet; each arrives as its own event, so each picture is noted under its own
// key (two at once never overwrite each other) and the event that finds the set complete reads them together. The cards
// เลขา prepared from them are kept as one group for บันทึกทั้งหมด, ดูทีละใบ and ยกเลิกทั้งหมด. Ten minutes for a set, a day
// for a group.

export type ImagePart = { messageId: string; fileId?: string; fileName?: string; failed?: boolean; at: string };
const PART_PREFIX = 'lineImagePart:';
const GROUP_PREFIX = 'lineCardGroup:';
const PART_TTL_MS = 10 * 60_000;
export const GROUP_ID = /^g[A-Za-z0-9]{6,40}$/;

/** The group id for a LINE imageSet id, or null when it is not one. */
export const groupIdFor = (imageSetId: unknown) => {
  const id = typeof imageSetId === 'string' ? `g${imageSetId.replace(/[^A-Za-z0-9]/g, '').slice(0, 40)}` : '';
  return GROUP_ID.test(id) ? id : null;
};

async function privateData(userId: string): Promise<Record<string, unknown>> {
  const { data, error } = await getSupabaseAdmin().from('cashflow_private_state').select('data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const value = (data as { data?: unknown } | null)?.data;
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Notes one picture of a set; returns every picture of the set noted so far (by its index), and drops stale ones. */
export async function noteImagePart(userId: string, groupId: string, index: number, part: ImagePart, now = new Date()): Promise<Map<number, ImagePart>> {
  await patchPrivate(userId, { [`${PART_PREFIX}${groupId}:${index}`]: part });
  const data = await privateData(userId);
  const parts = new Map<number, ImagePart>();
  const stale: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (!key.startsWith(PART_PREFIX)) continue;
    const entry = value as ImagePart | null;
    const fresh = entry && typeof entry.at === 'string' && now.getTime() - Date.parse(entry.at) < PART_TTL_MS;
    if (!fresh) { stale.push(key); continue; }
    const [, set, at] = key.slice(PART_PREFIX.length).match(/^([^:]+):(\d{1,2})$/) ?? [];
    if (set === groupId) parts.set(Number(at), entry);
  }
  if (stale.length) await patchPrivate(userId, {}, stale);
  return parts;
}

/** Forgets the pictures of a set once it has been read. */
export async function dropImageParts(userId: string, groupId: string, indexes: number[]): Promise<void> {
  await patchPrivate(userId, {}, indexes.map(index => `${PART_PREFIX}${groupId}:${index}`));
}

/** `kinds`: each card's kind of record when the group came from a paste of many records (ยืนยันรายรับ / รายจ่าย / งาน). */
export type CardGroup = { cards: unknown[]; files: number; at: string; kinds?: Record<string, string> };

export async function saveCardGroup(userId: string, groupId: string, group: Omit<CardGroup, 'at'>, now = new Date()): Promise<void> {
  if (!GROUP_ID.test(groupId)) return;
  await patchPrivate(userId, { [`${GROUP_PREFIX}${groupId}`]: { ...group, at: now.toISOString() } });
}

/** A group still in time, from the account's notif_settings (the private state comes with it). */
export function cardGroupOf(notifSettings: unknown, groupId: string, now = new Date()): CardGroup | null {
  if (!GROUP_ID.test(groupId)) return null;
  const group = (notifSettings as Record<string, unknown> | undefined)?.[`${GROUP_PREFIX}${groupId}`] as CardGroup | undefined;
  if (!group || !Array.isArray(group.cards) || typeof group.at !== 'string' || now.getTime() - Date.parse(group.at) >= DAY_MS) return null;
  return group;
}

export async function dropCardGroup(userId: string, groupId: string): Promise<void> {
  if (GROUP_ID.test(groupId)) await patchPrivate(userId, {}, [`${GROUP_PREFIX}${groupId}`]);
}
