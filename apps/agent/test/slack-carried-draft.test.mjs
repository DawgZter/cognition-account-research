// A draft asked for before the thread has its account: “draft an email to someone at modal”, the agent's
// offer of the company, and the rep's “yea”. Seen live, the pick was answered with the card and nothing
// else, and the rep had to ask for the draft a second time. These tests hold what carries it now, against
// stand-ins: the store is a temporary folder and Slack is a recorder. Nothing here reaches Slack, a
// provider or a model.
//
// What is held: the pick carries the request once, through the tool that opens the card. An account with
// research is drafted from in that same turn. One without keeps the request under the card, and one press
// after research takes it, once. A pick and a press ask for a draft and can send nothing.
//
// What no test here shows is that a model passes `then` when it should, or writes the draft it is told to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'ACCOUNT_PAGE_ORIGIN', 'RESEARCH_MAX_RUNS_PER_DAY', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS', 'PROSE_API_KEY']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'slack-carried-draft-')), 'accounts');
Object.assign(process.env, { ACCOUNT_STORE_DIR: storeDir, DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), RESEARCH_MODEL: 'anthropic:test-model' });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { ACTION } = await import('../lib/slack-report.ts');
const { dismissOffer, readThread, threadKey } = await import('../lib/slack-account.ts');
const { CARRIED_DRAFT, DRAFT_ACTION, FIND_COMPANY, PRESSED_DRAFT, WITHOUT_ACCOUNT, cardEndsTurn, draftable, heardAuth, openCardFromTurn, pressDraft } = await import('../lib/slack-ambient.ts');

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (...path) => readFileSync(join(root, ...path), 'utf8');

// Slack, as a recorder: every call succeeds and a post gets a new ts.
let posts = 0;
function slackRecorder() {
  const calls = [];
  const call = async (operation, body) => {
    calls.push({ operation, ...structuredClone(body) });
    return { ok: true, ts: operation === 'chat.postMessage' ? `1765260100.${String(++posts).padStart(6, '0')}` : body.ts };
  };
  return { call, calls, posted: () => calls.filter((sent) => sent.operation === 'chat.postMessage') };
}
let threads = 0;
const place = () => ({ channelId: 'C0CARRY', threadTs: `1765260000.${String(++threads).padStart(6, '0')}`, teamId: 'T0EXAMPLE' });
// The turn as the channel hands it to the agent: what Eve records of the rep's signed message, and that
// message's own ts beside it.
const turn = (at, messageTs, userId = 'U0REP') => heardAuth({ authenticator: 'slack-webhook', principalId: 'slack:T0EXAMPLE:' + userId, principalType: 'user', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: at.teamId, user_id: userId } }, messageTs);
const follow = async () => undefined;
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const admit = (domain) => research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
const resolve = (domain) =>
  store.updateAccount(domain, (account) => {
    Object.assign(account.identity, { status: 'resolved', name: 'Example Systems', industry: 'Software', headcount: 1420, checkedAt: store.now() });
  });
// An account whose first run has closed with the company identified.
const researched = async (domain) => {
  await admit(domain);
  await resolve(domain);
  await research.settleRun(domain, 'completed');
};

test('the pick carries a request for a draft on every way in, and the tool takes one word for it and no text', () => {
  const channel = read('agent', 'channels', 'slack.ts');
  const guide = read('agent', 'instructions.md');
  const tool = read('agent', 'tools', 'open_account_card.ts');

  // One text, straight after the one that finds the company: a mention and a direct message carry it
  // (WITHOUT_DOMAIN), and so does a message that mentions nobody (WITHOUT_ACCOUNT).
  const mentioned = /const WITHOUT_DOMAIN = \[\n([\s\S]*?)\n\]\.join\(' '\);/.exec(channel)?.[1] ?? '';
  assert.match(mentioned, /\n  FIND_COMPANY,\n  CARRIED_DRAFT,\n/);
  assert.ok(WITHOUT_ACCOUNT.includes(FIND_COMPANY + ' ' + CARRIED_DRAFT));
  // A message without a mention is still judged first: this text comes after the one that says so.
  assert.match(channel, /guidance: UNMENTIONED \+ ' ' \+ \(account \? inThread\(account\.domain\) : WITHOUT_ACCOUNT\),/);

  assert.match(CARRIED_DRAFT, /the pick still carries that request, so never make them ask for the draft again\. Call open_account_card with the domain and with `then` set to “draft”\./);
  assert.match(CARRIED_DRAFT, /it goes only when the request that led to the pick, in this conversation, asked for a draft\./);
  assert.match(CARRIED_DRAFT, /A request to research, look into or open a company carries nothing, and `then` is left out\./);
  // Once, and never a send.
  assert.match(CARRIED_DRAFT, /The draft is written once\. Never write it before the rep has picked, never write it again because a later message confirms the company again, and never promise to write it later yourself\./);
  assert.match(CARRIED_DRAFT, /A pick says which company and nothing else\. It is never a request to send, save, reply or connect, and it approves nothing\./);
  assert.match(guide, /Call `open_account_card` with the domain and `then` set to `draft`, and do what its result says\./);
  assert.match(guide, /A pick says which company and nothing else\. It is never a request to send, and it approves nothing\./);
  assert.match(guide, /A message that says the rep pressed “Write the draft” is that rep’s own request/);
  // Authored text: nothing in it is built from a message.
  const authored = read('lib', 'slack-ambient.ts').split(' Opening a card from a turn\n')[0];
  assert.ok(authored.includes('export const CARRIED_DRAFT = ['));
  assert.doesNotMatch(authored, /\$\{/);

  // The tool takes the domain and a choice of one. Who the draft is to and what the rep asked of it are
  // never passed through it.
  assert.match(tool, /\n    then: z\.enum\(\['draft'\]\)\.optional\(\)\.describe\(/);
  assert.doesNotMatch(tool, /z\.string\(/);
  // Beside it the tool takes one yes or no, for research and drafts asked together, which is answered by
  // the card's own button and never by this request waiting under it (test/outreach-intent.test.mjs).
  assert.match(tool, /execute: \(\{ domain, then, outreach \}, ctx\) => openCardFromTurn\(botCall\(\), ctx\.session\.auth\.current, domain, \(key, follower\) => startFollower\(key, follower\), then, \{ drafts: outreach === true \}\),/);
  assert.match(CARRIED_DRAFT, /A request for research and drafts together is `outreach` and not `then`: give one of the two and never both\./);
  assert.match(tool, /\n  endsTurn: cardEndsTurn,\n/);
  // The card alone ends the turn, as before. A draft to write now keeps it going, and one that waits ends it.
  const ends = (output) => cardEndsTurn({ note: '', ...output });
  assert.deepEqual(
    [{ opened: true }, { opened: false }, { opened: true, draft: 'now' }, { opened: false, draft: 'now' }, { opened: true, draft: 'waiting' }, { opened: false, draft: 'waiting' }, { opened: true, draft: 'told' }].map(ends),
    [true, false, false, false, true, true, false],
  );

  // What can be drafted from: a company research has identified, and not while its first run is still
  // filling the record. A refresh leaves the saved record in place.
  const account = (status, run, kind) => ({ identity: { status }, run: { status: run, kind } });
  assert.deepEqual(
    [null, account('pending', 'running', 'first'), account('unresolved', 'completed', 'first'), account('resolved', 'running', 'first'), account('resolved', 'queued', 'first'), account('resolved', 'completed', 'first'), account('resolved', 'failed', 'first'), account('resolved', 'running', 'refresh')].map(draftable),
    [false, false, false, false, false, true, true, true],
  );
});

test('for an account with saved research the turn that took the pick goes on and writes the draft, and no later message carries it again', async () => {
  const slack = slackRecorder();
  const domain = 'saved.example';
  await researched(domain);
  const at = place();
  const pick = '1765260900.000001';

  // “yea”, after the agent offered the company. The card is posted, and the turn does not end on it.
  const carried = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([carried.opened, carried.draft, cardEndsTurn(carried)], [true, 'now', false]);
  // One message in the thread, the card of a saved account. Nothing is kept for later.
  assert.deepEqual(slack.calls.map((sent) => [sent.operation, sent.channel, sent.thread_ts]), [['chat.postMessage', at.channelId, at.threadTs]]);
  assert.deepEqual(buttons(slack.calls[0]).map((button) => button.action_id), [ACTION.open, ACTION.research]);
  const key = threadKey(at.channelId, at.threadTs);
  const thread = await readThread(key);
  assert.deepEqual([thread.domain, thread.mentionTs, thread.askedBy, thread.pending], [domain, pick, 'U0REP', undefined]);
  // What the agent is told: write it now, as a request in the account's thread, once, and send nothing.
  assert.match(carried.note, /go on now, in this turn, and write the draft they asked for\. Handle it as “In a Slack thread” in your instructions describes/);
  assert.match(carried.note, /call review_account for saved\.example, then delegate to outreach for saved\.example/);
  // The turn a pick started carries none of an account thread's guidance, so it is told here how an
  // email is handed over: as the private review of the exact version outreach returned, not as text.
  assert.match(carried.note, /An email outreach returns is handed to the rep as its review and not as text: call review_outreach for saved\.example with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with\. The review sends nothing\./);
  assert.doesNotMatch(carried.note, /give the draft in your reply in this thread/);
  assert.match(carried.note, /Write it once\. This is the one time the request is carried/);
  assert.match(carried.note, /It is not a request to send, save, reply or connect and it approves nothing: everything about sending is as for any other draft in an account’s thread\./);

  // A step of that turn that runs twice finds its own card and ends where the first run did.
  const again = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([again.opened, again.draft, cardEndsTurn(again), slack.calls.length], [false, 'now', false, 1]);
  // A later message in the thread carries nothing, whatever the tool is handed: the thread has its account.
  const later = await openCardFromTurn(slack.call, turn(at, '1765260900.000002'), domain, follow, 'draft');
  assert.deepEqual([later.opened, later.draft, slack.calls.length], [false, undefined, 1]);
  assert.match(later.note, /already shows the card for saved\.example/);

  // A request that asked for the company alone is answered by the card, as it was.
  const alone = place();
  const plain = await openCardFromTurn(slack.call, turn(alone, alone.threadTs), domain, follow);
  assert.deepEqual([plain.opened, plain.draft, cardEndsTurn(plain), slack.calls.length], [true, undefined, true, 2]);
  assert.equal((await readThread(threadKey(alone.channelId, alone.threadTs))).pending, undefined);
});

test('for an account with no research the request waits under the card, and one press after research takes it once', async () => {
  const slack = slackRecorder();
  const domain = 'fresh.example';
  const at = place();
  const pick = '1765260910.000001';

  const waits = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([waits.opened, waits.draft, cardEndsTurn(waits)], [true, 'waiting', true]);
  assert.match(waits.note, /has no finished research to draft from, so the draft the rep asked for was not written\./);
  // Two messages in the thread: the offer to research, and under it the request, with its one control.
  assert.equal(slack.calls.length, 2);
  const [card, offer] = slack.posted();
  assert.deepEqual([card.thread_ts, buttons(card).map((button) => button.action_id)], [at.threadTs, [ACTION.research, ACTION.dismiss]]);
  assert.deepEqual([offer.channel, offer.thread_ts, buttons(offer).map((button) => [button.action_id, button.value, button.confirm])], [at.channelId, at.threadTs, [[DRAFT_ACTION, domain, undefined]]]);
  assert.equal(offer.blocks[0].text.text, 'The draft <@U0REP> asked for is written from research on *fresh.example*. When the card above shows that research has finished, press *Write the draft*.');
  // Kept on the thread's record, under that message. Nothing was researched for it.
  const key = threadKey(at.channelId, at.threadTs);
  const bound = await readThread(key);
  const held = bound.pending;
  assert.deepEqual([typeof held.ts, held.by, held.ts === bound.messageTs, await store.readAccount(domain)], ['string', 'U0REP', false, null]);

  // The same step again offers it once, and a later message carries nothing.
  const again = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([again.opened, again.draft, cardEndsTurn(again), slack.calls.length], [false, 'waiting', true, 2]);
  const later = await openCardFromTurn(slack.call, turn(at, '1765260910.000002'), domain, follow, 'draft');
  assert.deepEqual([later.draft, slack.calls.length], [undefined, 2]);

  const press = (messageTs = held.ts, userId = 'U0REP') => pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs, userId }, domain);
  // Pressed before anything is researched, and while the first run is still filling the record: nothing
  // is taken, nothing is redrawn, and the rep who pressed is told why.
  const early = await press();
  assert.deepEqual([early.kind, /`fresh\.example` has no research to draft from\. Press “Research” on the card first/.test(early.why)], ['not_ready', true]);
  await admit(domain);
  const running = await press();
  assert.deepEqual([running.kind, /Research on `fresh\.example` has not finished, so there is nothing to draft from yet\./.test(running.why)], ['not_ready', true]);
  await resolve(domain);
  assert.equal((await press()).kind, 'not_ready');
  assert.deepEqual([(await readThread(key)).pending, slack.calls.length], [held, 2]);

  await research.settleRun(domain, 'completed');
  // A press on any other message is not this request's, also the card's own.
  assert.deepEqual(await press(bound.messageTs), { kind: 'stale' });
  // Research has finished. The press takes the request, and the channel is told to start the turn: it
  // names this one request, so one press delivered twice is one message to the agent.
  const taken = await press(held.ts, 'U0OTHER');
  assert.deepEqual(taken, { kind: 'resume', domain, asked: key + ':' + held.ts });
  const redrawn = slack.calls.at(-1);
  assert.deepEqual([slack.calls.length, redrawn.operation, redrawn.channel, redrawn.ts, buttons(redrawn), redrawn.text], [3, 'chat.update', at.channelId, held.ts, [], 'Draft for fresh.example asked for by <@U0OTHER>.']);
  assert.equal((await readThread(key)).pending, undefined);
  // Delivered again, or pressed again by anyone: it was taken, and nothing more happens.
  assert.deepEqual([await press(), await press(held.ts, 'U0OTHER'), slack.calls.length], [{ kind: 'stale' }, { kind: 'stale' }, 3]);
});

test('a draft written some other way since the request answers it, and the press writes no second one', async () => {
  const slack = slackRecorder();
  const domain = 'meanwhile.example';
  const at = place();
  const waits = await openCardFromTurn(slack.call, turn(at, '1765260920.000001'), domain, follow, 'draft');
  assert.equal(waits.draft, 'waiting');
  const key = threadKey(at.channelId, at.threadTs);
  const held = (await readThread(key)).pending;

  // Research finishes, and the rep asks for the draft in the thread before pressing: a version is saved.
  await researched(domain);
  await store.updateAccount(domain, (account) => {
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [], tools: [], orgs: [] };
  });
  mkdirSync(join(storeDir, 'outreach'), { recursive: true });
  const since = new Date(Date.parse(held.at) + 60_000).toISOString();
  writeFileSync(join(storeDir, 'outreach', domain + '.json'), JSON.stringify({ domain, drafts: [{ id: 'ada-lovelace-v1', person: 'ada-lovelace', version: 1, at: since, to: { name: 'Ada Lovelace', title: 'VP Engineering' }, email: { subject: 'A subject', body: 'A body.' }, linkedin: 'A note.', findings: [], feedback: [] }] }));

  const pressed = await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: held.ts, userId: 'U0REP' }, domain);
  assert.deepEqual(pressed, { kind: 'written' });
  const redrawn = slack.calls.at(-1);
  assert.deepEqual([redrawn.operation, redrawn.ts, buttons(redrawn), redrawn.text], ['chat.update', held.ts, [], 'A draft for meanwhile.example has been written since this was asked. Ask in this thread for another.']);
  assert.equal((await readThread(key)).pending, undefined);
  assert.deepEqual(await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: held.ts, userId: 'U0REP' }, domain), { kind: 'stale' });
});

test('a card the rep turned down leaves no draft waiting, and the thread starts without one when it is given its account again', async () => {
  const slack = slackRecorder();
  const domain = 'declined.example';
  const at = place();
  await openCardFromTurn(slack.call, turn(at, '1765260930.000001'), domain, follow, 'draft');
  const key = threadKey(at.channelId, at.threadTs);
  const bound = await readThread(key);
  assert.equal(typeof bound.pending.ts, 'string');

  // “Not now” on the card. The request's own message still stands in the thread, and its button takes
  // nothing: the rep who presses it is told the thread no longer holds the account.
  assert.deepEqual(await dismissOffer(slack.call, { ...at, messageTs: bound.messageTs, userId: 'U0REP' }, domain), { dismissed: true });
  const sent = slack.calls.length;
  const pressed = await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: bound.pending.ts, userId: 'U0REP' }, domain);
  assert.deepEqual([pressed.kind, /This thread no longer holds `declined\.example`, so that draft is not waiting\./.test(pressed.why), slack.calls.length], ['stale', true, sent]);

  // Named again with no draft asked for, the thread holds the account and nothing waits.
  const reopened = await openCardFromTurn(slack.call, turn(at, '1765260930.000002'), domain, follow);
  assert.deepEqual([reopened.opened, reopened.draft, (await readThread(key)).pending], [true, undefined, undefined]);
  assert.deepEqual(await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: bound.pending.ts, userId: 'U0REP' }, domain), { kind: 'stale' });
});

test('a pick and a press ask for a draft and can send nothing, and the press starts its turn as the rep who pressed', () => {
  const channel = read('agent', 'channels', 'slack.ts');
  const ambient = read('lib', 'slack-ambient.ts');
  const tool = read('agent', 'tools', 'open_account_card.ts');

  // Neither the tool nor the library behind it can reach anything that sends, shows a review or starts research.
  for (const [name, source] of Object.entries({ ambient, tool })) {
    assert.doesNotMatch(source, /from '[./]+(lib\/)?(slack-outreach|outreach-delivery|outreach-accounts|gmail|unipile|research-start)\.ts'/, name);
    assert.doesNotMatch(source, /\b(actOnOffer|outreachClick|prepareOffer|reviewFromTurn|confirmResearch\(|startResearch)/, name);
  }
  // The button is not one of a review's controls, which are the only thing that sends.
  assert.equal(DRAFT_ACTION, 'account_draft');
  assert.match(read('lib', 'slack-outreach.ts'), /export const isOutreachAction = \(actionId: string\) => actionId\.startsWith\('outreach_'\);/);
  assert.equal(DRAFT_ACTION.startsWith('outreach_'), false);

  // The press is held to the conversations the app answers in before anything of it is read. The turn it
  // starts is sent from the signed click with no auth of this file's making, so Eve runs it as the rep
  // who pressed, in the thread's own session, and it carries the guidance of any message in the account's
  // thread. One request, one key.
  const branch = channel.slice(channel.indexOf('if (action.actionId === DRAFT_ACTION) {'), channel.indexOf('// "Open account" is a link.'));
  assert.match(branch, /^if \(action\.actionId === DRAFT_ACTION\) \{\n      if \(!answersIn\(ctx\.slack\.channelId, 'click'\)\) return;\n/);
  assert.ok(branch.includes("await ctx.send(PRESSED_DRAFT(pressed.domain) + ' ' + inThread(pressed.domain), { idempotencyKey: 'carried-draft:' + pressed.asked, title: 'Account thread · ' + pressed.domain });"));
  assert.ok(branch.includes("if (pressed.kind !== 'resume') return;"));
  assert.doesNotMatch(branch, /auth:|outreachClick|confirmResearch|handoff/);
  assert.equal(channel.match(/\bctx\.send\(/g).length, 1);
  assert.equal(channel.match(/\bpressDraft\(/g).length, 1);

  // What the agent is told with that turn, before the thread's own guidance.
  const told = PRESSED_DRAFT('fresh.example');
  assert.match(told, /^The rep pressed “Write the draft” in this Slack thread, under the card for fresh\.example\. The press is that rep’s own request, made now/);
  assert.match(told, /Write that draft once, as a request to write in this account’s thread is written\. An email outreach returns is handed to the rep as its review and not as text: call review_outreach for fresh\.example with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with/);
  assert.doesNotMatch(told, /give it in your reply here/);
  assert.match(told, /The press asks for the draft and nothing else\. It is not a request to send, save, reply or connect and it approves nothing/);
});
