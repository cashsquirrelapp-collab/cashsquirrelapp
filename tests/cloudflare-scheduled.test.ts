import test from 'node:test';
import assert from 'node:assert/strict';
import { CRONS, scheduledPaths } from '../cloudflare/schedule.js';
import { runScheduledJobs } from '../migration/scheduled-runner.js';

// 2026-11-01: every 08:00 job ran in one Worker invocation and shared its 50 outgoing requests (Workers Free); the
// overdue digest used most of them and the four jobs after it failed. Each trigger is now its own invocation, and the
// monthly jobs run hourly on the 1st–3rd, each sending once per account and month.
const MONTHLY = '0 1-10 1-3 * *';
const MONTHLY_JOBS = ['/api/send-monthly-report'];
const PROFIT = '2 1-10 1-3 * *';
// 2026-11-03: the 50 ทวิ reminder is on by default, so it left the monthly report's invocation for one of its own beside
// the light AI credit check (08:05 daily), hourly to 17:05 on the 1st–3rd.
const CREDIT = '* * * * *';
const CREDIT_AND_WHT50 = ['/api/check-ai-credit', '/api/send-wht50-reminder'];
// 2026-12-02: the morning web notification from 09:00; this trigger runs every quarter hour for it.
const PUSH = '/api/send-push-reminders';

test('jobs sharing an invocation all run even when an earlier one fails', async () => {
  const paths = scheduledPaths(CREDIT, Date.parse('2026-11-01T01:05:00Z'));
  assert.deepEqual(paths, CREDIT_AND_WHT50);
  for (const failedPath of CREDIT_AND_WHT50) {
    const invoked: string[] = [];
    const logs: unknown[] = [];
    await assert.rejects(runScheduledJobs(paths, async path => {
      invoked.push(path);
      return Response.json(path === failedPath
        ? { processed: 2, sent: 1, failed: 1, recipient: 'must-not-enter-logs@example.invalid' }
        : { processed: 1, sent: 1, failed: 0 });
    }, result => logs.push(result)), /Scheduled jobs failed|scheduled jobs failed/);
    assert.deepEqual(invoked, CREDIT_AND_WHT50);
    assert.equal(JSON.stringify(logs).includes('must-not-enter-logs'), false);
    assert.deepEqual(logs.map(log => (log as { outcome: string }).outcome), paths.map(path => path === failedPath ? 'failed' : 'ok'));
  }
});

test('five triggers: the digest, the AI credit check with the 50 ทวิ reminder, the monthly report and the profit report each run in an invocation of their own', () => {
  assert.deepEqual(CRONS, ['0 1 * * *', CREDIT, MONTHLY, PROFIT, '0 2 * * *']);
  // The credit check once a day at 08:05; the 50 ทวิ reminder hourly 08:05–17:05 on the 1st–3rd only.
  assert.deepEqual(scheduledPaths(CREDIT, Date.parse('2026-11-01T01:05:00Z')), CREDIT_AND_WHT50);
  for (const date of ['2026-11-01', '2026-11-02', '2026-11-03'])
    for (const hour of ['02', '06']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T${hour}:05:00Z`)), ['/api/send-wht50-reminder']);
  // The filing-calendar reminder (ฟีเจอร์ทดลอง): 17:05 on the 1st–3rd, after the 50 ทวิ reminder has had the day.
  for (const date of ['2026-11-01', '2026-11-02', '2026-11-03']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T10:05:00Z`)), ['/api/send-wht50-reminder', '/api/send-filing-reminder']);
  for (const hour of ['02', '10']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`2026-11-04T${hour}:05:00Z`)), [PUSH]);
  // The morning web notification: never in the 08:00 hour, then every quarter hour to 17:50. The added runs do nothing
  // else, and the 50 ทวิ reminder's run on the 1st–3rd is left to itself.
  for (const date of ['2026-11-01', '2026-11-04', '2027-01-02']) {
    for (const minute of ['05', '20', '35', '50']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T01:${minute}:00Z`)).includes(PUSH), false);
    for (const minute of ['20', '35', '50']) for (const hour of ['02', '10']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T${hour}:${minute}:00Z`)), [PUSH]);
    // Nothing else to do there: the job reminders' minute (2026-12-11).
    for (const minute of ['35', '50']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T01:${minute}:00Z`)), ['/api/send-job-reminders']);
    // 08:20: the LINE pictures left a day without ยืนยัน leave the vault, in that run alone (owner, 2026-12-05).
    assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T01:20:00Z`)), ['/api/clean-line-files']);
  }
  assert.deepEqual(scheduledPaths(PROFIT, Date.parse('2026-11-01T02:02:00Z')), ['/api/send-admin-profit-report']);
  // The owner's profit report alone at 08:02 on the 1st (2026-11-01: at 13:00 it failed sharing the monthly jobs' 50).
  assert.deepEqual(scheduledPaths(PROFIT, Date.parse('2026-11-01T01:02:00Z')), ['/api/send-admin-profit-report']);
  assert.deepEqual(scheduledPaths(PROFIT, Date.parse('2026-11-04T01:02:00Z')), []);
  for (const date of ['2026-10-31', '2026-11-01', '2026-11-04', '2028-02-29']) {
    assert.deepEqual(scheduledPaths('0 1 * * *', Date.parse(`${date}T01:00:00Z`)), ['/api/send-overdue-digest']);
    if (!['2026-11-01'].includes(date)) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T01:05:00Z`)), ['/api/check-ai-credit', '/api/send-filing-reminder']);
    assert.deepEqual(scheduledPaths('0 2 * * *', Date.parse(`${date}T02:00:00Z`)), ['/api/close-expired-accounts', '/api/setup-line-richmenu', '/api/advance-card-renewals']);
  }
  // The monthly jobs: 08:00 Bangkok on the 1st, then hourly to 17:00 and on the 2nd–3rd only for what did not go out
  // (01:00–10:00 UTC, the same date).
  for (const date of ['2026-11-01', '2026-11-02', '2026-11-03', '2027-01-01'])
    for (const hour of ['01', '05', '10']) assert.deepEqual(scheduledPaths(MONTHLY, Date.parse(`${date}T${hour}:00:00Z`)), MONTHLY_JOBS);
  // Historical timestamps also represent delayed events; the actual current day is irrelevant. A delayed event past the
  // 3rd sends nothing.
  for (const date of ['2026-11-04', '2026-11-15']) assert.deepEqual(scheduledPaths(MONTHLY, Date.parse(`${date}T01:00:00Z`)), []);
  // No job shares the digest's invocation, and each job has exactly one trigger.
  for (const time of ['2026-11-01T01:00:00Z', '2026-11-01T02:00:00Z', '2026-11-10T02:05:00Z']) {
    const all: string[] = CRONS.flatMap(cron => scheduledPaths(cron, Date.parse(time)));
    assert.equal(new Set(all).size, all.length);
  }
  assert.throws(() => scheduledPaths('0 1 * * *', Number.NaN), /Invalid scheduled event time/);
  assert.deepEqual(scheduledPaths('0 1 1 * *', Date.parse('2026-11-01T01:00:00Z')), [], 'A retired trigger runs nothing');
  assert.deepEqual(scheduledPaths('5 1 * * *', Date.parse('2026-11-01T01:05:00Z')), [], 'The old 08:05 trigger runs nothing');
});

// 2026-12-11: เตือนส่งงาน at the time the person chose (owner: "ไม่จำเป็นต้องแจ้ง 8 โมงเช้า"). The quarter-hour trigger runs all
// day; on the hour and at :15, :30 and :45 it runs the delivery reminders alone, and the :05/:20/:35/:50 runs do what they
// did between 08:05 and 17:50 Bangkok and nothing outside it.
test('every quarter hour of the day has a delivery reminder run of its own; the other quarter-hour jobs keep their hours', () => {
  const DELIVERY = ['/api/send-delivery-reminders'];
  for (const date of ['2026-11-01', '2026-12-11'])
    for (let hour = 0; hour < 24; hour += 1)
      for (const minute of ['00', '15', '30', '45'])
        assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T${String(hour).padStart(2, '0')}:${minute}:00Z`)), DELIVERY);
  for (const hour of ['00', '11', '15', '17', '23'])
    for (const minute of ['05', '20', '35', '50'])
      for (const date of ['2026-11-01', '2026-12-11']) assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T${hour}:${minute}:00Z`)), ['/api/send-job-reminders']);
  // 08:00 Bangkok: the morning reminder and the delivery reminders are two triggers, two invocations.
  assert.deepEqual(['0 1 * * *', CREDIT].flatMap(cron => scheduledPaths(cron, Date.parse('2026-12-11T01:00:00Z'))), ['/api/send-overdue-digest', '/api/send-delivery-reminders']);
});

test('uncertain delivery and account-reminder failures fail scheduled executions', async () => {
  for (const body of [{ uncertain: 1 }, { markerFailed: 1 }, { reminderFailed: 1 }, { channels: { email: { failed: 1 } } }]) {
    await assert.rejects(runScheduledJobs(['/api/close-expired-accounts'], async () => Response.json(body), () => {}));
  }
});

test('successful scheduled execution accepts zero failures and known cron mapping', async () => {
  const scheduledTime = Date.parse('2026-11-04T01:00:00Z');
  assert.deepEqual(scheduledPaths('0 1 * * *', scheduledTime), ['/api/send-overdue-digest']);
  assert.deepEqual(scheduledPaths('0 2 * * *', scheduledTime), ['/api/close-expired-accounts', '/api/setup-line-richmenu', '/api/advance-card-renewals']);
  await runScheduledJobs(scheduledPaths('0 1 * * *', scheduledTime), async () => Response.json({ processed: 0, failed: 0, skipped: 0 }), () => {});
});

// 2026-11-01: a send refused by Cloudflare for going over the invocation's 50 requests never left the Worker, so it is
// "rejected" (its claim is released and a later run retries) rather than "unknown" (claim kept, never retried).
test('a request refused for the allowance counts as not sent', async () => {
  const { attemptDelivery, neverSent } = await import('../backend/src/services/notificationOutcome.js');
  assert.equal(neverSent(new Error('Too many subrequests.')), true);
  assert.equal(neverSent(new Error('network connection lost')), false);
  assert.equal(await attemptDelivery(async () => { throw new Error('Too many subrequests.'); }), 'rejected');
  assert.equal(await attemptDelivery(async () => { throw new Error('socket hang up'); }), 'unknown');
});

// 2026-12-11: เตือนงานตามวันและเวลา at any minute (owner: "แจ้งเตือน 2:10"). The trigger runs every minute; the minutes that
// did not run before send the job reminders alone, never the web notifications or the other jobs.
test('every other minute of the day sends the job reminders alone', () => {
  const JOBS = ['/api/send-job-reminders'];
  for (let hour = 0; hour < 24; hour += 1)
    for (let minute = 0; minute < 60; minute += 1) {
      if (minute % 15 === 0 || [5, 20, 35, 50].includes(minute)) continue;
      // 20:10 Bangkok is ปัญหาเลขา's own minute (2026-12-14, below).
      if (hour === 13 && minute === 10) continue;
      assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`2026-12-11T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`)), JOBS);
    }
  // 14:10 Bangkok.
  assert.deepEqual(scheduledPaths(CREDIT, Date.parse('2026-12-11T07:10:00Z')), JOBS);
  // A :35 with nothing else to do (08:35 Bangkok, before the web notifications start) sends them too.
  assert.deepEqual(scheduledPaths(CREDIT, Date.parse('2026-12-11T01:35:00Z')), JOBS);
  // The :05 runs keep their jobs.
  assert.equal(scheduledPaths(CREDIT, Date.parse('2026-12-11T03:05:00Z')).includes('/api/send-push-reminders'), true);
});

// 2026-12-14: ปัญหาเลขา (owner: "อัตโนมัติมีการแจ้งเตือนว่าวันนี้พิมพ์แล้วติดปัญหา"): the day's problems go to the owner's LINE at
// 20:10 Bangkok, in a run of its own, every day of the month; the minutes around it keep their jobs.
test('20:10 Bangkok sends the day\'s เลขา problems alone', () => {
  for (const date of ['2026-12-01', '2026-12-14', '2026-12-31']) {
    assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T13:10:00Z`)), ['/api/send-assistant-problems']);
    assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T13:11:00Z`)), ['/api/send-job-reminders']);
    assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T12:10:00Z`)), ['/api/send-job-reminders']);
    assert.deepEqual(scheduledPaths(CREDIT, Date.parse(`${date}T13:15:00Z`)), ['/api/send-delivery-reminders']);
  }
});
