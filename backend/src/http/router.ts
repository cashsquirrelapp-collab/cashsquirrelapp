import type { Handler,VercelRequest,VercelResponse } from './types.js';
import { HttpError,withGuard,readRawBody } from './guard.js';
import { ingressLimit } from '../security/ingress.js';
import auth from '../handlers/auth.js';
import data from '../handlers/data.js';
import groups from '../handlers/groups.js';
import adminUsers from '../handlers/admin-users.js';
import adminAnalytics from '../handlers/admin-analytics.js';
import adminStripeFinance from '../handlers/admin-stripe-finance.js';
import adminPaymentReadiness from '../handlers/admin-payment-readiness.js';
import adminProfitLive from '../handlers/admin-profit-live.js';
import adminAiCredit from '../handlers/admin-ai-credit.js';
import adminMemberRounds from '../handlers/admin-member-rounds.js';
import checkAiCredit from '../handlers/check-ai-credit.js';
import cleanLineFiles from '../handlers/clean-line-files.js';
import download from '../handlers/download-report.js';
import lineSession from '../handlers/line-session.js';
import liffConfig from '../handlers/liff-config.js';
import liffSubmit from '../handlers/liff-submit.js';
import lineLink from '../handlers/line-link-code.js';
import lineSignup from '../handlers/line-signup.js';
import lineHandoff from '../handlers/line-handoff.js';
import lineWebhook from '../handlers/line-webhook.js';
import notify from '../handlers/notify.js';
import reset from '../handlers/password-reset-line.js';
import report from '../handlers/send-monthly-report.js';
import digest from '../handlers/send-overdue-digest.js';
import adminProfitReport from '../handlers/send-admin-profit-report.js';
import advanceCardRenewals from '../handlers/advance-card-renewals.js';
import wht50Reminder from '../handlers/send-wht50-reminder.js';
import reengage from '../handlers/send-reengage.js';
import assistantProblems from '../handlers/send-assistant-problems.js';
import taxSeasonReminder from '../handlers/send-tax-season-reminder.js';
import filingReminder from '../handlers/send-filing-reminder.js';
import setup from '../handlers/setup-line-richmenu.js';
import stripe from '../handlers/stripe-webhook.js';
import billing from '../handlers/billing.js';
import profile from '../handlers/profile.js';
import account from '../handlers/account.js';
import closeExpiredAccounts from '../handlers/close-expired-accounts.js';
import recoverAccount from '../handlers/recover-account.js';
import confirmEmail from '../handlers/confirm-email.js';
import usageAnalytics from '../handlers/usage-analytics.js';
import vault from '../handlers/vault.js';
import vaultUpload from '../handlers/vault-upload.js';
import vaultFile from '../handlers/vault-file.js';
import pdfHandoff from '../handlers/pdf-handoff.js';
import feedback from '../handlers/feedback.js';
import feedbackPublic from '../handlers/feedback-public.js';
import publicStats from '../handlers/public-stats.js';
import popupBanners from '../handlers/popup-banners.js';
import assistant from '../handlers/assistant.js';
import adminActivity from '../handlers/admin-activity.js';
import broadcast from '../handlers/broadcast.js';
import lineBroadcast from '../handlers/line-broadcast.js';
import consent from '../handlers/consent.js';
import adsEvent from '../handlers/ads-event.js';
import signupSource from '../handlers/signup-source.js';
import labs from '../handlers/labs.js';
import google, { googleCallback } from '../handlers/google.js';
import accountEmail from '../handlers/account-email.js';
import lineLogin from '../handlers/line-login.js';
import quoteApproval from '../handlers/quote-approval.js';
import qrPicture from '../handlers/qr-picture.js';
import push from '../handlers/push.js';
import pushReminders from '../handlers/send-push-reminders.js';
import deliveryReminders from '../handlers/send-delivery-reminders.js';
import jobReminders from '../handlers/send-job-reminders.js';
import sheetWrite from '../handlers/sheet-write.js';
import entrySave from '../handlers/entry-save.js';
const routes:Record<string,Handler>={auth,data,groups,profile,account,billing,'recover-account':recoverAccount,'close-expired-accounts':closeExpiredAccounts,'admin-users':adminUsers,'admin-analytics':adminAnalytics,'confirm-email':confirmEmail,'usage-analytics':usageAnalytics,vault,'vault-upload':vaultUpload,'vault-file':vaultFile,'download-report':download,'line-session':lineSession,'liff-config':liffConfig,'liff-submit':liffSubmit,'line-link-code':lineLink,'line-signup':lineSignup,'line-handoff':lineHandoff,'line-webhook':lineWebhook,notify,'password-reset-email':reset,'password-reset-line':reset,'send-monthly-report':report,'send-overdue-digest':digest,'send-admin-profit-report':adminProfitReport,'advance-card-renewals':advanceCardRenewals,'setup-line-richmenu':setup,'stripe-webhook':stripe};
/** The largest JSON body each route takes; most need very little. quote-approval carries the client's drawn signature
 * (a PNG up to QUOTE_SIGNATURE_MAX characters; 16 KB refused real signatures on 2026-11-22). line-broadcast may carry
 * the owner's pictures for LINE (up to four JPEGs of 1 MB each, as base64), and popup-banners the picture of a banner (one
 * JPEG up to 1 MB). */
export function bodyLimit(route: string): number {
  return route==='data'?4*1024*1024:route==='notify'?128*1024:route==='assistant'?12*1024*1024:route==='feedback-public'?3*1024*1024:route==='liff-submit'||route==='popup-banners'?1536*1024:route==='line-broadcast'?6*1024*1024:route==='google'?2560*1024:route==='quote-approval'?300*1024:16*1024;
}
const rawRoutes=new Set(['stripe-webhook','line-webhook','vault-upload','pdf-handoff']);
routes.feedback = feedback;
// Reports from the public landing page (signed out), into the same แจ้งปัญหา system.
routes['feedback-public'] = feedbackPublic;
// The landing's signup total (only the number; counted at most once a minute).
routes['public-stats'] = publicStats;
routes.assistant = assistant;
routes['admin-stripe-finance'] = adminStripeFinance;
routes['admin-payment-readiness'] = adminPaymentReadiness;
routes['admin-profit-live'] = adminProfitLive;
routes['admin-ai-credit'] = adminAiCredit;
routes['admin-member-rounds'] = adminMemberRounds;
routes['check-ai-credit'] = checkAiCredit;
routes['clean-line-files'] = cleanLineFiles;
routes['send-wht50-reminder'] = wht50Reminder;
routes['send-reengage'] = reengage;
// ปัญหาเลขา's daily LINE message to the owner, 20:10 Bangkok (owner, 2026-12-14; services/assistantProblems.ts).
routes['send-assistant-problems'] = assistantProblems;
routes['send-tax-season-reminder'] = taxSeasonReminder;
routes['send-filing-reminder'] = filingReminder;
// The admin page's ผู้ใช้งาน view, and the team's message to everyone with its answers (owner, 2026-11-03).
routes['admin-activity'] = adminActivity;
routes.broadcast = broadcast;
routes['line-broadcast'] = lineBroadcast;
// แบนเนอร์/โฆษณา (owner, 2026-12-11): the window that opens with the app or the website; the owner makes them.
routes['popup-banners'] = popupBanners;
// What the account has agreed to (owner, 2026-11-05): the terms, เลขากระรอก, LINE.
routes.consent = consent;
// Facebook ads: an account made or a plan paid, told to Meta once checked (shared/ads.ts, owner 2026-12-09).
routes['ads-event'] = adsEvent;
routes['signup-source'] = signupSource;
routes.labs = labs;
// ลิงก์ให้ลูกค้ายืนยันใบเสนอราคา (owner, 2026-11-22): GET and accept are public, link needs a session.
routes['quote-approval'] = quoteApproval;
// The QR picture เลขา sends for "ขอ QR 5,000" (owner, 2026-12-14; services/lineQr.ts).
routes['qr-picture'] = qrPicture;
// A PDF saved from LINE's own browser, handed to Safari or Chrome (owner, 2026-12-16; services/pdfHandoff.ts).
routes['pdf-handoff'] = pdfHandoff;
routes.google = google;
// Web notifications: turning a device on or off, and the morning send (owner, 2026-12-02).
routes.push = push;
routes['send-push-reminders'] = pushReminders;
routes['send-delivery-reminders'] = deliveryReminders;
routes['send-job-reminders'] = jobReminders;
// The sheet write after a save, as a run of its own (Workers Free's 50 calls a run; services/sheetWrite.ts).
routes['sheet-write'] = sheetWrite;
// Pasted records saved in runs of their own (ai/entrySave.ts).
routes['entry-save'] = entrySave;
routes['google/callback'] = googleCallback;
// An account made in LINE adds an email and a password for the website (owner, 2026-11-14).
routes['account-email'] = accountEmail;
// เข้าสู่ระบบด้วย LINE and one-click เชื่อม LINE (owner, 2026-11-14); off until LINE_LOGIN_CHANNEL_SECRET is set.
routes['line-login'] = lineLogin;
export function routeHandler(route:string):Handler {
 return withGuard(async(req,res)=>{
  const handler=Object.hasOwn(routes,route)?routes[route]:undefined;if(!handler)throw new HttpError(404,'API not found');
  await ingressLimit(req,route);
  if(!rawRoutes.has(route)&&!['GET','HEAD'].includes(req.method||'')) {
   const contentType=req.headers['content-type']||'';
   if(!contentType.startsWith('application/json'))throw new HttpError(415,'Expected application/json');
   // liff-submit carries the picture of a new document for the LINE chat (a JPEG up to 1 MB, as base64 in JSON).
   const raw=await readRawBody(req,bodyLimit(route));
   try{req.body=raw.length?JSON.parse(raw.toString()):{};}catch{throw new HttpError(400,'Invalid JSON');}
  }
  await handler(req,res);
 },{csrf:['push','line-session','line-signup','line-handoff','auth','data','groups','profile','account','billing','recover-account','admin-users','admin-analytics','admin-stripe-finance','admin-payment-readiness','admin-profit-live','admin-ai-credit','admin-member-rounds','admin-activity','broadcast','line-broadcast','popup-banners','usage-analytics','line-link-code','password-reset-email','password-reset-line','notify','vault','vault-upload','pdf-handoff','feedback','feedback-public','assistant','consent','ads-event','signup-source','labs','google','account-email','line-login'].includes(route)});
}
export default withGuard(async(req:VercelRequest,res:VercelResponse)=>{
 const route=req.query.route;
 if(typeof route!=='string')throw new HttpError(404,'API not found');
 await routeHandler(route)(req,res);
});
