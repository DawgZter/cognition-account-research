// A draft asked for before the thread has its account: “draft an email to someone at modal”, the agent's
// offer of the company, and the rep's “yea”. Seen live, the pick was answered with the card and nothing
// else, and the rep had to ask for the draft a second time. These tests hold what carries it now, against
// stand-ins: the store is a temporary folder and Slack is a recorder. Nothing here reaches Slack, a
// provider or a model.
//
// What is held: the pick carries the request once, through the tool that opens the card. An account with
// research is drafted from in that same turn. A pick and a press ask for a draft and can send nothing.
//
// A company nobody has researched used to be answered with two messages, seen live: the card, “has not
// been researched yet. Research it?”, and under it “A draft for … is written once research has finished.”
// with a button of its own. It is one message now. The card says the research comes first and offers
// research and that draft as one button, on both ways a company arrives: named with its domain in the
// message that asks, which no model reads, and found by the agent and picked. That press starts the one
// run that does both, with the rep's own words as the direction for the draft, and nothing is posted
// under the card. Only while a run someone else started is still filling the record, when the card has no
// button to offer, does the request still wait under the card, and one press after research takes it, once.
//
// What no test here shows is that a model passes `then` when it should, or writes the draft it is told
// to, or how the card reads in a live Slack thread.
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
const { DRAFTS_AFTER_RESEARCH, draftsDirection } = await import('../lib/outreach-tools.ts');
const { requestFor } = await import('../lib/research-start.ts');
const { ACTION, proposal } = await import('../lib/slack-report.ts');
const { askIn, channelAsked, confirmResearch, directionOf, dismissOffer, keepAsk, kindAsked, openAccount, pendingAsk, readThread, threadKey } = await import('../lib/slack-account.ts');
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
const ids = (message) => buttons(message).map((button) => button.action_id);
// The card's three buttons where it offers research and drafts as one press, and its two where it does not.
const BOTH = [ACTION.draft, ACTION.research, ACTION.dismiss];
const PLAIN = [ACTION.research, ACTION.dismiss];
// The account session, as a function that notes what it was sent.
function session() {
  const delivered = [];
  return { delivered, deliver: async (message, run) => (delivered.push({ message, runId: run.id }), { sessionId: 'wrun_carried' }) };
}
let clicks = 0;
const click = () => `1765260200.${++clicks}.c0ffee`;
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
  // A company with nothing to draft from is answered by the card alone, wherever the agent reads of it:
  // the card says the research comes first and offers both as one button, and the agent adds nothing.
  assert.match(CARRIED_DRAFT, /For a company with no research to draft from yet, the card itself tells the rep that the research comes first and offers research and the draft they asked for as one button, so the card is the whole answer and your turn ends there: add nothing to it\./);
  assert.match(CARRIED_DRAFT, /Only while research that someone else started is still running does the request wait under the card/);
  assert.match(guide, /For a company with no research to draft from, the card is the whole answer and your turn ends on it: it tells the rep that the research comes first and offers research and that draft as one button/);
  assert.match(tool, /or that the card offers the rep research and that draft as one button and your turn ends on the card\./);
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

test('a draft asked of a company nobody has researched is answered by one message: the card says the research comes first, and one press starts research and that draft', async () => {
  const slack = slackRecorder();
  const domain = 'unresearched.example';
  const at = place();
  const key = threadKey(at.channelId, at.threadTs);
  const SENTENCE = 'I can research it and then write the draft you asked for.';
  const offers = (recorder) => recorder.calls.filter((sent) => ids(sent).includes(DRAFT_ACTION)).length;

  // The rep's message, which mentions nobody and names the company without its domain. The channel keeps
  // what it asks for as it is written, for that rep in that thread: a draft, and nothing of research.
  const WORDS = 'draft a LinkedIn note to their CTO at Acme';
  assert.deepEqual([askIn(WORDS), await keepAsk(at, 'U0REP', WORDS), await pendingAsk(at, 'U0REP')], ['draft', 'draft', 'draft']);
  // “The first one”, after the agent offered the company. It says nothing of drafts and leaves the ask standing.
  assert.equal(await keepAsk(at, 'U0REP', 'the first one'), null);
  const pick = '1765260905.000001';
  const answered = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');

  // One message in the thread, and the turn ends on it. It says what stands in the way and what the one
  // press does about it, and leads with that press. Research alone and “Not now” stay beside it.
  assert.deepEqual([answered.opened, answered.draft, cardEndsTurn(answered), slack.calls.length, offers(slack)], [true, undefined, true, 1, 0]);
  const card = slack.calls[0];
  assert.deepEqual([card.operation, card.channel, card.thread_ts], ['chat.postMessage', at.channelId, at.threadTs]);
  assert.equal(card.blocks[0].text.text, '*unresearched.example* has not been researched yet. ' + SENTENCE);
  assert.equal(card.text, 'unresearched.example has not been researched yet. ' + SENTENCE);
  assert.deepEqual(card.blocks.map((block) => block.type), ['section', 'actions']);
  assert.deepEqual(buttons(card).map((button) => [button.action_id, button.text.text, button.value, button.style, Boolean(button.confirm)]), [
    [ACTION.draft, 'Research and draft outreach', domain, 'primary', false],
    [ACTION.research, 'Research only', domain, undefined, false],
    [ACTION.dismiss, 'Not now', domain, undefined, false],
  ]);
  // The sentence is the card's own and holds none of the rep's words.
  assert.doesNotMatch(JSON.stringify(card.blocks) + card.text, /LinkedIn|CTO|Acme|U0REP/);
  // The thread keeps how the ask was answered and the rep's words, for the run a press starts. Nothing
  // waits under the card, nothing was researched, and the ask has reached its card and is used up.
  let thread = await readThread(key);
  assert.deepEqual([thread.carried, thread.drafts, thread.asked, thread.pending, thread.askedBy, await store.readAccount(domain), await pendingAsk(at, 'U0REP')], ['research-first', true, WORDS, undefined, 'U0REP', null, null]);
  // What the agent is told: the card is the whole answer, and it writes and offers nothing.
  assert.match(answered.note, /it is the whole answer\. unresearched\.example has no research to draft from yet, so the draft the rep asked for was not written: the card tells them the research comes first and offers research and that draft as one button/);
  assert.match(answered.note, /Write no draft now, offer none for later, and say nothing about the card\.$/);

  // A step of that turn that runs again ends on the same card and posts nothing. A later message in the
  // thread carries nothing, whatever the tool is handed.
  const again = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([again.opened, again.draft, cardEndsTurn(again), again.note, slack.calls.length], [true, undefined, true, answered.note, 1]);
  const later = await openCardFromTurn(slack.call, turn(at, '1765260905.000002'), domain, follow, 'draft');
  assert.deepEqual([later.opened, later.draft, slack.calls.length], [false, undefined, 1]);

  // A start the server refuses leaves the card offering what it offered, with the reason and the same
  // sentence, so the rep presses again and is not sent to a second message.
  const refusing = session();
  process.env.RESEARCH_MAX_RUNS_PER_DAY = '0';
  try {
    const refused = await confirmResearch(slack.call, { ...at, messageTs: thread.messageTs, userId: 'U0REP', action: click() }, domain, refusing.deliver, { outreach: true });
    assert.deepEqual([refused.ok, refusing.delivered.length], [false, 0]);
  } finally {
    delete process.env.RESEARCH_MAX_RUNS_PER_DAY;
  }
  const kept = slack.calls.at(-1);
  assert.deepEqual([kept.operation, kept.ts, kept.blocks[0].text.text, ids(kept), (await readThread(key)).drafts], ['chat.update', thread.messageTs, '*unresearched.example* has not been researched yet. ' + SENTENCE, BOTH, true]);
  assert.match(kept.blocks[1].text.text, /Research did not start/);

  // The rep's one press. It starts the run that researches and then drafts, and their own words go with
  // it as the direction for the draft, so who it is to and which channel they named reach the drafting.
  const run = session();
  const confirmed = await confirmResearch(slack.call, { ...at, messageTs: thread.messageTs, userId: 'U0REP', action: click() }, domain, run.deliver, { outreach: true });
  const started = (await store.readAccount(domain)).run;
  assert.deepEqual([confirmed.ok, confirmed.started, confirmed.drafts], [true, true, { runId: started.id, since: started.startedAt, asked: WORDS }]);
  assert.deepEqual(run.delivered, [{ message: requestFor(domain, 'first') + DRAFTS_AFTER_RESEARCH + draftsDirection(WORDS), runId: started.id }]);
  assert.match(run.delivered[0].message, /The rep asked in these words: “draft a LinkedIn note to their CTO at Acme” Where they name a person the research published, have the drafts written to that person/);
  // What the review after research is then of is read from the same words, as the channel reads it: the
  // one thing they asked for, on the channel they named (agent/channels/slack.ts).
  assert.deepEqual([channelAsked(confirmed.drafts.asked), kindAsked(confirmed.drafts.asked)], ['linkedin', 'note']);
  // The press redrew the card in place. There is still one message in the thread, and nothing under it.
  thread = await readThread(key);
  assert.deepEqual([slack.posted().length, offers(slack), slack.calls.at(-1).operation, slack.calls.at(-1).ts, thread.drafts, thread.asked, thread.pending, thread.startedBy], [1, 0, 'chat.update', thread.messageTs, undefined, undefined, undefined, 'U0REP']);
  // The pick's turn, run once more while that research is at work: still the card, and no second offer.
  const late = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([late.opened, late.draft, slack.posted().length, offers(slack), (await readThread(key)).pending], [true, undefined, 1, 0, undefined]);

  // The other way a company arrives: the message that asks for the draft names the domain, as a mention
  // or a direct message, and is answered with no model, from its own words, as the channel does it. It is
  // the same one card, and the words of that message go with the press.
  const named = 'named.example';
  const mentioned = place();
  const text = `<@U0LABBOT> draft a message to someone at <http://${named}|${named}>`;
  assert.deepEqual([askIn(text), directionOf(text)], ['draft', 'draft a message to someone at named.example']);
  const direct = slackRecorder();
  const opened = await openAccount(direct.call, { ...mentioned, mentionTs: mentioned.threadTs, userId: 'U0REP', said: askIn(text), words: directionOf(text) }, named);
  assert.deepEqual([opened.posted, direct.calls.length, direct.calls[0].blocks[0].text.text, ids(direct.calls[0]), offers(direct)], [true, 1, '*named.example* has not been researched yet. ' + SENTENCE, BOTH, 0]);
  assert.deepEqual([opened.thread.carried, opened.thread.drafts, opened.thread.asked, opened.thread.pending], ['research-first', true, 'draft a message to someone at named.example', undefined]);
  const direction = session();
  const pressed = await confirmResearch(direct.call, { ...mentioned, messageTs: opened.thread.messageTs, userId: 'U0REP', action: click() }, named, direction.deliver, { outreach: true });
  assert.deepEqual([pressed.drafts.asked, direction.delivered[0].message], ['draft a message to someone at named.example', requestFor(named, 'first') + DRAFTS_AFTER_RESEARCH + draftsDirection('draft a message to someone at named.example')]);
  // “A message”, with no channel named, is not read as one: the review is of the email where one can go.
  assert.deepEqual([channelAsked(pressed.drafts.asked), kindAsked(pressed.drafts.asked)], [undefined, undefined]);

  // “Research only” on such a card researches alone: no draft is asked of the run and none is owed.
  const only = place();
  const onlyCard = await openAccount(direct.call, { ...only, mentionTs: only.threadTs, userId: 'U0REP', said: 'draft', words: 'draft an email to their CTO' }, 'research-only.example');
  const alone = session();
  const plainPress = await confirmResearch(direct.call, { ...only, messageTs: onlyCard.thread.messageTs, userId: 'U0REP', action: click() }, 'research-only.example', alone.deliver);
  assert.deepEqual([plainPress.ok, plainPress.started, plainPress.drafts, alone.delivered.map((sent) => sent.message)], [true, true, undefined, [requestFor('research-only.example', 'first')]]);

  // The same words about an account that already has research change nothing where no model reads them:
  // the card is the saved account's, with no button for both and nothing kept.
  await researched('known.example');
  const known = place();
  const saved = await openAccount(direct.call, { ...known, mentionTs: known.threadTs, userId: 'U0REP', said: 'draft', words: 'draft an email to their CTO' }, 'known.example');
  assert.deepEqual([ids(direct.calls.at(-1)), saved.thread.carried, saved.thread.drafts, saved.thread.asked], [[ACTION.open, ACTION.research], undefined, undefined, undefined]);
  // A company research could not identify has nothing to draft from either. Its card offers the one
  // press for both as well, and nothing waits under it.
  await admit('unidentified.example');
  await research.settleRun('unidentified.example', 'completed');
  const unidentified = slackRecorder();
  const retried = await openCardFromTurn(unidentified.call, turn(place(), '1765260905.000003'), 'unidentified.example', follow, 'draft');
  assert.deepEqual([retried.opened, retried.draft, cardEndsTurn(retried), unidentified.calls.length, ids(unidentified.calls[0])], [true, undefined, true, 1, [ACTION.open, ACTION.draft, ACTION.research]]);

  // The ask and its words are the rep's own. A colleague who has the card opened in the rep's thread
  // inherits neither, and the rep's ask still stands.
  const shared = place();
  await keepAsk(shared, 'U0REP', WORDS);
  const theirs = slackRecorder();
  const colleague = await openCardFromTurn(theirs.call, turn(shared, '1765260905.000004', 'U0OTHER'), 'shared.example', follow);
  const sharedThread = await readThread(threadKey(shared.channelId, shared.threadTs));
  assert.deepEqual([colleague.opened, ids(theirs.calls[0]), theirs.calls[0].blocks[0].text.text, sharedThread.carried, sharedThread.asked, await pendingAsk(shared, 'U0REP')], [true, PLAIN, '*shared.example* has not been researched yet.', undefined, undefined, 'draft']);
  // The rep's words on record reach the card also when the agent passes nothing: it costs a button.
  const forgotten = place();
  await keepAsk(forgotten, 'U0REP', WORDS);
  const quiet = slackRecorder();
  const unasked = await openCardFromTurn(quiet.call, turn(forgotten, '1765260905.000005'), 'forgotten.example', follow);
  assert.deepEqual([unasked.opened, unasked.draft, quiet.calls.length, ids(quiet.calls[0]), (await readThread(threadKey(forgotten.channelId, forgotten.threadTs))).asked], [true, undefined, 1, BOTH, WORDS]);
  // “Research only”, said since, takes the draft back, whatever the agent still passes.
  const withdrawn = place();
  await keepAsk(withdrawn, 'U0REP', WORDS);
  assert.equal(await keepAsk(withdrawn, 'U0REP', 'actually, research only'), 'research');
  const back = slackRecorder();
  await openCardFromTurn(back.call, turn(withdrawn, '1765260905.000006'), 'withdrawn.example', follow, 'draft');
  assert.deepEqual([back.calls.length, ids(back.calls[0]), back.calls[0].blocks[0].text.text], [1, PLAIN, '*withdrawn.example* has not been researched yet.']);

  // With no such ask the offer is the one it always was, and research and drafts asked together keep
  // their own.
  assert.deepEqual([proposal('plain.example').text, proposal('plain.example', { draftAsked: true }).text, proposal('plain.example', { drafts: true }).text], ['plain.example has not been researched yet. Research it?', 'plain.example has not been researched yet. Research it?', 'plain.example has not been researched yet. Research it and draft outreach?']);
  assert.equal(proposal('plain.example', { drafts: true }).blocks[0].text.text, '*plain.example* has not been researched yet.');
});

test('while a run someone else started is still filling the record the request waits under the card, and one press after research takes it once', async () => {
  const slack = slackRecorder();
  const domain = 'fresh.example';
  const at = place();
  const pick = '1765260910.000001';
  // Somebody else's first run is at work on the account, so the card shows its progress and has no
  // button to offer. This is the one case left with a message under the card.
  await admit(domain);

  const waits = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([waits.opened, waits.draft, cardEndsTurn(waits)], [true, 'waiting', true]);
  assert.match(waits.note, /has no finished research to draft from, so the draft the rep asked for was not written\./);
  // Two messages in the thread: the card of the run at work, and under it the request, with its one control.
  assert.equal(slack.calls.length, 2);
  const [card, offer] = slack.posted();
  assert.deepEqual([card.thread_ts, buttons(card).map((button) => button.action_id)], [at.threadTs, [ACTION.open]]);
  assert.deepEqual([offer.channel, offer.thread_ts, buttons(offer).map((button) => [button.action_id, button.value, button.confirm])], [at.channelId, at.threadTs, [[DRAFT_ACTION, domain, undefined]]]);
  assert.equal(offer.blocks[0].text.text, 'The draft <@U0REP> asked for is written from research on *fresh.example*. When the card above shows that research has finished, press *Write the draft*.');
  // Kept on the thread's record, under that message. No run was started for it.
  const key = threadKey(at.channelId, at.threadTs);
  const bound = await readThread(key);
  const held = bound.pending;
  const filling = (await store.readAccount(domain)).run.id;
  assert.deepEqual([typeof held.ts, held.by, held.ts === bound.messageTs, bound.carried, bound.drafts], ['string', 'U0REP', false, 'draft', undefined]);

  // The same step again offers it once, and a later message carries nothing.
  const again = await openCardFromTurn(slack.call, turn(at, pick), domain, follow, 'draft');
  assert.deepEqual([again.opened, again.draft, cardEndsTurn(again), slack.calls.length], [false, 'waiting', true, 2]);
  const later = await openCardFromTurn(slack.call, turn(at, '1765260910.000002'), domain, follow, 'draft');
  assert.deepEqual([later.draft, slack.calls.length], [undefined, 2]);

  const press = (messageTs = held.ts, userId = 'U0REP') => pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs, userId }, domain);
  // Pressed while that first run is still filling the record: nothing is taken, nothing is redrawn, and
  // the rep who pressed is told why.
  const running = await press();
  assert.deepEqual([running.kind, /Research on `fresh\.example` has not finished, so there is nothing to draft from yet\./.test(running.why)], ['not_ready', true]);
  await resolve(domain);
  assert.equal((await press()).kind, 'not_ready');
  // Nothing here started a run of its own: the one at work is still the one that was.
  assert.deepEqual([(await readThread(key)).pending, slack.calls.length, (await store.readAccount(domain)).run.id], [held, 2, filling]);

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
  // A first run someone else started is at work, so the request waits under the card.
  await admit(domain);
  const waits = await openCardFromTurn(slack.call, turn(at, '1765260920.000001'), domain, follow, 'draft');
  assert.equal(waits.draft, 'waiting');
  const key = threadKey(at.channelId, at.threadTs);
  const held = (await readThread(key)).pending;

  // Research finishes, and the rep asks for the draft in the thread before pressing: a version is saved.
  await resolve(domain);
  await research.settleRun(domain, 'completed');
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

test('a card the rep turned down leaves nothing behind it, and the thread starts without a draft when it is given its account again', async () => {
  const slack = slackRecorder();
  const domain = 'declined.example';
  const at = place();
  await openCardFromTurn(slack.call, turn(at, '1765260930.000001'), domain, follow, 'draft');
  const key = threadKey(at.channelId, at.threadTs);
  const bound = await readThread(key);
  // One message, and no request kept under it.
  assert.deepEqual([slack.calls.length, bound.carried, bound.drafts, bound.pending], [1, 'research-first', true, undefined]);

  // “Not now” on the card. The card says so in place, and no second message is left standing in the
  // thread with a button of its own.
  assert.deepEqual(await dismissOffer(slack.call, { ...at, messageTs: bound.messageTs, userId: 'U0REP' }, domain), { dismissed: true });
  const turnedDown = slack.calls.at(-1);
  assert.deepEqual([slack.calls.length, turnedDown.operation, turnedDown.ts, buttons(turnedDown), turnedDown.text], [2, 'chat.update', bound.messageTs, [], 'declined.example was not researched.']);
  // A press on the button it offered, delivered late, starts nothing.
  const late = await confirmResearch(slack.call, { ...at, messageTs: bound.messageTs, userId: 'U0REP', action: click() }, domain, session().deliver, { outreach: true });
  assert.deepEqual([late.ok, late.reason, await store.readAccount(domain)], [false, 'stale', null]);
  // Nor is there a draft waiting to be pressed for: the thread holds no account.
  const sent = slack.calls.length;
  const pressed = await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: bound.messageTs, userId: 'U0REP' }, domain);
  assert.deepEqual([pressed.kind, /This thread no longer holds `declined\.example`, so that draft is not waiting\./.test(pressed.why), slack.calls.length], ['stale', true, sent]);

  // Named again with no draft asked for, the thread holds the account, the card is the plain offer and
  // nothing of the earlier ask is left on it.
  const reopened = await openCardFromTurn(slack.call, turn(at, '1765260930.000002'), domain, follow);
  const fresh = await readThread(key);
  assert.deepEqual([reopened.opened, reopened.draft, ids(slack.calls.at(-1)), fresh.carried, fresh.drafts, fresh.asked, fresh.pending], [true, undefined, PLAIN, undefined, undefined, undefined, undefined]);
  assert.deepEqual(await pressDraft(slack.call, { channelId: at.channelId, threadTs: at.threadTs, messageTs: fresh.messageTs, userId: 'U0REP' }, domain), { kind: 'stale' });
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
