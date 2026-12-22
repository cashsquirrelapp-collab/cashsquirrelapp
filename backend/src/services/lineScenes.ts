import { lineAppLink } from './lineLinks.js';

// The small picture at the top of every LINE card that is not about one job (owner, 2026-12-23: "มีรูปภาพมีอะไรด้วย การ์ดทุกการ์ดอ่ะ ไปดูว่า
// เป็นบันทึกงานอะไรยังไง"): a thing that says what the card is (a receipt, banknotes, a quotation, a calendar page ...) with the
// official squirrel beside it, in the look of the saved cards' heads (lineSavedCard.ts). Drawn by scripts/render-line-scenes.mts on
// nothing, so one picture stands on any band; a new name (-vN) whenever one changes, since LINE keeps pictures by address.
export const LINE_SCENES = {
  job: { pose: 'working' }, expense: { pose: 'spent' }, income: { pose: 'guide' },
  quotation: { pose: 'document' }, invoice: { pose: 'reminder' }, taxInvoice: { pose: 'document' }, receipt: { pose: 'received' },
  document: { pose: 'document' }, wht50: { pose: 'document' },
  reminder: { pose: 'reminder' }, urgent: { pose: 'urgent' }, calendar: { pose: 'reminder' }, report: { pose: 'report' },
  menu: { pose: 'review' }, chat: { pose: 'review' }, review: { pose: 'review' }, update: { pose: 'cancelled' },
  saving: { pose: 'saving' }, withdraw: { pose: 'withdraw' },
} as const;
export type LineScene = keyof typeof LINE_SCENES;
export const SCENE_SIZE = { width: 104, height: 76 };
/** The white torn edge under a band: one strip the width of the card. */
export const BAND_EDGE = { file: '/line/scene/edge-v1.png', width: 300, height: 7 };
export const sceneFile = (scene: LineScene) => `/line/scene/${scene}-v1.png`;

/** The picture itself, `width` wide on the card; null where no address can be made (no app address). */
export function sceneImage(scene: LineScene, width = SCENE_SIZE.width): Record<string, unknown> | null {
  const url = lineAppLink(sceneFile(scene))?.uri;
  return url ? { type: 'image', url, size: `${width}px`, aspectRatio: `${SCENE_SIZE.width}:${SCENE_SIZE.height}`, aspectMode: 'fit', flex: 0 } : null;
}

/** A card's band: its words, the picture at the right, the torn edge under both. */
export function sceneBand(color: string, words: Record<string, unknown>, scene: LineScene): Record<string, unknown> {
  const picture = sceneImage(scene);
  const edge = lineAppLink(BAND_EDGE.file)?.uri;
  return { type: 'box', layout: 'vertical', paddingAll: '0px', backgroundColor: color, contents: [
    { type: 'box', layout: 'horizontal', paddingStart: '18px', paddingEnd: '10px', paddingTop: '10px', paddingBottom: edge ? '3px' : '10px', alignItems: 'center', spacing: 'sm',
      contents: [words, ...(picture ? [picture] : [])] },
    ...(edge ? [{ type: 'image', url: edge, size: 'full', aspectRatio: `${BAND_EDGE.width}:${BAND_EDGE.height}`, aspectMode: 'cover' }] : []),
  ] };
}
