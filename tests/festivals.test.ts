import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildSystemPrompt } from '../backend/src/ai/prompt.ts';
import { createReengageHandler } from '../backend/src/handlers/send-reengage.ts';
import { GREETING_ALLOWANCE, sendFestivalGreeting, type GreetingDependencies } from '../backend/src/services/lineFestivals.ts';
import { EVERY_MINUTE, scheduledPaths } from '../cloudflare/schedule.ts';
import { greetingDue, greetingSaid, isGreetingDay, nextGreetings } from '../shared/festivals.ts';

// Owner, 2026-12-25: "ทุกเทศกาลเราจะทักไปยินดีเองโดยที่กูไม่ต้องพิมเอง ... เช่น ปีใหม่ สงกรานต์ ... เซ็ตค่าไว้เลย ทักลงไลน์ user".
const at = (local: string) => new Date(`${local}+07:00`);
const NEW_YEAR = at('2027-01-01T07:50:20');

test('the days: fixed ones every year, those of the moon by their own year', () => {
  assert.deepEqual(nextGreetings(at('2026-12-25T10:00:00')).map(item => [item.day, item.name]), [
    ['2027-01-01', 'วันขึ้นปีใหม่'], ['2027-02-06', 'วันตรุษจีน'], ['2027-04-13', 'วันสงกรานต์'], ['2027-05-01', 'วันแรงงาน'], ['2027-11-13', 'วันลอยกระทง']]);
  const days = (year: number) => nextGreetings(at(`${year - 1}-12-31T12:00:00`)).map(item => item.day);
  assert.deepEqual([days(2028), days(2029)].map(list => [list[1], list[4]]), [['2028-01-26', '2028-11-01'], ['2029-02-13', '2029-11-20']]);
  // A year whose moon is not written down yet: that day is left out, never guessed.
  assert.deepEqual(days(2040), ['2040-01-01', '2040-04-13', '2040-05-01']);
  // The Thai calendar's own count: twelve moons are 354 days, thirteen 384.
  const moon = ['2026-11-24', '2027-11-13', '2028-11-01', '2029-11-20'].map(day => Date.parse(day) / 86_400_000);
  assert.deepEqual(moon.slice(1).map((day, index) => day - moon[index]!), [354, 354, 384]);
});

test('the words: polite, short, asking for nothing, not the same two years running', () => {
  const all = [2027, 2028, 2029].flatMap(year => nextGreetings(at(`${year - 1}-12-31T12:00:00`)));
  assert.equal(all.length, 15);
  for (const { body, id } of all) {
    assert.ok([...body].length <= 200, id);
    assert.match(body, /ครับ$/, id);
    assert.doesNotMatch(body, /🐿|https?:|โปร|Pro|Plus|ราคา|สมัคร|แฟน|ลงทุน|เลี้ยงฉลอง|เหล้า/, id);
  }
  for (const name of new Set(all.map(item => item.name))) { const [one, two] = all.filter(item => item.name === name); assert.notEqual(one!.body, two!.body); }
});

test('due at 07:50 for an hour, in a minute the run has, ahead of the 08:00 messages', () => {
  assert.equal(greetingDue(at('2027-01-01T07:49:59')), null);
  assert.equal(greetingDue(NEW_YEAR)?.id, 'greeting-newyear-2027');
  assert.ok(greetingDue(at('2027-01-01T08:49:00')) && !greetingDue(at('2027-01-01T08:50:00')) && !greetingDue(at('2027-01-02T07:50:00')));
  for (const item of nextGreetings(at('2026-12-25T10:00:00'))) assert.deepEqual(scheduledPaths(EVERY_MINUTE, Date.parse(item.sendAt)), ['/api/send-job-reminders'], item.id);
});

function harness(patch: Partial<GreetingDependencies> = {}, people = 40) {
  const claims = new Set<string>();
  const log: string[] = [];
  const deps: GreetingDependencies = {
    claim: async key => { log.push(`claim ${key}`); if (claims.has(key)) return false; claims.add(key); return true; },
    release: async key => { claims.delete(key); log.push('release'); },
    owner: async () => ({ userId: 'owner', off: [] }), letters: async greeting => Array.from({ length: people }, (_, index) => ({ to: `U${index}`, body: greeting.body })), allowance: async () => null, mark: async () => undefined,
    send: async (_owner, greeting, to) => { log.push(`send ${greeting.id} ${to.length}`); return to.length; },
    missed: async (_owner, greeting, count) => { log.push(`missed ${greeting.id} ${count}`); }, tellOwner: async (_greeting, words) => { log.push(`owner ${words.split('\n')[0]}`); },
    ...patch,
  };
  return { deps, log };
}

test('it goes out once; on every other minute of the year nothing is asked', async () => {
  const { deps, log } = harness();
  assert.equal(await sendFestivalGreeting(at('2026-12-31T07:50:00'), deps), null);
  assert.equal(log.length, 0);
  assert.deepEqual(await sendFestivalGreeting(NEW_YEAR, deps), { recipients: 40, delivered: 40 });
  assert.equal(await sendFestivalGreeting(at('2027-01-01T07:51:20'), deps), null);
  assert.deepEqual(log.filter(line => line.startsWith('send')), ['send greeting-newyear-2027 40']);
});

test('one the owner took back is not sent; a failed read is tried again the next minute', async () => {
  const off = harness({ owner: async () => ({ userId: 'owner', off: ['greeting-newyear-2027'] }) });
  assert.equal(await sendFestivalGreeting(NEW_YEAR, off.deps), null);
  assert.ok(!off.log.some(line => /send|release/.test(line)));
  let broken = true;
  const flaky = harness({ letters: async () => { if (broken) throw new Error('down'); return [{ to: 'U1', body: 'x' }]; } });
  await assert.rejects(sendFestivalGreeting(NEW_YEAR, flaky.deps));
  broken = false;
  assert.equal((await sendFestivalGreeting(at('2027-01-01T07:51:00'), flaky.deps))?.delivered, 1);
});

test('work reminders come first: with little of the month\'s allowance left nothing is sent and the owner is told', async () => {
  const low = harness({ allowance: async () => 40 * GREETING_ALLOWANCE - 1 });
  assert.deepEqual(await sendFestivalGreeting(NEW_YEAR, low.deps), { recipients: 40, delivered: 0 });
  assert.deepEqual(low.log.slice(1), ['missed greeting-newyear-2027 40', 'owner ยังไม่ได้ส่งคำอวยพรวันขึ้นปีใหม่ให้ผู้ใช้ 40 คนครับ']);
  const enough = harness({ allowance: async () => 40 * GREETING_ALLOWANCE });
  assert.equal((await sendFestivalGreeting(NEW_YEAR, enough.deps))?.delivered, 40);
  // Refused by LINE: told, and never tried again that day (LINE may have taken it).
  const refused = harness({ send: async () => 0 });
  await sendFestivalGreeting(NEW_YEAR, refused.deps);
  assert.ok(refused.log.at(-1)!.startsWith('owner ส่งคำอวยพรวันขึ้นปีใหม่ไม่สำเร็จ') && !refused.log.includes('release'));
});

test('the weekly hello waits on a festival; the day after it is back', async () => {
  const run = async (now: Date) => {
    let listed = 0; const said: Record<string, unknown>[] = [];
    const handler = createReengageHandler({ now: () => now, cronSecret: () => 's', listAccounts: async () => { listed += 1; return []; }, log: () => undefined } as never);
    const res = { setHeader() {}, status() { return res; }, json(value: Record<string, unknown>) { said.push(value); } };
    await handler({ method: 'GET', headers: { authorization: 'Bearer s' } } as never, res as never);
    return { listed, body: said[0]! };
  };
  const day = await run(at('2027-04-13T11:20:00')), after = await run(at('2027-04-14T11:20:00'));
  assert.deepEqual([day.listed, day.body.greetingDay, after.listed], [0, true, 1]);
  assert.ok(isGreetingDay(at('2027-04-13T00:00:00')) && !isGreetingDay(at('2027-04-12T23:59:00')));
});

test('เลขา knows what "เช่นกันครับ" answers, that day only', () => {
  assert.equal(greetingSaid(at('2027-04-13T07:00:00')), null);
  const greeting = greetingSaid(at('2027-04-13T21:00:00'))!;
  const slots = { route: 'chat', plan: 'free', nowLocal: '13 เม.ย. 2570 21:00', channel: 'line', knowledge: '', accountContext: '' };
  assert.ok(buildSystemPrompt({ ...slots, greeting } as never).includes(greeting.body));
  assert.ok(!buildSystemPrompt(slots as never).includes('TODAY IS'));
});

test('the admin list: greetings wait beside the timed posts and can be taken back, by the owner alone', () => {
  const source = readFileSync(new URL('../backend/src/handlers/line-broadcast.ts', import.meta.url), 'utf8'), handler = source.slice(source.indexOf('export default withGuard'));
  assert.ok(handler.indexOf('canViewAdminAnalytics(user') < handler.indexOf('nextGreetings('));
  assert.match(handler, /filter\(item => !off\.includes\(item\.id\)\)/);
  assert.match(handler, /lineGreetingsOff: \[\.\.\.new Set\(/);
});
