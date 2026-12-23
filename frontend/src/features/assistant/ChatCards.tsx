import React from 'react';
import { AlertCircle, ArrowDown, ArrowUp, ArrowUpRight, BarChart3, BookOpen, Briefcase, Check, CheckCircle2, ChevronRight, Copy, FileText, FolderOpen, Landmark, ListChecks, Loader2, MessageSquareText, Pencil, Send, Table2, Trash2, UserRound, Wallet, X } from 'lucide-react';
import { VAULT_KIND_LABEL } from '../../../../shared/vault';
import { CLIENT_LINK, clientLinkOf, type ClientLink } from './clientLinks';
import { VAULT_ATTACHED_EVENT, VAULT_ATTACH_EVENT, asFile, chatFileFor, type VaultAttachRequest } from './chatFiles';
import { saveAccountName } from './accountName';
import { apiJson, getCurrentAccount } from '../../services/api';
import { tr, T } from '../../i18n/tr';
import { partyAnswer, paymentAnswer, thaiDateAnswer, type AskQuestion, type PartyValues } from '../../../../shared/askQuestions';
import { SheetActions, SheetDoneBlock, SheetPreviewBlock, useSheetRow, type SheetPhase } from '../labs/SheetRowCard';
import { SheetAskCardView } from '../labs/SheetChatAsk';
import { SheetBatchPanel } from '../labs/SheetBatchPanel';
import { StageTag } from '../calendar/StageTag';
import { isPendingConfirm, isPicking, type BoardTag, type ChatCard, type ConfirmCard, type DocumentCard, type ClientLinkCard, type EditField, type MoneyChartCard, type OfficialLinkCard, type ProjectCard, type QuestionsCard, type RenameCard, type SummaryCard, type AttachCard, type VaultDeleteCard, type SourcesCard, type MessageDraftCard, type UpgradeCard } from './assistantMock';
import { PLAN_LIMITS } from '../../../../shared/plans';
import { PLUS_PRICE, formatBaht, proPriceDetails } from '../../../../shared/proPricing';
import { formatTHB } from '../../../../shared/thb';
import { isValidWhtRate } from '../../../../shared/wht';
import { GOAL_PROGRESS_LABEL, readGoalProgress } from '../../../../shared/goalProgress';
import { dateLocale } from '../../utils';
import { LineCard } from './LineCard';
import type { LineDueAction, LineItem } from './lineMock';

// Result cards inside an answer (brief §6): a project, a document, a money summary and a confirmation.
// With the sample transport they carry sample data and say so, and a confirmation changes nothing. With the
// live transport they show the account's own data, and ยืนยัน saves the change through the backend.

export type ConfirmState = 'pending' | 'working' | 'done' | 'failed' | 'cancelled' | 'expired';

const SampleTag = () => <span className="asx-card-tag">{tr("ข้อมูลตัวอย่าง")}</span>;

// Real answers (the live transport) carry the account's own data, so they lose the sample tag.
const LiveContext = React.createContext(false);

/** A card's state, top right, the same words on every card (DESIGN.md §4). */
type CardState = { tone: 'wait' | 'busy' | 'done' | 'failed' | 'muted'; text: string };
function Head({ icon: Icon, title, state, chip }: { icon: typeof Briefcase; title: string; state?: CardState; chip?: string }) {
  const live = React.useContext(LiveContext);
  return (
    <div className="asx-rcard-head">
      <span className="asx-rcard-icon"><Icon size={16} strokeWidth={1.9} /></span><b>{title}</b>{!live && <SampleTag />}
      {chip && <span className="asx-card-chip">{chip}</span>}
      {state && <span className={`asx-card-state is-${state.tone}`}>{state.tone === 'busy' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <i aria-hidden="true" />}{state.text}</span>}
    </div>
  );
}

/** An amount with its baht sign set a hair apart from the figure (owner, 2026-10-27: "ติดสัญลักษณ์ของบาทเกินไป อาจจะต้อง
 *  เว้นสเปซนิดนึง"). The text stays exactly as given ("฿9,650"), so copying and screen readers read it as before; a sign
 *  that already has a space after it is left alone. Anything that is not an amount passes through. */
export function Money({ value }: { value: string }) {
  const sign = /^([−-]?)฿/.exec(value);
  const rest = sign ? value.slice(sign[0].length) : '';
  if (!sign || !/^\s?\d/.test(rest)) return <>{value}</>;
  return <>{sign[1]}<span className={`asx-baht${/^\s/.test(rest) ? '' : ' is-tight'}`}>฿</span>{rest}</>;
}

function Rows({ rows }: { rows: { label: string; value: string; tone?: 'income' | 'expense' }[] }) {
  return (
    <dl className="asx-rcard-rows">
      {rows.map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd className={row.tone ? `is-${row.tone}` : undefined}><Money value={row.value} /></dd></div>)}
    </dl>
  );
}

function Project({ card, onNavigate }: { card: ProjectCard; onNavigate: (path: string) => void }) {
  return (
    <div className="asx-rcard is-project">
      <button type="button" className="asx-card-open" onClick={() => onNavigate('/jobs')} aria-label={tr("ตรวจสอบในหน้างาน")}>
        <Head icon={Briefcase} title={tr("โปรเจกต์")} /><ArrowUpRight size={16} aria-hidden="true" />
      </button>
      <div className="asx-card-preview">
        <span className="asx-card-eyebrow">{tr("มูลค่างาน")}</span><strong className="asx-card-amount"><Money value={card.amount} /></strong>
        <p className="asx-card-subtitle">{card.name}</p>
      </div>
      <Rows rows={[{ label: tr("ลูกค้า"), value: card.client }, { label: tr("สถานะงาน"), value: card.status }]} />
    </div>
  );
}

function Document({ card, onNavigate }: { card: DocumentCard; onNavigate: (path: string) => void }) {
  return (
    <div className="asx-rcard is-document">
      <button type="button" className="asx-card-open" onClick={() => onNavigate(card.path)} aria-label={`${tr("เปิดในแอป")} · ${card.number}`}>
        <Head icon={FileText} title={card.docType} /><ArrowUpRight size={16} aria-hidden="true" />
      </button>
      <div className="asx-card-preview">
        <span className="asx-card-eyebrow">{tr("ยอดเงิน")}</span><strong className="asx-card-amount"><Money value={card.amount} /></strong>
        <p className="asx-card-subtitle">{card.number}</p>
      </div>
      <Rows rows={[{ label: tr("ลูกค้า"), value: card.client }, ...(card.status ? [{ label: tr("สถานะ"), value: card.status }] : [])]} />
    </div>
  );
}

// Official websites only (the server picks them from a fixed list; the address is checked again here before it becomes
// a link). They open in a new tab: the Revenue Department's site cannot be embedded, and passwords and OTPs are typed
// there, never in the chat (brief "ACCOUNTING BRAIN & TAX NAVIGATOR", 2026-10-26).
const OFFICIAL_HOSTS = ['www.rd.go.th', 'rd.go.th', 'efiling.rd.go.th', 'www.dbd.go.th', 'dbd.go.th', 'tfac.or.th', 'www.tfac.or.th'];
export function officialHref(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && OFFICIAL_HOSTS.includes(parsed.hostname) ? parsed : null;
  } catch { return null; }
}

function OfficialLink({ card }: { card: OfficialLinkCard }) {
  const href = officialHref(card.url);
  const head = <div className="asx-rcard-head"><span className="asx-rcard-icon"><Landmark size={16} strokeWidth={1.9} /></span><b>{card.title}</b></div>;
  return (
    <div className="asx-rcard is-official">
      {href ? (
        <a className="asx-card-open" href={href.href} target="_blank" rel="noopener noreferrer" aria-label={`${tr("เปิดเว็บไซต์")} · ${card.title}`}>
          {head}<ArrowUpRight size={16} aria-hidden="true" />
        </a>
      ) : head}
      <div className="asx-card-preview">
        <p className="asx-card-eyebrow">{card.org}{href ? ` · ${href.hostname}` : ''}</p>
        <p className="asx-card-subtitle">{card.description}</p>
        <p className="asx-card-eyebrow">{tr("ทำในเว็บนี้")}: {card.todo}</p>
      </div>
    </div>
  );
}

/** A web page address safe to open: http(s) only, no credentials in it. */
export function sourceHref(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) && !parsed.username && !parsed.password ? parsed : null;
  } catch { return null; }
}

/** The pages a web answer cites, numbered under the answer (2026-11-01: "แปะลิงก์อ้างอิงช่วงท้าย"). */
function Sources({ card }: { card: SourcesCard }) {
  const pages = card.items.flatMap(page => {
    const href = sourceHref(page.url);
    return href ? [{ title: page.title || href.hostname, href }] : [];
  }).slice(0, 5);
  if (!pages.length) return null;
  return (
    <div className="asx-rcard is-sources">
      <div className="asx-rcard-head"><span className="asx-rcard-icon"><BookOpen size={16} strokeWidth={1.9} /></span><b>{tr("แหล่งอ้างอิง")}</b></div>
      <ol className="asx-sources">
        {pages.map((page, at) => (
          <li key={page.href.href}>
            <a href={page.href.href} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${tr("เปิดเว็บไซต์")} · ${page.title}`}>
              <span className="asx-source-n" aria-hidden="true">{at + 1}</span>
              <span className="asx-source-text"><b>{page.title}</b><small>{page.href.hostname.replace(/^www\./, '')}</small></span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A message to copy and send yourself (2026-11-02: "ช่วยทวงเงิน"): the words as they will be read, and one copy button. */
// Past the month's count, the next plans offered right in the chat (owner, 2026-12-04: "แนะนำให้เติมโปรหรือเติมพลัสเลยในแชท",
// then "แนะนำสวยๆดิ เอาการ์ดส่งการ์ดมาให้"): a small plan card each, side by side, in the looks of LINE's plan cards — Pro
// on espresso with gold, Plus on peach — with เลขากระรอก in that plan's official outfit (scripts/line-plan-outfits, never
// redrawn), the price, what it gives for this, and a CI orange button into the plans page with that plan chosen.
function Upgrade({ card, onNavigate }: { card: UpgradeCard; onNavigate: (path: string) => void }) {
  const tiers = (['pro', 'plus'] as const).filter(tier => card.tiers.includes(tier));
  if (!tiers.length) return null;
  const give = (tier: 'plus' | 'pro') => {
    const limits = PLAN_LIMITS[tier];
    if (card.what === 'excel') return tr("นำเข้า Excel {0} ไฟล์/เดือน", limits.excelImportsPerMonth);
    if (card.what === 'tokens') return tier === 'pro' ? tr("ถามเลขาได้มากที่สุด พร้อมผู้ช่วยภาษี") : tr("ถามเลขาได้มากขึ้น ออกเอกสารไม่จำกัด");
    return limits.billReadsPerMonth === null ? tr("ส่งบิลและสลิปได้ไม่จำกัด") : tr("ส่งบิลหรือสลิป {0} ใบ/เดือน", limits.billReadsPerMonth);
  };
  const price = (tier: 'plus' | 'pro') => (tier === 'plus' ? PLUS_PRICE.price : proPriceDetails('month').price);
  return (
    <div className={`asx-upgrade${tiers.length === 1 ? ' is-one' : ''}`} data-testid="chat-upgrade" data-real-money>
      {tiers.map(tier => (
        <article key={tier} className={`asx-plan is-${tier}`} data-tier={tier}>
          <img className="asx-plan-char" src={`/plans/outfit-${tier}-v1.png`} alt="" aria-hidden="true" width={520} height={515} decoding="async" />
          {tier === 'pro' && <span className="asx-plan-badge">{tr("แนะนำ")}</span>}
          <b className="asx-plan-name">{tier === 'pro' ? 'Pro' : 'Plus'}</b>
          <p className="asx-plan-price">{formatBaht(price(tier))}<small>{tr("/เดือน")}</small></p>
          <p className="asx-plan-give">{give(tier)}</p>
          <button type="button" className="asx-plan-btn" onClick={() => onNavigate(`/plans?tier=${tier}`)}>{tier === 'pro' ? tr("สมัคร Pro") : tr("สมัคร Plus")}</button>
        </article>
      ))}
      <button type="button" className="asx-upgrade-all" onClick={() => onNavigate('/plans')}>{tr("ดูแพ็กเกจทั้งหมด")}<ChevronRight size={14} aria-hidden="true" /></button>
    </div>
  );
}

function MessageDraft({ card }: { card: MessageDraftCard }) {
  const [copied, setCopied] = React.useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(card.text);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  };
  if (card.amount) return (
    // Owner's card design (2026-11-26): who it is for on the right, the amount large, what it is for, the words in a grey
    // box, one full-width copy button.
    <div className="asx-rcard is-draft is-v3">
      <InlineHead kind={card.to ? tr("ทวงเงิน · ถึง {0}", card.to) : tr("ข้อความทวงเงิน")} amount={card.amount} tone="rust" what={card.detail ? tr("ค่างาน{0}", card.detail) : undefined} />
      <p className="asx-draft-text">{card.text}</p>
      <div className="asx-rcard-actions">
        <button type="button" className="asx-pill-btn is-primary" onClick={copy} aria-live="polite">
          {copied === 'done' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied === 'done' ? tr("คัดลอกแล้ว") : tr("คัดลอกข้อความ")}
        </button>
        {/* Step 1 of payment reminders (owner, 2026-11-27): LINE opens with the words filled in; the person picks the client's
            chat and sends it from their own LINE (no app can send from a personal account). */}
        <a className="asx-pill-btn" href={`https://line.me/R/share?text=${encodeURIComponent(card.text)}`} target="_blank" rel="noopener noreferrer" data-testid="draft-line-share">{tr("ส่งผ่าน LINE")}</a>
        <span className="asx-in-note">{copied === 'done' ? tr("คัดลอกแล้ว วางในแชตลูกค้าได้เลย") : copied === 'failed' ? tr("คัดลอกไม่สำเร็จ กดค้างที่ข้อความเพื่อคัดลอกเอง") : card.note}</span>
      </div>
    </div>
  );
  return (
    <div className="asx-rcard is-draft">
      <div className="asx-rcard-head"><span className="asx-rcard-icon"><MessageSquareText size={16} strokeWidth={1.9} /></span><b>{card.title}</b></div>
      <p className="asx-draft-text">{card.text}</p>
      <div className="asx-rcard-actions">
        <span className="asx-draft-note">{copied === 'done' ? tr("คัดลอกแล้ว วางในแชตลูกค้าได้เลย") : copied === 'failed' ? tr("คัดลอกไม่สำเร็จ กดค้างที่ข้อความเพื่อคัดลอกเอง") : card.note}</span>
        <button type="button" className="asx-pill-btn is-primary" onClick={copy} aria-live="polite">
          {copied === 'done' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied === 'done' ? tr("คัดลอกแล้ว") : tr("คัดลอกข้อความ")}
        </button>
      </div>
    </div>
  );
}

/** The month's money, design A (owner, 2026-10-27: "ชอบแบบ A"): the money left large, how it changed from last month,
 *  a bar of the income spent, then income and expenses side by side. Figures are the server's, shown as they come. */
/** A figure as a number, only to size a bar (the text shown is always the server's). */
const figure = (value: string | undefined) => { const n = Number(String(value ?? '').replace(/[^\d.−-]/g, '').replace('−', '-')); return Number.isFinite(n) ? n : 0; };
function Summary({ card }: { card: SummaryCard }) {
  const share = typeof card.spentShare === 'number' && Number.isFinite(card.spentShare) ? Math.max(0, card.spentShare) : null;
  const spent = share === null ? 0 : Math.round(share * 100);
  const Arrow = card.previous?.direction === 'down' ? ArrowDown : ArrowUp;
  if (card.previous?.balance || card.pending) {
    // Owner's pick C (2026-11-26: "การ์ดดูบ้านนอก ... ไม่ใช่การ์ดทำได้ยังไง"): no card around it, one ring -- what has come in
    // (orange) and what is still to come (caramel) of the month's money -- with the money left in the middle, the three
    // figures beside it, and one line under: what is left if it all comes, and against last month. Sizes only; the text
    // is the server's.
    const got = Math.max(0, figure(card.income)), toCome = Math.max(0, figure(card.pending)), whole = got + toCome;
    const C = 2 * Math.PI * 62, gap = toCome > 0 && got > 0 ? 6 : 0;
    const gotLen = whole > 0 ? Math.max(0, (got / whole) * C - gap) : 0, toComeLen = whole > 0 ? Math.max(0, (toCome / whole) * C - gap) : 0;
    const label = tr("รับแล้ว {0} · รอรับ {1} · จ่ายไป {2} · เหลือ {3}", card.income, card.pending ?? '฿0', card.expense.replace(/^[−-]/, ''), card.balance);
    return (
      <div className="asx-sumring-sum" data-testid="summary-ring">
        <span className="asx-sumring-period">{tr("สรุป {0}", card.period)}</span>
        <div className="asx-sumring-row">
          <div className="asx-sumring" role="img" aria-label={label}>
            <svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true">
              <circle cx="75" cy="75" r="62" fill="none" className="asx-sumring-track" strokeWidth="14" />
              {gotLen > 0 && <circle cx="75" cy="75" r="62" fill="none" className="asx-sumring-got" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${gotLen} ${C}`} transform="rotate(-90 75 75)" />}
              {toComeLen > 0 && <circle cx="75" cy="75" r="62" fill="none" className="asx-sumring-wait" strokeWidth="14" strokeLinecap="round" strokeDasharray={`${toComeLen} ${C}`} strokeDashoffset={-(gotLen + gap)} transform="rotate(-90 75 75)" />}
            </svg>
            <div className="asx-sumring-mid"><small>{tr("เหลือ")}</small><b><Money value={card.balance} /></b></div>
          </div>
          <dl className="asx-sumring-keys">
            <div><dt><i className="is-got" />{tr("รับแล้ว")}</dt><dd><Money value={card.income} /></dd></div>
            {card.pending && <div><dt><i className="is-wait" />{tr("รอรับ")}</dt><dd><Money value={card.pending} /></dd></div>}
            <div><dt><i className="is-out" />{tr("จ่ายไป")}</dt><dd><Money value={card.expense.replace(/^[−-]/, '')} /></dd></div>
          </dl>
        </div>
        {(card.ifPaid || card.previous) && <p className="asx-sumring-foot">
          {card.ifPaid && <>{tr("ถ้าได้ครบ เดือนนี้จะเหลือ")} <b><Money value={card.ifPaid} /></b></>}
          {card.ifPaid && card.previous && ' · '}
          {card.previous && (card.previous.direction === 'same' ? tr("เท่ากับเดือนก่อน")
            : tr(card.previous.direction === 'up' ? "มากกว่าเดือนก่อน {0}" : "น้อยกว่าเดือนก่อน {0}", card.previous.change.replace(/^[+−-]/, '')))}
        </p>}
      </div>
    );
  }
  return (
    <div className="asx-rcard is-summary">
      <Head icon={Wallet} title={tr("สรุปการเงิน")} chip={card.period} />
      <div className="asx-card-preview">
        <span className="asx-card-eyebrow">{tr("เงินคงเหลือ")}</span>
        <strong className="asx-card-amount"><Money value={card.balance} /></strong>
        {card.previous && (
          <span className={`asx-sum-delta is-${card.previous.direction}`}>
            {card.previous.direction !== 'same' && <Arrow size={12} strokeWidth={2.4} aria-hidden="true" />}
            {card.previous.direction === 'same' ? tr("เท่ากับเดือนก่อน") : tr("{0} จากเดือนก่อน", card.previous.change)}
          </span>
        )}
      </div>
      {share !== null && (
        <div className="asx-sum-split">
          <span className="asx-sum-bar" role="img" aria-label={share > 1 ? tr("รายจ่ายมากกว่ารายรับ") : tr("รายจ่าย {0}% ของรายรับ · เหลือ {1}%", spent, 100 - spent)}>
            <i style={{ width: `${Math.min(100, spent)}%` }} />
          </span>
          <span className="asx-sum-note" aria-hidden="true">{share > 1 ? tr("รายจ่ายมากกว่ารายรับ") : tr("รายจ่าย {0}% ของรายรับ · เหลือ {1}%", spent, 100 - spent)}</span>
        </div>
      )}
      <div className="asx-sum-two">
        <div><span className="asx-sum-label"><i className="is-income" aria-hidden="true" />{tr("รายรับ")}</span><span className="asx-sum-figure is-income"><Money value={card.income} /></span></div>
        <div><span className="asx-sum-label"><i className="is-expense" aria-hidden="true" />{tr("รายจ่าย")}</span><span className="asx-sum-figure is-expense"><Money value={card.expense.replace(/^[−-]/, '')} /></span></div>
      </div>
    </div>
  );
}

/** A compact view is only used for known create forms. Other actions keep every change visible. */
const isNewJobCard = (card: ConfirmCard) => card.title === 'เพิ่มงานใหม่ 1 งาน' || card.title === tr("เพิ่มงานใหม่ 1 งาน");
const isDocumentCard = (card: ConfirmCard) => card.changes.some(row => row.label === 'เอกสาร') && card.changes.some(row => row.label === 'ยอดชำระสุทธิ');
const rowOf = (card: ConfirmCard, ...labels: string[]) => card.changes.find(row => labels.includes(row.label));
/** "กำลังทำ · จะส่ง 30 พ.ย. 2569" → main words and the rest. */
const splitDot = (value: string) => { const [main, ...rest] = value.split(' · '); return { main, rest: rest.join(' · ') }; };

/** A card's top line in look A (owner's pick, 2026-11-26: no card; "ตอบในแชต แบบวงแหวน"): the kind small and muted, the state
 *  or a note on the right, then the figure large and what it is. */
function InlineHead({ kind, state, note, amount, what, tone }: { kind: string; state?: CardState; note?: string; amount?: string; what?: string; tone?: 'rust' }) {
  const live = React.useContext(LiveContext);
  return <>
    <div className="asx-in-kind"><span>{kind}</span>{!live && <SampleTag />}
      {state ? <span className={`asx-card-state is-${state.tone}`}>{state.tone === 'busy' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <i aria-hidden="true" />}{state.text}</span>
        : note ? <span className="asx-in-note">{note}</span> : null}</div>
    {amount && <strong className={`asx-in-amount asx-card-amount${tone === 'rust' ? ' is-rust' : ''}`}><Money value={amount} /></strong>}
    {what && <p className="asx-in-what">{what}</p>}
  </>;
}
/** The new job's head: the title, its state, the amount, the job and the client. */
function JobBand({ card, state }: { card: ConfirmCard; state: CardState }) {
  const name = rowOf(card, 'งาน', tr("งาน"))?.value, client = rowOf(card, 'ลูกค้า', tr("ลูกค้า"))?.value;
  const amount = rowOf(card, 'มูลค่า', 'มูลค่างาน', 'ค่าจ้าง', tr("ค่าจ้าง"))?.value;
  return <InlineHead kind={card.title} state={state} amount={amount} what={[name, client && client !== 'ไม่ระบุ' ? client : ''].filter(Boolean).join(' · ')} />;
}
/** The job's facts two by two: when it is delivered, when the money comes, the withholding and what really comes in. */
function JobBody({ card }: { card: ConfirmCard }) {
  const status = rowOf(card, 'สถานะงาน'), pay = rowOf(card, 'การชำระ'), due = rowOf(card, 'ครบกำหนดรับเงิน');
  const wht = rowOf(card, 'หัก ณ ที่จ่าย'), net = rowOf(card, 'รับจริง');
  const rate = wht && /^([\d.]+)%\s*\((.+)\)$/.exec(wht.value);
  const facts: { label: string; value: React.ReactNode; hl?: boolean }[] = [];
  // Short as in the picked design: "ส่งงาน 30 พ.ย. 2569", "รับเงิน 30 ธ.ค. 2569" (the full words stay in the details).
  const delivered = status && /(?:จะส่ง|ส่งงานแล้ว)\s*(.+)$/.exec(status.value);
  if (delivered) facts.push({ label: tr("ส่งงาน"), value: delivered[1] });
  else if (status) facts.push({ label: tr("สถานะงาน"), value: status.value });
  if (due) facts.push({ label: tr("รับเงิน"), value: due.value.replace(/\s*\(.*\)\s*$/, '') });
  else if (pay) facts.push({ label: tr("การชำระ"), value: pay.value });
  if (rate) facts.push({ label: tr("หัก ณ ที่จ่าย {0}%", rate[1]), value: <>−<Money value={rate[2]} /></> });
  if (net) facts.push({ label: tr("รับจริง"), value: <Money value={net.value} />, hl: true });
  return <div className="asx-card-review">
    {facts.length > 0 && <dl className="asx-in-facts">{facts.map(fact => <div key={fact.label} className={fact.hl ? 'is-hl' : undefined}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}
    <details className="asx-card-details">
      <summary>{tr("ดูรายละเอียดทั้งหมด")}</summary>
      <Rows rows={card.changes} />
    </details>
  </div>;
}
/** A document in look A: kind and number, the total large, the client and the first item, then the parties to edit. */
function DocumentPaper({ card, onEditParty, state }: { card: ConfirmCard; onEditParty?: (group: string) => void; state?: CardState }) {
  const doc = rowOf(card, 'เอกสาร')?.value ?? '';
  const client = (rowOf(card, 'ผู้ออก / ลูกค้า')?.value ?? '').split('→').pop()?.trim();
  const first = card.changes.find(row => /^รายการ \d+$/.test(row.label))?.value.split(' · ')[0];
  const total = rowOf(card, 'ยอดชำระสุทธิ');
  const parties = card.edit?.some(field => field.field === 'issuer_name');
  return <div className="asx-card-review">
    <InlineHead kind={doc.replace(' ', ' · ')} state={state} amount={total?.value} what={[client, first].filter(Boolean).join(' · ')} />
    {parties && <DocumentParties fields={card.edit!} onEdit={onEditParty} />}
    <details className="asx-card-details">
      <summary>{tr("ดูรายละเอียดทั้งหมด")}</summary>
      <Rows rows={card.changes.filter(row => !['เมื่อยืนยัน', 'ผลกระทบ', 'ผลการลบ'].includes(row.label))} />
    </details>
  </div>;
}

function ConfirmPreview({ card, onEditParty, state }: { card: ConfirmCard; onEditParty?: (group: string) => void; state?: CardState }) {
  const isDocument = isDocumentCard(card);
  const isNewProject = isNewJobCard(card);
  if (card.board) return <BoardBody board={card.board} />;
  if (isNewProject) return <JobBody card={card} />;
  if (isDocument) return <DocumentPaper card={card} onEditParty={onEditParty} state={state} />;
  const goalRow = card.changes.find(row => row.label === GOAL_PROGRESS_LABEL);
  const goal = goalRow ? readGoalProgress(goalRow.value) : null;
  if (goalRow && goal) return <GoalBody card={card} goal={goal} />;
  if (!isDocument && !isNewProject) return <Rows rows={card.changes} />;
  const amount = card.changes.find(row => isDocument ? row.label === 'ยอดชำระสุทธิ' : ['มูลค่า', 'มูลค่างาน', 'ค่าจ้าง', tr("ค่าจ้าง")].includes(row.label));
  const subject = isNewProject ? card.changes.find(row => ['งาน', tr("งาน")].includes(row.label)) : undefined;
  const parties = isDocument && card.edit?.some(field => field.field === 'issuer_name');
  const preferred = isDocument ? [...(parties ? [] : ['ผู้ออก / ลูกค้า']), 'รายการ 1', 'กำหนดชำระ'] : ['ลูกค้า', 'สถานะงาน', 'การชำระ', tr("ลูกค้า")];
  const visible = card.changes.filter(row => preferred.includes(row.label));
  const effects = card.changes.filter(row => ['เมื่อยืนยัน', 'ผลกระทบ', 'ผลการลบ'].includes(row.label));
  // All source rows stay available, including tax, installments, dates and long party details.
  return <div className="asx-card-review">
    <div className="asx-card-preview">
      {amount && <><span className="asx-card-eyebrow">{amount.label}</span><strong className="asx-card-amount"><Money value={amount.value} /></strong></>}
      {subject && <p className="asx-card-subtitle">{subject.value}</p>}
    </div>
    {parties && <DocumentParties fields={card.edit!} onEdit={onEditParty} />}
    <Rows rows={visible} />
    <details className="asx-card-details">
      <summary>{tr("ดูรายละเอียดทั้งหมด")}</summary>
      <Rows rows={card.changes.filter(row => !effects.includes(row))} />
    </details>
    {effects.map((row, index) => <p key={index} className="asx-card-context"><span>{row.label}: </span>{row.value}</p>)}
  </div>;
}

/** The work board as เลขา set it up, its statuses in their own colours and in order; or one job moved on it (owner, 2026-12-19). */
const withLinks = (line: string) => line.split(/(https?:\/\/[^\s<>"'\u0E00-\u0E7F]+)/g).map((part, index) => (index % 2
  ? <a key={index} href={part} target="_blank" rel="noreferrer noopener">{part}</a> : part));
function BoardBody({ board }: { board: NonNullable<ConfirmCard['board']> }) {
  const tag = (stage: BoardTag) => <StageTag stage={{ id: 'st-card', ...stage }} />;
  if (board.move) return <div className="asx-board">
    <strong>{board.move.name}</strong>
    {board.move.status && <span>{tag(board.move.status)}</span>}
    {board.move.pieces && <p>{tr("งานย่อย")}: {board.move.pieces}</p>}
    {board.move.lines?.map((line, index) => <p key={index} className="asx-board-line">{withLinks(line)}</p>)}
  </div>;
  return <div className="asx-board">
    {board.about && <strong>{board.about}</strong>}
    {Boolean(board.stages?.length) && <><h4>{tr("สถานะ เรียงตามลำดับงาน")}</h4><ol>{board.stages!.map(stage => <li key={stage.label}>{tag(stage)}</li>)}</ol></>}
    {Boolean(board.templates?.length) && <><h4>{tr("ชุดงานย่อย")}</h4>{board.templates!.map(set => <p key={set.name}><b>{set.name}</b>{set.pieces.join(', ')}</p>)}</>}
    {Boolean(board.removed?.length) && <p>{tr("เอาออก: {0}", board.removed!.join(', '))}</p>}
  </div>;
}

/** A goal card (goals open to every plan, 2026-12-07): what is saved so far, out of the target, with its bar. */
function GoalBody({ card, goal }: { card: ConfirmCard; goal: { current: string; target: string; percent: number } }) {
  const name = card.changes.find(row => row.label === 'เป้าหมาย')?.value;
  return <div className="asx-card-review">
    <div className="asx-card-preview">
      <span className="asx-card-eyebrow">{tr("ความคืบหน้า")}</span>
      <strong className="asx-card-amount"><Money value={goal.current} /></strong>
      <p className="asx-card-subtitle">{name ? `${name} · ` : ''}{tr("จาก {0} · {1}%", goal.target, goal.percent)}</p>
      <span className="asx-goal-track" role="progressbar" aria-valuenow={goal.percent} aria-valuemin={0} aria-valuemax={100} aria-label={tr("ความคืบหน้า")}>
        <span className={goal.percent >= 100 ? 'is-done' : undefined} style={{ width: `${Math.max(goal.percent > 0 ? 2 : 0, goal.percent)}%` }} />
      </span>
    </div>
    <Rows rows={card.changes.filter(row => row.label !== GOAL_PROGRESS_LABEL && row.label !== 'เป้าหมาย')} />
  </div>;
}

/** Party tiles use the same editable values as the server proposal, including intentionally blank fields. */
function DocumentParties({ fields, onEdit }: { fields: EditField[]; onEdit?: (group: string) => void }) {
  return <div className="asx-card-parties">{(['issuer', 'client'] as const).map(role => {
    const own = role === 'issuer';
    const label = own ? tr("ผู้ออกเอกสาร") : tr("ลูกค้า");
    const name = fields.find(field => field.field === `${role}_name`)?.value;
    const content = <><span className="asx-party-copy"><small>{label}</small><strong>{name || tr("ยังไม่ระบุชื่อ")}</strong></span>
      {onEdit && <ChevronRight size={16} aria-hidden="true" />}</>;
    return onEdit ? <button key={role} type="button" className={`asx-party-tile is-${role}`} onClick={() => onEdit(role)} aria-label={own ? tr("แก้ไขข้อมูลผู้ออกเอกสาร") : tr("แก้ไขข้อมูลลูกค้า")}>{content}</button>
      : <div key={role} className={`asx-party-tile is-${role}`}>{content}</div>;
  })}</div>;
}

// Money over several months (owner, 2026-10-25: no more ASCII bars or Markdown tables). The figures come from the
// server's financial_summary; the card only draws them. A card that does not match the contract draws nothing.
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isMoneyChart = (card: MoneyChartCard) => Array.isArray(card.months) && card.months.length <= 12 && card.months.every(month =>
  typeof month.label === 'string' && finite(month.income) && finite(month.expense) && finite(month.net)) && finite(card.totals?.income) && finite(card.totals?.expense) && finite(card.totals?.net);
/** A round step for the y-axis: 1, 2, 2.5 or 5 times a power of ten, at or above the value. */
function niceStep(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const f = value / power;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * power;
}
const compact = (amount: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(amount);
/** A whole amount without its ".00" (฿42,900), as on the month card; satang stay (฿15,839.86). */
const plainTHB = (amount: number) => (Number.isInteger(amount) ? formatTHB(amount).replace(/\.00$/, '') : formatTHB(amount));

/** Several months, design A (owner, 2026-10-27: "เปลี่ยนเป็น A อย่างเดียว"): the money left over the period large, then a
 *  pair of bars a month (income, expenses) on one scale, the month shown (the latest, or the one pointed at) lit, a
 *  legend with the totals, and a running month marked. Hover, focus or a tap on a month shows its figures; the table
 *  stays for screen readers and exact numbers. Drawn at the card's real width, so its figures keep their size. */
function MoneyChart({ card }: { card: MoneyChartCard }) {
  const [picked, setPicked] = React.useState<number | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const plot = React.useRef<HTMLElement>(null);
  const [plotWidth, setPlotWidth] = React.useState(360);
  React.useLayoutEffect(() => {
    const el = plot.current; if (!el) return;
    const measure = () => { const width = Math.round(el.getBoundingClientRect().width); if (width > 0) setPlotWidth(current => (Math.abs(current - width) < 1 ? current : width)); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (!isMoneyChart(card)) return null;
  const months = card.months;
  const empty = months.every(month => month.income === 0 && month.expense === 0);
  // Month names in the reader's language (ก.ย. 2569 / Sep 2026); the server's Thai labels are the fallback.
  const named = (month: string, withYear: boolean) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? month : date.toLocaleDateString(dateLocale(), { month: 'short', ...(withYear ? { year: 'numeric' as const } : {}), timeZone: 'UTC' });
  };
  const years = new Set(months.map(month => month.month.slice(0, 4))).size > 1;
  const short = (month: MoneyChartCard['months'][number], index: number) => named(month.month, years && (index === 0 || month.month.endsWith('-01')));
  const full = (month: MoneyChartCard['months'][number]) => named(month.month, true) || month.label;
  const period = months.length ? (months.length === 1 ? full(months[0]) : `${full(months[0])} – ${full(months.at(-1)!)}`) : card.period;
  const shownIndex = picked ?? months.length - 1;
  const shown = months[shownIndex];
  const line = (month: MoneyChartCard['months'][number]) => tr("{0} · รายรับ {1} · รายจ่าย {2} · คงเหลือ {3}", `${full(month)}${month.partial ? ` (${tr("ถึงวันนี้")})` : ''}`, formatTHB(month.income), formatTHB(month.expense), formatTHB(month.net));
  // One scale for both bars, in steps that read well (0, 4k, 8k, 12k).
  const W = Math.max(220, plotWidth), LEFT = 38, RIGHT = 6, TOP = 12, BOTTOM = 132;
  const highest = Math.max(1, ...months.flatMap(month => [month.income, month.expense]));
  const step = niceStep(highest / 3);
  const top = step * Math.max(1, Math.ceil(highest / step));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const colW = (W - LEFT - RIGHT) / Math.max(1, months.length);
  const barW = Math.max(6, Math.min(16, colW * 0.3));
  const y = (amount: number) => BOTTOM - (Math.max(0, amount) / top) * (BOTTOM - TOP);
  const bar = (x0: number, amount: number) => {
    const h = BOTTOM - y(amount); if (h <= 0) return '';
    const r = Math.min(4, barW / 2, h);
    return `M${x0},${BOTTOM}V${BOTTOM - h + r}Q${x0},${BOTTOM - h} ${x0 + r},${BOTTOM - h}H${x0 + barW - r}Q${x0 + barW},${BOTTOM - h} ${x0 + barW},${BOTTOM - h + r}V${BOTTOM}Z`;
  };
  return (
    <div ref={box} className="asx-rcard is-chart">
      <Head icon={BarChart3} title={months.length > 1 ? tr("สรุป {0} เดือน", months.length) : tr(card.title)} chip={card.omitted > 0 ? card.period : period} />
      <div className="asx-card-preview">
        <span className="asx-card-eyebrow">{tr("คงเหลือรวม")}</span>
        <strong className="asx-card-amount"><Money value={plainTHB(card.totals.net)} /></strong>
      </div>
      {empty ? <p className="asx-chart-empty">{tr("ยังไม่มีรายรับหรือรายจ่ายในช่วงนี้")}</p> : months.length > 1 && (
        <figure ref={plot} className="asx-bars" onMouseLeave={() => setPicked(null)} style={{ ['--asx-bars-left' as string]: `${LEFT}px`, ['--asx-bars-right' as string]: `${RIGHT}px` }}>
          <svg viewBox={`0 0 ${W} 140`} aria-hidden="true">
            {ticks.map(tick => (
              <g key={tick}>
                <line className="asx-bars-grid" x1={LEFT} x2={W - RIGHT} y1={y(tick)} y2={y(tick)} />
                <text className="asx-bars-tick" x={LEFT - 6} y={y(tick) + 3.5} textAnchor="end">{tick === 0 ? '0' : compact(tick)}</text>
              </g>
            ))}
            {months.map((month, index) => {
              const cx = LEFT + colW * (index + 0.5);
              return (
                <g key={month.month} className={`asx-bars-month${index === shownIndex ? ' is-shown' : ''}${month.partial ? ' is-partial' : ''}`}>
                  <rect className="asx-bars-band" x={LEFT + colW * index + 1} y={TOP - 6} width={colW - 2} height={BOTTOM - TOP + 6} rx={8} />
                  <path className="asx-bar-income" d={bar(cx - barW - 1, month.income)} />
                  <path className="asx-bar-expense" d={bar(cx + 1, month.expense)} />
                  <rect className="asx-bars-hit" x={LEFT + colW * index} y={0} width={colW} height={BOTTOM + 6} onMouseEnter={() => setPicked(index)} onClick={() => setPicked(index)} />
                </g>
              );
            })}
          </svg>
          <div className="asx-bars-months" style={{ ['--n' as string]: months.length }}>
            {months.map((month, index) => (
              <button type="button" key={month.month} className={`asx-bars-label${index === shownIndex ? ' is-picked' : ''}`}
                aria-label={line(month)} aria-pressed={picked === index} onMouseEnter={() => setPicked(index)} onFocus={() => setPicked(index)} onClick={() => setPicked(index)}>
                {short(month, index)}{month.partial ? '*' : ''}
              </button>
            ))}
          </div>
          <div className="asx-chart-legend">
            <span className="is-income"><i aria-hidden="true" />{tr("รายรับ")} <span className="asx-legend-amt"><Money value={plainTHB(card.totals.income)} /></span></span>
            <span className="is-expense"><i aria-hidden="true" />{tr("รายจ่าย")} <span className="asx-legend-amt"><Money value={plainTHB(card.totals.expense)} /></span></span>
          </div>
          <figcaption className="asx-chart-readout" aria-live="polite">{line(shown)}</figcaption>
          {months.some(month => month.partial) && <p className="asx-chart-note">{tr("* เดือนนี้ยังไม่จบ เป็นยอดถึงวันนี้")}</p>}
        </figure>
      )}
      {card.omitted > 0 && <p className="asx-chart-note is-pad">{tr("แสดง {0} เดือนล่าสุด ยอดรวมนับทั้งช่วงที่ถาม", months.length)}</p>}
      {!empty && (
        // The opened table grows the card: bring all of it above the message box.
        <details className="asx-chart-table" onToggle={event => { if (event.currentTarget.open) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }}>
          <summary>{tr("ดูเป็นตาราง")}</summary>
          <div className="asx-chart-scroll">
            <table>
              <thead><tr><th scope="col">{tr("เดือน")}</th><th scope="col">{tr("รายรับ")}</th><th scope="col">{tr("รายจ่าย")}</th><th scope="col">{tr("คงเหลือ")}</th></tr></thead>
              <tbody>{months.map(month => <tr key={month.month}><th scope="row">{full(month)}{month.partial ? '*' : ''}</th><td><Money value={formatTHB(month.income)} /></td><td><Money value={formatTHB(month.expense)} /></td><td><Money value={formatTHB(month.net)} /></td></tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

// Rates read as percentages, and 0% as "no withholding" or "no VAT" (a quotation card has both); other choices, such
// as an expense category, read as themselves (2026-10-25).
const RATE_FIELDS = new Set(['wht_rate', 'vat_rate']);
const choiceLabel = (option: string, field: string) => (!RATE_FIELDS.has(field) ? tr(option) : option !== '0' ? `${option}%` : field === 'vat_rate' ? tr("ไม่มี VAT") : tr("ไม่หัก"));

type EditSection = { id: string; title: string; tab: string; note?: string; fields: EditField[] };
function partyEditFields(fields: EditField[], role: string) {
  const order = ['name', 'tax_id', 'address', 'phone', 'email'];
  return fields.filter(field => field.field.startsWith(`${role}_`)).sort((a, b) => order.indexOf(a.field.slice(role.length + 1)) - order.indexOf(b.field.slice(role.length + 1)));
}
function editSections(fields: EditField[]): EditSection[] {
  if (!fields.some(field => field.field.startsWith('issuer_'))) return [{ id: 'general', title: tr("แก้ไขข้อมูล"), tab: '', fields }];
  return [
    { id: 'issuer', title: tr("ข้อมูลผู้ออกเอกสาร"), tab: tr("ผู้ออก"), note: tr("ข้อมูลสำหรับเอกสารฉบับนี้"), fields: partyEditFields(fields, 'issuer') },
    { id: 'client', title: tr("ข้อมูลลูกค้า"), tab: tr("ลูกค้า"), note: tr("ข้อมูลผู้รับเอกสาร"), fields: partyEditFields(fields, 'client') },
    { id: 'items', title: tr("รายการสินค้าและบริการ"), tab: tr("รายการ"), fields: fields.filter(field => field.field.startsWith('item_')) },
    { id: 'document', title: tr("ภาษีและวันที่เอกสาร"), tab: tr("ภาษี"), fields: fields.filter(field => !/^(issuer|client|item)_/.test(field.field)) },
  ].filter(section => section.fields.length > 0);
}
const PARTY_EDIT_LABELS: Record<string, string> = { name: T("ชื่อ / บริษัท"), address: T("ที่อยู่"), phone: T("โทรศัพท์"), email: T("อีเมล"), tax_id: T("เลขประจำตัวผู้เสียภาษี") };

/**
 * The primary action says what will happen (DESIGN.md §4): a new job is saved, a document is created, a deletion is a
 * deletion; anything else is confirmed. Titles come from the server in Thai.
 */
function primaryAction(card: ConfirmCard): { label: string; danger: boolean } {
  const title = card.title;
  // One of the jobs a money-in slip may pay (owner, 2026-12-08: "เอามาให้จิ้มมาให้เลือก").
  if (isPicking(card)) return { label: tr("เลือกงานนี้"), danger: false };
  if (title.startsWith('เพิ่มงานใหม่')) return { label: tr("บันทึกงาน"), danger: false };
  if (title.startsWith('เพิ่มนัด')) return { label: tr("บันทึกนัด"), danger: false };
  if (title.startsWith('ลบนัด')) return { label: tr("ลบนัดนี้"), danger: true };
  const doc = card.changes.find(row => row.label === 'เอกสาร')?.value.split(' ')[0];
  if (title.startsWith('สร้าง') && doc) return { label: tr("สร้าง{0}", tr(doc)), danger: false };
  if (title.startsWith('ลบงานทั้งหมด')) return { label: tr("ลบงานทั้งหมด"), danger: true };
  if (title.startsWith('ลบ')) return { label: tr("ลบรายการนี้"), danger: true };
  return { label: tr("ยืนยัน"), danger: false };
}
const STATE_OF: Record<ConfirmState, CardState['tone']> = { pending: 'wait', working: 'busy', done: 'done', failed: 'failed', cancelled: 'muted', expired: 'muted' };
/** The button on a saved card, by where it opens (owner, 2026-10-28: a saved job opens straight to that job). */
function openLabel(path: string): string {
  const page = path.split(/[/?]/)[1] ?? '';
  if (page === 'jobs') return path.includes('job=') ? tr("เปิดดูงาน") : tr("ไปที่หน้างาน");
  if (page === 'incomeExpense') return tr("เปิดดูรายการ");
  if (page === 'split') return tr("เปิดดูเป้าหมาย");
  if (page === 'settings') return tr("เปิดการตั้งค่า");
  if (page === 'calendar') return path.includes('view=board') ? tr("เปิดบอร์ด") : tr("เปิดปฏิทิน");
  return tr("เปิดเอกสาร");
}

/** Card or sheet: the view the person last chose in this visit (null: the card, unless the sheet has something to ask). */
let sheetPreference: boolean | null = null;

/** A new document's link for its client: what the client can do there, the address, and copy / share (phones). */
function ClientLinkBlock({ link }: { link: ClientLink }) {
  const [copied, setCopied] = React.useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* the address stays on screen to copy by hand */ }
  };
  return (
    <div className="asx-client-link" data-testid="client-link">
      <p><strong>{link.kind === 'sign' ? tr("ลิงก์ให้ลูกค้าเซ็นยืนยัน") : link.kind === 'acknowledge' ? tr("ลิงก์ให้ลูกค้ากดรับทราบ") : tr("ลิงก์ให้ลูกค้าเปิดดูเอกสาร")}</strong>{tr("ส่งลิงก์นี้ให้ลูกค้าได้เลย")}</p>
      <a className="asx-client-link-url" href={link.url} target="_blank" rel="noreferrer">{link.url.replace(/^https?:\/\//, '')}</a>
      <div className="asx-client-link-actions">
        <button type="button" className="asx-pill-btn is-primary" onClick={() => void copy()}>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? tr("คัดลอกแล้ว") : tr("คัดลอกลิงก์")}</button>
      </div>
    </div>
  );
}

/** A saved document's client link (owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ"): the document's card, then the link to copy. */
function DocumentClientLink({ card, onNavigate }: { card: ClientLinkCard; onNavigate: (path: string) => void }) {
  // Only the app's own /q/ page: anything else is not a link the server made, so the card is not shown at all.
  if (!CLIENT_LINK.test(card.url)) return null;
  return (
    <>
      <Document card={{ kind: 'document', docType: card.docType, number: card.number, client: card.client, amount: card.amount, path: card.path }} onNavigate={onNavigate} />
      <ClientLinkBlock link={{ url: card.url, kind: card.linkKind }} />
    </>
  );
}

function Confirm({ card, state, onConfirm, onCancel, onAsk, confirmedPath, onNavigate, onRevise }: { card: ConfirmCard; state: ConfirmState; onConfirm: () => void; onCancel?: () => void; onAsk?: (text: string) => void; confirmedPath?: string; onNavigate: (path: string) => void; onRevise?: (card: ConfirmCard, edits: Record<string, string>) => Promise<void> }) {
  const live = React.useContext(LiveContext);
  const [editing, setEditing] = React.useState(false);
  const [activeSection, setActiveSection] = React.useState('issuer');
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [otherRate, setOtherRate] = React.useState<Record<string, boolean>>({});
  const [saving, setSaving] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const fields = card.edit ?? [];
  const sections = editSections(fields);
  const section = sections.find(item => item.id === activeSection) ?? sections[0];
  const canEdit = live && Boolean(onRevise) && fields.length > 0 && state === 'pending';
  const box = React.useRef<HTMLDivElement>(null);
  const editScroll = React.useRef<HTMLDivElement>(null);
  const editorId = React.useId();
  const action = primaryAction(card);
  // ฟีเจอร์ทดลอง บันทึกลงชีตของคุณ: with a row to show, the card is the customer's sheet itself (labs/SheetRowCard.tsx).
  // A card of a paste of many records stays a card: their sheet is one panel under all of them (labs/SheetBatchPanel.tsx).
  const sheetPhase: SheetPhase = live && !editing && !card.entry && (state === 'pending' || state === 'working' || state === 'done') ? state : 'other';
  const sheet = useSheetRow(card.id, sheetPhase);
  // The card first, the sheet when the person asks for it (owner, 2026-11-16: "ถ้าจะมาเป็นการ์ดอ่ะขึ้นมาเป็นการ์ดเลย แต่ถ้า
  // จะดูแบบเป็นชีตอ่ะก็ให้คนยูสเซอร์กดเองกดดูพรีวิวเอง ... ทำโหมดสลับ").
  // A sheet with something to answer or know (ยอดก่อนหัก, a formula that counts differently) opens as the sheet by itself.
  // The view the person last chose stays for the next cards (a mode, not a per-card switch); a card prepared again after
  // ยอดก่อนหัก keeps the sheet it was answered on.
  const [chosenView, setChosenView] = React.useState<boolean | null>(sheetPreference);
  const setSheetView = (next: boolean) => { sheetPreference = next; setChosenView(next); };
  const sheetView = chosenView ?? Boolean(sheet.preview?.gross || sheet.preview?.differs?.length);
  const sheetMode = sheetView && live && !editing && sheet.on && Boolean(sheet.preview)
    && (state === 'pending' || state === 'working' || (state === 'done' && sheet.write?.status !== 'failed'));
  const canToggleSheet = live && !editing && sheet.on && Boolean(sheet.preview) && state === 'pending';
  React.useEffect(() => { if (editing) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' })); }, [editing]);
  React.useEffect(() => { if (editScroll.current) editScroll.current.scrollTop = 0; }, [activeSection]);
  const startEdit = (group?: string) => {
    setValues(Object.fromEntries(fields.map(field => [field.field, field.value])));
    setOtherRate(Object.fromEntries(fields.filter(field => field.field === 'wht_rate').map(field => [field.field, !(field.options ?? []).includes(field.value)])));
    setActiveSection(group ?? sections[0].id); setProblem(null); setEditing(true);
  };
  const saveEdit = async () => {
    const missingName = fields.find(field => /^(issuer|client)_name$/.test(field.field) && !(values[field.field] ?? '').trim());
    if (missingName) {
      setActiveSection(missingName.field.startsWith('issuer_') ? 'issuer' : 'client');
      setProblem(tr("กรุณากรอกชื่อผู้ออกเอกสารและชื่อลูกค้า")); return;
    }
    // A withholding rate typed by hand: a percentage the app accepts (0-100, at most two decimals).
    const rate = fields.find(field => field.field === 'wht_rate');
    if (rate && !isValidWhtRate(Number(values[rate.field])) || (rate && (values[rate.field] ?? '').trim() === '')) {
      const tab = editSections(fields).find(item => item.fields.includes(rate!));
      if (tab) setActiveSection(tab.id);
      setProblem(tr("กรุณากรอกอัตราหัก ณ ที่จ่ายเป็นตัวเลข 0–100")); return;
    }
    const changed = Object.fromEntries(fields.filter(field => (values[field.field] ?? '') !== field.value).map(field => [field.field, values[field.field] ?? '']));
    if (!Object.keys(changed).length) { setEditing(false); return; }
    setSaving(true); setProblem(null);
    try { await onRevise!(card, changed); setEditing(false); }
    catch (error) { setProblem((error as Error)?.message || tr("แก้รายการนี้ไม่สำเร็จ")); }
    finally { setSaving(false); }
  };
  const changeValue = (field: string, value: string) => setValues(current => ({ ...current, [field]: value }));
  const stateText: Record<ConfirmState, string> = {
    pending: isPicking(card) ? tr("เลือกได้งานเดียว") : tr("รอยืนยัน"), working: tr("กำลังบันทึก"), done: live ? tr("บันทึกแล้ว") : tr("ยืนยันแล้ว"),
    failed: tr("ไม่สำเร็จ"), cancelled: card.choice ? tr("ไม่ได้เลือก") : tr("ยกเลิกแล้ว"), expired: tr("หมดเวลา"),
  };
  const kindIcon = card.changes.some(row => row.label === 'เอกสาร') ? FileText : card.title.startsWith('เพิ่มงาน') ? Briefcase : ListChecks;
  // Owner's card designs (2026-11-26): a new job on an orange top, a document as a paper slip on peach.
  const hero = !editing && !sheetMode && isNewJobCard(card);
  const paper = !editing && !sheetMode && isDocumentCard(card);
  return (
    <div ref={box} className={`asx-rcard is-confirm is-${state}${editing ? ' is-editing' : ''}${sheetMode ? ' is-sheet' : ''}${hero ? ' is-hero' : ''}${paper ? ' is-paper' : ''}`} aria-busy={saving || state === 'working'}>
      {sheetMode ? <SheetPreviewBlock preview={sheet.preview!} phase={sheetPhase} write={sheet.write}
          onUseGross={canEdit && sheet.preview?.gross && fields.some(field => field.field === 'value') && fields.some(field => field.field === 'wht_rate')
            ? () => { sheetPreference = true; return onRevise!(card, { value: String(sheet.preview!.gross!.value), wht_rate: String(sheet.preview!.gross!.rate) }); } : undefined} />
        : hero ? <JobBand card={card} state={{ tone: STATE_OF[state], text: stateText[state] }} />
        : paper ? null
        : <Head icon={kindIcon} title={card.title} state={{ tone: STATE_OF[state], text: stateText[state] }} />}
      {(() => { const body = <>
      {editing ? <div className="asx-edit-sections">
        {sections.length > 1 && <div className="asx-edit-tabs" role="tablist" aria-label={tr("ส่วนของเอกสาร")}>
          {sections.map((item, index) => <button key={item.id} type="button" role="tab" id={`${editorId}-${item.id}-tab`} aria-controls={`${editorId}-panel`} aria-selected={section.id === item.id}
            tabIndex={section.id === item.id ? 0 : -1} disabled={saving} onClick={() => setActiveSection(item.id)}
            onKeyDown={event => {
              const next = event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault(); setActiveSection(sections[next].id);
              (event.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();
            }}>{item.tab}</button>)}
        </div>}
        <div ref={editScroll} className="asx-edit-scroll" id={`${editorId}-panel`} role={sections.length > 1 ? 'tabpanel' : undefined} aria-labelledby={sections.length > 1 ? `${editorId}-${section.id}-tab` : undefined}>
          <fieldset className={`asx-edit-section is-${section.id}`} disabled={saving}>
            <legend>{section.title}</legend>
            {section.note && <p className="asx-edit-note">{section.note}</p>}
            <div className="asx-edit-list">{section.fields.map(field => {
              const partyKey = /^(issuer|client)_(.+)$/.exec(field.field)?.[2];
              const label = partyKey ? tr(PARTY_EDIT_LABELS[partyKey] ?? field.label) : tr(field.label);
              const required = partyKey === 'name';
              // Withholding: the usual rates, or any other rate typed by hand (owner, 2026-10-27: "หักเกิน 3% ล่ะ").
              if (field.field === 'wht_rate') {
                const rates = field.options ?? [];
                const other = otherRate[field.field] ?? !rates.includes(values[field.field] ?? '');
                return <div key={field.field} className="asx-edit-row">
                  <label htmlFor={`${editorId}-wht`}>{label}</label>
                  <select id={`${editorId}-wht`} value={other ? 'other' : values[field.field] ?? ''} onChange={event => {
                    const next = event.target.value;
                    setOtherRate(state => ({ ...state, [field.field]: next === 'other' }));
                    if (next !== 'other') changeValue(field.field, next);
                  }}>
                    {rates.map(option => <option key={option} value={option}>{choiceLabel(option, field.field)}</option>)}
                    <option value="other">{tr("อัตราอื่น")}</option>
                  </select>
                  {other && <span className="asx-edit-rate">
                    <input type="text" inputMode="decimal" data-not-money aria-label={tr("อัตราหัก ณ ที่จ่าย (%)")} value={values[field.field] ?? ''} maxLength={6} placeholder="10"
                      onChange={event => changeValue(field.field, event.target.value.replace(/[^\d.]/g, ''))} />
                    <span aria-hidden="true">%</span>
                  </span>}
                </div>;
              }
              return <label key={field.field} className="asx-edit-row">
                <span>{label}{required && <span aria-hidden="true"> *</span>}</span>
                {field.type === 'choice' ? <select value={values[field.field] ?? ''} onChange={event => changeValue(field.field, event.target.value)}>
                  {(field.options ?? []).map(option => <option key={option} value={option}>{choiceLabel(option, field.field)}</option>)}
                </select> : partyKey === 'address' ? <textarea rows={3} value={values[field.field] ?? ''} maxLength={200} placeholder={tr("เพิ่มที่อยู่")} onChange={event => changeValue(field.field, event.target.value)} />
                : <input type={field.type === 'date' ? 'date' : partyKey === 'email' ? 'email' : partyKey === 'phone' ? 'tel' : 'text'}
                    inputMode={field.type === 'money' ? 'decimal' : partyKey === 'tax_id' ? 'numeric' : undefined}
                    value={values[field.field] ?? ''} maxLength={200} required={required} placeholder={partyKey && !required ? tr("ยังไม่ระบุ") : undefined}
                    onChange={event => changeValue(field.field, event.target.value)}
                    onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void saveEdit(); } }} />}
              </label>;
            })}</div>
          </fieldset>
        </div>
        {problem && <p className="asx-edit-problem" role="alert"><AlertCircle size={14} />{problem}</p>}
      </div> : sheetMode ? null : <ConfirmPreview card={card} onEditParty={canEdit ? startEdit : undefined} state={paper ? { tone: STATE_OF[state], text: stateText[state] } : undefined} />}
      {canToggleSheet && (
        <button type="button" className="asx-pill-btn asx-sheet-toggle" aria-pressed={sheetView} onClick={() => setSheetView(!sheetView)} data-testid="sheet-view-toggle">
          <Table2 size={14} aria-hidden="true" />{sheetView ? tr("ดูแบบการ์ด") : tr("ดูแบบชีต")}
        </button>
      )}
      {/* No row to show yet: what the sheet still needs (nothing for accounts without the feature). */}
      {live && !editing && !sheetMode && state === 'pending' && sheet.hint && <p className="lab lab-sr-note">{sheet.hint}</p>}
      {sheetMode && (state === 'pending' || state === 'working') ? (
        <SheetActions working={state === 'working'} onConfirm={() => onConfirm()} onEdit={canEdit ? () => startEdit() : undefined} onCancel={onCancel && state === 'pending' ? onCancel : undefined} />
      ) : sheetMode && state === 'done' ? (
        <SheetDoneBlock sheet={sheet} extra={confirmedPath ? <button type="button" className="lab-btn" onClick={() => onNavigate(confirmedPath)}>{openLabel(confirmedPath)}</button> : undefined} />
      ) : editing ? (
        <div className="asx-rcard-actions">
          <button type="button" className="asx-pill-btn is-primary" onClick={() => void saveEdit()} disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}{tr("ตรวจสอบข้อมูล")}
          </button>
          <div className="asx-rcard-secondary">
            <button type="button" className="asx-pill-btn" onClick={() => { setEditing(false); setProblem(null); }} disabled={saving}>{tr("ยกเลิกการแก้ไข")}</button>
          </div>
        </div>
      ) : state === 'pending' || state === 'working' ? (
        <div className="asx-rcard-actions">
          <button type="button" className={`asx-pill-btn is-primary${action.danger ? ' is-danger' : ''}`} onClick={() => onConfirm()} disabled={state === 'working'}>
            {state === 'working' && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}{state === 'working' ? tr("กำลังบันทึก") : action.label}
          </button>
          {(canEdit || onCancel) && state === 'pending' && <div className="asx-rcard-secondary">
            {canEdit && <button type="button" className="asx-pill-btn asx-edit-btn" onClick={() => startEdit()}><Pencil size={14} />{tr("แก้ไข")}</button>}
            {onCancel && <button type="button" className="asx-pill-btn" onClick={onCancel}>{tr("ยกเลิก")}</button>}
          </div>}
        </div>
      ) : (state !== 'done' || !live || confirmedPath) && (
        <div className={`asx-rcard-result is-${state}`} role="status">
          {state === 'done' && <>{!live && <p>{tr("ยืนยันแล้ว (ตัวอย่าง) · ยังไม่มีการเปลี่ยนแปลงข้อมูลจริง")}</p>}{confirmedPath && <button type="button" className="asx-pill-btn" onClick={() => onNavigate(confirmedPath)}>{openLabel(confirmedPath)}</button>}</>}
          {state === 'failed' && <><p>{tr("ทำรายการไม่สำเร็จ")}</p><button type="button" className="asx-pill-btn is-primary" onClick={() => onConfirm()}>{tr("ลองอีกครั้ง")}</button></>}
          {state === 'cancelled' && <p>{card.choice ? tr("เลือกงานอื่นแล้ว ไม่ได้บันทึกงานนี้") : tr("ยกเลิกรายการนี้แล้ว")}</p>}
          {state === 'expired' && <><p>{tr("รายการนี้หมดเวลายืนยันแล้ว ขอให้เลขาเตรียมใหม่ได้")}</p>{onAsk && <button type="button" className="asx-pill-btn" onClick={() => onAsk(tr("ช่วยเตรียม \"{0}\" ใหม่อีกครั้ง", card.title))}>{tr("เตรียมใหม่")}</button>}</>}
        </div>
      )}
      {/* A new document: its link for the client, to copy and send on (owner, 2026-12-09). */}
      {live && state === 'done' && (() => { const link = clientLinkOf(card.id); return link ? <ClientLinkBlock link={link} /> : null; })()}
      {/* Written to the sheet with no preview on this card (an older card, or the preview did not load). */}
      {live && !sheetMode && state === 'done' && sheet.write && <SheetDoneBlock sheet={sheet} />}
      </>; return body; })()}
    </div>
  );
}

/**
 * Tap-to-answer questions: tap a choice (or type where only the user knows), then ส่งคำตอบ sends every answer as one
 * message and เลขา carries on. An older card, already answered or overtaken by the chat, stays read-only.
 * Owner, 2026-10-25: a date is picked on a calendar; when the client pays is "ชำระวันไหน" (calendar) with "มีเครดิตเทอม
 * ไหม" (ไม่มี / มี, then the app's own days); a party's details are a small form, prefilled where known.
 */
const PARTY_LABELS: Record<keyof PartyValues, string> = { name: T("ชื่อ"), address: T("ที่อยู่"), taxId: T("เลขประจำตัวผู้เสียภาษี"), phone: T("โทรศัพท์") };
/**
 * Withholding questions always offer the usual Thai rates with what each is for, and any other rate typed by hand
 * (owner, 2026-10-27: "ถ้าหักเกิน 3% ... มึงไม่มีทางเลือกให้เขาได้เลือกเลยเหรอ"). The model's own other options stay.
 */
const WHT_CHOICES: { rate: string; hint?: string }[] = [
  { rate: T("ไม่หัก") }, { rate: '1%', hint: T("ค่าขนส่ง") }, { rate: '2%', hint: T("ค่าโฆษณา") },
  { rate: '3%', hint: T("ค่าบริการ ค่าจ้าง ฟรีแลนซ์") }, { rate: '5%', hint: T("ค่าเช่า") },
];
const isWhtQuestion = (question: AskQuestion) => (!question.kind || question.kind === 'choice') && /หัก\s*ณ\s*ที่\s*จ่าย|withholding/i.test(question.text);
const rateOf = (option: string) => /^\s*(?:หัก\s*)?(\d+(?:\.\d+)?)\s*%/.exec(option)?.[1];
function choicesFor(question: AskQuestion): { value: string; label: string; hint?: string }[] {
  if (!isWhtQuestion(question)) return question.options.map(option => ({ value: option, label: option }));
  const standard = WHT_CHOICES.map(choice => ({ value: tr(choice.rate), label: tr(choice.rate), hint: choice.hint && tr(choice.hint) }));
  const known = new Set(['0', '1', '2', '3', '5']);
  const extra = question.options.filter(option => { const rate = rateOf(option); return rate ? !known.has(rate) : !/ไม่หัก|^0\s*%?$/.test(option); });
  return [...standard, ...extra.map(option => ({ value: option, label: option }))];
}

function Questions({ card, onAnswer, answered }: { card: QuestionsCard; onAnswer?: (text: string) => void; answered?: boolean }) {
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  const [typed, setTyped] = React.useState<Record<string, string>>({});
  const [dates, setDates] = React.useState<Record<string, string>>({});
  const [term, setTerm] = React.useState<Record<string, 'none' | number>>({});
  const [party, setParty] = React.useState<Record<string, PartyValues>>(() =>
    Object.fromEntries(card.questions.filter(question => question.kind === 'party').map(question => [question.id, { ...question.prefill }])));
  const [sent, setSent] = React.useState(false);
  const done = sent || answered || !onAnswer;
  const answerOf = (question: AskQuestion): string => {
    if (question.kind === 'date') return dates[question.id] ? thaiDateAnswer(dates[question.id]) : '';
    if (question.kind === 'payment') {
      const chosen = term[question.id];
      return chosen === undefined ? '' : paymentAnswer(dates[question.id] || '', chosen);
    }
    if (question.kind === 'party') return party[question.id]?.name?.trim() ? partyAnswer(party[question.id]) : '';
    if (question.calendar && dates[question.id] && !picked[question.id] && !typed[question.id]?.trim()) return thaiDateAnswer(dates[question.id]);
    const own = typed[question.id]?.trim();
    if (own) return isWhtQuestion(question) && /^\d+(\.\d+)?$/.test(own) ? `${own}%` : own;
    return picked[question.id] || '';
  };
  const answeredCount = card.questions.filter(question => answerOf(question)).length;
  const ready = answeredCount === card.questions.length;
  const submit = () => {
    if (!ready || done) return;
    setSent(true);
    onAnswer?.(card.questions.map(question => (question.kind === 'payment' ? answerOf(question)
      : `${question.text.replace(/[?？]\s*$/, '').trim()}: ${answerOf(question)}`)).join('\n'));
  };
  const total = card.questions.length;
  return (
    <div className={`asx-rcard is-questions${done ? ' is-done' : ''}`}>
      <Head icon={ListChecks} title={total > 1 ? tr("ขอข้อมูลเพิ่ม {0} ข้อ", total) : tr("ขอข้อมูลเพิ่ม")}
        state={done ? { tone: 'done', text: tr("ส่งคำตอบแล้ว") } : total > 1 ? { tone: 'wait', text: tr("{0} / {1}", answeredCount, total) } : undefined} />
      <div className="asx-q-list">
        {card.questions.map(question => {
          const wht = isWhtQuestion(question);
          return (
          <fieldset key={question.id} className={`asx-q${question.kind && question.kind !== 'choice' ? ` is-${question.kind}` : ''}${wht ? ' is-wht' : ''}`} disabled={done}>
            <legend>{question.text}</legend>
            {question.kind === 'date' && (
              <div className="asx-q-group">
                <label className="asx-q-line"><span>{tr("วันที่")}</span>
                  <input type="date" className="asx-q-input asx-q-date" aria-label={question.text} value={dates[question.id] ?? ''}
                    onChange={event => setDates(state => ({ ...state, [question.id]: event.target.value }))} /></label>
              </div>
            )}
            {question.kind === 'payment' && (<>
              <div className="asx-q-group">
                <label className="asx-q-line"><span>{tr("ชำระวันไหน")}</span>
                  <input type="date" className="asx-q-input asx-q-date" value={dates[question.id] ?? ''}
                    onChange={event => setDates(state => ({ ...state, [question.id]: event.target.value }))} /></label>
              </div>
              <p className="asx-q-hint">{tr("เว้นว่างได้ถ้ายังไม่รู้วัน")}</p>
              <div className="asx-q-field" role="radiogroup" aria-label={tr("เครดิตเทอม")}>
                <span className="asx-q-sub" aria-hidden="true">{tr("เครดิตเทอม (วัน)")}</span>
                <div className="asx-q-seg">
                  {(['none', ...(question.terms ?? []).filter(days => days > 0)] as ('none' | number)[]).map(option => (
                    <button key={String(option)} type="button" role="radio" aria-checked={term[question.id] === option}
                      aria-label={option === 'none' ? tr("ไม่มีเครดิตเทอม") : tr("{0} วัน", option)}
                      onClick={() => setTerm(state => ({ ...state, [question.id]: option }))}>{option === 'none' ? tr("ไม่มี") : option}</button>
                  ))}
                </div>
              </div>
            </>)}
            {question.kind === 'party' && (
              <div className="asx-q-group">
                {(Object.keys(PARTY_LABELS) as (keyof PartyValues)[]).map(key => {
                  const value = party[question.id]?.[key] ?? '';
                  const change = (next: string) => setParty(state => ({ ...state, [question.id]: { ...state[question.id], [key]: next } }));
                  return (
                    <label key={key} className={`asx-q-line is-${key}`}>
                      <span>{tr(PARTY_LABELS[key])}</span>
                      {key === 'address'
                        ? <textarea className="asx-q-input" rows={2} maxLength={500} value={value} placeholder={tr("ไม่บังคับ")} onChange={event => change(event.target.value)} />
                        : <input className="asx-q-input" value={value} maxLength={key === 'name' ? 200 : key === 'taxId' ? 30 : 50} placeholder={key === 'name' ? undefined : tr("ไม่บังคับ")}
                            inputMode={key === 'taxId' || key === 'phone' ? 'numeric' : undefined} onChange={event => change(event.target.value)} />}
                    </label>
                  );
                })}
              </div>
            )}
            {(!question.kind || question.kind === 'choice') && (
              <div className="asx-q-group" role="radiogroup" aria-label={question.text}>
                {choicesFor(question).map(choice => {
                  const on = !typed[question.id]?.trim() && picked[question.id] === choice.value;
                  return (
                    <button key={choice.value} type="button" role="radio" aria-checked={on} className="asx-q-row"
                      onClick={() => { setPicked(state => ({ ...state, [question.id]: choice.value })); setTyped(state => ({ ...state, [question.id]: '' })); setDates(state => ({ ...state, [question.id]: '' })); }}>
                      <span className="asx-q-row-text">{choice.label}{choice.hint && <small>{choice.hint}</small>}</span><span className="asx-q-tick" aria-hidden="true" />
                    </button>
                  );
                })}
                {question.calendar && (
                  <label className={`asx-q-row is-typed${dates[question.id] ? ' is-on' : ''}`}>
                    <span className="asx-q-row-text">{tr("หรือเลือกวัน")}</span>
                    <input type="date" className="asx-q-input asx-q-date" aria-label={tr("เลือกวัน")} value={dates[question.id] ?? ''}
                      onChange={event => { const value = event.target.value; setDates(state => ({ ...state, [question.id]: value })); if (value) { setPicked(state => ({ ...state, [question.id]: '' })); setTyped(state => ({ ...state, [question.id]: '' })); } }} />
                  </label>
                )}
                {(question.allowText || wht) && (
                  <label className={`asx-q-row is-typed${typed[question.id]?.trim() ? ' is-on' : ''}`}>
                    <span className="asx-q-row-text">{wht ? tr("อัตราอื่น") : question.options.length ? tr("หรือพิมพ์เอง") : tr("พิมพ์คำตอบ")}</span>
                    <input className="asx-q-input" value={typed[question.id] ?? ''} maxLength={wht ? 6 : 200} aria-label={wht ? tr("อัตราหัก ณ ที่จ่ายอื่น (%)") : question.text}
                      inputMode={wht ? 'decimal' : undefined} placeholder={wht ? '10' : question.placeholder || undefined}
                      onChange={event => setTyped(state => ({ ...state, [question.id]: wht ? event.target.value.replace(/[^\d.]/g, '') : event.target.value }))}
                      onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
                    {wht && <span aria-hidden="true">%</span>}
                  </label>
                )}
              </div>
            )}
            {wht && <p className="asx-q-hint">{tr("ไม่แน่ใจ ดูได้ในหนังสือรับรอง 50 ทวิ ที่ลูกค้าให้")}</p>}
          </fieldset>
          );
        })}
      </div>
      <div className="asx-rcard-actions">
        <button type="button" className="asx-pill-btn is-primary" onClick={submit} disabled={!ready || done}>
          {done ? <><Check size={14} />{tr("ส่งคำตอบแล้ว")}</> : <><Send size={14} />{tr("ส่งคำตอบ")}</>}
        </button>
        {!done && total > 1 && <p className="asx-rcard-note">{tr("ตอบแล้ว {0} จาก {1} ข้อ", answeredCount, total)}</p>}
      </div>
    </div>
  );
}

/** Changing the account's name (owner, 2026-10-27: "อิงชื่อตามชื่อ account ... ให้มันเอาการ์ดมาแล้วก็ให้กรอกชื่อใหม่"): the
 *  name is typed or checked here and saved through the profile API, as in Settings; เลขา then calls the user by it.
 *  A sample answer changes nothing. */
function Rename({ card }: { card: RenameCard }) {
  const live = React.useContext(LiveContext);
  const [name, setName] = React.useState(card.suggested || card.current);
  const [state, setState] = React.useState<'pending' | 'working' | 'done' | 'failed' | 'cancelled'>('pending');
  const [problem, setProblem] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState('');
  const save = async () => {
    const value = name.trim();
    if (value.length < 2 || value.length > 60) { setProblem(tr("ชื่อต้องมี 2–60 ตัวอักษร")); return; }
    setProblem(null);
    if (!live) { setSaved(value); setState('done'); return; }
    setState('working');
    try { setSaved(await saveAccountName(value)); setState('done'); }
    catch (error) { setProblem((error as Error)?.message || tr("บันทึกชื่อไม่สำเร็จ")); setState('failed'); }
  };
  const status: CardState = state === 'done' ? { tone: 'done', text: tr("บันทึกแล้ว") } : state === 'working' ? { tone: 'busy', text: tr("กำลังบันทึก") }
    : state === 'cancelled' ? { tone: 'muted', text: tr("ยกเลิกแล้ว") } : state === 'failed' ? { tone: 'failed', text: tr("ไม่สำเร็จ") } : { tone: 'wait', text: tr("รอบันทึก") };
  return (
    <div className="asx-rcard is-rename">
      <Head icon={UserRound} title={tr("ชื่อบัญชี")} state={status} />
      {state === 'done' ? <>
        <Rows rows={[{ label: tr("ชื่อที่ใช้ในบัญชี"), value: saved }]} />
        <div className="asx-rcard-result is-done" role="status"><p>{live ? tr("บันทึกชื่อแล้ว ต่อไปเลขากระรอกจะเรียกตามชื่อนี้") : tr("บันทึกแล้ว (ตัวอย่าง) · ยังไม่มีการเปลี่ยนแปลงข้อมูลจริง")}</p></div>
      </> : state === 'cancelled' ? (
        <div className="asx-rcard-result is-cancelled" role="status"><p>{tr("ไม่เปลี่ยนชื่อ ใช้ชื่อเดิมต่อไป")}</p></div>
      ) : <>
        {card.current && card.current !== name.trim() && <Rows rows={[{ label: tr("ชื่อตอนนี้"), value: card.current }]} />}
        <div className="asx-edit-list">
          <label className="asx-edit-row">
            <span>{tr("ชื่อที่ใช้ในบัญชี")}</span>
            <input type="text" value={name} maxLength={60} autoComplete="name" disabled={state === 'working'} placeholder={tr("พิมพ์ชื่อใหม่")}
              onChange={event => { setName(event.target.value); setProblem(null); }}
              onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void save(); } }} />
          </label>
        </div>
        <p className="asx-edit-note">{tr("ชื่อนี้จะแสดงในแอป ในทีม และเป็นชื่อที่เลขากระรอกใช้เรียกคุณ")}</p>
        {problem && <p className="asx-edit-problem" role="alert"><AlertCircle size={14} />{problem}</p>}
        <div className="asx-rcard-actions">
          <button type="button" className="asx-pill-btn is-primary" onClick={() => void save()} disabled={state === 'working' || name.trim().length < 2}>
            {state === 'working' && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}{state === 'working' ? tr("กำลังบันทึก") : tr("บันทึกชื่อ")}
          </button>
          {state !== 'working' && <div className="asx-rcard-secondary">
            <button type="button" className="asx-pill-btn" onClick={() => setState('cancelled')}>{tr("ยกเลิก")}</button>
          </div>}
        </div>
      </>}
    </div>
  );
}

/**
 * Keep the file sent in the chat in the document vault (owner, 2026-10-31: "ส่งสลิปเข้าแชท แล้วน้องแนบเข้าโปรเจกต์นั้น
 * ได้เลย"). The button opens the vault's own upload window with the file, its type and its job or expense filled in,
 * so the free-account limit, the job picker and the saved screen are the vault's own. A file from before a reload is
 * gone from memory: the card asks for it again. A sample answer changes nothing.
 */
const ATTACHED_KEY = (id: string) => `krarok.chatAttach.${id}`;
function Attach({ card, onNavigate }: { card: AttachCard; onNavigate: (path: string) => void }) {
  const live = React.useContext(LiveContext);
  const [state, setState] = React.useState<'pending' | 'opened' | 'done' | 'missing' | 'cancelled'>(() => {
    try { return localStorage.getItem(ATTACHED_KEY(card.id)) === 'done' ? 'done' : 'pending'; } catch { return 'pending'; }
  });
  React.useEffect(() => {
    const onAttached = (event: Event) => {
      if ((event as CustomEvent<{ requestId?: string }>).detail?.requestId !== card.id) return;
      setState('done');
      try { localStorage.setItem(ATTACHED_KEY(card.id), 'done'); } catch { /* the card still shows it for this visit */ }
    };
    window.addEventListener(VAULT_ATTACHED_EVENT, onAttached);
    return () => window.removeEventListener(VAULT_ATTACHED_EVENT, onAttached);
  }, [card.id]);
  const forExpense = card.fileKind === 'expense';
  const target = forExpense ? card.expenseName : card.jobName;
  const open = () => {
    if (!live) { setState('done'); return; }
    const prepared = chatFileFor(card.fileName || undefined);
    if (!prepared) { setState('missing'); return; }
    const detail: VaultAttachRequest = { requestId: card.id, kind: card.fileKind, file: asFile(prepared),
      jobId: card.jobId, jobName: card.jobName, expenseId: card.expenseId, expenseName: card.expenseName };
    window.dispatchEvent(new CustomEvent(VAULT_ATTACH_EVENT, { detail }));
    setState('opened');
  };
  const status: CardState = state === 'done' ? { tone: 'done', text: tr("แนบแล้ว") } : state === 'cancelled' ? { tone: 'muted', text: tr("ไม่แนบ") }
    : state === 'missing' ? { tone: 'failed', text: tr("ไม่พบไฟล์") } : { tone: 'wait', text: tr("รอแนบ") };
  return (
    <div className="asx-rcard is-attach" data-testid="chat-attach-card">
      <Head icon={FolderOpen} title={tr("แนบเข้าคลังเอกสาร")} state={status} />
      <Rows rows={[
        { label: tr("ประเภท"), value: tr(VAULT_KIND_LABEL[card.fileKind]) },
        ...(card.fileName ? [{ label: tr("ไฟล์"), value: card.fileName }] : []),
        { label: forExpense ? tr("รายจ่าย") : tr("งาน"), value: target ? (card.client && !forExpense ? `${target} · ${card.client}` : target) : tr("เลือกในหน้าต่างแนบไฟล์") },
      ]} />
      {state === 'done' ? (
        <div className="asx-rcard-result is-done" role="status">
          <p>{tr("เก็บไฟล์ไว้ในคลังเอกสารแล้ว")}</p>
          <button type="button" className="asx-pill-btn" onClick={() => onNavigate('/vault')}>{tr("ดูในคลังเอกสาร")}<ArrowUpRight size={14} aria-hidden="true" /></button>
        </div>
      ) : state === 'cancelled' ? (
        <div className="asx-rcard-result is-cancelled" role="status"><p>{tr("ไม่แนบไฟล์นี้ แนบเองได้ที่ คลังเอกสาร")}</p></div>
      ) : state === 'missing' ? (
        <div className="asx-rcard-result is-failed" role="alert"><p>{tr("ไฟล์นี้ไม่อยู่ในหน้านี้แล้ว ส่งไฟล์ในแชตอีกครั้ง แล้วกดแนบได้เลย")}</p></div>
      ) : (
        <div className="asx-rcard-actions">
          <button type="button" className="asx-pill-btn is-primary" onClick={open}>
            <FolderOpen size={14} aria-hidden="true" />{state === 'opened' ? tr("เปิดหน้าต่างแนบไฟล์อีกครั้ง") : tr("แนบเข้าคลังเอกสาร")}
          </button>
          <div className="asx-rcard-secondary">
            <button type="button" className="asx-pill-btn" onClick={() => setState('cancelled')}>{tr("ไม่ต้องแนบ")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

const DELETED_KEY = (id: string) => `krarok.vaultDeleted.${id}`;
const VAULT_SHOWN = 8;

/**
 * Files เลขา offers to delete from คลังเอกสาร (owner, 2026-12-05: "ให้เลขาลบสลิปได้เลย"): the list, then one ลบ button.
 * Nothing goes until it is pressed; the server deletes only this account's own files, and never a job or an expense.
 */
function VaultDelete({ card, onNavigate }: { card: VaultDeleteCard; onNavigate: (path: string) => void }) {
  const live = React.useContext(LiveContext);
  const [state, setState] = React.useState<'pending' | 'busy' | 'done' | 'failed' | 'cancelled'>(() => {
    try { return localStorage.getItem(DELETED_KEY(card.id)) === 'done' ? 'done' : 'pending'; } catch { return 'pending'; }
  });
  const [deleted, setDeleted] = React.useState(card.total);
  const [open, setOpen] = React.useState(false);
  const remove = async () => {
    if (!live) { setState('done'); return; }
    setState('busy');
    try {
      const account = getCurrentAccount();
      const reply = await apiJson<{ deleted: number }>('/api/assistant', { method: 'POST', ...(account ? { headers: { 'X-Account-ID': account } } : {}),
        body: JSON.stringify({ action: 'vault-delete', ids: card.files.map(file => file.id) }) });
      setDeleted(reply.deleted);
      setState('done');
      try { localStorage.setItem(DELETED_KEY(card.id), 'done'); } catch { /* the card still shows it for this visit */ }
    } catch { setState('failed'); }
  };
  const shown = open ? card.files : card.files.slice(0, VAULT_SHOWN);
  const status: CardState = state === 'done' ? { tone: 'done', text: tr("ลบแล้ว") } : state === 'cancelled' ? { tone: 'muted', text: tr("ไม่ลบ") }
    : state === 'busy' ? { tone: 'busy', text: tr("กำลังลบ") } : state === 'failed' ? { tone: 'failed', text: tr("ลบไม่สำเร็จ") } : { tone: 'wait', text: tr("รอยืนยัน") };
  return (
    <div className="asx-rcard is-vault-delete" data-testid="chat-vault-delete-card">
      <Head icon={Trash2} title={tr("ลบ {n} ไฟล์จากคลังเอกสาร", { n: card.total.toLocaleString() })} state={status} />
      <Rows rows={shown.map(file => ({ label: tr(VAULT_KIND_LABEL[file.fileKind as keyof typeof VAULT_KIND_LABEL] ?? 'อื่น ๆ'), value: file.recordName ? `${file.fileName} · ${file.recordName}` : file.fileName }))} />
      {card.files.length > VAULT_SHOWN && (
        <button type="button" className="asx-pill-btn" onClick={() => setOpen(value => !value)}>
          {open ? tr("ย่อรายการ") : tr("ดูอีก {n} ไฟล์", { n: (card.files.length - VAULT_SHOWN).toLocaleString() })}
        </button>
      )}
      {state === 'done' ? (
        <div className="asx-rcard-result is-done" role="status">
          <p>{tr("ลบ {n} ไฟล์ออกจากคลังเอกสารแล้ว งานและรายจ่ายยังอยู่ครบ", { n: deleted.toLocaleString() })}</p>
          <button type="button" className="asx-pill-btn" onClick={() => onNavigate('/vault')}>{tr("ดูคลังเอกสาร")}<ArrowUpRight size={14} aria-hidden="true" /></button>
        </div>
      ) : state === 'cancelled' ? (
        <div className="asx-rcard-result is-cancelled" role="status"><p>{tr("ไม่ได้ลบไฟล์ใด ไฟล์ทั้งหมดยังอยู่ในคลังเอกสาร")}</p></div>
      ) : (
        <>
          {state === 'failed' && <div className="asx-rcard-result is-failed" role="alert"><p>{tr("ลบไม่สำเร็จ ลองกดอีกครั้ง")}</p></div>}
          <p className="asx-rcard-note">{tr("ไฟล์ที่ลบแล้วกู้คืนไม่ได้ งานและรายจ่ายไม่ถูกลบ")}</p>
          <div className="asx-rcard-actions">
            <button type="button" className="asx-pill-btn is-primary" disabled={state === 'busy'} onClick={remove}>
              {state === 'busy' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
              {tr("ลบ {n} ไฟล์", { n: card.total.toLocaleString() })}
            </button>
            <div className="asx-rcard-secondary">
              <button type="button" className="asx-pill-btn" disabled={state === 'busy'} onClick={() => setState('cancelled')}>{tr("ไม่ลบ")}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Several cards waiting in one answer: one tap confirms them all (owner, 2026-10-28: "อะไรที่มันจะเยอะสามารถบอกน้องให้
 * น้องจัดการได้ทั้งหมด"). Each card is still confirmed on its own, with its own checks and state, one after another: ten
 * cards at once all found the same empty row in the person's sheet (owner, 2026-11-16: "ลำดับ 6 ซ้ำกัน").
 */
export function ConfirmAll({ cards, states, onConfirm }: { cards?: ChatCard[]; states: Record<string, ConfirmState | undefined>; onConfirm: (card: ConfirmCard) => Promise<void> | void }) {
  const [busy, setBusy] = React.useState(false);
  // Cards to pick one of (a money-in slip's jobs) are never confirmed together.
  const waiting = (cards ?? []).filter((card): card is ConfirmCard => isPendingConfirm(card, states[card.kind === 'confirm' ? card.id : ''] ?? 'pending') && !card.choice);
  if (waiting.length < 2 && !busy) return null;
  return (
    <button type="button" className="asx-pill-btn is-primary asx-confirm-all" disabled={busy} onClick={() => void inTurn(waiting, onConfirm, setBusy)}>
      {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
      {busy ? tr("กำลังบันทึกทีละรายการ") : tr("ยืนยันทั้งหมด {0} รายการ", waiting.length)}
    </button>
  );
}
async function inTurn(cards: ConfirmCard[], onConfirm: (card: ConfirmCard) => Promise<void> | void, setBusy: (busy: boolean) => void) {
  setBusy(true);
  try { for (const card of cards) await onConfirm(card); }
  finally { setBusy(false); }
}

const ENTRY_WORDS = { income: T("รายรับ"), expense: T("รายจ่าย"), job: T("งานรอรับเงิน") } as const;
const ENTRY_AMOUNT = ['จำนวนเงิน', 'มูลค่า', 'ยอดรับ', 'รับครั้งนี้'];
const cardAmount = (card: ConfirmCard) => {
  const value = Number(String(card.changes.find(row => ENTRY_AMOUNT.includes(row.label))?.value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(value) ? value : 0;
};
const bahtText = (value: number) => `฿${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/**
 * A message's cards. A paste of many records (cards tagged with their line and kind) is grouped the way the owner asked
 * (2026-11-16: "อันไหนที่เป็นรายจ่ายกับรายรับอ่ะมึงแยกกันหน่อย ... ลูกค้ามาเลื่อนดูสุดท้ายตาลายเอง"): รายรับ · รายจ่าย ·
 * งานรอรับเงิน, each with its count, total and own ยืนยัน; then ยืนยันทั้งหมด; the sheet last ("ชีตควรที่จะอยู่ด้านล่างสุด").
 */
export function CardsView({ cards, live, states, renderCard, onConfirm }: {
  cards?: ChatCard[]; live: boolean; states: Record<string, ConfirmState | undefined>;
  renderCard: (card: ChatCard, key: number) => React.ReactNode;
  onConfirm: (card: ConfirmCard) => Promise<void> | void;
}) {
  const list = cards ?? [];
  const entries = list.filter((card): card is ConfirmCard => card.kind === 'confirm' && Boolean(card.entry));
  // A money-in slip's jobs to pick from (owner, 2026-12-08: "เป็นเงินของโปรเจกต์ไหน"): one short block where the first was.
  const picks = (card: ChatCard): ConfirmCard[] | null => {
    if (card.kind !== 'confirm' || !card.choice?.label) return null;
    const group = list.filter((item): item is ConfirmCard => item.kind === 'confirm' && item.choice?.group === card.choice!.group && Boolean(item.choice?.label));
    return group[0] === card ? group : [];
  };
  if (entries.length < 2) return <>{list.map((card, at) => {
    const group = picks(card);
    if (!group) return renderCard(card, at);
    return group.length ? <PickGroup key={`pick-${at}`} cards={group} live={live} states={states} onConfirm={onConfirm} /> : null;
  })}{live && <ConfirmAll cards={list} states={states} onConfirm={onConfirm} />}</>;
  const groups = (['income', 'expense', 'job'] as const).map(kind => ({ kind, cards: entries.filter(card => card.entry!.kind === kind) })).filter(group => group.cards.length);
  return (
    <>
      {groups.map(group => <EntryGroup key={group.kind} kind={group.kind} cards={group.cards} live={live} states={states} onConfirm={onConfirm}
        renderCard={card => renderCard(card, list.indexOf(card))} />)}
      {list.map((card, at) => (card.kind === 'confirm' && card.entry ? null : renderCard(card, at)))}
      {live && <ConfirmAll cards={entries} states={states} onConfirm={onConfirm} />}
      {live && <SheetBatchPanel ids={entries.map(card => card.id)} states={states} />}
    </>
  );
}

const ENTRY_NAME = ['งาน', 'รายการ', 'ชื่องาน', 'ชื่อรายการ'];
const ENTRY_SKIP = [...ENTRY_NAME, ...ENTRY_AMOUNT, 'หมายเหตุ', 'หัก ณ ที่จ่าย'];
const SHORT_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortDay = (value: string) => value.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, year: string, month: string, day: string) => `${Number(day)} ${SHORT_MONTHS[Number(month) - 1]} ${Number(year) + 543}`);
/** One record's line in its group: its name, then what else the card says (day, client, payment), short. */
function entryLine(card: ConfirmCard): { name: string; detail: string } {
  const name = card.changes.find(row => ENTRY_NAME.includes(row.label))?.value || card.title;
  const detail = card.changes.filter(row => !ENTRY_SKIP.includes(row.label) && row.value && row.value !== '—')
    .slice(0, 3).map(row => (row.label === 'ลูกค้า' && row.value === 'ไม่ระบุ' ? tr("ไม่ระบุลูกค้า") : shortDay(row.value))).join(' · ');
  return { name, detail };
}
const ENTRY_STATE: Partial<Record<ConfirmState, string>> = { done: T("บันทึกแล้ว"), working: T("กำลังบันทึก"), failed: T("ไม่สำเร็จ"), cancelled: T("ยกเลิกแล้ว"), expired: T("หมดเวลา") };

function EntryGroup({ kind, cards, live, states, onConfirm, renderCard }: {
  kind: keyof typeof ENTRY_WORDS; cards: ConfirmCard[]; live: boolean; states: Record<string, ConfirmState | undefined>;
  onConfirm: (card: ConfirmCard) => Promise<void> | void; renderCard: (card: ConfirmCard) => React.ReactNode;
}) {
  const [busy, setBusy] = React.useState(false);
  // Short lines first, so ten or thirty records read at a glance; ดูและแก้ทีละใบ opens the full cards to check or change.
  const [open, setOpen] = React.useState(false);
  const stateOf = (card: ConfirmCard): ConfirmState => states[card.id] ?? (card.status === 'applied' ? 'done' : card.status === 'cancelled' ? 'cancelled' : card.status === 'expired' || card.status === 'stale' ? 'expired' : 'pending');
  const waiting = cards.filter(card => isPendingConfirm(card, states[card.id] ?? 'pending'));
  const total = cards.reduce((sum, card) => sum + cardAmount(card), 0);
  const word = tr(ENTRY_WORDS[kind]);
  return (
    <section className={`asx-entry-group is-${kind}`} aria-label={tr("{0} {1} รายการ", word, cards.length)} data-testid={`entry-group-${kind}`}>
      <header className="asx-entry-head">
        <span className="asx-entry-dot" aria-hidden="true" />
        <b>{tr("{0} {1} รายการ", word, cards.length)}</b>
        <span className="asx-entry-total">{tr("รวม {0}", bahtText(total))}</span>
      </header>
      {open ? cards.map(card => <React.Fragment key={card.id}>{renderCard(card)}</React.Fragment>) : (
        <ul className="asx-entry-rows">
          {cards.map(card => {
            const line = entryLine(card);
            const state = stateOf(card);
            return (
              <li key={card.id} className={`is-${state}`}>
                <span className="asx-entry-no">{card.entry?.line}</span>
                <span className="asx-entry-main"><b>{line.name}</b>{line.detail && <small>{line.detail}</small>}</span>
                <span className="asx-entry-side">
                  <span className="asx-entry-amount">{bahtText(cardAmount(card))}</span>
                  {ENTRY_STATE[state] && <small className="asx-entry-state">{state === 'done' && <Check size={12} aria-hidden="true" />}{tr(ENTRY_STATE[state]!)}</small>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="asx-entry-actions">
        {live && (waiting.length > 0 || busy) && (
          <button type="button" className="asx-pill-btn asx-entry-confirm" disabled={busy} onClick={() => void inTurn(waiting, onConfirm, setBusy)}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
            {busy ? tr("กำลังบันทึกทีละรายการ") : tr("ยืนยัน{0} {1} รายการ", word, waiting.length)}
          </button>
        )}
        <button type="button" className="asx-pill-btn" aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {open ? tr("ย่อเป็นรายการ") : tr("ดูและแก้ทีละใบ")}
        </button>
      </div>
    </section>
  );
}

const PICK_STATE: Partial<Record<ConfirmState, string>> = { done: T("บันทึกแล้ว"), working: T("กำลังบันทึก"), failed: T("ไม่สำเร็จ"), cancelled: T("ไม่ได้เลือก"), expired: T("หมดเวลา") };

/** The jobs a money-in slip may pay: tap the one it is; the others are withdrawn by the server (choices.ts). Typing what the
 *  income is in the chat saves it as new income instead (slipIncomeAnswer.ts). */
function PickGroup({ cards, live, states, onConfirm }: {
  cards: ConfirmCard[]; live: boolean; states: Record<string, ConfirmState | undefined>; onConfirm: (card: ConfirmCard) => Promise<void> | void;
}) {
  const stateOf = (card: ConfirmCard): ConfirmState => states[card.id] ?? (card.status === 'applied' ? 'done' : card.status === 'cancelled' ? 'cancelled' : card.status === 'expired' || card.status === 'stale' ? 'expired' : 'pending');
  const picked = cards.some(card => stateOf(card) === 'done');
  const busy = cards.some(card => stateOf(card) === 'working');
  const total = cards[0].choice?.total;
  const title = cards.length >= 2 ? tr("เป็นเงินของงานไหน") : tr("ใช่งานนี้ไหม");
  return (
    <section className="asx-entry-group is-income asx-pick" aria-label={title} data-testid="slip-pick">
      <header className="asx-entry-head">
        <span className="asx-entry-dot" aria-hidden="true" />
        <b>{title}</b>
        {total ? <span className="asx-entry-total">{tr("ยอดในสลิป {0}", bahtText(total))}</span> : null}
      </header>
      <ul className="asx-entry-rows">
        {cards.map(card => {
          const state = stateOf(card);
          const label = card.choice?.label || card.title;
          return (
            <li key={card.id} className={`is-${state}`}>
              <span className="asx-entry-main"><b>{label}</b>{card.choice?.detail && <small>{card.choice.detail}</small>}</span>
              <span className="asx-entry-side">
                {live && state === 'pending' && !picked ? (
                  <button type="button" className="asx-pill-btn is-primary asx-pick-btn" disabled={busy} aria-label={tr("เลือกงาน {0}", label)} onClick={() => void onConfirm(card)}>{tr("เลือก")}</button>
                ) : PICK_STATE[state] ? (
                  <small className="asx-entry-state">{state === 'done' && <Check size={12} aria-hidden="true" />}{tr(PICK_STATE[state]!)}</small>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="asx-pick-note">{picked ? tr("บันทึกรับเงินแล้ว") : tr("กดงานที่ใช่ได้งานเดียว ถ้าไม่ใช่งานไหน พิมพ์บอกว่าเป็นรายรับของอะไร")}</p>
    </section>
  );
}

export function ChatCardView({ live = false, ...props }: {
  card: ChatCard; confirmState?: ConfirmState; confirmedPath?: string; onConfirm: (card: ConfirmCard) => void; onCancel: (card: ConfirmCard) => void; onNavigate: (path: string) => void;
  onLineDue?: (action: LineDueAction, item: LineItem) => void;
  /** Answers to a questions card, sent as the user's next message; `answered` makes an older card read-only. */
  onAnswer?: (text: string) => void; answered?: boolean;
  /** Fields changed on a confirmation card: the card is prepared again and replaced. */
  onRevise?: (card: ConfirmCard, edits: Record<string, string>) => Promise<void>;
  /** Sends a message for the user, e.g. "prepare it again" on an expired confirmation. */
  onAsk?: (text: string) => void;
  /** A real answer, not sample data. */
  live?: boolean;
}) {
  return <LiveContext.Provider value={live}><CardBody {...props} /></LiveContext.Provider>;
}

function CardBody({ card, confirmState, confirmedPath, onConfirm, onCancel, onNavigate, onLineDue, onAnswer, answered, onRevise, onAsk }: {
  card: ChatCard; confirmState?: ConfirmState; confirmedPath?: string; onConfirm: (card: ConfirmCard) => void; onCancel: (card: ConfirmCard) => void; onNavigate: (path: string) => void;
  onLineDue?: (action: LineDueAction, item: LineItem) => void; onAnswer?: (text: string) => void; answered?: boolean;
  onRevise?: (card: ConfirmCard, edits: Record<string, string>) => Promise<void>; onAsk?: (text: string) => void;
}) {
  switch (card.kind) {
    case 'upgrade': return <Upgrade card={card} onNavigate={onNavigate} />;
    case 'navigation': return <button type="button" className="asx-pill-btn asx-feature-link" onClick={() => onNavigate(card.path)}>{card.label}<ArrowUpRight size={14} aria-hidden="true" /></button>;
    case 'project': return <Project card={card} onNavigate={onNavigate} />;
    case 'document': return <Document card={card} onNavigate={onNavigate} />;
    case 'client_link': return <DocumentClientLink card={card} onNavigate={onNavigate} />;
    case 'summary': return <Summary card={card} />;
    case 'money_chart': return <MoneyChart card={card} />;
    case 'confirm': return <Confirm key={card.id} card={card} state={confirmState ?? 'pending'} onConfirm={() => onConfirm(card)} onCancel={() => onCancel(card)} onAsk={onAsk} confirmedPath={confirmedPath} onNavigate={onNavigate} onRevise={onRevise} />;
    case 'line': return <LineCard card={card.card} onDue={onLineDue} onOpen={onNavigate} />;
    case 'questions': return <Questions card={card} onAnswer={onAnswer} answered={answered} />;
    case 'official_link': return <OfficialLink card={card} />;
    case 'sources': return <Sources card={card} />;
    case 'message_draft': return <MessageDraft card={card} />;
    case 'rename': return <Rename card={card} />;
    case 'attach': return <Attach card={card} onNavigate={onNavigate} />;
    case 'vault_delete': return <VaultDelete card={card} onNavigate={onNavigate} />;
    case 'sheet_ask': return <SheetAskCardView card={card} />;
  }
}
