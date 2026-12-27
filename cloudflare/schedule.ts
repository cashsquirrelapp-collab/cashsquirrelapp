// Five Cloudflare cron triggers (the Free plan's most per account; staging has none). Each trigger is its own Worker
// invocation, so each has its own allowance of 50 outgoing requests. Until 2026-11-01 every 08:00 job ran in one
// invocation: the overdue digest used most of the 50, and the monthly report, the 50 ทวิ reminder, the owner's profit
// report and the AI credit check all failed with "network" errors (owner: "ทุกวันที่หนึ่ง ... ไม่เห็นมีอะไรส่งมา").
//   0 1 * * *          08:00 Bangkok daily   overdue digest
//   5 1-10 * * *       08:05 Bangkok daily   the owner's AI credit check (LINE when a provider runs low), once a day at
//                      08:05; and on the 1st–3rd, hourly 08:05–17:05, the 50 ทวิ reminder in this invocation of its own
//                      (2026-11-03: it is on for every Pro account with LINE unless turned off, so it needs the room; it
//                      keeps to a request budget and leaves the rest for the next hour)
//   0 1-10 1-3 * *     08:00 on the 1st: the monthly report, in an invocation of its own beside the digest's (owner,
//                      2026-11-01: "ส่งแค่เดือนละครั้ง ... 8โมงเช้าทุกวันที่1"). Sent once per account and month (delivery
//                      claims); the hourly runs to 17:00 and on the 2nd–3rd send nothing new unless 08:00 did not get
//                      through (as on 2026-11-01).
//   2 1-10 1-3 * *     08:02 on the 1st: the owner's profit report alone (its Stripe reads need the room; at 13:00 on
//                      2026-11-01 it failed sharing the monthly jobs' invocation), hourly retries the same way.
//   0 2 * * *          09:00 Bangkok daily   close expired accounts; LINE menus (admins keep แนบเอกสาร, 2026-10-24);
//                      promotion-month card renewals moved to ฿271 before their first December renewal
// 08:20 Bangkok daily (owner, 2026-12-05): pictures sent in LINE whose cards were left a day without ยืนยัน or ยกเลิก leave
// คลังเอกสาร (/api/clean-line-files), in that run alone.
// The tax-season reminder (owner, 2026-11-02) rides on 08:02 on 2 January and 2 March (and 2 December to prepare, owner
// 2026-12-06): by the 2nd the profit report has
// gone out (it only retries what the 1st missed), so the invocation has room; the hourly runs retry what 08:02 missed.
// The filing-calendar reminder (ฟีเจอร์ทดลอง, owner, 2026-11-12; test accounts only, a few requests) rides 08:05: alone
// beside the AI credit check on the 4th–31st, and at 17:05 on the 1st–3rd, when the 50 ทวิ reminder has had the day.
// The 50 ทวิ reminder is back since the owner launched the page (2026-10-31: "ใบ 50 ทวิ แจ้งเตือนได้ด้วย"): to Pro
// accounts with LINE linked, on unless turned off in Settings (owner, 2026-11-03; before that only when turned on).
// The morning web notification (owner, 2026-12-02) sends one message per thing due, so it needs several runs: the
// five-past trigger runs every quarter hour since then (still one trigger of the five), and the added runs do nothing but
// notify: 09:05–17:50 on the 4th–31st; on the 1st–3rd at :20, :35 and :50 from 09:20, since :05 is the 50 ทวิ
// reminder's. Each run keeps to its own request budget.
// เตือนส่งงาน at the person's own time (owner, 2026-12-11; handlers/send-delivery-reminders.ts) needs every quarter hour of
// the day, so that trigger now runs all day and also on the hour and at :15, :30 and :45: those runs send the delivery
// reminders alone, at the very time chosen. The :05, :20, :35 and :50 runs keep their jobs, still only 08:05–17:50 Bangkok
// (01:00–10:59 UTC, where the Bangkok date agrees with the UTC date); outside those hours they do nothing.
// เตือนงานตามวันและเวลา at any minute (owner, 2026-12-11: "แจ้งเตือน 2:10"; handlers/send-job-reminders.ts): the same trigger
// runs every minute since. A minute with nothing else to do sends the job reminders alone; the quarter hours send them
// with the delivery reminders; a minute whose run has other jobs leaves them to the next minute.
// ปัญหาเลขา (owner, 2026-12-14; handlers/send-assistant-problems.ts): 20:10 Bangkok every day, a minute of its own on the same
// trigger: the last 24 hours of เลขา's problems to the owner's LINE, when there were any.
export const EVERY_MINUTE = '* * * * *';
export const CRONS = ['0 1 * * *', EVERY_MINUTE, '0 1-10 1-3 * *', '2 1-10 1-3 * *', '0 2 * * *'] as const;
const MONTHLY_DAYS = 3;
const JOB_REMINDERS = ['/api/send-job-reminders'];
/** 20:10 Bangkok: ปัญหาเลขา's daily message (handlers/send-assistant-problems.ts). */
export const PROBLEMS_HOUR_UTC = 13;

export function scheduledPaths(cron: string, scheduledTime: number): string[] {
  // Use the event's intended time, not execution time: delayed events must still make the same decision. Between 01:00
  // and 10:59 UTC the Bangkok date agrees with the UTC date.
  const scheduledAt = new Date(scheduledTime);
  if (!Number.isFinite(scheduledAt.getTime())) throw new Error('Invalid scheduled event time');
  switch (cron) {
    case '0 1 * * *': return ['/api/send-overdue-digest'];
    case EVERY_MINUTE: {
      const hour = scheduledAt.getUTCHours(), fivePast = scheduledAt.getUTCMinutes() === 5, monthStart = scheduledAt.getUTCDate() <= MONTHLY_DAYS;
      const minute = scheduledAt.getUTCMinutes();
      if (minute % 15 === 0) return ['/api/send-delivery-reminders'];
      // ปัญหาเลขา (owner, 2026-12-14): the day's problems to the owner's LINE at 20:10 Bangkok, in a run of its own (that
      // minute's job reminders go a minute later, as on every minute with other work).
      if (hour === PROBLEMS_HOUR_UTC && minute === 10) return ['/api/send-assistant-problems'];
      // The other minutes did not run before: only the job reminders' (and :05, :20, :35, :50 when they have nothing).
      if (![5, 20, 35, 50].includes(minute) || hour < 1 || hour > 10) return JOB_REMINDERS;
      // The 50 ทวิ reminder's run keeps its invocation to itself and the jobs named with it.
      const push = hour >= 2 && !(monthStart && fivePast) ? ['/api/send-push-reminders'] : [];
      // 08:20 had nothing to do: the LINE pictures left without ยืนยัน for a day leave the vault here, with the run to itself.
      if (hour === 1 && scheduledAt.getUTCMinutes() === 20) return ['/api/clean-line-files'];
      // เลขาทักก่อน (owner, 2026-12-07): 11:20, 12:20 and 13:20, each run to itself (the web notification has the other
      // quarter hours); accounts away three weeks get one short message (handlers/send-reengage.ts).
      if (hour >= 4 && hour <= 6 && scheduledAt.getUTCMinutes() === 20) return ['/api/send-reengage'];
      if (!fivePast) return push.length ? push : JOB_REMINDERS;
      return [
        ...(hour === 1 ? ['/api/check-ai-credit'] : []),
        ...(monthStart ? ['/api/send-wht50-reminder'] : []),
        ...((monthStart ? hour === 10 : hour === 1) ? ['/api/send-filing-reminder'] : []),
        ...push,
      ];
    }
    case '0 1-10 1-3 * *': return scheduledAt.getUTCDate() <= MONTHLY_DAYS ? ['/api/send-monthly-report'] : [];
    case '2 1-10 1-3 * *': return scheduledAt.getUTCDate() <= MONTHLY_DAYS ? ['/api/send-admin-profit-report',
      ...(scheduledAt.getUTCDate() === 2 && [0, 2, 11].includes(scheduledAt.getUTCMonth()) ? ['/api/send-tax-season-reminder'] : [])] : [];
    case '0 2 * * *': return ['/api/close-expired-accounts', '/api/setup-line-richmenu', '/api/advance-card-renewals'];
    default: return [];
  }
}
