import { createHash } from 'node:crypto';
import { META_PIXEL_ID, type AdEvent } from '../../../shared/ads.js';

// The server's copy of an ad event, to Meta's Conversions API (shared/ads.ts): the same event id as the browser's, so
// Meta counts one. What goes: the event, when, the page path on krarok.com, the email and account id hashed (SHA-256,
// never in the clear), the visitor's IP and browser, and the Pixel's own browser cookies. Never any financial record.
// The token is the owner's Worker secret META_CAPI_TOKEN; it is sent in the body, never in a URL or a log.

export const META_GRAPH = 'https://graph.facebook.com/v24.0';

export const hashForMeta = (value: string) => createHash('sha256').update(value.trim().toLowerCase()).digest('hex');

export interface ConversionInput {
  event: AdEvent;
  eventId: string;
  userId: string;
  email?: string | null;
  ip?: string;
  userAgent?: string;
  fbp?: string;
  fbc?: string;
  page?: string;
  value?: number;
  now?: number;
}

/** The request body Meta takes (one event). */
export function conversionBody(input: ConversionInput, token: string, origin = 'https://krarok.com') {
  const user_data: Record<string, unknown> = { external_id: [hashForMeta(input.userId)] };
  if (input.email) user_data.em = [hashForMeta(input.email)];
  if (input.ip && input.ip !== 'unknown') user_data.client_ip_address = input.ip;
  if (input.userAgent) user_data.client_user_agent = input.userAgent.slice(0, 500);
  if (input.fbp) user_data.fbp = input.fbp;
  if (input.fbc) user_data.fbc = input.fbc;
  return {
    data: [{
      event_name: input.event, event_time: Math.floor((input.now ?? Date.now()) / 1000), event_id: input.eventId,
      action_source: 'website', event_source_url: `${origin}${input.page && input.page.startsWith('/') ? input.page : '/'}`,
      user_data, ...(input.value ? { custom_data: { value: input.value, currency: 'THB' } } : {}),
    }],
    access_token: token,
  };
}

/** Sends one event; false when Meta did not take it (nothing is retried: the browser's event stands). */
export async function sendConversion(input: ConversionInput, token: string, deps: { fetch?: typeof fetch; origin?: string } = {}): Promise<boolean> {
  const response = await (deps.fetch ?? fetch)(`${META_GRAPH}/${META_PIXEL_ID}/events`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'manual',
    body: JSON.stringify(conversionBody(input, token, deps.origin)),
  });
  if (!response.ok) console.error('ads-event: Meta did not take the event', { status: response.status });
  return response.ok;
}
