// Research and a re-evaluation of the saved record never have the same account at once. A re-evaluation
// refuses to open while research is (lib/reevaluate.ts), and these tests hold the other half: no research
// run is admitted while a re-evaluation is open, by the same step that admits one (admitRun in
// lib/research.ts), so a request from the account page or from a Slack card that lands in a re-evaluation's
// turn starts nothing and is told when to ask again. A temporary store, a recorder for Slack and a
// function for the account session. Nothing here reaches a provider, Slack or a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'ACCOUNT_PAGE_ORIGIN', 'RESEARCH_MAX_RUNS_PER_DAY', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN']) delete process.env[name];
// A named model, so a run is admitted as the agent's and a re-evaluation can be asked for. None is called.
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'admission-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), RESEARCH_MODEL: 'anthropic:test-model' });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { REEVALUATION_OPEN_MS } = await import('../lib/signals.ts');
const { startResearch } = await import('../lib/research-start.ts');
const { settleReevaluation, startReevaluation } = await import('../lib/reevaluate.ts');
const { confirmResearch, openAccount, readThread, threadKey } = await import('../lib/slack-account.ts');

const make = (kind) => store.newRun(kind, 'agent', 'test model');
const admit = (domain, staleMs = 900_000) => research.admitRun(domain, make, staleMs);
const ago = (ms) => new Date(Date.now() - ms).toISOString();
// The account session, as a function that notes what it was sent.
function session() {
  const delivered = [];
  return { delivered, deliver: async (message, run) => (delivered.push({ message, runId: run.id }), { sessionId: 'wrun_research' }) };
}
const reevaluate = (domain) => startReevaluation(domain, async () => ({ sessionId: 'wrun_reevaluation' }));
// A saved account: researched once, somebody published, the run closed.
async function saved(domain) {
  assert.equal((await admit(domain)).admitted, true);
  await store.updateAccount(domain, (account) => {
    Object.assign(account.identity, { status: 'resolved', name: 'Example Systems', checkedAt: store.now() });
    account.people['ada-lovelace'] = { key: 'ada-lovelace', name: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace', title: 'CTO', source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: store.now(), publishedAt: store.now(), email: { status: 'skipped' }, phone: { status: 'skipped' } };
  });
  await research.settleRun(domain, 'completed');
  return store.readAccount(domain);
}

test('no run is admitted while a re-evaluation is open, and one that has closed or run out of time holds nothing up', async () => {
  const domain = 'held.example';
  const first = (await saved(domain)).run.id;
  // The note of a re-evaluation as the record holds it, written straight to the record.
  const asked = (over = {}) => store.updateAccount(domain, (account) => void (account.reevaluation = { id: 'asked-1', startedAt: store.now(), before: {}, ...over }));

  // Open: every request is refused in the step that would have admitted it, each is told which
  // re-evaluation holds it and until when at the latest, and nothing is written, the run least of all.
  await asked();
  const before = await store.readAccount(domain);
  const outcomes = await Promise.all(Array.from({ length: 8 }, () => admit(domain)));
  assert.deepEqual(outcomes.map((outcome) => [outcome.admitted, outcome.held?.reevaluation, outcome.run.id, outcome.run.status]), Array(8).fill([false, 'asked-1', first, 'completed']));
  assert.equal(outcomes[0].held.until, new Date(Date.parse(before.reevaluation.startedAt) + REEVALUATION_OPEN_MS).toISOString());
  assert.deepEqual(await store.readAccount(domain), before);
  // So there is still no run for a lookup to belong to.
  await assert.rejects(research.resolveAccount(domain), /No research run is open for held\.example/);

  // Its turn ended: research is admitted as it ever was, as a refresh, and the note is kept.
  await asked({ closedAt: store.now(), outcome: 'unchanged' });
  const after = await admit(domain);
  assert.deepEqual([after.admitted, after.held, after.run.kind, after.run.status], [true, undefined, 'refresh', 'running']);
  assert.deepEqual([(await store.readAccount(domain)).reevaluation.id, (await store.readAccount(domain)).history.map((run) => run.id)], ['asked-1', [first]]);

  // A run already at work is joined as it ever was, whatever else the record holds.
  await asked();
  const joined = await admit(domain);
  assert.deepEqual([joined.admitted, joined.held, joined.run.id], [false, undefined, after.run.id]);
  // A run that stopped writing is not replaced under an open re-evaluation either: it is left as it is.
  const stuck = await admit(domain, -1);
  assert.deepEqual([stuck.admitted, stuck.held.reevaluation, stuck.run.id, stuck.run.status], [false, 'asked-1', after.run.id, 'running']);
  assert.deepEqual((await store.readAccount(domain)).history.map((run) => run.id), [first]);

  // One whose turn never reported an end is read as closed after fifteen minutes, and then holds nothing
  // up: the stopped run is replaced, and recorded as failed, as before.
  await asked({ startedAt: ago(REEVALUATION_OPEN_MS) });
  const replaced = await admit(domain, -1);
  assert.deepEqual([REEVALUATION_OPEN_MS, replaced.admitted, replaced.held, replaced.run.kind], [15 * 60_000, true, undefined, 'refresh']);
  assert.deepEqual((await store.readAccount(domain)).history.map((run) => [run.id, run.status]), [[after.run.id, 'failed'], [first, 'completed']]);
  await research.settleRun(domain, 'cancelled');

  // An account nobody has saved has no re-evaluation, and its first run is admitted as before.
  const fresh = await admit('fresh.example');
  assert.deepEqual([fresh.admitted, fresh.held, fresh.run.kind], [true, undefined, 'first']);
  await research.settleRun('fresh.example', 'cancelled');
});

test('research asked for during a re-evaluation starts nothing and says when to ask again, on the route and on the Slack card, and starts once it has ended', async () => {
  const domain = 'weighed.example';
  await saved(domain);
  const opened = await reevaluate(domain);
  assert.deepEqual([opened.ok, opened.started], [true, true]);
  const before = await store.readAccount(domain);
  const account = session();

  // The function the research route and the Slack card both call. 409, as a re-evaluation is answered
  // while research is open, with how long at most until the same request is admitted.
  const refused = await startResearch(domain, account.deliver);
  assert.deepEqual([refused.ok, refused.status, refused.domain, account.delivered.length], [false, 409, domain, 0]);
  assert.match(refused.error, /^The recommended outreach for weighed\.example is being re-evaluated from the saved record, and research started now would take that turn over part-way\. Nothing was started\. Ask again when it has finished, which is within 15 minutes at the latest\.$/);
  assert.ok(refused.retryAfterSeconds > 14 * 60 && refused.retryAfterSeconds <= 15 * 60, String(refused.retryAfterSeconds));
  // Several at once are each refused, and the record is as the re-evaluation left it.
  const together = await Promise.all(Array.from({ length: 6 }, () => startResearch(domain, account.deliver)));
  assert.deepEqual([together.map((result) => result.status), account.delivered.length], [Array(6).fill(409), 0]);
  assert.deepEqual(await store.readAccount(domain), before);

  // A rep who presses Research on the account's card is told the same on the card, and the card stays
  // open to be pressed again.
  const calls = [];
  const slack = async (operation, body) => (calls.push({ operation, ...structuredClone(body) }), { ok: true, ts: body.ts ?? '1765250100.000001' });
  const at = { channelId: 'C0ADMISSION', threadTs: '1765250000.000001', teamId: 'T0EXAMPLE' };
  const card = await openAccount(slack, { ...at, mentionTs: at.threadTs, userId: 'U0REP' }, domain);
  assert.equal(card.posted, true);
  const pressed = await confirmResearch(slack, { ...at, messageTs: card.thread.messageTs, userId: 'U0REP' }, domain, account.deliver);
  assert.deepEqual([pressed.ok, account.delivered.length], [false, 0]);
  assert.match(pressed.error, /^The recommended outreach for weighed\.example is being re-evaluated from the saved record/);
  const shown = JSON.stringify(calls.at(-1).blocks);
  assert.deepEqual([calls.at(-1).operation, shown.includes('Research did not start'), shown.includes('is being re-evaluated from the saved record')], ['chat.update', true, true]);
  const thread = await readThread(threadKey(at.channelId, at.threadTs));
  assert.deepEqual([thread.state, thread.note, thread.runId], ['open', pressed.error, undefined]);
  assert.deepEqual(await store.readAccount(domain), before);

  // Its turn ends, and the same request is admitted: a refresh, delivered once, as any other.
  await settleReevaluation(domain, opened.id, 'completed');
  const started = await startResearch(domain, account.deliver);
  assert.deepEqual([started.ok, started.started, started.run.kind, account.delivered.length, account.delivered[0].runId], [true, true, 'refresh', 1, started.run.id]);
  // And a second request joins that run, as it ever did.
  assert.deepEqual(await startResearch(domain, account.deliver).then((result) => [result.ok, result.started, result.run.id, account.delivered.length]), [true, false, started.run.id, 1]);
  // The other half is as it was: no re-evaluation opens while that run is.
  const other = await startReevaluation(domain, async () => assert.fail('nothing is delivered'));
  assert.deepEqual([other.ok, other.status], [false, 409]);
  await research.settleRun(domain, 'completed');

  // Asked for at the same moment, one of the two is taken and the other refused, whichever lands first.
  for (const researchFirst of [true, false]) {
    const both = researchFirst ? [startResearch(domain, account.deliver), reevaluate(domain)] : [reevaluate(domain), startResearch(domain, account.deliver)];
    const settled = await Promise.all(both);
    const [run, again] = researchFirst ? settled : [settled[1], settled[0]];
    assert.deepEqual([run.ok, again.ok].sort(), [false, true], JSON.stringify(settled));
    assert.equal((run.ok ? again : run).status, 409);
    const held = await store.readAccount(domain);
    assert.deepEqual([held.run.status === 'running', Boolean(held.reevaluation && !held.reevaluation.closedAt)], [run.ok, again.ok]);
    if (run.ok) await research.settleRun(domain, 'cancelled');
    else await settleReevaluation(domain, again.id, 'cancelled');
  }
});
