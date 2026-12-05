// A click on an account card, against stand-ins: the store is a temporary folder, Slack is a recorder and
// the account session is a function that notes what it was sent. Nothing here reaches Slack, a provider
// or a model.
//
// Research is paid for, so three things are held here. One click starts one run however often it is
// delivered, and a new click is still a refresh. A message that is not the thread's card starts nothing.
// And the app answers only in the conversations it is set to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'ACCOUNT_PAGE_ORIGIN', 'RESEARCH_MAX_RUNS_PER_DAY', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'slack-click-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), RESEARCH_MODEL: 'anthropic:test-model' });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { requestFor } = await import('../lib/research-start.ts');
const { allowedChannels, channelAllowed, confirmResearch, dismissOffer, openAccount, readThread, syncAccount, threadAccount, threadKey } = await import('../lib/slack-account.ts');

// Slack, as a recorder: every call succeeds and a post gets a new ts.
let posts = 0;
function slackRecorder() {
  const calls = [];
  const call = async (operation, body) => {
    calls.push({ operation, ...structuredClone(body) });
    return { ok: true, ts: operation === 'chat.postMessage' ? `1765250200.${String(++posts).padStart(6, '0')}` : body.ts };
  };
  return { call, calls };
}
// The account session, as a function that notes what it was sent.
function session() {
  const delivered = [];
  return { delivered, deliver: async (message, run) => (delivered.push({ message, runId: run.id }), { sessionId: 'wrun_click' }) };
}
let threads = 0;
const place = () => ({ channelId: 'C0PILOT', threadTs: `1765250150.${String(++threads).padStart(6, '0')}`, teamId: 'T0EXAMPLE' });
// Opens a card for a domain in a new thread and returns what a click on it carries.
async function card(slack, domain, at = place(), mentionTs = at.threadTs) {
  const opened = await openAccount(slack.call, { ...at, mentionTs, userId: 'U0REP' }, domain);
  assert.equal(opened.posted, true);
  return { at, key: threadKey(at.channelId, at.threadTs), click: { ...at, messageTs: opened.thread.messageTs, userId: 'U0REP' } };
}
// Slack's id for one click. Every delivery of the click carries the same one.
let clicks = 0;
const trigger = () => `1765250300.${++clicks}.c0ffee`;

test('one click starts one run however often it is delivered, and the next click is a refresh', async () => {
  const slack = slackRecorder();
  const domain = 'retry.example';
  const { key, click } = await card(slack, domain);
  const account = session();
  const pressed = { ...click, action: trigger() };

  const first = await confirmResearch(slack.call, pressed, domain, account.deliver);
  assert.deepEqual([first.ok, first.started], [true, true]);
  const run = (await store.readAccount(domain)).run;
  assert.deepEqual(account.delivered, [{ message: requestFor(domain, 'first'), runId: run.id }]);
  assert.deepEqual((await readThread(key)).taken.map((entry) => entry.action), [pressed.action]);

  // The same click delivered again while its run is at work: nothing is started, sent or changed, and
  // the first delivery's follower keeps the card.
  let sent = slack.calls.length;
  const during = await confirmResearch(slack.call, pressed, domain, account.deliver);
  assert.deepEqual([during.ok, during.reason, 'follow' in during], [false, 'repeat', false]);
  assert.deepEqual([account.delivered.length, slack.calls.length], [1, sent]);
  let thread = await readThread(key);
  assert.deepEqual([thread.state, thread.follower, thread.runId], ['following', first.follow, run.id]);

  // The run closes and the card offers a refresh.
  await research.settleRun(domain, 'completed', { runId: run.id });
  assert.deepEqual(await syncAccount(slack.call, key, first.follow), { done: true, updated: true });

  // The same click delivered once more, now that the account would admit a refresh. This is the
  // delivery that used to start a second run. It starts none.
  sent = slack.calls.length;
  const after = await confirmResearch(slack.call, pressed, domain, account.deliver);
  assert.deepEqual([after.ok, after.reason], [false, 'repeat']);
  let saved = await store.readAccount(domain);
  assert.deepEqual([saved.run.id, saved.run.status, saved.history.length], [run.id, 'completed', 1]);
  assert.deepEqual([account.delivered.length, slack.calls.length], [1, sent]);
  assert.equal((await readThread(key)).state, 'open');

  // The rep presses Refresh on the same card. It is a new click with a new id, so it starts the next run.
  const again = { ...click, action: trigger() };
  const refreshed = await confirmResearch(slack.call, again, domain, account.deliver);
  assert.deepEqual([refreshed.ok, refreshed.started], [true, true]);
  saved = await store.readAccount(domain);
  assert.notEqual(saved.run.id, run.id);
  assert.deepEqual([saved.run.kind, saved.run.status, saved.history.length], ['refresh', 'running', 1]);
  assert.deepEqual(account.delivered.map((sentTo) => [sentTo.message, sentTo.runId]), [[requestFor(domain, 'first'), run.id], [requestFor(domain, 'refresh'), saved.run.id]]);
  // And the refresh, delivered again, is still one refresh. Neither click is forgotten.
  for (const repeat of [again, pressed]) assert.equal((await confirmResearch(slack.call, repeat, domain, account.deliver)).reason, 'repeat');
  assert.equal(account.delivered.length, 2);
  await research.settleRun(domain, 'completed', { runId: saved.run.id });
  assert.equal((await confirmResearch(slack.call, again, domain, account.deliver)).reason, 'repeat');
  assert.deepEqual([(await store.readAccount(domain)).run.id, account.delivered.length], [saved.run.id, 2]);
  assert.deepEqual((await readThread(key)).taken.map((entry) => entry.action), [pressed.action, again.action]);

  // Two deliveries of one click that land together start one run between them.
  const both = await card(slack, 'together.example');
  const twice = session();
  const once = { ...both.click, action: trigger() };
  const raced = await Promise.all([confirmResearch(slack.call, once, 'together.example', twice.deliver), confirmResearch(slack.call, once, 'together.example', twice.deliver)]);
  assert.deepEqual(raced.map((result) => (result.ok ? 'started' : result.reason)).sort(), ['repeat', 'started']);
  assert.equal(twice.delivered.length, 1);

  // A click whose start was refused is not tried again by its own repeat. The rep's next click is.
  const capped = await card(slack, 'refused.example');
  const none = session();
  const early = { ...capped.click, action: trigger() };
  process.env.RESEARCH_MAX_RUNS_PER_DAY = '0';
  try {
    assert.deepEqual(await confirmResearch(slack.call, early, 'refused.example', none.deliver).then((result) => [result.ok, result.reason]), [false, undefined]);
  } finally {
    delete process.env.RESEARCH_MAX_RUNS_PER_DAY;
  }
  assert.equal((await confirmResearch(slack.call, early, 'refused.example', none.deliver)).reason, 'repeat');
  assert.deepEqual([none.delivered.length, await store.readAccount('refused.example')], [0, null]);
  assert.deepEqual(await confirmResearch(slack.call, { ...capped.click, action: trigger() }, 'refused.example', none.deliver).then((result) => [result.ok, result.started, none.delivered.length]), [true, true, 1]);
});

test('a click on a message that is not the thread’s card starts nothing and leaves the thread as it was', async () => {
  const slack = slackRecorder();
  const account = session();
  const untouched = async (key, before, sent) => {
    assert.deepEqual(await readThread(key), before);
    assert.deepEqual([account.delivered.length, slack.calls.length], [0, sent]);
  };

  // A dismissed offer. Its Research button is gone, but a click made before it went can still arrive.
  const domain = 'gone.example';
  const old = await card(slack, domain);
  assert.deepEqual(await dismissOffer(slack.call, old.click, domain), { dismissed: true });
  let before = await readThread(old.key);
  let sent = slack.calls.length;
  const late = await confirmResearch(slack.call, { ...old.click, action: trigger() }, domain, account.deliver);
  assert.deepEqual([late.ok, late.reason], [false, 'stale']);
  await untouched(old.key, before, sent);
  assert.equal(before.state, 'dismissed');
  assert.equal(await store.readAccount(domain), null);
  assert.equal(await threadAccount(old.at.channelId, old.at.threadTs), null);

  // The rep names the account again and the thread gets a new card. The old message stays what it is:
  // a click on it is refused, and the thread keeps the new card.
  const next = await card(slack, domain, old.at, '1765250160.000001');
  assert.notEqual(next.click.messageTs, old.click.messageTs);
  before = await readThread(old.key);
  sent = slack.calls.length;
  assert.equal((await confirmResearch(slack.call, { ...old.click, action: trigger() }, domain, account.deliver)).reason, 'stale');
  // A message in the thread that was never a card, and the thread's card named for another account.
  assert.equal((await confirmResearch(slack.call, { ...next.click, messageTs: '1765250199.999999', action: trigger() }, domain, account.deliver)).reason, 'stale');
  assert.equal((await confirmResearch(slack.call, { ...next.click, action: trigger() }, 'other.example', account.deliver)).reason, 'stale');
  await untouched(old.key, before, sent);
  assert.equal(before.messageTs, next.click.messageTs);
  assert.deepEqual([await store.readAccount(domain), await store.readAccount('other.example')], [null, null]);
  // A click with no id is held to the same rule.
  assert.equal((await confirmResearch(slack.call, old.click, domain, account.deliver)).reason, 'stale');
  await untouched(old.key, before, sent);

  // The thread's own card still starts research.
  const started = await confirmResearch(slack.call, { ...next.click, action: trigger() }, domain, account.deliver);
  assert.deepEqual([started.ok, started.started, account.delivered.length], [true, true, 1]);
  assert.equal(slack.calls.at(-1).ts, next.click.messageTs);

  // A card whose thread record is missing, as after a change of store, is taken up from the click, and
  // remembers the click from then on.
  const lost = { ...place(), messageTs: '1765250170.000001', userId: 'U0REP', action: trigger() };
  const adopted = await confirmResearch(slack.call, lost, 'lost.example', account.deliver);
  assert.deepEqual([adopted.ok, adopted.started, account.delivered.length], [true, true, 2]);
  assert.equal((await confirmResearch(slack.call, lost, 'lost.example', account.deliver)).reason, 'repeat');
  assert.equal(account.delivered.length, 2);
  // Dismissing such a card is recorded too, so a click on Research that arrives after it is refused.
  const bare = { ...place(), messageTs: '1765250171.000001', userId: 'U0REP' };
  assert.deepEqual(await dismissOffer(slack.call, bare, 'bare.example'), { dismissed: true });
  assert.equal((await readThread(threadKey(bare.channelId, bare.threadTs))).state, 'dismissed');
  assert.equal((await confirmResearch(slack.call, { ...bare, action: trigger() }, 'bare.example', account.deliver)).reason, 'stale');
  assert.deepEqual([account.delivered.length, await store.readAccount('bare.example')], [2, null]);
});

test('the app answers only in the conversations it is set to, for a mention, a direct message and a click alike', () => {
  // One conversation: the pilot's channel. A direct message has a conversation of its own, and it is not that one.
  const pilot = { SLACK_ALLOWED_CHANNELS: 'C0PILOT', VERCEL: '1' };
  assert.deepEqual(['C0PILOT', 'c0pilot', 'C0OTHER', 'D0REP', '', undefined, null].map((id) => channelAllowed(id, pilot)), [true, true, false, false, false, false, false]);
  // Several, separated by commas or spaces.
  const several = { SLACK_ALLOWED_CHANNELS: ' C0PILOT, G0PRIVATE\nD0REP ' };
  assert.deepEqual([...allowedChannels(several)], ['C0PILOT', 'G0PRIVATE', 'D0REP']);
  assert.deepEqual(['C0PILOT', 'G0PRIVATE', 'D0REP', 'C0OTHER'].map((id) => channelAllowed(id, several)), [true, true, true, false]);
  // A channel's name is not its id, and names no conversation.
  assert.equal(channelAllowed('C0PILOT', { SLACK_ALLOWED_CHANNELS: '#polygraph-testing' }), false);
  // Left unset, a local server answers everywhere and a deployed one nowhere. `*` says everywhere outright.
  assert.deepEqual([channelAllowed('C0ANY', {}), channelAllowed('C0ANY', { SLACK_ALLOWED_CHANNELS: '  ' })], [true, true]);
  assert.deepEqual([channelAllowed('C0ANY', { VERCEL: '1' }), channelAllowed('D0REP', { VERCEL: '1', SLACK_ALLOWED_CHANNELS: '' })], [false, false]);
  assert.deepEqual([allowedChannels({ VERCEL: '1', SLACK_ALLOWED_CHANNELS: '*' }), channelAllowed('D0REP', { VERCEL: '1', SLACK_ALLOWED_CHANNELS: 'C0PILOT *' })], ['any', true]);
  // The word CHANNELS is every channel, public or private, whatever its id. It is no direct message: that
  // is answered only when its own id is listed beside the word. Nothing that is not a channel's id passes.
  const every = { VERCEL: '1', SLACK_ALLOWED_CHANNELS: 'channels, D0REP000001' };
  assert.deepEqual(['C0TESTING2', 'G0PRIVATE1', 'c0testing2', 'D0REP000001'].map((id) => channelAllowed(id, every)), [true, true, true, true]);
  assert.deepEqual(['D0SOMEONE01', 'U0REP000001', 'T0EXAMPLE01', 'C0', '#testing2', '*', '', undefined, null].map((id) => channelAllowed(id, every)), [false, false, false, false, false, false, false, false, false]);
  assert.deepEqual(['C0TESTING2', 'G0PRIVATE1', 'D0REP000001'].map((id) => channelAllowed(id, { VERCEL: '1', SLACK_ALLOWED_CHANNELS: 'CHANNELS' })), [true, true, false]);
  // It is opted into. A list without the word is still the conversations it names and no other.
  assert.deepEqual(['C0PILOT', 'C0TESTING2', 'G0PRIVATE1'].map((id) => channelAllowed(id, pilot)), [true, false, false]);
  // One function reads the setting, so the word means the same on every way in: the hooks below, the
  // editor's submissions and the agent's own tools all ask channelAllowed.
  for (const file of ['../agent/channels/slack.ts', '../lib/slack-outreach.ts', '../lib/slack-ambient.ts', '../lib/linkedin-mcp.ts', '../lib/outreach-edit.ts'])
    assert.doesNotMatch(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'), /env\.SLACK_ALLOWED_CHANNELS/, file);

  // The Slack channel asks before anything else on each way in. A mention and a direct message are one
  // hook, a message that mentions nobody is a second, and a click is the third. None reads the thread,
  // the store or the domain first.
  const channel = readFileSync(fileURLToPath(new URL('../agent/channels/slack.ts', import.meta.url)), 'utf8');
  assert.match(channel, /\n  onAppMention: inbound,\n  onDirectMessage: inbound,\n/);
  assert.match(channel, /\n  onMessage: reply,\n/);
  assert.match(channel, /async function inbound\([^\n]*\{\n  if \(!answersIn\(message\.channelId, [^\n]*\)\) return null;\n/);
  assert.match(channel, /async function reply\([^\n]*\{\n  if \(!channelAllowed\(message\.channelId\)\) return null;\n/);
  // Two buttons start research, the one for research alone and the one that asks for drafts with it. Both
  // are held to the same list before anything of the click is read.
  assert.match(channel, /if \(action\.actionId !== ACTION\.research && action\.actionId !== ACTION\.draft && action\.actionId !== ACTION\.dismiss\) return;\n    if \(!answersIn\(ctx\.slack\.channelId, 'click'\)\) return;\n/);
  // A press on a rep's outreach review is a click too, and is held to the same list before anything of
  // it is read (test/outreach-delivery.test.mjs holds what a press may do).
  assert.match(channel, /if \(isOutreachAction\(action\.actionId\)\) \{\n      if \(!answersIn\(ctx\.slack\.channelId, 'click'\)\) return;\n/);
  // No other hook takes a message, and none starts research without Slack's id for the click.
  assert.doesNotMatch(channel, /\bon(MessageEdited|Event|Shortcut|SlashCommand)\b\s*[:(]/);
  assert.equal(channel.match(/\bonMessage\b\s*[:(]/g).length, 1);
  // The hook for a message that mentions nobody reads the thread's record and hands the message to the
  // agent as a quiet turn. It posts no card, starts no research and reads no domain out of the message.
  const hook = channel.slice(channel.indexOf('async function reply('), channel.indexOf('const slack = slackChannel('));
  assert.ok(hook.length > 0 && hook.includes('overheard(') && hook.includes("status: 'deferred' as const"));
  assert.doesNotMatch(hook, /openAccount|confirmResearch|startFollower|handoff|domainsIn|tell\(/);
  // The one tool that path adds posts a card and can start no research either: it has the card's
  // follower and nothing of the click's. It takes the domain, and whether the rep asked for outreach
  // drafts with the research. That second word reaches the card's buttons and nothing that runs: the tool
  // and the text beside it name no way to start research, to draft or to show a review.
  const tool = readFileSync(fileURLToPath(new URL('../agent/tools/open_account_card.ts', import.meta.url)), 'utf8');
  const ambient = readFileSync(fileURLToPath(new URL('../lib/slack-ambient.ts', import.meta.url)), 'utf8');
  for (const source of [tool, ambient]) assert.doesNotMatch(source, /confirmResearch\(|startResearch|research-start|admitRun|handoff|startReviewer|recordIntent|reviewAfterResearch|prepareOffer/);
  // It takes the domain and, at most, one of two words beside it: that a draft was asked for
  // (test/slack-carried-draft.test.mjs), or that research and drafts were asked for together
  // (test/outreach-intent.test.mjs). Neither is text, and neither starts anything.
  assert.match(tool, /inputSchema: z\.object\(\{\n    domain: domainInput,\n    then: z\.enum\(\['draft'\]\)\.optional\(\)\.describe\([^\n]*\),\n    outreach: z\.boolean\(\)\.optional\(\)\.describe\([^\n]*\),\n  \}\),/);
  assert.deepEqual([...tool.matchAll(/^    (\w+): /gm)].map((match) => match[1]), ['domain', 'then', 'outreach']);
  assert.match(tool, /openCardFromTurn\(botCall\(\), ctx\.session\.auth\.current, domain, \(key, follower\) => startFollower\(key, follower\), then, \{ drafts: outreach === true \}\),/);
  assert.ok(channel.includes('confirmResearch(client(ctx), { ...place, action: clickId }, domain,'));
  assert.equal(channel.match(/\bconfirmResearch\(/g).length, 1);
});

test('channel mode can be enabled independently of the existing direct-message list', () => {
  const env = { VERCEL: '1', SLACK_CHANNEL_MODE: 'CHANNELS', SLACK_ALLOWED_CHANNELS: 'D0REP0001' };
  assert.deepEqual(['C0CQRB0UQJJ', 'G0PRIVATE', 'D0REP0001', 'D0OTHER01'].map(id => channelAllowed(id, env)), [true, true, true, false]);
});
