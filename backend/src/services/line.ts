import { stagingLineAllowed } from '../security/staging.js';
import { neverSent, type DeliveryOutcome } from './notificationOutcome.js';
import { toneLineMessages } from './lineTone.js';
const LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push';

export interface LineQuickReply {
  items: (
    | { type: 'action'; action: { type: 'message'; label: string; text: string } }
    | { type: 'action'; action: { type: 'uri'; label: string; uri: string } }
    | { type: 'action'; action: { type: 'postback'; label: string; data: string; displayText?: string } }
    | { type: 'action'; action: { type: 'cameraRoll' | 'camera'; label: string } }
  )[];
}

// Shared message shape for both push (this file) and reply (api/line-webhook.ts) --
// lets the LINE assistant hand back a styled Flex "card" instead of only plain text, and
// attach tappable Quick Reply shortcuts that answer without ever calling the AI.
export type LineMessage =
  /** quoteToken: the reply shows the message it answers (a slip) above it, as LINE's own quote. Text messages only. */
  | { type: 'text'; text: string; quickReply?: LineQuickReply; quoteToken?: string }
  | { type: 'flex'; altText: string; contents: unknown; quickReply?: LineQuickReply }
  // A picture, such as a new document's page (lineDocumentImage.ts). Both links must be HTTPS.
  | { type: 'image'; originalContentUrl: string; previewImageUrl: string; quickReply?: LineQuickReply };

// Ad-hoc recipient list, for accounts that were never self-service linked: maps an app-user's
// email straight to a LINE user ID via env var. Format: "email1:lineUserId1,email2:lineUserId2".
// Kept as a fallback -- sendLineMessageToEmail below prefers a real linked lineUserId when the
// caller has one (see api/send-overdue-digest.ts / api/send-monthly-report.ts).
function getLineRecipients(): Record<string, string> {
  const raw = process.env.LINE_RECIPIENTS;
  if (!raw) return {};
  const map: Record<string, string> = {};
  for (const pair of raw.split(',')) {
    const [email, userId] = pair.split(':').map((s) => s.trim());
    if (email && userId) map[email.toLowerCase()] = userId;
  }
  return map;
}

// Pushes any message (text or Flex) to a known LINE user ID directly -- use this once an account
// has self-service linked via api/line-webhook.ts (notifSettings.lineUserId).
/** One message, or a few that belong together (a document's card and its client link), in one push. */
export async function sendLineMessagePayload(lineUserId: string, message: LineMessage | LineMessage[]): Promise<boolean> {
  return await sendLineMessagesOutcome(lineUserId, Array.isArray(message) ? message : [message]) === 'accepted';
}

export async function sendLineMessagePayloadOutcome(lineUserId: string, message: LineMessage, retryKey?: string): Promise<DeliveryOutcome> {
  return sendLineMessagesOutcome(lineUserId, [message], retryKey);
}

/** Up to 5 messages in one push: LINE counts a push as one message per recipient however many it carries. */
export async function sendLineMessagesOutcome(lineUserId: string, messages: LineMessage[], retryKey?: string): Promise<DeliveryOutcome> {
  if (messages.length < 1 || messages.length > 5) throw new Error('A LINE push carries 1 to 5 messages');
  if (!stagingLineAllowed(lineUserId)) return 'skipped';
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return 'rejected';

  try {
    const res = await fetch(LINE_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(retryKey ? { 'X-Line-Retry-Key': retryKey } : {}),
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ to: lineUserId, messages: toneLineMessages(messages) }),
    });
    const accepted = res.ok || (res.status === 409 && res.headers.has('x-line-accepted-request-id'));
    // The status already establishes acceptance/rejection; a body-read error cannot change it.
    await res.body?.cancel().catch(() => {});
    if (accepted) return 'accepted';
    const outcome = res.status >= 400 && res.status < 500 ? 'rejected' : 'unknown';
    console.error('LINE delivery did not confirm acceptance', { outcome, status: res.status });
    return outcome;
  } catch (error) {
    if (neverSent(error)) { console.error('LINE delivery was not sent (request allowance used up)'); return 'rejected'; }
    console.error('LINE delivery acceptance is unknown');
    return 'unknown';
  }
}

// Plain-text convenience wrapper around sendLineMessagePayload above.
export async function sendLineMessage(lineUserId: string, text: string): Promise<boolean> {
  return sendLineMessagePayload(lineUserId, { type: 'text', text: text.slice(0, 4900) }); // LINE caps text messages at 5000 chars
}

// Resolves a LINE user ID for the given email -- a self-service linked lineUserId takes
// priority, falling back to the ad-hoc LINE_RECIPIENTS env var mapping for accounts that were
// never linked (e.g. this app's own personal setup before the linking flow existed). Takes any
// LineMessage (not just plain text) so callers can push a styled Flex card, same as the direct
// sendLineMessagePayload path.
export async function sendLineMessageToEmail(email: string, message: LineMessage, linkedLineUserId?: string | null): Promise<boolean> {
  return await sendLineMessageToEmailOutcome(email, message, linkedLineUserId) === 'accepted';
}

/** Several cards in one push to the account's LINE (one message for LINE's count): the 08:00 delivery and payment reminders. */
export async function sendLineMessagesToEmailOutcome(email: string, messages: LineMessage[], linkedLineUserId?: string | null, retryKey?: string): Promise<DeliveryOutcome> {
  const lineUserId = linkedLineUserId || getLineRecipients()[email.toLowerCase()];
  if (!lineUserId) return 'skipped';
  return sendLineMessagesOutcome(lineUserId, messages, retryKey);
}

export async function sendLineMessageToEmailOutcome(email: string, message: LineMessage, linkedLineUserId?: string | null, retryKey?: string): Promise<DeliveryOutcome> {
  const lineUserId = linkedLineUserId || getLineRecipients()[email.toLowerCase()];
  if (!lineUserId) return 'skipped';
  return sendLineMessagePayloadOutcome(lineUserId, message, retryKey);
}
