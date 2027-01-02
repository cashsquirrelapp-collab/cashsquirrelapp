import type { LineMessage, LineQuickReply } from './line.js';
import { LINE_BRICK, LINE_CARD_COLORS as C, lineAppLink, lineCard, lineValueRow, type LineCardTheme } from './lineCards.js';
import { helloHero } from './lineHello.js';
import { LINE_TITLE_IMAGES, type LineTitleKey } from './lineTitleImages.js';
import { WEEK_TRIAL_DAYS } from '../../../shared/trial.js';
import { LINE_JOB_EXAMPLES } from './lineEntryRouting.js';
import { encodeTry, greetingHeader, greetingTile, SHEETS_TILE, type TryDraft, type UseType } from './lineTry.js';

// Cards for connecting and disconnecting LINE (owner, 2026-10-22): a warm welcome in the voice of the
// squirrel secretary, and a clear notice when the connection ends. Every line states what is true for
// this account: every account records in LINE (since 2026-12-03), and the 08:00 reminder also needs its
// switch on in Settings. No plans on it (owner, 2026-12-08: no Pro offer in the first days).

/** A feature with its one-line explanation, stacked so neither is squeezed. */
function feature(title: string, detail: string) {
  return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'lg', contents: [
    { type: 'text', text: title, size: 'sm', weight: 'bold', color: C.text, wrap: true },
    { type: 'text', text: detail, size: 'xs', color: C.muted, wrap: true },
  ] };
}

/**
 * Right after a chat is linked, in the greeting's look (owner, 2026-11-13, design C with the office buildings): the band,
 * what to do with its icons, the sheet line where the Sheets features are shown, and the plan's button.
 */
export function buildLineWelcome(options: { pro: boolean; sheets?: boolean; quickReply?: LineQuickReply }): LineMessage {
  // `pro`: the account was read (every account chats since 2026-12-03); if not, the same card without the quick replies.
  const footer = lineAppLink('/jobs?openAddJob=1', 'เพิ่มงานในแอป');
  const card: LineMessage = { type: 'flex', altText: 'ยินดีต้อนรับครับ เชื่อมต่อ LINE กับ Krarok เรียบร้อยแล้ว', contents: {
    type: 'bubble', size: 'mega', styles: { body: { backgroundColor: '#FFFFFF' }, footer: { backgroundColor: '#FFFFFF' } },
    header: greetingHeader('ยินดีต้อนรับครับ', 'เชื่อมต่อ LINE เรียบร้อยแล้ว'),
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '10px', contents: [
      { type: 'text', text: 'ผมคือเลขากระรอก ผู้ช่วยดูแลงานและรายรับของคุณ มีอะไรให้ช่วย พิมพ์บอกได้เลยครับ', size: 'sm', color: C.text, wrap: true, margin: 'md' },
      greetingTile('working', 'บันทึกงาน', `พิมพ์ “${LINE_JOB_EXAMPLES[0]}” แล้วตรวจก่อนบันทึก`),
      greetingTile('reminder', 'เตือนรับเงิน', 'แจ้งเวลา 08:00 เมื่อมีงานใกล้ถึงกำหนดรับเงิน เปิดได้ในหน้าตั้งค่า'),
      greetingTile('report', 'ดูภาพรวม', 'พิมพ์ “สรุปเดือนนี้” หรือ “รอรับเงิน”'),
      ...(options.sheets ? [SHEETS_TILE()] : []),
    ] },
    ...(footer ? { footer: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '0px', contents: [
      { type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', ...footer } },
    ] } } : {}),
  } } as LineMessage;
  return options.pro && options.quickReply ? { ...card, quickReply: options.quickReply } as LineMessage : card;
}

// A chat without an account (owner, 2026-11-15: "เวลาคนแอดไลน์ไปแล้วมึงควรแบบขึ้นข้อความทักหาเขาว่าเราคืออะไร ... สอนวิธีการ
// ล็อกอิน ... เวลาเขาทักไปไม่ว่าจะเป็นอะไร ... ให้เขาเชื่อมต่อก่อน"): adding the OA brings one card that says what Krarok is
// and how to connect, step by step; anything sent before connecting (words, a sticker, a picture, a file) brings the
// connect-first card. With sign-up in LINE on, both open the sign-up page inside LINE (LIFF ?start=1) or its
// มีบัญชีอยู่แล้ว screen (?link=1); with it off, the website and the 16-character code from Settings.

type Link = { label: string; uri: string };
/** The buttons that connect a chat: เริ่มใช้งาน, and มีบัญชีอยู่แล้ว where it opens inside LINE. A record typed before
 * connecting rides in the sign-up link (keep) and is saved as the first record (lineSignup.ts). */
export function connectLinks(options: { liffId?: string; signup: boolean; tried?: TryDraft | null; use?: UseType | null }): { start?: Link; existing?: Link } {
  if (!options.signup || !options.liffId) return { start: lineAppLink('/login', 'สมัครหรือเข้าสู่ระบบบนเว็บ') };
  const params = new URLSearchParams({ start: '1', ...(options.tried ? { keep: encodeTry(options.tried) } : {}), ...(options.use ? { use: options.use } : {}) });
  return {
    start: { label: 'เริ่มใช้งาน', uri: `https://liff.line.me/${options.liffId}?${params}` },
    existing: { label: 'มีบัญชีอยู่แล้ว · เข้าสู่ระบบ', uri: `https://liff.line.me/${options.liffId}?start=1&link=1` },
  };
}

/** One step of connecting: its number in a CI circle, what to do, and one line on it. */
function connectStep(number: number, title: string, detail: string) {
  return { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', contents: [
    { type: 'box', layout: 'vertical', flex: 0, width: '24px', height: '24px', cornerRadius: '999px', backgroundColor: C.accent, justifyContent: 'center', alignItems: 'center',
      contents: [{ type: 'text', text: String(number), size: 'xs', weight: 'bold', color: '#FFFFFF', align: 'center' }] },
    { type: 'box', layout: 'vertical', flex: 1, contents: [
      { type: 'text', text: title, size: 'sm', weight: 'bold', color: C.text, wrap: true },
      { type: 'text', text: detail, size: 'xs', color: C.muted, wrap: true },
    ] },
  ] };
}

/** The steps for this way in, and the line for an account made on the website. */
function connectSteps(signup: boolean) {
  return signup ? {
    steps: [
      connectStep(1, 'กด เริ่มใช้งาน ด้านล่าง', 'หน้าเริ่มใช้งานเปิดในแชทนี้ ใช้บัญชี LINE ไม่ต้องใช้อีเมล'),
      connectStep(2, 'ใส่ชื่อและประเภทงาน', 'เสร็จแล้วกลับมาพิมพ์บอกเลขาในแชทนี้ได้เลย'),
    ],
    existing: 'มีบัญชีบนเว็บอยู่แล้ว กด มีบัญชีอยู่แล้ว แล้วเข้าสู่ระบบด้วยอีเมลและรหัสผ่านเดิม ถ้าสมัครด้วย Google ให้ขอรหัส 16 ตัวที่ ตั้งค่า › เชื่อมต่อ LINE บนเว็บ แล้วส่งมาที่แชทนี้',
  } : {
    steps: [
      connectStep(1, 'สมัครหรือเข้าสู่ระบบบนเว็บ', 'กดปุ่มด้านล่างเพื่อเปิดเว็บ Krarok'),
      connectStep(2, 'ไปที่ ตั้งค่า › เชื่อมต่อ LINE', 'กดขอรหัสเชื่อมต่อ จะได้รหัส 16 ตัว'),
      connectStep(3, 'ส่งรหัสมาที่แชทนี้', 'เชื่อมต่อเสร็จแล้วพิมพ์บอกเลขาได้เลย'),
    ],
    existing: '',
  };
}

/** The buttons under a card: เริ่มใช้งาน first, มีบัญชีอยู่แล้ว under it in grey. */
function connectFooter(links: { start?: Link; existing?: Link }) {
  const buttons = [
    ...(links.start ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', ...links.start } }] : []),
    ...(links.existing ? [{ type: 'button', style: 'secondary', color: C.subtle, height: 'sm', action: { type: 'uri', ...links.existing } }] : []),
  ];
  return buttons.length ? { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', contents: buttons } : undefined;
}

// The greeting as a tour (owner, 2026-11-15: "ข้อความทักทายในไลน์มันไม่มีความน่าสนใจแม้แต่นิดเดียวเลย"): one short hello,
// then cards to swipe, each showing one thing เลขา does with a real example instead of a list, in its own colour from the
// card family and its own official mascot pose. The first card says who we are and has the button; the last one teaches
// connecting. Every card can start. With sign-up in LINE on, the examples on the first card can be tapped: the words are
// sent, and the connect-first card keeps them as the first record.

/** Words a person sends, as a chat bubble on the right; tapping sends them (sign-up in LINE only). */
function said(text: string, tap = false) {
  return { type: 'box', layout: 'horizontal', margin: 'md', contents: [
    { type: 'filler' },
    { type: 'box', layout: 'vertical', flex: 0, cornerRadius: '14px', backgroundColor: C.subtle, paddingTop: '7px', paddingBottom: '7px', paddingStart: '12px', paddingEnd: '12px',
      contents: [{ type: 'text', text, size: 'sm', weight: 'bold', color: C.text, wrap: true }],
      ...(tap ? { action: { type: 'message', label: text.slice(0, 20), text } } : {}) },
  ] };
}
/** What เลขา makes of it: a small white card with a line of label, then rows. */
function made(label: string, rows: unknown[], done?: string) {
  return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', cornerRadius: '12px', borderWidth: '1px', borderColor: C.border, paddingAll: '12px', contents: [
    { type: 'text', text: label, size: 'xxs', weight: 'bold', color: C.muted, wrap: true },
    ...rows,
    ...(done ? [{ type: 'text', text: done, size: 'xxs', weight: 'bold', color: C.positive, wrap: true, margin: 'sm' }] : []),
  ] };
}
function pair(left: string, right: string, opts: { color?: string; bold?: boolean } = {}) {
  return { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
    { type: 'text', text: left, size: 'sm', color: opts.bold ? C.text : C.muted, weight: opts.bold ? 'bold' : 'regular', flex: 1, wrap: true },
    { type: 'text', text: right, size: 'sm', weight: 'bold', color: opts.color ?? C.text, flex: 0, align: 'end' },
  ] };
}
const caption = (text: string) => ({ type: 'text', text, size: 'xs', color: C.muted, wrap: true, margin: 'lg' });
/** A document in its own colour (orange → rust → espresso, as their LINE cards): its square, its name and one line. */
function documentStep(color: string, name: string, detail: string) {
  return { type: 'box', layout: 'horizontal', spacing: 'md', margin: 'md', alignItems: 'center', contents: [
    { type: 'box', layout: 'vertical', flex: 0, width: '10px', height: '30px', cornerRadius: '4px', backgroundColor: color, contents: [] },
    { type: 'box', layout: 'vertical', flex: 1, contents: [
      { type: 'text', text: name, size: 'sm', weight: 'bold', color: C.text, wrap: true },
      { type: 'text', text: detail, size: 'xs', color: C.muted, wrap: true },
    ] },
  ] };
}

/** One card of the tour in the card family's look, with the button that starts. */
function tourCard(look: { theme: LineCardTheme; title: LineTitleKey }, subtitle: string, body: unknown[], footer?: unknown) {
  const card = lineCard({ title: LINE_TITLE_IMAGES[look.title].words, subtitle, altText: subtitle, body, look }) as LineMessage & { contents: Record<string, unknown> };
  if (footer) card.contents.footer = footer;
  return card.contents;
}

// The greeting cards since 2026-12-04 (owner: "UI ที่กูทำมาตั้งเยอะตั้งแยะ ... เอามาลง"): the pictures the owner approved on
// the design canvas (ต้อนรับใน LINE แบบใหม่ › ชุดใช้ภาพจริง), each built from real screens of the app and LINE with sample
// data, rendered to /line/tour-v4/*.jpg (2026-12-07: phones show the new app screens; v4 2026-12-11: the name reads Krarok, a new folder so LINE does not keep the old copies). The words under each picture are LINE
// text so they stay sharp; every card can start.
const TOUR_V2: { file: string; title: string; text: string; wide?: boolean }[] = [
  { file: 'welcome-finance', title: 'เลขาการเงินใน LINE', text: 'จดในแชต ดูสรุปในแอป ข้อมูลชุดเดียวกัน ปัดดูว่าเลขาทำอะไรได้บ้าง', wide: true },
  { file: 'record', title: 'บันทึกงาน รายรับ รายจ่าย', text: 'กดปุ่ม "บันทึก" ในเมนู ฟอร์มเดียวสลับได้ทั้งงาน/รายรับ และรายจ่าย กรอกแล้วกดบันทึกก็เสร็จ' },
  { file: 'slip', title: 'ส่งสลิป เอกสาร ผ่านเลขากระรอก', text: 'กดปุ่ม "ส่งสลิป" ในเมนู เลือกสลิปหรือ PDF ได้ครั้งละ 5 ไฟล์ เลขาอ่านแล้วตอบว่าบันทึกอะไรไปบ้าง' },
  { file: 'documents', title: 'ใบเสนอราคา ใบเสร็จ ออกในแชต', text: 'บอกชื่อลูกค้ากับยอด ได้ PDF พร้อมส่ง คิด VAT และหัก ณ ที่จ่ายให้' },
  { file: 'morning', title: 'เตือนทุกเช้า 08:00', text: 'ทุกเช้า 08:00 บอกงานที่ต้องส่งและเงินที่เลยกำหนด ต้นเดือนส่งสรุปเงินและใบ 50 ทวิที่ยังรอ' },
  { file: 'sheet', title: 'ลงชีตของคุณให้เอง', text: 'ใช้ Google Sheets หรือ Excel อยู่แล้วก็ได้ บันทึกในแชตแล้วขึ้นในชีต' },
  { file: 'vault', title: 'เก็บเอกสารไว้ที่เดียว', text: 'ใบ 50 ทวิ สัญญา สลิป แยกหมวดให้ ค้นได้จากชื่อไฟล์ งาน หรือลูกค้า' },
  { file: 'wht50', title: 'ติดตามใบ 50 ทวิ', text: 'รู้ว่าภาษีที่ถูกหักไปมีหลักฐานแล้วเท่าไร ใบไหนยังไม่ได้ กดแนบใบจากรายการได้เลย' },
  { file: 'report', title: 'สรุปรายได้เป็นรายงาน', text: 'ดูรายได้ จำนวนงาน และลูกค้า แยกตามช่วงเวลา ส่งออกเป็นไฟล์ได้' },
  { file: 'jobs', title: 'งานทุกชิ้น ดูในแอป', text: 'งานที่รอรับเงิน งานที่เลยกำหนด ยอดรอรับสุทธิ ครบในหน้าเดียว' },
];

/** One greeting card: its picture, its line in LINE's own text, and the start button (the first also มีบัญชีอยู่แล้ว). */
function pictureCard(card: typeof TOUR_V2[number], footer: unknown) {
  const picture = lineAppLink(`/line/tour-v4/${card.file}.jpg`)?.uri;
  return {
    type: 'bubble', size: 'mega',
    ...(picture ? { hero: { type: 'image', url: picture, size: 'full', aspectRatio: card.wide ? '330:420' : '300:420', aspectMode: 'cover' } } : {}),
    body: { type: 'box', layout: 'vertical', paddingAll: '16px', spacing: 'sm', contents: [
      ...(picture ? [] : [{ type: 'text', text: card.title, size: 'lg', weight: 'bold', color: C.accent, wrap: true }]),
      { type: 'text', text: card.text, size: 'sm', color: C.muted, wrap: true },
    ] },
    ...(footer ? { footer } : {}),
  };
}

export function buildLineHello(options: { liffId?: string; signup: boolean; sheets?: boolean }): LineMessage[] {
  const links = connectLinks({ liffId: options.liffId, signup: options.signup });
  const { steps, existing } = connectSteps(options.signup);
  // Owner, 2026-12-05 ("ปุ่มกดหลายปุ่ม ... เหลือไว้แค่อันเดียว"): the first card keeps only เริ่มใช้งานฟรี; มีบัญชีอยู่แล้ว is on the
  // sign-up page itself (LineStartPage).
  const cards: unknown[] = TOUR_V2.map((card, index) => pictureCard(card, index === 0
    ? connectFooter({ start: links.start ? { ...links.start, label: options.signup ? 'เริ่มใช้งานฟรี' : links.start.label } : undefined })
    // The buttons on the first card only (owner, 2026-12-04: "หน้าที่สองจนถึงหน้าสุดท้าย ปุ่มเริ่มใช้งาน ตัดออกให้หมด").
    : undefined));
  // Without sign-up in LINE, the last card still teaches the website's way in (the 16-character code).
  if (!options.signup) cards.push(tourCard({ theme: 'espresso', title: 'start' }, 'เชื่อมต่อบัญชี 3 ขั้นตอน', [
    ...steps,
    ...(options.sheets ? [SHEETS_TILE()] : []),
    ...(existing ? [caption(existing)] : []),
  ], connectFooter(links)));
  // The welcome card first (owner, 2026-12-04: "ป้ายใหญ่ ๆ แบบเต็ม ... ขึ้นตรงกลางเวลาแอด", then a competitor's greeting as
  // the layout: "ให้ขึ้นแบบนี้"): a full-width bubble, a wide picture of who we are (artifacts/line-onboarding/welcome-banner),
  // two short paragraphs and one big start button; the picture starts too. The ten picture cards follow.
  const sign = lineAppLink('/line/tour-v4/welcome-hero.jpg')?.uri;
  const startLink = links.start ? { ...links.start, label: options.signup ? 'เริ่มใช้งานฟรี' : links.start.label } : undefined;
  const welcome = { type: 'flex', altText: 'พิมพ์มา เลขาจดให้ รายรับ รายจ่าย สลิป ใบเสร็จ จบในแชท LINE นี้ ทดลองฟรี 7 วัน ไม่ต้องใช้อีเมล', contents: {
    type: 'bubble', size: 'giga',
    ...(sign ? { hero: { type: 'image', url: sign, size: 'full', aspectRatio: '1040:600', aspectMode: 'cover', ...(startLink ? { action: { type: 'uri', ...startLink } } : {}) } } : {}),
    // The picture alone, filling the bubble like a cover (owner, 2026-12-05: "ลบข้อความสีขาวออก ... เป็นรูปสี่เหลี่ยมเต็มช่อง ...
    // เหมือนปกพาดหัว"); words only when the picture cannot be served.
    ...(sign ? {} : { body: { type: 'box', layout: 'vertical', paddingAll: '20px', contents: [
      { type: 'text', text: 'พิมพ์มา เลขาจดให้', size: 'xl', weight: 'bold', color: C.accent, wrap: true },
    ] } }),
    // No button on the welcome (owner, 2026-12-05: "ตรงที่บอกว่าพิมพ์มาเลขาจดให้ ... เอาปุ่มเริ่มต้นใช้งานฟรีออก"); the picture
    // still opens sign-up, and the first card of the tour has the button.
  } };
  return [
    welcome,
    { type: 'flex', altText: 'ปัดดูว่าเลขากระรอกช่วยอะไรได้บ้าง แล้วกดเริ่มใช้งานฟรี', contents: { type: 'carousel', contents: cards } },
  ] as LineMessage[];
}

const bahtText = (amount: number) => `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;

/**
 * Anything from a chat without an account: connect first. No AI is called and nothing is stored; a record typed as
 * "ข้าวมันไก่ 50" is shown and kept with the sign-up, so it is saved as the first record.
 */
export function buildConnectFirst(options: { liffId?: string; signup: boolean; tried?: TryDraft | null; use?: UseType | null }): LineMessage[] {
  // Owner, 2026-12-05 ("ต้องเชื่อมต่อคือต้องเชื่อมต่ออะไร ... เอาการ์ดออก ... ตอบกลับเป็นข้อความ", then "เอาข้อความแยกกับปุ่ม"): a
  // plain text message, the way a person answers, then the เริ่มใช้งาน button on its own; the record typed before signing up
  // is still kept and saved.
  const tried = options.signup ? options.tried ?? null : null;
  const links = connectLinks({ liffId: options.liffId, signup: options.signup, tried, use: options.use });
  const keep = tried ? `${tried.name} ${bahtText(tried.amount)} ที่พิมพ์มา จะบันทึกให้ทันทีเมื่อสมัครเสร็จ` : '';
  const text = options.signup
    ? ['ขอให้สมัครใช้งานก่อนนะครับ แตะ เริ่มใช้งาน ด้านล่าง ใช้บัญชี LINE นี้สมัครได้เลย ไม่ต้องใช้อีเมล', keep].filter(Boolean).join('\n\n')
    : 'ขอให้สมัครใช้งานบนเว็บก่อนนะครับ แล้วเชื่อม LINE ที่ ตั้งค่า › เชื่อมต่อ LINE จากนั้นพิมพ์บอกเลขาในแชทนี้ได้ทันทีครับ';
  const start = links.start;
  return [
    { type: 'text', text },
    ...(start ? [{ type: 'flex', altText: `แตะ ${start.label} เพื่อสมัครใช้งาน`, contents: {
      type: 'bubble', size: 'kilo',
      body: { type: 'box', layout: 'vertical', paddingAll: '12px', contents: [
        { type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', ...start } },
      ] },
    } }] : []),
  ] as LineMessage[];
}

/** ใช้งานเลย on the welcome card carries the person's own words, so they are answered without being typed again. LINE allows
 *  300 characters in a tap. */
export const BEGIN_PREFIX = 'begin:';
export const BEGIN_WORDS_MAX = 290;

/**
 * The welcome of a chat without an account: one card, the big picture first (owner, 2026-12-24: "ขึ้นภาพกราฟิกยินดีต้อนรับอันใหญ่ๆมาก่อน ... มีเงื่อนไข
 * รายละเอียดให้เขาอ่านนิดๆหน่อยแล้วให้เขาเริ่มใช้งานได้เลย"), the short terms with protections first, and one button to the page where the name is typed
 * and the squirrel greets them ("เข้าไปมันจะมีเว็บไซต์ปุ๊บแล้วก็ให้พิมพ์ชื่อ ... แล้วเข้าไลน์เลย"). Writing in the chat is a start too: nobody has to press it.
 * Without the LINE page the name is asked in the chat (lineName.ts). `agree`: someone who added the account before this card
 * existed, and wrote before seeing the terms; one button agrees and sends their words on. `linked`: someone with an account
 * who added LINE again.
 */
export const LINE_IS_PRO_TEXT = 'LINE เป็นฟังก์ชันของแพ็กเกจ Pro ส่วนบนเว็บใช้งานได้ฟรี';
export function buildLineNotice(options: { liffId?: string; agree?: { words: string | null; file?: boolean } | null; linked?: boolean }): LineMessage {
  const picture = helloHero('welcome');
  const site = (path: string, label: string) => lineAppLink(path, label);
  const terms = site('/terms.html', 'เงื่อนไขการใช้งาน'), privacy = site('/privacy.html', 'ความเป็นส่วนตัว');
  const line = (text: string) => ({ type: 'box', layout: 'horizontal', spacing: 'sm', contents: [
    { type: 'text', text: '•', size: 'xs', color: C.muted, flex: 0 },
    { type: 'text', text, size: 'xs', color: C.muted, wrap: true, flex: 1 },
  ] });
  const link = (action: Link) => ({ type: 'text', text: action.label, size: 'xs', color: C.accent, align: 'center', flex: 1, action: { type: 'uri', ...action } });
  const { agree, linked } = options;
  const lead = linked ? 'บัญชีและรายการเดิมของคุณยังอยู่ครบ\nพิมพ์บอกเลขาต่อในแชทนี้ได้เลย' : !agree ? 'ตั้งชื่อให้เลขาเรียก แล้วใช้งานในแชทนี้ได้เลย'
    : `อ่านข้อตกลงสั้น ๆ แล้วแตะ ใช้งานเลย${agree.file ? '\nจากนั้นส่งไฟล์มาอีกครั้งได้เลย' : ''}`;
  const page = options.liffId && !linked ? `https://liff.line.me/${options.liffId}?start=1` : null;
  // LINE refuses a footer with nothing in it.
  const buttons = [
    ...(agree ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm',
      action: { type: 'postback', label: 'ใช้งานเลย', data: `${BEGIN_PREFIX}${agree.words ?? ''}`, displayText: 'ใช้งานเลย' } }] : []),
    ...(page && !agree ? [{ type: 'button', style: 'primary', color: C.accent, height: 'sm', action: { type: 'uri', label: 'ตั้งชื่อและเริ่มใช้งาน', uri: page } }] : []),
    ...(page ? [{ type: 'text', text: 'มีบัญชีบนเว็บอยู่แล้ว', size: 'sm', color: C.accent, align: 'center', margin: 'md',
      action: { type: 'uri', label: 'มีบัญชีบนเว็บอยู่แล้ว', uri: `${page}&link=1` } }] : []),
  ];
  return { type: 'flex', altText: 'ยินดีต้อนรับครับ พิมพ์คุยกับเลขาในแชทนี้ได้เลย', contents: {
    type: 'bubble', size: 'giga',
    ...(picture ? { hero: picture } : {}),
    body: { type: 'box', layout: 'vertical', paddingAll: '20px', paddingTop: '14px', paddingBottom: '12px', contents: [
      // Kept short: with LINE's menu open the whole card should still be in sight. The picture says it already.
      ...(picture ? [] : [{ type: 'text', text: 'ยินดีต้อนรับครับ', size: 'lg', weight: 'bold', color: C.text, wrap: true }]),
      { type: 'text', text: lead, size: 'md', weight: 'bold', color: C.text, wrap: true },
      { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'sm', contents: [
        // Said at once (owner, 2027-01-02: "พอคนแอด LINE กระรอก ให้บอกเลยว่า LINE เป็นฟังก์ชันแยก อยู่ใน Pro"). Someone with an account may be
        // one of those who keep LINE free, so it is not said to them here; services/lineSales.ts answers the others.
        ...(linked ? [] : [line(`${LINE_IS_PRO_TEXT} สมาชิกใหม่ใช้ Pro ได้ฟรี ${WEEK_TRIAL_DAYS} วัน`)]),
        line('ข้อมูลของคุณใช้เพื่อตอบคุณเท่านั้น ไม่ถูกนำไปฝึก AI'),
        line('รายการที่บันทึก แก้ไขหรือลบได้ทุกเมื่อ'),
        line(linked ? 'การใช้งานเป็นไปตามเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว' : `${agree ? 'เมื่อแตะ ใช้งานเลย' : 'เมื่อเริ่มใช้งานหรือเริ่มคุย'} เลขาเปิดบัญชีให้ด้วย LINE นี้ และถือว่ายอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว`),
      ] },
      ...(terms && privacy ? [{ type: 'box', layout: 'horizontal', spacing: 'md', margin: 'sm', contents: [link(terms), link(privacy)] }] : []),
    ] },
    ...(buttons.length ? { footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '20px', paddingTop: '0px', paddingBottom: '14px', contents: buttons } } : {}),
  } } as LineMessage;
}

export function buildLineDisconnected(): LineMessage {
  return lineCard({
    title: 'ยกเลิกการเชื่อมต่อแล้ว', subtitle: 'LINE นี้ไม่ได้เชื่อมกับบัญชีแล้ว', character: 'disconnected',
    altText: 'ยกเลิกการเชื่อมต่อ LINE กับ Krarok แล้ว',
    body: [
      { type: 'text', text: 'ขอบคุณที่ให้เลขากระรอกได้ดูแลครับ', size: 'sm', color: C.text, wrap: true },
      lineValueRow('การแจ้งเตือน', 'หยุดส่งทาง LINE แล้ว', { bold: false }),
      lineValueRow('ข้อมูลในแอป', 'อยู่ครบ ไม่มีการลบ', { bold: false }),
    ],
    note: 'ต้องการเชื่อมต่ออีกครั้ง ไปที่ ตั้งค่า > เชื่อมต่อ LINE ในแอป',
    footer: lineAppLink('/settings', 'เปิดหน้าตั้งค่า', 'web'),
  });
}
