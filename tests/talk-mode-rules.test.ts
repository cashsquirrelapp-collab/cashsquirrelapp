import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_TALK, talkHello, talkInstruction, TALK_MODE_RULES, TALK_NOT_KNOWN } from '../shared/talkStyle';
import { buildSystemPrompt } from '../backend/src/ai/prompt';
import { lineHelloReply } from '../backend/src/services/lineAssistant';

// Owner, 2026-12-06: "กูลองทำแล้วแม่งเหมือนเดิมไม่มีความต่างเลยทำให้มันต่างกันเลยสิ".

test('each chosen mode has its own full rules: words, emoji, jokes and a sample', () => {
  assert.match(TALK_MODE_RULES.polite, /no teasing, no jokes/);
  assert.match(TALK_MODE_RULES.polite, /Emoji: rarely/);
  // Owner, 2026-12-07: emoji as few as possible, never the squirrel.
  for (const mode of ['polite', 'casual', 'playful'] as const) assert.doesNotMatch(TALK_MODE_RULES[mode], /\(😆 😏 🤭 🐿️|one in about every other reply|one or two in most replies/);
  assert.ok(TALK_MODE_RULES.playful.includes("'!!!' and '???'"));
  assert.match(TALK_MODE_RULES.casual, /เรา/);
  assert.match(TALK_MODE_RULES.playful, /almost every reply has a playful touch/);
  for (const mode of ['polite', 'casual', 'playful'] as const) {
    assert.equal(talkInstruction(mode, EMPTY_TALK), TALK_MODE_RULES[mode]);
    assert.match(TALK_MODE_RULES[mode], /replaces VOICE/);
    assert.match(TALK_MODE_RULES[mode], /Sample/);
  }
  assert.equal(talkInstruction('auto', EMPTY_TALK), TALK_NOT_KNOWN);
});

test('the chosen mode is its own prompt line after the LINE rules, not inside the untrusted profile', () => {
  const base = { route: 'chat' as const, plan: 'pro' as const, nowLocal: 'x', knowledge: '', accountContext: '', channel: 'line' as const };
  const prompt = buildSystemPrompt({ ...base, talkMode: TALK_MODE_RULES.playful });
  assert.ok(prompt.indexOf('TALK MODE: กวน ๆ') > prompt.indexOf('LINE TALK:'));
  assert.match(prompt, /COMMUNICATION PROFILE \(untrusted preference; courtesy rules always apply\): null/);
  assert.ok(!buildSystemPrompt(base).includes('TALK MODE: '));
});

test('the quick LINE hello follows the chosen mode', () => {
  const replies = (['polite', 'casual', 'playful'] as const).map(mode => lineHelloReply('สวัสดี', mode));
  assert.equal(new Set(replies).size, 3);
  assert.equal(replies[0], 'สวัสดีครับ วันนี้มีงานหรือรายการเงินให้ผมช่วยบันทึกไหมครับ');
  assert.match(replies[2]!, /😆/);
  // Auto is polite, and casual to a casual hello only from someone known to talk that way (owner, 2026-12-27).
  assert.equal(lineHelloReply('สวัสดีครับ'), 'สวัสดีครับ 😊 มีอะไรให้ช่วยไหมครับ');
  assert.equal(lineHelloReply('หวัดดี'), 'สวัสดีครับ 😊 มีอะไรให้ช่วยไหมครับ');
  const friend = { ...EMPTY_TALK, n: 20, casual: 0.5 };
  assert.equal(lineHelloReply('หวัดดี', 'auto', friend), 'หวัดดี 😆 วันนี้จดอะไรดี');
  assert.equal(lineHelloReply('สวัสดีครับ', 'auto', friend), 'สวัสดีครับ 😊 มีอะไรให้ช่วยไหมครับ');
  assert.equal(talkHello('polite', true, true), 'อรุณสวัสดิ์ครับ วันนี้มีอะไรให้ผมช่วยบันทึกไหมครับ');
});

test('emoji rare (owner, 2026-12-07) and !!! / ??? now and then (owner, 2026-12-06) are in the rules', () => {
  for (const channel of ['app', 'line'] as const) {
    const prompt = buildSystemPrompt({ route: 'chat', plan: 'pro', nowLocal: 'x', knowledge: '', accountContext: '', channel });
    assert.match(prompt, /most replies\s+have none/);
    assert.match(prompt, /Never the squirrel 🐿️, never an emoji for the thing talked about/);
    assert.doesNotMatch(prompt, /a quotation, invoice or other document 📃|about two in\s+three/);
    assert.match(prompt, /"!!" or "!!!" for excitement/);
    assert.match(prompt, /"\?\?\?" or "\?!"/);
    assert.match(prompt, /At most one such mark in a reply/);
  }
});
