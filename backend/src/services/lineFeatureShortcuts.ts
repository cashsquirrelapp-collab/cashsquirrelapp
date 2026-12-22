import type { VaultFile } from '../../../shared/vault.js';
import { isWht50Trackable, wht50StatusOf, wht50WaitingDays, type WhtTrackingJob } from '../../../shared/vaultStatus.js';
import type { LineMessage } from './line.js';
import { LINE_CARD_COLORS as C, MAX_LINE_ITEMS, lineAppLink, lineCard, lineJobItem, lineSection } from './lineCards.js';
import { buildLineUpgradeMessages } from './lineUpgrade.js';
import { supportLineUrl } from '../../../shared/support.js';

export type LineFeatureJob = WhtTrackingJob & { name: string; client?: string };
export interface LineFeatureContext {
  /** Omit if the owner's vault lookup has not succeeded. An unavailable list is not an empty vault. */
  vaultFiles?: readonly VaultFile[];
  /** false: the document vault is not open to this account (lineLaunch.ts), so its link is left out. */
  vaultOpen?: boolean;
}

const normalize = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, '').toLocaleLowerCase();
const commands: Record<string, 'vault' | 'wht50' | 'extras' | 'help' | 'invoice' | 'calendar' | 'upload' | 'record' | 'slip' | 'plans' | 'support' | 'reminder'> = {
  คลังเอกสาร: 'vault', เอกสารของฉัน: 'vault',
  '50ทวิ': 'wht50', ใบ50ทวิ: 'wht50', ติดตาม50ทวิ: 'wht50',
  เมนูเพิ่มเติม: 'extras', เมนูอื่นๆ: 'extras',
  วิธีบันทึก: 'help', วิธีใช้: 'help', สั่งงานเลขา: 'help', เพิ่มรายการ: 'help', เพิ่มงาน: 'help',
  ออกเอกสาร: 'invoice', ใบแจ้งหนี้: 'invoice',
  ปฏิทินเงิน: 'calendar', ตารางงาน: 'calendar',
  ส่งเอกสาร: 'upload',
  // The LINE menu's บันทึก and ส่งสลิป tiles (owner, 2026-11-14; lineRichMenus.ts 2026-11-14m).
  บันทึก: 'record', บันทึกรายการ: 'record',
  ส่งสลิป: 'slip', 'ส่งสลิป/ใบเสร็จ': 'slip', ส่งใบเสร็จ: 'slip',
  // The LINE menu's ตั้งแจ้งเตือน tile (owner, 2026-12-13: "เปลี่ยนปุ่มส่งสลิปกลายเป็นปุ่มตั้งแจ้งเตือน").
  ตั้งแจ้งเตือน: 'reminder', ตั้งเตือน: 'reminder', แจ้งเตือน: 'reminder', ตั้งการแจ้งเตือน: 'reminder',
  // The LINE menu's ติดต่อซัพพอร์ต tile (owner, 2026-12-04: "ช่องติดต่อซัพพอร์ตด้วยเวลาจะแจ้งปัญหา").
  ติดต่อซัพพอร์ต: 'support', ซัพพอร์ต: 'support', ติดต่อทีมงาน: 'support', ติดต่อเรา: 'support', ติดต่อแอดมิน: 'support',
  แจ้งปัญหา: 'support', แจ้งปัญหาการใช้งาน: 'support', ติดต่อ: 'support',
  // Plus / Pro (owner, 2026-11-16): the card with both plans and a button each (services/lineUpgrade.ts).
  แพ็กเกจ: 'plans', ดูแพ็กเกจ: 'plans', สมัครแพ็กเกจ: 'plans', สมัครสมาชิก: 'plans', อัปเกรด: 'plans', อัพเกรด: 'plans',
  สมัครpro: 'plans', สมัครplus: 'plans', เติมpro: 'plans', ราคาpro: 'plans', ราคาแพ็กเกจ: 'plans',
  ราคา: 'plans', ดูราคา: 'plans', ขอดูราคา: 'plans', ราคาเท่าไหร่: 'plans', ราคาเท่าไร: 'plans',
};

// Asking for the plans the way people type it (owner, 2026-11-18: "กูยังพิมพ์ไม่เจอเลย"): only แพ็กเกจ with ก brought the cards,
// while most people write แพ็คเกจ, แพคเกจ or package, or "สมัครโปร", "แพ็คเกจโปร". The whole message must be such a request
// (a word for the plans, or a verb with a plan name), so a sentence about something else still goes to เลขา.
const PLAN_VERB = '(?:ขอ|อยาก)?(?:ดู|สมัคร|ราคา|ซื้อ|เติม|อัปเกรด|อัพเกรด)';
const PLAN_ASK = new RegExp(`^(${PLAN_VERB})?(?:เป็น)?(แพ็?[คก]เ[กค]็?[จตด]|package|packages|แพลน|plans?)?(pro|plus|โปร|พลัส)?(?:หน่อย|ครับ|คับ|ค่ะ|คะ|นะ|จ้า|ค่า)*$`);
// And asked in a sentence (owner, 2026-11-18: "การ์ดแพ็กเกจ ... กูเรียกหลายรอบแล้ว" — "การ์ดแพ็กเกจ", "แพ็กเกจมีอะไรบ้าง",
// "แพ็กเกจราคาเท่าไหร่", "Pro ราคาเท่าไหร่" all went to เลขา, which answered in words with no cards). A short message with a
// word for the plans, or Pro / Plus with a question about them, brings the cards. Never a record (no figures, not "ค่า… /
// จ่าย…", not a phone, internet, trip or insurance package), never the person's own plan (when it ends, cancelling, a receipt:
// เลขา answers those), and never โปรเจกต์ / โปรแกรม / โปรโมชั่น / โปรไฟล์ / โปรดักชั่น / โปรด.
const PLAN_WORD = /แพ็?[คก]เ[กค]็?[จตด]|(?<![a-z])(?:packages?|plans?)(?![a-z])|แพลน/;
const PLAN_NAME = /(?<![a-z])(?:pro|plus)(?![a-z])|พลัส|โปร(?!เจ|แกรม|โม|ไฟ|ด)/;
const PLAN_QUESTION = /ราคา|เท่าไ[หร]|สมัคร|อัป?เกรด|อัพเกรด|ซื้อ|เติม|ดู|มีอะไร|ได้อะไร|ต่าง|คุ้ม|การ์ด|เมนู|ขอ|อยาก|ยังไง|อะไร|กับ|หรือ|vs|รายละเอียด/;
// A customer's own packages too ("แพ็กเกจถ่ายรูปรับปริญญา", "แพ็กเกจรีวิว"): a job, not our plans.
const NOT_OUR_PLANS = /\d|^(?:ค่า|จ่าย|รายจ่าย|รับเงิน|ได้เงิน)|เน็ต|อินเทอร์เน็ต|ไวไฟ|wifi|มือถือ|โทรศัพท์|ซิม|ทัวร์|ทริป|เที่ยว|ประกัน|ฟิตเนส|ยิม|ais|true|dtac|3bb|netflix|youtube|spotify|icloud|googleone|ถ่าย|ลูกค้า|แต่งงาน|รับปริญญา|พรีเวด|ตัดต่อ|ออกแบบ|รีวิว|ยิงแอด|โพสต์/;
// "แพ็คเกจนี้ / นั้น…" points at something already in the conversation: เลขา knows which.
const OWN_PLAN = /(?<!ทั้ง)หมด|นี้|นั้น|เหลือ|ยกเลิก|คืนเงิน|ใบเสร็จ|ใบกำกับ|ของ(?:ฉัน|ผม|เรา|หนู|กู|ชั้น|เค้า|เขา)|ใช้.*อยู่|อยู่ไหม|หักเงิน|ตัดบัตร|เมื่อไ[หร]|วันไหน/;
const BARE_PLAN = /^(?:pro|plus|โปร|พลัส)(?:หน่อย|ครับ|คับ|ค่ะ|คะ|นะ|จ้า|ค่า)*$/;
function isPlansAsk(text: string): boolean {
  const said = normalize(text);
  const match = said.match(PLAN_ASK);
  if (match && (match[2] || (match[1] && match[3]))) return true;
  if (said.length > 60 || NOT_OUR_PLANS.test(said) || OWN_PLAN.test(said)) return false;
  return PLAN_WORD.test(said) || BARE_PLAN.test(said) || (PLAN_NAME.test(said) && PLAN_QUESTION.test(said));
}
// Asking how to reach the team in a sentence (owner, 2026-12-07: "ติดต่อทีมงานแจ้งปัญหายังไง" went to เลขา, which answered in
// words; "ควรตอบให้กดแอดไลน์ซัพพอร์ต ... ช่องเล็กๆให้กด ติดต่อทีมงาน"): a short message that asks to contact a person on our side.
const SUPPORT_WHO = /ติดต่อ(?:ทีม|แอดมิน|admin|ซัพพอร์ต|support|เจ้าหน้าที่|คน|เรา|ผู้ดูแล|ผู้พัฒนา|กระรอก)|คุยกับ(?:ทีม|แอดมิน|เจ้าหน้าที่|คน)|แจ้งปัญหา|ร้องเรียน|ซัพพอร์ต|callcenter|คอลเซ็นเตอร์/;
const SUPPORT_HOW = /ยังไง|อย่างไร|ไง|ที่ไหน|ทางไหน|ได้ไหม|ได้มั้ย|ได้ป่ะ|ได้ปะ|ได้ยัง|หน่อย|ขอ|อยาก|ช่องทาง|เบอร์|ไลน์|line|อีเมล|email|ครับ|คับ|ค่ะ|คะ|$/;
function isSupportAsk(text: string): boolean {
  const said = normalize(text);
  return said.length <= 50 && !/\d{3,}/.test(said) && SUPPORT_WHO.test(said) && SUPPORT_HOW.test(said);
}
const commandOf = (text: string) => (Object.prototype.hasOwnProperty.call(commands, normalize(text)) ? commands[normalize(text)] : isPlansAsk(text) ? 'plans' as const
  : isSupportAsk(text) ? 'support' as const : undefined);

const message = (label: string, text: string) => ({ type: 'action' as const, action: { type: 'message' as const, label, text } });

/** What ตั้งแจ้งเตือน answers, by rules (no model): what to say next. Kept in the chat history, so the next message ("พรุ่งนี้
 *  10 โมง ประชุมลูกค้า") goes to the route that saves it (routingPolicy.ts, a question about something to save). */
// Short, the way a person types (owner, 2026-12-13: "พิมพ์ให้สั้นลง ... ไม่ต้องตัวอย่าง ... คนขี้เกียจอ่าน").
export const REMINDER_ASK_TEXT = 'จะให้เลขาเตือนเรื่องอะไร วันไหน กี่โมงดีครับ พิมพ์บอกมาได้เลยนะครับ';
export const isLineReminderShortcut = (text: string) => commandOf(text) === 'reminder';

export function isLineFeatureShortcut(text: string): boolean {
  return commandOf(text) !== undefined;
}

export function isLineWhtShortcut(text: string): boolean {
  return commandOf(text) === 'wht50';
}

/** The area a shortcut belongs to when that area may not be open yet; 'extras' only links to the vault. */
export function lineShortcutArea(text: string): 'vault' | 'wht50' | 'extras' | null {
  const command = commandOf(text);
  if (command === 'wht50') return 'wht50';
  if (command === 'vault' || command === 'upload') return 'vault';
  return command === 'extras' ? 'extras' : null;
}

function secondaryLink(path: string, label: string): any[] {
  return secondaryLinkTo(lineAppLink(path, label));
}

function secondaryLinkTo(link: { label: string; uri: string } | undefined): any[] {
  return link ? [{
    type: 'button', style: 'secondary', height: 'sm', margin: 'md', color: C.subtle,
    action: { type: 'uri', ...link },
  }] : [];
}

const paragraph = (text: string) => ({ type: 'text', text, size: 'sm', color: C.text, wrap: true, margin: 'md' });

/**
 * Exact commands only; no model, database, or financial write. The caller supplies jobs and
 * optional vault metadata already scoped to the linked owner. Routes still require app login.
 */
export function buildLineFeatureShortcut(
  text: string,
  userJobs: readonly LineFeatureJob[],
  now = new Date(),
  context: LineFeatureContext = {},
): LineMessage | LineMessage[] | null {
  const command = commandOf(text);
  if (!command) return null;
  // The Pro poster, then the plans side by side (owner, 2026-11-16).
  if (command === 'plans') return buildLineUpgradeMessages('menu', now);
  if (command === 'reminder') return { type: 'text', text: REMINDER_ASK_TEXT };
  // ติดต่อซัพพอร์ต: the support LINE account when it is set (shared/support.ts), else the แจ้งปัญหา page, where the team answers
  // in the same thread (features/feedback).
  if (command === 'support') {
    const support = supportLineUrl();
    // One short line, then a small card with one button (owner, 2026-12-07, like other LINE accounts: "ช่องเล็กๆให้กด ติดต่อทีมงาน").
    if (support) return [
      { type: 'text', text: 'แจ้งปัญหา สอบถาม หรือเสนอไอเดีย คุยกับทีมงานได้โดยตรงทาง LINE ซัพพอร์ตครับ กดปุ่มด้านล่างเพื่อเพิ่มเพื่อนแล้วพิมพ์ได้เลย' },
      { type: 'flex', altText: 'ติดต่อทีมงาน Krarok', contents: { type: 'bubble', size: 'kilo',
        body: { type: 'box', layout: 'vertical', paddingAll: '12px', contents: [
          { type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', label: 'ติดต่อทีมงาน', uri: support } },
          ...secondaryLinkTo(lineAppLink('/feedback', 'แจ้งปัญหาในแอป')),
        ] } } },
    ];
    return lineCard({
      title: 'ติดต่อทีมงาน', subtitle: 'แจ้งปัญหา สอบถาม หรือเสนอไอเดีย', character: 'guide', altText: 'ติดต่อทีมงานซัพพอร์ต',
      body: [paragraph('เล่าปัญหาหรือคำถามในหน้าแจ้งปัญหา ทีมงานจะตอบกลับในหน้าเดียวกัน'),
        lineSection('คำถามเรื่องการใช้งานทั่วไป พิมพ์ถามเลขาในแชทนี้ได้ทันที')],
      footer: lineAppLink('/feedback', 'แจ้งปัญหา'), note: 'เปิดด้วยบัญชีที่คุณเชื่อมกับ LINE ไว้',
    });
  }
  if (command === 'extras') {
    const links = [
      { type: 'button', style: 'primary', height: 'sm', margin: 'md', color: C.accent, action: { type: 'message', label: 'ดูแพ็กเกจ Plus / Pro', text: 'แพ็กเกจ' } },
      ...(context.vaultOpen === false ? [] : secondaryLink('/line-documents', 'จัดเอกสารของฉัน')),
      ...secondaryLink('/invoice', 'ออกเอกสาร'),
      ...secondaryLink('/calendar', 'ตารางงาน'),
    ];
    return lineCard({
    title: 'ทำต่อในแอป', subtitle: 'เลือกเฉพาะสิ่งที่ต้องใช้ตอนนี้', character: 'guide', altText: context.vaultOpen === false ? 'ออกเอกสาร · ตารางงาน' : 'คลังเอกสาร · ใบ 50 ทวิ · ออกเอกสาร · ตารางงาน',
    body: links.length ? links : [paragraph('เมนูนี้ยังไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง')],
    note: 'เปิดด้วยบัญชีที่คุณเชื่อมกับ LINE ไว้',
    });
  }
  if (command === 'vault') return lineCard({
    title: 'เอกสารของฉัน', subtitle: 'แนบไฟล์และจัดให้ตรงงาน', character: 'document', altText: 'ดูไฟล์ที่จัดแล้ว และงานรอเอกสาร',
    body: [paragraph('ดูไฟล์ที่จัดแล้ว หรืองานรอเอกสาร เลือกงานแล้วแนบไฟล์ได้เลย'),
      lineSection('รองรับ PDF, JPG, PNG และ WEBP · ไม่เกิน 10 MB ต่อไฟล์')],
    footer: lineAppLink('/line-documents', 'เปิดเอกสารของฉัน'),
    note: 'การอัปโหลดใช้สิทธิ์ Pro ตามแพ็กเกจของบัญชี',
  });
  if (command === 'upload') return lineCard({
    title: 'ส่งเอกสารในแชทได้เลย', character: 'document', altText: 'ส่ง PDF หรือรูปในแชท แล้วเลือกประเภทกับงานที่เกี่ยวข้อง',
    body: [paragraph('แตะปุ่ม + ในแชทนี้แล้วส่ง PDF หรือรูปมาได้เลย ระบบจะเก็บเข้าคลังส่วนตัว จากนั้นเลือกประเภทและงานจากการ์ดตอบกลับ'),
      lineSection('รองรับ PDF, JPG, PNG และ WEBP · ไม่เกิน 10 MB ต่อไฟล์')],
    footer: lineAppLink('/line-documents', 'จัดเอกสารของฉัน'),
    note: 'ส่งจากบัญชี LINE ที่เชื่อมแล้ว · ใช้สิทธิ์ Pro',
  });
  // ออกเอกสาร (the menu tile): the kind is picked here, then เลขา asks the details one at a time (lineDocumentDraft.ts
  // starts on ออกใบเสนอราคา / ออกใบแจ้งหนี้ / ออกใบเสร็จ). The page in the app stays one tap away.
  if (command === 'invoice') return { ...lineCard({
    title: 'ออกเอกสาร', subtitle: 'เลือกประเภทด้านล่าง', character: 'document', altText: 'ออกใบเสนอราคา ใบแจ้งหนี้ หรือใบเสร็จ',
    body: [paragraph('เลือกประเภทเอกสารด้านล่าง เลขาจะถามรายละเอียดทีละข้อ แล้วเตรียมเอกสารให้ตรวจก่อนออก')],
    footer: lineAppLink('/invoice', 'เปิดหน้าเอกสาร'),
  }), quickReply: { items: [message('ใบเสนอราคา', 'ออกใบเสนอราคา'), message('ใบแจ้งหนี้', 'ออกใบแจ้งหนี้'), message('ใบเสร็จ', 'ออกใบเสร็จ')] } } as LineMessage;
  // บันทึก (the menu's big tile): what to record, then the questions one at a time (lineJobQuestions.ts), no form.
  if (command === 'record') return {
    type: 'text', text: 'จะบันทึกอะไรครับ เลือกด้านล่าง หรือพิมพ์มาเลยก็ได้ เช่น “งานตัดต่อ 3000” หรือ “ค่ากาแฟ 60”',
    quickReply: { items: [message('งาน / รายรับ', 'บันทึกงาน'), message('รายจ่าย', 'เพิ่มรายจ่าย')] },
  };
  // ส่งสลิป (the menu tile): the camera or the photo album straight from the chat; the picture is read as before.
  if (command === 'slip') return {
    type: 'text', text: 'ส่งรูปสลิปหรือใบเสร็จมาในแชทนี้ได้เลยครับ เลขาอ่านยอดแล้วเตรียมรายการให้ตรวจก่อนบันทึก',
    quickReply: { items: [{ type: 'action', action: { type: 'camera', label: 'ถ่ายรูป' } }, { type: 'action', action: { type: 'cameraRoll', label: 'เลือกรูป' } }] },
  };
  if (command === 'calendar') return lineCard({
    title: 'ตารางงาน', subtitle: 'ดูวันนัด วันส่งงาน และวันรับเงิน', character: 'reminder', scene: 'calendar', altText: 'เปิดตารางงานในแอป',
    body: [paragraph('ดูรายการตามวันในตารางงาน และเปิดงานที่ต้องการจัดการต่อได้เลย')],
    footer: lineAppLink('/calendar', 'เปิดตารางงาน'),
  });
  if (command === 'help') {
    const form = lineAppLink('/jobs?openAddJob=1', 'เพิ่มงานในแอป');
    return lineCard({
      title: 'เพิ่มงาน', character: 'working', altText: 'เปิดฟอร์มเพิ่มงานในแอปด้วยบัญชีที่เชื่อม LINE ไว้',
      body: [paragraph('เปิดฟอร์มเพิ่มงานในแอป กรอกข้อมูลงานและการรับเงินได้เลย')],
      footer: form, note: 'ใช้บัญชีที่คุณเชื่อมกับ LINE ไว้',
    });
  }

  // A job's withholding amount alone cannot establish whether its certificate is missing.
  // Keep the link useful while refusing to report false zeroes when vault metadata is absent.
  if (context.vaultFiles === undefined) return lineCard({
    title: 'ติดตามใบ 50 ทวิ', character: 'document', scene: 'wht50', altText: 'ดูงานที่รอใบ 50 ทวิและแนบเอกสารในแอป',
    body: [paragraph('ดูงานที่รอใบ 50 ทวิ แนบเอกสารให้ตรงงาน และรวมไฟล์ที่ได้รับแล้วในหน้าเดียว')],
    footer: lineAppLink('/line-documents?view=missing', 'ดูใบ 50 ทวิ'),
    note: 'เปิดหน้าในแอปเพื่อตรวจสถานะเอกสารล่าสุด',
  });
  const files = [...context.vaultFiles];
  const today = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const trackable = userJobs.filter(isWht50Trackable);
  const waiting = trackable.filter(job => wht50StatusOf(job, files) === 'waiting')
    .map(job => ({ job, days: wht50WaitingDays(job, today) }))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  return lineCard({
    title: 'ติดตามใบ 50 ทวิ', subtitle: 'งานที่บันทึกว่ารับเงินแล้วและมีหัก ณ ที่จ่าย', character: 'document', scene: 'wht50',
    altText: `รอใบ 50 ทวิ ${waiting.length} งาน`,
    metric: { label: 'ยังไม่มีไฟล์ใบ 50 ทวิแนบกับงาน', value: `${waiting.length} งาน`, note: `จาก ${trackable.length} งานที่ต้องติดตาม · ทุกปีในบัญชี` },
    body: waiting.length ? waiting.slice(0, MAX_LINE_ITEMS).map(({ job, days }) => lineJobItem({
      name: job.name, client: job.client, amount: 'รอเอกสาร', meta: days === null ? 'ไม่พบวันที่รับเงินจริง' : `รับเงินมาแล้ว ${days} วัน`,
    })) : [paragraph(trackable.length ? 'งานที่ต้องติดตามมีไฟล์ใบ 50 ทวิแนบครบแล้ว' : 'ยังไม่มีงานที่ต้องติดตามใบ 50 ทวิในขณะนี้')],
    footer: lineAppLink('/line-documents?view=missing', 'จัดการใบ 50 ทวิ'),
    note: waiting.length > MAX_LINE_ITEMS ? `แสดง ${MAX_LINE_ITEMS} จาก ${waiting.length} งาน · ดูทั้งหมดในแอป` : 'สถานะนี้ตรวจจากไฟล์ที่แนบ ยังไม่ได้ตรวจเนื้อหาหรือยอดในเอกสาร',
  });
}
