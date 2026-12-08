// Cards to pick one of (owner, 2026-12-08: a money-in slip "เอามาให้จิ้มมาให้เลือก", slipFast.ts incomeReply): several
// proposals made for the same thing, of which the person confirms one. They share a group, kept on each proposal's
// arguments under CHOICE_ARG and on each card as `choice`. Such cards never save by themselves (LINE's clear-slip save),
// are never confirmed together (ยืนยันทั้งหมด, a typed ยืนยัน), and confirming one withdraws the others (service.ts).

/** The proposal argument that holds the group; set by the server's own code (slipFast.ts), never asked of a model. */
export const CHOICE_ARG = '__choice';

/** The group of a proposal made as one of several choices, or null. */
export function choiceGroupOf(args: unknown): string | null {
  const value = args && typeof args === 'object' ? (args as Record<string, unknown>)[CHOICE_ARG] : null;
  return typeof value === 'string' && /^slip_[a-f0-9]{8,40}$/.test(value) ? value : null;
}

/** A card the person picks among others (one of a group). */
export const isChoiceCard = (card: unknown): boolean => Boolean(card && typeof card === 'object' && (card as { choice?: { group?: unknown } }).choice?.group);
