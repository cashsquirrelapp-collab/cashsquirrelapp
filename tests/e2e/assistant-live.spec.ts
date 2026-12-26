import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import { textOverlapIssues } from './textOverlap';
import { loadLayoutFonts } from './testFonts';

// เลขากระรอก switched on (/api/assistant says enabled): the same chat screen talks to the backend, shows the
// account's real answers without sample labels, saves a confirmation card only on ยืนยัน and reloads the data.
// The backend is mocked here; no AI is called.

test.use({ serviceWorkers: 'block' });

// Unreleased pages and the team's preview tools open for the owner's account only (2026-11-04).
const user = { adminLevel: 'owner' as const, id: '11111111-1111-4111-8111-111111111111', email: 'assistant@example.com', role: 'admin', created_at: '2026-01-01T00:00:00Z', user_metadata: {} };
const snapshot = { jobs: [], expenses: [], goals: [], invoices: [], settings: { monthlyExpense: 0, monthlyRevenueGoal: 20000, savingsPercentage: 40, profileSetupCompleted: true, userPersona: 'freelance' }, statuses: [], job_types: [], notif_settings: { enabled: false, pendingQueue: [] }, avatar_data_url: null, issuer_profile: null };
const versions = { cashflow_jobs: {}, cashflow_expenses: {}, cashflow_goals: {}, cashflow_invoices: {}, cashflow_documents: { settings: 1 } };
const PROPOSAL = 'p_0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';

type Mock = {
  status?: Record<string, unknown>;
  /** A free account (no subscription, not an admin). */
  free?: boolean;
  reply?: (body: any) => { status: number; json: unknown };
  transcribe?: () => Promise<{ text: string; tokens: number; tokensLeft: number; trialLeft: null }>;
  width?: number;
  height?: number;
  inbox?: unknown;
  /** Routes that must win over the generic ones above (registered last, before the page loads). */
  routes?: (page: Page) => Promise<void>;
  /** Another page than the chat (the floating panel's tests). */
  path?: string;
  /** The picture and PDF notice not read yet (2026-11-04); other tests start with it read. */
  fileNotice?: 'ask';
};
async function open(page: Page, mock: Mock = {}) {
  const posts: any[] = [];
  let dataReads = 0;
  if (mock.fileNotice !== 'ask') await page.addInitScript(id => { localStorage.setItem(`krarok.fileNotice.${id}`, '1'); }, user.id);
  await page.addInitScript(() => {
    localStorage.setItem('cashflow_language', 'th'); localStorage.setItem('cashflow_dark_mode', 'false');
    localStorage.setItem('cashflow_theme_auto_period', String(Math.floor((Date.now() + 7 * 3600e3 - 6 * 3600e3) / (12 * 3600e3))));
  });
  await page.route('**/*', route => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort()));
  await page.route('**/api/**', route => route.fulfill({ json: {} }));
  await page.route('**/api/auth*', route => route.fulfill({ json: { session: { user: mock.free ? { ...user, role: 'user' } : user } } }));
  await page.route('**/api/profile', route => route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName: 'ผู้ใช้ตัวอย่าง' } }));
  await page.route('**/api/groups?*', route => route.fulfill({ json: { systemRole: mock.free ? 'user' : 'admin', groups: [], invitations: [], total: 0, page: 0 } }));
  await page.route('**/api/vault', route => route.fulfill({ json: { files: [] } }));
  await page.route('**/api/data*', route => {
    if (route.request().method() === 'GET') dataReads += 1;
    return route.fulfill({ json: route.request().method() === 'POST' ? { ok: true, versions } : { snapshot, versions, subscription: mock.free ? null : { status: 'active', plan: 'pro_monthly', current_period_end: '2099-01-01T00:00:00Z' } } });
  });
  if (mock.inbox) await page.route('**/api/assistant?view=line', route => route.fulfill({ json: mock.inbox }));
  await page.route('**/api/assistant', async route => {
    const request = route.request();
    if (request.method() === 'GET') {
      return route.fulfill({ json: { enabled: true, plan: 'pro', tokensLeft: 994, trialLeft: null, resetsAt: '2026-11-15T17:00:00.000Z', tokenLimit: 1000, requestLimit: null, ...mock.status } });
    }
    const body = request.postDataJSON();
    posts.push({ body, headers: request.headers() });
    if (body.action === 'transcribe') {
      return route.fulfill({ json: mock.transcribe ? await mock.transcribe() : {
        text: 'เดือนนี้ได้เงินเท่าไหร่', tokens: 1, tokensLeft: 993, trialLeft: null,
      } });
    }
    if (mock.reply) { const reply = mock.reply(body); return route.fulfill({ status: reply.status, json: reply.json }); }
    if (body.action === 'message') {
      return route.fulfill({ json: {
        text: 'เตรียมเพิ่มงาน **แปลเอกสาร** ไว้แล้วครับ กดยืนยันบนการ์ดเพื่อบันทึก', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null,
        cards: [{ kind: 'confirm', id: PROPOSAL, title: 'เพิ่มงานใหม่ 1 งาน', changes: [{ label: 'งาน', value: 'แปลเอกสาร' }, { label: 'มูลค่า', value: '฿4,000' }] }],
      } });
    }
    if (body.action === 'confirm') return route.fulfill({ json: { status: 'applied', kind: 'add_job', jobId: 'job-new' } });
    if (body.action === 'line-due') return route.fulfill({ json: { card: { category: 'received', title: 'บันทึกรับเงินแล้ว', subtitle: 'จากปุ่มในแจ้งเตือน', metric: { label: 'ออกแบบโลโก้จริง', value: '฿ 12,000' }, blocks: [{ kind: 'rows', rows: [{ label: 'ยังค้างรับ', value: 'ไม่มี รับครบแล้ว', tone: 'positive', strong: true }] }], footer: { label: 'ดูงานในแอป', path: '/jobs' }, alt: 'บันทึกรับเงินแล้ว ฿ 12,000 · ออกแบบโลโก้จริง' } } });
    if (body.action === 'line-partial') return route.fulfill({ json: { text: `บันทึกยอดจาก ${body.text}` } });
    return route.fulfill({ json: { cancelled: true } });
  });
  if (mock.routes) await mock.routes(page);
  await page.setViewportSize({ width: mock.width ?? 1440, height: mock.height ?? 900 });
  const response = await page.goto(mock.path ?? '/assistant');
  // The page itself must allow the microphone, or the browser refuses the mic button (fakes below cannot catch that).
  expect(response?.headers()['permissions-policy']).toContain('microphone=(self)');
  if (!mock.path) await expect(page.locator('#asx-message')).toBeVisible();
  // Fonts must settle before card insertion and scrolling, not first load during the final overlap check.
  await loadLayoutFonts(page);
  return { posts, dataReads: () => dataReads };
}

const ask = async (page: Page, text: string) => {
  await page.locator('#asx-message').fill(text);
  await page.locator('.asx-send').click();
};

async function syntheticMicrophone(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { __microphoneStreams: MediaStream[]; __microphoneRequests: MediaStreamConstraints[] };
    state.__microphoneStreams = [];
    state.__microphoneRequests = [];
    // Only replace capture: MediaRecorder, the analyser and audio decoding remain the browser's real implementations.
    // The oscillator goes to a stream destination, never to the computer's speakers or a physical microphone.
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async (constraints: MediaStreamConstraints) => {
      state.__microphoneRequests.push(constraints);
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const destination = context.createMediaStreamDestination();
      oscillator.frequency.value = 440;
      gain.gain.value = 0.2;
      oscillator.connect(gain);
      gain.connect(destination);
      oscillator.start();
      state.__microphoneStreams.push(destination.stream);
      const track = destination.stream.getAudioTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        oscillator.stop();
        oscillator.disconnect();
        gain.disconnect();
        void context.close();
      };
      return destination.stream;
    } });
  });
}

const microphoneStopped = (page: Page) => page.evaluate(() => {
  const streams = (window as unknown as { __microphoneStreams: MediaStream[] }).__microphoneStreams;
  return streams.length === 1 && streams.every(stream => stream.getTracks().every(track => track.readyState === 'ended'));
});

test('live: real answer and card without sample labels, real token count, saved only on ยืนยัน, data reloads', async ({ page }) => {
  const mock = await open(page);
  // The live screen says what it is: no "sample" wording in the hint or the token indicator.
  await expect(page.locator('.asx-hint')).toHaveText('เลขาตอบผิดได้บ้าง โปรดตรวจก่อนกดยืนยัน · คำตอบเป็นข้อมูลประกอบ ไม่ใช่คำปรึกษาทางภาษี บัญชี หรือกฎหมาย');
  await expect(page.locator('.asx-hint.is-admin')).toHaveCount(0);
  // No usage meter (owner, 2026-12-03).
  await expect(page.locator('.asx-token')).toHaveCount(0);

  await ask(page, 'เพิ่มงานแปลเอกสาร 4000');
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card).toContainText('เพิ่มงานใหม่ 1 งาน');
  await expect(card).toContainText('฿4,000');
  await expect(card.locator('.asx-card-tag')).toHaveCount(0);
  await expect(page.locator('.asx-meta', { hasText: 'คำตอบตัวอย่าง' })).toHaveCount(0);

  const message = mock.posts.find(post => post.body.action === 'message');
  // The chat is kept in the account under an id the app makes (2026-10-24).
  expect(message.body).toEqual({ action: 'message', text: 'เพิ่มงานแปลเอกสาร 4000', history: [], conversationId: expect.stringMatching(/^c_[0-9a-f-]{36}$/) });
  expect(message.headers['x-account-id']).toBe(user.id);
  expect(message.headers['x-csrf-protection']).toBe('1');
  expect(mock.posts.some(post => post.body.action === 'confirm')).toBe(false);

  const readsBefore = mock.dataReads();
  await card.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect(card).toContainText('บันทึกแล้ว');
  expect(mock.posts.filter(post => post.body.action === 'confirm').map(post => post.body)).toEqual([{ action: 'confirm', proposalId: PROPOSAL }]);
  await expect.poll(() => mock.dataReads()).toBeGreaterThan(readsBefore);
  await page.screenshot({ path: test.info().outputPath('live-confirmed.png') });
});

test('live: cancelling an edit leaves the proposal pending, and a follow-up sends the earlier turns as history', async ({ page }) => {
  const mock = await open(page, { reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'เตรียมเพิ่มงานแปลเอกสารไว้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null, cards: [EDITABLE] } }
    : { status: 200, json: {} } });
  await ask(page, 'เพิ่มงานแปลเอกสาร 4000');
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card.locator('.asx-rcard-actions button')).toHaveText(['บันทึกงาน', 'แก้ไข', 'ยกเลิก']);
  // Owner, 2026-10-27 (direction A): a waiting card can be cancelled; editing has its own "ยกเลิกการแก้ไข".
  await expect(card.getByRole('button', { name: 'ยกเลิก', exact: true })).toHaveCount(1);
  await card.getByRole('button', { name: 'แก้ไข', exact: true }).click();
  await card.getByRole('textbox', { name: 'มูลค่า (บาท)', exact: true }).fill('4500');
  await card.getByRole('button', { name: 'ยกเลิกการแก้ไข' }).click();
  await expect(card.locator('.asx-card-amount')).toHaveText('฿4,000');
  await expect(card.locator('.asx-rcard-actions button')).toHaveText(['บันทึกงาน', 'แก้ไข', 'ยกเลิก']);
  expect(mock.posts.filter(post => ['revise', 'confirm', 'cancel'].includes(post.body.action))).toEqual([]);
  await ask(page, 'ขอบคุณ');
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  const second = mock.posts.filter(post => post.body.action === 'message')[1].body;
  expect(second.history.map((turn: any) => turn.role)).toEqual(['user', 'assistant']);
  expect(second.history[0].text).toBe('เพิ่มงานแปลเอกสาร 4000');
  expect(second.history[1].text).toBe('เตรียมเพิ่มงานแปลเอกสารไว้แล้วครับ');
  expect(mock.posts.filter(post => ['revise', 'confirm', 'cancel'].includes(post.body.action))).toEqual([]);
});

test('live: tokens used up shows the server message and stops the composer', async ({ page }) => {
  await open(page, { reply: () => ({ status: 402, json: { error: 'โทเคนของรอบนี้หมดแล้ว จะได้รับใหม่วันที่ 15 พ.ย. 2569', code: 'ai_tokens_used' } }) });
  await ask(page, 'สวัสดี');
  await expect(page.getByText('โทเคนของรอบนี้หมดแล้ว จะได้รับใหม่วันที่ 15 พ.ย. 2569')).toBeVisible();
  // The box stays open: recording and slips go on (owner, 2026-12-03).
  await expect(page.locator('#asx-message')).toBeEnabled();
});

// Accounting Brain (2026-10-26): official website cards open the Revenue Department's site in a new tab; an address
// that is not on the official list never becomes a link, even if a stored chat carried one.
test('live: official website cards open official sites in a new tab, and nothing else becomes a link', async ({ page }, testInfo) => {
  const card = (id: string, url: string) => ({ kind: 'official_link', id, org: 'กรมสรรพากร', title: id === 'efiling' ? 'ยื่นแบบออนไลน์ (e-Filing)' : 'เว็บปลอม',
    description: 'ยื่น ภ.ง.ด.90 / 91 / 94 และชำระภาษีออนไลน์', todo: 'กด "ยื่นแบบออนไลน์" แล้วเข้าสู่ระบบด้วยบัญชีของกรมสรรพากร', url });
  await open(page, { reply: body => (body.action === 'message' ? { status: 200, json: {
    text: 'ยื่นออนไลน์ได้ที่เว็บกรมสรรพากรครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null,
    cards: [card('efiling', 'https://efiling.rd.go.th/rd-cms/'), card('fake', 'https://rd.go.th.evil.example/login')],
  } } : { status: 200, json: { cancelled: true } }) });
  await ask(page, 'ยื่นภาษีออนไลน์ยังไง');
  const cards = page.locator('.asx-rcard.is-official');
  await expect(cards).toHaveCount(2);
  const official = cards.first().getByRole('link', { name: /เปิดเว็บไซต์ · ยื่นแบบออนไลน์/ });
  await expect(official).toHaveAttribute('href', 'https://efiling.rd.go.th/rd-cms/');
  await expect(official).toHaveAttribute('target', '_blank');
  await expect(official).toHaveAttribute('rel', /noopener/);
  await expect(cards.first()).toContainText('efiling.rd.go.th');
  await expect(cards.first()).toContainText('ทำในเว็บนี้');
  await expect(cards.nth(1).getByRole('link')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('official-link-card.png') });
});

// Web answers (2026-11-01: "แปะลิงก์อ้างอิงช่วงท้าย"): the cited pages sit under the answer as numbered links that open in a
// new tab; an address that is not http(s) never becomes a link. Checked on a computer and on a phone.
for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`live: a web answer shows its sources as numbered links (${size.name})`, async ({ page }, testInfo) => {
    await open(page, { reply: body => (body.action === 'message' ? { status: 200, json: {
      text: 'ฟรีแลนซ์ลดหย่อนได้หลายรายการ เช่น ค่าลดหย่อนส่วนตัว ประกันสังคม และกองทุนที่ลดหย่อนได้ ตามเงื่อนไขของปีภาษีนั้นครับ', route: 'chat', tokens: 40, tokensLeft: 950, trialLeft: null,
      cards: [{ kind: 'sources', items: [
        { title: 'ค่าลดหย่อนภาษีเงินได้บุคคลธรรมดา ปีภาษี 2568 | กรมสรรพากร ข้อมูลสำหรับผู้มีเงินได้ทุกประเภท รวมฟรีแลนซ์และผู้รับจ้างอิสระ', url: 'https://www.rd.go.th/59670.html' },
        { title: 'สิทธิประโยชน์ผู้ประกันตนมาตรา 40', url: 'https://www.sso.go.th/wpr/main/privilege' },
        { title: 'ลิงก์อันตราย', url: 'javascript:alert(1)' },
      ] }],
    } } : { status: 200, json: { cancelled: true } }) });
    await page.setViewportSize({ width: size.width, height: size.height });
    await ask(page, 'ฟรีแลนซ์ลดหย่อนภาษีอะไรได้บ้าง');
    const card = page.locator('.asx-rcard.is-sources');
    await expect(card).toHaveCount(1);
    await expect(card.locator('.asx-rcard-head')).toHaveText('แหล่งอ้างอิง');
    const links = card.getByRole('link');
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute('href', 'https://www.rd.go.th/59670.html');
    await expect(links.first()).toHaveAttribute('target', '_blank');
    await expect(links.first()).toHaveAttribute('rel', /noopener/);
    await expect(card.locator('.asx-source-n')).toHaveText(['1', '2']);
    await expect(card).toContainText('rd.go.th');
    await expect(card).toContainText('sso.go.th');
    await expect(card).not.toContainText('ลิงก์อันตราย');
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= size.width).toBeTruthy();
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`sources-card-${size.name}.png`) });
  });
}

// Help getting paid (2026-11-02): the reminder for a client is a card with the message as the client will read it and
// one copy button; เลขา never sends it. Checked on a computer and on a phone.
for (const size of [{ name: 'computer', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
  test(`live: a payment reminder draft can be copied (${size.name})`, async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const draft = 'สวัสดีครับ คุณเอ ขออนุญาตติดตามค่าบริการงาน "ออกแบบโลโก้" ยอด 5,000 บาท ซึ่งครบกำหนดชำระเมื่อวันที่ 30 ต.ค. 2569 (เลยกำหนดมา 5 วัน)\nรบกวนช่วยตรวจสอบให้ด้วยนะครับ หากชำระแล้ว รบกวนส่งหลักฐานการโอนให้ด้วย ขอบคุณมากครับ\nช่องทางชำระ: กสิกรไทย 123-4-56789-0 ชื่อบัญชี สตูดิโอ ตัวอย่าง\nสตูดิโอตัวอย่าง';
    await open(page, { reply: body => (body.action === 'message' ? { status: 200, json: {
      text: 'ร่างข้อความทวงคุณเอไว้แล้วครับ เลยกำหนดมา 5 วัน', route: 'chat', tokens: 6, tokensLeft: 980, trialLeft: null,
      cards: [{ kind: 'message_draft', id: 'draft-1', title: 'ข้อความทวงเงิน · คุณเอ', text: draft, note: 'คัดลอกไปส่งลูกค้าเองได้เลย เลขาไม่ส่งแทน' }],
    } } : { status: 200, json: { cancelled: true } }) });
    await page.setViewportSize({ width: size.width, height: size.height });
    await ask(page, 'ช่วยร่างข้อความทวงคุณเอหน่อย');
    const card = page.locator('.asx-rcard.is-draft');
    await expect(card).toHaveCount(1);
    await expect(card.locator('.asx-rcard-head')).toHaveText('ข้อความทวงเงิน · คุณเอ');
    await expect(card.locator('.asx-draft-text')).toHaveText(draft);
    await expect(card.locator('.asx-draft-note')).toHaveText('คัดลอกไปส่งลูกค้าเองได้เลย เลขาไม่ส่งแทน');
    await card.getByRole('button', { name: 'คัดลอกข้อความ' }).click();
    await expect(card.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeVisible();
    await expect(card.locator('.asx-draft-note')).toHaveText('คัดลอกแล้ว วางในแชตลูกค้าได้เลย');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(draft);
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= size.width).toBeTruthy();
    expect(await textOverlapIssues(page)).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`draft-card-${size.name}.png`) });
  });
}

test('live: a connection failure keeps the retry state', async ({ page }) => {
  await open(page, { reply: () => ({ status: 503, json: { error: 'เลขากระรอกตอบไม่ทันในตอนนี้ กรุณาลองใหม่อีกครั้ง', code: 'ai_provider' } }) });
  await ask(page, 'สวัสดี');
  await expect(page.locator('.asx-error')).toContainText('ลองอีกครั้ง');
});

test('switched off: the chat keeps its labelled sample answers', async ({ page }) => {
  await open(page, { status: { enabled: false } });
  await expect(page.locator('.asx-hint:not(.is-admin)')).toHaveText('ตัวอย่างหน้าจอ · คำตอบเป็นข้อมูลตัวอย่าง ยังไม่ได้เชื่อมต่อเลขากระรอก');
  // This test account is a system admin, so it also sees why: AI is on for admins only (the mock says pro).
  await expect(page.locator('.asx-hint.is-admin')).toContainText('ตอนนี้เปิด AI ให้แอดมินระบบเท่านั้น');
});

// A real 2×2 PNG (made with valid checksums), so the browser can decode and redraw it.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGN4Fq8NRAwQCgArOgXBUA7+6wAAAABJRU5ErkJggg==', 'base64');

// Owner, 2026-10-24: pictures as pictures, as in Claude: a thumbnail before sending, the picture in the chat, drag and drop.
for (const width of [1440, 390]) test(`attach ${width}px: a picture is redrawn as JPEG, previewed before sending, shown as a picture after, and opens large`, async ({ page }) => {
  const mock = await open(page, { width });
  const input = page.locator('.asx-composer input[type=file]');
  await input.setInputFiles({ name: 'สลิปโอน.png', mimeType: 'image/png', buffer: PNG });
  const tile = page.locator('.asx-attach-tile');
  await expect(tile.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,\/9j\//);
  await expect(tile).not.toContainText('สลิปโอน');
  await expect(page.locator('.asx-file-chip:not(.is-sent)')).toHaveCount(0);
  await tile.getByRole('button', { name: 'เอารูปออก' }).click();
  await expect(tile).toHaveCount(0);

  // Dragged onto the chat, the picture is attached the same way.
  const drop = await page.evaluateHandle(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const data = new DataTransfer(); data.items.add(new File([bytes], 'ลากมา.png', { type: 'image/png' })); return data;
  }, PNG.toString('base64'));
  await page.dispatchEvent('.asx-chat', 'dragenter', { dataTransfer: drop });
  await expect(page.locator('.asx-drop')).toContainText('วางไฟล์ที่นี่');
  await page.dispatchEvent('.asx-chat', 'dragover', { dataTransfer: drop });
  await page.dispatchEvent('.asx-chat', 'drop', { dataTransfer: drop });
  await expect(page.locator('.asx-drop')).toHaveCount(0);
  await expect(tile.locator('img')).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`attach-${width}-before.png`) });

  // A picture alone can be sent: เลขา gets a plain request, the chat shows only the picture.
  await page.locator('.asx-send').click();
  const sent = page.locator('.asx-sent-image img');
  await expect(sent).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  expect((await sent.boundingBox())!.width).toBeGreaterThanOrEqual(190);
  await page.waitForTimeout(800);
  await expect(page.locator('.asx-file-chip.is-sent')).toHaveCount(0);
  await expect(page.locator('.asx-msg.is-me .asx-bubble')).toHaveCount(0);
  await expect(tile).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`attach-${width}-sent.png`) });
  const body = mock.posts.find(post => post.body.action === 'message').body;
  expect(body.text).toBe('ช่วยดูไฟล์นี้หน่อย');
  expect(body.attachment.name).toBe('ลากมา.jpg');
  expect(body.attachment.mimeType).toBe('image/jpeg');
  expect(body.attachment.data.startsWith('/9j/')).toBe(true);

  await page.getByRole('button', { name: 'ดูรูปที่แนบ' }).click();
  const viewer = page.getByRole('dialog', { name: 'รูปที่แนบ' });
  await expect(viewer.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('attach: a PDF goes as it is; files that cannot be read are refused on screen before anything is sent', async ({ page }) => {
  const mock = await open(page, { fileNotice: 'ask' });
  const input = page.locator('.asx-composer input[type=file]');
  await input.setInputFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(page.locator('.asx-notice')).toContainText('ไฟล์แบบนี้ยังอ่านไม่ได้ แนบได้: รูป, PDF, Excel, CSV, Word, PowerPoint และไฟล์ข้อความ');
  // An old Word file says how to make it readable.
  await input.setInputFiles({ name: 'สัญญา.doc', mimeType: 'application/msword', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) });
  await expect(page.locator('.asx-notice')).toContainText('กรุณาบันทึกเป็น .docx, .pptx หรือ PDF ก่อน');
  const pdf = Buffer.from('%PDF-1.4\n% ใบเสนอราคา ตัวอย่าง\n');
  await input.setInputFiles({ name: 'ใบเสนอราคา.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect(page.locator('.asx-notice')).toHaveCount(0);
  // A PDF is a file card before sending and in the chat (owner, 2026-10-24: as in Claude).
  await expect(page.locator('.asx-attach-file')).toContainText('ใบเสนอราคา.pdf');
  await expect(page.locator('.asx-attach-file')).toContainText('PDF');
  // Owner, 2026-11-04 ("เตือนก่อนส่ง"): a picture or PDF cannot be masked, so the first time the account is told and
  // agrees; until then nothing is sent. Afterwards a short line reminds it.
  const notice = page.getByTestId('chat-file-notice');
  await expect(notice).toHaveAttribute('data-state', 'ask');
  await expect(notice).toContainText('แนะนำให้ครอปหรือปิดส่วนนั้นก่อนส่ง');
  await page.locator('#asx-message').fill('ช่วยเพิ่มงานจากใบนี้');
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-sent-file')).toHaveCount(0);
  expect(mock.posts.filter(post => post.body.action === 'message').length).toBe(0);
  await page.getByTestId('chat-file-notice-ok').click();
  await expect(notice).toHaveAttribute('data-state', 'acked');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-sent-file')).toContainText('ใบเสนอราคา.pdf');
  await expect(page.locator('.asx-attach-file')).toHaveCount(0);
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const body = mock.posts.find(post => post.body.action === 'message').body;
  expect([body.text, body.attachment.name, body.attachment.mimeType, body.attachment.data]).toEqual(['ช่วยเพิ่มงานจากใบนี้', 'ใบเสนอราคา.pdf', 'application/pdf', pdf.toString('base64')]);
});

// Owner, 2026-11-04: "user ที่ชอบจดใน Word ใน Excel ... โยนลงในแชทเลย ... รองรับไฟล์แทบจะทุกไฟล์". A spreadsheet or document is read
// into text on the device (the file itself never leaves it), with the totals of its money columns; it can be checked before
// sending, and the latest one goes again with the next message so เลขา keeps working from every row.
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function sheetFile(): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['วันที่', 'ลูกค้า', 'ยอดเงิน'], ['2026-10-01', 'ร้านกาแฟ', 10000], ['2026-10-15', 'บริษัท ก', 25000]]), 'รายรับ');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
function wordFile(): Buffer {
  const zip = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(zip, '/word/document.xml', Buffer.from('<w:document><w:body><w:p><w:r><w:t>บันทึกงานเดือนตุลา</w:t></w:r></w:p><w:p><w:r><w:t>ออกแบบโลโก้ 5,000 บาท</w:t></w:r></w:p></w:body></w:document>'));
  return XLSX.CFB.write(zip, { type: 'buffer', fileType: 'zip' }) as Buffer;
}
const sentText = (file: { data: string }) => Buffer.from(file.data, 'base64').toString('utf8');

test('attach: an Excel file goes as its text with its totals, can be checked first, and stays with the next message', async ({ page, context }, info) => {
  const mock = await open(page);
  const input = page.locator('.asx-composer input[type=file]');
  await input.setInputFiles({ name: 'ไฟล์ตัวอย่างนำเข้า_กระรอก.xlsx', mimeType: XLSX_TYPE, buffer: sheetFile() });
  const tray = page.locator('.asx-attach-file');
  await expect(tray).toContainText('ไฟล์ตัวอย่างนำเข้า_กระรอก.xlsx');
  await expect(tray).toContainText('Excel · 2 แถว');
  await expect(page.locator('.asx-notice')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('chat-excel-tray.png') });
  // Tapping it shows the text เลขา will read.
  const opened = context.waitForEvent('page');
  await tray.locator('.asx-attach-open').click();
  const view = await opened;
  await view.waitForLoadState();
  await expect(view.locator('body')).toContainText('ยอดเงิน = 35,000 (2 แถว)');
  await view.close();

  await page.locator('#asx-message').fill('เดือนนี้รับเงินรวมเท่าไร');
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-sent-file')).toContainText('ไฟล์ตัวอย่างนำเข้า_กระรอก.xlsx');
  await expect(page.locator('.asx-sent-file')).toContainText('Excel · 2 แถว · แตะเพื่อดูข้อความที่ส่ง');
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const first = mock.posts.find(post => post.body.action === 'message').body;
  expect([first.attachment.name, first.attachment.mimeType]).toEqual(['ไฟล์ตัวอย่างนำเข้า_กระรอก.xlsx', 'text/plain']);
  expect(sentText(first.attachment)).toContain('แท็บ "รายรับ" · 3 แถว\nวันที่,ลูกค้า,ยอดเงิน\n2026-10-01,ร้านกาแฟ,10000');
  expect(sentText(first.attachment)).toContain('ยอดเงิน = 35,000 (2 แถว)');
  await expect(page.locator('.asx-msg.is-bot').last()).toContainText('แปลเอกสาร');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath('chat-excel-sent.png') });

  // The next message brings the sheet back with the message it came with, not as a new file.
  await page.locator('#asx-message').fill('เฉพาะร้านกาแฟเท่าไร');
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  const second = mock.posts.filter(post => post.body.action === 'message')[1].body;
  expect(second.attachment).toBeUndefined();
  const back = second.history.find((turn: any) => turn.attachments?.length);
  expect(back.role).toBe('user');
  expect(back.text).toContain('[แนบไฟล์: ไฟล์ตัวอย่างนำเข้า_กระรอก.xlsx]');
  expect(sentText(back.attachments[0])).toContain('ยอดเงิน = 35,000 (2 แถว)');
});

// Owner, 2026-11-04: "ตรวจเช็คว่ามันถูกต้องไหม ... ขึ้นหน้าแบบว่าเหมือนกำลังเช็คงาน", "อยากให้มีสถานะบอกว่ากำลังทำไรด้วย แบบของ
// Claude หรือ GPT" and then "ถ้าเขาอยากทำในนี้ก็ให้เขาทำในนี้ ... ทวนให้เขาดูก่อนแล้วก็ค่อยกดบันทึก ... พบจุดบกพร่อง ... ก็แจ้งเขา".
// A ledger is reviewed in the chat by the import's own rules: every row, what cannot be saved and why, and บันทึก saves it
// right there (undoable); the steps show while เลขา works and stay folded on the answer.
function ledgerFile(): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['วันส่งงาน', 'ชื่องาน', 'ลูกค้า', 'มูลค่างาน (บาท)', 'สถานะ', 'วันที่รับเงิน', 'ยอดที่รับแล้ว (บาท)', 'ช่องทางติดต่อ'],
    ['01/09/2026', 'ออกแบบโลโก้', 'ร้านกาแฟ', 10000, 'จ่ายแล้ว', '15/09/2026', 10000, 'LINE'],
    ['10/10/2020', 'ตัดต่อวิดีโอ', 'บริษัท ก', 20000, 'มัดจำ', '20/10/2020', 5000, 'อีเมล'],
    ['20/11/2098', 'ถ่ายภาพสินค้า', 'ร้านดอกไม้', 8000, 'ยังไม่จ่าย', '30/12/2098', '', 'โทร'],
  ]), 'งาน');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['วันที่', 'รายการ', 'จำนวนเงิน (บาท)'], ['05/10/2026', 'ค่าโปรแกรมตัดต่อ', 790], ['12/10/2026', 'ค่าจ้างผู้ช่วย', 1500]]), 'รายจ่าย');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['สรุปภาพรวมปี 2569'], ['รายรับรวม', 38000], ['รายจ่ายรวม', 2290], ['คงเหลือ', 35710]]), 'สรุป');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

for (const width of [1440, 390]) test(`file review ${width}px: a ledger is reviewed and saved in the chat, with what cannot be saved; the steps show while เลขา works`, async ({ page }, info) => {
  let accept = '';
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const saves: any[] = [];
  const mock = await open(page, { width, height: width < 744 ? 844 : 900, routes: async p => {
    await p.route('**/api/data*', route => {
      if (route.request().method() === 'POST') { saves.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true, versions: {} } }); }
      return route.fallback();
    });
    await p.route('**/api/assistant', async route => {
      const request = route.request();
      if (request.method() !== 'POST' || request.postDataJSON().action !== 'message') return route.fallback();
      accept = request.headers()['accept'] ?? '';
      mock.posts.push({ body: request.postDataJSON(), headers: request.headers() });
      await held;
      const lines = [
        { progress: { kind: 'model', route: 'chat', round: 0, files: 1, web: false } },
        { progress: { kind: 'tool', name: 'note_from_file' } },
        { progress: { kind: 'tool', name: 'search_jobs' } },
        { progress: { kind: 'model', route: 'action', round: 1, files: 1, web: false } },
        { result: { text: 'ไฟล์มีงาน 3 รายการ มูลค่ารวม ฿38,000 และรายจ่าย 2 รายการ ตรวจรายการในการ์ดด้านบนแล้วกด **บันทึก** ได้เลยครับ', route: 'chat', tokens: 6, tokensLeft: 988, trialLeft: null } },
      ];
      await route.fulfill({ status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8' }, body: lines.map(line => JSON.stringify(line)).join('\n') + '\n' });
    });
  } });
  await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'บัญชีจำลอง_ฟรีแลนซ์.xlsx', mimeType: XLSX_TYPE, buffer: ledgerFile() });
  await expect(page.locator('.asx-attach-file')).toContainText('Excel · 3 แท็บ · 5 แถว');
  await page.locator('#asx-message').fill('ช่วยบันทึกงานตามนี้ให้หน่อย');
  await page.locator('.asx-send').click();

  // The checks tick, then the import's figures for this account.
  const card = page.getByTestId('chat-file-check');
  await expect(card).toContainText('ตรวจไฟล์ บัญชีจำลอง_ฟรีแลนซ์.xlsx');
  await expect(card).toContainText('ตรวจแล้ว');
  await expect(card).toContainText('อ่าน 2 แท็บ · 5 แถว');
  await expect(card).toContainText('เทียบกับรายการที่มีในแอปแล้ว');
  await expect(card).toContainText('พร้อมบันทึก 5 รายการ');
  await expect(card.locator('.asx-card-amount')).toHaveText('฿38,000');
  await expect(card.locator('.asx-check-tiles dd')).toHaveText(['1', '1', '1']);
  // Every row to be saved, here in the chat.
  await expect(card.getByTestId('chat-file-jobs').locator('li')).toHaveCount(3);
  await expect(card.getByTestId('chat-file-jobs')).toContainText('ออกแบบโลโก้');
  await expect(card.getByTestId('chat-file-jobs')).toContainText('เกินกำหนด');
  await expect(card.getByTestId('chat-file-expenses').locator('li')).toHaveCount(2);
  await expect(card.getByTestId('chat-file-expenses')).toContainText('ค่าจ้างผู้ช่วย');
  // What cannot be saved, and why: a column with no field in the app, a summary tab.
  const findings = card.getByTestId('chat-file-findings');
  await expect(findings).toContainText('คอลัมน์ “ช่องทางติดต่อ” ไม่มีช่องในแอป จะเก็บไว้ในหมายเหตุของแต่ละรายการ');
  await expect(findings).toContainText('แท็บ “สรุป” ดูเป็นหน้าสรุปหรือคำอธิบาย จึงยังไม่ได้นำเข้า');
  // The steps while เลขา works.
  const live = page.getByTestId('chat-work-live');
  await expect(live).toContainText('อ่านไฟล์ บัญชีจำลอง_ฟรีแลนซ์.xlsx');
  await expect(live).toContainText('ตรวจตัวเลขและเทียบยอดกับไฟล์');
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card.screenshot({ path: info.outputPath(`file-review-card-${width}.png`) });
  if (process.env.SHOT_DIR) { // the whole card for review, in a window tall enough to hold it
    await page.setViewportSize({ width, height: 3200 });
    await page.waitForTimeout(300);
    await card.screenshot({ path: `${process.env.SHOT_DIR}/file-review-full-${width}.png` });
    await page.setViewportSize({ width, height: width < 744 ? 844 : 900 });
  }
  await page.screenshot({ path: info.outputPath(`file-review-working-${width}.png`) });
  expect(accept).toContain('application/x-ndjson');
  // เลขา is told everything happens in this chat.
  const sent = sentText(mock.posts.find(post => post.body.action === 'message').body.attachment);
  expect(sent).toContain('แอปตรวจไฟล์นี้ด้วยระบบนำเข้าแล้ว: งาน 3 รายการ มูลค่ารวม 38,000 บาท');
  expect(sent).toContain('ห้ามแนะนำให้ไปหน้าอื่น');

  // The answer: the steps fold above it.
  release();
  await expect(page.locator('.asx-msg.is-bot').last()).toContainText('ไฟล์มีงาน 3 รายการ');
  await expect(live).toHaveCount(0);
  const done = page.getByTestId('chat-work-done').last();
  await expect(done).toContainText('ขั้นตอนที่ทำ 7 ขั้น');
  await done.locator('summary').click();
  await expect(done).toContainText('ค้นงานในบัญชี');
  await expect(done).toContainText('เตรียมรายการที่จะบันทึก');

  // บันทึก saves here: 3 jobs and 2 expenses, one batch, then it can be undone.
  await card.getByRole('button', { name: 'บันทึก 5 รายการ' }).click();
  const savedCard = card.getByTestId('chat-file-saved');
  await expect(savedCard).toContainText('งานที่บันทึก');
  await expect(savedCard).toContainText('3 งาน');
  await expect(savedCard).toContainText('2 รายการ');
  await expect(card).toContainText('บันทึกแล้ว');
  const added = () => saves.flatMap(body => body?.changes || []).filter((change: any) => change.op === 'set' && change.data?.importBatchId);
  await expect.poll(() => added().filter((change: any) => change.table === 'cashflow_jobs').length).toBe(3);
  await expect.poll(() => added().filter((change: any) => change.table === 'cashflow_expenses').length).toBe(2);
  expect(new Set(added().map((change: any) => change.data.importBatchId)).size).toBe(1);
  expect(added().find((change: any) => change.data.name === 'ออกแบบโลโก้').data.note).toContain('LINE');
  // The chat's own "ข้อความใหม่" pill floats over the thread until it is at the bottom.
  if (await page.locator('.asx-newbelow').isVisible()) await page.locator('.asx-newbelow').click();
  await expect(page.locator('.asx-newbelow')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  await card.screenshot({ path: info.outputPath(`file-review-saved-${width}.png`) });
  // Jobs that just came in from the person's own file do not open the overdue radar over the chat.
  await expect(page.getByTestId('credit-radar')).toHaveCount(0);
  await card.getByRole('button', { name: 'ยกเลิกการบันทึกนี้' }).click();
  await expect(card).toContainText('ยกเลิกแล้ว');
  await expect.poll(() => saves.flatMap(body => body?.changes || []).filter((change: any) => change.op === 'delete').length).toBe(5);
});

test('file review: the card is เลขา\'s report on its side, and nothing sends the person to the import window', async ({ page }) => {
  await open(page);
  await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'บัญชีจำลอง_ฟรีแลนซ์.xlsx', mimeType: XLSX_TYPE, buffer: ledgerFile() });
  await page.locator('#asx-message').fill('ดูให้หน่อย');
  await page.locator('.asx-send').click();
  const card = page.getByTestId('chat-file-check');
  await expect(card).toContainText('ตรวจแล้ว');
  // On เลขา's side (owner, 2026-11-04: "ตรงนี้มันควรจะอยู่ฝั่งของมึงที่เป็นรายงานมึง"), not in the person's bubble column.
  await expect(page.locator('.asx-msg.is-bot.is-check').getByTestId('chat-file-check')).toBeVisible();
  await expect(page.locator('.asx-msg.is-me').getByTestId('chat-file-check')).toHaveCount(0);
  const cardBox = (await card.boundingBox())!;
  const fileBox = (await page.locator('.asx-msg.is-me .asx-sent-file').boundingBox())!;
  expect(cardBox.x).toBeLessThan(fileBox.x);
  // "ไม่ต้องไปโยงเข้าไปในไฟล์ export ไอ้นั้นไม่เอา": no way to the import window from the card.
  await expect(card.getByRole('button', { name: 'ตรวจทีละแถว' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: /^บันทึก \d+ รายการ$/ })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'ย้ายข้อมูลเข้าแอป' })).toHaveCount(0);
});

// Owner, 2026-11-04: "เวลาถามสั้นๆง่าย ไม่ต้องขึ้นสถานะเรียลไทม์ จะขึ้นก็ต่อเมื่อโดนถามอะไรยากๆ เช่น บันทึกงาน อ่านข้อมูลไฟล์เยอะๆ".
for (const heavy of [false, true]) test(`live steps: ${heavy ? 'a request that prepares a card keeps its steps' : 'a quick question keeps the typing dots and no steps'}`, async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const mock = await open(page, { routes: async p => {
    await p.route('**/api/assistant', async route => {
      const request = route.request();
      if (request.method() !== 'POST' || request.postDataJSON().action !== 'message') return route.fallback();
      mock.posts.push({ body: request.postDataJSON(), headers: request.headers() });
      await held;
      const lines = [
        { progress: { kind: 'model', route: 'chat', round: 0, files: 0, web: false } },
        { progress: { kind: 'tool', name: 'search_jobs' } },
        ...(heavy ? [{ progress: { kind: 'tool', name: 'propose_add_job' } }] : []),
        { result: { text: heavy ? 'เตรียมการ์ดเพิ่มงานไว้แล้วครับ' : 'มีงานค้างรับ 2 งานครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null } },
      ];
      await route.fulfill({ status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8' }, body: lines.map(line => JSON.stringify(line)).join('\n') + '\n' });
    });
  } });
  await page.locator('#asx-message').fill(heavy ? 'เพิ่มงานออกแบบโลโก้ 5,000' : 'ตรวจงานที่ยังไม่ได้รับเงิน');
  await page.locator('.asx-send').click();
  // While it works: the dots, no list of steps (nothing heavy has happened yet).
  await expect(page.getByRole('img', { name: 'เลขากระรอกกำลังคิด' })).toBeVisible();
  await expect(page.getByTestId('chat-work-live')).toHaveCount(0);
  release();
  await expect(page.locator('.asx-msg.is-bot').last()).toContainText(heavy ? 'เตรียมการ์ดเพิ่มงาน' : 'มีงานค้างรับ 2 งาน');
  if (heavy) {
    const done = page.getByTestId('chat-work-done');
    await expect(done).toContainText('ขั้นตอนที่ทำ');
    await done.locator('summary').click();
    await expect(done).toContainText('เตรียมการ์ดเพิ่มงาน');
  } else {
    await expect(page.getByTestId('chat-work-done')).toHaveCount(0);
  }
});

// The owner gives friends trial tokens (2026-11-04: "บัญชีละ 200 โทเคนเพื่อทดลองใช้เลขากระรอก"): a free account the server
// reports as 'trial' chats like Pro, with its 200 tokens on the ring and no upgrade wall.
test('a free account given trial tokens chats with เลขา, 200 on the ring, no Pro wall', async ({ page }) => {
  const mock = await open(page, { free: true, status: { plan: 'trial', tokensLeft: 200, tokenLimit: 200, resetsAt: null } });
  await expect(page.locator('.asx-token')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'พิมพ์ถามเองได้เมื่อเป็นสมาชิก Pro' })).toHaveCount(0);
  await page.locator('#asx-message').fill('สรุปงานเดือนนี้ให้หน่อย');
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
});
for (const width of [1440, 390]) test(`buddy ${width}px: a Word file goes as its text from the floating chat`, async ({ page }, info) => {
  const mock = await open(page, { path: '/jobs', width, height: width < 744 ? 844 : 900 });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const chat = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  const composer = chat.locator('.asx-buddy-composer');
  await composer.locator('input[type=file]').setInputFiles({ name: 'บันทึกงาน.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: wordFile() });
  await expect(chat.locator('.asx-attach-file')).toContainText('บันทึกงาน.docx');
  await expect(chat.locator('.asx-attach-file')).toContainText(/Word · \d+ ตัวอักษร/);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath(`buddy-word-${width}.png`) });
  await composer.locator('textarea').fill('สรุปให้หน่อย');
  await composer.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const body = mock.posts.find(post => post.body.action === 'message').body;
  expect(body.attachment.mimeType).toBe('text/plain');
  expect(sentText(body.attachment)).toContain('บันทึกงานเดือนตุลา\nออกแบบโลโก้ 5,000 บาท');
  await expect(chat.locator('.asx-sent-file')).toContainText('บันทึกงาน.docx');
});

// Owner, 2026-12-02: "โยนรูปภาพใส่ ... ต้องใส่ได้ ไม่ใช่แค่จำกัดแค่จอใหญ่": a picture dropped on the small window (computers)
// or the phone sheet goes in as if picked.
for (const width of [1440, 390]) test(`buddy ${width}px: a picture dropped on the small chat is attached`, async ({ page }) => {
  await open(page, { path: '/jobs', width, height: width < 744 ? 844 : 900 });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const chat = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  const target = chat.locator('.asx-buddy-body');
  const transfer = await page.evaluateHandle(png => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'ลายเซ็น.png', { type: 'image/png' }));
    return data;
  }, PNG.toString('base64'));
  await target.dispatchEvent('dragenter', { dataTransfer: transfer });
  await expect(chat.locator('.asx-drop')).toBeVisible();
  await target.dispatchEvent('dragover', { dataTransfer: transfer });
  await target.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(chat.locator('.asx-drop')).toHaveCount(0);
  await expect(chat.getByTestId('chat-upload-tray').locator('.asx-attach-tile')).toHaveCount(1);
});

// Owner, 2026-10-31: "เอาเลยไม่เกิน 5 ภาพ ละไฟล์ล่ะ": up to 5 pictures and PDFs in one message, each shown before sending and
// in the chat; a sixth is refused on screen; the server gets them as a list.
for (const width of [1440, 390]) test(`attach ${width}px: several pictures and a PDF go in one message; a sixth file is refused`, async ({ page }) => {
  const mock = await open(page, { width });
  const input = page.locator('.asx-composer input[type=file]');
  const pdf = Buffer.from('%PDF-1.4\n% ใบ 50 ทวิ ตัวอย่าง\n');
  await input.setInputFiles([
    { name: 'สลิป1.png', mimeType: 'image/png', buffer: PNG },
    { name: 'สลิป2.png', mimeType: 'image/png', buffer: PNG },
    { name: 'ใบ50ทวิ.pdf', mimeType: 'application/pdf', buffer: pdf },
  ]);
  const tray = page.getByTestId('chat-upload-tray');
  await expect(tray.locator('.asx-attach-tile')).toHaveCount(2);
  await expect(tray.locator('.asx-attach-file')).toContainText('ใบ50ทวิ.pdf');
  await expect(tray.locator('.asx-attach-count')).toHaveText('3/5');
  await input.setInputFiles([1, 2, 3].map(n => ({ name: `เพิ่ม${n}.png`, mimeType: 'image/png', buffer: PNG })));
  await expect(page.locator('.asx-notice')).toContainText('แนบได้ครั้งละไม่เกิน 5 ไฟล์');
  await expect(tray.locator('.asx-attach-tile, .asx-attach-file')).toHaveCount(5);
  await tray.getByRole('button', { name: 'เอารูปออก' }).last().click();
  await tray.getByRole('button', { name: 'เอารูปออก' }).last().click();
  await expect(tray.locator('.asx-attach-count')).toHaveText('3/5');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.locator('#asx-message').fill('สลิปสองใบกับ 50 ทวิ');
  await page.locator('.asx-send').click();
  const sent = page.getByTestId('chat-sent-files');
  await expect(sent.locator('.asx-sent-image')).toHaveCount(2);
  await expect(sent.locator('.asx-sent-file')).toContainText('ใบ50ทวิ.pdf');
  await expect(tray).toHaveCount(0);
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const body = mock.posts.find(post => post.body.action === 'message').body;
  expect(body.attachment).toBeUndefined();
  expect(body.attachments.map((file: { name: string; mimeType: string }) => [file.name, file.mimeType])).toEqual([['สลิป1.jpg', 'image/jpeg'], ['สลิป2.jpg', 'image/jpeg'], ['ใบ50ทวิ.pdf', 'application/pdf']]);
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`attach-many-${width}.png`) });
});

test('mic: recording stays local until Stop, transcribes once, and leaves an editable draft for explicit Send', async ({ page }) => {
  await syntheticMicrophone(page);
  let releaseTranscription!: () => void;
  const pendingTranscription = new Promise<void>(resolve => { releaseTranscription = resolve; });
  const mock = await open(page, { transcribe: async () => {
    await pendingTranscription;
    return { text: 'เดือนนี้ได้เงินเท่าไหร่', tokens: 1, tokensLeft: 993, trialLeft: null };
  } });
  try {
    await page.getByRole('button', { name: 'พูดแทนการพิมพ์', exact: true }).click();
    await expect(page.getByRole('group', { name: 'พูดแทนการพิมพ์' }).getByText('กำลังฟังอยู่', { exact: true })).toBeVisible();
    const waveform = page.locator('canvas.asx-voice-wave');
    await expect(waveform).toBeVisible();
    // Wait for captured audio (not a timer fake), and verify the meter is drawing above its flat baseline.
    await expect(page.locator('.asx-voice-time')).toHaveText(/^0:0[1-9] \/ 2:00$/);
    await expect.poll(() => waveform.evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(0, Math.floor(canvas.height / 4), canvas.width, 1).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    })).toBe(true);
    // Smooth (owner, 2026-10-27: "อยากได้มันสมูท 60 เฟรม"): the bars move on (almost) every screen frame, not in steps.
    const moving = await waveform.evaluate(async (canvas: HTMLCanvasElement) => {
      const context = canvas.getContext('2d')!;
      let last = 0; let changes = 0;
      for (let i = 0; i < 30; i += 1) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let print = 0; for (let k = 3; k < data.length; k += 8) print = (print * 31 + data[k]) | 0;
        if (print !== last) changes += 1;
        last = print;
      }
      return changes;
    });
    expect(moving).toBeGreaterThanOrEqual(24);
    await expect(page.getByRole('button', { name: 'ส่งข้อความ', exact: true })).toHaveCount(0);
    expect(mock.posts).toHaveLength(0);

    await page.getByRole('button', { name: 'หยุดและถอดข้อความ' }).click();
    await expect(page.getByRole('group', { name: 'พูดแทนการพิมพ์' }).getByText('กำลังถอดเสียงเป็นข้อความ…', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'หยุดและถอดข้อความ' })).toBeDisabled();
    await expect.poll(() => mock.posts.filter(post => post.body.action === 'transcribe').length).toBe(1);
    expect(mock.posts.filter(post => post.body.action === 'message')).toHaveLength(0);
    expect(await microphoneStopped(page)).toBe(true);

    const transcription = mock.posts[0];
    expect(Object.keys(transcription.body).sort()).toEqual(['action', 'audio', 'language']);
    expect(transcription.body.language).toBe('th-TH');
    expect(transcription.body.audio.mimeType).toBe('audio/wav');
    expect(transcription.headers['x-account-id']).toBe(user.id);
    expect(transcription.headers['x-csrf-protection']).toBe('1');
    // This validates the real MediaRecorder -> decode -> PCM16 WAV path, not just the declared MIME type.
    const wav = Buffer.from(transcription.body.audio.data, 'base64');
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(16_000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    expect(wav.length).toBeGreaterThan(8_044);
    expect(wav.subarray(44).some(value => value !== 0)).toBe(true);

    releaseTranscription();
    const draft = page.locator('#asx-message');
    await expect(draft).toHaveValue('เดือนนี้ได้เงินเท่าไหร่');
    await expect(draft).toBeEditable();
    await expect(page.getByText('ถอดเสียงแล้ว ตรวจแก้ก่อนกดส่ง', { exact: true })).toBeVisible();
      await expect(page.locator('.asx-msg.is-me')).toHaveCount(0);
    expect(mock.posts).toHaveLength(1);
    await draft.fill('เดือนนี้ได้เงินรวมเท่าไหร่');
    await expect(draft).toHaveValue('เดือนนี้ได้เงินรวมเท่าไหร่');
    expect(mock.posts.filter(post => post.body.action === 'message')).toHaveLength(0);

    await page.getByRole('button', { name: 'ส่งข้อความ', exact: true }).click();
    await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
    expect(mock.posts.find(post => post.body.action === 'message').body.text).toBe('เดือนนี้ได้เงินรวมเท่าไหร่');
    expect(mock.posts.filter(post => post.body.action === 'transcribe')).toHaveLength(1);
  } finally {
    releaseTranscription();
  }
});

test('mic: Cancel releases the microphone, keeps the existing draft, and never transcribes or sends', async ({ page }) => {
  await syntheticMicrophone(page);
  const mock = await open(page);
  const original = 'ร่างข้อความเดิม\nที่ยังไม่ส่ง';
  await page.locator('#asx-message').fill(original);
  await page.getByRole('button', { name: 'พูดแทนการพิมพ์', exact: true }).click();
  await expect(page.getByRole('group', { name: 'พูดแทนการพิมพ์' }).getByText('กำลังฟังอยู่', { exact: true })).toBeVisible();
  await expect(page.locator('.asx-voice-time')).toHaveText(/^0:0[1-9] \/ 2:00$/);
  expect(mock.posts).toHaveLength(0);
  await page.getByRole('button', { name: 'ยกเลิกเสียงนี้' }).click();
  await expect(page.locator('#asx-message')).toHaveValue(original);
  await expect(page.locator('#asx-message')).toBeFocused();
  await expect(page.locator('.asx-voice-composer')).toHaveCount(0);
  expect(await microphoneStopped(page)).toBe(true);
  // Let the recorder's final chunk/stop callbacks finish; cancelling must not turn them into a request.
  await page.waitForTimeout(350);
  expect(mock.posts).toHaveLength(0);
  await expect(page.locator('.asx-msg.is-me')).toHaveCount(0);
});

// Owner, 2026-10-27: "เอาปุ่มที่กดฟังเสียงออก ที่มันเป็นโทรโข่ง": answers carry no read-aloud button any more.
test('no read-aloud button next to an answer', async ({ page }) => {
  await open(page);
  await ask(page, 'เดือนนี้ได้เงินเท่าไหร่');
  await expect(page.locator('.asx-msg.is-bot .asx-meta').last()).toBeVisible();
  await expect(page.getByRole('button', { name: /ฟังคำตอบ|หยุดอ่าน/ })).toHaveCount(0);
  await expect(page.locator('.asx-msg.is-bot .asx-meta button')).toHaveCount(0);
});

// Owner, 2026-10-24: the client in a picture was asked for again two messages later. What เลขา read from a file comes
// back with the reply as a hidden note; the next message carries it, never the file, and the screen never shows it.
test('attach: what เลขา read from a file goes with the next messages, the file itself only once', async ({ page }) => {
  const NOTE = 'ลูกค้า: มูลนิธิตัวอย่างเพื่อการศึกษา\nที่อยู่: 1 หมู่ 1 ต.ตัวอย่าง อ.เมือง จ.เชียงใหม่ 50000';
  const mock = await open(page, { reply: body => body.attachment
    ? { status: 200, json: { text: 'ได้ชื่อลูกค้าจากรูปแล้วครับ', memo: NOTE, tokens: 4, tokensLeft: 990, trialLeft: null } }
    : { status: 200, json: { text: 'รับทราบครับ', tokens: 2, tokensLeft: 988, trialLeft: null } } });
  const pdf = Buffer.from('%PDF-1.4\n% ใบแจ้งหนี้เดิม\n');
  await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'ใบแจ้งหนี้เดิม.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.locator('#asx-message').fill('อันนี้นามลูกค้านะ');
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-thread').getByText('ได้ชื่อลูกค้าจากรูปแล้วครับ')).toBeVisible();
  await expect(page.locator('.asx-thread')).not.toContainText('มูลนิธิตัวอย่างเพื่อการศึกษา');
  await page.locator('#asx-message').fill('ตัดต่อ 5 คลิป ไม่มี VAT');
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  const next = mock.posts.filter(post => post.body.action === 'message')[1].body;
  expect(next.attachment).toBeUndefined();
  expect(next.history).toEqual([
    { role: 'user', text: 'อันนี้นามลูกค้านะ [แนบไฟล์: ใบแจ้งหนี้เดิม.pdf]' },
    { role: 'assistant', text: `[อ่านจากไฟล์ที่แนบ: ${NOTE}]\nได้ชื่อลูกค้าจากรูปแล้วครับ` },
  ]);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('switched off: attaching stays "coming soon" (sample answers cannot read files)', async ({ page }) => {
  await open(page, { status: { enabled: false } });
  await expect(page.getByRole('button', { name: 'แนบไฟล์ · เร็ว ๆ นี้' })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('button', { name: 'ใช้เสียงได้เมื่อเชื่อมต่อเลขากระรอก' })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('.asx-composer input[type=file]')).toHaveCount(0);
});

for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) {
  test(`${label}: the picture preview, the sent picture and the listen button fit without overlapping text`, async ({ page }) => {
    await open(page, { width, height });
    await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'สลิปโอนเงินค่าออกแบบโลโก้เดือนตุลาคม.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.locator('.asx-attach-tile img')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`${label}-chip.png`) });
    await page.locator('#asx-message').fill('ช่วยดูสลิปนี้ว่าตรงกับงานไหน');
    await page.locator('.asx-send').click();
    await expect(page.locator('.asx-rcard.is-confirm')).toBeVisible();
    await expect(page.locator('.asx-sent-image img')).toBeVisible();
    await expect(page.locator('.asx-msg.is-me .asx-bubble').last()).toHaveText('ช่วยดูสลิปนี้ว่าตรงกับงานไหน');
    await expect(page.locator('.asx-msg.is-bot .asx-meta').last()).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: test.info().outputPath(`${label}-sent.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await textOverlapIssues(page)).toEqual([]);
  });
}

test('admins see why the real assistant is not on for the account (members never do)', async ({ page }) => {
  await open(page, { status: { enabled: false, plan: 'admin' } });
  await expect(page.locator('.asx-hint.is-admin')).toHaveText('สำหรับแอดมิน: เลขา AI ยังไม่เปิดในบัญชีนี้ · เซิร์ฟเวอร์ยังปิด AI อยู่ (AI_ENABLED)');
});

const REAL_INBOX = {
  notices: [
    { id: 'month-2026-09', at: Date.parse('2026-10-01T02:00:00Z'), card: { category: 'report', title: 'สรุปการเงินประจำเดือน', subtitle: 'กันยายน 2569', metric: { label: 'กำไรสุทธิ', value: '฿ 9,999' }, blocks: [], alt: 'สรุปการเงินประจำเดือน (กันยายน 2569) · กำไรสุทธิ ฿ 9,999' } },
    { id: 'reminder-today', at: Date.now() - 60_000, card: { category: 'urgent', title: 'เตือนรับเงิน', subtitle: 'เครดิตเทอม · วันนี้', metric: { label: 'ยอดรอรับที่ต้องติดตาม', value: '฿ 12,000', note: '1 รายการ' },
      blocks: [{ kind: 'section', title: 'เลยกำหนด · 1 รายการ', tone: 'negative', items: [{ id: 'job-late', name: 'ออกแบบโลโก้จริง', client: 'ร้านกาแฟของจริง', amount: '฿ 12,000', meta: 'เลย 4 วัน', metaTone: 'negative', due: true, prompt: 'รับเงินบางส่วน #ABC123 ยอด ' }] }],
      footer: { label: 'ดูรายการรอรับเงิน', path: '/receivables' }, alt: 'เตือนรับเงิน: เลยกำหนด 1 · วันนี้ 0 · ใกล้ครบกำหนด 0 รายการ' } },
  ],
  quick: {
    unpaid: { category: 'reminder', title: 'รอรับเงิน', metric: { label: 'ยอดรอรับทั้งหมด', value: '฿ 34,600', note: '3 งาน' }, blocks: [{ kind: 'items', items: [{ id: 'u-0', name: 'งานค้างจริง', client: 'ลูกค้าจริง', amount: '฿ 34,600' }] }], alt: 'รอรับเงิน 3 งาน' },
    month: { category: 'report', title: 'สรุปเดือนนี้', blocks: [], alt: 'สรุปเดือนนี้' },
    wip: { category: 'working', title: 'กำลังดำเนินงาน', blocks: [], alt: 'กำลังดำเนินงาน' },
  },
  lineLinked: true, reminderOn: true,
};

test('notifications thread: this account\'s own reminder, real ได้รับแล้ว, quick replies and the typed partial amount', async ({ page }) => {
  const mock = await open(page, { inbox: REAL_INBOX });
  const row = page.locator('.asx-side .asx-side-item.is-line').first();
  await row.click();
  const card = page.locator('.asx-thread').getByText('ออกแบบโลโก้จริง').first();
  await expect(card).toBeVisible();
  await expect(page.locator('.asx-sample-banner')).toHaveCount(0);
  await expect(page.locator('.asx-thread').getByText('ตัวอย่าง', { exact: true })).toHaveCount(0);
  const readsBefore = mock.dataReads();
  await page.getByRole('button', { name: 'ได้รับแล้ว' }).click();
  await expect(page.locator('.asx-thread').getByText('บันทึกรับเงินแล้ว')).toBeVisible();
  expect(mock.posts.filter(post => post.body.action === 'line-due').map(post => post.body)).toEqual([{ action: 'line-due', kind: 'paid', id: 'job-late', shown: 'ได้รับเงินแล้ว · ออกแบบโลโก้จริง' }]);
  await expect.poll(() => mock.dataReads()).toBeGreaterThan(readsBefore);
  // Quick replies answer from this account's data, without asking the AI.
  await page.locator('.asx-quick').getByRole('button', { name: 'รอรับเงิน' }).click();
  await expect(page.locator('.asx-thread').getByText('งานค้างจริง')).toBeVisible();
  expect(mock.posts.some(post => post.body.action === 'message')).toBe(false);
  // ...and the tap is kept in the account, so it is still there after a reload (2026-10-24).
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'line-quick').map(post => post.body)).toEqual([{ action: 'line-quick', kind: 'unpaid', text: 'รอรับเงิน' }]);
  // ได้ไม่ครบ: the code goes in the box, the amount is typed after it.
  await page.getByRole('button', { name: 'ได้ไม่ครบ' }).click();
  await expect(page.locator('#asx-message')).toHaveValue('รับเงินบางส่วน #ABC123 ยอด ');
  await page.locator('#asx-message').pressSequentially('2000');
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-thread').getByText('บันทึกยอดจาก รับเงินบางส่วน #ABC123 ยอด 2000')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('line-thread-real.png') });
});

test('notifications thread: what was tapped before comes back, in time order among the notices', async ({ page }) => {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  await open(page, { inbox: { ...REAL_INBOX, history: [
    { id: 'm-1', role: 'user', text: 'สรุปเดือนนี้', at: at(30) },
    { id: 'm-2', role: 'assistant', text: '', at: at(30), cards: [{ kind: 'line', card: { category: 'report', title: 'สรุปเดือนที่เก็บไว้', blocks: [], alt: 'สรุปเดือนที่เก็บไว้' } }] },
  ] } });
  await page.locator('.asx-side .asx-side-item.is-line').first().click();
  const thread = page.locator('.asx-thread');
  const kept = thread.getByText('สรุปเดือนที่เก็บไว้');
  await expect(kept).toBeVisible();
  await expect(thread.locator('.asx-msg.is-me').getByText('สรุปเดือนนี้', { exact: true })).toBeVisible();
  // September's summary (1 Oct) comes first, the kept tap (30 minutes ago) next, today's reminder last.
  const top = async (text: string) => (await thread.getByText(text).first().boundingBox())!.y;
  expect(await top('กันยายน 2569')).toBeLessThan(await top('สรุปเดือนที่เก็บไว้'));
  expect(await top('สรุปเดือนที่เก็บไว้')).toBeLessThan(await top('ออกแบบโลโก้จริง'));
  expect(await textOverlapIssues(page)).toEqual([]);
  await kept.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('line-thread-kept.png') });
});

// LINE and the app's chat as one room (owner, 2026-12-15): what was said in LINE shows in the LINE room, files by name; the
// room loads again when opened; ล้างประวัติแชต LINE clears what was said (not the notices), with a few seconds to undo.
test('LINE room: what was said in LINE shows here and comes in when opened; clearing it can be undone', async ({ page }) => {
  const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const said = [
    { id: 'm-1', role: 'user', text: 'ค่ากาแฟ 60 บาท', at: at(40) },
    { id: 'm-2', role: 'assistant', text: 'บันทึกรายจ่ายค่ากาแฟ 60 บาทแล้วครับ', at: at(40) },
    { id: 'm-3', role: 'user', text: '', at: at(20), attachment: { name: 'ใบ50ทวิ-ตัวอย่าง.pdf', kind: 'pdf' } },
    { id: 'm-4', role: 'assistant', text: '', at: at(20), cards: [{ kind: 'line', card: { category: 'working', title: 'เก็บใบ 50 ทวิ ไว้กับงานแล้ว', blocks: [], alt: 'เก็บใบ 50 ทวิ ไว้กับงานแล้ว' } }] },
  ];
  let reads = 0;
  const mock = await open(page, { routes: async target => {
    await target.route('**/api/assistant?view=line', route => { reads += 1; return route.fulfill({ json: { ...REAL_INBOX, history: reads === 1 ? said.slice(0, 2) : said } }); });
  } });
  await expect.poll(() => reads).toBe(1);
  const room = page.locator('.asx-side .asx-side-item.is-line').first();
  await expect(room).toContainText('LINE');
  await room.click();
  // Opening the room reads it again: the file sent in LINE since the page opened is there, by name.
  await expect.poll(() => reads).toBe(2);
  const thread = page.locator('.asx-thread');
  await expect(thread.getByText('ใบ50ทวิ-ตัวอย่าง.pdf')).toBeVisible();
  await expect(thread.getByText('เก็บใบ 50 ทวิ ไว้กับงานแล้ว').first()).toBeVisible();
  await expect(thread.locator('.asx-msg.is-me').getByText('ค่ากาแฟ 60 บาท', { exact: true })).toBeVisible();
  await expect(thread.getByText('ออกแบบโลโก้จริง').first()).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('line-room.png') });

  const clear = async () => {
    await page.getByRole('button', { name: 'จัดการแชต' }).click();
    await page.getByRole('menuitem', { name: 'ล้างประวัติแชต LINE' }).click();
  };
  await clear();
  await expect(thread.getByText('ค่ากาแฟ 60 บาท', { exact: true })).toHaveCount(0);
  await expect(thread.getByText('ออกแบบโลโก้จริง').first()).toBeVisible(); // the notices, built from the account's data, stay
  await expect(page.getByRole('status').getByText('ล้างประวัติแชต LINE แล้ว')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('line-room-cleared.png') });
  await page.getByRole('button', { name: 'เลิกทำ' }).click();
  await expect(thread.locator('.asx-msg.is-me').getByText('ค่ากาแฟ 60 บาท', { exact: true })).toBeVisible();
  expect(mock.posts.filter(post => post.body.action === 'line-clear')).toEqual([]);
  await clear();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'line-clear').length, { timeout: 9000 }).toBe(1);
  expect(mock.posts.find(post => post.body.action === 'line-clear').body).toEqual({ action: 'line-clear' });
  await expect(thread.getByText('ค่ากาแฟ 60 บาท', { exact: true })).toHaveCount(0);
  // Another chat has no such item.
  await page.getByRole('button', { name: 'จัดการแชต' }).click();
  await page.getByRole('menuitem', { name: 'แชตใหม่' }).click();
  await page.getByRole('button', { name: 'จัดการแชต' }).click();
  await expect(page.getByRole('menuitem', { name: 'ล้างประวัติแชต LINE' })).toHaveCount(0);
});

// Owner, 2026-10-24: answer เลขา's questions with a tap, and change a card's amount before confirming, without typing.
const ASKED = { kind: 'questions', id: 'ask_1', questions: [
  { id: 'q1', text: 'ลูกค้าคือใคร', options: ['ร้านกาแฟตัวอย่าง'], allowText: true, placeholder: 'พิมพ์ชื่อลูกค้า' },
  { id: 'q2', text: 'ส่งงานแล้วหรือยัง', options: ['ส่งแล้ววันนี้', 'ยังไม่ส่ง'], allowText: false },
  { id: 'q3', text: 'หัก ณ ที่จ่ายไหม', options: ['ไม่หัก', '1%', '3%'], allowText: false },
] };
// Owner, 2026-10-25: a quotation asks when the client pays ("ชำระวันไหน" on a calendar, "มีเครดิตเทอมไหม" with every credit
// term the app offers) and the client's details as a small form; the issuer's only when none are saved.
const QUOTE_ASKED = { kind: 'questions', id: 'ask_2', questions: [
  { id: 'q1', text: 'ลูกค้าจะชำระเงินเมื่อไหร่', kind: 'payment', options: [], allowText: false, terms: [0, 30, 45, 60, 90] },
  { id: 'q2', text: 'ข้อมูลลูกค้าสำหรับใบเสนอราคา', kind: 'party', role: 'client', options: [], allowText: false, prefill: { name: 'ปล่อยจอย' } },
  { id: 'q3', text: 'ข้อมูลผู้ออกเอกสารของคุณ (บันทึกไว้ใช้ครั้งต่อไป)', kind: 'party', role: 'issuer', options: [], allowText: false },
] };
const EDITABLE = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มงานใหม่ 1 งาน', changes: [{ label: 'งาน', value: 'แปลเอกสาร' }, { label: 'มูลค่า', value: '฿4,000' }],
  edit: [{ field: 'name', label: 'ชื่องาน', type: 'text', value: 'แปลเอกสาร' }, { field: 'value', label: 'มูลค่า (บาท)', type: 'money', value: '4000' },
    { field: 'wht_rate', label: 'หัก ณ ที่จ่าย (%)', type: 'choice', value: '0', options: ['0', '1', '3'] }] };
const REVISED = 'p_22222222-2222-4222-8222-222222222222';

for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: questions are answered by tapping, and a card is edited before confirming`, async ({ page }) => {
  let messages = 0;
  const mock = await open(page, { width, height, reply: body => {
    if (body.action === 'message') {
      messages += 1;
      return { status: 200, json: messages === 1
        ? { text: 'ขอข้อมูลเพิ่ม 3 ข้อครับ', route: 'action', tokens: 3, tokensLeft: 990, trialLeft: null, cards: [ASKED] }
        : { text: 'เตรียมการ์ดให้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 986, trialLeft: null, cards: [EDITABLE] } };
    }
    if (body.action === 'revise') return { status: 200, json: { card: { ...EDITABLE, id: REVISED, changes: [{ label: 'งาน', value: 'แปลเอกสาร' }, { label: 'มูลค่า', value: '฿4,500' }], edit: EDITABLE.edit.map(field => (field.field === 'value' ? { ...field, value: '4500' } : field)) } } };
    if (body.action === 'confirm') return { status: 200, json: { status: 'applied', kind: 'add_job', jobId: 'job-new' } };
    return { status: 200, json: { cancelled: true } };
  } });
  await page.locator('#asx-message').fill('เพิ่มงานแปลเอกสาร 4000');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-questions');
  await expect(card).toBeVisible();
  const sendAnswers = card.getByRole('button', { name: 'ส่งคำตอบ' });
  await expect(sendAnswers).toBeDisabled();
  await card.getByRole('radio', { name: 'ร้านกาแฟตัวอย่าง' }).click();
  await card.getByRole('radio', { name: 'ส่งแล้ววันนี้' }).click();
  await card.getByRole('radio', { name: '3%' }).click();
  await expect(card.getByRole('radio', { name: '3%' })).toHaveAttribute('aria-checked', 'true');
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`${label}-questions.png`) });
  await sendAnswers.click();
  await expect(card.getByRole('button', { name: 'ส่งคำตอบแล้ว' })).toBeDisabled();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  const answers = mock.posts.filter(post => post.body.action === 'message')[1].body;
  expect(answers.text).toBe('ลูกค้าคือใคร: ร้านกาแฟตัวอย่าง\nส่งงานแล้วหรือยัง: ส่งแล้ววันนี้\nหัก ณ ที่จ่ายไหม: 3%');
  expect(answers.history.at(-1).text).toContain('- ส่งงานแล้วหรือยัง');

  const confirm = page.locator('.asx-rcard.is-confirm');
  await confirm.getByRole('button', { name: 'แก้ไข' }).click();
  const amount = confirm.getByRole('textbox', { name: 'มูลค่า (บาท)' });
  await expect(amount).toHaveValue('4000');
  await amount.fill('4500');
  await page.waitForTimeout(500);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`${label}-edit.png`) });
  await confirm.getByRole('button', { name: 'ตรวจสอบข้อมูล' }).click();
  await expect(confirm).toContainText('฿4,500');
  const revise = mock.posts.find(post => post.body.action === 'revise').body;
  expect(revise).toEqual({ action: 'revise', proposalId: PROPOSAL, edits: { value: '4500' } });
  expect(mock.posts.filter(post => post.body.action === 'confirm')).toEqual([]);
  await confirm.getByRole('button', { name: 'บันทึกงาน' }).click();
  await expect.poll(() => mock.posts.find(post => post.body.action === 'confirm')?.body.proposalId).toBe(REVISED);
  await expect(confirm).toContainText('บันทึกแล้ว');
});

// Owner, 2026-10-24: chats are kept in the account, so they are there after reloading and on another device.
// Owner, 2026-10-25: "ทำให้มันมีปุ่มแก้ไข" on a quotation card, as on a job card.
const QUOTE = { kind: 'confirm', id: PROPOSAL, title: 'สร้างใบเสนอราคา QT-2569-TEST0001', changes: [
  { label: 'เอกสาร', value: 'ใบเสนอราคา QT-2569-TEST0001' }, { label: 'ผู้ออก / ลูกค้า', value: 'ผู้ออกตัวอย่าง → ลูกค้าตัวอย่าง' },
  { label: 'รายการ 1', value: 'ออกแบบโลโก้งาน · 1 หน่วย × ฿3,000.00' }, { label: 'ยอดชำระสุทธิ', value: '฿3,000.00' }],
  edit: [{ field: 'issuer_name', label: 'ผู้ออกเอกสาร', type: 'text', value: 'ผู้ออกตัวอย่าง' },
    { field: 'issuer_address', label: 'ที่อยู่ผู้ออกเอกสาร', type: 'text', value: '99 กรุงเทพฯ' },
    { field: 'client_name', label: 'ลูกค้า', type: 'text', value: 'ลูกค้าตัวอย่าง' },
    { field: 'item_1_description', label: 'รายการ', type: 'text', value: 'ออกแบบโลโก้งาน' }, { field: 'item_1_quantity', label: 'จำนวน', type: 'money', value: '1' },
    { field: 'item_1_price', label: 'ราคาต่อหน่วย (บาท)', type: 'money', value: '3000' },
    { field: 'vat_rate', label: 'VAT (%)', type: 'choice', value: '0', options: ['0', '7'] }, { field: 'wht_rate', label: 'หัก ณ ที่จ่าย (%)', type: 'choice', value: '0', options: ['0', '1', '2', '3', '5'] },
    { field: 'created_date', label: 'วันที่เอกสาร', type: 'date', value: '2026-10-25' }] };
for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: a quotation card is edited before confirming`, async ({ page }) => {
  const mock = await open(page, { width, height, reply: body => {
    if (body.action === 'message') return { status: 200, json: { text: 'เตรียมการ์ดใบเสนอราคาให้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null, cards: [QUOTE] } };
    if (body.action === 'revise') return { status: 200, json: { card: { ...QUOTE, id: REVISED, changes: QUOTE.changes.map(change => change.label === 'รายการ 1' ? { ...change, value: 'ออกแบบโลโก้งาน · 1 หน่วย × ฿3,500.00' } : change.label === 'ยอดชำระสุทธิ' ? { ...change, value: '฿3,500.00' } : change),
      edit: QUOTE.edit.map(field => (field.field === 'item_1_price' ? { ...field, value: '3500' } : field)) } } };
    if (body.action === 'confirm') return { status: 200, json: { status: 'applied', kind: 'create_quotation', documentId: 'quote-new' } };
    return { status: 200, json: { cancelled: true } };
  } });
  await page.locator('#asx-message').fill('ทำใบเสนอราคาออกแบบโลโก้ 3000 ให้ลูกค้าตัวอย่าง');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card.getByRole('button', { name: 'แก้ไขข้อมูลผู้ออกเอกสาร' })).toContainText('ผู้ออกตัวอย่าง');
  await expect(card.getByRole('button', { name: 'แก้ไขข้อมูลลูกค้า' })).toContainText('ลูกค้าตัวอย่าง');
  await card.getByRole('button', { name: 'แก้ไข', exact: true }).click();
  await expect(card.getByRole('tab')).toHaveText(['ผู้ออก', 'ลูกค้า', 'รายการ', 'ภาษี']);
  await expect(card.getByRole('tab', { name: 'ผู้ออก', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(card.getByRole('textbox', { name: 'ชื่อ / บริษัท', exact: true })).toHaveValue('ผู้ออกตัวอย่าง');
  await expect(card.getByRole('textbox', { name: 'ที่อยู่', exact: true })).toHaveValue('99 กรุงเทพฯ');
  await card.getByRole('tab', { name: 'ลูกค้า', exact: true }).click();
  await expect(card.getByRole('tabpanel', { name: 'ลูกค้า', exact: true })).toBeVisible();
  await expect(card.getByRole('textbox', { name: 'ชื่อ / บริษัท', exact: true })).toHaveValue('ลูกค้าตัวอย่าง');
  await card.getByRole('tab', { name: 'รายการ', exact: true }).click();
  for (const name of ['รายการ', 'จำนวน', 'ราคาต่อหน่วย (บาท)']) await expect(card.getByRole('textbox', { name, exact: true })).toBeVisible();
  await card.getByRole('textbox', { name: 'ราคาต่อหน่วย (บาท)', exact: true }).fill('3500');
  await card.getByRole('tab', { name: 'ภาษี', exact: true }).click();
  await expect(card.getByRole('combobox', { name: 'VAT (%)' })).toHaveValue('0');
  await expect(card.getByRole('combobox', { name: 'VAT (%)' }).locator('option:checked')).toHaveText('ไม่มี VAT');
  await expect(card.getByRole('combobox', { name: 'หัก ณ ที่จ่าย (%)' }).locator('option:checked')).toHaveText('ไม่หัก');
  await card.getByRole('tab', { name: 'รายการ', exact: true }).click();
  await expect(card.getByRole('textbox', { name: 'ราคาต่อหน่วย (บาท)', exact: true })).toHaveValue('3500');
  // Switching editor groups preserves the draft; review does not commit the document.
  await card.getByRole('button', { name: 'ตรวจสอบข้อมูล' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath(`${label}-quote-edit.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
  await card.getByRole('button', { name: 'ตรวจสอบข้อมูล' }).click();
  await expect(card.locator('.asx-card-amount')).toHaveText('฿3,500.00');
  const revise = mock.posts.find(post => post.body.action === 'revise').body;
  expect(revise).toEqual({ action: 'revise', proposalId: PROPOSAL, edits: { item_1_price: '3500' } });
  expect(mock.posts.filter(post => post.body.action === 'confirm')).toEqual([]);
  expect(await textOverlapIssues(page)).toEqual([]);
  await card.getByRole('button', { name: 'สร้างใบเสนอราคา', exact: true }).click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'confirm').map(post => post.body)).toEqual([{ action: 'confirm', proposalId: REVISED }]);
  await expect(card).toContainText('บันทึกแล้ว');
});

// Owner, 2026-12-09: "ส่งเป็นลิงก์ให้กับ user เลย ... ลูกค้าไม่ต้องเข้าไปบันทึกเอง" — a confirmed document shows its client link.
const CLIENT_URL = 'https://krarok.com/q/aB3kQ9xLm2Tp';
for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: a confirmed quotation shows its link for the client, to copy`, async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, { width, height, reply: body => {
    if (body.action === 'message') return { status: 200, json: { text: 'เตรียมการ์ดใบเสนอราคาให้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null, cards: [QUOTE] } };
    if (body.action === 'confirm') return { status: 200, json: { status: 'applied', kind: 'add_document', documentId: 'quote-new',
      clientLink: { url: CLIENT_URL, intro: 'ลิงก์ให้ลูกค้าเซ็นใบเสนอราคา QT-2569-TEST0001 ส่งต่อได้เลยครับ', kind: 'sign' } } };
    return { status: 200, json: { cancelled: true } };
  } });
  await page.locator('#asx-message').fill('ทำใบเสนอราคาออกแบบโลโก้ 3000 ให้ลูกค้าตัวอย่าง');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card.getByTestId('client-link')).toHaveCount(0);
  await card.getByRole('button', { name: 'สร้างใบเสนอราคา', exact: true }).click();
  const link = card.getByTestId('client-link');
  await expect(link).toContainText('ลิงก์ให้ลูกค้าเซ็นยืนยัน');
  await expect(link).toContainText('ส่งลิงก์นี้ให้ลูกค้าได้เลย');
  await expect(link.getByRole('button')).toHaveCount(1); // copy only, no share
  await expect(link.getByRole('link', { name: 'krarok.com/q/aB3kQ9xLm2Tp' })).toHaveAttribute('href', CLIENT_URL);
  await link.getByRole('button', { name: 'คัดลอกลิงก์' }).click();
  await expect(link.getByRole('button', { name: 'คัดลอกแล้ว' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CLIENT_URL);
  await link.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`${label}-client-link.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ ไอ้ส่งลิงก์ไว้เสนอราคามา" — a saved quotation's link on request: the document, then its link.
const LINK_CARD = { kind: 'client_link', url: CLIENT_URL, intro: 'ลิงก์ให้ลูกค้าเซ็นใบเสนอราคา QT-2569-007 ส่งต่อได้เลยครับ', linkKind: 'sign',
  docType: 'ใบเสนอราคา', number: 'QT-2569-007', client: 'บริษัท ตัวอย่างโปรดักชัน จำกัด', amount: '฿10,000', path: '/invoice?type=quotation&document=quote-7' };
for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: a saved quotation asked for by its link shows the document and the link to copy`, async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, { width, height, reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'ลิงก์ของใบเสนอราคา QT-2569-007 ครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null, cards: [LINK_CARD, { ...LINK_CARD, url: 'https://evil.example/q/aB3kQ9xLm2Tp/x' }] } }
    : { status: 200, json: { cancelled: true } } });
  await page.locator('#asx-message').fill('ลิงก์ใบเสนอราคา');
  await page.locator('.asx-send').click();
  const documents = page.locator('.asx-rcard.is-document');
  await expect(documents).toHaveCount(1); // the card with an address that is not the app's /q/ page is not shown
  await expect(documents.first()).toContainText('QT-2569-007');
  await expect(documents.first()).toContainText('บริษัท ตัวอย่างโปรดักชัน จำกัด');
  const link = page.getByTestId('client-link');
  await expect(link).toHaveCount(1);
  await expect(link).toContainText('ลิงก์ให้ลูกค้าเซ็นยืนยัน');
  await expect(link.getByRole('link', { name: 'krarok.com/q/aB3kQ9xLm2Tp' })).toHaveAttribute('href', CLIENT_URL);
  await link.getByRole('button', { name: 'คัดลอกลิงก์' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CLIENT_URL);
  await link.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`${label}-saved-document-link.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-12-10: "ถ้ากูถามก็คือมึงต้องบอกว่าโอเคใบเสนอราคานี้เซ็นแล้ว" — the document card says the client signed, with who and when.
const SIGNED_CARD = { kind: 'document', docType: 'ใบเสนอราคา', number: 'QT-2569-0001', client: 'บริษัท ตัวอย่างโปรดักชัน', amount: '฿9,000',
  path: '/invoice?type=quotation&document=q1', status: 'ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28' };
for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: a signed quotation's card says the client signed`, async ({ page }) => {
  await open(page, { width, height, reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'ใบเสนอราคา QT-2569-0001 ลูกค้าเซ็นยืนยันแล้วครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null, cards: [SIGNED_CARD] } }
    : { status: 200, json: { cancelled: true } } });
  await page.locator('#asx-message').fill('ลูกค้าเซ็นยัง');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-document');
  await expect(card).toContainText('สถานะ');
  await expect(card).toContainText('ลูกค้าเซ็นยืนยันแล้ว โดย คุณผู้เซ็นตัวอย่าง เมื่อ 10 ธ.ค. 69 12:28');
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath(`${label}-signed-status.png`) });
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-10-25: money over several months is a chart card from the server's figures, never ASCII bars or a table.
const CHART = { kind: 'money_chart', title: 'รายรับ–รายจ่าย', period: 'ก.ย.–ต.ค. 2569', omitted: 0,
  months: [{ month: '2026-09', label: 'ก.ย. 2569', income: 11640, expense: 1500.25, net: 10139.75, partial: false },
    { month: '2026-10', label: 'ต.ค. 2569', income: 6000.1, expense: 299.99, net: 5700.11, partial: true }],
  totals: { income: 17640.1, expense: 1800.24, net: 15839.86 } };
for (const [label, width, height, dark] of [['computer', 1440, 900, false], ['computer-dark', 1440, 900, true], ['phone', 390, 844, false]] as const) test(`${label}: two months of money are a chart card`, async ({ page }) => {
  await open(page, { width, height, reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'สองเดือนที่ผ่านมารายรับรวม ฿17,640.10 ครับ ต.ค. ยังไม่จบเดือน', route: 'chat', tokens: 3, tokensLeft: 990, trialLeft: null, cards: [CHART] } }
    : { status: 200, json: {} } });
  if (dark) await page.evaluate(() => document.documentElement.classList.add('dark'));
  await page.locator('#asx-message').fill('2 เดือนที่ผ่านมารายได้เป็นไงบ้าง');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-chart');
  await expect(card).toBeVisible();
  // Design A (owner, 2026-10-27): the money left over the period large, paired bars a month, a legend with the totals.
  await expect(card.locator('.asx-rcard-head b')).toHaveText('สรุป 2 เดือน');
  await expect(card.locator('.asx-card-chip')).toHaveText('ก.ย. 2569 – ต.ค. 2569');
  await expect(card.locator('.asx-card-preview .asx-card-eyebrow')).toHaveText('คงเหลือรวม');
  await expect(card.locator('.asx-card-amount')).toHaveText('฿15,839.86');
  await expect(card.locator('.asx-chart-legend .is-income')).toHaveText('รายรับ ฿17,640.10');
  await expect(card.locator('.asx-chart-legend .is-expense')).toHaveText('รายจ่าย ฿1,800.24');
  await expect(card.locator('.asx-bars-label')).toHaveCount(2);
  await expect(card.locator('.asx-bar-income')).toHaveCount(2);
  await expect(card.locator('.asx-bar-expense')).toHaveCount(2);
  await expect(card.locator('.asx-bars-month.is-partial')).toHaveCount(1); // October is still running
  // The latest month by default; hovering another shows its figures and lights its pair.
  await expect(card.locator('.asx-chart-readout')).toHaveText('ต.ค. 2569 (ถึงวันนี้) · รายรับ ฿6,000.10 · รายจ่าย ฿299.99 · คงเหลือ ฿5,700.11');
  await card.locator('.asx-bars-label').first().hover();
  await expect(card.locator('.asx-chart-readout')).toHaveText('ก.ย. 2569 · รายรับ ฿11,640.00 · รายจ่าย ฿1,500.25 · คงเหลือ ฿10,139.75');
  await expect(card.locator('.asx-bars-month').first()).toHaveClass(/is-shown/);
  const heights = await card.locator('.asx-bar-income, .asx-bar-expense').evaluateAll(bars => bars.map(bar => Math.round(bar.getBoundingClientRect().height)));
  expect(heights[0]).toBeGreaterThan(heights[2]); // September's income is the tallest bar
  expect(heights[0]).toBeGreaterThan(heights[1]);
  await expect(card.locator('.asx-chart-note')).toContainText('เดือนนี้ยังไม่จบ');
  await card.getByText('ดูเป็นตาราง').click();
  await expect(card.locator('table tbody tr')).toHaveCount(2);
  await expect(card.locator('table tbody tr').nth(1)).toContainText('฿5,700.11');
  await expect(page.locator('.asx-thread')).not.toContainText('█');
  await page.waitForTimeout(800);
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${label}-money-chart.png`) });
});

// Owner, 2026-10-27 (design A): the month card shows the money left, the change from last month, the part of the
// income spent and income and expenses side by side.
test('the month card: money left, the change from last month, the income spent, income and expenses', async ({ page }) => {
  await open(page, { reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'เดือนนี้เหลือเงิน ฿9,650 ครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null,
      cards: [{ kind: 'summary', period: 'ตุลาคม 2569', income: '฿11,640', expense: '฿1,990', balance: '฿9,650', previous: { change: '+฿2,100', direction: 'up' }, spentShare: 0.171 }] } }
    : { status: 200, json: {} } });
  await page.locator('#asx-message').fill('เดือนนี้เหลือเงินเท่าไหร่');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-summary');
  await expect(card.locator('.asx-card-chip')).toHaveText('ตุลาคม 2569');
  await expect(card.locator('.asx-card-amount')).toHaveText('฿9,650');
  await expect(card.locator('.asx-sum-delta.is-up')).toHaveText('+฿2,100 จากเดือนก่อน');
  await expect(card.locator('.asx-sum-bar')).toHaveAttribute('aria-label', 'รายจ่าย 17% ของรายรับ · เหลือ 83%');
  expect(await card.locator('.asx-sum-bar i').evaluate(el => Math.round(parseFloat(getComputedStyle(el).width) / el.parentElement!.getBoundingClientRect().width * 100))).toBe(17);
  await expect(card.locator('.asx-sum-figure')).toHaveText(['฿11,640', '฿1,990']);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('a period with no money shows the empty state, not empty bars', async ({ page }) => {
  await open(page, { reply: body => body.action === 'message'
    ? { status: 200, json: { text: 'ช่วงนี้ยังไม่มีรายการครับ', route: 'chat', tokens: 2, tokensLeft: 990, trialLeft: null,
      cards: [{ ...CHART, months: CHART.months.map(month => ({ ...month, income: 0, expense: 0, net: 0 })), totals: { income: 0, expense: 0, net: 0 } }] } }
    : { status: 200, json: {} } });
  await page.locator('#asx-message').fill('รายได้ปีที่แล้ว');
  await page.locator('.asx-send').click();
  const card = page.locator('.asx-rcard.is-chart');
  await expect(card.locator('.asx-chart-empty')).toHaveText('ยังไม่มีรายรับหรือรายจ่ายในช่วงนี้');
  await expect(card.locator('.asx-bars-label')).toHaveCount(0);
  await expect(card.locator('.asx-chart-table')).toHaveCount(0);
  await expect(card.locator('.asx-card-amount')).toHaveText('฿0');
});

// Owner, 2026-10-25 ("อยากให้กดแก้ไขได้" on an expense card in the floating panel): the panel on every page edits a card
// and answers questions by tapping, as the full chat does; the category is picked from the app's list.
const EXPENSE = { kind: 'confirm', id: PROPOSAL, title: 'เพิ่มรายจ่าย', changes: [{ label: 'รายการ', value: 'ร้านสมาน' }, { label: 'จำนวนเงิน', value: '฿60' },
  { label: 'หมวดหมู่', value: 'อาหาร/รับรองลูกค้า' }, { label: 'วันที่', value: '2026-10-25' }],
  edit: [{ field: 'name', label: 'รายการ', type: 'text', value: 'ร้านสมาน' }, { field: 'amount', label: 'จำนวนเงิน (บาท)', type: 'money', value: '60' },
    { field: 'category', label: 'หมวดหมู่', type: 'choice', value: 'อาหาร/รับรองลูกค้า', options: ['ค่าอุปกรณ์/ซอฟต์แวร์', 'ค่าโฆษณา/ยิงแอด', 'ค่าเดินทาง/น้ำมัน', 'อาหาร/รับรองลูกค้า', 'จ้างงานต่อ (Outsource)', 'ภาษี/ธรรมเนียม', 'ค่าบริการ/สาธารณูปโภค', 'อื่นๆ'] },
    { field: 'date', label: 'วันที่', type: 'date', value: '2026-10-25' }] };
test('floating panel: questions are answered by tapping and an expense card is edited, the category from a list', async ({ page }) => {
  let messages = 0;
  const mock = await open(page, { path: '/dashboard', reply: body => {
    if (body.action === 'message') {
      messages += 1;
      return { status: 200, json: messages === 1
        ? { text: 'ขอข้อมูลเพิ่ม 1 ข้อครับ', route: 'action', tokens: 2, tokensLeft: 990, trialLeft: null, cards: [{ kind: 'questions', id: 'ask_1', questions: [{ id: 'q1', text: 'จ่ายเท่าไหร่', options: ['60', '120'], allowText: true }] }] }
        : { text: 'เตรียมการ์ดบันทึกรายจ่ายให้แล้วครับ', route: 'action', tokens: 3, tokensLeft: 987, trialLeft: null, cards: [EXPENSE] } };
    }
    if (body.action === 'revise') return { status: 200, json: { card: { ...EXPENSE, id: REVISED, changes: EXPENSE.changes.map(change => change.label === 'หมวดหมู่' ? { ...change, value: 'ค่าอุปกรณ์/ซอฟต์แวร์' } : change),
      edit: EXPENSE.edit.map(field => (field.field === 'category' ? { ...field, value: 'ค่าอุปกรณ์/ซอฟต์แวร์' } : field)) } } };
    if (body.action === 'confirm') return { status: 200, json: { status: 'applied', kind: 'add_expense', expenseId: 'expense-new' } };
    return { status: 200, json: { cancelled: true } };
  } });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้าภาพรวม' }).click();
  const chat = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).fill('จ่ายร้านสมาน');
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).press('Enter');
  const questions = chat.locator('.asx-rcard.is-questions');
  await questions.getByRole('radio', { name: '60' }).click();
  await questions.getByRole('button', { name: 'ส่งคำตอบ' }).click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  expect(mock.posts.filter(post => post.body.action === 'message')[1].body.text).toBe('จ่ายเท่าไหร่: 60');
  const card = chat.locator('.asx-rcard.is-confirm');
  await card.getByRole('button', { name: 'แก้ไข' }).click();
  const category = card.getByRole('combobox', { name: 'หมวดหมู่' });
  await expect(category).toHaveValue('อาหาร/รับรองลูกค้า');
  await expect(category.locator('option')).toHaveCount(8);
  await expect(category.locator('option').first()).toHaveText('ค่าอุปกรณ์/ซอฟต์แวร์');
  await category.selectOption('ค่าอุปกรณ์/ซอฟต์แวร์');
  await card.getByRole('button', { name: 'ตรวจสอบข้อมูล' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('buddy-expense-edit.png') });
  await card.getByRole('button', { name: 'ตรวจสอบข้อมูล' }).click();
  await expect(card).toContainText('ค่าอุปกรณ์/ซอฟต์แวร์');
  expect(mock.posts.find(post => post.body.action === 'revise').body).toEqual({ action: 'revise', proposalId: PROPOSAL, edits: { category: 'ค่าอุปกรณ์/ซอฟต์แวร์' } });
  expect(mock.posts.filter(post => post.body.action === 'confirm')).toEqual([]);
  await card.getByRole('button', { name: 'ยืนยัน', exact: true }).click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'confirm').map(post => post.body)).toEqual([{ action: 'confirm', proposalId: REVISED }]);
  await expect(card).toContainText('บันทึกแล้ว');
});

test('stored chats: the list comes from the account, a chat opens with its messages and card states, new messages are kept in it', async ({ page }) => {
  const STORED = 'c_44444444-4444-4444-8444-444444444444';
  const reads: string[] = [];
  const routes = async (target: Page) => {
  await target.route('**/api/assistant?view=conversations', route => { reads.push('list'); return route.fulfill({ json: { conversations: [
    { id: STORED, title: 'ค่าเรียนขับรถ 3 งวด', pinned: false, archived: false, createdAt: '2026-09-20T03:00:00.000Z', updatedAt: '2026-09-20T03:05:00.000Z' }] } }); });
  await target.route('**/api/assistant?view=conversation&id=*', route => { reads.push(new URL(route.request().url()).searchParams.get('id')!); return route.fulfill({ json: { messages: [
    { id: 'm-1', role: 'user', text: 'บันทึกงานค่าเรียนขับรถ 500,000 แบ่ง 3 งวด', at: '2026-10-20T03:00:00.000Z' },
    { id: 'm-2', role: 'assistant', text: 'เตรียมการ์ดให้แล้วครับ', at: '2026-10-20T03:00:05.000Z',
      cards: [{ kind: 'confirm', id: PROPOSAL, title: 'เพิ่มงานใหม่ 1 งาน', changes: [{ label: 'งาน', value: 'ค่าเรียนขับรถ' }], status: 'applied' }] },
  ] } }); });
  };
  const mock = await open(page, { routes });
  const chat = page.locator('.asx');
  const row = chat.getByRole('button', { name: /ค่าเรียนขับรถ 3 งวด/ }).first();
  await expect(row).toBeVisible();
  await expect(chat.locator('.asx-side')).toContainText('ก่อนหน้านี้');
  await expect(chat.locator('.asx-side-note')).toHaveText('ประวัติแชตเก็บไว้ในบัญชีของคุณ');
  await row.click();
  await expect(chat.locator('.asx-msg.is-me .asx-bubble').first()).toHaveText('บันทึกงานค่าเรียนขับรถ 500,000 แบ่ง 3 งวด');
  await expect(chat.locator('.asx-rcard.is-confirm')).toContainText('บันทึกแล้ว');
  expect(reads).toEqual(['list', STORED]);
  await page.locator('#asx-message').fill('งวดที่ 2 โอนมาแล้ว');
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const sent = mock.posts.find(post => post.body.action === 'message').body;
  expect(sent.conversationId).toBe(STORED);
  expect(sent.history.map((turn: any) => turn.text)).toEqual(['บันทึกงานค่าเรียนขับรถ 500,000 แบ่ง 3 งวด', 'เตรียมการ์ดให้แล้วครับ']);
  expect(await textOverlapIssues(page)).toEqual([]);
});

test('a new chat gets an id the account keeps it under', async ({ page }) => {
  const mock = await open(page);
  await page.locator('#asx-message').fill('สวัสดีครับ');
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  expect(mock.posts.find(post => post.body.action === 'message').body.conversationId).toMatch(/^c_[0-9a-f-]{36}$/);
});

for (const [label, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${label}: a quotation asks when the client pays with a calendar and the credit terms, and the client's details`, async ({ page }) => {
  const mock = await open(page, { width, height, reply: body => (body.action === 'message'
    ? { status: 200, json: { text: 'รบกวนตอบคำถามด้านล่างเพื่อให้ผมทำต่อได้ครับ', route: 'action', tokens: 3, tokensLeft: 990, trialLeft: null, cards: [QUOTE_ASKED] } }
    : { status: 200, json: { cancelled: true } }) });
  await page.locator('#asx-message').fill('ช่วยบันทึกงาน ตัดต่อ 3000 บาท ลูกค้าชื่อปล่อยจอยนะ ทำใบเสนอราคาให้หน่อย');
  await page.locator('.asx-send').click();
  // The mock answers every message with the same questions; the first card is the one answered here.
  const card = page.locator('.asx-rcard.is-questions').first();
  await expect(card).toBeVisible();
  const send = card.getByRole('button', { name: 'ส่งคำตอบ' });
  // Direction A (owner, 2026-10-27): the credit term is one segmented control, ไม่มี or the app's days.
  const payment = card.locator('fieldset.is-payment');
  await expect(payment.getByText('ชำระวันไหน', { exact: true })).toBeVisible();
  const terms = payment.getByRole('radiogroup', { name: 'เครดิตเทอม' }).getByRole('radio');
  await expect(terms).toHaveText(['ไม่มี', '30', '45', '60', '90']);
  await payment.getByRole('radio', { name: '30 วัน' }).click();
  await payment.locator('input[type="date"]').fill('2026-11-15');
  // The client's form starts with the name already known; the issuer's is empty and needs a name.
  const client = card.locator('fieldset.is-party').first();
  await expect(client.getByRole('textbox', { name: 'ชื่อ', exact: true })).toHaveValue('ปล่อยจอย');
  await client.getByRole('textbox', { name: /ที่อยู่/ }).fill('99 ถนนสุขุมวิท กรุงเทพฯ');
  await expect(send).toBeDisabled();
  const issuer = card.locator('fieldset.is-party').nth(1);
  await issuer.getByRole('textbox', { name: 'ชื่อ', exact: true }).fill('สตูดิโอตัวอย่าง');
  await issuer.getByRole('textbox', { name: /เลขประจำตัวผู้เสียภาษี/ }).fill('1234567890123');
  await expect(send).toBeEnabled();
  expect(await textOverlapIssues(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath(`${label}-quote-questions.png`), fullPage: true });
  if (process.env.SHOT_DIR) { // the whole card for review, in a window tall enough to hold it
    await page.setViewportSize({ width, height: 2200 });
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: `${process.env.SHOT_DIR}/${label}-quote-card.png` });
    await page.setViewportSize({ width, height });
  }
  await send.click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  const answers = mock.posts.filter(post => post.body.action === 'message')[1].body;
  expect(answers.text).toBe([
    'ชำระวันไหน: 15 พ.ย. 2569 (2026-11-15) · เครดิตเทอม: 30 วัน',
    'ข้อมูลลูกค้าสำหรับใบเสนอราคา: ชื่อ ปล่อยจอย; ที่อยู่ 99 ถนนสุขุมวิท กรุงเทพฯ; เลขประจำตัวผู้เสียภาษี ไม่ระบุ; โทรศัพท์ ไม่ระบุ',
    'ข้อมูลผู้ออกเอกสารของคุณ (บันทึกไว้ใช้ครั้งต่อไป): ชื่อ สตูดิโอตัวอย่าง; ที่อยู่ ไม่ระบุ; เลขประจำตัวผู้เสียภาษี 1234567890123; โทรศัพท์ ไม่ระบุ',
  ].join('\n'));
  await expect(card.getByRole('button', { name: 'ส่งคำตอบแล้ว' })).toBeDisabled();
});

// The floating window has the same mic (owner, 2026-10-27: "ปุ่มไมค์อ่ะที่เอาไว้พูดมันอยู่ไหน"): recorded on the device,
// transcribed once on stop, left as a draft in the window to check before sending; while it transcribes the squirrel
// works on its hologram screen.
test('floating window mic: record, stop, one transcription, an editable draft in the window, nothing sent', async ({ page }) => {
  await syntheticMicrophone(page);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const mock = await open(page, { path: '/jobs', transcribe: async () => { await pending; return { text: 'คุณพิมพ์ชนกโอนมา 12,500 บาท', tokens: 1, tokensLeft: 993, trialLeft: null }; } });
  await page.locator('.asx-buddy-btn').click();
  const win = page.locator('.kfw');
  await expect(win).toBeVisible();
  const mic = win.getByRole('button', { name: 'พูดแทนการพิมพ์', exact: true });
  await expect(mic).toBeEnabled();
  await mic.click();
  await expect(win.getByRole('group', { name: 'พูดแทนการพิมพ์' }).getByText('กำลังฟังอยู่', { exact: true })).toBeVisible();
  await expect(win.locator('.asx-voice-time')).toHaveText(/^0:0[1-9] \/ 2:00$/);
  await expect(win.locator('.kfw-perch [data-holo]')).toHaveCount(0);
  await win.getByRole('button', { name: 'หยุดและถอดข้อความ' }).click();
  await expect(win.locator('.kfw-perch [data-holo]')).toHaveCount(1);
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'transcribe').length).toBe(1);
  release();
  await expect(win.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' })).toHaveValue('คุณพิมพ์ชนกโอนมา 12,500 บาท');
  await expect(win.getByText('ถอดเสียงแล้ว ตรวจแก้ก่อนกดส่ง')).toBeVisible();
  await expect(win.locator('.kfw-perch [data-holo]')).toHaveCount(0);
  expect(mock.posts.filter(post => post.body.action === 'message')).toHaveLength(0);
  expect(await microphoneStopped(page)).toBe(true);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-10-27: "อิงชื่อตามชื่อ account ... ถ้าบอกว่าอยากเปลี่ยนชื่อ ให้มันเอาการ์ดมาแล้วให้กรอกชื่อใหม่ มันก็จะเปลี่ยนชื่อ
// account ใหม่". The card is typed or checked and saved by the user, through the same profile API as Settings.
test('name: "เรียกผมว่า…" brings a card to change the account name; saving it changes the name across the app', async ({ page }) => {
  const saved: unknown[] = [];
  let displayName = 'ผู้ใช้ตัวอย่าง';
  await open(page, {
    reply: body => body.action === 'message'
      ? { status: 200, json: { text: 'เปลี่ยนชื่อบัญชีเป็น “บอส” ใช่ไหมครับ ตรวจชื่อแล้วกดบันทึกได้เลย ต่อไปผมจะเรียกตามชื่อบัญชี', route: 'chat', tokens: 0, tokensLeft: 994, trialLeft: null,
        cards: [{ kind: 'rename', current: 'ผู้ใช้ตัวอย่าง', suggested: 'บอส' }] } }
      : { status: 200, json: { cancelled: true } },
    routes: async target => {
      await target.route('**/api/profile', route => {
        if (route.request().method() === 'POST') { const body = route.request().postDataJSON(); saved.push({ body, account: route.request().headers()['x-account-id'] }); displayName = body.displayName; }
        return route.fulfill({ json: { userId: user.id, publicId: 'SQ-1111111111', displayName } });
      });
    },
  });
  await ask(page, 'เรียกผมว่าบอส');
  const card = page.locator('.asx-rcard.is-rename');
  await expect(card).toBeVisible();
  await expect(card.locator('.asx-rcard-head')).toContainText('ชื่อบัญชี');
  await expect(card.locator('.asx-card-state')).toHaveText('รอบันทึก');
  await expect(card.getByRole('textbox', { name: 'ชื่อที่ใช้ในบัญชี' })).toHaveValue('บอส');
  await expect(card).toContainText('ผู้ใช้ตัวอย่าง');
  // Too short is refused on the card before anything is sent.
  await card.getByRole('textbox', { name: 'ชื่อที่ใช้ในบัญชี' }).fill('บ');
  await expect(card.getByRole('button', { name: 'บันทึกชื่อ' })).toBeDisabled();
  await card.getByRole('textbox', { name: 'ชื่อที่ใช้ในบัญชี' }).fill('บอสใหญ่');
  expect(await textOverlapIssues(page)).toEqual([]);
  await card.getByRole('button', { name: 'บันทึกชื่อ' }).click();
  await expect(card.locator('.asx-card-state')).toHaveText('บันทึกแล้ว');
  await expect(card).toContainText('บันทึกชื่อแล้ว ต่อไปเลขากระรอกจะเรียกตามชื่อนี้');
  expect(saved).toEqual([{ body: { displayName: 'บอสใหญ่' }, account: user.id }]);
  // The app shows the new name (the sidebar's account corner, once the chat is left), as after saving it in Settings.
  await page.locator('section.asx').getByRole('button', { name: 'กลับ', exact: true }).first().click();
  await expect(page.locator('aside.app-sidebar').getByText('บอสใหญ่', { exact: true })).toBeVisible();
});

// Owner, 2026-10-27: "เพิ่มปุ่มไมค์ไว้ในพวกฟังก์ชันมือถือหน่อย ... ไม่มีปุ่มเพิ่มรูปภาพด้วย". The window on computers and the
// sheet on phones both get the full chat's paperclip (a picture or PDF, sent once with the next message) and its mic.
for (const width of [1440, 390]) test(`buddy ${width}px: the paperclip sends a picture with the message once, and the mic is there`, async ({ page }) => {
  const mock = await open(page, { path: '/jobs', width, height: width < 744 ? 844 : 900 });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const chat = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  await expect(chat).toBeVisible();
  const composer = chat.locator('.asx-buddy-composer');
  await expect(composer.getByRole('button', { name: 'แนบไฟล์' })).toBeEnabled();
  await expect(composer.getByRole('button', { name: 'พูดแทนการพิมพ์', exact: true })).toBeVisible();
  await expect(composer.locator('.asx-send')).toBeDisabled();

  // A file that cannot be read is refused on screen.
  await composer.locator('input[type=file]').setInputFiles({ name: 'setup.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') });
  await expect(chat.getByText('ไฟล์แบบนี้ยังอ่านไม่ได้ แนบได้: รูป, PDF, Excel, CSV, Word, PowerPoint และไฟล์ข้อความ')).toBeVisible();
  await composer.locator('input[type=file]').setInputFiles({ name: 'สลิปโอน.png', mimeType: 'image/png', buffer: PNG });
  await expect(chat.getByText('ไฟล์แบบนี้ยังอ่านไม่ได้ แนบได้: รูป, PDF, Excel, CSV, Word, PowerPoint และไฟล์ข้อความ')).toHaveCount(0);
  const tile = chat.locator('.asx-attach-tile');
  await expect(tile.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,\/9j\//);
  await expect(composer.locator('.asx-send')).toBeEnabled();
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`buddy-attach-${width}-before.png`) });

  await composer.locator('.asx-send').click();
  await expect(chat.locator('.asx-msg.is-me .asx-sent-image img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  await expect(chat.locator('.asx-msg.is-me .asx-bubble')).toHaveCount(0);
  await expect(tile).toHaveCount(0);
  await expect(chat.locator('.asx-rcard').first()).toBeVisible();
  const sent = mock.posts.filter(post => post.body.action === 'message');
  expect(sent).toHaveLength(1);
  expect([sent[0].body.text, sent[0].body.attachment.name, sent[0].body.attachment.mimeType]).toEqual(['ช่วยดูไฟล์นี้หน่อย', 'สลิปโอน.jpg', 'image/jpeg']);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`buddy-attach-${width}-sent.png`) });

  // The next message goes without the file.
  await chat.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' }).fill('ขอบคุณครับ');
  await composer.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(2);
  expect(mock.posts.filter(post => post.body.action === 'message')[1].body.attachment).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('buddy on a phone: a PDF is attached with its name and size, and the mic leaves a draft to check, nothing sent', async ({ page }) => {
  await syntheticMicrophone(page);
  const mock = await open(page, { path: '/jobs', width: 390, height: 844 });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const sheet = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  await sheet.locator('.asx-buddy-composer input[type=file]').setInputFiles({ name: 'ใบเสนอราคา.pdf', mimeType: 'application/pdf', buffer: pdf });
  const file = sheet.locator('.asx-attach-file');
  await expect(file).toContainText('ใบเสนอราคา.pdf');
  await expect(file).toContainText('PDF · 1 KB');
  await file.getByRole('button', { name: 'เอาไฟล์ออก' }).click();
  await expect(file).toHaveCount(0);

  await sheet.getByRole('button', { name: 'พูดแทนการพิมพ์', exact: true }).click();
  await expect(sheet.getByRole('group', { name: 'พูดแทนการพิมพ์' }).getByText('กำลังฟังอยู่', { exact: true })).toBeVisible();
  await expect(sheet.locator('.asx-voice-time')).toHaveText(/^0:0[1-9] \/ 2:00$/);
  expect(await textOverlapIssues(page)).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('buddy-390-mic.png') });
  await sheet.getByRole('button', { name: 'หยุดและถอดข้อความ' }).click();
  await expect(sheet.getByRole('textbox', { name: 'ข้อความถึงเลขากระรอก' })).toHaveValue('เดือนนี้ได้เงินเท่าไหร่');
  await expect(sheet.getByText('ถอดเสียงแล้ว ตรวจแก้ก่อนกดส่ง')).toBeVisible();
  expect(mock.posts.filter(post => post.body.action === 'transcribe')).toHaveLength(1);
  expect(mock.posts.filter(post => post.body.action === 'message')).toHaveLength(0);
  expect(await microphoneStopped(page)).toBe(true);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-10-27: the window's "กำลังดำเนินการ" asks which jobs are in progress (the AI had read the bare word as a
// status); the button sends that whole question, and the bubble shows it.
test('buddy: กำลังดำเนินการ asks which jobs are in progress, and the bubble says so', async ({ page }) => {
  const mock = await open(page, { path: '/jobs', reply: body => (body.action === 'message'
    ? { status: 200, json: { text: 'ตอนนี้ยังไม่มีงานที่กำลังดำเนินการครับ', route: 'chat', tokens: 0, tokensLeft: 994, trialLeft: null } }
    : { status: 200, json: {} }) });
  await page.getByRole('button', { name: 'ถามเลขากระรอกเรื่องหน้างาน' }).click();
  const chat = page.getByRole('dialog', { name: /^เลขากระรอก · หน้า/ });
  await chat.getByRole('group', { name: 'คำถามแนะนำ' }).getByRole('button', { name: 'กำลังดำเนินการ' }).click();
  await expect(chat.locator('.asx-msg.is-me .asx-bubble')).toHaveText('มีงานไหนที่กำลังดำเนินการอยู่บ้าง');
  await expect(chat.getByText('ตอนนี้ยังไม่มีงานที่กำลังดำเนินการครับ')).toBeVisible();
  expect(mock.posts.filter(post => post.body.action === 'message').map(post => post.body.text)).toEqual(['มีงานไหนที่กำลังดำเนินการอยู่บ้าง']);
  expect(await textOverlapIssues(page)).toEqual([]);
});

// Owner, 2026-10-27: the bell said 1 and there was nothing of theirs inside. That was the sample thread, shown while the
// account's own notices had not arrived (or could not load). A real account now never sees the sample's count or cards.
test('notifications bell: no sample count for a real account; the thread says it is loading, and opening it again retries', async ({ page }) => {
  test.setTimeout(60_000);
  let reads = 0;
  await open(page, { routes: async target => {
    await target.route('**/api/assistant?view=line', route => { reads += 1; return reads <= 3 ? route.fulfill({ status: 503, json: { error: 'ลองใหม่' } }) : route.fulfill({ json: REAL_INBOX }); });
  } });
  const bell = page.locator('.asx-bell');
  await expect(bell).toHaveAttribute('aria-label', 'LINE');
  await expect(bell.locator('.asx-badge')).toHaveCount(0);
  const row = page.locator('.asx-side-item.is-line');
  await expect(row.locator('.asx-badge, .asx-side-tag')).toHaveCount(0);
  await bell.click();
  const thread = page.locator('.asx-thread');
  await expect(thread.getByText('กำลังโหลดแจ้งเตือนของบัญชีนี้…')).toBeVisible();
  await expect(page.locator('.asx-sample-banner')).toHaveCount(0);
  await expect(thread.getByText('ตัวอย่าง', { exact: true })).toHaveCount(0);
  // Three tries (now, after 3 s and after 10 s), then it says so; the bell still shows no count.
  await expect(thread.getByText('โหลดแจ้งเตือนของบัญชีนี้ไม่สำเร็จ กรุณาเปิดใหม่อีกครั้ง')).toBeVisible({ timeout: 20_000 });
  expect(reads).toBe(3);
  await expect(bell.locator('.asx-badge')).toHaveCount(0);
  expect(await textOverlapIssues(page)).toEqual([]);
  // Opening it again loads the account's own notices.
  await row.click();
  await expect(thread.getByText('ออกแบบโลโก้จริง').first()).toBeVisible();
  await expect(thread.getByText('โหลดแจ้งเตือนของบัญชีนี้ไม่สำเร็จ กรุณาเปิดใหม่อีกครั้ง')).toHaveCount(0);
  expect(reads).toBe(4);
});

// Owner, 2026-11-04: "กดดูภาพได้ด้วย". A chat reopened from history has only the picture's name; the picture this tab
// sent is shown and opens large again. The floating window opens a sent picture too.
test('pictures: a chat reopened from history shows the picture this tab sent, and it opens large', async ({ page }) => {
  const STORED = 'c_55555555-5555-4555-8555-555555555555';
  const routes = async (target: Page) => {
    await target.route('**/api/assistant?view=conversations', route => route.fulfill({ json: { conversations: [
      { id: STORED, title: 'งานตัดต่อ', pinned: false, archived: false, createdAt: '2026-11-03T17:00:00.000Z', updatedAt: '2026-11-03T17:05:00.000Z' }] } }));
    await target.route('**/api/assistant?view=conversation&id=*', route => route.fulfill({ json: { messages: [
      { id: 'm-1', role: 'user', text: 'ช่วยบันทึกงานให้หน่อย', at: '2026-11-03T17:00:00.000Z', attachment: { name: 'สลิปโอน.jpg', kind: 'image' } },
      { id: 'm-2', role: 'assistant', text: 'เตรียมการ์ดให้ตรวจแล้วครับ', at: '2026-11-03T17:00:05.000Z' },
    ] } }));
  };
  await open(page, { routes });
  await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'สลิปโอน.png', mimeType: 'image/png', buffer: PNG });
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-sent-image img')).toBeVisible();
  await page.locator('.asx').getByRole('button', { name: /งานตัดต่อ/ }).first().click();
  await expect(page.locator('.asx-msg.is-me .asx-bubble').first()).toHaveText('ช่วยบันทึกงานให้หน่อย');
  await page.getByRole('button', { name: 'ดูรูปที่แนบ' }).click();
  await expect(page.getByRole('dialog', { name: 'รูปที่แนบ' }).locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
});

test('pictures: in the floating window a sent picture opens large on a tap', async ({ page }) => {
  await open(page, { path: '/jobs' });
  await page.locator('.asx-buddy-btn').click();
  const win = page.locator('.kfw');
  await expect(win).toBeVisible();
  await win.locator('input[type=file]').setInputFiles({ name: 'สลิปโอน.png', mimeType: 'image/png', buffer: PNG });
  await win.locator('.asx-send').click();
  await win.getByRole('button', { name: 'ดูรูปที่แนบ' }).click();
  const viewer = page.getByRole('dialog', { name: 'รูปที่แนบ' });
  await expect(viewer.locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(win).toBeVisible();
});

// Owner, 2026-11-04: "ฝากทำให้มันรับนามสกุลภาพนี้ด้วย". An iPhone photo (.heic, which Chrome cannot read) is turned into a
// JPEG on the device and sent as one.
test('attach: an iPhone HEIC photo becomes a JPEG before sending', async ({ page }) => {
  const mock = await open(page);
  const heic = readFileSync(new URL('./fixtures/sample.heic', import.meta.url));
  await page.locator('.asx-composer input[type=file]').setInputFiles({ name: 'IMG_3095.heic', mimeType: 'image/heic', buffer: heic });
  const tile = page.locator('.asx-attach-tile');
  await expect(tile.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,\/9j\//, { timeout: 15000 });
  await page.locator('.asx-send').click();
  await expect.poll(() => mock.posts.filter(post => post.body.action === 'message').length).toBe(1);
  const body = mock.posts.find(post => post.body.action === 'message').body;
  expect(body.attachment.name).toBe('IMG_3095.jpg');
  expect(body.attachment.mimeType).toBe('image/jpeg');
  expect(body.attachment.data.startsWith('/9j/')).toBe(true);
});

// Owner, 2026-11-04: "กดเข้าไปตรงรูปภาพที่เป็นย่อแล้วให้มันขยายใหญ่ ... ไฟล์ที่ทำการส่งไปแล้วไม่ว่าจะเป็น PDF หรือรูปภาพสามารถกด
// ดูพรีวิวได้หมด". Before sending, the thumbnail opens large and a PDF opens in the browser's viewer; after sending, both
// open again.
test('preview: a picture before sending opens large; a PDF before and after sending opens in a new tab', async ({ page, context }) => {
  await open(page);
  const input = page.locator('.asx-composer input[type=file]');
  await input.setInputFiles({ name: 'สลิปโอน.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'ดูรูปก่อนส่ง' }).click();
  const viewer = page.getByRole('dialog', { name: 'รูปที่แนบ' });
  await expect(viewer.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(page.locator('.asx-attach-tile')).toHaveCount(1);
  await page.locator('.asx-attach-tile').getByRole('button', { name: 'เอารูปออก' }).click();

  const pdf = Buffer.from('%PDF-1.4\n% ใบเสนอราคา ตัวอย่าง\n');
  await input.setInputFiles({ name: 'ใบเสนอราคา.pdf', mimeType: 'application/pdf', buffer: pdf });
  // What the new tab is given is read from the call: the tab has no address yet when it appears, and a browser without a
  // PDF viewer (GitHub's) never gives it one.
  await page.evaluate(() => {
    const opened: string[][] = (window as any).__opened = [];
    const blobs = new Map<string, Blob>();
    const address = URL.createObjectURL.bind(URL), open = window.open.bind(window);
    URL.createObjectURL = (file: Blob) => { const url = address(file); blobs.set(url, file); return url; };
    window.open = (url, target, features) => { opened.push([String(url).slice(0, 5), String(target), blobs.get(String(url))?.type ?? '', String(blobs.get(String(url))?.size)]); return open(url, target, features); };
  });
  const opened = () => page.evaluate(() => (window as any).__opened);
  const asPdf = ['blob:', '_blank', 'application/pdf', String(pdf.length)];
  const before = context.waitForEvent('page');
  await page.getByRole('button', { name: 'เปิดดู ใบเสนอราคา.pdf' }).click();
  await before;
  expect(await opened()).toEqual([asPdf]);
  await page.locator('#asx-message').fill('ช่วยเพิ่มงานจากใบนี้');
  await page.locator('.asx-send').click();
  const sent = page.locator('.asx-msg.is-me').getByRole('button', { name: 'เปิดดู ใบเสนอราคา.pdf' });
  await expect(sent).toContainText('แตะเพื่อเปิดดู');
  const after = context.waitForEvent('page');
  await sent.click();
  await after;
  expect(await opened()).toEqual([asPdf, asPdf]);
});

// Owner, 2026-12-03 (in LINE): dragging on the full-screen chat pulled the page and its Christmas band down from behind it.
test('phones: the page under the full-screen chat is held still, and lets go when the chat closes', async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  await expect(page.locator('.asx.is-mobile')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/asx-locked/);
  await page.waitForFunction(() => document.querySelector('.asx.is-mobile')!.getBoundingClientRect().top === 0); // it rises in softly (2026-12-06)
  const held = await page.evaluate(() => {
    window.scrollTo(0, 400); document.body.scrollTop = 400;
    const main = document.getElementById('main-content'); if (main) main.scrollTop = 400;
    return { y: window.scrollY, body: document.body.scrollTop, main: main?.scrollTop ?? 0, over: getComputedStyle(document.documentElement).overscrollBehaviorY, top: document.querySelector('.asx.is-mobile')!.getBoundingClientRect().top };
  });
  expect(held).toEqual({ y: 0, body: 0, main: 0, over: 'none', top: 0 });
  await page.goto('/jobs');
  await expect(page.locator('html')).not.toHaveClass(/asx-locked/);
});

// Owner, 2026-12-03: LINE's ส่งสลิป tile opens this chat for several slips at once; the attach button is lit until pressed.
test('phones: arriving from LINE\'s ส่งสลิป tile, the attach button is lit and one line says how many slips at once', async ({ page }) => {
  await open(page, { width: 390, height: 844, path: '/assistant?attach=slips' });
  const composer = page.locator('.asx-composer');
  await expect(composer).toHaveClass(/has-slip-hint/);
  await expect(page.getByRole('status').filter({ hasText: 'เลือกสลิปได้ครั้งละ 5 รูป' })).toBeVisible();
  expect(await textOverlapIssues(page)).toEqual([]);
  await composer.locator('input[type=file]').setInputFiles({ name: 'slip.png', mimeType: 'image/png', buffer: PNG });
  await expect(composer).not.toHaveClass(/has-slip-hint/);
});

// Owner, 2026-12-03: on a phone the answer leaned right and crowded; amounts broke in two; sent slips showed only their names
// once the chat was opened again.
test('phones: เลขา\'s answer uses the width evenly, amounts stay whole, and sent pictures are kept small on this device', async ({ page }) => {
  const table = 'ทั้ง 5 สลิปเป็นเงินที่คุณโอนออกเมื่อ 2 ธ.ค. 2569\n\n| ผู้รับ | จำนวน | หมวด |\n|---|---|---|\n| บจก. ซัมมิท ไพน์เฮิร์สท กอล์ฟ คลับ | ฿5,753 | อื่นๆ |\n| ร้านข้าวมันไก่ กอล์ฟซิตี้ ไพรเฮิร์ส | ฿45 | อาหาร/รับรองลูกค้า |';
  const card = (n: number, name: string) => ({ kind: 'confirm', id: `p_0b9d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4${n}`, title: 'เพิ่มรายจ่าย', changes: [{ label: 'รายการ', value: name }, { label: 'จำนวนเงิน', value: '฿45' }, { label: 'หมวดหมู่', value: 'อาหาร/รับรองลูกค้า' }, { label: 'วันที่', value: '2026-12-02' }, { label: 'บัญชี', value: 'กรุงไทย •8791' }] });
  await open(page, { width: 390, height: 844, reply: () => ({ status: 200, json: { text: table, route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null, cards: [card(1, 'ร้านข้าวมันไก่ กอล์ฟซิตี้ไพรเฮิร์ส'), card(2, 'วิสันต์ จันทิพย์')] } }) });
  await page.locator('.asx-composer input[type=file]').setInputFiles([1, 2].map(n => ({ name: `IMG_37${n}.png`, mimeType: 'image/png', buffer: PNG })));
  await page.locator('#asx-message').fill('ช่วยดูไฟล์เหล่านี้หน่อย');
  await page.locator('.asx-send').click();
  await expect(page.locator('.asx-md table')).toBeVisible();
  await page.waitForTimeout(800);
  const edges = await page.evaluate(() => [...document.querySelectorAll('.asx-msg.is-bot .asx-msg-body > .asx-md, .asx-msg.is-bot .asx-msg-body > .asx-rcard')]
    .map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }));
  expect(edges.length).toBeGreaterThan(1);
  for (const [left, right] of edges) expect(Math.abs(left - right)).toBeLessThanOrEqual(2);
  await expect(page.locator('.asx-md td.is-num').first()).toHaveText('฿5,753');
  expect(await page.locator('.asx-md td.is-num').first().evaluate(el => getComputedStyle(el).whiteSpace)).toBe('nowrap');
  expect(await textOverlapIssues(page)).toEqual([]);
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('krarok.chatThumbs') || '{}')))).toEqual(expect.arrayContaining(['IMG_371.jpg', 'IMG_372.jpg']));
});

// Owner, 2026-12-04: "เวลาส่งเกินกำหนด ... แนะนำให้เติมโปรหรือเติมพลัสเลยในแชท".
for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`past the month's bills at ${width}: Plus and Pro offered in the chat with their price, each opens its plan`, async ({ page }) => {
    await open(page, { width, height, reply: body => body.action === 'message'
      ? { status: 200, json: { text: 'เดือนนี้ส่งบิลหรือสลิปให้เลขาอ่านครบ 10 ใบแล้ว อัปเกรดเป็น Plus เพื่อส่งได้ 50 ใบต่อเดือน หรือ Pro ส่งได้ไม่จำกัด', route: 'chat', tokens: 0, tokensLeft: 990, trialLeft: null,
        cards: [{ kind: 'upgrade', what: 'bills', tiers: ['plus', 'pro'] }] } }
      : { status: 200, json: {} } });
    await ask(page, 'บิลนี้');
    const card = page.getByTestId('chat-upgrade');
    // Pro first, each with เลขากระรอก in that plan's outfit; the badge is readable gold on espresso.
    await expect(card.locator('[data-tier]')).toHaveCount(2);
    await expect(card.locator('[data-tier]').first()).toHaveAttribute('data-tier', 'pro');
    await expect(card.locator('[data-tier="pro"] img')).toHaveAttribute('src', '/plans/outfit-pro-v1.png');
    expect(await card.locator('.asx-plan-badge').evaluate(el => getComputedStyle(el).color)).toBe('rgb(78, 42, 28)');
    await expect(card.locator('[data-tier="plus"]')).toContainText('ส่งบิลหรือสลิป 50 ใบ/เดือน');
    await expect(card.locator('[data-tier="plus"]')).toContainText('฿99');
    await expect(card.locator('[data-tier="pro"]')).toContainText('ส่งบิลและสลิปได้ไม่จำกัด');
    await expect(card.locator('[data-tier="pro"]')).toContainText('฿169');
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `test-results/chat-upgrade-${width}.png` });
    // Nothing in the card spills out or overlaps.
    const fits = await card.evaluate(el => [...el.querySelectorAll('b, span, button')].every(child => {
      const box = child.getBoundingClientRect(); const outer = el.getBoundingClientRect();
      return box.right <= outer.right + 0.5 && box.left >= outer.left - 0.5;
    }));
    expect(fits).toBe(true);
    // Dark mode keeps both plans readable.
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/chat-upgrade-${width}-dark.png` });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await card.getByRole('button', { name: 'สมัคร Pro' }).click();
    await expect(page).toHaveURL(/\/plans.*tier=pro/);
  });
}

test('a free account out of questions gets Plus and Pro offered under the server\'s message', async ({ page }) => {
  await open(page, { reply: () => ({ status: 402, json: { error: 'เดือนนี้เลขาตอบคำถามทั่วไปครบสิทธิ์ของบัญชีฟรีแล้ว', code: 'ai_trial_used' } }) });
  await ask(page, 'สวัสดี');
  await expect(page.getByTestId('chat-upgrade')).toContainText('ถามเลขาได้มากที่สุด พร้อมผู้ช่วยภาษี');
});

// Owner, 2026-12-19: "ให้น้องกระรอกช่วยสร้างเทมเพลตขึ้นมาให้ได้ว่าทำงานเกี่ยวกับอะไร ... อสังหาริมทรัพย์ หรือการจัดงาน": the board เลขา set up is
// saved already; its card shows the statuses in their own colours and opens the board.
for (const [name, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${name}: a work board เลขา set up shows its statuses and opens on the board`, async ({ page }) => {
  const stages = ['รับทรัพย์เข้า', 'ถ่ายรูปลงประกาศ', 'พาชม', 'ต่อรองราคา', 'ทำสัญญา', 'โอนกรรมสิทธิ์'].map((label, tone) => ({ label, tone }));
  await open(page, { width, height, reply: body => ({ status: 200, json: body.action === 'message' ? {
    text: 'จัดบอร์ดสำหรับงานนายหน้าอสังหาฯ ให้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: null,
    cards: [{ kind: 'confirm', id: PROPOSAL, status: 'applied', path: '/calendar?view=board', title: 'จัดบอร์ดงาน', changes: [{ label: 'สายงาน', value: 'นายหน้าอสังหาฯ' }],
      board: { about: 'นายหน้าอสังหาฯ', stages, templates: [{ name: 'ขายบ้านหนึ่งหลัง', pieces: ['ถ่ายรูป', 'เขียนประกาศ', 'ลงเว็บประกาศ', 'นัดพาชม'] }] } }],
  } : {} }) });
  await ask(page, 'ช่วยจัดบอร์ดให้หน่อย เราเป็นนายหน้าอสังหา');
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card.locator('.asx-board li')).toHaveCount(6);
  await expect(card).toContainText('ถ่ายรูป, เขียนประกาศ');
  await expect(card.getByRole('button', { name: 'ยืนยัน' })).toHaveCount(0);
  expect(new Set(await card.locator('.wb-tag').evaluateAll(all => all.map(el => getComputedStyle(el).backgroundColor))).size).toBe(6);
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-board-${name}.png` });
  await card.getByRole('button', { name: 'เปิดบอร์ด' }).click();
  await expect(page).toHaveURL(/\/calendar\/.*view=board/);
  if (name === 'computer') await expect(page.getByRole('tab', { name: 'คัมบัง' })).toHaveAttribute('aria-selected', 'true');
});

// Owner, 2026-12-19: two links for the first two clips of a lot go on those clips; the card says which went where, and each link opens.
for (const [name, width, height] of [['computer', 1440, 900], ['phone', 390, 844]] as const) test(`${name}: links put on two งานย่อย are told piece by piece, and open from the card`, async ({ page }) => {
  const link = (id: string) => `https://docs.google.com/document/d/${id.repeat(44)}/edit?usp=sharing`;
  await open(page, { width, height, reply: body => ({ status: 200, json: body.action === 'message' ? {
    text: 'อัปเดต เหมาตัดต่อ 12 คลิป ในตารางงานให้แล้วครับ', route: 'action', tokens: 4, tokensLeft: 990, trialLeft: 0, plan: 'pro',
    cards: [{ kind: 'confirm', id: PROPOSAL, status: 'applied', path: '/calendar?view=board', title: 'แก้ไขงาน', changes: [{ label: 'งาน', value: 'เหมาตัดต่อ 12 คลิป' }],
      board: { move: { name: 'เหมาตัดต่อ 12 คลิป', lines: [`คลิป 1: บรีฟ ${link('a')}`, `คลิป 2: บรีฟ ${link('b')}`, 'คลิป 3 ถึง คลิป 5 (3 ชิ้น): ส่งแล้ว'] } } }],
  } : {} }) });
  await ask(page, '2 คลิปนี้อยู่ในเหมา 12 คลิป เอาไปใส่ในบรีฟ 2 คลิปแรก');
  const card = page.locator('.asx-rcard.is-confirm');
  await expect(card.locator('.asx-board-line')).toHaveCount(3);
  await expect(card.locator('.asx-board-line a').nth(1)).toHaveAttribute('href', link('b'));
  await expect(card.getByRole('button', { name: 'ยืนยัน' })).toHaveCount(0);
  const box = (await card.boundingBox())!;
  for (const one of await card.locator('.asx-board-line').all()) { const at = (await one.boundingBox())!; expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width + 1); }
  expect(await textOverlapIssues(page)).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-pieces-${name}.png` });
});
