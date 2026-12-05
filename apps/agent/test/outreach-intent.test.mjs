// “Research this company and draft outreach”, said once, through to the approved send, on both ways in.
// Everything is a stand-in: the store is a temporary folder, Slack is a recorder, the account session is a
// function that notes what it was sent, Prose writes the text a test gives it, and Gmail and LinkedIn
// are objects that note what they were asked to write. Every review here is made on a server set to its
// sandbox address, so even the stand-in mailbox is never asked to write to the person. Nothing reaches
// Slack, a provider or a model, and nothing is sent to anyone.
//
// What is held:
//   Slack  the ask rides on the card, also when the company had to be found first. The rep's press on
//          “Research and draft outreach” starts the run the entry page's combined request starts, and
//          when that run has closed the rep who pressed is shown the review, once, without asking again.
//   Web    a browser is a rep's only by a link that rep was shown in Slack, which works once. The combined
//          request keeps who asked, their page is told when the draft is ready, and their press sends.
//   Both   the review is the saved copy of the draft that run wrote, to the recipient on record, from the
//          rep's own account. A press writes once, from either door, and the same words do not reach the
//          same address twice whichever door asks. Research alone is as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
const libDir = fileURLToPath(new URL('../lib/', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'ACCOUNT_PAGE_ORIGIN', 'RESEARCH_MAX_RUNS_PER_DAY', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS', 'GMAIL_CONNECTOR', 'GMAIL_SEND_ENABLED', 'LINKEDIN_SEND_ENABLED', 'LINKEDIN_ACCOUNTS', 'UNIPILE_API_KEY', 'OUTREACH_SENDER_DOMAINS', 'OUTREACH_SANDBOX_EMAIL', 'OUTREACH_SANDBOX_LINKEDIN', 'PROSE_API_KEY']) delete process.env[name];
// A named model, so a run is admitted as the agent's and can be asked for drafts. No test here runs one.
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'outreach-intent-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), RESEARCH_MODEL: 'anthropic:test-model' });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const { DRAFTS_AFTER_RESEARCH, draftsDirection, knowledgeFrom } = await import('../lib/outreach-tools.ts');
const { requestFor, startResearch } = await import('../lib/research-start.ts');
const { ACTION, accountOrigin, proposal } = await import('../lib/slack-report.ts');
const { PENDING_ASK_MS, askIn, channelAsked, confirmResearch, directionOf, dismissOffer, draftWords, draftsAsked, keepAsk, kindAsked, openAccount, pendingAsk, readThread, syncAccount, threadKey } = await import('../lib/slack-account.ts');
const { DRAFT_ACTION, cardEndsTurn, carryFor, heardAuth, openCardFromTurn } = await import('../lib/slack-ambient.ts');
const { OUTREACH_ACTION, connectAsk, connectFromTurn, outreachClick, showConnection, showReviewFor, webLinkUrl } = await import('../lib/slack-outreach.ts');
const { actOnOffer, changeOffer, draftOfRun, prepareFirst, prepareOffer, readOffer, whyNoReview } = await import('../lib/outreach-delivery.ts');
const { intentOf, recordIntent, runClosed, waitingFor } = await import('../lib/outreach-intent.ts');
const { LINK_TTL_MS, SESSION_TTL_MS, createLink, endSession, linkStands, redeemLink, sessionRep } = await import('../lib/rep-session.ts');
const { WEB_PLACE, actOnWebReview, prepareWebReview, reviewStatus } = await import('../lib/web-review.ts');

// ---------------------------------------------------------------- Stand-in records
const skill = (name) => readFileSync(join(agentDir, 'skills', name, 'SKILL.md'), 'utf8');
const knowledge = knowledgeFrom({ 'cognition-messaging': skill('cognition-messaging'), 'cognition-proof': skill('cognition-proof'), 'cognition-products': skill('cognition-products') });
const at = '2026-12-01T00:00:00.000Z';
const person = (key, name, title, over = {}) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' }, ...over });
const JAVA = 'platform-is-retiring-its-java-8-services-by-june-30';
const finding = {
  id: JAVA,
  title: 'Platform is retiring its Java 8 services by June 30',
  summary: 'The engineering blog gives every Java 8 service a retirement date, with 214 libraries left to move.',
  kind: 'Deadline',
  strength: 'strong',
  date: '2026-06-30',
  people: [],
  team: 'Platform',
  sources: [{ url: 'https://example.com/engineering/retiring-java-8', canonical: 'example.com/engineering/retiring-java-8', publisher: 'example.com', date: '2026-03-02', passage: 'We are retiring every Java 8 service by June 30. There are 214 libraries left to move.', relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
const BODY = [
  'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
  'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
  'Worth 20 minutes to see whether the last libraries fit the same pattern?',
].join('\n\n');
const NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster. Would value connecting.';
const SUBJECT = 'Java 8 retirement by June 30';
// The passage of Cognition's knowledge the draft's one claim about Cognition rests on, as the skill states it.
const PASSAGE = 'Itaú: 6x faster .NET→Java (59 services)';
// Prose, stood in for: it writes the email and the LinkedIn text a test gives it, so a version holds
// exactly those words. No model wrote them and no tool is handed them.
const proseWriting = (email, linkedin) => ({
  env: { PROSE_API_KEY: 'test-key' },
  http: async (_url, init) => Response.json({ choices: [{ message: { content: /LinkedIn/.test(JSON.parse(init.body).messages[0].content) ? linkedin : email.subject + '\n\n' + email.body } }] }),
});
const CHECKED = 'Each statement is the engineering blog’s or the Itaú passage’s, attributed as its source has it.';
const profileOf = (domain) => 'https://www.linkedin.com/in/ada-' + domain.split('.')[0];
// What research saves into the run that is open: the company, Ada with a work address and a profile, and
// one finding. Nothing here admits or closes a run.
const fill = (domain, ada = {}) =>
  store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@' + domain }, linkedinUrl: profileOf(domain), ...ada }),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform'),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [structuredClone(finding)], tools: [], orgs: [] };
  });
// The session every run here is started in, as the stand-in account session answers (`session` below).
// A draft the run's own turn has written is written from it, which is what marks the version as that
// run's (writeDraft in lib/outreach.ts). A draft written from anywhere else names another session, or none.
const RUN_SESSION = 'wrun_intent';
// A draft as outreach returns one: Prose writes it, in the session given, and the specialist's review
// approves both parts on the finding and the one passage it states. `over` says who it is to and what
// the stand-in writes, where that is not the email and the note to Ada.
const draft = async (domain, over = {}, from) => {
  const { person = 'ada-lovelace', email = { subject: SUBJECT, body: BODY }, linkedin = NOTE } = over;
  const made = await outreach.writeDraft(domain, { person, capabilities: [PASSAGE] }, { knowledge, prose: proseWriting(email, linkedin), ...(from ? { session: from } : {}) });
  assert.equal(made.written, true, made.detail);
  return { ...made, ...(await outreach.reviewDraft(domain, person, { findings: [JAVA], proof: { quote: PASSAGE }, email: { decision: 'approve', reason: CHECKED }, linkedin: { decision: 'approve', reason: CHECKED } }, undefined, made.id)) };
};
// The work a run asked for research and drafts does, as it lands in the records, and the turn's end.
async function researchedAndDrafted(domain, runId) {
  await fill(domain);
  await draft(domain, {}, RUN_SESSION);
  await research.settleRun(domain, 'completed', { runId });
}
// An account researched and drafted some time ago, by a run nobody asked drafts of.
async function savedEarlier(domain) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await fill(domain);
  await draft(domain);
  await research.settleRun(domain, 'completed');
  // The next run begins at a later moment than the draft was saved at.
  await sleep(5);
}

// ---------------------------------------------------------------- Stand-in providers
const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
const OTHER = { teamId: 'T0EXAMPLE', userId: 'U0OTHER001' };
const MAILBOX = 'rep@cognition.example';
// Where a server's sandbox sends every email, whoever the draft is for. The ledger that keeps the same
// words from reaching the same address twice is one for the whole store and has no account in its key, on
// purpose, and every draft here is the same words. So each journey that sends is a server with a sandbox
// address of its own: the Slack journey's and the web journey's. Neither depends on the other having run,
// and each still shows that a second send of its own copy to its own address is refused.
const SANDBOX = 'sandbox-slack@cognition.example';
const WEB_SANDBOX = 'sandbox-web@cognition.example';
const settings = (over = {}) => ({ gmailConnector: 'accounts.google.com/test', senderDomains: [], sendEmail: true, sendLinkedin: true, linkedin: new Map(), sandbox: { email: SANDBOX }, ...over });
function gmail({ address = MAILBOX } = {}) {
  const calls = [];
  const box = { address, connected: true };
  const client = {
    latestThread: async (to) => (calls.push(['latestThread', to]), null),
    signature: async () => '',
    send: async (mime, threadId) => (calls.push(['send', mime, threadId]), { ok: true, id: 'gmail-' + calls.length }),
    saveDraft: async (mime, threadId) => (calls.push(['saveDraft', mime, threadId]), { ok: true, id: 'gmail-draft-' + calls.length }),
  };
  const asked = [];
  return { box, calls, asked, writes: () => calls.filter(([name]) => name === 'send' || name === 'saveDraft'), mailbox: async (actor, options) => (asked.push([actor, options]), box.connected ? { ok: true, address: box.address, client } : { ok: false, reason: 'not_connected' }) };
}
function linkedin({ name = 'Rep Example', accountId = 'acc_rep00001', relation = 'not_connected' } = {}) {
  const calls = [];
  const client = {
    member: async (_account, slug) => ({ providerId: 'provider-' + slug, name: 'Ada Lovelace', relation }),
    conversation: async () => ({ member: { relation }, state: 'none', messages: [] }),
    post: async () => {
      throw new Error('UniPile 404: Not found');
    },
    invite: async (...args) => (calls.push(['invite', ...args]), { ok: true, id: 'li-1' }),
    message: async (...args) => (calls.push(['message', ...args]), { ok: true, id: 'li-2' }),
    comment: async (...args) => (calls.push(['comment', ...args]), { ok: true, id: 'li-3' }),
  };
  return { calls, seatOf: async () => ({ ok: true, accountId, name, client }) };
}
const headers = (mime) => mime.slice(0, mime.indexOf('\r\n\r\n'));
const sentTo = (address) => new RegExp(`^From: ${MAILBOX}\\r\\nTo: ${address}\\r\\nSubject: ${SUBJECT}\\r\\n`);

// Slack, as a recorder: every call succeeds and a post gets a new ts.
function slackRecorder() {
  const calls = [];
  let posts = 0;
  const call = async (operation, body) => {
    const sent = { operation, ...structuredClone(body) };
    calls.push(sent);
    return { ok: true, ts: operation === 'chat.update' ? body.ts : `1765260000.${String(++posts).padStart(6, '0')}` };
  };
  return { call, calls, last: () => calls.at(-1) };
}
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const ids = (message) => buttons(message).map((element) => element.action_id);
const words = (message) => JSON.stringify(message.blocks);
// The account session, as a function that notes what it was sent.
function session() {
  const delivered = [];
  return { delivered, deliver: async (message, run) => (delivered.push({ message, runId: run.id }), { sessionId: RUN_SESSION }) };
}
let threads = 0;
const place = (channelId = 'C0PILOT001') => ({ channelId, threadTs: `1765260100.${String(++threads).padStart(6, '0')}`, teamId: REP.teamId });
let triggers = 0;
const trigger = () => `1765260200.${++triggers}.c0ffee`;
const HOOK = 'https://hooks.slack.com/actions/T0EXAMPLE/1/abc';

test('in Slack the ask rides on the card, one press starts research and drafts, and the rep who pressed is shown the review once and sends from it', async () => {
  const domain = 'combined.example';
  const slack = slackRecorder();
  const mail = gmail();
  const hooks = [];
  const deps = { settings: settings(), mailbox: mail.mailbox, http: async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok')) };

  // The words of a mention that names the domain say whether drafts were asked for too. A domain, Slack's
  // own markup and a refusal ask for none.
  assert.equal(draftsAsked('<@U0LABBOT> research <http://combined.example|combined.example> and draft outreach'), true);
  assert.equal(draftsAsked('<@U0LABBOT> look into combined.example, then write me an email to their CTO'), true);
  for (const none of ['<@U0LABBOT> <http://combined.example|combined.example>', '<@U0LABBOT> research combined.example', 'research <http://outreach.io|outreach.io>', 'research outreach.io please', 'research combined.example, no drafts yet', 'research combined.example without outreach']) assert.equal(draftsAsked(none), false, none);

  // The card for a company nobody has researched leads with the one button for both, and keeps the one
  // for research alone beside it. Opening it researched nothing.
  const at = place();
  const opened = await openAccount(slack.call, { ...at, mentionTs: at.threadTs, userId: REP.userId, drafts: true }, domain);
  assert.equal(opened.posted, true);
  assert.deepEqual(buttons(slack.calls[0]).map((button) => [button.action_id, button.text.text, button.value, button.style, Boolean(button.confirm)]), [
    [ACTION.draft, 'Research and draft outreach', domain, 'primary', false],
    [ACTION.research, 'Research only', domain, undefined, false],
    [ACTION.dismiss, 'Not now', domain, undefined, false],
  ]);
  assert.equal(slack.calls[0].text, 'combined.example has not been researched yet. Research it and draft outreach?');
  assert.deepEqual([await store.readAccount(domain), (await readThread(opened.thread.key)).drafts], [null, true]);
  // With no such ask the card is the one it always was.
  assert.deepEqual(ids(proposal('plain.example')), [ACTION.research, ACTION.dismiss]);

  // The rep's press on that button. It starts the run the entry page's combined request starts: the
  // research request with the drafts sentence, and nothing else.
  const account = session();
  const click = { ...at, messageTs: opened.thread.messageTs, userId: REP.userId, action: trigger() };
  const confirmed = await confirmResearch(slack.call, click, domain, account.deliver, { outreach: true });
  const run = (await store.readAccount(domain)).run;
  assert.deepEqual([confirmed.ok, confirmed.started, confirmed.drafts], [true, true, { runId: run.id, since: run.startedAt }]);
  assert.deepEqual(account.delivered, [{ message: requestFor(domain, 'first') + DRAFTS_AFTER_RESEARCH, runId: run.id }]);
  // The same click delivered again starts nothing, as for any click on the card.
  assert.equal((await confirmResearch(slack.call, click, domain, account.deliver, { outreach: true })).reason, 'repeat');
  assert.equal(account.delivered.length, 1);
  // The ask has been used: the card a finished run leaves offers a plain refresh.
  assert.equal((await readThread(opened.thread.key)).drafts, undefined);

  // Who pressed and where is kept under the run, as the channel keeps it (agent/channels/slack.ts).
  const intent = await recordIntent(domain, { id: run.id, origin: 'slack', rep: REP, place: { channelId: at.channelId, threadTs: at.threadTs } });
  assert.deepEqual([intent.state, intent.rep, intent.place, intent.origin], ['waiting', REP, { channelId: at.channelId, threadTs: at.threadTs }, 'slack']);
  // A run carries one ask: a second one for it changes nothing.
  assert.deepEqual((await recordIntent(domain, { id: run.id, origin: 'slack', rep: OTHER, place: { channelId: 'C0ELSEWHERE' } })).rep, REP);

  // While the run is at work there is nothing to show, and nothing is shown or read of any mailbox.
  const during = slackRecorder();
  assert.equal(await runClosed(domain, run.id, 12, 4), false);
  assert.equal(await showReviewFor(during.call, domain, run.id, deps), 'waiting');
  assert.deepEqual([during.calls.length, mail.asked.length, (await intentOf(domain, run.id)).state], [0, 0, 'waiting']);

  // The run does its work and its turn ends: the company, the people, a finding and the draft are saved.
  await researchedAndDrafted(domain, run.id);
  assert.equal(await runClosed(domain, run.id, 12, 4), true);

  // The review is put in front of the rep who pressed, in the card's thread, where only they see it.
  // Nobody asked for it a second time, and making it wrote to no provider.
  const shown = slackRecorder();
  assert.equal(await showReviewFor(shown.call, domain, run.id, deps), 'shown');
  assert.equal(shown.calls.length, 1);
  const review = shown.calls[0];
  assert.deepEqual([review.operation, review.user, review.channel, review.thread_ts], ['chat.postEphemeral', REP.userId, at.channelId, at.threadTs]);
  // It is the review any email is handed over as, with the same controls, Edit draft among them.
  assert.deepEqual(ids(review), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']);
  const offerId = buttons(review)[0].value;
  const offer = await readOffer(offerId);
  // And it is of the version this run's own turn saved, named by its id from the moment it is made.
  assert.deepEqual([offer.draft, offer.person, (await draftOfRun(domain, run.id))], ['ada-lovelace-v1', 'ada-lovelace', { id: 'ada-lovelace-v1', person: 'ada-lovelace', name: 'Ada Lovelace', latest: true }]);
  // The recipient is this server's sandbox address, the sender is the rep's own mailbox as Gmail gives
  // it, the channel is email, and the words are the saved copy of the draft this run wrote.
  assert.deepEqual([offer.channel, offer.to, offer.from, offer.subject, offer.text, offer.sandbox, offer.actor, offer.place, offer.state], ['email', { name: 'Ada Lovelace', address: SANDBOX }, { name: MAILBOX }, SUBJECT, BODY, true, REP, { channelId: at.channelId, threadTs: at.threadTs }, 'offered']);
  assert.ok(words(review).includes(SANDBOX) && words(review).includes(MAILBOX) && words(review).includes('Sandbox: this goes to ' + SANDBOX));
  assert.equal(review.blocks.find((block) => block.text?.type === 'plain_text').text.text, BODY);
  assert.equal(mail.writes().length, 0);
  assert.deepEqual([(await intentOf(domain, run.id)).state, (await intentOf(domain, run.id)).offer], ['shown', offerId]);
  // The step that shows it can run twice. The rep is shown one review.
  const again = slackRecorder();
  assert.equal(await showReviewFor(again.call, domain, run.id, deps), 'skipped');
  assert.equal(again.calls.length, 0);

  // Someone else's press on it does nothing. The rep's own signed click sends it, once, to the sandbox.
  const pressed = { actionId: OUTREACH_ACTION.send, value: offerId, userId: REP.userId, teamId: REP.teamId, channelId: at.channelId, threadTs: at.threadTs, triggerId: trigger(), responseUrl: HOOK };
  assert.equal(await outreachClick(slackRecorder().call, { ...pressed, userId: OTHER.userId, triggerId: trigger() }, deps), 'not_yours');
  assert.equal(mail.writes().length, 0);
  assert.equal(await outreachClick(slackRecorder().call, pressed, deps), 'done');
  assert.equal(mail.writes().length, 1);
  assert.match(headers(mail.writes()[0][1]), sentTo(SANDBOX));
  assert.doesNotMatch(mail.writes()[0][1], new RegExp('ada@' + domain.replace('.', '\\.')));
  assert.deepEqual(hooks.map((hook) => hook.text), ['Sending the email to Ada Lovelace…', 'Email sent to Ada Lovelace']);
  // Delivered again, and pressed again: nothing more goes.
  assert.equal(await outreachClick(slackRecorder().call, pressed, deps), 'repeat');
  assert.equal(await outreachClick(slackRecorder().call, { ...pressed, triggerId: trigger() }, deps), 'state');
  assert.equal(mail.writes().length, 1);
});

test('the ask holds through finding the company, a press on the plain button researches alone, and a run with no new draft shows no old one', async () => {
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox };

  // The rep named a company with no domain and asked for drafts, the agent asked which one, and the rep
  // picked. The pick carries none of the ask, so the agent's tool hands it to the card with the domain.
  const found = 'found.example';
  const slack = slackRecorder();
  const at = place();
  const turn = heardAuth({ authenticator: 'slack-webhook', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: REP.teamId, user_id: REP.userId } }, '1765260300.000001');
  const follows = [];
  const card = await openCardFromTurn(slack.call, turn, found, async (...args) => void follows.push(args), undefined, { drafts: true });
  assert.deepEqual([card.opened, card.draft, cardEndsTurn(card), ids(slack.last()), follows.length], [true, undefined, true, [ACTION.draft, ACTION.research, ACTION.dismiss], 0]);
  assert.match(card.note, /The rep asked for research and drafts together, so the card offers both as one button, and nothing is researched or written until they press it\./);
  const thread = await readThread(threadKey(at.channelId, at.threadTs));
  assert.deepEqual([thread.domain, thread.drafts, await store.readAccount(found)], [found, true, null]);
  // Without the ask it opens the card a pick always opened.
  const bare = place();
  await openCardFromTurn(slack.call, heardAuth({ authenticator: 'slack-webhook', attributes: { channel_id: bare.channelId, thread_ts: bare.threadTs, team_id: REP.teamId, user_id: REP.userId } }, '1765260300.000002'), 'bare.example', async () => undefined);
  assert.deepEqual(ids(slack.last()), [ACTION.research, ACTION.dismiss]);

  // The research-only path, from the same card: the plain button asks for research and nothing more,
  // whatever the card was opened with, and no draft is owed for it.
  const only = session();
  const alone = await confirmResearch(slack.call, { ...at, messageTs: thread.messageTs, userId: REP.userId, action: trigger() }, found, only.deliver);
  assert.deepEqual([alone.ok, alone.started, alone.drafts], [true, true, undefined]);
  assert.deepEqual(only.delivered.map((sent) => sent.message), [requestFor(found, 'first')]);
  assert.equal(await intentOf(found, (await store.readAccount(found)).run.id), null);
  assert.equal(await showReviewFor(slack.call, found, (await store.readAccount(found)).run.id, deps), 'skipped');

  // An account that already has a draft, from before. The rep asks for a refresh with drafts, and the
  // card offers that beside the plain refresh. Both spend a run, so Slack asks once more for either.
  const saved = 'saved.example';
  await savedEarlier(saved);
  const again = slackRecorder();
  const place2 = place();
  const reopened = await openAccount(again.call, { ...place2, mentionTs: place2.threadTs, userId: REP.userId, drafts: true }, saved);
  assert.deepEqual(buttons(again.calls[0]).map((button) => [button.action_id, button.text.text, Boolean(button.confirm)]), [[ACTION.open, 'Open account', false], [ACTION.draft, 'Refresh and draft outreach', true], [ACTION.research, 'Refresh', true]]);
  const refresh = session();
  const refreshed = await confirmResearch(again.call, { ...place2, messageTs: reopened.thread.messageTs, userId: REP.userId, action: trigger() }, saved, refresh.deliver, { outreach: true });
  assert.equal(refresh.delivered[0].message, requestFor(saved, 'refresh') + DRAFTS_AFTER_RESEARCH);
  await recordIntent(saved, { id: refreshed.drafts.runId, origin: 'slack', rep: REP, place: { channelId: place2.channelId, threadTs: place2.threadTs } });
  // This run found nothing worth raising and saved no draft. The one on file is from before it, and is
  // not put in front of the rep as this run's: they are told, in one private line, and no review is made.
  await research.settleRun(saved, 'completed', { runId: refreshed.drafts.runId });
  const told = slackRecorder();
  assert.equal(await showReviewFor(told.call, saved, refreshed.drafts.runId, deps), 'none');
  assert.deepEqual([told.calls.length, told.calls[0].operation, told.calls[0].user, told.calls[0].thread_ts, told.calls[0].text, ids(told.calls[0])], [1, 'chat.postEphemeral', REP.userId, place2.threadTs, 'Research for saved.example finished with no draft to review. Ask me here for one.', []]);
  assert.deepEqual([mail.asked.length, mail.writes().length], [0, 0]);
  // Asked for by hand in the thread, that older draft is still the latest saved copy and can be reviewed.
  assert.equal((await prepareOffer({ domain: saved, channel: 'email' }, REP, place2, deps)).ok, true);
  // The card the finished run leaves offers the plain refresh alone.
  assert.equal((await syncAccount(again.call, reopened.thread.key, refreshed.follow)).done, true);
  assert.deepEqual(ids(again.last()), [ACTION.open, ACTION.research]);

  // A run that failed has no drafts, and its card already says how it ended: nothing is shown.
  const failed = 'failed-draft.example';
  const place3 = place();
  const offer3 = await openAccount(slack.call, { ...place3, mentionTs: place3.threadTs, userId: REP.userId, drafts: true }, failed);
  const start3 = await confirmResearch(slack.call, { ...place3, messageTs: offer3.thread.messageTs, userId: REP.userId, action: trigger() }, failed, session().deliver, { outreach: true });
  await recordIntent(failed, { id: start3.drafts.runId, origin: 'slack', rep: REP, place: { channelId: place3.channelId, threadTs: place3.threadTs } });
  await research.settleRun(failed, 'failed', { runId: start3.drafts.runId, error: 'The turn failed.' });
  const quiet = slackRecorder();
  assert.deepEqual([await showReviewFor(quiet.call, failed, start3.drafts.runId, deps), quiet.calls.length, (await intentOf(failed, start3.drafts.runId)).state], ['ended', 0, 'ended']);

  // The review is the email wherever one can go. With no work address on file it is the LinkedIn note,
  // from the rep's own LinkedIn account, and with LinkedIn switched off it is nothing, with the reason.
  const noMail = 'no-address.example';
  await savedEarlier(noMail);
  await store.updateAccount(noMail, (account) => {
    account.people['ada-lovelace'].email = { status: 'missing' };
  });
  const seat = linkedin();
  const plain = { settings: settings({ sandbox: {} }), mailbox: mail.mailbox, seat: seat.seatOf };
  const note = await prepareFirst({ domain: noMail }, REP, place(), plain);
  assert.deepEqual([note.ok, note.offer.channel, note.offer.kind, note.offer.text, note.offer.to.address, note.offer.from.name], [true, 'linkedin', 'note', NOTE, 'https://www.linkedin.com/in/ada-no-address', 'Rep Example']);
  const off = await prepareFirst({ domain: noMail }, REP, place(), { ...plain, settings: settings({ sandbox: {}, sendLinkedin: false }) });
  assert.deepEqual([off.ok, off.channel, off.reason, whyNoReview(off)], [false, 'email', 'no_address', 'No work email is on file for the person the draft is to.']);
  // A rep who has yet to sign in to Gmail is told to, and is not handed LinkedIn instead.
  const signedOut = await prepareFirst({ domain: saved }, REP, place(), { ...plain, mailbox: async () => ({ ok: false, reason: 'not_connected' }) });
  assert.deepEqual([signedOut.ok, signedOut.channel, signedOut.reason, whyNoReview(signedOut)], [false, 'email', 'not_connected', 'Your Gmail is not connected yet.']);
  assert.equal(seat.calls.length, 0);
});

test('an ask for drafts made before the company is known reaches the card when the domain arrives, for the rep who made it in their thread and for nobody else', async () => {
  const slack = slackRecorder();
  const BOTH = [ACTION.draft, ACTION.research, ACTION.dismiss];
  const PLAIN = [ACTION.research, ACTION.dismiss];
  let mentions = 0;
  const ts = () => `1765260600.${String(++mentions).padStart(6, '0')}`;
  // The two ways a domain arrives once a company is settled. A mention that names it is answered with no
  // model, from the words of that one message, exactly as the channel does it (agent/channels/slack.ts).
  // “The first one” goes to the agent, whose tool opens the card for the rep the turn's message is from.
  const byMention = (at, rep, text, domain) => {
    const said = askIn(text);
    return openAccount(slack.call, { ...at, mentionTs: ts(), userId: rep.userId, said, ...(said === 'drafts' || said === 'draft' ? { words: directionOf(text) } : {}) }, domain);
  };
  const byTool = (at, rep, domain, options, then) => openCardFromTurn(slack.call, heardAuth({ authenticator: 'slack-webhook', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: rep.teamId, user_id: rep.userId } }, ts()), domain, async () => undefined, then, options);
  const domainOnly = (domain) => `<@U0LABBOT> <http://${domain}|${domain}>`;

  // What a message's words say about research and drafts: both asked for together, research alone said
  // outright, or nothing. A draft asked for with nothing said of research is nothing here: it is the
  // agent's to carry (test/slack-carried-draft.test.mjs).
  const SAID = ['<@U0LABBOT> research Acme and draft outreach', 'the first one', domainOnly('acme.example'), 'yes', 'no, the insurtech one', 'actually, research only', 'just research it', 'research Acme, no drafts', 'skip the outreach', 'draft an email to someone at modal', 'write a LinkedIn note to their CTO'];
  assert.deepEqual(SAID.map(draftWords), ['drafts', null, null, null, null, 'research', 'research', 'research', 'research', null, null]);
  // The reading every way in goes by adds that third thing, a draft asked for alone, and changes nothing
  // about the other two.
  assert.deepEqual(SAID.map(askIn), ['drafts', null, null, null, null, 'research', 'research', 'research', 'research', 'draft', 'draft']);

  // The rep asks for research and drafts of a company they name without its domain. The ask is kept for
  // them in that thread. The agent's question, and an answer that says nothing of drafts, leave it standing.
  const asked = place();
  assert.equal(await keepAsk(asked, REP.userId, '<@U0LABBOT> research Acme and draft outreach'), 'drafts');
  assert.equal(await keepAsk(asked, REP.userId, 'the one in Leeds'), null);
  assert.equal(await pendingAsk(asked, REP.userId), 'drafts');
  // It is that rep's, in that thread. A colleague in the thread, and the rep in another thread, have none.
  const elsewhere = place();
  assert.deepEqual([await pendingAsk(asked, OTHER.userId), await pendingAsk(elsewhere, REP.userId), await pendingAsk({ ...asked, channelId: 'C0ELSEWHERE' }, REP.userId), await pendingAsk(asked, undefined)], [null, null, null, null]);
  assert.equal((await byMention(elsewhere, REP, domainOnly('ask-elsewhere.example'), 'ask-elsewhere.example')).posted, true);
  assert.deepEqual(ids(slack.last()), PLAIN);

  // Their answer is the domain and nothing else. It does not repeat the ask, and the card still leads
  // with research and drafts as one button. Nothing was researched.
  const answered = await byMention(asked, REP, domainOnly('ask-acme.example'), 'ask-acme.example');
  assert.deepEqual([answered.posted, ids(slack.last()), slack.last().thread_ts, (await readThread(answered.thread.key)).drafts, await store.readAccount('ask-acme.example')], [true, BOTH, asked.threadTs, true, null]);
  // The ask has reached its card and is used up. The rep turns the offer down and names the company
  // again in the same thread: that card starts from that message's own words, and they ask for none.
  assert.equal(await pendingAsk(asked, REP.userId), null);
  assert.deepEqual(await dismissOffer(slack.call, { ...asked, messageTs: answered.thread.messageTs, userId: REP.userId }, 'ask-acme.example'), { dismissed: true });
  await byMention(asked, REP, domainOnly('ask-acme.example'), 'ask-acme.example');
  assert.deepEqual(ids(slack.last()), PLAIN);

  // The same when the answer is “the first one” and the agent's tool opens the card. The tool is given
  // the domain and nothing about drafts: the rep's own ask is on record and is what the card reads.
  const picked = place();
  await keepAsk(picked, REP.userId, 'research Acme and draft outreach');
  await keepAsk(picked, REP.userId, 'the first one');
  assert.deepEqual([(await byTool(picked, REP, 'ask-picked.example')).opened, ids(slack.last()), slack.last().thread_ts, await pendingAsk(picked, REP.userId)], [true, BOTH, picked.threadTs, null]);

  // A colleague who names the domain in the rep's thread does not inherit the ask, by either way in, and
  // the rep's own ask still stands afterwards.
  const shared = place();
  await keepAsk(shared, REP.userId, 'research Acme and draft outreach');
  await byMention(shared, OTHER, domainOnly('ask-shared.example'), 'ask-shared.example');
  assert.deepEqual([ids(slack.last()), await pendingAsk(shared, REP.userId)], [PLAIN, 'drafts']);
  const sharedToo = place();
  await keepAsk(sharedToo, REP.userId, 'research Acme and draft outreach');
  await byTool(sharedToo, OTHER, 'ask-shared-too.example');
  assert.deepEqual([ids(slack.last()), await pendingAsk(sharedToo, REP.userId)], [PLAIN, 'drafts']);

  // The rep takes the ask back: “research only”. That is their later word, and it holds when the domain
  // arrives by either way, also when the agent still passes the ask it remembers.
  const withdrawn = place();
  await keepAsk(withdrawn, REP.userId, 'research Acme and draft outreach');
  assert.equal(await keepAsk(withdrawn, REP.userId, 'actually, research only'), 'research');
  assert.equal(await pendingAsk(withdrawn, REP.userId), 'research');
  await byTool(withdrawn, REP, 'ask-withdrawn.example', { drafts: true });
  assert.deepEqual([ids(slack.last()), (await readThread(threadKey(withdrawn.channelId, withdrawn.threadTs))).drafts, await pendingAsk(withdrawn, REP.userId)], [PLAIN, undefined, null]);
  const withdrawnToo = place();
  await keepAsk(withdrawnToo, REP.userId, 'research Acme and draft outreach');
  await keepAsk(withdrawnToo, REP.userId, 'no drafts after all');
  await byMention(withdrawnToo, REP, domainOnly('ask-withdrawn-too.example'), 'ask-withdrawn-too.example');
  assert.deepEqual(ids(slack.last()), PLAIN);
  // The message that names the domain can say it too, and its own words come first, either way round.
  const lastWord = place();
  await keepAsk(lastWord, REP.userId, 'research Acme and draft outreach');
  await byMention(lastWord, REP, domainOnly('ask-last-word.example') + ' research only', 'ask-last-word.example');
  assert.deepEqual(ids(slack.last()), PLAIN);
  const changedMind = place();
  await keepAsk(changedMind, REP.userId, 'research Acme, no drafts');
  await byMention(changedMind, REP, domainOnly('ask-changed-mind.example') + ' research it and draft outreach after all', 'ask-changed-mind.example');
  assert.deepEqual(ids(slack.last()), BOTH);
  // Where the rep's words are on record nowhere, the agent's word is what is left, as before.
  await byTool(place(), REP, 'ask-agent-word.example', { drafts: true });
  assert.deepEqual(ids(slack.last()), BOTH);

  // An ask does not wait for ever: half an hour on, the domain opens the plain card.
  const stale = place();
  await keepAsk(stale, REP.userId, 'research Acme and draft outreach', Date.now() - PENDING_ASK_MS - 1000);
  assert.equal(await pendingAsk(stale, REP.userId), null);
  await byMention(stale, REP, domainOnly('ask-stale.example'), 'ask-stale.example');
  assert.deepEqual(ids(slack.last()), PLAIN);

  // The channel keeps the ask from the rep's own message, as the signed event names its writer and its
  // thread, on both ways a message with no domain reaches the agent, and reads this message's words on
  // the way that needs no model. The card settles which of the three it goes by.
  const channel = readFileSync(join(agentDir, 'channels', 'slack.ts'), 'utf8');
  const hooks = channel.slice(channel.indexOf('async function inbound('), channel.indexOf('const slack = slackChannel('));
  assert.match(channel, /keepAsk\(\{ channelId: message\.channelId, threadTs: message\.threadTs \|\| message\.ts \}, message\.author\?\.userId, message\.text\)/);
  assert.match(hooks, /\n  if \(!domains\.length && modelChoice\(\)\.mode !== 'scripted'\) await heardAsk\(message\);\n  if \(!domains\.length && modelChoice\(\)\.mode !== 'scripted'\) return \{/);
  assert.match(hooks, /\n  const account = heard\.thread;\n  if \(!account\) await heardAsk\(message\);\n/);
  assert.match(hooks, /const asks = askIn\(message\.text\);\n    const opened = await openAccount\(client\(ctx\), \{ channelId: message\.channelId, threadTs: message\.threadTs, teamId: message\.teamId, mentionTs: message\.ts, userId, said: asks, \.\.\.\(asks === 'drafts' \|\| asks === 'draft' \? \{ words: directionOf\(message\.text\) \} : \{\}\) \}, domain\);/);
  const card = readFileSync(join(libDir, 'slack-account.ts'), 'utf8');
  assert.match(card, /const standing = await standingAsk\(place, place\.userId\)\.catch\(\(\) => null\);\n  const ask = place\.said \?\? standing\?\.wants \?\? \(place\.drafts \? 'drafts' : null\);\n/);
  assert.match(card, /\n  const drafts = first \|\| \(place\.carried \? place\.carried === 'both' : ask === 'drafts'\);\n/);
});

test('on the web a browser is a rep’s only by their own link from Slack, the combined request keeps who asked, and their press on the review sends once', async () => {
  const mail = gmail();
  // Its own sandbox address, so what the Slack journey sent to its own stands in nobody's way here.
  const deps = { settings: settings({ sandbox: { email: WEB_SANDBOX } }), mailbox: mail.mailbox, signIn: async () => ({ ok: true, url: 'https://vercel.example/connect/authorize?request=abc' }) };

  // “connect web” is answered with no model, like the other connections, and with a link only that rep is
  // shown. The code rides behind the `#`, on this server's own account pages.
  assert.deepEqual([connectAsk('<@U0LABBOT> connect web'), connectAsk('Please reconnect the web app.'), connectAsk('connect my browser')], [{ service: 'web', again: false }, { service: 'web', again: true }, { service: 'web', again: false }]);
  assert.deepEqual([connectAsk('connect gmail'), connectAsk('connect LinkedIn'), connectAsk('connect web and send the email')], [{ service: 'gmail', again: false }, { service: 'linkedin', again: false }, null]);
  const dm = slackRecorder();
  assert.equal(await showConnection(dm.call, { channelId: 'C0PILOT001', threadTs: '1765260400.000001', userId: REP.userId }, REP, 'web'), true);
  assert.deepEqual([dm.calls.length, dm.calls[0].operation, dm.calls[0].user], [1, 'chat.postEphemeral', REP.userId]);
  const url = buttons(dm.calls[0])[0].url;
  assert.match(url, /^https:\/\/cognition-gtm-review\.vercel\.app\/link#code=[A-Za-z0-9_-]{43}$/);
  assert.equal(url.startsWith(accountOrigin() + '/link#code='), true);
  assert.equal(webLinkUrl('x'.repeat(43), { ACCOUNT_PAGE_ORIGIN: 'https://preview.example/' }), 'https://preview.example/link#code=' + 'x'.repeat(43));
  const code = url.split('#code=')[1];
  // The agent is told a link was shown and is given none to repeat.
  const viaAgent = await connectFromTurn(slackRecorder().call, { authenticator: 'slack-webhook', attributes: { channel_id: 'C0PILOT001', thread_ts: '1765260400.000002', team_id: REP.teamId, user_id: REP.userId } }, 'web');
  assert.deepEqual([viaAgent.posted, viaAgent.silent, /link|https?:/.test(JSON.stringify({ ...viaAgent, note: '' })), /You were given no link to repeat\.$/.test(viaAgent.note)], [true, false, false, true]);

  // The code works once. Whoever uses it second, or late, or guesses, gets no session.
  assert.equal(await linkStands(code), true);
  const opened = await redeemLink(code);
  assert.deepEqual([opened.rep, /^[A-Za-z0-9_-]{43}$/.test(opened.token), opened.token === code], [REP, true, false]);
  assert.deepEqual([await redeemLink(code), await linkStands(code), await redeemLink('y'.repeat(43)), await redeemLink('../accounts/x'), await redeemLink(undefined)], [null, false, null, null, null]);
  const late = await createLink(REP, Date.now() - LINK_TTL_MS - 1000);
  assert.deepEqual([await linkStands(late.code), await redeemLink(late.code)], [false, null]);
  const both = await createLink(REP);
  assert.deepEqual((await Promise.all([redeemLink(both.code), redeemLink(both.code)])).filter(Boolean).length, 1);
  // The session names the rep the link was made for, until it runs out or is ended. The store holds
  // neither the code nor the session: only their hashes name the documents.
  const token = opened.token;
  assert.deepEqual([await sessionRep(token), await sessionRep(code), await sessionRep('z'.repeat(43)), await sessionRep(null), await sessionRep(token, Date.now() + SESSION_TTL_MS + 1000)], [REP, null, null, null, null]);
  const kept = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? kept(join(dir, entry.name)) : [join(dir, entry.name)]));
  for (const file of kept(process.env.ACCOUNT_STORE_DIR).filter((name) => /rep-(links|sessions)/.test(name))) assert.ok(!file.includes(code) && !file.includes(token) && !readFileSync(file, 'utf8').includes(code) && !readFileSync(file, 'utf8').includes(token), file);

  // The entry page's combined request, as the research route makes it: the run is asked for drafts, and
  // the rep the session names is kept under it. The rep is read from the session, never from the request.
  const domain = 'web-combined.example';
  const account = session();
  const rep = await sessionRep(token);
  const started = await startResearch(domain, account.deliver, { outreach: true });
  assert.deepEqual([started.ok, started.started, started.drafts, account.delivered[0].message], [true, true, true, requestFor(domain, 'first') + DRAFTS_AFTER_RESEARCH]);
  await recordIntent(domain, { id: started.run.id, origin: 'web', rep, place: WEB_PLACE });
  const route = readFileSync(join(agentDir, 'channels', 'research.ts'), 'utf8');
  assert.match(route, /const rep = body\?\.session === undefined \? null : await sessionRep\(body\.session\);\n      if \(body\?\.session !== undefined && !rep\)\n        return json\(\{ ok: false, domain, error: 'This browser is not linked to you, or its link has ended\. Nothing was started\./);
  assert.ok(route.indexOf('await sessionRep(body.session)') < route.indexOf('await startResearch(domain'), 'a session that does not stand starts nothing');
  assert.match(route, /const review = rep && started\.drafts \? await recordIntent\(domain, \{ id: started\.run\.id, origin: 'web', rep, place: \{ channelId: 'web' \} \}\)/);

  // While the run is at work the rep's page is told to wait, and nobody else's page is told anything.
  assert.deepEqual([await reviewStatus(domain, rep), await reviewStatus(domain, OTHER), await reviewStatus('elsewhere.example', rep)], [{ pending: true, ready: false }, { pending: false, ready: false }, { pending: false, ready: false }]);
  const early = await prepareWebReview(domain, rep, {}, deps);
  assert.deepEqual([early.ok, early.reason, mail.asked.length], [false, 'running', 0]);

  // The run does its work and its turn ends. The rep's page is told the draft is ready.
  await researchedAndDrafted(domain, started.run.id);
  assert.deepEqual(await reviewStatus(domain, rep), { pending: true, ready: true });

  // The review, as the page is shown it: the recipient, the rep's own connected sender, the channel and
  // the exact saved copy. Making it wrote nothing. It is on a server set to its sandbox, and says so.
  const review = await prepareWebReview(domain, rep, {}, deps);
  assert.equal(review.ok, true);
  // It names the version it is of, which is the one this run's own turn saved, and the presses it offers
  // are the ones Slack's review offers for it, less Edit draft: the page has no editor.
  assert.deepEqual(review.offer, { id: review.offer.id, channel: 'email', draft: 'ada-lovelace-v1', state: 'offered', to: { name: 'Ada Lovelace', address: WEB_SANDBOX }, from: MAILBOX, subject: SUBJECT, text: BODY, sandbox: true, acts: ['send', 'save', 'discard'] });
  const offer = await readOffer(review.offer.id);
  assert.deepEqual([offer.actor, offer.place, offer.draft, mail.writes().length], [REP, { channelId: 'web' }, 'ada-lovelace-v1', 0]);
  // Shown once: the ask is settled, so the page does not open the review by itself a second time.
  assert.deepEqual([await reviewStatus(domain, rep), (await intentOf(domain, started.run.id)).state, (await intentOf(domain, started.run.id)).offer, await waitingFor(domain, rep, 'web')], [{ pending: false, ready: false }, 'shown', review.offer.id, null]);

  // Only that rep's own press acts on it, from the place it was shown in. Another rep's browser, a Slack
  // click on a web review, a web press on a Slack review and a press with no id of its own write nothing.
  const press = (over = {}) => ({ offer: review.offer.id, act: 'send', click: randomUUID(), ...over });
  assert.equal((await actOnWebReview(OTHER, press(), deps)).kind, 'not_yours');
  assert.equal((await actOnOffer(review.offer.id, { act: 'send', userId: REP.userId, teamId: REP.teamId, channelId: 'C0PILOT001', click: 'slack-click-1' }, deps)).kind, 'closed');
  const inSlack = await prepareOffer({ domain, channel: 'email' }, REP, { channelId: 'C0PILOT001', threadTs: '1765260500.000001' }, deps);
  assert.equal((await actOnWebReview(rep, press({ offer: inSlack.offer.id }), deps)).kind, 'closed');
  for (const unread of [press({ click: undefined }), press({ click: 'short' }), press({ act: 'everything' }), press({ offer: undefined }), {}]) assert.equal((await actOnWebReview(rep, unread, deps)).kind, 'invalid');
  assert.deepEqual([mail.writes().length, (await readOffer(review.offer.id)).state], [0, 'offered']);

  // The rep's press. The mailbox is asked for again as that rep, and the one write goes to the sandbox.
  const mine = press();
  const done = await actOnWebReview(rep, mine, deps);
  assert.deepEqual([done.kind, done.offer.state, done.offer.act, done.offer.acts], ['done', 'sent', 'send', []]);
  assert.deepEqual([mail.writes().length, mail.asked.at(-1)], [1, [REP, { fresh: true }]]);
  assert.match(headers(mail.writes()[0][1]), sentTo(WEB_SANDBOX));
  // The same request sent again, and a new press: nothing more goes, and the page is shown it is sent.
  const repeated = await actOnWebReview(rep, mine, deps);
  assert.deepEqual([repeated.kind, repeated.offer.state], ['repeat', 'sent']);
  assert.deepEqual([(await actOnWebReview(rep, press(), deps)).kind, mail.writes().length], ['state', 1]);
  // A second review of the same draft, from the page or from a Slack thread: the same words do not reach
  // the same address twice, whichever door asks.
  const second = await prepareWebReview(domain, rep, { channel: 'email' }, deps);
  const blocked = await actOnWebReview(rep, press({ offer: second.offer.id }), deps);
  assert.deepEqual([blocked.kind, /This exact email was already sent to Ada Lovelace\. Nothing was sent again\./.test(blocked.why)], ['closed', true]);
  assert.equal((await actOnOffer(inSlack.offer.id, { act: 'send', userId: REP.userId, teamId: REP.teamId, channelId: 'C0PILOT001', click: 'slack-click-2' }, deps)).kind, 'closed');
  assert.equal(mail.writes().length, 1);

  // A rep whose Gmail is not connected is handed their own sign-in link, and no review.
  const signedOut = await prepareWebReview(domain, rep, { channel: 'email' }, { ...deps, mailbox: async () => ({ ok: false, reason: 'not_connected' }) });
  assert.deepEqual(signedOut, { ok: false, channel: 'email', reason: 'not_connected', why: 'Your Gmail is not connected yet.', signIn: 'https://vercel.example/connect/authorize?request=abc' });

  // Unlinked, the browser is nobody's: its session names no rep from then on.
  assert.deepEqual([await endSession(token), await sessionRep(token), await endSession(token)], [true, null, false]);
});

test('a web review that waited on a run which failed or was replaced makes no review of an older draft, and that draft can still be reviewed by hand', async () => {
  const mail = gmail();
  const deps = { settings: settings({ sandbox: { email: WEB_SANDBOX } }), mailbox: mail.mailbox };

  // An account with a draft from before. The rep asks for research and drafts from the entry page, and
  // their page reads the ask as waiting. Then the run fails, before the page asks for the review.
  const failed = 'web-failed.example';
  await savedEarlier(failed);
  const asked = await startResearch(failed, session().deliver, { outreach: true });
  await recordIntent(failed, { id: asked.run.id, origin: 'web', rep: REP, place: WEB_PLACE });
  assert.deepEqual(await reviewStatus(failed, REP), { pending: true, ready: false });
  await research.settleRun(failed, 'failed', { runId: asked.run.id, error: 'The turn failed.' });
  // No review is made: the older draft is not put in front of the rep as this run's, no mailbox is read,
  // and that one ask is settled, so the page stops waiting on it.
  const none = await prepareWebReview(failed, REP, {}, deps);
  assert.deepEqual(none, { ok: false, reason: 'ended', why: 'Research for web-failed.example did not finish, so it wrote no draft to review.' });
  assert.equal(mail.asked.length, 0);
  assert.deepEqual([(await intentOf(failed, asked.run.id)).state, (await intentOf(failed, asked.run.id)).offer, await waitingFor(failed, REP, 'web'), await reviewStatus(failed, REP)], ['ended', undefined, null, { pending: false, ready: false }]);
  // By hand the latest saved draft is still there to review: from “Draft outreach” for its person, and
  // with nothing waiting, when the rep asks again.
  const byHand = await prepareWebReview(failed, REP, { person: 'ada-lovelace' }, deps);
  assert.deepEqual([byHand.ok, byHand.offer.text, byHand.offer.to.address, byHand.offer.state], [true, BODY, WEB_SANDBOX, 'offered']);
  assert.equal((await prepareWebReview(failed, REP, {}, deps)).ok, true);

  // The same when the run was stopped and another one has taken its place, here one a colleague asked
  // drafts of. The rep's ask was for the earlier run, and is over. The colleague's is untouched and waits.
  const replaced = 'web-replaced.example';
  await savedEarlier(replaced);
  const first = await startResearch(replaced, session().deliver, { outreach: true });
  await recordIntent(replaced, { id: first.run.id, origin: 'web', rep: REP, place: WEB_PLACE });
  await research.settleRun(replaced, 'cancelled', { runId: first.run.id });
  const next = await startResearch(replaced, session().deliver, { outreach: true });
  assert.deepEqual([next.ok, next.started, next.run.id === first.run.id], [true, true, false]);
  await recordIntent(replaced, { id: next.run.id, origin: 'web', rep: OTHER, place: WEB_PLACE });
  const asks = mail.asked.length;
  const moved = await prepareWebReview(replaced, REP, {}, deps);
  assert.deepEqual(moved, { ok: false, reason: 'ended', why: 'Research for web-replaced.example has moved on since you asked, so there is no draft from your request to review.' });
  assert.deepEqual([mail.asked.length - asks, (await intentOf(replaced, first.run.id)).state, (await intentOf(replaced, next.run.id)).state, await reviewStatus(replaced, OTHER)], [0, 'ended', 'waiting', { pending: true, ready: false }]);
  // Nothing in any of this wrote to a provider.
  assert.equal(mail.writes().length, 0);
});

test('one ask is answered one way: a card that offers research and drafts never also leaves “Write the draft” under it, a draft alone of a fresh company is that one card too, and the review is of the version the run wrote', async () => {
  const slack = slackRecorder();
  let picks = 0;
  const pickTs = () => `1765260700.${String(++picks).padStart(6, '0')}`;
  // The agent's tool, as a turn calls it: the domain, `then` for a draft carried through the pick, and
  // the agent's word that research and drafts were asked for together.
  const tool = (at, rep, domain, then, options, messageTs = pickTs()) => openCardFromTurn(slack.call, heardAuth({ authenticator: 'slack-webhook', attributes: { channel_id: at.channelId, thread_ts: at.threadTs, team_id: rep.teamId, user_id: rep.userId } }, messageTs), domain, async () => undefined, then, options);
  const posted = () => slack.calls.filter((sent) => sent.operation === 'chat.postMessage');
  const waitingOffers = () => slack.calls.filter((sent) => ids(sent).includes(DRAFT_ACTION)).length;
  const BOTH = [ACTION.draft, ACTION.research, ACTION.dismiss];

  // Which way an ask is answered, from what the rep's words said, what the agent passed and what the
  // account holds. Where there is nothing to draft from and the card has a button to offer, the card's
  // own button answers a draft asked for either way: research and drafts together, or a draft alone, for
  // which the card also says that the research comes first. An account with research is drafted from now,
  // either way. “Research only” takes back a draft of either kind. Only while a run someone else started
  // is filling the record does a draft wait under the card.
  const account = (status, run, kind) => ({ identity: { status }, run: { status: run, kind } });
  const [saved, filling, refreshing, unidentified] = [account('resolved', 'completed', 'first'), account('pending', 'running', 'first'), account('resolved', 'running', 'refresh'), account('unresolved', 'completed', 'first')];
  assert.deepEqual(
    [
      carryFor(null, null, undefined, false),
      carryFor(null, null, 'draft', false),
      carryFor(null, 'drafts', undefined, false),
      carryFor(null, 'drafts', 'draft', false),
      carryFor(null, null, 'draft', true),
      carryFor(null, 'research', 'draft', true),
      carryFor(saved, 'drafts', undefined, false),
      carryFor(saved, null, 'draft', false),
      carryFor(filling, 'drafts', undefined, false),
      carryFor(refreshing, null, undefined, true),
    ],
    [
      { carried: 'none', now: false },
      { carried: 'research-first', now: false },
      { carried: 'both', now: false },
      { carried: 'both', now: false },
      { carried: 'both', now: false },
      { carried: 'none', now: false },
      { carried: 'draft', now: true },
      { carried: 'draft', now: true },
      { carried: 'draft', now: false },
      { carried: 'draft', now: true },
    ],
  );
  // A draft asked for alone, by the agent's `then`, by the rep's words on record, or by both. A company
  // research never identified has nothing to draft from either, and its card has a button to offer. The
  // rep's words without the agent's word decide only what the card offers: they start no draft in the
  // turn, and leave nothing waiting under a card.
  assert.deepEqual(
    [
      carryFor(null, 'draft', 'draft', false),
      carryFor(null, 'draft', undefined, false),
      carryFor(null, 'draft', undefined, true),
      carryFor(unidentified, null, 'draft', false),
      carryFor(saved, 'draft', 'draft', false),
      carryFor(saved, 'draft', undefined, false),
      carryFor(filling, null, 'draft', false),
      carryFor(filling, 'draft', undefined, false),
      carryFor(null, 'research', 'draft', false),
    ],
    [
      { carried: 'research-first', now: false },
      { carried: 'research-first', now: false },
      { carried: 'research-first', now: false },
      { carried: 'research-first', now: false },
      { carried: 'draft', now: true },
      { carried: 'none', now: false },
      { carried: 'draft', now: false },
      { carried: 'none', now: false },
      { carried: 'none', now: false },
    ],
  );

  // A fresh domain. The rep asked for research and a draft together, naming who and what, before the
  // company was settled. On their pick the agent hands the tool everything it has, `then` as well. The
  // answer is the card, with research and drafts as one button. Nothing waits under it as “Write the
  // draft”, nothing is written in this turn, and the turn ends on the card.
  const domain = 'one-way.example';
  const WORDS = 'research Acme and draft an email to their CTO';
  const at = place();
  assert.equal(await keepAsk(at, REP.userId, `<@U0LABBOT> ${WORDS}`), 'drafts');
  const pick = pickTs();
  const first = await tool(at, REP, domain, 'draft', { drafts: true }, pick);
  assert.deepEqual([first.opened, first.draft, cardEndsTurn(first), posted().length, ids(slack.last()), waitingOffers()], [true, undefined, true, 1, BOTH, 0]);
  const key = threadKey(at.channelId, at.threadTs);
  let thread = await readThread(key);
  assert.deepEqual([thread.carried, thread.pending, thread.drafts, thread.asked, await store.readAccount(domain)], ['both', undefined, true, WORDS, null]);
  // A step of that turn that runs again ends on the same card, and posts nothing.
  const again = await tool(at, REP, domain, 'draft', { drafts: true }, pick);
  assert.deepEqual([again.opened, again.draft, cardEndsTurn(again), posted().length, waitingOffers()], [true, undefined, true, 1, 0]);

  // The rep's press starts the one run that does both. Their own words go with it as the direction for
  // the draft, so the person and the channel they named reach the drafting, and the review is of the
  // one thing they asked for.
  const run1 = session();
  const confirmed = await confirmResearch(slack.call, { ...at, messageTs: thread.messageTs, userId: REP.userId, action: trigger() }, domain, run1.deliver, { outreach: true });
  assert.deepEqual([confirmed.drafts.asked, run1.delivered[0].message, channelAsked(confirmed.drafts.asked)], [WORDS, requestFor(domain, 'first') + DRAFTS_AFTER_RESEARCH + draftsDirection(WORDS), 'email']);
  assert.match(run1.delivered[0].message, /The rep asked in these words: “research Acme and draft an email to their CTO” Where they name a person the research published, have the drafts written to that person/);
  assert.deepEqual([channelAsked('draft a LinkedIn note to Ada'), channelAsked('draft an email and a LinkedIn note'), channelAsked('draft outreach'), channelAsked(undefined)], ['linkedin', undefined, undefined, undefined]);
  // Which of the two they asked for on LinkedIn, where their words say. A message named with LinkedIn is
  // a message whatever else the ask holds, also beside an email. Both, or neither, is not guessed.
  for (const [said, kind] of [
    ['research Acme and draft a LinkedIn message to their CTO', 'message'],
    ['research Acme and draft an email and a LinkedIn message', 'message'],
    ['research Acme and DM their CTO on LinkedIn, note that they run Java 8', 'message'],
    ['research Acme and write a follow-up for LinkedIn', 'message'],
    ['research Acme and draft a LinkedIn note to Ada', 'note'],
    ['research Acme and draft a connection note', 'note'],
    ['research Acme and draft something short for LinkedIn', undefined],
    ['research Acme and draft a LinkedIn note and a LinkedIn message', undefined],
    ['research Acme and draft an email with a short message', undefined],
    [WORDS, undefined],
    [undefined, undefined],
  ]) assert.equal(kindAsked(said), kind, String(said));
  // The pick's turn, run once more after the press, while that run is at work: still the card. The
  // research now under way does not turn the same ask into a second one that waits.
  const late = await tool(at, REP, domain, 'draft', { drafts: true }, pick);
  thread = await readThread(key);
  assert.deepEqual([late.opened, late.draft, waitingOffers(), thread.pending, thread.carried, thread.drafts, thread.asked], [true, undefined, 0, undefined, 'both', undefined, undefined]);

  // The run researches and drafts for Ada. At the same moment another thread of the same account drafts
  // for somebody else, so the account's most recent draft is theirs. The review the rep is shown is of
  // the version the run's own turn saved, by its id: the email they asked for, with Edit draft.
  const run = (await store.readAccount(domain)).run;
  await recordIntent(domain, { id: run.id, origin: 'slack', rep: REP, place: { channelId: at.channelId, threadTs: at.threadTs }, channel: channelAsked(confirmed.drafts.asked) });
  await fill(domain);
  const own = await draft(domain, {}, RUN_SESSION);
  const theirs = await draft(domain, { person: 'grace-hopper', email: { subject: SUBJECT, body: BODY.replace('Ada, your', 'Grace, your') }, linkedin: NOTE.replace('Ada, your', 'Grace, your') }, 'wrun_another_thread');
  await research.settleRun(domain, 'completed', { runId: run.id });
  assert.deepEqual([own.id, theirs.id, (await outreach.latestDraft(domain)).draft.person, await draftOfRun(domain, run.id)], ['ada-lovelace-v1', 'grace-hopper-v1', 'grace-hopper', { id: 'ada-lovelace-v1', person: 'ada-lovelace', name: 'Ada Lovelace', latest: true }]);
  // The mark is the server's own and is in nothing the agent is answered.
  assert.equal('run' in own, false);
  const mail = gmail();
  const hooks = [];
  const deps = { settings: settings({ sandbox: { email: 'sandbox-one-way@cognition.example' } }), mailbox: mail.mailbox, http: async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok')) };
  const shown = slackRecorder();
  assert.equal(await showReviewFor(shown.call, domain, run.id, deps), 'shown');
  const offer = await readOffer(buttons(shown.calls[0])[0].value);
  assert.deepEqual([shown.calls.length, shown.calls[0].user, offer.draft, offer.person, offer.channel, offer.text, offer.actor, ids(shown.calls[0])], [1, REP.userId, 'ada-lovelace-v1', 'ada-lovelace', 'email', BODY, REP, ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']]);

  // Edit draft on it opens the editor, for that rep alone, on that version's subject and text.
  const press = (id, over = {}) => ({ actionId: OUTREACH_ACTION.send, value: id, userId: REP.userId, teamId: REP.teamId, channelId: at.channelId, threadTs: at.threadTs, triggerId: trigger(), responseUrl: HOOK, ...over });
  const editor = slackRecorder();
  assert.equal(await outreachClick(editor.call, press(offer.id, { actionId: OUTREACH_ACTION.edit }), deps), 'opened');
  const view = editor.calls.find((sent) => sent.operation === 'views.open').view;
  assert.deepEqual([JSON.parse(view.private_metadata).o, view.blocks.filter((block) => block.type === 'input').map((block) => block.element.initial_value)], [offer.id, [SUBJECT, BODY]]);
  assert.equal(await outreachClick(slackRecorder().call, press(offer.id, { actionId: OUTREACH_ACTION.edit, userId: OTHER.userId }), deps), 'not_yours');

  // A second rep, in a thread of their own on the same account, asks to see that email. They get a
  // review of their own, from their own mailbox, of the same version. Neither rep can press the other's,
  // and once one of them has sent it the same words do not reach that address again from the other.
  const theirPlace = place();
  const theirMail = gmail({ address: 'other@cognition.example' });
  const theirDeps = { ...deps, mailbox: theirMail.mailbox };
  const second = await prepareOffer({ domain, channel: 'email', person: 'ada-lovelace', draft: 'ada-lovelace-v1' }, OTHER, theirPlace, theirDeps);
  assert.deepEqual([second.ok, second.offer.actor, second.offer.from, second.offer.draft], [true, OTHER, { name: 'other@cognition.example' }, 'ada-lovelace-v1']);
  assert.equal(await outreachClick(slackRecorder().call, press(second.offer.id, { channelId: theirPlace.channelId, threadTs: theirPlace.threadTs }), theirDeps), 'not_yours');
  assert.equal(await outreachClick(slackRecorder().call, press(offer.id, { userId: OTHER.userId }), deps), 'not_yours');
  assert.deepEqual([mail.writes().length, theirMail.writes().length], [0, 0]);
  assert.equal(await outreachClick(slackRecorder().call, press(offer.id), deps), 'done');
  assert.equal(await outreachClick(slackRecorder().call, press(second.offer.id, { userId: OTHER.userId, channelId: theirPlace.channelId, threadTs: theirPlace.threadTs }), theirDeps), 'closed');
  assert.deepEqual([mail.writes().length, theirMail.writes().length, /already sent to Ada Lovelace by <@U0REP00001>/.test(hooks.at(-1).text)], [1, 0, true]);

  // Another request saves a newer version for the same person before the review is shown. Only the
  // latest version is ever offered, and that one is not this run's, so no review is made of either, as
  // for a turn, and the rep is told that.
  const newer = 'newer-version.example';
  const reps = place();
  const started = await startResearch(newer, session().deliver, { outreach: true });
  await recordIntent(newer, { id: started.run.id, origin: 'slack', rep: REP, place: { channelId: reps.channelId, threadTs: reps.threadTs } });
  await fill(newer);
  await draft(newer, {}, RUN_SESSION);
  const EDITED = BODY.replace('Worth 20 minutes to see', 'Open to 20 minutes to see');
  assert.equal((await draft(newer, { email: { subject: SUBJECT, body: EDITED } }, 'wrun_another_thread')).id, 'ada-lovelace-v2');
  await research.settleRun(newer, 'completed', { runId: started.run.id });
  const told = slackRecorder();
  const quiet = gmail();
  assert.equal(await showReviewFor(told.call, newer, started.run.id, { settings: settings(), mailbox: quiet.mailbox }), 'none');
  assert.deepEqual([told.calls.length, told.calls[0].user, told.calls[0].text, ids(told.calls[0]), quiet.asked.length], [1, REP.userId, 'A newer draft for Ada Lovelace has been saved since this research wrote one, by another request, so no review is shown of either. Ask me here for the review of the one you want.', [], 0]);

  // A run that wrote no draft, while another thread saved one for the account before it closed. That
  // draft is inside the run's own window and is newer than anything else, and it is still not the run's.
  const windowed = 'run-window.example';
  const wide = place();
  const open = await startResearch(windowed, session().deliver, { outreach: true });
  await recordIntent(windowed, { id: open.run.id, origin: 'slack', rep: REP, place: { channelId: wide.channelId, threadTs: wide.threadTs } });
  await fill(windowed);
  await draft(windowed, {}, 'wrun_another_thread');
  await draft(windowed);
  await research.settleRun(windowed, 'completed', { runId: open.run.id });
  const none = slackRecorder();
  assert.deepEqual([await draftOfRun(windowed, open.run.id), await showReviewFor(none.call, windowed, open.run.id, { settings: settings(), mailbox: quiet.mailbox }), none.calls[0].text, quiet.asked.length], [null, 'none', 'Research for run-window.example finished with no draft to review. Ask me here for one.', 0]);

  // The rep asked for a LinkedIn note and nothing else, in the message that named the domain. The card
  // carries their words, and the review is of the note, from their own LinkedIn account.
  const noted = 'note-only.example';
  const mentioned = place();
  const text = `<@U0LABBOT> research <http://${noted}|${noted}> and draft a LinkedIn note to Ada`;
  assert.deepEqual([draftWords(text), directionOf(text)], ['drafts', 'research note-only.example and draft a LinkedIn note to Ada']);
  const card = await openAccount(slack.call, { ...mentioned, mentionTs: mentioned.threadTs, userId: REP.userId, said: draftWords(text), words: directionOf(text) }, noted);
  const asked = await confirmResearch(slack.call, { ...mentioned, messageTs: card.thread.messageTs, userId: REP.userId, action: trigger() }, noted, session().deliver, { outreach: true });
  await recordIntent(noted, { id: asked.drafts.runId, origin: 'slack', rep: REP, place: { channelId: mentioned.channelId, threadTs: mentioned.threadTs }, channel: channelAsked(asked.drafts.asked), kind: kindAsked(asked.drafts.asked) });
  assert.deepEqual([(await intentOf(noted, asked.drafts.runId)).channel, (await intentOf(noted, asked.drafts.runId)).kind], ['linkedin', 'note']);
  await researchedAndDrafted(noted, asked.drafts.runId);
  const seat = linkedin();
  const note = slackRecorder();
  assert.equal(await showReviewFor(note.call, noted, asked.drafts.runId, { settings: settings({ sandbox: {} }), mailbox: quiet.mailbox, seat: seat.seatOf }), 'shown');
  const noteOffer = await readOffer(buttons(note.calls[0])[0].value);
  assert.deepEqual([noteOffer.channel, noteOffer.kind, noteOffer.draft, noteOffer.text, noteOffer.from.name, ids(note.calls[0]), quiet.asked.length, seat.calls.length], ['linkedin', 'note', 'ada-lovelace-v1', NOTE, 'Rep Example', ['outreach_invite', 'outreach_edit', 'outreach_discard'], 0, 0]);

  // The rep asked for a LinkedIn message and nothing else, to someone they are not connected with. The
  // review after research is of a message, of the version the run saved. A message cannot go to them yet,
  // and it is not shown as a note or offered as an invitation in its place: the review says why, and can
  // be edited and discarded.
  const messaged = 'message-only.example';
  const messagePlace = place();
  const wanted = `<@U0LABBOT> research <http://${messaged}|${messaged}> and draft a LinkedIn message to Ada`;
  const messageCard = await openAccount(slack.call, { ...messagePlace, mentionTs: messagePlace.threadTs, userId: REP.userId, said: draftWords(wanted), words: directionOf(wanted) }, messaged);
  const messageAsk = await confirmResearch(slack.call, { ...messagePlace, messageTs: messageCard.thread.messageTs, userId: REP.userId, action: trigger() }, messaged, session().deliver, { outreach: true });
  await recordIntent(messaged, { id: messageAsk.drafts.runId, origin: 'slack', rep: REP, place: { channelId: messagePlace.channelId, threadTs: messagePlace.threadTs }, channel: channelAsked(messageAsk.drafts.asked), kind: kindAsked(messageAsk.drafts.asked) });
  assert.deepEqual([(await intentOf(messaged, messageAsk.drafts.runId)).channel, (await intentOf(messaged, messageAsk.drafts.runId)).kind], ['linkedin', 'message']);
  await researchedAndDrafted(messaged, messageAsk.drafts.runId);
  const apartSeat = linkedin();
  const linkedinDeps = (seatOf) => ({ settings: settings({ sandbox: {} }), mailbox: quiet.mailbox, seat: seatOf });
  const messageShown = slackRecorder();
  assert.equal(await showReviewFor(messageShown.call, messaged, messageAsk.drafts.runId, linkedinDeps(apartSeat.seatOf)), 'shown');
  const messageOffer = await readOffer(buttons(messageShown.calls[0])[0].value);
  assert.deepEqual([messageOffer.channel, messageOffer.kind, messageOffer.relation, messageOffer.draft, messageOffer.text, messageShown.calls[0].text, ids(messageShown.calls[0]), apartSeat.calls.length], ['linkedin', 'message', 'not_connected', 'ada-lovelace-v1', NOTE, 'Review: LinkedIn message to Ada Lovelace', ['outreach_edit', 'outreach_discard'], 0]);
  assert.match(words(messageShown.calls[0]), /You are not connected with them yet, so a message cannot go\./);
  assert.equal((await actOnOffer(messageOffer.id, { act: 'invite', userId: REP.userId, teamId: REP.teamId, channelId: messagePlace.channelId, click: 'message-as-invite' }, linkedinDeps(apartSeat.seatOf))).kind, 'closed');
  assert.equal(apartSeat.calls.length, 0);
  // Asked for beside an email, to someone with no work address on file: what falls through to LinkedIn is
  // still the message they asked for.
  const besideDomain = 'message-beside.example';
  await savedEarlier(besideDomain);
  await store.updateAccount(besideDomain, (account) => void (account.people['ada-lovelace'].email = { status: 'missing' }));
  const beside = await prepareFirst({ domain: besideDomain, kind: kindAsked('research Acme and draft an email and a LinkedIn message') }, REP, place(), linkedinDeps(apartSeat.seatOf));
  assert.deepEqual([beside.ok, beside.offer.channel, beside.offer.kind, beside.offer.relation], [true, 'linkedin', 'message', 'not_connected']);
  // Where the rep's words said neither, as on the account page, which names a channel and no more, it is
  // the one that can go as the two stand, settled when the review is made: the note to someone they are
  // not connected with, and a message to a connection. The page offers the one press that sends it.
  const pageNote = await prepareWebReview(besideDomain, REP, { person: 'ada-lovelace', channel: 'linkedin' }, linkedinDeps(apartSeat.seatOf));
  assert.deepEqual([pageNote.ok, pageNote.offer.kind, pageNote.offer.relation, pageNote.offer.acts], [true, 'note', 'not_connected', ['invite', 'discard']]);
  const connectedSeat = linkedin({ relation: 'connected' });
  const pageMessage = await prepareWebReview(besideDomain, REP, { person: 'ada-lovelace', channel: 'linkedin' }, linkedinDeps(connectedSeat.seatOf));
  assert.deepEqual([pageMessage.ok, pageMessage.offer.kind, pageMessage.offer.relation, pageMessage.offer.acts], [true, 'message', 'connected', ['message', 'discard']]);
  // A note that was asked for, to a connection, stays a note: the page is offered nothing that sends it,
  // and a press that would send it as a message is refused.
  const keptNote = await prepareOffer({ domain: besideDomain, channel: 'linkedin', kind: 'note', person: 'ada-lovelace' }, REP, WEB_PLACE, linkedinDeps(connectedSeat.seatOf));
  assert.deepEqual([keptNote.offer.kind, keptNote.offer.relation, (await actOnWebReview(REP, { offer: keptNote.offer.id, act: 'message', click: randomUUID() }, linkedinDeps(connectedSeat.seatOf))).kind, connectedSeat.calls.length], ['note', 'connected', 'closed', 0]);

  // A draft asked for with nothing said of research is the agent's to carry, as it was. For a fresh
  // domain it is answered by one message, the card, which offers research and that draft as one button.
  // Nothing waits under it as “Write the draft”, and the turn ends on the card
  // (test/slack-carried-draft.test.mjs holds the rest).
  const alone = place();
  const [sentBefore, offersBefore] = [posted().length, waitingOffers()];
  const single = await tool(alone, REP, 'draft-alone.example', 'draft');
  assert.deepEqual(
    [single.opened, single.draft, cardEndsTurn(single), posted().length - sentBefore, ids(slack.last()), waitingOffers() - offersBefore, (await readThread(threadKey(alone.channelId, alone.threadTs))).carried],
    [true, undefined, true, 1, BOTH, 0, 'research-first'],
  );
  // An account that already has research is drafted from in the same turn, whichever way the draft was
  // asked for, and its card offers no second way to draft.
  const savedDomain = 'saved-now.example';
  await savedEarlier(savedDomain);
  const here = place();
  await keepAsk(here, REP.userId, 'research Acme and draft outreach');
  const offers = waitingOffers();
  const now = await tool(here, REP, savedDomain);
  assert.deepEqual([now.opened, now.draft, cardEndsTurn(now), ids(slack.last()), waitingOffers() - offers, await pendingAsk(here, REP.userId)], [true, 'now', false, [ACTION.open, ACTION.research], 0, null]);
  assert.match(now.note, /go on now, in this turn, and write the draft they asked for/);
  // While a run somebody else started is still filling a new account, the card has no button to offer,
  // so research and drafts asked for together wait for it as “Write the draft”.
  const fillingDomain = 'still-filling.example';
  await research.admitRun(fillingDomain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  const during = place();
  await keepAsk(during, REP.userId, 'research Acme and draft outreach');
  const held = await tool(during, REP, fillingDomain);
  const [progress, offered] = posted().slice(-2);
  assert.deepEqual([held.opened, held.draft, ids(progress), ids(offered)], [true, 'waiting', [ACTION.open], [DRAFT_ACTION]]);

  // On the account page a review names its version too. A rep who edits the email in Slack saves a new
  // version, so a press on the page's earlier review writes nothing, and the next review is of the edit.
  const edited = 'web-edit.example';
  await savedEarlier(edited);
  const webDeps = { settings: settings({ sandbox: { email: WEB_SANDBOX } }), mailbox: quiet.mailbox };
  const before = await prepareWebReview(edited, REP, { person: 'ada-lovelace' }, webDeps);
  assert.deepEqual([before.ok, before.offer.draft, before.offer.acts], [true, 'ada-lovelace-v1', ['send', 'save', 'discard']]);
  // While that rep's edit of it is being checked, the page offers no press that would write its earlier text.
  await changeOffer(before.offer.id, (current) => void (current.edit = { id: 'edit-1', state: 'checking', at: new Date().toISOString() }));
  const checking = await actOnWebReview(REP, { offer: before.offer.id, act: 'send', click: randomUUID() }, webDeps);
  assert.deepEqual([checking.kind, checking.offer.acts, /has not been checked yet, so the text shown here is not what would go\. Nothing was written\./.test(checking.why)], ['editing', ['discard'], true]);
  await changeOffer(before.offer.id, (current) => void delete current.edit);
  await draft(edited, { email: { subject: SUBJECT, body: EDITED } });
  const stale = await actOnWebReview(REP, { offer: before.offer.id, act: 'send', click: randomUUID() }, webDeps);
  assert.deepEqual([stale.kind, /has changed since this review, so nothing was sent/.test(stale.why), quiet.writes().length], ['closed', true, 0]);
  const after = await prepareWebReview(edited, REP, { person: 'ada-lovelace' }, webDeps);
  assert.deepEqual([after.offer.draft, after.offer.text], ['ada-lovelace-v2', EDITED]);
});

test('the web names a rep by a session alone, the research channel still only closes its run, and the review is shown by a step of its own', () => {
  const read = (...path) => readFileSync(join(agentDir, '..', ...path), 'utf8');
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const files = [...sources(agentDir), ...sources(libDir)];
  const naming = (pattern) => files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => file.slice(file.lastIndexOf('/apps/agent/') + 12)).sort();
  const imports = (...path) => [...read(...path).matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1]).sort();

  // A rep is read from a session in two routes, and a session is opened in one, from a code.
  assert.deepEqual(naming(/\bsessionRep\(/), ['agent/channels/outreach.ts', 'agent/channels/research.ts', 'lib/rep-session.ts']);
  assert.deepEqual(naming(/\bredeemLink\(/), ['agent/channels/outreach.ts', 'lib/rep-session.ts']);
  // A link is made for the rep of a signed Slack request, and nowhere else.
  assert.deepEqual(naming(/\bcreateLink\(/), ['lib/rep-session.ts', 'lib/slack-outreach.ts']);
  // No route takes a rep's id from a request. Both routes take the callers every route here takes: this
  // project's own server code, which proves the web app asked and nothing about who is at the page.
  const routes = read('agent', 'channels', 'outreach.ts');
  assert.doesNotMatch(routes, /body\??\.(rep|userId|teamId|actor|user)\b/);
  assert.deepEqual([...routes.matchAll(/\b(GET|POST)\('([^']+)', async \(request[^)]*\) => \{\n      const caller = await authenticate\(request\);\n      if \(caller instanceof Response\) return caller;/g)].map((match) => match[1] + ' ' + match[2]), ['GET /eve/v1/outreach', 'POST /eve/v1/outreach', 'POST /eve/v1/outreach/rep', 'POST /eve/v1/outreach/review']);
  assert.deepEqual([...routes.matchAll(/\b(GET|POST)\('([^']+)'/g)].length, 4);
  // The web review knows no Slack and writes to no provider itself: it is prepareOffer and actOnOffer.
  assert.deepEqual(imports('lib', 'web-review.ts'), ['./outreach-accounts.ts', './outreach-delivery.ts', './outreach-intent.ts', './rep-session.ts', './store.ts']);
  assert.doesNotMatch(read('lib', 'web-review.ts'), /\.(invite|message|comment|send|saveDraft)\(|updateDocument|updateAccount/);
  assert.deepEqual(imports('lib', 'rep-session.ts'), ['./store.ts', 'node:crypto']);
  assert.deepEqual(imports('lib', 'outreach-intent.ts'), ['./rep-session.ts', './store.ts', 'node:crypto', 'node:timers/promises']);

  // The Slack review is shown by a durable step of its own, started by the press that asked for drafts
  // and by nothing else. The card's follower is as it was, and can reach no provider.
  assert.deepEqual(naming(/\bstartReviewer\(/), ['agent/channels/slack.ts', 'lib/slack-review-start.ts']);
  assert.deepEqual(naming(/\bshowReviewFor\(/), ['lib/slack-outreach.ts', 'lib/slack-review.ts']);
  assert.deepEqual(imports('lib', 'slack-review.ts'), ['./outreach-intent.ts', './slack-api.ts', './slack-outreach.ts']);
  assert.deepEqual(imports('lib', 'slack-review-start.ts'), ['./slack-review.ts', 'eve/workflow/api']);
  assert.deepEqual(imports('lib', 'slack-follow.ts'), ['./slack-account.ts', './slack-api.ts']);
  const slack = read('agent', 'channels', 'slack.ts');
  assert.match(slack, /if \(confirmed\.ok\) \{\n      await follow\(ctx, confirmed\.thread\.key, confirmed\.follow, domain, action\.user\.id\);\n      if \(withDrafts\) await reviewLater\(ctx, place, domain, confirmed, action\.user\.id\);\n      return;\n    \}/);
  assert.equal(slack.match(/\breviewLater\(/g).length, 2);
  // The rep an ask is kept for is the one Slack signed the click as, in the click's own conversation.
  assert.match(slack, /await recordIntent\(domain, \{ id: confirmed\.drafts\.runId, origin: 'slack', rep: \{ teamId: place\.teamId, userId \}, place: \{ channelId: place\.channelId, threadTs: place\.threadTs \}, channel: channelAsked\(confirmed\.drafts\.asked\), kind: kindAsked\(confirmed\.drafts\.asked\) \}\);\n    await startReviewer\(domain, confirmed\.drafts\.runId\);/);
  // No message starts research or shows a review: the hooks for a mention, a direct message and a message
  // that mentions nobody read whether drafts were asked for, keep it for the rep while their company is
  // being found, and hand it to the card.
  const hooks = slack.slice(slack.indexOf('async function inbound('), slack.indexOf('const slack = slackChannel('));
  assert.doesNotMatch(hooks, /confirmResearch|startReviewer|recordIntent|reviewLater|showReviewFor/);
  assert.match(hooks, /mentionTs: message\.ts, userId, said: asks, \.\.\.\(asks === 'drafts' \|\| asks === 'draft' \? \{ words: directionOf\(message\.text\) \} : \{\}\) \}, domain\);/);
  // What is kept for a rep is read and used up where a card is opened, and nowhere else: by the card
  // itself, and by the agent's tool, which settles from it how the ask is answered before it opens one.
  assert.deepEqual(naming(/\b(pendingAsk|clearAsk)\(/), ['lib/slack-account.ts']);
  assert.deepEqual(naming(/\bstandingAsk\(/), ['lib/slack-account.ts', 'lib/slack-ambient.ts']);
  // A version is marked as a run's where Prose writes it, from the session of the turn that asked, and is
  // read by that mark where a review is owed after research. Nothing else decides which version that is.
  assert.deepEqual(naming(/\bdraftOfRun\(/), ['lib/outreach-delivery.ts', 'lib/slack-outreach.ts', 'lib/web-review.ts']);
  assert.match(read('agent', 'subagents', 'outreach', 'tools', 'write_draft.ts'), /writeDraft\(domain, draft, \{ knowledge, sender: repName\(ctx\.session\.auth\.current\), prose: \{ signal: ctx\.abortSignal \}, session: ctx\.session\.parent\?\.rootSessionId \?\? ctx\.session\.id \}\)/);
  assert.match(read('lib', 'outreach.ts'), /const ownRun = deps\.session && account\.run\.sessionId === deps\.session && \(account\.run\.status === 'running' \|\| account\.run\.status === 'queued'\) \? account\.run\.id : undefined;/);
  assert.deepEqual(naming(/\bkeepAsk\(/), ['agent/channels/slack.ts', 'lib/slack-account.ts']);

  // The research channel closes the run when its turn settles and does nothing else, as before.
  const research = read('agent', 'channels', 'research.ts');
  const settled = research.slice(research.indexOf("async 'turn.settled'"), research.indexOf("async 'session.ended'"));
  assert.deepEqual([...settled.matchAll(/await (\w+)\(/g)].map((match) => match[1]), ['settleRun', 'settleReevaluation', 'settleRun', 'settleReevaluation', 'settleRun', 'settleReevaluation']);
  assert.doesNotMatch(research.slice(research.indexOf('events: {')), /recordIntent|sessionRep|showReviewFor|prepareOffer|prepareFirst/);

  // The agent is told the ask rides on the card and that the review is not its to show.
  const guide = read('agent', 'instructions.md');
  assert.match(guide, /\*\*Drafts asked for with the research\.\*\* .* give `open_account_card` `outreach: true` with the domain\. Never ask them for it again, and leave it out when they asked for research alone\. It drafts nothing and starts nothing\./);
  assert.match(guide, /You call neither `outreach` nor `review_outreach` for it\./);
  assert.match(guide, /is shown the review of that draft by the server once your run has closed\. That is not yours to do: call no review tool for it and promise no send\./);
  assert.match(guide, /Never call it during research or for a request from the account page\./);
  // The two asks are told apart for the agent wherever it reads of them, and a draft is offered one way.
  assert.match(guide, /That is a different ask from a draft with nothing said of research, which is the point above, so give one of `then` and `outreach` and never both\./);
  assert.match(guide, /Nothing waits under that card, and you offer no draft for later\. For a company that already has research the tool’s result tells you to write the draft now, exactly as for a draft asked for with the company\./);
  assert.match(guide, /When the request quotes the rep’s own words, they are the rep’s direction for this draft: pass them to `outreach` unchanged and say so, write to the person they name where your research published that person/);
});
