import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { aiConfig } from '../backend/src/ai/config';
import { memoryStores, runAssistant, type AssistantRequest } from '../backend/src/ai/gateway';
import { buildSystemPrompt, type PromptSlots } from '../backend/src/ai/prompt';
import { emptyUsage, type AssistantCard, type Provider, type ProviderName, type ProviderRequest, type ToolCall, type ToolOutcome } from '../backend/src/ai/types';
import type { UserRow } from '../backend/src/services/lineAssistant';
import { businessCalc, estimatePersonalIncomeTax, type TaxEstimate } from '../backend/src/ai/accounting/calc';
import { accountingTopics, turnTopics } from '../backend/src/ai/accounting/intent';
import { ACCOUNTING_KNOWLEDGE } from '../backend/src/ai/accounting/knowledge';
import { OFFICIAL_LINKS, isOfficialUrl } from '../backend/src/ai/accounting/officialLinks';
import { accountingEnabled, selectAccountingReference } from '../backend/src/ai/accounting/reference';
import { SOURCES } from '../backend/src/ai/accounting/sources';
import { TAX_RULES, taxYearOf } from '../backend/src/ai/accounting/taxRules';
import { ACCOUNTING_TOOLS, executeAccountingTool } from '../backend/src/ai/accounting/tools';

// Accounting Brain & Tax Navigator (owner's brief, 2026-10-26). Expected tax figures are worked by hand from the
// Revenue Department's ภ.ง.ด.90 guide for tax year 2568 (brackets, expense rates, allowances, the 0.5% minimum tax).

const estimate = (input: Parameters<typeof estimatePersonalIncomeTax>[0]) => {
  const result = estimatePersonalIncomeTax(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result as TaxEstimate;
};

test('tax: a freelancer with business income, flat expenses, allowances and withheld tax gets a refund', () => {
  const result = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(8)', amount: 600_000 }],
    allowances: [{ id: 'social_security', amount: 9_000 }, { id: 'life_insurance', amount: 20_000 }], whtCredit: 18_000 });
  assert.equal(result.expenses, 360_000); // 60% flat
  assert.equal(result.after_expenses, 240_000);
  assert.equal(result.total_allowances, 89_000); // 60,000 + 9,000 + 20,000
  assert.equal(result.net_income, 151_000);
  assert.equal(result.progressive.tax, 50); // 1,000 at 5%
  assert.equal(result.minimum_tax.applies, true);
  assert.equal(result.minimum_tax.amount, 3_000); // 0.5% of 600,000, not over 5,000 so not used
  assert.equal(result.minimum_tax.used, false);
  assert.equal(result.assessed_tax, 50);
  assert.equal(result.overpaid, 17_950);
  assert.equal(result.due, 0);
  assert.equal(result.filing.form, 'ภ.ง.ด.90');
  assert.equal(result.filing.over_threshold, true);
  assert.equal(result.filing.internet_deadline, '8 เมษายน 2569');
});

test('tax: 40(1)+(2) share one 100,000 deduction; progressive brackets add up', () => {
  const result = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(2)', amount: 1_000_000 }] });
  assert.equal(result.expenses, 100_000);
  assert.equal(result.net_income, 840_000);
  assert.equal(result.progressive.tax, 83_000); // 7,500 + 20,000 + 37,500 + 18,000
  assert.equal(result.minimum_tax.amount, 5_000); // exactly 5,000: method 1 applies
  assert.equal(result.assessed_tax, 83_000);
  assert.match(result.filing.installments ?? '', /3 งวด/);
  const both = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(1)', amount: 150_000 }, { type: '40(2)', amount: 150_000 }] });
  assert.equal(both.expenses, 100_000, 'the cap is shared, not 100,000 each');
});

test('tax: the minimum tax wins when actual expenses leave little net income', () => {
  const result = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(8)', amount: 2_000_000, method: 'actual', actualExpense: 1_900_000 }] });
  assert.equal(result.progressive.tax, 0);
  assert.equal(result.minimum_tax.amount, 10_000);
  assert.equal(result.minimum_tax.used, true);
  assert.equal(result.assessed_tax, 10_000);
});

test('tax: wages only file ภ.ง.ด.91; performers, insurance, RMF and donations follow their caps', () => {
  const wages = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(1)', amount: 300_000 }] });
  assert.equal(wages.filing.form, 'ภ.ง.ด.91');
  assert.equal(wages.filing.threshold, 120_000);
  assert.equal(wages.net_income, 140_000);
  assert.equal(wages.assessed_tax, 0);
  assert.equal(wages.minimum_tax.applies, false);
  const performer = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(8)', amount: 1_000_000, kind: 'performer' }] });
  assert.equal(performer.expenses, 460_000); // 60% of 300,000 + 40% of 700,000
  // ประณีตศิลปกรรม deducts 60% from tax year 2568 (cabinet 19 Aug 2568); other 40(6) professions stay at 30%.
  const fineArt = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(6)', amount: 400_000, kind: 'fine_art' }] });
  assert.equal(fineArt.expenses, 240_000);
  const lawyer = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(6)', amount: 400_000, kind: 'other' }] });
  assert.equal(lawyer.expenses, 120_000);
  const unnamed = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(6)', amount: 400_000 }] });
  assert.equal(unnamed.expenses, 120_000);
  assert.ok(unnamed.assumptions.some(note => note.includes('ประณีตศิลปกรรม')), 'asks whether the work is fine art');
  const insured = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(8)', amount: 500_000 }],
    allowances: [{ id: 'life_insurance', amount: 90_000 }, { id: 'health_insurance', amount: 25_000 }, { id: 'rmf', amount: 200_000 }] });
  const allowed = Object.fromEntries(insured.allowances.map(row => [row.id, row.allowed]));
  assert.equal(allowed.life_insurance, 90_000);
  assert.equal(allowed.health_insurance, 10_000, 'life and health together stop at 100,000');
  assert.equal(allowed.rmf, 150_000, '30% of assessable income');
  const donor = estimate({ taxYear: 2568, status: 'single', incomes: [{ type: '40(2)', amount: 320_000 }], donationsGeneral: 20_000 });
  // 320,000 - 100,000 - 60,000 = 160,000; 10% = 16,000
  assert.equal(donor.donations, 16_000);
  assert.equal(donor.net_income, 144_000);
});

test('tax: years are checked, 2569 is carried with its warnings, unknown allowances are not guessed', () => {
  assert.equal(estimatePersonalIncomeTax({ taxYear: 2560, status: 'single', incomes: [{ type: '40(8)', amount: 1 }] }).ok, false);
  assert.equal(estimatePersonalIncomeTax({ taxYear: 2568, status: 'single', incomes: [] }).ok, false);
  const carried = estimate({ taxYear: 2569, status: 'married', incomes: [{ type: '40(8)', amount: 100_000, firstHalf: 50_000 }], allowances: [{ id: 'easy_e_receipt', amount: 50_000 }] });
  assert.equal(carried.rules, 'carried');
  assert.equal(carried.filing.internet_deadline, null);
  assert.equal(carried.filing.over_threshold, 'depends_on_spouse');
  assert.equal(carried.filing.half_year?.required, 'depends_on_spouse');
  assert.ok(carried.not_computed.some(line => line.startsWith('easy_e_receipt')), 'a 2568-only deduction is not applied to 2569');
  assert.ok(carried.warnings.length >= 2);
  assert.equal(taxYearOf(2025), 2568);
  assert.equal(taxYearOf(2569), 2569);
  assert.equal(taxYearOf(undefined, new Date('2026-10-26T00:00:00Z')), 2569);
  assert.equal(taxYearOf(2030), undefined);
});

test('tax rules: brackets rise, every source was read, 2568 is verified', () => {
  for (const rules of Object.values(TAX_RULES)) {
    const tops = rules.brackets.map(bracket => bracket.upTo ?? Infinity);
    assert.deepEqual(tops, [...tops].sort((a, b) => a - b));
    for (const id of rules.sources) assert.ok(SOURCES[id], id);
  }
  assert.equal(TAX_RULES[2568].status, 'verified');
  assert.equal(TAX_RULES[2568].brackets[0].upTo, 150_000);
  assert.equal(TAX_RULES[2568].minimumTax.from, 120_000);
});

test('business arithmetic is exact: margin vs markup, VAT and withholding, break-even, discounts', () => {
  const price = businessCalc({ kind: 'price_for_margin', cost: 7_000, margin_percent: 30, wht_percent: 3, vat: true }) as Record<string, number>;
  assert.equal(price.price_before_vat, 10_000);
  assert.equal(price.markup_percent, 42.86);
  assert.equal(price.vat_7_percent, 700);
  assert.equal(price.withheld_by_client, 300);
  assert.equal(price.cash_received, 10_400);
  const even = businessCalc({ kind: 'break_even', fixed_costs: 30_000, price_per_unit: 1_000, variable_cost_per_unit: 400 }) as Record<string, number>;
  assert.equal(even.units_to_break_even, 50);
  assert.equal(even.revenue_to_break_even, 50_000);
  const discount = businessCalc({ kind: 'discount', price: 10_000, cost: 7_000, discount_percent: 10 }) as Record<string, number>;
  assert.equal(discount.profit_after, 2_000);
  assert.equal(discount.sales_needed_for_same_profit, 1.5);
  assert.equal((businessCalc({ kind: 'break_even', fixed_costs: 1, price_per_unit: 100, variable_cost_per_unit: 100 }) as { ok: boolean }).ok, false);
  assert.equal((businessCalc({ kind: 'price_for_margin', cost: 1, margin_percent: 100 }) as { ok: boolean }).ok, false);
});

test('intent: accounting questions are found; ordinary app work and small talk are not', () => {
  for (const [text, topic] of [
    ['หัก ณ ที่จ่าย 3% คืออะไร', 'wht'], ['50 ทวิใช้ขอคืนภาษีได้ไหม', 'wht'], ['ทำไมเดือนนี้กำไรแต่เงินไม่เหลือเลย', 'cashflow'],
    ['ยื่นภาษีออนไลน์ยังไง', 'filing'], ['ต้องจด VAT ไหม รายได้ 2 ล้าน', 'vat'], ['ควรตั้งราคาเท่าไหร่ถ้าต้นทุน 7000', 'pricing'],
    ['เดบิตเครดิตคืออะไร', 'concepts'], ['ใบเสร็จกับใบกำกับภาษีต่างกันยังไง', 'documents'], ['ช่วยตรวจข้อมูลว่ามีรายการซ้ำไหม', 'audit'],
    ['ขอคืนภาษีได้เมื่อไหร่', 'refund'], ['Do I need to file income tax?', 'pit'],
    ['เดือนหน้าน่าจะมีเงินเข้าเท่าไหร่', 'cashflow'], ['เงินจะเข้าสัปดาห์หน้าเท่าไหร่', 'cashflow'],
  ] as const) assert.ok(accountingTopics(text).includes(topic), `${text} → ${topic}: ${accountingTopics(text)}`);
  for (const text of ['เพิ่มงาน 5,000 บาท หัก 3%', 'ออกใบเสนอราคาให้บริษัท ABC รวม VAT', 'วันนี้กินไรดี', 'สรุปเดือนนี้', 'บันทึกรายจ่ายค่าเน็ต 599']) {
    assert.deepEqual(accountingTopics(text), [], text);
  }
  assert.deepEqual(turnTopics('แล้วถ้าโสดล่ะ', [{ role: 'user', text: 'ต้องยื่นภาษีไหม' }, { role: 'assistant', text: '...' }]).includes('filing'), true);
  assert.deepEqual(turnTopics('ok', []), []);
});

test('reference: only on accounting messages, short, with the guide and sources; on for admins first', () => {
  const selection = selectAccountingReference('50 ทวิคืออะไร ใช้ขอคืนภาษีได้ไหม');
  assert.ok(selection);
  assert.ok(selection.entryIds.includes('m08.wht_50tawi'));
  assert.ok(selection.entryIds.length <= 2);
  assert.match(selection.text, /HOW TO USE/);
  assert.match(selection.text, /กรมสรรพากร/);
  assert.ok(selection.text.length < 4_000, `reference length ${selection.text.length}`);
  assert.equal(selectAccountingReference('สวัสดีครับ'), undefined);
  assert.equal(accountingEnabled('admin', 'admin'), true);
  assert.equal(accountingEnabled('admin', 'pro'), false);
  assert.equal(accountingEnabled(undefined, 'pro'), false);
  assert.equal(accountingEnabled('all', 'pro'), true);
  assert.equal(accountingEnabled('off', 'admin'), false);
  assert.equal(aiConfig({}).accounting, 'admin');
  assert.equal(aiConfig({ AI_ACCOUNTING: 'ALL' }).accounting, 'all');
  assert.equal(aiConfig({ AI_ACCOUNTING: 'nonsense' }).accounting, 'admin');
});

test('knowledge: every entry is sourced, short and Thai-jurisdiction; official links are official', () => {
  const ids = new Set<string>();
  for (const entry of ACCOUNTING_KNOWLEDGE) {
    assert.ok(!ids.has(entry.id), entry.id); ids.add(entry.id);
    assert.ok(entry.sources.length && entry.sources.every(id => SOURCES[id]), entry.id);
    assert.ok(entry.text.length <= 1_400, `${entry.id} ${entry.text.length}`);
    assert.equal(entry.jurisdiction, 'TH');
  }
  for (const link of Object.values(OFFICIAL_LINKS)) assert.ok(isOfficialUrl(link.url), link.id);
  for (const source of Object.values(SOURCES)) assert.match(source.url, /^https:\/\//);
  assert.equal(isOfficialUrl('https://rd.go.th.evil.example/'), false);
  assert.equal(isOfficialUrl('http://www.rd.go.th/'), false);
});

const account = (): UserRow => ({
  user_id: '77777777-7777-4777-8777-777777777777', statuses: [], goals: [], settings: { monthlyExpense: 9_000 } as never,
  expenses: [
    { id: 'e1', name: 'ค่าเน็ต', category: 'Fixed', amount: 599, date: '2026-10-01' },
    { id: 'e2', name: 'ค่าเน็ต', category: 'Fixed', amount: 599, date: '2026-10-01' },
    { id: 'e3', name: 'ค่าเช่า', category: 'Fixed', amount: 5000, date: '2026-12-01' },
  ] as never,
  jobs: [
    { id: 'j1', name: 'ตัดต่อคลิป', client: 'บริษัท ก', value: 10_000, received: 0, pending: 9_700, status: 'pending', creditTerm: 30, payDate: '2026-11-10', startDate: '2026-10-01', whtRate: 3, whtAmount: 300 },
    { id: 'j2', name: 'ตัดต่อคลิป', client: 'บริษัท ก', value: 10_000, received: 0, pending: 9_700, status: 'pending', creditTerm: 30, payDate: '2026-11-10', startDate: '2026-10-02', whtRate: 3, whtAmount: 30 },
    { id: 'j3', name: 'ถ่ายภาพ', client: 'ร้าน ข', value: 5_000, received: 0, pending: 5_000, status: 'pending', creditTerm: 0, payDate: '2026-10-01', startDate: '2026-09-20', whtRate: 0 },
    { id: 'j4', name: 'ออกแบบโลโก้', client: 'คุณ ค', value: 8_000, received: 8_000, pending: 0, status: 'done', creditTerm: 0, payDate: '2025-05-10', whtRate: 0 },
  ] as never,
});
const NOW = new Date('2026-10-26T03:00:00Z');

test('tool schemas: every enum is a list of strings (Gemini refuses numbers in an enum)', () => {
  const walk = (node: unknown, path: string): void => {
    if (!node || typeof node !== 'object') return;
    const value = node as Record<string, unknown>;
    if (Array.isArray(value.enum)) assert.ok(value.enum.every(item => typeof item === 'string'), `${path}.enum`);
    for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`);
  };
  for (const tool of ACCOUNTING_TOOLS) walk(tool.parameters, tool.name);
});

test('tools: checks, forecast, app receipts and official link cards read only this account', () => {
  const check = executeAccountingTool('accounting_check', {}, account(), NOW).result as { findings: { kind: string; record: string }[] };
  const kinds = check.findings.map(finding => finding.kind);
  assert.ok(kinds.includes('possible_duplicate_job'));
  assert.ok(kinds.includes('wht_mismatch'));
  assert.ok(kinds.includes('possible_duplicate_expense'));
  assert.ok(kinds.includes('expense_in_future'));
  assert.ok(check.findings.every(finding => !/\bj\d\b|\be\d\b/.test(finding.record)), 'names, never record IDs');
  const forecast = executeAccountingTool('cash_forecast', { days: 30 }, account(), NOW).result as Record<string, unknown> & { scenarios: Record<string, { net: number }> };
  assert.equal(forecast.expected_in_window, 19_400); // two jobs due 10 Nov, net of 3%
  assert.equal(forecast.overdue_now, 5_000);
  assert.equal(forecast.budgeted_spending, 9_000);
  assert.equal(forecast.scenarios.base.net, 10_400);
  assert.equal(forecast.scenarios.best.net, 15_400);
  assert.equal(forecast.scenarios.worst.net, 700);
  const receipts = executeAccountingTool('tax_estimate', { tax_year: 2568, use_app_receipts: true }, account(), NOW).result as Record<string, unknown> & { app_receipts: Record<string, number> };
  assert.equal(receipts.ok, false);
  assert.deepEqual(receipts.needs, ['income_type']);
  assert.equal(receipts.app_receipts.gross_before_withholding, 8_000);
  const links = executeAccountingTool('official_link', { ids: ['efiling', 'refund_status', 'nope', 'efiling'] }, account(), NOW);
  assert.deepEqual(links.extraCards?.map(card => (card as { id: string }).id), ['efiling', 'refund_status']);
  assert.ok(links.extraCards?.every(card => card.kind === 'official_link' && isOfficialUrl(card.url)));
  assert.equal((executeAccountingTool('official_link', { ids: ['https://evil.example'] }, account(), NOW).result as { ok: boolean }).ok, false);
});

// The gateway with an offline provider: the reference and tools appear only for an admin's accounting question.
const config = (extra: Record<string, string> = {}) => aiConfig({ AI_ENABLED: 'true', GEMINI_API_KEY: 'offline-gemini', OPENAI_API_KEY: 'offline-openai',
  AI_CHAT_MODEL: 'gemini-3.5-flash-lite', AI_ACTION_MODEL: 'gemini-3.5-flash-lite', ANTHROPIC_API_KEY: 'offline-anthropic', AI_SMART_MODEL: 'claude-sonnet-5-5', ...extra });
async function ask(text: string, plan: AssistantRequest['plan'], tool?: ToolCall, extra: Record<string, string> = {}) {
  const sent: ProviderRequest[] = [];
  const outcomes: ToolOutcome[] = [];
  const provider = (name: ProviderName): Provider => ({ name, async run(request) {
    sent.push(request);
    const cards: AssistantCard[] = [];
    if (tool && request.tools.some(item => item.name === tool.name)) {
      const outcome = await request.execute(tool);
      outcomes.push(outcome);
      if (outcome.extraCards) cards.push(...outcome.extraCards);
    }
    return { provider: name, model: request.model, text: 'รับทราบครับ', usage: emptyUsage(), toolCalls: [], cards, steps: 1 };
  } });
  const reply = await runAssistant({ user: account(), plan, text }, {
    config: config(extra), ...memoryStores(), now: NOW,
    providers: { gemini: provider('gemini'), anthropic: provider('anthropic'), openai: provider('openai') },
    fetchImpl: async () => { throw new Error('network access forbidden in accounting wiring tests'); },
  });
  return { reply, sent, outcomes };
}

test('gateway: an admin\'s tax question gets the reference and the tools; a Pro account and small talk do not', async () => {
  const admin = await ask('ปีภาษี 2568 ต้องเสียภาษีเท่าไหร่ ถ้ามีรายได้ฟรีแลนซ์ 600,000', 'admin', { id: 't1', name: 'tax_estimate', args: { tax_year: 2568, incomes: [{ type: '40(8)', amount: 600_000 }] } });
  assert.match(admin.sent[0].system, /ACCOUNTING REFERENCE/);
  assert.ok(admin.sent[0].system.indexOf('ACCOUNTING REFERENCE (') < admin.sent[0].system.indexOf('ACCOUNT CONTEXT (saved data'));
  assert.ok(admin.sent[0].system.indexOf('FOUNDER') < 0 || admin.sent[0].system.indexOf('FOUNDER (') < admin.sent[0].system.indexOf('ACCOUNTING REFERENCE ('));
  assert.ok(admin.sent[0].tools.some(item => item.name === 'tax_estimate'));
  // 600,000 − 60% = 240,000 − 60,000 personal = 180,000 net → 30,000 at 5% = 1,500 (0.5% minimum tax 3,000 ≤ 5,000)
  assert.equal((admin.outcomes[0].result as { assessed_tax: number }).assessed_tax, 1_500);
  const pro = await ask('ปีภาษี 2568 ต้องเสียภาษีเท่าไหร่', 'pro');
  assert.doesNotMatch(pro.sent[0].system, /ACCOUNTING REFERENCE/);
  assert.ok(!pro.sent[0].tools.some(item => ACCOUNTING_TOOLS.some(tool => tool.name === item.name)));
  const smallTalk = await ask('วันนี้อากาศดีจัง', 'admin');
  assert.doesNotMatch(smallTalk.sent[0].system, /ACCOUNTING REFERENCE/);
  assert.ok(!smallTalk.sent[0].tools.some(item => item.name === 'tax_estimate'));
  const opened = await ask('ยื่นภาษีออนไลน์ยังไง', 'pro', { id: 't2', name: 'official_link', args: { ids: ['efiling'] } }, { AI_ACCOUNTING: 'all' });
  const auto = await ask('ขอคืนภาษีต้องทำยังไง', 'admin');
  assert.deepEqual(auto.reply.cards.filter(card => card.kind === 'official_link').map(card => (card as { id: string }).id), ['refund_status'], 'the official site is attached by rule');
  const notAdmin = await ask('ขอคืนภาษีต้องทำยังไง', 'pro');
  assert.equal(notAdmin.reply.cards.filter(card => card.kind === 'official_link').length, 0);
  assert.match(opened.sent[0].system, /ACCOUNTING REFERENCE/);
  assert.ok(opened.reply.cards.some(card => card.kind === 'official_link'));
});

test('prompt: without the accounting slot the prompt is byte-identical to the approved base (v16, v18–v21, v23, then v24)', () => {
  // Captured from the v16 buildSystemPrompt on 2026-10-26 with these exact slots; recaptured for secretary-v18 (owner,
  // 2026-10-27), whose only change is ACCOUNT NAME in place of the remembered PREFERRED NAME, and for secretary-v19
  // (owner, 2026-10-28): DELETING JOBS, SAVING AT ONCE, CARD AGAIN and MANY ITEMS added, and the confirmation rule names the go-ahead;
  // and for secretary-v20 (owner, 2026-10-28, fewer tokens): the rules for preparing changes go with the action route only,
  // the file rules with a file in the chat, and the past_work rule names PAST WORK. No rule removed. And secretary-v21
  // (same day): the document rules with a document in the chat, and the CLOSING LINE rule (a step of cards ends the turn);
  // secretary-v23 (same day): the feedback menu is called แจ้งปัญหา (was บอกเรา). secretary-v24 (owner, 2026-10-31): the
  // SELF rule added (เลขากระรอก never calls itself AI, never claims to be a person) and "AI" taken out of three lines that
  // เลขา could repeat about itself; no rule removed. Recaptured the same day when the vault and 50 ทวิ opened to everyone:
  // the existing launch-gated vault lines (file metadata, search_vault, wht_tracking) now appear; no wording changed.
  // secretary-v25 (owner, 2026-10-31): the action route adds the ใบ 50 ทวิ follow-up line (WHT50_RULES), and with a file the
  // FILES TO KEEP rule (attach_file); the chat route is unchanged. secretary-v28 (owner, 2026-11-04): CHECK FIRST added
  // right after SAVING AT ONCE (every card waits for แก้ไข / บันทึกงาน, or a typed บันทึกทั้งหมด); no rule removed.
  // secretary-v29 (owner, 2026-11-06): LINE TALK added after the LINE rules (LINE only); the app prompt is byte-identical.
  // secretary-v30 (owner, 2026-11-13): LINE TALK allows one emoji per reply in LINE (warm, never on serious or money-owed
  // replies); the app prompt is byte-identical.
  // secretary-v32 (owner, 2026-11-15): LINE list items name the record in full with its client (LINE only); the app
  // prompt is byte-identical.
  // secretary-v33 (owner, 2026-11-15): the slip rule (file rules, only with a file) asks for own_side and bank_text; both
  // prompts here are byte-identical.
  // secretary-v34 (owner, 2026-11-15: "กูรูเรื่องการเงิน"): MONEY GURU replaces EVERYDAY TALK (other topics briefly, every
  // reply ends on money), the offer rules and LINE TALK say so; both prompts recaptured, no other rule changed.
  const slots: PromptSlots[] = [
    { route: 'chat', plan: 'pro', nowLocal: '26 ต.ค. 2569 10:00', knowledge: 'K', accountContext: '{}', offer: 'O' },
    { route: 'action', plan: 'admin', nowLocal: '26 ต.ค. 2569 10:00', knowledge: 'K', accountContext: '{}', founder: 'F', channel: 'line' },
  ];
  // Recaptured 2026-11-20 when รายงาน opened to everyone: it leaves the "not open yet" list; no wording changed.
  // secretary-v35 (owner, 2026-12-03): talk the way the user talks, the limits kept; both prompts recaptured.
  // secretary-v36 (owner, 2026-12-03): LINE TALK says only what the message needs and records ask name and amount only.
  // secretary-v37 (owner, 2026-12-03): emoji where they add feeling, one in the app and up to two in LINE.
  // Recaptured 2026-12-03 when ภาษี opened (Plus and Pro): it leaves the "not open yet" list and tax_year_summary is offered; no wording changed.
  // secretary-v39 (owner, 2026-12-04): money in that is not work ("เงินแม่โอนให้") is recorded as รายรับอื่น, never refused; action prompt recaptured.
  // secretary-v40 (owner, 2026-12-05): กู/มึง back also when the learned TALK STYLE says the user usually talks that way; a chosen TALK MODE decides instead; both prompts recaptured.
  // secretary-v41 (owner, 2026-12-05): LINE TALK asks for one tidy message, a closing question as its own last line; LINE prompt recaptured.
  // secretary-v43 (owner, 2026-12-06): facts about one thing as a sentence then one line each, not a paragraph; both prompts recaptured.
  // secretary-v44 (owner, 2026-12-06): LINE TALK records a thing and its price at once and never writes the card mark; LINE prompt recaptured.
  // secretary-v49 (owner, 2026-12-06): more emoji (mood and the thing talked about, 📃 for a document), !!! and ??? now and then; both prompts recaptured.
  // secretary-v49 (owner, 2026-12-07): doubled letters only when the user is playful; both prompts recaptured.
  // secretary-v50 (owner, 2026-12-07): cash_position is a running total since the start, never this month's money, and not
  // called เงินสด without an opening amount; both prompts recaptured.
  // secretary-v52 (owner, 2026-12-07: "เพิ่มโลให้น้องเป็นโลกระรอก"): SQUIRREL WORLD; both prompts recaptured.
  // Recaptured 2026-12-07 when เป้าหมาย opened to every plan: goals join what เลขา reads and changes; no wording changed.
  // secretary-v53 (owner, 2026-12-09: a saved slip answered "กดบันทึกรับเงินได้เลย"): LINE's "[บันทึกแล้ว: …]" mark; the LINE prompt recaptured.
  // secretary-v54 (owner, 2026-12-10: "มันควรมี common sense ไว้ในการจัดหมวดหมู่"): categories and job types by common sense, a
  // new one when none fits, and a saved mark's id edits that record; the action prompt recaptured.
  // secretary-v55 (owner, 2026-12-10: "ทำไมไม่เป็นหมวดหมู่อาหารอย่างเดียว"): everyday food อาหาร, a meal with a client
  // อาหาร/รับรองลูกค้า, the closest category; the action prompt recaptured.
  // secretary-v56 (owner, 2026-12-10: "ถ้ากูขอต้องทำให้กูได้นะ ไอ้ส่งลิงก์ไว้เสนอราคามา"): a link for the client is search_documents
  // with client_link, never "cannot send a link"; both prompts recaptured.
  // secretary-v57 (owner, 2026-12-10: a signed quotation called unsigned, "มึงต้องบอกว่าโอเคใบเสนอราคานี้เซ็นแล้ว"): a signature
  // question is answered from client_status, never guessed; both prompts recaptured.
  // secretary-v58 (owner, 2026-12-11: "แจ้งเตือน 2:10 ... มันก็ไม่แจ้งเตือน"): REMINDER AT A TIME, a job's reminder with
  // remind_time at any minute, never said to be set before the card is confirmed; both prompts recaptured.
  // secretary-v59 (owner, 2026-12-11: "ตรงไหนที่มีคำว่ากระรอกตุนเงิน เปลี่ยนให้ครบทุกอัน"): the app is called Krarok, never by its
  // former name; both prompts recaptured, no rule changed.
  // secretary-v61 (owner, 2026-12-12: "แจ้งเตือน Calendar นัดประชุม ... ดูคิวว่างของเราได้ด้วย"): appointments with their own
  // tools and check_schedule for ว่างไหม; both prompts recaptured (as secretary-v61).
  // secretary-v62 (owner, 2026-12-12: "ถ้าตั้งไปแล้วต้องเตือน ... บางทีมันก็ไม่เตือน"): a new appointment is always reminded at
  // its time unless the user says otherwise; both prompts recaptured.
  // secretary-v68 (owner, 2026-12-12: a student's school work asked its price three times, then refused at 0 บาท): a dated
  // thing with no pay is an appointment, never asked a price or client; no time means 10:00; saved at once; both recaptured.
  // secretary-v69 (owner, 2026-12-14, a screenshot: "ขอยอดคิวอาร์ 2000" answered "จัดไปจ้า QR …" with no QR): เลขา never says a
  // payment QR was made; it points to "ขอ QR <ยอด>", which LINE's rules answer with the picture. Both recaptured.
  // secretary-v71 (owner, 2026-12-15, a screenshot: two jobs added up and a QR asked got "QR เลขาทำให้ไม่ได้ ไปพิมพ์ ขอ QR 11,800",
  // and a receipt "ออกให้ไม่ได้"): with payment_qr in its tools เลขา sends the QR itself; receipts join the document rules.
  // Both recaptured.
  // secretary-v72 (owner, 2026-12-15, a customer's chat: "ให้ใส่ข้อมูลของปล่อยจอย … มันจะให้กูกรอกเองให้ได้", "บอกให้แก้ … ไม่ยอม
  // แก้ให้"): a client the account already has is never asked about again; three or more new records go in one
  // propose_add_records call. The action prompt recaptured; the conversation prompt is byte-identical.
  // secretary-v73 (owner, 2026-12-15, option ค after a customer's loan list): personal lending is not looked after; one
  // line under the legal and tax rulings rule. Both recaptured.
  // secretary-v74 (owner, 2026-12-16, a page admin's commission saved as an expense): commission the user earns is money in.
  // The action prompt recaptured; the conversation prompt is byte-identical.
  // secretary-v75 (owner, 2026-12-16, "แก้ให้ถามก่อนเลย"): an earlier record this message does not ask about is asked about in
  // one line, never fixed in the same reply. The action prompt recaptured; the conversation prompt is byte-identical.
  // secretary-v79 (owner, 2026-12-21, "ตัดต่อวิดีโอ 700 บาท เข้าวันที่ 23" became a reminder of an older job's money): paid work
  // named with an amount is a new job; money still to receive is never an appointment. The action prompt recaptured; the
  // conversation prompt is byte-identical.
  // secretary-v80 (owner, 2026-12-23: "กูแค่ตั้งเตือนไว้ 15 ธันวาเฉยๆ"): a day said only for a reminder is never the delivery day.
  // Both recaptured.
  // secretary-v82 (owner, 2026-12-24: "กูหมายถึงว่ากูจะรับเงินวันที่ 27 ยังไม่ใช่ว่ารับเงินแล้ว"): a day still to come is never
  // received, and work is sent unless said otherwise. The action prompt recaptured; the conversation prompt is byte-identical.
  // secretary-v84 (owner, 2026-12-27: "บางคนเขาไม่ใช่พี่ ... รุ่นแม่ ... เรียกคุณ ต้องดูลักษณะของคนที่คุยด้วย"): what to call each
  // person follows how they write, never พี่ for everyone. Both recaptured.
  // secretary-v86 (owner, 2026-12-27: "แรกๆกูอยากให้เรียกแบบเพราะๆก่อน ... ก็ค่อยปรับตามเขา"): polite while their way of talking is
  // not known yet, matched little by little after. Both recaptured.
  // secretary-v88 and v89 (owner, 2027-01-02 and 03): only the PLAN line of an account on no plan; see below for the two prompts here.
  // secretary-v87 (owner, 2027-01-01): one line in the board's rules, which neither prompt here carries; both byte-identical.
  const v30 = ['51771282b3421f0a24878b84a5b529f6e1fe8335356e1faeca0e3ef8390adf6a', 'eb7d617d4cadce00fc180c89e217159fdd44f3211e1c1948f25435f9c3dec75e'];
  slots.forEach((slot, index) => assert.equal(createHash('sha256').update(buildSystemPrompt(slot)).digest('hex'), v30[index]));
  const withAccounting = buildSystemPrompt({ ...slots[0], accounting: 'REF' });
  assert.match(withAccounting, /ACCOUNTING REFERENCE \(selected for this message; general information with sources, not a ruling\)\n\nREF\n\nACCOUNT CONTEXT/);
});

test('gateway: a tool call written out as text on an accounting turn steps up once and is never shown', async () => {
  const run = async (smartText: string) => {
    const used: string[] = [];
    const provider = (name: ProviderName): Provider => ({ name, async run(request) {
      used.push(name);
      const text = name === 'gemini' ? 'tax_estimate(incomes:[{amount:500000,type:40(8)}],tax_year:2560)' : smartText;
      return { provider: name, model: request.model, text, usage: emptyUsage(), toolCalls: [], cards: [], steps: 1 };
    } });
    // An accounting question the light model answers first (a tax calculation goes straight to the smart model since
    // 2026-11-02, so it cannot show the step-up).
    const reply = await runAssistant({ user: account(), plan: 'admin', text: 'ค่าเสื่อมราคาคอมพิวเตอร์ 30,000 คิดยังไง' }, {
      config: config(), ...memoryStores(), now: NOW,
      providers: { gemini: provider('gemini'), anthropic: provider('anthropic'), openai: provider('openai') },
      fetchImpl: async () => { throw new Error('network access forbidden'); },
    });
    return { reply, used };
  };
  const stepped = await run('มีตารางกฎของปีภาษี 2568 และ 2569 เท่านั้นครับ');
  assert.deepEqual(stepped.used, ['gemini', 'anthropic']);
  assert.match(stepped.reply.text, /2568/);
  const both = await run('tax_estimate(tax_year:2560)');
  assert.doesNotMatch(both.reply.text, /tax_estimate\(/, 'a printed call is never the answer');
  // The same light answer on a non-accounting turn is left to the existing path (no step-up added there).
  const plain = await runAssistant({ user: account(), plan: 'admin', text: 'สวัสดี' }, {
    config: config(), ...memoryStores(), now: NOW,
    providers: { gemini: { name: 'gemini', async run(request) { return { provider: 'gemini', model: request.model, text: 'สวัสดีครับ', usage: emptyUsage(), toolCalls: [], cards: [], steps: 1 }; } },
      anthropic: { name: 'anthropic', async run() { throw new Error('not called'); } }, openai: { name: 'openai', async run() { throw new Error('not called'); } } },
    fetchImpl: async () => { throw new Error('network access forbidden'); },
  });
  assert.equal(plain.text, 'สวัสดีครับ');
});
