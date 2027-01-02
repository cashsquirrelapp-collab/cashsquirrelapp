---
version: 1
name: Krarok design system
description: >-
  A calm, formal finance assistant for Thai freelancers, business owners and their accountants: a warm near-white
  canvas, white content cards with hairline borders, charcoal type in IBM Plex Sans Thai, and one CI orange reserved
  for เลขากระรอก (the assistant) and the single primary action on a screen. Frosted glass is chrome only. It must
  read like an iOS system app or a bank, never like a toy or a game.
updated: 2026-10-27
colors:
  # Light values. Code tokens in brackets; several legacy names do not match their colour (see "Colour tokens").
  brand-orange: "#E65F2B"      # [--blue-acc, --asx-accent] CI orange: เลขา identity, the one primary action
  brand-orange-text: "#C24A16" # [--asx-accent-text] orange text and icons on light surfaces (AA on white)
  brand-orange-hover: "#D35221"
  rust: "#A63F1B"              # [--pink-acc] CI rust: overdue, danger text, the overview hero band
  caramel: "#C17817"           # [--yellow-acc] CI caramel: due soon, warnings
  cream: "#FFF1E8"             # [--asx-cream] orange tint: เลขา's own surfaces, icon tiles, the user's bubble
  ink: "#1C1917"               # [--text] all primary text
  muted: "#7D7772"             # [--muted] labels, captions, metadata
  canvas: "#FAFAF9"            # [--bg] page canvas inside the page card
  shell: "#F1EFEB"             # [--shell-bg] the wash behind the page card and the sidebar
  surface: "#FFFFFF"           # [--white] cards, inputs
  faint: "#F3F2F0"             # [--faint] hover, subtle fills
  hairline: "#E5E3DF"          # [--border] 1px borders and dividers
  income: "#12804F"            # [--asx-income] money in, success ("บันทึกแล้ว")
  expense: "#C43A3A"           # [--asx-expense] money out, failure
  warning: "#8A5A0B"           # [--asx-amber] on warning-bg "#FDF6EC"
colors-dark:
  brand-orange: "#F07440"
  brand-orange-text: "#FFA473"
  rust: "#FA7E52"
  caramel: "#F2B76B"
  cream: "rgba(255,164,115,0.14)"
  ink: "#F2F0ED"
  muted: "#9A968F"
  canvas: "#17181B"
  shell: "#0E0F11"
  surface: "#212226"
  faint: "#2A2B2F"
  hairline: "#34353A"
  income: "#4ADE80"
  expense: "#F19A9A"
  warning: "#F2B76B"
colors-dark-onyx:              # computers and iPads (744px and wider) in dark mode since 2026-10-30; phones keep colors-dark
  ink: "#F5F2EE"
  muted: "#8F8A85"
  canvas: "#000000"
  shell: "#000000"
  surface: "#0A0A0B"
  faint: "#141416"
  hairline: "rgba(255,255,255,0.075)"
  # brand-orange, rust, cream, income, expense and warning are the colors-dark values: CI stays as it is
typography:
  ui: "'IBM Plex Sans Thai', 'IBM Plex Sans', system-ui, sans-serif"     # every page
  brand: "'Prompt', 'IBM Plex Sans Thai', sans-serif"                     # wordmark
  assistant: "'IBM Plex Sans Thai Looped', 'IBM Plex Sans', var(--font-sans)"  # เลขา on every device (2026-10-27)
  numbers: "font-variant-numeric: tabular-nums on every amount, date and count that lines up"
  weights: [400, 500, 600]      # 700+ only in the logo wordmark
  thai-line-height-min: 1.45    # body text 1.6-1.65
radius:
  page-card: 28px      # the computer/iPad page card
  sidebar: 20px        # concentric with the page card (28 - 8)
  chat-card: 20px     # direction A (owner, 2026-10-27)
  chat-group: 14px     # the grey group of rows inside a chat card
  control: 10px        # buttons, inputs, selects (.ui-button, .ui-input)
  icon-tile: 9px
  pill: 999px          # chips, segmented controls, quick replies only
spacing: [4, 8, 12, 16, 20, 24, 32]
---

# Krarok design system (DESIGN.md)

Read this before changing anything people see. The owner's words always win over this file; when they ask for
something new, update this file in the same change. Rules marked **(owner)** were set by the owner and need the
owner's approval to change.

## 1. Visual theme and atmosphere

- Formal and calm, like iOS system apps (Settings, Wallet) or a bank. **(owner, 2026-10-24)** "Not a toy, not a
  game." Grouped lists, quiet chrome, the content is the hero.
- Audience: Thai freelancers, small-business owners and the accountants who check their books. Figures must be
  readable at a glance and never ambiguous.
- Warm neutrals with one orange. Depth comes from surfaces (white on warm wash), not from heavy shadows.
- **Liquid glass is chrome only (owner, 2026-10-23):** the sidebar, menus, toasts, the phone's bottom capsule and the
  floating เลขา window. Content cards are solid. On a dressed board, whatever lies on the picture is clear glass (`--lq-*` in index.css, 2026-12-22).
  On computers and iPads the full เลขา chat has the same glass on its four start cards, the message box and the history (owner, 2026-12-23:
  "กูแค่ให้มึงทำ liquid card เฉยๆ"), over a soft light behind the cards; its places, sizes, words, greeting and squirrel stay as they were.
- No glows, neon, gradient text, emoji as icons, or decorative gradients on content. The sanctioned gradients are the
  overview's rust hero band, the LINE card header, the chat greeting heading (CI rust, orange and caramel since
  2026-10-29), the Pro arrival's greeting (เลขา's looped type in a warm pastel, cream and peach into the orbs' rose,
  2026-10-29), the Welcome Onboarding greeting in CI colours (2026-10-28) and the plans page (design F, 2026-10-29:
  see "Plans page").

## 2. Colour and roles

| Role | Use it for | Never for |
| --- | --- | --- |
| brand-orange | เลขากระรอก, the one primary button on a screen or card, the active nav item | decoration, section backgrounds, a second button |
| rust | overdue, destructive confirmations, the overview hero | positive states |
| caramel / warning | due soon, "ใกล้ครบกำหนด", soft warnings | errors |
| income (green) | money in, "บันทึกแล้ว", paid | brand accents, buttons |
| expense (red) | money out, failures | warnings that are not failures |
| ink / muted | all text; muted for labels and captions | coloured text on coloured fills |

- Text on a tinted fill uses the darkest shade of the same family (orange text on cream, green on green tint).
- Never use opacity to mute text; use `muted`.
- Every colour is defined for light and dark. Dark mode is a designed palette, not an inversion.
- Onyx (owner, 2026-10-30: "ดำไปเลย เท่ๆ หรูๆ ... อันไหนที่เป็น CI ก็คง CI ไว้ ... การ์ดสีส้มให้เป็นสีส้มเต็มไปเลย ...
  มือถือไม่ต้องเปลี่ยน"): on computers and iPads dark mode is pure black with black cards, hairline edges and a faint top
  sheen; the page card and the full chat card have a hairline and no glow. Everything in the CI keeps its colour: the
  orange money card stays fully orange, buttons, the active menu, tabs, chips and accents are unchanged. Phones (under
  744px) keep `colors-dark` exactly (checked pixel for pixel). The block is at the end of `frontend/src/index.css`; the
  fixed dark greys components use as surfaces (neutral/stone 900/950 by token, neutral-800 and #141518-type fills as
  same-weight utilities) follow the black while their hover colours still apply. New components use the tokens, not
  fixed dark greys.
- Light and dark by the clock or by hand (owner, 2026-10-30), `shared/themeSchedule.ts`: Settings › การแสดงผล offers
  อัตโนมัติตามเวลา (two times: เริ่มโหมดมืด, กลับเป็นโหมดสว่าง; 18:00 / 06:00 unless changed), สว่างตลอด, มืดตลอด. The choice
  is kept in the account's own settings (`settings.theme`, every device) and on the device. Accounts from before keep
  18:00 / 06:00; a new account (from 30 Oct 2569) stays light all night until it chooses. From 18:00 a new account gets one
  tip (`app/ThemeTip.tsx`; bottom centre on computers, top on phones): ใช้โหมดมืดตอนกลางคืน / ตั้งเวลาเอง (opens the sheet) /
  ใช้โหมดสว่างต่อ; any answer is kept and it never shows again. The sun / moon button holds until the next switch
  (automatic) or becomes the choice (by hand).

### Colour tokens (legacy names)

The CSS tokens kept older names: `--blue-acc` is the CI **orange**, `--pink-acc` is **rust**, `--yellow-acc` is
**caramel**, `--purple-acc` is a brown. Use the role, not the name, when choosing one. Chat surfaces use the
`--asx-*` set in `frontend/src/features/assistant/assistant.css`.

## 3. Typography

- UI: IBM Plex Sans Thai (with IBM Plex Sans for Latin and digits), the CI type. Brand: Prompt, for the wordmark only.
  Everything of เลขา (the full chat, the floating window, the phone sheet, the pill, the folded squirrel and their menus)
  is in the CI family's looped cut, IBM Plex Sans Thai Looped, on every device (owner, 2026-10-27: "ฟอนต์ยังไม่ตรง CI",
  "ทำในมือถือด้วยนะ", then "เปลี่ยนเป็นฟอนต์ Looped"); Latin and digits in IBM Plex Sans.
- Amounts on cards keep the sign with the figure in the text ("฿9,650") but set it a hair apart on screen (0.16em on the
  large figure, 0.1em in rows: owner, 2026-10-27 "ติดสัญลักษณ์ของบาทเกินไป").
- **Thai line-height at least 1.45 (owner, 2026-10-23)**; body 1.6 to 1.65. No letter-spacing on Thai.
- Weights 400 / 500 / 600 only. Amounts: 600, tabular numerals, the currency sign written attached (฿12,000); chat cards
  set it a hair apart on screen (see above).
- Card scale: title 14.5/600, hero amount 26/600, label 12.5-13.5 muted, value 14/500, body 15/400.
- UI copy is formal Thai **(owner)**: no ค้าบ/น้า in system messages; toasts are icon + heading + one line;
  a deletion notice is information, not a warning.
- **Every board, every trade, in the app and on the landing, speaks formal professional Thai, and so do the selling words** (owner, 2026-12-27:
  "ทุกอาชีพทุกอะไรใช้ภาษาทางการ ... กระดานคัมบังก็ใช้แบบภาษานั้นเลย ... พวกคำโฆษณาเหมือนกัน"). The view is คัมบัง (Kanban), the landing says
  กระดานคัมบัง; บอร์ด stays as the short word in แต่งบอร์ด and เทมเพลตบอร์ด. A status is written as the trade writes it in a document (นำชมทรัพย์,
  ลูกค้าทดสอบ (UAT), อยู่ระหว่างผลิต), never as spoken (กำลังทำ, แพ็กของ). When a template's word changes, add the old one to `FORMER` in
  `shared/tradeBoards.ts`, so a board already in use is renamed in place when its template is chosen again. Left as people speak: a client's own
  message in a picture and the thoughts in the landing's problems part.
- Labels, hints and examples use the words of a business document (owner, 2026-12-23, of the new-column window: "ใช้ภาษาที่ทางการหน่อย เอาภาษาวงการ
  business"): ผู้รับผิดชอบ, not คนทำ; ประเภทข้อมูล, not ชนิด; ทำเครื่องหมาย, not ช่องติ๊ก; คำนวณอัตโนมัติ, not คิดให้เอง; ใช้เพื่ออ้างอิง, not จดไว้ดู.
- The plans menu and page title (owner, 2026-10-28): "อัปเกรด Pro" for free and trial accounts, "แพ็กเกจ Pro" for
  members who already pay (`nav.plansMember`). Phones say "แพ็กเกจ Pro" for everyone.

## 4. Components

### Buttons

- Primary: brand-orange fill, white text, radius 10, min-height 40 (44 on phones). **One per card or dialog.**
- Secondary: white fill, 1px hairline, ink text. Quiet actions (แก้ไข, ดูรายละเอียด) may be text buttons.
- Pills (radius 999) are for chips, segmented controls and quick replies, not for actions. Chat cards use the
  grouped buttons of §4.
- Destructive: rust text on a secondary button, or a rust fill only inside the confirmation of that action.

### Chat cards (เลขากระรอก): look A, no card (owner, 2026-11-26: "การ์ดดูบ้านนอก ... รวมถึงอันอื่นด้วย", picked "ตอบในแชต แบบวงแหวน")

Nothing the assistant draws sits in a box any more: it is part of the answer, like the ring summary.
1. **Kind line**: small and muted (12.5px), the state on the right in its colour (รอยืนยัน caramel, บันทึกแล้ว green,
   ไม่สำเร็จ rust) or a short note.
2. **Figure** large (38/600, IBM Plex Sans digits), then what it is (14px, ink-2).
3. **Facts** two by two: a small muted label over the value (14/600); the one that matters most in orange (รับจริง).
   Rows that are a list (an expense's fields, a document's parties) keep thin rules.
4. **Details**: everything else behind "ดูรายละเอียดทั้งหมด".
5. **Buttons** in a row, the orange primary first (40px, radius 12), quiet beige secondary; they wrap on phones.
6. Several in one answer: a thin rule and room between.
- New job: "เพิ่มงานใหม่ 1 งาน", the amount, job · client, then ส่งงาน · รับเงิน · หัก ณ ที่จ่าย · รับจริง. The server sends รับจริง.
- Document: "ใบเสนอราคา · QT-…", ยอดชำระสุทธิ large, client · first item, the parties.
- Payment reminder: "ทวงเงิน · ถึง …", the amount large in rust, what it is for, the words as a quote with a peach
  rule, คัดลอกข้อความ. Words written like a person to a client (`backend/src/ai/collections.ts`).
- **สรุปการเงิน** (pick C): "สรุป <period>", one ring (received orange, to come caramel) with เหลือ in the middle,
  รับแล้ว · รอรับ · จ่ายไป beside it, and "ถ้าได้ครบ เดือนนี้จะเหลือ …" with the change from last month under it.
- LINE cards keep their own band. Sheet written: the green done box shows the written row only.
- States, the same words everywhere: รอยืนยัน, กำลังบันทึก, บันทึกแล้ว (green), ไม่สำเร็จ (red, with
  ลองอีกครั้ง), ยกเลิกแล้ว, หมดเวลา (with เตรียมใหม่).
- Questions: each question is a grey group of rows with a round tick; typed answers sit in the same group. Credit
  terms are a segmented control (ไม่มี / 30 / 45 / 60 / 90). Withholding questions always offer ไม่หัก, 1% ค่าขนส่ง,
  2% ค่าโฆษณา, 3% ค่าบริการ ค่าจ้าง ฟรีแลนซ์, 5% ค่าเช่า and "อัตราอื่น" typed by hand.
- Anything that changes data goes through a confirmation card the user confirms **(owner)**. Owner rules for many
  items (2026-10-28): when the user's own message says to save now ("บันทึกให้หน่อย", "บันทึกทั้งหมด"), new jobs, money
  received and expenses are saved as soon as the app's checks pass and their cards arrive already บันทึกแล้ว; two or
  more cards waiting get one ยืนยันทั้งหมด button under them, and a typed "ยืนยัน" applies every waiting card; deleting
  every job is one card (rust ลบงานทั้งหมด), one go-ahead, no password.
- A saved card opens what it saved: เปิดดูงาน opens that job's form, เปิดเอกสาร the document, ไปที่หน้างาน after a
  delete.
- Cards show the server's figures verbatim; they never recompute totals.
- LINE notification cards keep the CI gradient band (owner, 2026-10-22); their buttons follow this section: the one
  primary in orange, the rest grey, corners 10px. They share a template with the real LINE Flex messages
  (`frontend/src/features/assistant/LineCard.tsx` and `backend/src/services/lineCards.ts`, `lineReminders.ts`).
- The real LINE Flex cards (2026-11-14, owner after a competitor's cards: "สีจืด", then "คุมธีม CI"). They are flat
  and have no gradients. Each card carries:
  - the brand symbol and name;
  - the kind of card as a picture in the CI typeface (Prompt 700, `scripts/render-line-titles.mjs` →
    `/line/titles-v1/`), because LINE writes words in the phone's font; the plan cards (แพ็กเกจ) are whole pictures the same way
    (`scripts/render-line-plan-cards.mts` → `/line/plan-cards/`, Prompt; owner 2026-12-14), redrawn whenever a price or limit changes;
    the head of the card for records saved at once is a picture too (`scripts/render-line-saved-card.mts` → `/line/saved-card/`:
    CI band, a receipt, the official squirrel; thin grey line icons for แก้ไข/ลบ; owner 2026-12-14), its records stay text;
    the payment QR เลขา sends for "ขอ QR 5,000" is the same picture the app saves from a bill (promptPayPicture: mark +
    "ชำระเงินด้วยพร้อมเพย์", the QR 600 px, ฿x,xxx.00 in IBM Plex Sans Thai 700, name · masked number, a rule, the job), set on the
    server from letters pre-drawn in Chrome, Thai marks placed per letter (`backend/src/services/qrPicture.ts`,
    `scripts/render-line-qr-sprites.mts`; owner 2026-12-14: "ชอบคิวอาแลบนี้มากว่า");
  - a status pill (แบบร่าง, สร้างแล้ว, บันทึกแล้ว);
  - the official mascot standing large on the right;
  - the key amount at the top of the body in the card's colour.

  Kinds differ only within the warm CI family:
  - documents and notices sit on a deep header that steps by document: ใบเสนอราคา CI orange #C24A16, ใบแจ้งหนี้ and
    overdue notices rust #8A3315, ใบเสร็จ espresso #4E2A1C with a gold ✓ ชำระแล้ว pill;
  - money out and money in sit on warm pastels: รายจ่าย peach-pink #FCE1D9 with a red pill and amount, รายรับ pale
    green #E7EFD8 with a green pill and amount.

  Every main button is CI orange whatever the header (`lineTone.ts`); the rest are grey. The greeting band and the
  monthly email keep their approved brick (`LINE_BRICK`).

### The eye (owner, 2026-12-23: "อยากให้มันมีปุ่มตาเพื่อปิดเลขจำนวนเงินด้วย ... จำนวนเงินทั้งหมดได้")

- One eye in sight on every page: beside the logo on computers (`MoneyEye` in the sidebar), in the floating bar on iPads, between the bell and
  the theme on phones, and on the money card of the phone's การเงิน (never two at once). Open eye = amounts shown; struck eye = covered.
  Labels: ซ่อนยอดเงิน / แสดงยอดเงิน. The choice stays on the device (`ksm_hide_amounts`).
- Covered, every amount is four dots after its ฿ (`฿••••`), however large it is; the layout does not move. Counts, dates, percentages and
  document numbers stay. A filled amount field shows the dots until it is pressed; a name or a note that tells an amount is covered whole.
- It covers the screen, never the data (`moneyPrivacy.ts` turns the drawn text into dots before the browser paints), so a new page needs
  nothing. What leaves the app (PDF, print, copied words, exports) carries the real figures.
- `data-real-money` on what must never be covered: our own prices and payment windows (`<Modal realMoney>`), a page being turned into a PDF.
  `data-money` on a number that is money without saying so; `data-not-money` on a number field that is a rate or a count.

### Forms

- Inputs and selects: radius 10, min-height 42, hairline border, 16px text on phones (no iOS zoom).
- Labels above fields; helper text muted; errors in expense red next to the field, saying how to fix it.

### Welcome Onboarding (owner brief, 2026-10-28; look E)

- Four questions after the first sign-in of a new account (`WelcomeOnboarding.tsx`, `shared/onboarding.ts`): the name
  เลขา uses (saved as the account's name), work type (one), occupations (several, "อื่น ๆ" opens a box), what Krarok
  should help with (several; "ยังไม่แน่ใจ อยากลองใช้ก่อน" stands alone). The name is required (2+ letters); the
  other three can be skipped.
- The whole screen on every device, white (dark follows the app), with background option 2 "กราฟโตขึ้น"
  (`OnboardingBackdrop.tsx`): graph-paper dots, a rising line chart that draws once, coins drifting up, soft CI glows.
  CI colours only: no space motifs, no violet or pink (owner, 2026-10-28). Still under reduced motion.
- Step 1 has as few things as possible: "สวัสดีครับ" in a CI gradient (rust → orange → caramel), the name appearing
  under it as it is typed, the question, one glass field with the next arrow, one note line. No logo, no step count,
  no ข้ามก่อน.
- Step 5, first run only (owner, 2026-11-04: "สมัครเลยว่าแบบต้องการย้ายข้อมูลไหม ... ถ้าเขาไม่ต้องการก็โอเค"):
  "มีข้อมูลเดิมอยากย้ายเข้ามาไหม?" with two tiles, มี ย้ายเข้ามาเลย / ไม่มี เริ่มบันทึกใหม่, and no ข้ามก่อน. มี names the
  button ย้ายข้อมูลเข้าแอป and opens the import as the screen closes; ไม่มี (or no answer) starts as usual and the overview
  does not offer the import again. It is not a kept answer: `shared/onboarding.ts` stays four steps.
- Steps 2-4: a bar (five parts on the first run, four from Settings) and ข้ามก่อน (from Settings: a round ปิด) on top; glass tiles with a CI icon (orange on
  cream) and a tick, orange ring when picked. Phones: two-column tiles for several choices, rows for one, back at the
  top left, ถัดไป full width at the bottom. Computers and iPads: two columns, back and next under the choices.
- Exceptions for this screen only (owner): gradient text on the greeting, glass content tiles, pill-round buttons.
- Answers keep stable IDs; labels can change. Never put the nickname on documents.

### What is sold (owner, 2027-01-03: "เอา 69 กับ 99 ตลอดชีพกลับมาขึ้นเว็บเลย"; "สแกนจ่ายได้เลยนะไม่ต้องผูกบัตร ... ไม่บวกค่าธรรมเนียม")

Where an older note says otherwise (Plus, 3 months, a year, a fee on top, a free website, LINE on Free), this one holds.

- Two things on every surface (plans page, landing, LINE's cards, เลขา, terms): ซื้อขาด, paid once, the website for good, ฿69 until 10 Jan 2570 and
  ฿99 after; and Pro ฿169 a month with LINE and เลขา, which brings ซื้อขาด with it. Plus and longer periods are not sold; members keep theirs.
- The price shown is the price charged, for every way to pay. No fee row when there is no fee.
- During the week ฿99 is struck beside ฿69 with the days counting down; both leave by themselves. Nothing is announced, sold or locked until the
  database charges these amounts (`licenceReady`, `database/sales_prices_2027_01.sql`); until then the buttons say they open soon.
- Scan to pay comes first and needs no card; the card is the second button.
- New accounts (from 3 Jan 2570) have all of Pro for 7 days. Older ones keep LINE and เลขา until 11 Jan. From 11 Jan an account that has paid nothing
  sees, edits and exports its records but adds none, and LINE and เลขา are Pro's. `shared/salesSystem.ts` decides.
- Say that LINE is Pro's, not ซื้อขาด's, when someone adds LINE and on the plans page before paying.
- The website reminds through the browser: เพิ่มไปหน้าจอโฮม in one press where the browser can install (`install.ts`), the arrow to the share
  button on an iPhone, and "open in Safari first" inside LINE or TikTok.
- The page sells the work board first; money is the end of the story.
- Posters inside the app on phones take about half the screen at most (owner, 2027-01-03: "แบนเนอร์ในมือถือมันใหญ่ไป").

### Plans page (owner, 2026-10-29; design F, phones too)

- One focal point: the price card in the middle. Above it the headline "เรื่องบัญชี / ไม่จำเป็นต้องเป็นเรื่องยากอีกต่อไป"
  (second line in a CI gradient) and "วันละไม่ถึง 6 บาท · ถูกกว่ากาแฟแก้วเดียว · ...". The owner changes the 6 บาท
  line by hand in December; do not compute it.
- The card: "Pro รายเดือน" pill on its top edge, ฿249 struck, ฿159 at 72px, "ประหยัด ฿90 ทุกเดือน", the countdown as
  small chips while the promotion runs, "สมัคร Pro" (no price on the button) and "จ่ายครั้งเดียวด้วยพร้อมเพย์ QR", then
  the two terms lines. No fee or total line here: the card and QR dialogs show the fee and the amount before paying.
  No squirrel on this page.
- Under it three small feature cards (เลขากระรอก, แจ้งเตือนอัตโนมัติ with the real Gmail and LINE logos, เอกสารไม่จำกัด);
  the one pressed springs open, the others fold into upright strips. They stay smaller than the price card.
- Exceptions for this page only (owner): gradient headline, glossy CI orbs, the orange halo and button glow. CI colours
  only (orange, rust, caramel, cream): no green, blue or violet except inside the Gmail and LINE logos.
- Phones (owner, 2026-10-29: "ทำบนมือถือด้วยเลย"): the same page under the app's terracotta header; the headline's
  second line sized to stay on one line (`min(24px, 6.1vw)`), the card full width with ฿159 at 60px, and the feature
  cards as full-width rows that open downward.

### Post-payment guide (owner, 2026-10-29: "การ์ดทีละขั้น พาไปกด")

- Paying plays the arrival at once, with no "สมัครสมาชิกสำเร็จ!" message box (owner, 2026-10-29); inside the scene a green
  tick draws itself in a ring with "ชำระเงินสำเร็จ" (about 2.4 s), then the door scene runs as before. The message box comes
  only where the arrival cannot play. After the arrival, a card beside the corner squirrel: "เริ่มใช้ Pro ใน 4 ขั้น", a four-part
  bar and the steps เชื่อม LINE, เปิดแจ้งเตือนอีเมล, ลองคุยกับเลขา, ตั้งข้อมูลผู้ออกเอกสาร (`ProGuide.tsx`).
- "ไปทำเลย" opens the page, dims it for about three seconds and rings the thing to press (elements marked
  `data-guide-target`); a bubble says what to do. Steps tick themselves from real data.
- The bubble has ‹ › (owner, 2026-11-03: "ปุ่มลูกศรซ้ายขวา"): one step back to look again, or on (a step left undone shows
  ข้ามไว้ on the card); no ดูทุกขั้น. A step whose button or fields are on the page already is shown where it is, so going to it
  again never sends ตั้งค่า back to its first screen and never empties what was typed. Step 4 rings the name down to the
  address; its › leads to บันทึกโปรไฟล์ธุรกิจ ("กดตรงนี้เพื่อบันทึก", only ‹ there), and saving ends the guide; nothing starts over.
  Done typing (no field has the cursor and the name is there) moves step 4 on to the save button by itself (owner:
  "กรอกเสร็จละมึงต้องพาไปปุ่มกดเสร็จสิ้น").
- Motion (owner, 2026-10-29: "อย่าให้มันกระตุก ... ให้มันนิ่งก่อนแล้วค่อยคุม"): the ring and bubble wait until the page has
  rendered and scrolled to the button and it has stayed put for a few frames; then the ring scales in and the bubble
  drops in from just above. While the page scrolls they follow the button in every frame (placed with `translate`).
- "ไว้ทีหลัง" leaves a small pill by the squirrel that reopens the card. `?guide=pro` opens it.
- Phones (owner, 2026-10-29): the card rises from the bottom over the tab bar like an iOS sheet (grip, no tail); the
  pill sits beside the phone's squirrel, whose hello bubble waits meanwhile.
- Step 4 never covers the fields being filled in (owner, 2026-11-03: customers "ทำไม่ได้สักที" on phones): on phones and
  iPads the bubble, ring, dim and pill step aside while a field has the keyboard and come back a moment after it closes
  (kept on the page, so nothing dims or drops in again); the fields' bubble only ever goes above them, and the fields land
  low enough to leave it room.
- Admins replay the whole guide from step 1 as often as they like (เลขากระรอก ⋯ → ดูคู่มือเริ่มใช้ Pro อีกครั้ง): a practice
  run marked โหมดทดลองสำหรับแอดมิน that ticks only what is done during it and leaves the account's own guide as it was.
  LINE already linked and the e-mail summary already on count as done from the start (owner: "ถ้าเชื่อมแล้วก็พาข้ามอันถัดไปเลย").
  The admin page has the same as a button (computers: the header; phones: the last row of เครื่องมือแอดมิน).
  ตั้งค่า › สำหรับแอดมิน › ตัวอย่างหลังชำระ Pro (owner, 2026-11-03) plays the whole after-payment scene: the paid arrival, then the
  guide as the same practice run; nothing is charged.

### Weekly Pro invitation (owner, 2026-10-29; Gen Z poster, round 4 design 1)

- Accounts of their own not on Pro see it on the overview, at most once in 7 days; ✕ and ไว้ทีหลัง wait for next week,
  สมัคร Pro เลย opens the plans page (`ProKvBanner.tsx`, the date in localStorage `krarok.proKv.<userId>`). Automated
  browsers see it only with `?kv=auto` (weekly rule) or `?kv=pro` (now).
- Two layouts (owner, 2026-10-29: "ทำ KV เผื่อ iPad แล้วก็คอมด้วย ... ขนาดมันเล็ก"): a portrait poster (400 x 540) for phones
  and upright iPads, grown to fill the screen (up to 1.6x), and a landscape one (880 x 520, up to 1.25x) for computers and
  iPads lying down: headline, badge, what Pro gives and the button on the left, the squirrel big on the right, and the
  countdown as a timer in the top-right corner. "วันละไม่ถึง" sits right under the headline. CI colours only, no logo in the
  corner. It follows the app's
  theme (owner, 2026-10-29: "ทำธีมสว่างด้วยสิ"): light is cream into peach with dark and rust type and the big price in rust;
  dark is dark rust (#2B1B15 to #9A3A16) with gold (#FFC36B to #F2A23A) as the only highlight.
- The eye goes in this order: 1 the headline "จ้างเลขาส่วนตัว วันละไม่ถึง ฿N" (N worked out from the month's price, big
  gold); 2 เลขากระรอก peeking out of the glowing KRAROK PRO box (the app's own `MascotPeek`, never redrawn); 3 the round
  rust price badge (฿249 struck while the promotion runs); 4 "ได้ครบใน Pro": LINE, email and documents in a neat list;
  5 the countdown and the button. Chrome ribbons and the gold streak are decoration and never cross text.
- The button is the one bright action: CI orange, a gold rim, a glossy top, light sweeping across, an arrow that nudges
  (owner: "ทำให้มันเด่น ... เล่นแสงปาด ให้ดูน่ากด"). Reduced motion keeps everything still.

### Landing page (owner, 2026-10-29; clean liquid glass, `features/marketing/v5`)

**The page as it is now (owner's review, 2026-12-22; `features/marketing/v7` with the parts kept from `v5` and `v6`).** Where an
older note below says otherwise, this one holds.

**Round 8 (owner, 2026-12-23: "ความสวยต้องวัดจาก story ... เราต้องเล่ามาว่าเว็บไซต์ของเรามันทำอะไรได้ มันแก้ปัญหาให้ใครได้บ้าง และมันดียังไง ... ตัวไลน์
ทำไมต้องให้คนเชื่อม แล้วมันดียังไง ... บนเว็บไซต์อยากจะขายให้คนใช้ในคอม คนที่ใช้ในมือถือจะขายให้คนใช้ในไลน์").** Where a round 7 note below says
otherwise (phone first on every size, the problems after the features), this one holds.

- The page answers four things in this order: what it does (the first screen), whose problems (`.cl-problem`, now straight after the first
  screen; the line of kinds of work over it left on 2026-12-27, the templates by trade say it with pictures), how it
  is better than writing things down (`v7/Better.tsx`), and why connect LINE (`v7/LineWhy.tsx`). The price and the rest follow. The list of every feature by topic (`#cl-all`,
  `v6/FeatureShowcase.tsx`) that stood before the price was cut, with its place in the menu (owner, 2026-12-23, of that part: "ตัดทิ้งเลยหน้านี้"):
  the menu is วิธีใช้, ราคา, คำถาม, ช่วยเหลือ, and the examples live on in the plan cards, where every line opens its own (`v6/FeatureExamples.tsx`).
  Do not bring a list of features back without the owner asking.
- Each screen is sold its own way, chosen by width (744px, as everywhere on the page), never by guessing the device:
  - Computers and iPads: the first screen's line is "ใช้งานเต็มจอบนคอมพิวเตอร์ เชื่อมต่อ LINE เพื่อบันทึกงานได้ทุกที่" and its picture (`HeroCast`) is ตารางงาน's
    board in a computer window, the app's squirrel standing on the window's top edge, and the LINE chat that made the job on a small phone at
    the window's right corner. The board is on the first screen, so it is not shown again (owner, 2026-12-27, of the big board under the problems and its row of view
    buttons: "เอาพวกนี้ออกดีมั้ย เพราะมันซ้ำ"): after the problems come the templates by trade, then `DressBoard`, then the day in LINE. The LINE part is headed "บริหารงานบนเว็บไซต์ บันทึกงานผ่าน LINE" and shows the
    page of the app where a message ends up behind the phone.
  - Phones: the line stays "ใช้งานผ่าน LINE ได้ทันที ไม่ต้องติดตั้งแอปเพิ่ม", the picture is that chat on a phone with the squirrel and the two cards.
    The day comes first, the big board after the LINE part, which is headed "ใช้งานผ่าน LINE ที่คุณใช้ทุกวัน" and shows the phone only.
- How it is better: three rows, the old way on `#F4F2F0` in `--muted`, the new way on flat `--rust` in white, side by side on computers and
  the new under the old on phones. Each side is written in the pieces it may break at; nothing says ทวง. Each side has its picture (owner,
  2026-12-23, of the rows in words only: "หน้านี้ออกแบบด้วยภาพดีกว่านะ ... ยังไม่น่าดูพอ อาจจะต้องเสริมด้วยภาพกราฟฟิกเข้าไป"), and the two sides
  are drawn differently on purpose. The old way is a drawing (`.v8-old`, `aria-hidden`): white scraps in greys, askew, a note with a chat
  and a thought, the client's "งานได้ยังคะ", the month's last day beside a balance nobody knows; nothing of the app is in it and no colour.
  The new way is the real thing, straight and in colour (`.v8-new`): two columns of the board with the day's job (`better-board.webp`), the
  reminder the server really sends at the time, drawn by `LineFlex` with the account's own picture (`storySend` in `v6/lineSamples.json`),
  and the month's รายรับ รายจ่าย คงเหลือ from the report (`better-month.webp`). The two pictures are taken from the app by
  `scripts/landing/planner-shots.ts`, framed by the page's own elements. Words beside the picture on computers; words over the picture on
  upright iPads (744 to 959px) and, for the new way, on phones. No squirrel is added here: the reminder carries its face.
- Why connect LINE: three reasons as buttons (`aria-pressed`, the chosen one on `--rust`), each switching the phone to the chat the server
  really sends (`chat`, `alarmJobFree`, `slip` in `v6/lineSamples.json`) and, on computers, the window to the page it ends up on. Every reason
  is something Free gets. One sentence says the web and LINE hold the same data. Its start button is the page's own (adds เลขากระรอก in LINE),
  in its own wrapper `.v8-line-cta` (`.cl-cta` is the first screen's only), and the bar's button steps aside while it is on the screen.
- The board templates by trade (owner, 2026-12-27: "หน้าเทมเพลตเอาไปไว้ใน landing page ไปทำใหม่สวยๆ ... ไม่ว่าคุณจะเป็นงานไหน คุณสามารถเลือกตามแบบงานของคุณได้เลย"): `v7/Templates.tsx`, `#cl-templates`,
  right after the problems on every size. A row of the 16 trades with their photographs, then one large board on `#F4F2F0` that runs off its own right edge: the trade's real statuses in the
  app's status colours (`stageTones.css`) and its three example jobs with photographs and งานย่อย, all from `shared/tradeBoards.ts`, so nothing shown differs from what ใช้เทมเพลตนี้ puts on. The three jobs move one status on and
  their bars fill, then the next trade comes every 5.2 s until the visitor presses one; it runs only while on the screen, and stands still with reduced motion. The stage is its own lazy file. Classes `v9-…`.
- The cookie choice (`components/consent/CookieConsent.tsx`, the landing only) is one low strip (owner, 2026-12-27: "ขอเป็นแถบเล็กๆสั้นๆ อย่าเอามาบังเยอะขนาดนั้น ... ประสบการณ์ครั้งแรกที่เห็นมันไม่ดี"): what the
  cookies are for in one short sentence, รายละเอียด (the policy's own part, `/privacy#cookies`), เฉพาะที่จำเป็น and ยอมรับทั้งหมด in one row, both the same size. About 50px high, bottom left on computers and iPads, across the
  bottom on phones; only under 375px do the words stand over the buttons. No title, no icon, no explanation is added back to it.
- The documents (owner, 2026-12-23: "ในหน้า landing page ยังไม่มีพวกข้อมูลเอกสาร พวกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จเลย"): `v7/Papers.tsx`, `#cl-docs`,
  right after the day of the job on every size, and they are that job's own papers: ร้านกาแฟดี's quotation before the work (9,000), its
  invoice once delivered (9,500 less 3% withheld = 9,215) and its receipt once paid. Three buttons (`aria-pressed`, the chosen one on
  `--rust`) say when each is made and switch both screens: a phone with the one line typed in LINE and the draft card the server really
  answers (`storyQuote`, `storyBill`, `storyReceipt` in `v6/lineSamples.json`), then the whole A4 page that pressing สร้างเอกสาร makes, drawn
  on the app's own sheet from the record the server saves (`v7/storyPapers.json`). Chat then paper: left to right on computers and iPads,
  top to bottom on phones (where the paper is cropped to its top). The page's small print is not meant to be read at that size, so the
  amount and where the money stands (รอลูกค้ายืนยัน, รอรับเงิน, the ชำระแล้ว stamp) lie large on it. Both files come from
  `scripts/make-landing-line-samples.mts`, which also writes each amount from the server's own sum, so chat and paper never disagree; the
  script's older samples are kept as they were. The sheet with its font is fetched only when the part is within a screen and a half
  (`v7/PaperSheet.tsx`); its place is kept so nothing moves. One small line says what Free gets, from `PLAN_LIMITS`. Nothing says ทวง.
- New classes are `v8-…` in `v7/v7.css` under "Round 8"; the round 7 rules above them are untouched. Motion follows the same two rules: the new
  way slides in beside the old as its row comes up, the two screens of the LINE part come up one after the other, both settled well before the
  middle of the screen, and no word fades.
- The start button stays "เพิ่มเพื่อนใน LINE" on every screen (owner, 2026-12-08): the account begins in LINE, also for a computer.
- Tests: `tests/e2e/landing-story8.spec.ts` (the three new parts at five sizes), `landing-hero.spec.ts` (the first screen per device),
  `landing-planner.spec.ts` (the order per device).

- It sells job management first (owner: "lead with job management ... Money comes after it as the end of the same story"). The headline is two
  short lines, "ผู้ช่วยจัดการงาน / ของฟรีแลนซ์" (owner, 2026-12-23: the longer one with "ตั้งแต่รับงาน จนเงินเข้าบัญชี" was "ยาวไป เยอะไป");
  the day of the job under it tells the rest.
- One story, not a list of features: `v7/Story.tsx`, one day of a freelancer from 09:12 to 20:05 in eight scenes, one job with the same client
  and figures all the way (9,000, a third round of edits 500, 9,500, 3% withheld 285, 9,215 received). Krarok reminds the person; the person
  talks to the client.
- Phone first (owner: "Krarok lives in LINE, so show it on a phone"): the first screen and the whole story are on a phone, on every size. The
  computer comes once on a phone, after the words about LINE, as the place for the big board (`v7/BigBoard.tsx`), then แต่งบอร์ด to try
  (`v7/DressStage.tsx`: the app's own cover, live, in eight of its photographs; they go by until one is pressed), then ใช้ร่วมกับ in one row.
  Every board picture is the dressed board.
- The squirrel is the app's own `Mascot`, never redrawn, without headset or costume (owner, after a version drawn for the page: "Don't draw a new
  squirrel"). `SiteSquirrel` stands still in one of four poses; `LiveSquirrel` moves it with the app's own walk and jump.
- The light of the day: each scene is a flat tile (phones) or panel (computers): #F4F2F0 by day, `--rust` for the board and at sunset (the money
  arriving), #3D1709 at night (tax). No gradient, no peach. Words on the dark ones are white.
- Motion (owner, same day: "แบบหน้า iPhone ของ Apple ที่แต่ละฉากค่อยๆ ขยับเข้ามาตอนเลื่อนจอ ให้กระรอกตัวเดิมขยับได้ด้วย เน้นดูดีบนมือถือก่อน"):
  - What comes in follows the finger (scrub) and is in its place by the middle of the screen. Words move, they never fade. A chat always has
    its first message. This keeps the owner's earlier review true: no heading half up, no empty box.
  - Each scene has one moment of its own that means something: messages arrive, the job drops into its column, the page draws back from the new
    amount, the phone buzzes at 16:30, coins jump when the money lands. Do not add a second one to a scene.
  - The board is the one part that holds on phones: its four views go by with the scroll (`.v7-hold`), the board for longest.
  - The squirrel climbs up from behind the phone, walks along an edge as the page scrolls and stops when it stops, jumps when tapped. It has room
    above it: nothing that moves passes over words (check with a real scroll at 320, 390, 820 and 1440).
  - Reduced motion: everything finished, nothing held.
- Order: first screen, the day, the big board with ใช้ร่วมกับ, the problems, plans, founder, safe data, questions, the close (the list of
  every feature by topic stood after the big board until 2026-12-23). A feature is told once: in the day, not in a part of its own.
- The app's screens are pictures of the app with made-up data (`public/landing-v7`, made by `scripts/landing/planner-shots.ts`), one
  set for computers and one for phones; whole, never cut at a side. Documents are the app's own A4 sheet, one at a time, large,
  opened on the receipt, with the total and ชำระแล้ว repeated large beside it.
- Type: upright only (no handwriting, no slant). Small text is `--muted` #4A4440 or `--faint` #6B645F, never lighter. Whole Thai words
  stay on one line through `keep()` (`v7/keep.tsx`); add a word to its list when it breaks.
- Space between parts: about 100px on computers, 64px on phones.

Earlier rounds, for the parts that remain:

- Clean and white, modern and Gen Z, with liquid glass cards and a finance feel (owner, after a premium-site reference:
  "คลีนๆขาวๆ ... ทันสมัย ... ลิควิดการ์ด ... ไฟแนนซ์"). Our own content, CI colours and squirrel, never a copy of
  another site (owner: "อย่าทำเหมือนเขา ... มันจะถือว่าเป็นการก๊อปปี้"). The first own-style landing stays in `v4`.
- The landing is the one place where content sits on liquid glass: frosted white with a bright rim over slow CI colour
  (`cl-glass`, `cl-liquid`). The app itself keeps the rule above (glass is chrome only). The landing's action is a CI
  pill with its arrow in a white dot; it is always light (no dark theme).
- Motion is GSAP 3.15 with `@gsap/react` (`useGSAP`), both at exact versions (owner: "เอา Gsap ไปศึกษาละทำออกมา", then the
  official gsap-skills). In use: ScrollTrigger (the pinned scene, reveals), CustomEase `krarok` (every rise), EasePack
  (SlowMo on the Pro card's light, ExpoScale for the cards shrinking into the phone), ScrambleText (digits only, on the
  hero's amounts), TextPlugin (the hero chip typed a Thai word at a time), DrawSVG (underline, sparkline, ribbon),
  MotionPath (Krarok coins riding the ribbon; they fade where they pass behind words), Physics2D and PhysicsProps (coins
  jumping out when ฿159 lands), Observer (the ticker speeds up and leans with wheel or swipe speed), ScrollToPlugin (the
  page's links glide to their section), Draggable (problem notes can be picked up and spring back, mouse only). GSDevTools
  and MotionPathHelper are build tools and are not shipped.
- Thai words come from the browser's word segmenter and React draws them (SplitText would rewrite markup React owns);
  each word rises out of its own one-line mask. A split heading carries its whole text as `aria-label`.
- Every motion is off with reduced motion, mouse-only effects need a fine pointer, and nothing that moves passes over
  text (checked at 10 sizes, Thai and English, through the whole scroll).
- Round 5b (owner's review, 2026-10-29 evening): pure white, no soft orange glows or tinted shadows anywhere ("ถ้าจะส้มก็
  ส้มไปเลย"): orange is solid (the start button, one hero card, the close) or absent; shadows are neutral grey. The top
  bar is a floating rounded glass capsule. No comparison with hiring a real secretary (accountants will use Krarok too).
  The hero is the headline, one line of copy and เริ่มใช้ฟรี only. The start button follows GSAP's magnetic-button demo
  (a CI gradient pill, ink label, pulled by the pointer, elastic spring back, an occasional CustomWiggle).
- Hero round 6 (owner, 2026-10-29 night): the headline reads "ตั้งแต่รับงาน จนถึงรับเงิน / ให้เลขากระรอกดูแล", two lines
  on every screen (phones size the type to fit). No line of copy under it: typing or speaking to เลขา is Pro only and
  the hero must not suggest it comes free. Under เริ่มใช้ฟรี, "พร้อมให้ใช้งานเต็มรูปแบบ 1 ธันวาคม 2569" counts down in four
  frosted tiles (`v5/launch.ts`) and goes on the day. เลขากระรอก's CI gradient runs slowly across the word without stopping
  (`is-flow`, 9 s a loop, still with reduced motion). The top bar is hazy frosted glass (see-through, blurred, a light
  sheen, a fine grain); its links sit on it with no pill; phones have no help button in it (help is in the footer and
  under the price). LINE, Gmail, the document and the squirrel float with no glass around them, the icons as large as
  a card (62px; 52px on phones), the squirrel a little larger (76px), each with only a soft shadow.
- Hero round 7 (owner, 2026-10-29 late): the headline a size smaller (clamp 48–68px; phones fit two lines at up to
  32px) and the launch countdown a size larger (96×86 tiles, 38px digits), the headline still the first thing seen.
  เลขากระรอก stands at the end of "…ดูแล", waving (the locked mascot, its own wave; 1.3× the type, 1.25× on phones, clear of
  the line above). The floating cards stay as they were, upright (a tilt toward the phone was tried and taken back).
- Features (owner, 2026-10-29): "ครบจบในแอปเดียว", and each feature says which plan it is in: KRAROK PRO (the chat, the
  morning reminder) or what Free gives (documents: ฟรี 10 ใบต่อเดือน · Pro ไม่จำกัด; the calendar: ใช้ฟรี); no legend line
  under the heading (taken out, owner 2026-10-30). Pictures are drawn, never captured: the chat is the app's own AssistantChat running in the page
  (`v5/ChatLive.tsx`: a scripted sample conversation, no AI called, inert, 1440×900 or 390×844 scaled to fit, only
  while near the screen), and the documents are the app's own DocumentA4 sheets with sample data (`v5/DocsLive.tsx`),
  so both stay sharp at any zoom. The landing keeps the page light while it shows (the app's evening dark mode would
  otherwise reach the chat).
- Christmas (owner's references, 2026-12-01; `features/season`, art in `public/season` from `scripts/christmas`): on from 1 to
  27 December 2026 by itself under `<html data-season="christmas">`. Christmas red and pine green are allowed there only.
  The squirrel is the official one with a hat (and a present) drawn over it. Decorations take no presses, are not read out
  and never cover words or figures. Phones too (2026-12-02): red header and card, cream page,
  snow and trees behind the bar. Under the hat the ears are tucked in, never outside it (owner). Nothing on or
  over the logo (owner).
- The first screen on computers and iPads (owner, 2026-12-01, design A, after the countdown ended): the phone stands 40px
  under the words (or under the row of cards below 1200px), its first amounts in view; at 1200px and up the headline is a
  size up (60–76px) and the cards gather round the phone. Nothing covers anything while they move.
- The first screen on phones (owner, 2026-12-01, design E): white, the start button at its own width, the signup total as a
  plain line, the phone right under them with LINE, Gmail, 08:00 and +฿5,000 holding on to its edges; its heading and lines
  come after it. The bar's start button is away while another start button is on screen, on
  every device (two pulled the eye apart).
- The first screen (owner, 2026-10-30): headline, the launch countdown, then the start button a size up (a white light
  crosses it now and then) with the real signup total beside it (under it on phones). The duplicate squirrel card is gone
  (the squirrel stands in the headline). The signup total (`v5/SignupCount.tsx`, `/api/public-stats`): "มีผู้สมัครแล้ว N คน
  · มาเริ่มจัดการเรื่องเงินไปด้วยกัน", every open account, the same number as the admin
  page's (owner, 2026-12-23: 93 there and 102 here never agreed); only the total leaves
  the server, counted at most once a minute; asked again every 60 s, never called live; digits roll from the old
  number; no number at all when there is none (never 0). On phones the chat is a phone in the page (272px, the hero
  phone's bezel), its own left alignment.
- Phones show the Gmail icon among the floating cards too (owner, 2026-10-30): LINE · 08:00 · Gmail, then +฿5,000.
- The 08:00 reminder phone shows LINE as LINE draws it (owner, 2026-10-30, from a screenshot of the real chat: the cards
  were too zoomed in): `v5/LinePhone.tsx` + `linePhone.css`, LINE's dark look (bars #111111, chat #1A1A1A), the bot's
  picture beside each card at about three quarters of the screen, grey times, the green message LINE sends when
  ได้รับแล้ว is pressed ("ได้รับเงินแล้ว · <job>", the button's displayText), the reply card, and the menu bar
  "เลขาการเงิน ▴". The chat moves up as messages arrive; the cards never pass over the bar.
- The hero's เลขากระรอก stays in type with its ordinary ร: a drawn wordmark with a squirrel-tail ร was tried and taken
  back (owner, 2026-10-30: "ใช้รอเรือเหมือนเดิมดีกว่า"; the drafts stay in `artifacts/wordmark-tail`).
- English (owner, 2026-10-30: shorter, same meaning as the Thai, sized for phones): "From job to payday, / Krarok
  Assistant is on it" with "Krarok Assistant" in a rounded type (Nunito 800, as เลขากระรอก is in Thai's looped type),
  two lines on every phone; headings a size down on phones, each two lines ("All in one app", "Reminded each morning,
  / before you forget", "Know when money lands, / and how much"). Headings and short paragraphs balance their lines in
  both languages. The chat demo talks in the page's language, written as เลขา writes: one short line, then a list with
  bold labels; a bold label arrives whole while it types.
- The language switch (owner, 2026-10-30: "สำคัญมาก"): a quiet pill at the bar's right end (beside เริ่มใช้ฟรี on phones;
  no globe under 375px) that names the language it switches to, in that language ("EN" / "ไทย"). The landing is drawn
  again in the new language, and the choice is kept for the app and the sign-in page.
- The bar has no เข้าสู่ระบบ (owner, 2026-10-30): every start button opens /login, which signs in or signs up. On computers
  and iPads the bar's start button is away while another start button is on screen (`useBarStart`): not on the first
  screen, sliding in (its room opening to its width, a small spring) once the page moves on to the phone, stepping aside
  under the price and at the closing card. The menu stays in the bar's middle. Phones keep their bar as it was.
- Who it is for (owner, 2026-10-30): the money ticker became a small heading "รับงานแบบไหน ก็มีเลขาช่วยได้" over the
  kinds of work moving past (กราฟิกดีไซเนอร์ · ช่างภาพ · คนตัดต่อ · ครีเอเตอร์ · นักเขียน · นักพัฒนา · ติวเตอร์ · คนรับงานอิสระ),
  each in a soft chip with a plain line icon in CI orange; screen readers get the same as one list; with reduced motion
  the chips simply wrap.
- The problems (owner's copy, 2026-10-29): "เคยเป็นแบบนี้ไหม?", "แค่รับงาน / ก็เหนื่อยพอแล้ว…", and five notes in the
  owner's words and line breaks (forgot to note it, documents, money mixed up, who has paid, the real profit). A note is
  as wide as its longest line (270–340px) on computers; a line wraps inside its note only where there is no room.
- Each feature is a page of its own. The chat with เลขา is the app's real chat screen, recorded with example data
  (`public/landing-v5/chat-*.mp4`, no AI called), big, with เลขากระรอก beside it in the chat's own poses and words, in
  step with the recording (listening while typed to, thinking with the bulb, typing its answer, proud when saved).
- Order: the hero and the phone as one scene (pinned on computers and iPads held sideways: the words lift away, the
  floating cards fly into the phone, the phone rises to the middle with "เห็นเงินทั้งเดือนในหน้าเดียว" beside it), the
  money ticker, the problem notes (Sriracha) around their heading, the price (Free beside the Pro card, ฿249 counting
  down to ฿159 while the deal runs), ครบในแอปเดียว then one page each: the chat recording, the 08:00 reminder, documents,
  the calendar and spending, questions, the close in a CI card with a ribbon and the countdown.
- Free features shown too (owner, 2026-10-29: "ฟีเจอร์ฟรี ... รายจ่ายใส่เข้าไปด้วย ... ไทม์ไลน์ ... 2 แบบ"), both in
  `v5/MoneyDemos.tsx` + `money.css`, drawn in the app's look with the page's one set of example numbers (October 2569,
  today the 13th, ฿13,000 received, ฿1,200 spent, ฿11,800 left, as the chat's monthly summary says):
  - The calendar section has the ปฏิทิน page's two views behind its iOS segmented switch: the month on a calendar, and
    the timeline with the jobs listed down the months in the app's own order and status colours (due soon, still to
    come, received), moving up to November and stopping on a row's edge. While on screen the views take turns (9 s
    each), each starting its motion again; a visitor's press keeps one. The calendar sets the height, so nothing moves.
  - "จดรายจ่าย / รู้กำไรจริง" (ใช้ฟรี): three costs are added one after another (a ประจำ one and two ทั่วไป ones with their
    categories), the total rolls up, then รับเงินจริง · รายจ่ายรวม · กำไรสุทธิ. Inside both cards the text keeps the app's
    left alignment on phones.
- Phones and iPads held upright get the same sections in order, with the cards in a row under the words.
- Only features every account has today. Nothing admin-only or still to come (50 ทวิ is not shown yet).
- Contact and reports (owner, 2026-10-29, in the page's existing look): the footer (`#cl-help`, where the menu's
  ช่วยเหลือ goes) lists ติดตามและติดต่อ and ช่วยเหลือ. Only channels the project holds are links: อีเมลหาเรา is the email the
  privacy and terms pages give; ติดตามบน Instagram links to the owner's account (instagram.com/kraroktunngern);
  TikTok reads "— เร็ว ๆ นี้" until its address goes into `v5/brandLinks.ts`. One report form (`v5/HelpForm.tsx`) opens from the menu, the beta note under the price and the
  footer, at the kind of the button pressed; it posts to `/api/feedback-public`, which files the report in the existing
  แจ้งปัญหา system (admin inbox, LINE alert) under the account set in `FEEDBACK_PUBLIC_ACCOUNT_ID`, and sends a picture to
  the team's email. No reply times or promises; a failed send says so and keeps what was typed.

### Sign-in page (owner, 2026-10-30: "ดูสร้างสรรค์มากกว่านี้เหมือนกับหน้า landing page")

- The landing's look (`features/auth/AuthStage.tsx`, `authStage.css`): white, always light (no moon; the app's own dark or
  light setting comes back after signing in), no language switch (the language is chosen on the landing beside
  เข้าสู่ระบบ). A frosted white card (28px corners) rises in once; switching forms does not replay it.
- Around the card on computers float the landing's things: LINE, เงินเข้าเดือนนี้ with its line, a document, Gmail, the
  08:00 reminder and +฿5,000 รับแล้ว, each arriving in turn and then drifting gently. iPads keep the icons only. Phones
  put LINE and Gmail on the card's top-left edge, so they move with the card whatever form it shows. Pictures only
  (aria-hidden); nothing floats over the card, the squirrel or the top bar on any form (`tests/e2e/login-stage.spec.ts`).
- เลขากระรอก stands on the card's top-right edge, waving (its own wave, never redrawn). The page keeps room at the top
  for the bar and the squirrel however tall the form grows.
- The sign-in buttons are equal (owner, 2026-10-30: the solid Facebook blue stood out): all three white with a grey line,
  the words in the middle, and each brand's own logo on a soft circle of its colour at the left (Google's four-colour G on
  #F1F3F4, the blue f on #E7F0FE, the CI mail icon on cream #FFF1E8). Below 390px the words sit just right of the circle so
  they keep one line. A switched-off Facebook still fades as before.
- With reduced motion nothing moves; everything is simply in place.

### เลขา's replies in LINE (owner, 2026-11-06: "ถ้าเป็นคำถามธรรมดา ... ส่งทีละประโยค ... ถ้าเป็นข้อมูลอ่ะส่งเป็นการ์ด")
- Everyday talk is sent the way a friend texts: one sentence to a bubble (up to four), in the user's own tone (VOICE,
  COMMUNICATION PROFILE and MEMORY, the same as in the app; prompt LINE TALK).
- A list of records (two or more items with an amount or details: jobs, money owed, expenses, payments, documents)
  becomes one formal CI card (`lineFormat.ts` listCard): the sentence before it as a bubble, then the card (title by
  what the list is, e.g. รอรับเงิน; "N รายการ"; the total from that sentence as the amount on the band; one row per
  item, name left, amount right, date and details muted below, this year's dates without the year; "และอีก N รายการ"
  as the note; a button into the matching page), then the closing line. Steps and questions stay text.
- Text lists that stay text: the name alone, details indented below, a blank line between items.
- A picture or PDF sent in LINE (owner, 2026-11-06, "อ่านทันที แล้วเสนอการ์ดบันทึก"): kept in คลังเอกสาร, then read by
  เลขา like a file in the app's chat into its confirmation cards, with one line that the file is kept and will be
  attached on ยืนยัน; the saved card then says "แนบกับ … ในคลังเอกสารแล้ว". Nothing prepared, เลขา off, over 4 MB or not
  a picture/PDF: the earlier "เก็บไฟล์ไว้แล้ว" card that asks what the file is.
- Several pictures sent at once (owner, 2026-11-06: "การ์ดเดียว + บันทึกทั้งหมด"): nothing is said until the set is complete;
  then up to five are read together and two or more cards become ONE card (cardGroupMessage): "บันทึก N รายการ / จากรูป
  ที่ส่งมา N รูป", the total when all are the same kind, a row per card (name, amount; kind · date muted), the note that
  the pictures are kept, and buttons บันทึกทั้งหมด (primary) / ดูทีละใบ / ยกเลิกทั้งหมด.
- Each picture of a set is attached to its own record (owner, 2026-11-06: "ทำให้ส่งหลายรูปแล้วผูกบิลอัตโนมัติด้วย"): เลขา
  names each picture's record with attach_file, as in the app's chat (LINE shows no attach card); a bill or slip paid
  out goes with an expense card, a slip received with a job's card, by the record's name (linkCardsToFiles). The line
  under the card says "กดบันทึกแล้วผมแนบรูปกับรายการให้ครบทุกรูปครับ" (or how many); บันทึกทั้งหมด's card adds the row
  "แนบรูปกับรายการ N รูป", and ดูทีละใบ's ยืนยัน says "แนบกับ … ในคลังเอกสารแล้ว". A picture no card claims, a ใบ 50 ทวิ
  or a contract stays in คลังเอกสาร unattached, never a guess.

### A picture on every LINE card (owner, 2026-12-23: "ให้มันสมูทมากกว่านี้แล้วก็มีรูปภาพ ... การ์ดทุกการ์ด")
- A card about one job wears that job's photograph, the same one it has on the board (`shared/jobPicture.ts`,
  `backend/src/services/lineJobPicture.ts`): the photograph with a dark foot, ✓ and what happened in a yellow chip, the name (two
  lines; a longer one is written in full under it) and the client on it, the official squirrel small at the right, the white torn
  edge. Under it มูลค่างาน and วันรับเงิน side by side, then the other facts. A job without a picture, or an account that took the
  pictures away, gets the drawn head (`/line/saved-card/job-v1.png`); nothing asks for a picture.
- How a job stands is on every card that saves or updates it (owner, 2026-12-24: "ช่องของสถานะมันไม่เห็นคล้ายๆบนคอม ... ชื่องาน สถานะ วันกำหนดส่ง
  จำนวนเงิน รับเงินหรือยัง ... จะได้รู้ว่ามันอยู่ดราฟต์ 1"): สถานะ, กำหนดส่ง, จำนวนเงิน, การรับเงิน, one line each, in the words of the computer's table and with
  the status on its own board colour (`backend/src/services/lineJobNow.ts`; never a second set of words or colours). A day past is red
  with "เลย N วัน", money all in is green with ✓. On อัปเดตตารางงานแล้ว a งานย่อย that changed or was just added comes first, by name, with lines of
  its own (owner, 2026-12-25, of a clip that only got a brief: "มันไม่บอกสถานะเลย ... ไม่รู้ว่าคลิปนี้ระบุสถานะยัง ส่งงานยัง"): สถานะ, always, ยังไม่มีสถานะ said
  in words when it has none; การส่งงาน, ยังไม่ส่ง or ✓ ส่งแล้ว with the day; กำหนดส่ง when it has one. Under them ตั้งสถานะ (เปลี่ยนสถานะ once it has one)
  and ส่งแล้ว, quiet grey buttons that set it in LINE without the app or the model (`linePieceActions.ts`). The job's own four follow under a rule, its
  status then always called สถานะของงาน. Several pieces: a short row each, no buttons; pieces alike share one, unlike ones say so.
- Every card that saves a job still owed money says วันรับเงิน (owner, 2026-12-24: "ก็ควรที่จะแจ้งด้วยว่าเงินจะได้วันที่เท่าไร"): the day itself, with its
  credit term after it ("23 ม.ค. 2570 (เครดิต 30 วัน)"), "30 วันหลังส่งงาน" while the work is not sent, or "ยังไม่กำหนด". Work is sent unless the
  person says it is not; a day still ahead is never รับเงินแล้ว; a job with no pay day is never late for it (`shared/payDay.ts`).
  Several jobs in one card: two short lines each (status and day, amount and payment). Work still to do shows its price, never the deposit.
- Money keeps its own heads: a receipt for money out, banknotes for money in.
- Every other card has a small picture of what it is on its band (`lineScenes.ts`, `scripts/render-line-scenes.mts`): a job sheet, a
  receipt, a quotation, a folder, a calendar page, a bell, a chart. The official squirrel stands beside it, the app's own picture. No
  figure on the calendar page: a day there reads as the day of the reminder. "รอยืนยัน" is only on cards that wait.
- The card of one reminder (`backend/src/ai/lineAppointmentCard.ts`) is the exception: no band, no picture (owner, 2026-12-23: "เอาหัวการ์ดด้านบนออก
  ให้เหลือแค่เวลาด้านซ้าย ชื่อโปรเจกต์งาน ปุ่มแก้ไข และปุ่มเปิดตารางงาน แค่นั้น"). The day and time on the brick stub at the left, with a repeat or an
  earlier reminder under them; the name; แก้ไขเวลา and เปิดตารางงาน as words. The only other line allowed is ยังไม่ได้ตั้งเตือน with its reason, so
  a card never looks like a reminder that will not come. Several keep the band with the calendar and the rows under each day (owner, the same
  day, on a picture of it: "หลายรายการเอาแบบนี้").
- Lists of jobs (รอรับเงิน, กำลังดำเนินงาน, งานเดือนนี้, several saved, moves on the board) have the job's photograph at 44px beside its
  name; the first letter where the others have one and it does not; words alone when the account has no pictures.
- The 08:00 reminders and one-line answers stay words (owner: "ไม่ต้องส่งมาเป็นการ์ด มันดูรกไป").
- เมนู (`lineMenuCard.ts`, owner 2026-12-23: "ฟีเจอร์ทุกฟีเจอร์ก็จะขึ้นมาในการ์ดนั้น"): one card, rows of four icons with a name under each (งานและเงิน,
  เอกสาร, ภาพรวม, อื่น ๆ), every one opens its page or its answer. The icons are the phone home menu's own (`features/mobile/glyphs.ts`),
  CI orange on a peach disc, no headings, no counts. It comes from the menu's เมนู tile, the first quick reply, or the word typed.
- LINE shows JPEG and PNG only and keeps a picture by its address: a changed picture gets a new `-vN` name.

### Adding the LINE account (owner, 2026-12-23: "กูจะลดขั้นตอนในการใช้ไลน์ไม่ต้องกรอกสามารถใช้งานได้เลย")
- Two beats (owner, 2026-12-24: "อยากให้ขึ้นภาพกราฟิกเหมือนเมื่อก่อน ... ถามชื่อเขาก่อน ... น้องก็กระรอกแอนิเมชันตึ้งนึงแล้วเข้าไลน์เลย"). On adding, ONE card (`buildLineNotice`):
  the big ยินดีต้อนรับครับ picture, one line, the short terms with protections first and both documents, the button ตั้งชื่อและเริ่มใช้งาน and,
  small, มีบัญชีบนเว็บอยู่แล้ว. The card is kept short: LINE opens its menu by itself, and the squirrel, the terms and the button should all be in sight above it.
- The button opens the name page: the website welcome's own first step (`WelcomeOnboarding` `nameOnly`), exactly as it was: สวัสดีครับ, the name rising as it is
  typed, the glass field, the floating cards, then พร้อมแล้วครับ with the squirrel and coins. Owner, 2026-12-24, on two plainer or newer versions of mine: "เอาแบบเดิมกู
  กลับคืนมา ไม่ชอบแบบนี้". Never replace this page. Laid out in order (same day: "จัดองค์ประกอบใหม่ ... ให้เป็นระเบียบ"): only the greeting, the name and the field stand in the middle;
  the way to an existing account and the terms are together at the foot, small and grey; the cards stand straight, in rows, on the field's own left and right edges
  (two above, two below on phones, two columns on computers), and step out when the words need the room. Then the page closes into the chat, where a greeting by name comes with four pictures to swipe (`services/lineHello.ts`). Someone who skips the name and presses a menu button or sends a record gets the same four pictures once, above that first answer (owner, 2026-12-26: "รูปที่เราทำอย่าลืมเอาลงด้วย"). Nothing is asked to be recorded, no plan is sold.
- Writing works too: a name typed in the chat (or ใช้ชื่อใน LINE) gets the same greeting and pictures. The name holds nobody: a record, a question or
  a picture sent instead is answered at once under the LINE name (`services/lineName.ts`, no model call), and a hello is met with the question once.
- The pictures (`scripts/render-line-hello.mts`, `public/line/hello-vN`): Prompt, one theme, หนึ่งวันกับเลขา, on real photographs, the app's own board covers from the
  desk by the sea to the evening (owner, 2026-12-24, of a drawn sun and ground: "ไม่ชอบพื้นหลังแบบนี้", then "ค" of three). On the welcome the squirrel stands on the
  photograph's desk with the sun behind it and the words are on the front of the desk. The photographs darken only where words stand, one thing to look at on each,
  the headline is two lines at most, and everything on them is a real card, screen or document.
- Writing is the start: the first message or picture makes the account (`services/lineArrival.ts`). Nothing a person wrote is read before that card was in their chat: someone who added LINE earlier gets the card first, with
  ใช้งานเลย, which agrees and sends their own words on.
- The full menu from the first moment; a page opened from it is signed in, or shows `/line-start`: the name, with LINE's already in, and one button.
- From the second day, under an answer and never in a message of its own, เลขา asks the kind of work, then the trade right after, once a
  day at most and not under a question, a card to confirm or a failure (`lineNudges.ts` `chatQuestion`). The answer adds the trade's
  kinds of work to the list, and เลขา remembers it. The sheet is still offered after two days.

### Quotations and invoices in LINE (owner, 2026-10-30, after a competitor's LINE: cards, not question after question)
- "ทำ / ออก / สร้าง / ขอ + ใบเสนอราคา / ใบแจ้งหนี้ / ใบวางบิล" in LINE is read by fixed rules, with no model call
  (`backend/src/services/lineDocumentDraft.ts`): the client, line items ("20 รูป รูปละ 300"), the amount ("ยอด 4,000"),
  VAT, หัก ณ ที่จ่าย and เครดิต N วัน. "ขอใบเสนอราคา คุณเอ" (a name, no amount) is still a search.
- The draft card (the formal LINE card, `document` kind): ผู้ออกเอกสาร (the saved business), ลูกค้า, the lines, taxes,
  the net total, and "ยังไม่ได้กรอก" in amber for what is missing. Complete: สร้างเอกสาร, then แก้ไข / กรอกเพิ่ม and ยกเลิก.
  Not complete: กรอกข้อมูล (the LINE form) first, then สร้างเอกสาร (opens the form at what is missing) and ยกเลิก.
  A draft lasts 30 minutes; one card, one draft.
- The LINE form (`liff-add.html` draftKind=document, `liff-document.js`): one page in the job form's look, what the card
  knew filled in, the user's own words shown for reference, lines with quantity, unit and price, VAT, หัก ณ ที่จ่าย,
  credit chips (ไม่มี / 7–90 วัน) and the totals.
- ผู้ออกเอกสาร (owner, 2026-10-30: "ต้องมีที่อยู่ เลขผู้เสียภาษี เบอร์ด้วย เหมือนออกบิล"): a document from LINE needs the
  business's name, address, 13-digit tax ID and phone (`issuerMissing`; email and the bank account are optional). The
  card shows them under the name, or says in amber what is missing (then the card is not ready). The form shows a
  complete saved business as a summary with แก้ไข, otherwise its fields (as in the app's settings), filled with what is
  saved. What is filled in or changed is saved over the profile for the next document; the logo and signature stay.
- สร้างเอกสาร (card or form) saves the same unsigned draft document as the app's เลขา, through the same checked write
  (Free plan quota, validation); the same draft always gives the same document, so two presses make one. The created
  card shows the number, client and total, and opens the document in the app (signed in through LINE) to download the
  PDF, edit it or issue the next document.
- The page as a picture in the chat (owner: "ส่งรูป PDF เข้าแชทเหมือน Paypers"): สร้างเอกสาร on a complete card opens the
  form to create at once (`&create=1`, it closes by itself); the form draws the app's own A4 sheet
  (`frontend/src/liff/documentImage.tsx`, built on its own by `scripts/build-liff-image.mjs`, Thai only) and the
  server keeps it in the private `line-document-images` bucket and sends it after the created card (a JPEG under 1 MB).
- Details typed after a draft card fill it ("ลูกค้า …", "ที่อยู่ …", "รายการ … 20 รูป รูปละ 300", "VAT", "หัก 3%",
  "เครดิต 30 วัน", an amount for the one line without a price); the newest open draft (document or job) takes them.
- Every document the app makes works this way (owner, 2026-10-30: "ใบแจ้งหนี้กับใบเสร็จยังถามปกติอยู่ ... ทั้งหมดเลยที่เป็น
  คำสั่งให้เพิ่ม ต้องเพิ่มการ์ดมา", each with its picture): ใบเสนอราคา, ใบแจ้งหนี้ / ใบวางบิล / บิล (ออก / เปิด / วาง),
  ใบเสร็จรับเงิน, ใบกำกับภาษี and ใบเสร็จรับเงิน/ใบกำกับภาษี, with the app's number prefixes (QT, INV, REC, TAX, RTX).
  A receipt shows วันที่รับเงิน (today unless changed) and วิธีชำระ (โอนเงิน / เงินสด / พร้อมเพย์ / เช็ค / บัตรเครดิต, read from
  "โอนแล้ว", "รับเงินสด") and has no credit days; the A4 sheet itself (app preview, PDF, LINE picture) prints them in an
  การรับชำระเงิน block where other documents say how to pay: วันที่รับเงิน, วิธีชำระเงิน, จำนวนเงินที่ได้รับ (- when not given); a tax invoice is always VAT 7% (fixed in the form). "ขอใบเสร็จ คุณบี"
  still looks one up, "ขอใบเสร็จให้คุณบี" makes one, and "ออก…จาก INV-…" stays with เลขา.
- Expenses too: บันทึก / เพิ่ม / จด / ลง / มี + รายจ่าย or ค่าใช้จ่าย, จ่าย…, and ซื้อ… / เสียค่า… with an amount give the
  expense card; the bare request is the empty card; "รายจ่ายเดือนนี้", "ค่าใช้จ่ายประจำ", "จ่ายแล้ว" are not expenses.
- Jobs in LINE work the same way: "บันทึกงาน / เพิ่มงาน / จดงาน / มีงาน / รับงาน / ได้งาน …" in everyday words becomes
  the draft card (ยืนยันบันทึก even when everything is there; เติมข้อมูล / แก้ไข and tap answers when something is
  missing), never questions; "เครดิต 30 วัน", "หัก 3%", "ให้ร้านบี", "มัดจำ 2000", "ยอด 6000 ยังไม่ได้รับเงิน" typed
  afterwards fill it. Two jobs on one line, or a day a rule cannot place, stay with เลขา.
- Work with a day to send it (owner, 2026-12-23): "ส่ง 8 ม.ค." is read as a day still to come, never as the amount. One job is
  its own full card (photograph, pay day, kind of work, status, the 09:00 delivery reminder with แก้ไขเวลา), the same card
  เลขา makes. Several jobs in one message, a line each, are one card however many: each row its photograph, client, amount
  and "ส่ง 8 ม.ค. · เตือน 09:00 น." (no year for a day within the coming year, so the line fits). When the month's reminders
  run out, one line under the total says how many jobs have none.
- The confirm button is on every job and expense card (owner, 2026-10-30: "ปุ่มเสร็จสิ้นมันยังไม่มี"): a job needs only
  its name and amount; payment not said shows and saves as ยังไม่ได้รับเงิน (tap answers change it). Complete: ยืนยันบันทึก
  first, then แก้ไขรายการ and ยกเลิก. Missing the name or amount: เติมข้อมูล / แก้ไข first, then ยืนยันบันทึก and
  ยกเลิก; pressing ยืนยันบันทึก then answers with what is missing and the card again, and saves nothing.

### Live แจ้งปัญหา chat (owner, 2026-10-30: "อยากให้ขึ้นแบบเรียลไทม์ เหมือน IG")
- While on screen, the user's chat looks for the team's reply every 3 s, the admin inbox list every 4 s, the open
  conversation every 3 s (whichever box it is in) and the admin menu count every 20 s; hidden pages ask nothing and look
  again when shown. One look at a time, never stacked when the server is slow. No database change (polling, not sockets).

### Job form delivery date on computers (owner, 2026-10-30)
- Computers/iPads: the delivery-date calendar sits right under กำลังทำ / ส่งงานแล้ว and shows only for กำลังทำ; ส่งงานแล้ว
  has no calendar and counts as delivered today (a planned future date is set aside and comes back on กำลังทำ). Phones are
  unchanged (the date in the status section for both).

### Calendar and appointments (owner, 2026-12-12: Notion's calendar as the reference, "ปุ่มบวก ... เพิ่มงานได้ ... โยกวันได้")

- Computers/iPads: the month (or week) is one bordered table, hairline lines between days, the day's cards inside its cell
  (three, then "อีก N รายการ"). The + of a day shows on hover/focus and opens the new appointment's page at once (owner,
  2026-12-12: "กดบวกได้เลย"); a นัดหมาย / งาน (วันส่งงาน) switch on that page turns it into the job form with that day as
  the planned delivery. The one orange primary is เพิ่มนัด in the header.
- Pressing a card opens it as a page in Notion's side peek (`SidePeek.tsx`): a 520px panel from the right (920px with ขยายหน้านี้,
  remembered), the calendar still visible, Esc/✕/clicking the calendar closes it. Title large, properties as icon + label rows, then the brief
  (บรีฟ: an appointment's note up to 2,000 characters; a job's หมายเหตุ, saved with บันทึกบรีฟ). Phones keep the bottom
  sheet; a job there has the same stage, brief and files, and its button opens it in งาน.
- Appointments (`settings.appointments`, shared/appointments.ts) are white cards with a hairline border and the time in
  muted digits; job events keep the five legend colours and show the work and its money (full words on hover).
- Drag a card to another day: an appointment (its LINE reminder moves too), a job's planned delivery (its due day follows
  the credit term), money still to come on a one-payment job. Money received, delivered work and installments stay. Every
  move or delete shows a notification with เลิกทำ.
- Under the grid: the chosen day's list (appointments first) and เงินเข้าเดือนนี้ side by side.
- It was a page of its own called ตารางงาน from 2026-12-14; since 2026-12-19 it is a view of งาน (next section). Customers' words ตารางงาน,
  ปฏิทิน and ลงปฏิทิน still reach it and เลขา, and the LINE menu's picture still says ตารางงาน.
- Phones (owner, 2026-12-14: "UI ตารางในมือถือแอบดูยากไป", designs A and B): รายการ and ปฏิทิน (first called เดือน).
  รายการ is a week strip (‹ week ›, วันนี้; seven day buttons with up to three dots, today filled rust)
  over that week's days as lists from today on: a day heading (วันนี้ · / พรุ่งนี้ · / the date) with เพิ่มนัด on today
  and the chosen day, the count on the others, then one card of rows: the time or ทั้งวัน, a kind chip (นัดหมาย, ส่งงาน,
  ครบกำหนดรับเงิน, รับเงินแล้ว, เลยกำหนดรับเงิน), the name, and money on the right (green coming in, red overdue).
  ปฏิทิน is the month with a number pill and at most two short tags per day (money first, ฿12.5K from ฿10,000, "+N"
  past two), a key for green and red, and the chosen day's list under it.
  The box is one line in all four views, so the tabs under it never move: เงินรอรับ of the month, and the overdue count
  and amount under its name (amber on the terracotta).
- What is owed is never cut by a month (owner, 2026-12-27: "ไม่ต้องจำกัดก็ได้ว่าจะต้องเป็นเดือนนั้นเดือนนี้ ... กดไปก็จะเห็นยอดทั้งหมดเลยที่เป็น
  ค้างชำระ"). Pressing รอรับเงิน anywhere lists every amount still to come: the งาน page's tab and summary line open on every
  month (the other tabs keep the month chosen; while one is on, the summary's line reads รอรับทุกเดือน), the phone's เงินรอรับ
  opens on ทั้งหมด with เลยกำหนดรับเงิน first, then each month with its sum, then ยังไม่กำหนดวันรับ (เลยกำหนด and รายเดือน are the other
  two tabs), and the computer overview's card opens the same list with each amount's day.
- การเงิน on phones: เงินรอรับ and รายจ่าย are two tiles side by side (owner, 2026-12-14: "ปุ่มดูรายจ่าย หายากไป"):
  the name, then one note (overdue count in red, or this month's expenses and how many), opening their pages.
- A time is always reminded (owner, 2026-12-12: "ถ้าตั้งไปแล้วต้องเตือน ... ไม่จำเป็นต้องมีไม่เตือน"): one time per appointment
  (no "ถึง"), the reminder starts at ตรงเวลานัด and there is no ไม่เตือน choice; all day offers 08:00 น. วันนัด / วันก่อนนัด.
  เลขา reminds a new appointment at its time unless told how long before or told not to. One written down after its time
  is kept without a reminder.
- Putting things on the calendar is never limited on any plan; only the LINE reminder counts (owner, 2026-12-12: "เอาลงได้
  ทั้งฟรีแบบไม่จำกัด ... แค่ว่าจะไม่แจ้งเตือน"). With the month used up, the reminder choices are disabled with a note and the
  appointment is saved without one; เลขา does the same (the card says ไม่เตือน and why) instead of refusing.
- An appointment reminder shares the month's count with job reminders (LINE: 5 on the free accounts that keep LINE, 20 on Plus, no limit on Pro; on the web no count) and is one spoken
  line in LINE ("อีก 30 นาที มีนัด … นะครับ"). เลขา answers ว่างไหม from check_schedule and prepares เพิ่มนัด / แก้ไขนัด / ลบนัด
  as confirm cards (บันทึกนัด, เปิดตารางงาน).

### งาน: one page, four views (owner, 2026-12-19: "เอามารวมกับงานนั่นแหละ ... แต่ทำให้มันดูง่ายนะเว้ย")

- One line in the menu, งาน, with เงินค้างรับ under it. `WorkViewSwitch` stands first under the page's heading, in the same place on every view:
  ตาราง / บอร์ด / ปฏิทิน / ไทม์ไลน์ (phones: รายการ / บอร์ด / ปฏิทิน / ไทม์ไลน์, the cards being their table). งาน opens on the table,
  ปฏิทิน in the phone's bar and the LINE menu on the calendar. The addresses stay: /jobs is the table, /calendar?view= the others.
- The table (`WorkTable.tsx`) starts with five columns and no more: ชื่องาน with the client small under it, สถานะ, กำหนดส่ง, จำนวนเงิน,
  การรับเงิน. Anything else is a column the person adds. Every cell is changed where it is; the name opens the job's page.
- What is left to do is what it shows: work by its delivery day, then money still to come by its due day. Closed jobs fold under one line,
  ปิดงานแล้ว {n} งาน. No month hides a job unless one is picked. A pressed heading sorts up, then down, then as it was. A row changed
  stays where it is until the view changes.
- All five columns are read on an iPad held upright without moving the table sideways; the name gives way first.
- Phones: เดือน / สัปดาห์ over the calendar, as on computers; the week was the tab รายการ before.

### Views, board and work files (owner, 2026-12-18: Notion's Flow Board as the reference, "ปรับให้มันอิสระมากกว่านี้")

- Computers/iPads: ปฏิทิน / บอร์ด / ตาราง / ไทม์ไลน์ are tabs of one page. Phones: ปฏิทิน / รายการ / บอร์ด /
  ไทม์ไลน์; the number box says what the view is about (money due, work not delivered, money to come).
- The page always opens on ปฏิทิน, on every device (owner, 2026-12-19: "กดเข้าฟีเจอร์นี้ไป สิ่งที่ต้องทำให้เห็นเป็นอย่างแรกก็คือ
  ปฏิทิน ไม่ใช่บอร์ด"): the last view is not remembered. Only an address that names a view (a link, a refresh, back) opens it.
- ตารางงาน's four views on a phone are words on the page with a short orange line under the one shown (`.ksm-views`), in no box (owner,
  2026-12-22, of the grey track they were in: "มันไม่ควรเป็นแบบนี้"): boxed, they looked like a second row of the statuses under them. Other
  phone pages keep the grey track (`.ksm-scope`). Either stands under the terracotta, right over what it changes, never inside the header (owner, same day: "ปกติ UI มันวางกันอย่างนี้หรอ ไม่น่าใช่นะ ไม่สวยเลย").
- A job's status (`workStage`, shared/workStages.ts) is an empty, optional field for the person's own words (owner, same day:
  "ให้ลูกค้าเพิ่มเอง อย่าไปกำหนด ให้มันเป็นช่องสถานะเลย แล้วแต่ว่าจะเพิ่มไม่เพิ่ม เผื่อเขาเขียนสถานะขนส่ง"). A board starts empty, and
  no ready-made word is ever put on by the app; a board for the person's trade is only recommended, and goes on when they press it (Boards by
  trade, below). A status never changes the payment. A name typed once stays in the list for every job.
- The status says where the job stands (owner, 2026-12-23, of paid jobs at กำลังทำ and Draft6 under ปิดงานแล้ว: "ปรับสถานะกลับมาเป็นกำลังทำ
  มันไม่เด้งเข้าในหมวดกำลังทำเลย"): a delivered job, paid or not, given a word of the work is in progress again at once, on every page and for
  เลขา, its money untouched; its row leaves the closed ones and a line with เลิกทำ says so. Only a word about the time after the delivery
  (กำลังจัดส่ง, รอวางบิล, เสร็จแล้ว, Done: `isAfterDelivery`) leaves it delivered.
- Late is only for work never sent, past a day given for sending it (owner, 2026-12-23: "มันเลยกำหนดส่งงานยังไงทั้งที่กูส่งแล้ว ... กูแค่ตั้งเตือนไว้
  15 ธันวาเฉยๆ"; `shared/deliveryDay.ts`): a job taken up again reads ไม่มีกำหนดส่ง until a new day is given, a reminder's day is never a
  deadline, and with every งานย่อย ticked ส่งแล้ว the day is shown without "เลย". The same on every view, phones, the 08:00 reminders and เลขา.
- One list everywhere (`StageMenu`, after the owner's own Notion the same day: "แกะหน้าตารางให้หมด ทำให้มันคล้ายๆกัน"): a press on a
  status opens it beside the field on computers and as a sheet on phones; type to find or to add, press to choose,
  ไม่ใส่สถานะ empties it, ··· renames, recolours, moves or removes (asked once when jobs have it). Each change is kept at once.
  The phone's job sheet keeps its one row of chips. จัดการสถานะ stays for changing many together.
  The board adds three groups of its own for jobs without a status: ยังไม่มีสถานะ (first, hidden once nothing is in it), then
  last ส่งงานแล้ว (delivered, money still to come) and รับเงินแล้ว (delivered and paid in full; owner, 2026-12-19: "มันต้องมีสถานะ
  ต่างหาก"). Both stand under the person's own in the same list, behind a line; a drop or a press there is the delivery itself, and for
  รับเงินแล้ว the money too, today. งานย่อย have no รับเงินแล้ว: they hold no money.
- Work and money are two things (owner, 2026-12-19: "ถึงจะรับเงินแล้ว บางอันก็ยังทำไม่เสร็จ"): money received never moves a card, and a
  status never says whether it is paid. A card's last line has both, the status on the left and the payment on the right, each a
  small word with an arrow, changed by a press with the job not opened ("ไม่อยากกดเข้าไปเปลี่ยนสถานะ"). รับเงินครบ is recorded at once as
  today with เลิกทำ; another day, or a part of it, is asked for. Beside รับเงินแล้ว the payment is only the day it came in, so the
  status is never cut short. The table's two cells work the same way.
- Status colours are the one place with many colours (owner, same day: "เพิ่มสถานะอะไรให้มันหลากหลายสีกว่านี้"; it replaces the
  first version's warm dots; 2026-12-19: "สีเฉด อยากให้มันหลายกว่านี้"): twelve colours in four shades, soft, medium, bright and deep,
  `.wb-tone.is-t0`–`t47` in stageTones.css, light and dark, each with its own readable words (4.5:1 or more on its fill, tested). A
  column's wash is always the soft shade, more of it the stronger the status's own. A mouse picks from all 48 in one palette, a shade a
  row; a finger from the twelve colours, then the four shades of the one chosen, 44px each. A new status takes the least used, in
  `TONE_ORDER` so neighbours differ, the soft ones first; the person can change it. The saved number never changes meaning. ยังไม่มีสถานะ
  has no fill, ส่งงานแล้ว is green with a tick, รับเงินแล้ว deep green with two, and every colour has its name for screen readers: the words carry the meaning, never the colour alone. Nothing else in the app uses them.
- Board: one column per status on a pale wash of its colour, its tag, count, ··· and + at the head; white cards on it in
  light, the same colour deeper in dark. Cards have no line or hairline round them, only a soft neutral shadow, radius 18 (phones 22), and no
  icon before a word (owner, 2026-12-22: "อยากให้ดูอินเตอร์มากขึ้น", then of the icons, square tags and loose arrows: "แอบดูเก่าดูเซอร์ ... ไม่ค่อยอินเตอร์"):
  the name 15px, the client under it, the price 19px (phones 22) with its day at the other end of the line, then two pills, the status on its
  own colour and the money grey until some is in, each with its arrow inside. Columns 260px, radius 18, four beside each
  other at 1440. Phones (owner, same day: "ในมือถือยังไม่ค่อยสวย"): one row of status names is the only heading, the chosen one on white; the cards
  lie on the page itself, in no box, the next column's edge in sight; ยังไม่มีสถานะ, ส่งงานแล้ว and รับเงินแล้ว are renamed in จัดการสถานะ. It scrolls sideways inside its own frame, never the page. A card leads the
  eye down (owner, 2026-12-22: "ชื่อโปรเจกต์จะต้องใหญ่มากกว่ามูลค่า ... รองลงมาก็อาจจะเป็นวันรับเงิน"): the job's name, largest and heaviest (17.5px, phones 21px);
  the day its money comes (14.5px, phones 16.5px; the next instalment's, never a delivery day in its place); how much (13.5px, phones 15px).
  Client, planned delivery (red with "เลย N วัน" past it) and brief/file marks are small, then its status and payment to press.
  A photograph runs across the card's top with the name, client and delivery on its foot in white (owner, 2026-12-23, of six looks: "ที่ 5"): one of the
  board's 27, chosen by what the job is called (`cardPicture.ts`), no picture twice among any twelve jobs begun in a row; nothing is saved until the person chooses one (below). The dark under the words belongs to
  the words and grows with them; every photograph is measured at 4.5 (`board-look.spec.ts`). A piece's card keeps its own picture, or none.
  Computers drag a card as well. Every move says where to, with เลิกทำ.
- Phones carry a card too (owner, 2026-12-23: "เวลาย้ายโปรเจคในมือถือขอให้มันลากง่ายกว่านี้หน่อย"; `CarryCard.tsx`): held a fifth of a second it lifts,
  a small one follows the finger, never under it, and every status comes up at the foot of the screen on its own colour, two to a row (three past
  eight), at least 58px tall and with no gap to miss. At the edge of the screen the board turns to the next column and letting go there works too.
  Anywhere else it goes back. A swipe still turns the board and a slow tap still opens the job. One muted line says so until the first card has been moved.
- The job's picture goes with it everywhere (owner, 2026-12-23: "ฝากทำส่วนของปฏิทิน ตาราง และ ไทม์ไลน์ รวมด้วยนะ ... จะต้องเห็นปกข้างบนด้วย"): 40px beside the name in the
  table, the timeline and a day's cards (iPads 32px, phones 48px), and across the top of the opened job (`JobPicture.tsx`): edge to edge, 104–176px, the
  buttons on it as round white glass. It scrolls away with the page down to a 52px strip, so the buttons always stand on the picture and never on words.
- เพิ่มงาน and แก้ไขงาน wear it too (owner, 2026-12-23, of the plain form: "มันดูเลี่ยนและดูเฉยไปนิดนึง ... เพิ่มมูดโทนให้คนตกแต่งได้ด้วยก็ดี"; `JobDress.tsx`): the picture melts
  into another as the name is typed, before anything is saved. เปลี่ยนภาพ on it, at the left, opens four tones as word pills (โทนอุ่น, โทนสดใส, โทนสงบ, โทนเข้ม) and the six to
  eight pictures of one, four in a row; the chosen has the orange ring and tick of the board's covers. The same button is on the opened job. A chosen picture is
  kept on the job (`cover`) and never changes another job's; "กลับไปใช้ภาพตามชื่องาน" takes it off.
- A picture never changes by itself (owner, 2026-12-23: "เรื่องปกอ่ะ กูเซ็ตค่าไหนไว้ ควรเป็นแบบนั้นนะ"): the one a job was given is kept on it (`photo`, `keepPhotos` in shared/jobPicture.ts), so adding, deleting,
  renaming or moving any job leaves every picture on the screen as it is. Only a new job's follows its name, while the form is open. The board's own cover changes in แต่งบอร์ด alone.
  - Owner again the same day, of the board's long cover: "ถ้าบัญชีไหนปรับปกหรือโปรไฟล์เป็นยังไง ก็ควรเป็นอย่างนั้นนะ มึงอย่าเปลี่ยนรูปไปเรื่อย ... เวลากูกดรีเซ็ต เปลี่ยนเป็นวิวบรรยากาศ
    ทิวทัศน์อื่น มึงจะเปลี่ยนทำไม ในเมื่อกูเลือกอันนั้นแล้ว". What a person chose is the one thing shown, after a reload too: a choice made a moment before the page is
    reloaded or closed is saved by a request the browser finishes without the page (`services/cloud.ts`, fetch keepalive), and the page that comes back reads after it.
  - Jobs from before pictures were kept have theirs saved all at once, never some of them: by the app at its first change, and by the server in the same save when
    LINE or เลขา deletes or changes one (`photosToKeep`, `withPhotosKept` in backend/src/ai/service.ts).
  - A photograph's name never changes meaning and none is taken away (`BOARD_COVERS` only grows at its end; tests/job-photos-kept.test.ts). Never give an account a
    cover, a job picture or a profile picture it did not choose, and never replace one it has.
- A picture is never forced (owner, 2026-12-23: "ถ้าไม่มีรูปก็ไม่จำเป็นต้องบังคับให้เขาใส่รูปก็ได้"): "ไม่ใส่ภาพ" under the choice takes it off that job (`cover: 'none'`), and แต่งบอร์ด › พื้น has
  "ใส่ภาพให้ทุกงานอัตโนมัติ" for all of them (`boardLook.noPictures`; pictures people chose stay). Without one the board's card is the plain card with its name in ink, the opened job and
  the form begin with their words, and one small grey "ใส่ภาพ" is the way back. No empty frame, no words asking for a picture.
- แต่งบอร์ด (owner, 2026-12-22: "ให้ผู้ใช้แต่งบอร์ดของตัวเองได้ เช่นใส่ปก ตกแต่งเองได้ คล้ายวิชั่นบอร์ด แต่เป็นบอร์ดเกี่ยวกับงานและการรับเงิน"): a cover, the
  board's name, a line of their own, pictures and notes pinned to it (8 at most) and the paper under the columns (`settings.boardLook`,
  shared/boardLook.ts). Nothing stands over the board until they choose it. Until then the button แต่งบอร์ด is in
  every view of งาน (owner, 2026-12-24: "ใส่ปุ่มแต่งบอร์ดให้"): a pill with its word on computers, the palette in the header on phones; with a picture, on the picture alone. The app's own covers are 27 photographs of the real world, people at work
  and places to go (`public/board-covers`, `BoardArt.tsx`), and no drawings (owner, 2026-12-22: "เอารูปที่มึงทำออกให้หมดเอากราฟิกจริงๆที่เป็นโลกคนจริงๆมาใส่"; a drawing
  chosen before is the photograph nearest to it): warm or calm light, no face to know, no brand name or writing to read, free for commercial use with the source noted in BoardArt.tsx. What each shows stands on the right, the label on the left.
  A board with words and no picture has them on a solid white label (dark in dark). The label holds the money that came in this month, the money to
  come and the work not delivered; the money can be left out. Who sets a monthly goal (แต่งบอร์ด › ข้อความ, `boardLook.goal`) gets one 8px bar under
  those figures (owner, 2026-12-23: "ทำแค่แถบเดียวพอ"): "75% ของเป้าเดือนละ ฿40,000", in the green of the money that came in, full from 100% on while the words go on
  counting. Nobody sees a goal they did not set: `monthlyRevenueGoal`, which accounts start with, is not read. Pins lean one or two degrees; nothing else in the app leans.
- With a picture on it, the cover is the top of the page (owner, 2026-12-22, with a TikTok profile: "ทำให้มันขึ้นไฮไลท์สวยๆเลยแบบ tiktok ...
  ด้านบนอ่ะ"; `.bc.is-top`): edge to edge, behind the phone's bar or under the computer's sidebar, then it fades into the page's ground.
  The name (28px phones, 38px computers), the line and the figures (figure first, what it is under it) stand on the faded part
  without a card. This is the one page top that fades: every other phone header stays solid rust, and so does the board without a picture.
  - One mood and tone (owner, same day: "ปรับให้มันเป็นมูดโทนเดียวกัน"): the whole page stands on the picture's own colours, spread soft and held pale in the light and
    deep in the dark (`boardWash.ts`, worked out on the device from any picture, a person's own too), easing back to the page's ground towards
    the foot. The columns let it through at 76%; job cards stay solid. So the words need nothing behind them: no text shadow, halo or
    scrim ("เอา eyeshadow ตรง text ออก"). The picture is gone before the name begins.
  - What lies on the picture is liquid glass (owner, same day: "มันต้องเป็น liquid card ... ด้านข้างก็ต้องเป็น liquid card"): แต่งบอร์ด, the phone bar's logo and
    buttons, the iPad's menu button and the computer's sidebar. One recipe, `--lq-*`: half-clear white (dark: black) fill, 16px blur (sidebar 26px),
    a bright rim strongest at two corners, ink words; the chosen one is the lit piece. Every word is measured against what is painted behind it on
    every cover (`tests/e2e/pictureContrast.ts`): 4.5, or 3 for large words and icons. Reduced transparency gives solid fills.
  - Phones: the bar is clear, with the logo and each button on glass of its own (`.ksm-header.is-over`); past the picture it is one strip of
    glass. The four views stay under the figures. Each photograph has a cut of its own (`-tall.webp`, the main thing in the
    clear upper half). Pins lie on the clear part.
  - Computers and iPads: แต่งบอร์ด at the picture's top left, pins at its foot on the right. The four views stand under the figures at the
    right, never on the picture (owner, 2026-12-23: "เอาแท็บลงมาข้างล่างเพราะว่าถ้ามองไปดูด้านบนแล้วมองไม่เห็น", then "เอาไว้ด้านขวาสิ มันหนักซ้ายแล้ว"),
    on computers in the figures' own row (below it when pins hang there), and clear of แต่งบอร์ด's panel while it is open:
    the same glass with a smaller shadow, the open one lit and in the sidebar's orange. The page's own title is there for screen readers only.
- The top is small (owner, 2026-12-22, of the first size: "มันใหญ่ไปแล้วมันก็ดูไม่ค่อยแกม"): phone bar pieces 32px to look at and 44 to press, the
  board's name 24px on phones and 30px on computers, the sidebar's logo 27px, so the first job is higher on the screen.
- แต่งบอร์ด is small too, one thing at a time behind four tabs (ปก, ข้อความ, ของแปะ, พื้น): on computers a 312px glass panel over the page's right,
  the page not dimmed and what is on it moved over (from 1200px); on phones half a sheet, so the board itself shows each change. Covers stand
  upright, as wallpapers do (`-thumb.webp`); on phones two rows go by sideways.
- จัดการสถานะ and เพิ่มงาน over the board, table and timeline are 34px glass pills (`BoardActs.tsx`): the first wears the board's first three
  colours, the second is flat orange with its plus on a white disc.
- On the board the pins lie on the cover, on phones a row to swipe. Every choice is kept at once. The chosen cover pressed again stays (owner, 2026-12-24, whose
  cover had gone: "กูตั้งปกทะเลไว้ เวลากูเข้าไปมันก็ยังจะเป็นปกทะเลเหมือนเดิม ... มึงห้ามเปลี่ยนเอง"): it comes off by เอาปกออก under the covers alone, never by a second press; ล้างที่แต่งไว้ asks once. A picture of their own is made small on the device and kept as
  a private file in คลังเอกสาร, counted in the plan's space, and leaves it when taken off the board.
- Columns stand wherever they are dragged (owner, 2026-12-19: "โยกช่องสี่เหลี่ยมมาไว้ด้านหน้าด้านหลังสามารถโยกได้หมดเลย"), ยังไม่มีสถานะ,
  ส่งงานแล้ว and รับเงินแล้ว too: carried by the heading on computers (the others slide aside, 180ms), with เลื่อนไปทางซ้าย / ขวา in ···, and with
  the arrows in จัดการสถานะ on phones. The order is the account's (`stageOrder`).
- งานย่อย (owner, 2026-12-19, a lot of 30 clips paid in one sum: "ไฟล์ในไฟล์"): a job holds up to 100 pieces, named by one word and a
  count. The money stays on the job, so a piece never shows an amount. On the board the job is ONE card: ส่งแล้ว 12/30 with a short thin
  bar on the same line, and the next piece's day. In the job's page the pieces are a sheet with nothing round it (owner, same day, of a
  boxed first version: "ไม่ค่อยสวยเท่าไหร่"): a heading, รายการ / บอร์ด as tabs on a line, names over the columns, thin lines, the day's and the
  status's "ใส่…" only on the row being pointed at, the dots to carry a row by outside the sheet, ten rows at a time, and what is already
  delivered folded into one line under them. A piece with a picture among its files shows it, the newest, by its name and across its card. New ones are typed as a row (name, how many, first day). A press on a name opens the
  piece's own page in the same window: the way back, the one before and after and ··· on the window's top line, its three facts, then
  an open page for the brief and the files, with no row of buttons under it. Delivering every piece offers to deliver the job, never does it.
- A job with pieces still to send is work in progress, its money in or not (owner, 2026-12-23, of a paid job at ส่งแล้ว 0/12 under ปิดงานแล้ว: "ทำไมกำลังทำ
  มันไม่ขึ้นโปรเจคกู"): it counts under กำลังทำ on every page, in every view and for เลขา, and money received never closes it (`shared/jobStage.ts`). The payment
  window then starts on ยังทำอยู่.
- A piece is ticked ส่งแล้ว by the person alone (owner, 2026-12-23, of clips ticked when their job was closed: "พวกสถานะคลิปต่างๆ ที่กูยังไม่ได้ติ๊ก มึงอย่าติ๊กดิ"). A job said to be
  delivered or closed as a whole goes where it was put and stays there (`sentWhole`), its pieces as they were: ส่งแล้ว 8/12 is shown as it is, and none of them is late any more.
- ส่งแล้ว on a piece is a note, not a status (owner, 2026-12-23: "กูสามารถติ๊กได้ด้วยว่ากูส่งแล้วแต่ว่าสถานะอาจจะยังไม่เปลี่ยน"): the tick writes the day it was
  sent, which can be changed beside it, and leaves the status and กำหนดส่ง as they are. Once ticked, its กำหนดส่ง is
  no longer late and its name goes quiet, but it stays in the list under its status. Only the status ส่งงานแล้ว, or a tick on a piece without
  a status, puts it in the folded line. ส่งแล้ว 12/30 counts the ticks.
- The tick is the status's own (owner, 2026-12-23, later the same day: "กูอยู่ดราฟต์หนึ่ง กูติ๊กคำว่าส่งแล้ว ... กูแก้สถานะเป็นดราฟต์สอง ตรงที่ติ๊กคำว่าส่งแล้วจะยังไม่ติ๊ก
  เพราะว่าเราส่งแค่ดราฟต์หนึ่ง ถ้าเราเปลี่ยนสถานะกลับเป็นดราฟต์หนึ่ง แสดงว่ามันส่งแล้วก็จะติ๊ก"). This replaces "a status never takes the tick off": every status
  keeps its own tick and its own day (`sentAt` on the piece, `shared/jobParts.ts`). A piece put at another status shows that status's tick, so ดราฟ 2 is
  not sent because ดราฟ 1 was, the piece counts as still to send and its กำหนดส่ง can be late again; put back at ดราฟ 1 it is ticked, on the day it was.
  When the tick changes with the status, nobody pressed it, so the saved line is shown (not only read out) and says so: "ย้าย คลิป 14 ไป ดราฟ 2 แล้ว · ยังไม่ได้ส่ง" or
  "… · ส่งแล้ว 11 ธ.ค.", with เลิกทำ. Without a status is a
  place of its own. ส่งงานแล้ว is the end: sent, whatever was ticked on the way, and "ยังไม่ได้ส่งงาน" puts the piece back at its status with that status's tick.
  Only the delivery says any of this ("อย่าเอาไปสับสนกับสถานะรับเงินกับส่งงาน ... ส่งงานคือที่สิ้นสุด แต่ถ้ารับเงินยังไม่สิ้นสุด"): money received never ticks or
  unticks a piece, and never ends its rounds. เลขา follows the same rule and says the same words.
- Columns of the person's own on งานย่อย (owner, same day: "คอลัมน์แบบอิสระ ... อันนี้เป็นของคนงานคนไหน ... เป็นช่องเอาไว้เขียนหรือเอาไว้ติ๊กก็ได้"): the + at the end of the
  column names adds one, of the same kinds as the jobs' but no formula, at most 8, shared by the pieces of every job and apart from the jobs' own.
  The sheet then goes by sideways inside its frame with the names staying in sight and a line beside them; on phones what is filled is said
  small under the name and changed on the piece's page. An amount in one is a note and never joins the job's money.
- ตาราง is the same jobs as a sheet: an icon and a name on each column (a press sorts up, down, then back), cell lines,
  the name staying in sight, groups to press (ยังไม่ส่ง, each status in use, ส่งแล้ว, ทั้งหมด), a search, and เพิ่มงาน as the last row.
  Every cell changes where it is (owner, 2026-12-19: "ต้องทำให้มันแก้ได้"): status, delivery day, client, value and การรับเงิน (which asks
  for the day and the amount before it takes money, and can be taken back), each with เลิกทำ. เพิ่มงาน opens a row to type in, right there.
  Cell lines come with a job (owner, same day: "ตีแค่เส้นที่มันเป็นกรอบ ... ถ้ากดเพิ่มงานแล้วค่อยตี"): under the last one there is only the frame.
- คิดเงินเพิ่ม (owner, 2026-12-19: "เกินดราฟที่ 4 แล้วคิดดราฟละ 300 ... ใส่ยอดเงินได้ด้วย ให้มันดูอิสระมากกว่าเดิม"): under มูลค่างาน in the job's page, one
  line for each thing charged for, in the person's own words: its name, "ครั้งละ ฿300 หลังครบ 4 ครั้ง", − n ครั้ง + and its sum in green, then
  one sentence adding it up. Any plain amount (ค่าเดินทาง) is the same line. A status may hold an amount too, empty until typed; its heading
  then shows +฿300, a job moved there gets it once, and the notice says so with เลิกทำ. มูลค่างาน is always the whole price with these in it;
  a document has them as lines of their own.
- Taking one thing out (owner, 2026-12-19: "ลบทีละรายการได้ด้วยโดยการคลิกขวา ในมือถือก็มีปุ่มกา ... ไม่ว่าจะกดเข้าไปช่องไหนก็แล้วแต่"; RemoveMenu.tsx): a
  right click on a job, งานย่อย, status heading, คิดเงินเพิ่ม line, file, saved set or appointment opens a short list at the pointer, its ลบ in
  red; pressed in a cell or a field it first offers to empty that one alone (ล้างสถานะ, เอาวันออก). Where nothing can be right-clicked
  (phones, iPads) a grey ✕ of 44px stands on the thing itself, clear of its words, and asks once, for a finger slips. What can be
  put back says so with เลิกทำ; a job, a file, a repeating appointment and a status in use are always asked about. Words marked to copy,
  links, the brief and a field being typed in keep the browser's own list. Anything new in ตารางงาน that can be added gets the same two.
- ตาราง and บอร์ด reach the foot of the screen whatever is in them (owner, same day: "กรอบมันแอบเล็กไป ให้มันลงมาด้านล่างเลย"). Tabs on a
  computer: ปฏิทิน, ตาราง, บอร์ด, ไทม์ไลน์. A job filling the screen has its facts in two columns across the top, the brief under them and
  the files beside it, so no side stands empty.
- เลขา sets a board up for any trade when asked, in LINE and in the chat (owner, same day): statuses and sets of งานย่อย in the person's own
  words. Nothing ready-made is ever there by itself; an empty board offers เลือกเทมเพลตบอร์ด and ให้เลขาช่วยจัดบอร์ด, which opens the chat with
  the words ready and sends nothing. The card, in the chat and in LINE, shows the statuses in the board's own colours, in order, with เปิดบอร์ด.
- **เปิดบอร์ด goes to the work it is about** (owner, 2026-12-24: "กูอยากให้มึงพาไปโปรเจคนั้นเลย"): on a card about one job it opens that job over
  the board, and the very งานย่อย when one changed (`boardPath`, `/calendar?view=board&job=…&part=…`); on a card of several jobs each job's
  name opens its own and the link at the foot opens the board. An update saved in full has no ทำต่อในแอป card under it.
- **Links in a brief stand under a heading** (same day: "เขียนหัวข้อไว้ดีๆ"; `backend/src/ai/briefLinks.ts`): the heading on one line, its link on
  the next, a blank line between, numbered ones in order (ลิงก์ดราฟต์ 1, ลิงก์ดราฟต์ 2). With no name said, the draft the piece stands at names it.
  What the person typed is never rewritten. LINE's card shows the heading with the link's site at the right, on one line.
- **Boards by trade are templates to choose from** (owner, 2026-12-26: "เวลา user เข้ามาใหม่ๆ มึงก็จะแนะนำให้เขาได้ว่าควรจัดบอร์ดอะไรยังไง ให้เห็นภาพ แล้วก็ง่ายต่อการทำงานมากขึ้น";
  `shared/tradeBoards.ts`, `TradeBoards.tsx`). The first try put the recommended board, nine coloured columns wide, over the person's own ("โคตรรก ... เลือกเทมเพลตดีๆ ...
  เป็นเทมเพลตเอาไว้ให้เขาเลือก"). So: never a board over a board. งาน (ตาราง and บอร์ด, every device) keeps one thin line while there is no status: the template for their
  trade, ดูเทมเพลต, and ✕ which closes it for good. Everything else is in its own window. เลือกเทมเพลตบอร์ด: 16 pictures, two across (one on a phone), the kinds of work as
  words over them, those for this person first. A picture says what is in the template (owner, same day: "ให้มันชัดเจนมากขึ้นว่าจะมีอะไร ภาพที่โชว์ควรจะเป็นอาชีพนั้นๆ"): its first
  three columns by their names (two on an upright iPad or a phone), a job of that trade on each with its name, a photograph of the trade's own work and its งานย่อย, on one flat
  grey; the next column shows only its colour at the edge, never a word cut in half. Under it the name, one line, and how many statuses, fields and task sets come with it. The
  photographs (`TradeArt.tsx`) are free under the Unsplash License with each source noted, no brand and no face, and are never covers a board or a job can wear. A press opens one template whole: its board on grey at the left, what comes with it as plain lists
  at the right, one orange ใช้เทมเพลตนี้ at the foot (a phone and an upright iPad stack them). Ticks come only after เลือกบางรายการ. The button เลือกเทมเพลต stands beside
  แต่งบอร์ด in every view (owner, 2026-12-26: "หยน้าเทมเพจยุไหนกูหาไม่เจอ ... เพิ่มปุ่มเทมเพลตด้วย") and is the page's one solid dark button, white in the dark look, with small photographs of three trades
  (`TradeFaces`, `public/trade-faces`; owner, 2026-12-27, of the glass pill in the picture's corner: "มันแอบซ่อนไป ... มันควรเด่นเว้ย"). On computers it is always in the row where work is added, with or without
  a picture above; on phones it is the header's white pill with the word เทมเพลต (its icon alone under 375px when three tools stand there), or a dark pill on the picture (icon alone under 360px). The table's tools stay on one line:
  under 1440px the photographs step out there, under 1500px แต่งบอร์ด is its icon alone. Also reached from จัดการสถานะ and the empty board.
  ใช้เทมเพลตนี้ puts it on and opens the board; เลิกทำ takes all of it off. The trade comes from the sign-up answers, else the names of the jobs, and the window says which.
  The example jobs are never put on the board, and a template never changes or removes a word of the person's own. No AI, so it costs nothing.
  Steps follow how the trades work: selling property (sw19.co.th/th/blog/sell-house-condo, savcurv.com/calculator/real-estate-agent-commission,
  breeze.pm/real-estate-project-tracking), interiors (amminterior.com, vasana.co.th/installation), events (ahaslides.com/th/blog/event-planning-checklist).
- หน้างาน is worked on from its rows too (owner, 2026-12-19: "มันไม่สามารถเพิ่มตรงหน้างานได้หรอ ... ทำไมมันต้องเข้าไปตารางปฏิทิน"). One
  status on a phone's card, never two: the person's own word in its colour when the job has one, else กำลังทำ / เสร็จแล้ว; its menu has those two,
  then สถานะของคุณ, then เพิ่มสถานะ. คิดเงินเพิ่ม stands under the amount, and becomes its sum once there is one. งานย่อย 1/3 unfolds the
  pieces under the row. Jobs the chosen month leaves out are counted at the foot, with ดูทั้งหมด.
- Own columns (owner, same day: "อยากให้มันครอบคลุมทุกอย่าง"): เพิ่มคอลัมน์ at the end of the heading row in ตาราง and หน้างาน, under the facts on
  a job's page and in its form (a phone has no table). A name and one of seven kinds, each with its icon; none are suggested. The job's name
  stays in sight while the rest scrolls sideways. Money in them is a note: the form says it is not in มูลค่างาน or income, and the heading
  adds it up. ··· renames, moves and deletes; a deleted column says how many jobs use it and comes back whole with เลิกทำ.
- สูตรคำนวณ (`FormulaBuilder.tsx`, owner 2026-12-23: "เพิ่มคอลัมน์สูตรตามงาน ... ยังใช้ไม่ได้จริง"), the seventh kind: chosen, never typed as signs. One step a
  line, worked from top to bottom as on a calculator: a figure of the job, one of the person's number columns, a number, or a new column
  made on the way (ต้นทุน). It opens on จำนวนเงิน × 10% with one of their own jobs worked out under it. Read-only in the table, nothing kept on the
  job, never income. Taking out a column a formula counts with says so.
- The connected Google Sheet is its own logo among the page's buttons (owner, same day, of the white line over the list: "รู้สึกว่ามันโดด"), 40px on a
  computer and 44px on a phone, in หน้างาน and รายจ่าย: one press opens it; its name and last reading on hover. Only what waits for the person
  (rows gone, a sheet that cannot be read) is a line. The bar's buttons and search field share one height and corner.
- Nothing typed in place has a save button (owner, same day: "กูพิมพ์ลงไปไม่ต้องให้กูกดเสียเวลา"): the brief is kept a second after the
  typing rests, and one green line says so.
- ปฏิทิน shows a job's delivery as a small card: name, client, the status in its colour. Money stays a tinted line.
- Each view has its own icon beside its name, on phones too.
- A job opens in the middle of the screen, from every view (owner, same day: "ต้องขึ้นเป็นจอสี่เหลี่ยมตรงกลาง ... กดขยายมันก็จะกลายเป็น
  จอใหญ่ทันที"): `CenterPeek`, 760px wide, never a panel from the side. Its one size button fills the screen, where the
  brief moves beside the facts; it always opens in the centre again. Appointments open the same way. Phones keep the sheet.
- Every fact on that page is changed where it is read (`JobFields`, owner: "กดแก้ได้ตรงในหน้านั้นเลย ทุกตรง"): plain words that show a
  soft wash under the pointer and an orange ring while typing, never a row of boxes. Enter or leaving keeps it at once,
  Escape does not. What is typed, the brief too, is kept without a word (owner, 2026-12-23: "กูพิมพ์ก็คือพิมพ์ กูลบก็คือลบ"); so is what is
  chosen with a press and seen where it was pressed: a status, a tick, a day, a kind, a picture (owner, 2026-12-23, of "ย้าย คลิป 4 ไป Draft1 แล้ว":
  "ตรงนี้เอาออก"); screen readers still hear it. Only money that changed and a piece taken out are said in one green line at the top, with
  เลิกทำ, and no toast covers the page. A wrong value is
  said under its field and is not saved. The sums are the form's own (`jobFieldEdits.ts`, tested). Receiving money keeps its
  dialog, and instalments stay in the form. A new field of a job is added here too.
- Every column's name is typed over with a press on it, ยังไม่มีสถานะ and ส่งงานแล้ว too (`settings.stageNames`); what the two
  hold never changes with the name. เพิ่มสถานะ is a quiet grey button after the last column, never between columns or orange.
- The facts are close, small rows (32px on computers, 44px for fingers), and the room they leave is the brief's: an open white
  page with no box round it (owner: "ช่องระยะห่างมันแอบใหญ่เกิน ... ไว้หน้าโล่งๆขาวๆไว้ ... ให้คนพิมพ์"). Full screen gives it everything right of the facts.
- The brief (บรีฟ / หมายเหตุ) grows with its text and keeps what was typed on close. A link in it is orange and opens with a
  press right where it is written (`.wb-ink` draws the same words over the box), never in a list of its own. Then ไฟล์งาน (files of คลังเอกสาร with that job on them) with แนบไฟล์. Files sent in LINE land here: a picture that
  is not about money asks รูปนี้เป็นของงานไหน; a set sent together is asked about once.
- Phone ไทม์ไลน์ is the computer's own (owner, same day: "อยากให้มันเหมือนคอม ... มันจะได้ดูง่ายมากกว่า"): `TimelineView` with
  `phone`, never a second design. The line of months down the left, the month's sum, then its jobs, all in sight. In the
  narrow column a row has the name and the amount on one line, the day and the client under it, and a short chip
  (อีก 5 วัน, เลย 3 วัน, รับแล้ว ✓); words are 12.5px or more and presses 44px.

### Import: เลขากระรอก suggests unknown columns (owner, 2026-10-30)
- People moving from another app bring files whose columns are not named like ours. The import's own rules run first
  (header words in Thai and English, the values); the columns they cannot name are sent to เลขากระรอก automatically,
  free for every signed-in account (no Krarok tokens; 6 a minute, 30 a day; the real cost is recorded and counted in the
  daily AI cost cap). Only those columns' headers and up to 5 short samples go out, with emails and long numbers masked
  (`backend/src/ai/columnMapping.ts`, `frontend/src/features/import/aiColumns.ts`).
- The answer only names a field per column; amounts, dates and statuses are still read by the import's rules. Each
  suggestion shows "เลขาแนะนำ · ยืนยัน" and blocks the review until the person confirms or picks another field; a column the
  person already chose is never changed. Confirmed layouts are remembered like any other choice. A guest, the AI off or
  any failure: the import goes on as before.

### Files in the เลขากระรอก chat (owner, 2026-11-04: "user ที่ชอบจดใน Word ใน Excel ... โยนลงในแชทเลย ... รองรับไฟล์แทบจะทุกไฟล์")
- Besides pictures and PDFs, the chat takes Excel (.xlsx .xlsm .xlsb .xls), CSV/TSV, OpenDocument (.ods .odt .odp), Numbers,
  Word (.docx), PowerPoint (.pptx), RTF, HTML, Markdown, JSON, XML and plain text (`features/assistant/fileText.ts`). They
  are read into text on the device (the file never leaves it) and sent as `text/plain`; each spreadsheet tab gets the totals
  of its money columns worked out on the device (rows saying รวม and ID columns left out). 30,000 characters a file,
  192 KB of text a message (server: 128 KB / 256 KB). Old .doc/.ppt, Pages and Keynote ask to be saved again.
- The tray and the sent message show the file with its icon and what it held ("Excel · 3 แถว"); tapping opens the text
  เลขา reads. The latest spreadsheet or document of a chat goes again with its own earlier message so follow-up questions
  still have every row. Text files are never vault attach cards. LINE does not take these files yet.

### Personal data never leaves for the AI service (owner, 2026-11-04, a customer's PDPA report: "มึงควรปิดให้หมดอย่าให้มี")
- `shared/privacyMask.ts` masks every file's text before it is sent: on the device (import column samples, the import
  chat, a spreadsheet, document or text file in the เลขา chat) and again on the server (`columnMapping.ts`,
  `importChat.ts`, `attachment.ts` for text/plain). Masked: emails, any run of 9+ digits (phone, ID, tax, bank, card),
  links, @handles, addresses (two address words in one cell or line), names with a title; in a table, a contact
  column (อีเมล, โทร, ที่อยู่, เลขประจำตัว, ไลน์ ...) whole and people's names in a client column. Amounts, dates, statuses
  and business names stay. The tokens are Thai (`[อีเมล]`, `[เบอร์/เลขบัญชี]`, `[ที่อยู่]`, `[ชื่อบุคคล]`, `[ข้อมูลส่วนตัว]`).
- Saving from a file never uses the masked text: the import and the chat's file review read the file on the device.
- Pictures and PDFs are sent as they are (no reader on the device yet); text typed by the person is theirs to send.

### Consent before sensitive data (owner, 2026-11-05: "อะไรที่มันเป็นข้อมูลที่เซนซิทีฟทุกจุด ... ให้เขายืนยันหรือยินยอมเราก่อน")
- Records: `shared/consents.ts` (keys `terms`, `ai`, `line`, each with a version), kept by the server in the private
  state (`/api/consent`); a new version asks again. The device keeps a copy per account (`services/consent.ts`) so the
  dialogs never flash; the server's record is what counts. Asked once (owner, 2026-11-05: "ไม่ต้องถามทุกครั้งเวลาเปิด
  เว็บไซต์"): an agreement the server has is remembered on the device, and a record that cannot be read (offline, a busy
  server: 503) is "not known yet", never "not agreed", so no dialog or card comes back because of it.
- Terms (`app/TermsGate.tsx`): once, for a new account only (made from 5 Nov 2569, `asksTerms`; owner: "ถามแค่ครั้งเดียวพอ
  ตอนที่เขาเพิ่งสมัครมาใหม่"), before anything else opens (onboarding, tips, the radar and the team's message wait for it). Two ticks: the terms and privacy policy, and that client details are the person's to use.
  It never closes by itself. Computers and iPads (owner, 2026-11-05, design B "เอาแบบนี้"): one card, 900px at most, in
  two halves: a cream side (brand lockup, "เราดูแลข้อมูลของคุณ", three promises from the privacy policy in white round
  icons, the once-only note at the foot; 340px, 288px under 1024px) and a white side (title, the two choices as cards
  with a round tick that turn orange with an inner ring when ticked, then ไม่ยอมรับ ออกจากระบบ and the orange button at
  equal width). Phones keep their bottom sheet with the grey group of two ticks.
- เลขากระรอก (`features/assistant/AiConsent.tsx`): a direction-A card in place of the message box in the full chat, the
  floating window, the phone sheet and the import window, until agreed. The server refuses chat, voice and the import
  chat without it (428 `ai_consent_required`) and LINE asks the person to agree in the app. The line under every box:
  "เลขาตอบผิดได้บ้าง โปรดตรวจก่อนกดยืนยัน · คำตอบเป็นข้อมูลประกอบ ไม่ใช่คำปรึกษาทางภาษี บัญชี หรือกฎหมาย".
- LINE: the existing "before connecting" dialog is the consent and is recorded before the code is made; disconnecting
  withdraws it. Settings › ความยินยอม lists all three with their dates and how to withdraw each.
- Short privacy lines (one muted line, never a block): the client section of a document (computer and phone), the
  issuer's details (who will see them), the vault upload, the แจ้งปัญหา box and the public report form.
- Tone (owner, 2026-11-05: "อ่านรู้สึกว่ามันอันตราย ... ข้อมูลส่วนตัวคุณอาจจะไปอยู่ที่ต่างประเทศ ... สรุปมันปลอดภัย
  จริงไหม"): every consent and privacy line first says how the data is looked after (used only to answer you, never used
  to train AI, masked automatically, you confirm before anything is saved, change your mind any time), then what the
  person should do, as advice ("แนะนำให้ครอป…"), not as a failure ("ปิดให้ไม่ได้"). No alarming words in the app
  (นอกประเทศไทย, ส่งทั้งไฟล์, โดยชอบ, ไม่กระทบการประมวลผล); where processing happens and the legal detail live in the
  privacy policy, linked from the card. Never claim a protection the code or the providers' terms do not give.

### ใส่โค้ด รับ 200 โทเคน, แนะนำเพื่อนร่วมอาชีพ (owner, 2026-11-05: Fastwork's invite card as the reference, "ตัดไอ้ไลน์ออก", "ทำเป็นปุ่มเล็กๆ ... ไม่ต้องเป็นการ์ดใหญ่", "บอกเขาด้วยว่ามันคือโทเค็นอะไร", then round 2 "กูอยากให้มันมีปุ่มให้ใส่โค้ด ... โค้ดกูจะได้ประมาณสัก 5 สิทธิ์ ... แนะนำกันต่อกันเอง")
- The one who enters a friend's code gets 200 tokens at once; the friend gets nothing, the gift is what they pass on. Any
  account with a confirmed email enters once; every code takes 5 people, the owner's too; 100 rewards in all.
- No banner or card on the overview: one button in solid CI orange #E65F2B with white text and two lines. While the
  account may still enter a code: "ใส่โค้ด รับ 200 โทเคน / สำหรับใช้งานเอเจนต์เลขากระรอก"; afterwards: "แนะนำเพื่อนร่วมอาชีพ /
  ให้ใช้เลขากระรอกฟรี 200 โทเคน". Never "ชวนเพื่อน": the words are for people at work, not a social app.
  - Phones (owner, 2026-11-10: "UI ปรับในมือถือด้วย"): the same formal button under the quick actions, 50px with 14/12px
    lines, and the paper plane beside it as a 50px cream circle like the quick actions (--ksm-selected fill, orange icon).
  - Computers and iPads (owner, 2026-11-10: "ฝากแก้ในไอแพดให้อยู่ตำแหน่งนี้ แล้วก็ปรับ UI หน่อยให้มันดูทางการกว่านี้ ปุ่มแนะนำ
    เพื่อนเอาเป็นเครื่องบินพับกระดาษ"): always in the overview header before the month picker; formal: 44px, a ticket icon
    (a paper plane once a code is entered) instead of the squirrel, 13/11px lines, no shadow, no chevron. Beside it, while a
    code may still be entered, แนะนำเพื่อนร่วมอาชีพ is a round 40px glass paper-plane button like the bell (aria-label and
    title say แนะนำเพื่อนร่วมอาชีพ). Where the header is too narrow (iPads upright), the whole group of controls moves under the
    title, right-aligned, still above the header line (PageHeader keepTitle). `features/referral/ReferralCards.tsx`.
- One window, three faces (data-view): enter (the squirrel, the title, "ใช้งานเอเจนต์เลขากระรอกฟรี · กรอกได้ครั้งเดียว",
  the code field and รับโทเคน in one row, the rewards left, a link to one's own code); done (the squirrel celebrating,
  "ได้รับ 200 โทเคนแล้ว", คุยกับเลขากระรอก dark, แนะนำเพื่อนร่วมอาชีพ outlined); share, after Fastwork's card ("แนะนำเพื่อน
  ร่วมอาชีพ", "โค้ดนี้ใช้ได้แค่ 5 คน เลือกคนที่ได้ใช้จริง", the code large in monospace in a bordered box with one dark rounded คัดลอกโค้ด or "ใช้ครบแล้ว",
  what the friend gets, used n/5 and the rewards left). No LINE. Centred (440px) on computers, a sheet from the bottom on
  phones; × / Esc / the backdrop close it. A shared link (?ref=) opens the enter face once with the code in it. In เลขา's
  chat an account without Pro that may still enter a code sees "มีโค้ดแนะนำ รับ 200 โทเคน" with ใส่โค้ด.

### Live steps and the file check (owner, 2026-11-04: "แบบของ Claude หรือ GPT ขึ้นสถานะไว้" / "ขึ้นหน้าแบบว่าเหมือนกำลังเช็คงาน")
- While เลขา works on something heavy (owner, 2026-11-04: "เวลาถามสั้นๆง่าย ไม่ต้องขึ้นสถานะเรียลไทม์ จะขึ้นก็ต่อเมื่อโดนถาม
  อะไรยากๆ": files sent, cards being prepared, a web search, a hand-over to prepare entries), the typing dots become the
  steps, with no box around them ("เอากรอบเทาออก"): "เลขากระรอกกำลังทำงาน" with the seconds, then each step with a green
  tick when done and a small turning mark on the current one (`ChatWorkSteps.tsx`, `workSteps.ts`). Quick questions keep
  the dots and fold no steps. The device's own steps
  (reading each file, checking its figures) come first; then the server's (`shared/assistantProgress.ts`: model steps and
  tool names only, never model or vendor names or account data), streamed as JSON lines when the chat sends
  `Accept: application/x-ndjson`. After the answer the list folds above it: "ขั้นตอนที่ทำ N ขั้น · S วิ".
- A spreadsheet (or a Word table) that reads as jobs or expenses gets a "ตรวจไฟล์" card under the message (`fileCheck.ts`,
  `ChatFileCheck.tsx`): the import's own rules, planned against the account's own rows (`import/importActions.ts`), so its
  figures are what is saved and nothing is saved twice. Steps that tick (tabs and rows, columns matched, compared with the
  app, ready to save), then: jobs and total value, a green/caramel bar received against owed, three tiles รับครบ /
  ยังไม่ถึงกำหนด / เกินกำหนด, expenses, every row to be saved (jobs, then expenses; four shown, ดูทั้งหมด for the rest), and
  "ตรวจความครบถ้วน": columns the app has no field for (kept in the note), tabs left out and why, rows missing something
  with their fixes as chips, the file's รวม rows compared, before/after withholding. The one primary "บันทึก N รายการ"
  saves in the chat (owner, 2026-11-04: "ถ้าเขาอยากทำในนี้ก็ให้เขาทำในนี้"), then ดูงานที่บันทึก / ยกเลิกการบันทึกนี้.
  The card is เลขา's report, on its side of the chat with its avatar, under the person's file ("ควรจะอยู่ฝั่งของมึงที่เป็น
  รายงานมึง"); nothing on it leads to the import window ("ไม่ต้องไปโยงเข้าไปในไฟล์ export"). เลขา gets the figures first and is
  told never to send the person to another page or to export. An import of the person's own file does not open the
  overdue radar.

### Import offered once, when the account is new (owner, 2026-11-04, then 2026-11-05)
- A friend did not know the import existed, so the welcome questions end with "มีข้อมูลเดิมอยากย้ายเข้ามาไหม?" (step 5);
  มี opens ย้ายข้อมูลเข้าแอป right after. It is asked only there (owner, 2026-11-05: "เริ่มจากดึงข้อมูล ... ไม่ใช่ต้องเอาไว้
  ตรงนั้น มันควรถามตั้งแต่ตอนที่เราเพิ่งสมัครบัญชีใหม่"): the overview has no import card. The Jobs page and Settings keep
  the import.

### Import as a chat with เลขากระรอก (owner, 2026-10-31: "ทำให้มันเป็นแบบแชท ... ตรงไหนที่ไม่สามารถดึงได้มันก็แจ้งเขาเลย")
- "ย้ายข้อมูลเข้าแอป" replaced the 4-step dialog on every device (`features/import/ImportChat.tsx`, `importChatModel.ts`,
  `ImportReview.tsx`, `importChat.css`): a centred window on computers and iPads, the Modal's sheet on phones (opened from
  the Jobs page's tools sheet and Settings › สำรอง & นำเข้าข้อมูล). The file is read in the browser by the same rules as
  before; nothing is saved until นำเข้า; the whole import can be undone for 7 days.
- The conversation, top to bottom: เลขา's hello with the drop place, the file as the person's message, เลขา's reading
  (tabs, columns that matched with ✓, columns to confirm with ใช่ / เปลี่ยน, columns the app has no field for kept in the
  note with ไม่ต้องเก็บ, tabs not imported and why), the before/after-withholding question when the file has withholding,
  the groups of rows that need a decision (one primary issue per row, each with its fixes as chips: ใช้วันนี้,
  ใช้วันสิ้นเดือน, นำเข้าตามที่อ่านได้, ข้าม N แถวนี้, ดูแถว), rows skipped by themselves in one muted line, typed messages,
  then the summary card (งาน / รายจ่าย / ไม่นำเข้า, the file's totals, ดูทุกแถวก่อน and the one primary นำเข้า N รายการ).
- The check step by step, then short cards (owner, 2026-11-04: "ขึ้นสถานะแล้วก็แจ้งมาว่าอะไรเป็นยังไงบ้าง แจ้งการ์ดแบบเป็นสวยๆ
  ดูง่ายๆหลายอันได้เลย แล้วก็รายงานว่ามันผ่านไม่ผ่าน", replacing the one report card of the same morning). The window's bar
  shows where the person is: เลือกไฟล์ → ตรวจไฟล์ → ตอบคำถาม → นำเข้า. After the file, เลขา's steps tick one by one
  (`import/ImportSteps.tsx`: อ่านไฟล์, จับคู่คอลัมน์, เลขาดูคอลัมน์ที่ไม่รู้จัก when asked, ตรวจยอดกับแถวรวม, เทียบกับรายการ
  ในแอป, สรุปผล, each with its finding once it ticks; reduced motion shows them done) and fold to "ตรวจไฟล์ครบ N
  ขั้นตอน". Then "ต้องตอบก่อนนำเข้า" with its own count when there are questions, and the report as one card (owner's
  picture, 2026-11-04: "อยากให้มันเป็นการ์ดแบบนี้ดูง่ายดี", `ImportRowList.tsx`): the file with its word (ผ่าน green / ต้องตอบ
  N ข้อ or ผ่าน · มีจุดที่ควรดู caramel / ยังนำเข้าไม่ได้ rust); "ตรวจสอบก่อนนำเข้า" with "N/M รายการ"; four tiles (มูลค่างาน
  ทั้งหมด, เงินค้างรับ หลังหัก ณ ที่จ่าย, รับเงินแล้ว in green, รายจ่ายทั้งหมด); one box, "มีข้อมูลที่ควรตรวจสอบ" with one line
  and its items, or "ตรวจแล้ว ไม่พบจุดผิดปกติ" with the totals check; งาน / รายจ่าย tabs; each row a card with a round tick,
  the name, client or category, a chip (รับเงินครบแล้ว / รับมัดจำแล้ว / เกินกำหนด / รอรับเงิน), the date, the amount and
  ดูรายละเอียด (a chevron on phones); rows that leave themselves out (folded into a job, transfers, totals, already in the
  app) are not listed. At the foot: one sentence on what to do, the full-width นำเข้า N รายการ, and แก้ไขแบบตาราง ·
  ตั้งค่าคอลัมน์ · เปลี่ยนกลับ.
- Every fix is kept so เปลี่ยนกลับ restores what was there. White grouped cards, the user's bubble in cream, the CI type
  (IBM Plex Sans Thai, `--font-sans`; owner, 2026-11-04: "เอา text CI ดิ"), chips are pills (quick replies), one orange primary.
- Typing to เลขา (owner's answer, 2026-10-31): free for every account, 10 messages a file, 3 files a day, 6 a minute, no
  Krarok tokens (`backend/src/ai/importChat.ts`, action `import-chat`). It gets the message, the tabs and columns (headers,
  current fields, 3 masked samples) and the problems' counts, never the rows; it answers with a short reply and at most 8
  actions from a fixed list (set a column, a tab's kind, include a tab, fill dates, skip or confirm a problem, amounts after
  withholding), applied by the app's rules.

### Overdue report (retired 2026-10-30)
- The iPad report dialog (rounds 1–3: 5d92c8d, 4421258, 20d6cd0, light mode 9642fae) was replaced by the fullscreen
  Credit Radar on iPads too (owner: "อยากได้แบบเต็มหน้าจอ ... ของบนคอมแล้วก็ iPad"). It is in git history.

### Credit Radar (owner's brief "KRAROK — FULLSCREEN HOLOGRAPHIC CREDIT RADAR", 2026-10-30)
- Computers and iPads (744px+, `RADAR_QUERY` in `radar/desktopQuery.ts`): the once-a-day overdue check opens a
  fullscreen radar (`features/receivables/radar/`: `CreditRadar`, `HolographicSquirrel`, `HoloScreen`, `CreditCard`,
  `ConnectionLines`, `RadarSummary`, `radarData.ts`, `creditRadar.css`). Phones keep their alert.
- Two layouts. Wide (stage 900px+ and wider than 1.2× its height: computers, iPads in landscape): cards in a column each
  side (columns 256–360px). Tall (iPads in portrait): the radar on top, cards two by two under it (as many rows as leave
  the radar 340px+), lines to the middle of each card's top, the four figures in one row with the buttons under them.
  The hologram screen shows when the radar is 340px+ (two log lines under 420px).
  Touch: a tap opens the job; there is no hover or mouse parallax.
- Alive (owner, 2026-10-30): the squirrel blinks, its paws keep typing, and every 7 s its eyes look left then right with the
  head tilting a little (Mascot `glance`). Left alone (10 s after opening, 9 s between turns, 15 s after anything the
  person does; never while the pointer is on a card, the full list is open, the tab is hidden or with reduced motion), it
  swipes (its wave) with a light sweeping across the screen and the next-page arrow or next tab glowing, and the radar
  turns to the next page, then the next status, round and round.
- A click on a card: the card blinks slowly twice, then the jobs page opens with that job scrolled to and blinking slowly
  three times (the app's own spotlight), so it is clear which job it was.
- Opens by itself once a day (the overdue check), or by hand any time: the "เรดาร์เครดิตเทอม" button at the top right of
  the receivables page (computers and iPads; owner: "ดูในคอมยังไง ต้องกดตรงไหน"), or the link `?radar=1`.
- Data: the jobs as saved, with the receivables page's rules (owed = pending > 0 and sent; due = payDate; due soon = within
  7 days); green only for jobs marked paid in full in the last 7 days; days on the Bangkok calendar. "เงินค้างรับทั้งหมด"
  never includes money already received.
- Follows the app theme (owner: "ทำโหมดสว่างด้วย"): dark = obsidian with copper light; light = Liquid Amber daylight
  (cream #FFF9F4 with soft amber glows, white glass cards with copper edges, a light amber stand with the colour logo,
  a light hologram screen; text in ink #1C1917, red #C43A3A, amber #A8650A, green #138A55). Header: "เรดาร์เครดิตเทอม · ข้อมูล ณ date", "ต้องติดตาม N รายการ", counts; the round close
  button top right (turns and glows on hover); Esc closes (the full list first); focus stays inside and returns after.
- Centre: the squirrel is the app's own Mascot (happy, headset, paws typing; its little keyboard and paper left out with
  `typingKit={false}`), floating (3.6 s) on an amber stand with the Krarok mark. In front of it, at chest height, a sci-fi
  screen (owner, 2026-10-30: "จอด้านหน้าน้อง ... เหมือนในหนังแฟนตาซี", instead of the laptop and the hologram rising from it;
  first blue, then the CI copper: "ให้มันเป็นโทนสี CI เราดีกว่า มันเด่นแปลกๆ"): see-through, copper edge and top light, scan lines, a glare passing now and then; "กำลังตรวจเครดิตเทอม",
  a small radar, the counts and the jobs of the status on show typing in with a cursor (compact on a radar under 420px,
  where the stand's mark is left off). Around them: a beam, rising sparks, a base pulse every 2 s, three tilted orbit rings
  turning (22/30/40 s), an upright radar disc with a scan line turning every 24 s, ambient glow (4 s). No status circles
  around it (taken off 2026-10-30: the lines through them looked random). The header has no date line (owner asked to remove
  it).
- One status at a time (owner, 2026-10-30: "เกินกำหนด 9 รายการ ก็ขึ้นแค่ 9 รายการที่เกินกำหนด"): tabs under the title —
  เกินกำหนด · ใกล้ครบกำหนด · รับเงินแล้ว · ยังไม่ถึงกำหนด, each with its count (empty ones dimmed); it opens on the first
  that has jobs. The cards, their lines and the squirrel's screen show that status only; more than fit turn over with
  ‹ 1–6 จาก 9 › (beside the tabs; in the summary bar on tall screens).
- Cards left and right (as many as fit, one to four a side, the chosen status in order of what needs a look first): client, job,
  status badge, amount, days, ส่งงาน / ครบกำหนด / วันนี้ (or รับเงิน) in order. They come in one by one, float slowly out of
  step, hold still and lift with a glow under the pointer; overdue cards pulse red softly. A click opens the job's form.
- Lines from the squirrel's edge to each card, measured from the cards' layout (again on any resize); a light runs along
  each now and then; the hovered card's line lights up, the rest step back.
- Bottom bar: เงินค้างรับทั้งหมด (largest), ต้องติดตาม, เกินกำหนด, ใกล้ครบกำหนด (counters on open and when a figure
  changes), "ดูทั้งหมด N รายการ" (a grouped list panel) and ไปที่เงินรอรับ.
- Loops are CSS transform/opacity only; they pause while the tab is hidden and stop with reduced motion. Mouse parallax
  moves the backdrop and rings by a few px through CSS variables (no React render).

### Admin: ผู้ใช้งาน and ส่งข้อความถึงผู้ใช้ (owner, 2026-11-03)
- ผู้ใช้งาน (`groups/AdminActivity.tsx`): status tiles (online, today, 7 days, 8–30 days, 30+ days, no data), a day × hour
  heatmap in one hue (the brand orange, light to dark, with a น้อย → มาก legend and the busiest hours in words), and a
  table; a row opens a side panel (computers and iPads) or the phone's sheet: days used, hours used, latest visits.
  Status chips always carry their words. Data: `shared/userActivity.ts` (visits kept by the presence heartbeat).
- ส่งข้อความถึงผู้ใช้ (`groups/AdminBroadcast.tsx`): the composer beside a preview of the window people see; below, the
  message showing now with sent / seen / answered / closed / average score, the score bars and the answers.
- The window people see (`broadcast/BroadcastPrompt.tsx`): the shared Modal (centred on computers and iPads, the sheet on
  phones), the logo as the team's avatar, the words, five stars, a reply box, ส่งคำตอบ and ปิด. Formal, no mascot.
  It waits for every other window, guide and poster to close (not for the cookie choice: the banner steps aside while
  it is open), asks again when an app left open comes back on screen, and the admin page opens it as a preview
  (ดูหน้าต่างจริง) because an admin account is never shown its own message.

### Admin: แบนเนอร์/โฆษณา (owner, 2026-12-11: "แนบรูปภาพแล้วก็ขึ้นได้เลย แล้วกำหนดได้เลยว่าจะขึ้นอะไรยังไงกี่วัน หรือสำหรับยูเซอร์คนไหน")
- The owner only (the same rule as ส่งทาง LINE): a tab after ส่งข้อความถึงผู้ใช้ on computers and iPads, a tool in ข้อความ on
  the phone admin page. Data: `shared/popupBanners.ts`, the list in the owner's private state, the picture shrunk in the
  browser (`groups/popupPicture.ts`, ≤1280 px, about 450 KB) and served from `/api/popup-banners?picture=` (same site).
- The form (`groups/AdminPopupBanners.tsx`) beside the real card on a dim stage (under it on phones): picture, optional
  title / text / button words + link (an app page such as /plans, or https:// in a new tab), แสดงที่ ในแอป / หน้าเว็บไซต์ /
  ทั้งสองที่ as chips, start and end in Thai time with 1/3/7/14/30-day chips, ความถี่ ครั้งเดียวต่อคน / วันละครั้ง /
  ทุกครั้งที่เปิด, who sees it in the app (plan chips Free / ทดลองใช้ฟรี / Plus / Pro, LINE, account age) and ความสำคัญ.
  ดูหน้าต่างจริง opens the real window. Below, every banner: picture, status chip with its words, place, dates, audience,
  and devices that saw it / tapped / closed it; แก้ไข, หยุดชั่วคราว / แสดงต่อ, ดูหน้าต่างจริง, ลบ.
- The window people see (`popups/PopupBanners.tsx`): one centred card on every device (phones too, not the sheet), the
  picture on top at its own shape, the title, the text and one orange button; ✕ is a dark round button on the picture's
  corner; the scrim, Esc and ✕ close it. The card is as wide as fits the screen's width and height (at most 420 px).
  One banner at a time (highest priority, then newest). In the app it waits like the team's message (welcome questions,
  guides, the LINE poster first, any open window) and never opens on แพ็กเกจ; on the website it comes 2.5 s after the
  page has loaded, as its own download. Never on sign-in, the client page /q/ or LINE forms. The cookie banner steps
  aside while it is open.

### อวยพรวันเทศกาลใน LINE (owner, 2026-12-25: "ทุกเทศกาลเราจะทักไปยินดีเองโดยที่กูไม่ต้องพิมเอง ... เซ็ตค่าไว้เลย")
- New Year, Chinese New Year, Songkran, Labour Day and Loy Krathong, 07:50 Bangkok, before the 08:00 messages: one plain message in เลขา's voice
  with the same taps as ส่งทาง LINE (ไม่ต้องทักนะ among them). Days and words: `shared/festivals.ts`; no emoji, no link, nothing sold or asked for.
- They stand in the admin page's รอส่งตามเวลา list with their words and time; ยกเลิกการส่ง takes back that one. Sent ones are in ส่งทาง LINE แล้ว.
- Never when the month's LINE allowance would fall below two more messages for each person: work reminders come first, and the owner is told.
- The evening-before greeting and the owner's own ส่งทาง LINE go to as many people as the month's LINE messages still cover ("โควต้าเหลือ 15 ... ก็ส่งไปแค่ 15 คน"). The
  confirmation then says "ถึง 15 จาก 34 คน" and how many will not get it; with none left nothing is sent and the page says so.

- New Year is each person's own message since 2026-12-31 ("เข้ากับสไตล์ทุกๆคนแล้วก็เรียกชื่อของทุกคนด้วย"; `shared/newYearWishes.ts`): the account's name
  with คุณ, one plain wish for everyone ("อวยพรเบสิกเลย": health, work, a bright future, loved by everyone) and an ending in the way they talk, all
  written beforehand. One 🎉 only for people who use emoji.

### การ์ดอวยพรปีใหม่ on the website and in the app (owner, 2026-12-31: "ในเว็บไซต์ถ้าใครกดมาเปิดกูอยากทำการ์ดคำอวยพรให้กับทุกคน")
- `popups/NewYearCard.tsx`, 31 December 18:00 to 3 January 2027, once a person (this device, and in the app the account: "แค่ครั้งเดียวพอ"): a folded card in flat brick red, "ถึง คุณ…" on the front, that opens
  by itself once. Inside, 2570 with Krarok's mark as the 0 and small flat paper pieces above the wish, จากเลขากระรอก และทีม Krarok and one ขอบคุณ.
  Nothing sold, no link. In the app it has the person's name and goes before the LINE poster, the owner's banners and the team's message.
- Reduced motion and short screens show it open; a phone lying down has the year beside the wish.

### Admin: ปัญหาเลขา (owner, 2026-12-14: "แจ้งเตือนว่าวันนี้พิมพ์แล้วติดปัญหา ไม่เข้าใจ ไม่ได้การ์ด ไม่ได้ตามที่สั่ง ไม่ได้ดั่งใจ")
- The owner only (masked words of people's messages): a tab after ข้อความจากผู้ใช้ in ข้อความ on computers and iPads, a tool in
  ข้อความ on the phone admin page; the daily LINE summary (20:10, only when there were problems) links to ?view=problems.
  Team admins never see it and the server refuses them (admin-activity ?problems=1).
- `groups/AdminAssistantProblems.tsx`: four tiles (problems with their share of the answers, accounts, no answer, the
  person said wrong or unhappy); 24 ชม. / 7 วัน / 30 วัน chips; a chip per kind with its count; คัดลอกรายงาน (the list shown,
  as plain text without names or account ids); newest first, each row the kind as a chip with its words (dot: rust = no
  answer or a false "done", caramel = missed, orange = the person's reaction), time, LINE or แอป, the account, then the
  exchange: ก่อนหน้า (the message a correction is about) on a faint panel, ผู้ใช้ and เลขา (orange label) lines that wrap.
  Phones: the same as cards. The footer says what is masked and that the words go after 30 days.

### Admin: ผู้ใช้ประจำ (owner, 2026-11-10: "ดูได้หน่อยว่าใครแม่งกลับมาใช้ซ้ำบ่อยเป็นอีเมลอะไรชื่ออะไร ... เผื่อแบบบางทีกูส่งข้อมูลส่งอีเมลไปทางอีเมลของคนคนนั้นได้ จะได้เห็นตัวตนด้วยว่าเขาใช้เขาเป็นคนประเภทไหนใช้อะไรมากที่สุด")

- The owner only (emails): a tab after ผู้ใช้งาน on computers and iPads, a tool on the phone admin page. Team admins never
  see it and the server refuses them (admin-users ?action=regulars, ownerOnly).
- One list (shared/adminRegulars.ts), the accounts that came back on 2+ days in the chosen 7/30/90 days, most days first,
  then pages, then the latest: # · name, UID and plan · email (a mailto link and a copy button) · days used "12/30" with
  pages · last seen · who they are (the sign-up answers: work type · occupations) · uses most (top 3 pages as grey chips,
  "เลขา N ครั้ง" orange, LINE green). Chips filter 2+/5+/10+ days and ทุกคน / Pro (paid) / ยังไม่จ่าย; a search covers
  name, UID, email and answers; คัดลอกอีเมลทั้งหมด (N) copies the list's emails, comma-separated, for an email's BCC.
- Phones: the same as cards (rank circle, name, days on the right, email, answers, chips, last seen and pages).
- The footer says days come from browsers that allow usage statistics, and that news or promotion emails should always
  say how to stop receiving them.
- The admin page's header uses PageHeader keepTitle, so on iPads the owner's buttons move under the title instead of
  squeezing it.

### Admin levels and ทีมงานและโทเคน (owner, 2026-11-04: "ทำระบบเพิ่มให้สิทธิ์แอดมิน ... แจกโทเค็นตาม UID")
- Two levels, decided by the server (`security/adminAnalyticsAccess.ts` `adminLevel`, sent as `session.user.adminLevel`):
  ผู้ดูแล = the owner's verified email with the admin role; แอดมิน = any other admin account. The team opens ผู้ใช้งาน,
  การใช้ฟีเจอร์, รายบัญชี, ผู้ใช้ใหม่, ข้อความจากผู้ใช้ (and answers) and ส่งข้อความถึงผู้ใช้ (`shared/adminLevel.ts`). Never
  ภาพรวม, รายได้ / Pro, กำไรและต้นทุน AI, จัดการระบบ or ทีมงานและโทเคน; the statistics reach a team admin with every money
  figure removed on the server (`withoutMoney`), so the ยอดเติมสะสม column, the drawer's payment parts and the phone's
  revenue header and latest payments are not drawn. A team admin's phone header shows active users instead.
- A team admin is an ordinary account everywhere else (owner, 2026-11-04: "แอดมินคนอื่นไม่มีสิทธิ์ได้ฟังก์ชันโปร ... แค่ดูหลังบ้าน
  ... ไม่มีสิทธิ์ได้โทเค็นนอกจากกูส่งให้"): no unreleased pages (`hasFullFeatureAccess` needs the owner), no Pro, no admin
  token allowance, LINE's ordinary menu, none of the owner's LINE reports or alerts. เลขา opens for it only with tokens the
  owner gives; an account without Pro asks again when it comes back to the app, so a grant needs no reload.
- ทีมงานและโทเคน (`groups/AdminTeamTokens.tsx`, owner only; computers/iPads a tab, phones a row in เครื่องมือแอดมิน): one
  search by UID (the User ID people see in Settings) opens the account's card: role chip, เลขา plan, tokens available now,
  tokens given in all; แจกโทเคน (chips 100 / 200 / 500 / 1,000, amount, a note to self, one primary button, a line that says
  until when the tokens last); สิทธิ์แอดมิน (secondary button). Below: the admin team and the latest tokens given.
- Given tokens (`shared/tokenGrants.ts`, kept as `aiTokenGrants` in the account's private state; no SQL): a monthly plan
  (paid Pro, admins) adds the grants given in the running cycle, so what is left goes at renewal; an allowance that never
  refills (Pro given by hand, a tester, given tokens alone) adds every grant. An account with no plan and given tokens uses
  เลขา in a bucket of its own; a Pro ban stops them.

### เอกสาร on phones (owner, 2026-11-03: "มันแอบเหมือนคอม ... ใช้ยาก"; preview canvas 1AELuDw5eab1Kk1hPNrwUm, "ทำจริงทั้งชุดเลย")

- Phones only (`InvoicePhone.tsx`, `docPhone.css`, the phone branches of `VaultTab` and `Wht50Panel`); computers and iPads
  keep their page, which gains a ข้อมูลผู้ออกเอกสาร button that opens ตั้งค่า › โปรไฟล์ธุรกิจ.
- The list: the page's own terracotta header, a ข้อมูลผู้ออกเอกสาร row, a four-part type switch with short words
  (เสนอราคา / แจ้งหนี้ / ใบเสร็จ / กำกับภาษี) and counts, search, documents grouped by month in one white card, a linked chip
  ("ออกใบแจ้งหนี้ต่อแล้ว", "ต่อจาก QT-…"). No orange button at the top: on this page the tab bar's middle button is ออกเอกสาร
  (a document with a plus on the same eared circle; owner: "เอามาแทนปุ่มเพิ่มงานเวลาเข้าไปในฟีเจอร์เอกสาร") and opens a
  sheet of the four types plus จากงานที่บันทึกไว้ and ออกต่อจากเอกสารเดิม.
- Pages opened from the list (a document, the form, ข้อมูลผู้ออกเอกสาร) cover the tab bar and the corner squirrel
  (`html[data-dp-task]`), have their own bottom bar (secondary tiles, one orange action last) and take the phone's back
  gesture (one history entry each).
- A document: ยอดรับสุทธิ large with the breakdown, the linked documents, the A4 page small (a picture, `.dp-paper`; a tap
  opens it full screen on dark, a tap on the page zooms), and แก้ไข / PDF / ออกต่อ / แชร์ให้ลูกค้า.
- The form in three steps with bars in the header that can be tapped: ลูกค้า (saved customers as a radio list, ลูกค้าใหม่,
  label-left fields), รายการและภาษี (item cards with a quantity stepper, VAT as a two-part switch, WHT as chips, the total
  in the bar), ตรวจแล้วบันทึก (the A4 picture, the details with labels above, ผู้ออกเอกสาร).
- ข้อมูลผู้ออกเอกสาร (owner: "ควรไปอยู่ในส่วนของเอกสาร") is the same business profile as ตั้งค่า, saved the same way: ธุรกิจ →
  บัญชีรับเงิน → โลโก้และลายเซ็น (each in a sheet). The bank opens as a sheet with the whole list, logos and search (owner:
  the drop-down was cut off by its card, "อยากให้มันเลื่อนเห็นชัดๆ").
- คลังเอกสาร: one เพิ่มไฟล์ button, search, the four kinds as 2×2 tiles that filter, files as one grouped list; the year, the
  ZIP and ติดตามใบ 50 ทวิ behind ⋯. ติดตามใบ 50 ทวิ: one summary card (total, a bar of backed and waiting, the two amounts,
  "ภาษีที่ถูกหักใช้ทำอะไร" in a sheet), a three-part switch, one grouped list with แนบใบ per job.

### Mascot (เลขากระรอก)

- **The squirrel is locked (owner):** never redraw it. Only its mood, action and props may change; props are added
  only when the owner asks (headset removed, hologram added on 2026-10-27; the headset back on 2026-10-29).
- **The headset (owner, 2026-10-29: "อยากได้น้องที่ใส่หูฟังแทน"):** the squirrel walking out in the Pro arrival, the
  corner squirrel, the squirrel perched on the chat (window, full chat, phone sheet) and the folded mini squirrel all
  wear the headset alone (`gear="headset"`: no aura, ring or star). The arrival cannot be skipped; it closes itself.

## 5. Layout

- Breakpoints: phones below 744px (their own `ksm-*` design), 744-1023px iPad without the sidebar, 1024px and up with
  the sidebar.
- Computers and iPads: one rounded page card on the shell wash, 12px from the screen edges; the glass sidebar is
  layered on it, 8px inside its rim **(owner, 2026-10-27)**. Page content keeps its place and width.
- **One fixed screen (owner, 2026-12-25, an iPad pulled down and sideways: "เห็นป่ะว่ามันยืดได้ ปรับหน้าให้มันพอดีทั้งไอแพด และมือถือ"):** the
  document never moves (`DocumentLock`), the page, the sidebar and a job's page stop at their ends instead of stretching, and nothing is wider
  than its page: a box that scrolls sideways is `position: relative`, or its screen-reader words widen the page. An iPad lying down is about
  800px high under its status bar: the sidebar's rows close up so the account card is whole, and the job table's five columns and ⋯ fit
  (`tests/e2e/page-stretch.spec.ts`, run as a touch screen).
- **Phones stay pixel-identical unless the owner asks (owner, 2026-10-21).** A computer/iPad redesign touches only
  the 744px+ branch.
- **Desktop parity (owner):** every phone fix gets a matching computer/iPad fix, designed for that screen, not
  copied from the phone.
- **No overlapping text (owner, 2026-10-23):** flow layout, menus anchored to their buttons, nothing positioned over
  text. Run the overlap check (`tests/e2e/textOverlap.ts`) on every screen you change.
- The page never scrolls sideways; wide tables scroll inside their own container.

## 6. Depth and elevation

| Level | Treatment | Use |
| --- | --- | --- |
| 0 | shell wash | behind the page card |
| 1 | page card: translucent canvas, glass rim, soft shadow | the page |
| 2 | white surface + 1px hairline | content cards, chat cards, tables |
| 3 | glass + shadow | sidebar (on the page card), menus, toasts, floating เลขา window |
| 4 | dialog with scrim | confirmations, forms |

Never stack two glass layers on content (on a dressed board the glass lies on the picture, never on other glass). Level-2 cards carry exactly one shadow, `--shadow-card`, on phones and
computers alike (owner, 2026-12-06: "เงาบางเงาไม่ตรง"); cards inside cards stay flat. Computer dark mode (Onyx) uses its
hairline and sheen instead, by the owner's 2026-10-30 choice.

Phones (2026-12-06): every page's top bar is rust with a Primary Orange glow from the top right that fades out by the
bar's bottom edge (deep rust #3D1709 in dark mode). หน้าแรก has no profile picture in the bar; เลขากระรอก's ask box sits
under the greeting with the plan-outfit squirrel peeking over its edge. การเงิน's card is the plan's member card:
Pro brushed black metal with a gold edge, Plus brushed rose-gold, Free matte brick.

## 7. Do and don't

Do:
- Keep one orange action per view; make everything else secondary.
- Show money with sign, colour and words together (รายรับ green, รายจ่าย red), never colour alone.
- Put the summary before the detail; the most urgent item first.
- Test light and dark, phone and computer, Thai and English.

Don't:
- Don't add a second accent colour, gradient text (beyond the chat and onboarding greetings and the plans page), glows or emoji.
- Don't pill-round action buttons or mix radii within one component.
- Don't change phone screens, the mascot drawing or the CI colours without the owner.
- Don't let text clip, overlap or run under another element.
- Don't offer Plus or Pro by itself in an account's first week (owner, 2026-12-27: "ให้เขาใช้ไว้สักอาทิตย์หนึ่งก่อน";
  `shared/firstWeek.ts`): no banner, card, box or line about plans, in the app or in LINE. A limit really reached, a feature
  the plan does not have, a question about plans and the menu's own way to the plans page stay. In LINE the plan cards come
  under an answer only after that week and four days of use, at most once a week.
- Don't put API keys or secrets anywhere in the frontend, logs or this repository.
- Don't name, in anything customers can read (pages, the app, LINE, emails, the terms and privacy pages), the AI
  companies or models behind เลขา, the tools the app is built with, or the database and hosting companies; describe
  them by kind ("ผู้ให้บริการ AI"), which the privacy law allows (owner, 2026-10-30: "ต้องปิดเป็นความลับ"). Names people
  meet themselves stay: Google and Facebook sign-in, Gmail, LINE, Stripe.
- Don't mention features ordinary accounts cannot use yet (see `shared/featureAvailability.ts`), or a free trial: there
  is none for accounts created from 30 Oct 2569 09:30 (`shared/trial.ts`). Terms, privacy and help text follow only
  what is in effect today.

## 8. Responsive behaviour

- Touch targets at least 44px on phones; 40px on computers.
- Cards go full width on phones; action bars stack with the primary action last (closest to the thumb).
- The corner on computers and iPads (owner, 2026-10-27: version 2): the official squirrel standing whole, waving, with
  a bubble at its left: "มีอะไรให้ช่วยไหมครับ" and only "กดที่ผม" under it (no shortcut written), now and then; news
  (thinking, an answer, a card waiting, a save) takes the same bubble. No pill, no haze behind it. Phones the same
  since 2026-10-27 ("ทำในมือถือด้วยเลย"): 72px above the bottom bar, the hello about 5 seconds in every 20.
  It stays off แจ้งปัญหา, which is a chat with the team (owner, 2026-10-28); an open or folded เลขา window stays.
- The floating เลขา window (computers and iPads) moves aside or folds into the mini squirrel when a document preview
  would be covered.
- Its expand button is never a bigger window: it opens the full chat page, the same page as the sidebar's เลขากระรอก,
  with the conversation carried over (owner, 2026-10-27).
- The full chat on computers and iPads is the same set as the window (owner, 2026-10-27: "ทำให้เหมือนตัวนี้เลย"): the
  window's perched squirrel with its calm motion and name capsule at the top, the token ring top-left, white round
  buttons, the start's title, line, briefing and questions in one 760px column, the white composer.
- The full chat page, 940px wide and up (owner, 2026-10-28: "แท็บตรงหน้าจอกระรอกยาวไปเลย ... เอาแท็บด้านข้างแทรกขึ้นมา"):
  one chat card across the whole width; the chat history is a glass panel layered on it, 8px inside the rim, 20px
  corners, with the sidebar's shadow. Messages, the composer and the squirrel stay centred in the part left visible;
  folding the history gives the whole card to the chat. Narrower screens keep the history sliding over with a scrim.
- The window is the same set as the full chat (owner, 2026-10-27: "ทำเป็นชุดใหม่ทั้งหมด"): a plain warm-white surface,
  a plain title and line, the briefing and the questions as inset-grouped lists, the cream bubble, a white composer with
  one solid orange send button, and Krarok Tokens as a ring in the header's top-left corner for everyone.
- เลขา never greets with "สวัสดีครับ คุณ…" on every open. Computers and iPads start with the time of day ("สวัสดีตอน
  บ่ายครับ") and one question about what the person does most (pages opened and questions asked over 30 days, counted
  on the device, greeting.ts), else about the page they are on. Phones the same since 2026-10-27.
- Phones are in the same set, drawn for a phone: the perched squirrel (68px in the chat bar, 72px in the sheet header)
  with its name, the token chip, one-line greeting and sentence, the questions as one grouped list with short words,
  the white composer; the top bar stays under 66px.
- Money cards (owner, 2026-10-27): the month is design A (money left large, "+฿… จากเดือนก่อน" from
  the server, a bar of the income spent, income and expenses side by side); several months are design A too ("เปลี่ยน
  เป็น A อย่างเดียว"): the money left over the period large, a pair of bars a month (income, expenses) on one scale,
  the month shown lit, a legend with the totals, the table kept. Drawn at the card's real width, so the figures on the
  chart never shrink.
- เลขา calls the person by the account's name. A new name ("เรียกผมว่า…", "อยากเปลี่ยนชื่อ") is a rename card the person
  saves themselves through the profile API; nothing is remembered as a nickname.

## 9. Working with this file (for AI agents)

- Before a UI change: read sections 2, 4 and 7 and the owner rules. Use existing tokens; add a token here first if a
  new one is needed.
- After a UI change: run the text overlap check, compare phone screenshots against production (they must match unless
  the change is for phones), and show the owner before/after pictures with the release.
- Production deploys from `main`. Deploy once every check passes (owner, 2026-10-27); changes needing an owner-only
  step (SQL, Stripe, secrets) or touching payments wait for the owner.
- After changing a chat card, retake the card gallery (every card, phone and computer) and show it to the owner.
