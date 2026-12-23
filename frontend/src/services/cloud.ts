import { apiJson } from "./api";
import { privateCache } from "./privateCache";
import {
  diffSnapshot,
  commitChanges,
  type Baseline,
  fieldTables,
} from "../../../shared/changes";
import { notificationPreferences } from "../../../shared/validation";
import {
  assertFinanceWorkspace,
  financeHeaders,
  workspaceEpoch,
} from "./financeWorkspace";
import { tr } from '../i18n/tr';
/** A Free account's new documents this month (null for Pro and trial accounts). */
export interface DocumentQuota { used: number; limit: number; month: string }
const baselines = new Map<string, Baseline>();
const queues = new Map<string, Promise<unknown>>();
const reads = new Map<string, number>();
// Saves asked for, and saves still on their way, per account: a refresh never lands over either.
const saveCalls = new Map<string, number>();
const saving = new Map<string, number>();
function activeAccount(userId: string) {
  assertFinanceWorkspace(userId);
}
// What was chosen stays chosen across a reload (owner, 2026-12-23, of a board cover picked and the page reloaded: "กูเลือกอันนั้นแล้ว
// มึงจะเปลี่ยนทำไม"). The app saves 1.5 s after the last change and once more as the page goes away, but the browser dropped that last
// request with the page, so a choice made just before a reload never reached the server and the older one came back. A save now goes
// out as a request the browser finishes without the page (fetch keepalive). Browsers allow 64 KB for all such requests in flight
// together and refuse the one that goes over, so only an ordinary save (a choice, a job, a few records; saves go one at a time)
// is sent this way, with room left for anything else; a larger one goes out as before.
const KEEPALIVE_MAX = 32_000;
// And the page that comes back reads after that save has landed: the time it went out stays in this tab until it is answered.
const SAVE_OUT = 'krarok_save_out';
const SAVE_SETTLE_MS = 1500;
function saveOut(on: boolean) {
  try { if (on) sessionStorage.setItem(SAVE_OUT, String(Date.now())); else sessionStorage.removeItem(SAVE_OUT); } catch { /* no storage: nothing to wait for */ }
}
async function saveBeforeReloadLanded() {
  let out = 0;
  try { out = Number(sessionStorage.getItem(SAVE_OUT)) || 0; sessionStorage.removeItem(SAVE_OUT); } catch { return; }
  const wait = out + SAVE_SETTLE_MS - Date.now();
  if (out && wait > 0 && wait <= SAVE_SETTLE_MS) await new Promise(done => setTimeout(done, wait));
}
export async function readCloud(userId: string) {
  const epoch = workspaceEpoch();
  activeAccount(userId);
  const request = (reads.get(userId) || 0) + 1;
  reads.set(userId, request);
  await saveBeforeReloadLanded();
  const result = await apiJson<any>("/api/data?includeInvoices=0", {
    headers: financeHeaders(userId),
  });
  assertFinanceWorkspace(userId, epoch);
  if (reads.get(userId) !== request)
    throw Object.assign(new Error(tr("ข้อมูลถูกโหลดใหม่แล้ว")), { status: 409 });
  baselines.set(userId, baselineOf(result));
  return result;
}
/** What the server holds, with each record's version, as the next save compares against it. */
function baselineOf(result: any): Baseline {
  const baseline: Baseline = {};
  for (const [field, table] of Object.entries(fieldTables))
    baseline[table] = Object.fromEntries(
      (result.snapshot[field] || []).map((row: any) => [
        row.id,
        { data: row, version: result.versions[table][row.id] },
      ]),
    );
  baseline.cashflow_documents = {};
  for (const [id, version] of Object.entries(
    result.versions.cashflow_documents,
  ))
    baseline.cashflow_documents[id] = {
      data:
        id === "notif_settings"
          ? notificationPreferences.parse(result.snapshot[id])
          : result.snapshot[id],
      version: version as number,
    };
  return baseline;
}
const sameVersions = (a: Baseline, b: Baseline) => {
  const tables = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const table of tables) {
    const left = a[table as keyof Baseline] || {}, right = b[table as keyof Baseline] || {};
    const ids = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const id of ids) if (left[id]?.version !== right[id]?.version) return false;
  }
  return true;
};
/** The app's own records as a save sends them (the notification settings keep their own rules and are left out). */
export type CloudState = { jobs: unknown[]; expenses: unknown[]; goals: unknown[]; settings: unknown; statuses: unknown; job_types: unknown };
/**
 * The account's data as it is now on the server, when another device changed it (owner, 2026-11-16: "กูลบในคอมไปแล้ว
 * ใน iPad ไม่หาย ... ให้มันขึ้นแบบเรียลไทม์"). 'same' when nothing changed; 'busy' when this device has something of its own
 * not yet saved or on its way: its own save goes first and the caller tries again shortly. `current` reads this device's
 * records at the moment, so an edit made while the request was out is never overwritten.
 */
export async function refreshCloud(userId: string, current: () => CloudState): Promise<{ result: any } | 'busy' | 'same'> {
  const epoch = workspaceEpoch();
  const baseline = baselines.get(userId);
  if (!baseline) return 'busy';
  const calls = saveCalls.get(userId) || 0;
  const quiet = () => baselines.get(userId) === baseline && (saveCalls.get(userId) || 0) === calls && !(saving.get(userId) || 0)
    && !diffSnapshot(baseline, current() as unknown as Record<string, any>).length;
  if (!quiet()) return 'busy';
  const result = await apiJson<any>("/api/data?includeInvoices=0", { headers: financeHeaders(userId) });
  assertFinanceWorkspace(userId, epoch);
  if (!quiet()) return 'busy';
  const next = keepDocumentBaseline(baseline, baselineOf(result));
  if (sameVersions(baseline, next)) return 'same';
  baselines.set(userId, next);
  reads.set(userId, (reads.get(userId) || 0) + 1);
  return { result };
}
/**
 * The light read (includeInvoices=0) carries no documents and no issuer profile, so what readInvoices recorded for them
 * stays. Without this every refresh dropped them (2026-11-22: saving the business profile or a document failed with
 * บันทึกไม่สำเร็จ, the server seeing an existing record sent as new).
 */
export function keepDocumentBaseline(previous: Baseline, next: Baseline): Baseline {
  if (previous.cashflow_invoices) next.cashflow_invoices = previous.cashflow_invoices;
  const issuer = previous.cashflow_documents?.issuer_profile;
  if (issuer && !next.cashflow_documents?.issuer_profile) (next.cashflow_documents ??= {}).issuer_profile = issuer;
  return next;
}
/** A record as the server last confirmed it to this device (undefined when it is not there yet). */
export function savedRecord(userId: string, table: string, id: string): unknown {
  return baselines.get(userId)?.[table as keyof Baseline]?.[id]?.data;
}
export function clearCloud(userId?: string) {
  if (userId) baselines.delete(userId);
  else baselines.clear();
}
export function saveCloud(
  userId: string,
  payload: Record<string, any>,
  notificationMode: "replace" | "patch" | "autosave" = "replace",
) {
  const epoch = workspaceEpoch();
  const generation = baselines.get(userId);
  const immutable = structuredClone(payload);
  const previous = queues.get(userId) || Promise.resolve();
  saveCalls.set(userId, (saveCalls.get(userId) || 0) + 1);
  saving.set(userId, (saving.get(userId) || 0) + 1);
  const save = previous
    .catch(() => {})
    .then(async () => {
      assertFinanceWorkspace(userId, epoch);
      const baseline = baselines.get(userId);
      if (!baseline) throw new Error(tr("กรุณารอให้ข้อมูลโหลดเสร็จก่อนบันทึก"));
      if (baseline !== generation)
        throw Object.assign(
          new Error(tr("ข้อมูลถูกโหลดใหม่ กรุณาตรวจสอบก่อนบันทึก")),
          { status: 409 },
        );
      if (immutable.notif_settings) {
        const prefs = notificationPreferences.parse(immutable.notif_settings);
        const existing =
          baseline.cashflow_documents?.notif_settings?.data || {};
        if (notificationMode === "patch")
          immutable.notif_settings = { ...existing, ...prefs };
        else if (notificationMode === "autosave") {
          const { dailyDigestEnabled, monthlyReportEnabled, wht50ReminderEnabled, deliveryReminderEnabled, deliveryReminderTime, ...rest } = prefs;
          immutable.notif_settings = { ...existing, ...rest };
        } else immutable.notif_settings = prefs;
      }
      const changes = diffSnapshot(baseline, immutable);
      if (!changes.length) return undefined;
      const body = JSON.stringify({ changes });
      const outlives = new Blob([body]).size <= KEEPALIVE_MAX;
      saveOut(true);
      // The reply may carry a Free account's updated document quota.
      let reply;
      try {
        reply = await apiJson<{ document_quota?: DocumentQuota | null }>("/api/data", {
          method: "POST",
          headers: financeHeaders(userId),
          body,
          ...(outlives ? { keepalive: true } : {}),
        });
      } finally { saveOut(false); }
      assertFinanceWorkspace(userId, epoch);
      if (baselines.get(userId) === baseline) commitChanges(baseline, changes);
      return reply;
    })
    .finally(() => { saving.set(userId, Math.max(0, (saving.get(userId) || 0) - 1)); });
  queues.set(userId, save);
  return save;
}
export function saveNotificationPatch(
  userId: string,
  patch: Record<string, unknown>,
) {
  return saveCloud(userId, { notif_settings: patch }, "patch");
}
export function saveAppCloud(userId: string, payload: Record<string, any>) {
  return saveCloud(
    userId,
    {
      jobs: payload.jobs,
      expenses: payload.expenses,
      goals: payload.goals,
      settings: payload.settings,
      statuses: payload.statuses,
      job_types: payload.jobTypes,
      notif_settings: payload.notifSettings,
    },
    "autosave",
  );
}
export async function readInvoices(userId: string) {
  const epoch = workspaceEpoch();
  activeAccount(userId);
  await queues.get(userId)?.catch(() => {});
  const result = await apiJson<any>("/api/data", {
    headers: financeHeaders(userId),
  });
  assertFinanceWorkspace(userId, epoch);
  const baseline = baselines.get(userId);
  if (!baseline) throw new Error(tr("กรุณารอให้ข้อมูลบัญชีโหลดเสร็จ"));
  baseline.cashflow_invoices = Object.fromEntries(
    (result.snapshot.invoices || []).map((row: any) => [
      row.id,
      { data: row, version: result.versions.cashflow_invoices[row.id] },
    ]),
  );
  const version = result.versions.cashflow_documents.issuer_profile;
  if (version)
    baseline.cashflow_documents.issuer_profile = {
      data: result.snapshot.issuer_profile,
      version,
    };
  return { ...result.snapshot, documentQuota: (result.document_quota ?? null) as DocumentQuota | null };
}
export async function exportCloud(userId: string) {
  const epoch = workspaceEpoch();
  activeAccount(userId);
  await queues.get(userId)?.catch(() => {});
  const baseline = baselines.get(userId);
  let snapshot: any;
  try {
    snapshot = (
      await apiJson<any>("/api/data", { headers: financeHeaders(userId) })
    ).snapshot;
  } catch {
    if (!baseline) throw new Error(tr("ยังไม่มีข้อมูลบัญชีให้สำรอง"));
    snapshot = {
      invoices: Object.values(baseline.cashflow_invoices || {}).map(
        (row) => row.data,
      ),
      issuer_profile: baseline.cashflow_documents?.issuer_profile?.data || null,
    };
  }
  assertFinanceWorkspace(userId, epoch);
  const localInvoices = privateCache.getItem(`cashflow_invoices_${userId}`);
  const localIssuer = privateCache.getItem(`cashflow_issuer_${userId}`);
  if (localInvoices) snapshot.invoices = JSON.parse(localInvoices);
  if (localIssuer) snapshot.issuer_profile = JSON.parse(localIssuer);
  return snapshot;
}
export async function flushCloud(key: string) {
  await queues.get(key);
  activeAccount(key);
}
