// A rep's LinkedIn message and connection note in Slack: handed over as a private review, edited in the
// editor Slack opens from it, and discarded. Against stand-ins: the store is a temporary folder, the rep's
// LinkedIn account is an object that notes what it was asked to read and to write, Prose is a function
// that writes the draft a review starts from and notes every request it is sent, and Slack is a recorder.
// Nothing here reaches Slack, LinkedIn, a provider or a model, and nothing is sent to anyone.
//
// What is held: a message and a note are each the kind the rep asked for, whether or not the two are
// connected, and neither becomes the other; the review is shown, edited and discarded where the one asked
// for cannot go; the editor opens on the saved text, for the review's own rep; what they type is the
// rep's own words, held to the server's checks and saved as the next version exactly as typed, with
// Prose asked nothing and no turn started, before the review shows it; the review then shows that text
// with Discard; and drafting, editing and discarding write nothing to LinkedIn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS', 'SLACK_SIGNING_SECRET', 'GMAIL_CONNECTOR', 'GMAIL_SEND_ENABLED', 'LINKEDIN_SEND_ENABLED', 'LINKEDIN_ACCOUNTS', 'UNIPILE_API_KEY', 'OUTREACH_SENDER_DOMAINS', 'OUTREACH_SANDBOX_EMAIL', 'OUTREACH_SANDBOX_LINKEDIN', 'PROSE_API_KEY']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'slack-linkedin-editor-test-')), 'accounts') });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const { knowledgeFrom } = await import('../lib/outreach-tools.ts');
const { actOnOffer, prepareOffer, readOffer } = await import('../lib/outreach-delivery.ts');
const { EDIT_VIEW, FIELD, OUTREACH_ACTION, editSubmitted, outreachClick, reviewFromTurn } = await import('../lib/slack-outreach.ts');
const { openAccount } = await import('../lib/slack-account.ts');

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
const profileOf = (domain) => 'https://www.linkedin.com/in/ada-' + domain.split('.')[0];
async function researched(domain) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@' + domain }, linkedinUrl: profileOf(domain) }),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform', { email: { status: 'found', value: 'grace@' + domain } }),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [structuredClone(finding)], tools: [], orgs: [] };
  });
  await research.settleRun(domain, 'completed');
}
const SUBJECT = 'Java 8 retirement by June 30';
const BODY = [
  'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
  'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
  'Worth 20 minutes to see whether the last libraries fit the same pattern?',
].join('\n\n');
// The saved LinkedIn copy, which a note and a message both carry.
const OPENING = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster.';
const NOTE = OPENING + ' Would value connecting.';
// What the rep types in its place: their own close, with every figure still one the draft's sources state.
const EDITED = OPENING + ' Would be glad to compare notes.';
// What Prose writes when the rep then asks the agent for a shorter note: a text of its own.
const SHORTER = OPENING + ' Glad to compare notes.';
// The passage of Cognition's knowledge the draft's one claim about Cognition rests on, as the skill states it.
const PASSAGE = 'Itaú: 6x faster .NET→Java (59 services)';
// Prose, replaced: it writes the email and the LinkedIn text it is asked for, and notes every request it
// was sent. `note` is the LinkedIn text it writes. What a rep types in the editor is never one of those
// requests.
function prose(note = NOTE) {
  const sent = [];
  const http = async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const kind = /LinkedIn/.test(told) ? 'linkedin' : 'email';
    sent.push({ kind, brief });
    return Response.json({ choices: [{ message: { content: kind === 'email' ? SUBJECT + '\n\n' + BODY : note } }] });
  };
  return { sent, env: { PROSE_API_KEY: 'test-key' }, http };
}
const WRITER = prose();
// A version as outreach returns one: Prose wrote it from the finding and the one passage it was offered,
// and what it wrote is the copy from that write on. `over` is what the specialist passes beside the person.
async function written(domain, over = {}, asProse = WRITER) {
  const made = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PASSAGE], ...over }, { knowledge, prose: asProse });
  assert.equal(made.written, true, made.detail);
  assert.deepEqual([made.processing, made.findings, made.copy], ['written', [JAVA], { subject: made.email.subject, body: made.email.body, linkedin: made.linkedin }]);
  return made;
}
// An account with one saved draft to Ada, which Prose wrote.
async function drafted(domain) {
  await researched(domain);
  return written(domain);
}
const versions = async (domain) => (await outreach.outreachReadback(domain)).drafts.map((draft) => draft.id);

// ---------------------------------------------------------------- Stand-in LinkedIn
const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
const settings = (over = {}) => ({ gmailConnector: 'accounts.google.com/test', senderDomains: [], sendEmail: true, sendLinkedin: true, linkedin: new Map(), sandbox: {}, ...over });
// The rep's own LinkedIn account. `reads` is what it was asked to read and `calls` what it was asked to
// write. `seat.relation` is how the account stands to the person, for a test to set.
function linkedin(relation) {
  const calls = [];
  const reads = [];
  const seat = { relation };
  const client = {
    member: async (account, slug) => (reads.push(['member', account, slug]), { providerId: 'provider-' + slug, name: 'Ada Lovelace', relation: seat.relation }),
    invite: async (...args) => (calls.push(['invite', ...args]), { ok: true, id: 'li-invite' }),
    message: async (...args) => (calls.push(['message', ...args]), { ok: true, id: 'li-message' }),
    comment: async (...args) => (calls.push(['comment', ...args]), { ok: true, id: 'li-comment' }),
  };
  return { calls, reads, seat, seatOf: async () => ({ ok: true, accountId: 'acc_rep00001', name: 'Rep Example', client }) };
}

// ---------------------------------------------------------------- Slack
// Slack, as a recorder. `views.open` answers with the id of the view it opened, as Slack does.
let views = 0;
function slackRecorder() {
  const calls = [];
  const viewIds = [];
  let posts = 0;
  const call = async (operation, body) => {
    calls.push({ operation, ...structuredClone(body) });
    if (operation === 'views.open') {
      viewIds.push('V0LINKEDIN' + String(++views).padStart(3, '0'));
      return { ok: true, view: { id: viewIds.at(-1) } };
    }
    return { ok: true, ts: `1765252900.${String(++posts).padStart(6, '0')}` };
  };
  return { call, calls, viewIds, last: () => calls.at(-1), of: (operation) => calls.filter((entry) => entry.operation === operation) };
}
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const ids = (message) => buttons(message).map((element) => element.action_id);
const words = (message) => JSON.stringify(message.blocks);
const turn = (place, userId = REP.userId) => ({ authenticator: 'slack-webhook', attributes: { channel_id: place.channelId, thread_ts: place.threadTs, team_id: REP.teamId, user_id: userId } });
let threads = 0;
async function accountThread(domain, channelId = 'C0PILOT001') {
  const place = { channelId, threadTs: `1765252000.${String(++threads).padStart(6, '0')}` };
  const opened = await openAccount(slackRecorder().call, { ...place, teamId: REP.teamId, mentionTs: place.threadTs, userId: REP.userId }, domain);
  assert.equal(opened.posted, true);
  return place;
}
const HOOK = 'https://hooks.slack.com/actions/T0EXAMPLE/3/ghi';
const MESSAGE_CARD = ['outreach_message', 'outreach_edit', 'outreach_discard'];
const NOTE_CARD = ['outreach_invite', 'outreach_edit', 'outreach_discard'];
const NO_SEND = ['outreach_edit', 'outreach_discard'];
// A rep's request for a LinkedIn message or a connection note, as the agent's tool is called for it once
// outreach has returned the draft: the kind the rep asked for, the person, and the version's id. No text.
// `relation` is how the rep's LinkedIn account stands to Ada. `deps` is what the channel would hand on:
// the settings, the rep's LinkedIn account and where a review's message is redrawn. It holds no way to
// Prose and no way to start a turn: the editor is handed neither.
async function reviewed(domain, kind, relation) {
  const saved = await drafted(domain);
  const place = await accountThread(domain);
  const account = linkedin(relation);
  const hooks = [];
  const deps = {
    settings: settings(),
    seat: account.seatOf,
    http: async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok')),
  };
  const posted = slackRecorder();
  const shown = await reviewFromTurn(posted.call, turn(place), { domain, channel: 'linkedin', kind, person: 'ada-lovelace', draft: saved.id }, deps);
  return { domain, place, account, hooks, deps, saved, shown, posted, card: posted.calls[0], id: posted.calls[0] ? buttons(posted.calls[0])[0].value : undefined };
}
let triggers = 0;
const press = (id, place, over = {}) => ({ actionId: OUTREACH_ACTION.edit, value: id, userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, threadTs: place.threadTs, triggerId: 'li-trigger-' + ++triggers, responseUrl: HOOK, ...over });
// Presses Edit draft and returns the editor Slack was asked to open.
async function open(slack, review, over = {}) {
  assert.equal(await outreachClick(slack.call, press(review.id, review.place, over), review.deps), 'opened');
  return { view: slack.of('views.open').at(-1).view, viewId: slack.viewIds.at(-1) };
}
// A submission of a view, as the route reads one from Slack's signed request (lib/slack-view.ts).
const submission = (editor, values = {}, over = {}) => ({ callbackId: editor.view.callback_id, viewId: editor.viewId, userId: REP.userId, teamId: REP.teamId, triggerId: 'li-submit-' + ++triggers, metadata: editor.view.private_metadata, values, ...over });
const typed = (body = EDITED) => ({ [FIELD.body]: body });
const routeOf = (domain) => `*To*  Ada Lovelace  ·  VP Engineering  ·  <${profileOf(domain)}|profile>\n*From*  Rep Example on LinkedIn`;

test('a LinkedIn message and a connection note are each handed over as the private review of that version, as the kind the rep asked for', async () => {
  // A message, to someone the rep is connected with. One message in Slack, to the rep who asked and
  // nobody else, and it is the whole answer: the saved text, a way to send it, Edit draft and Discard.
  const message = await reviewed('li-message.example', 'message', 'connected');
  assert.deepEqual([message.shown.posted, message.shown.silent, message.posted.calls.length], [true, true, 1], message.shown.note);
  assert.deepEqual([message.card.operation, message.card.user, message.card.channel, message.card.thread_ts, message.card.text, ids(message.card)], ['chat.postEphemeral', REP.userId, message.place.channelId, message.place.threadTs, 'Review: LinkedIn message to Ada Lovelace', MESSAGE_CARD]);
  assert.equal(message.card.blocks[0].text.text, `*LinkedIn message to Ada Lovelace  ·  VP Engineering*  ·  <${profileOf(message.domain)}|profile>\nFrom Rep Example, who is connected with them`);
  assert.deepEqual(message.card.blocks[1].text, { type: 'plain_text', text: NOTE, emoji: false });
  assert.deepEqual(buttons(message.card).map((element) => element.text.text), ['Send message', 'Edit draft', 'Discard']);
  assert.doesNotMatch(message.shown.note, /\b(Say|Tell|Reply|Give)\b/);
  // The review is of that version, for that rep, in that thread, and of a message. Making it read how the
  // two stand, as the rep's own account, and wrote nothing.
  let offer = await readOffer(message.id);
  assert.deepEqual([offer.kind, offer.relation, offer.draft, offer.person, offer.text, offer.actor, offer.place, offer.state], ['message', 'connected', 'ada-lovelace-v1', 'ada-lovelace', NOTE, REP, message.place, 'offered']);
  assert.deepEqual([message.account.reads, message.account.calls], [[['member', 'acc_rep00001', 'ada-li-message']], []]);

  // A connection note, to someone the rep is not connected with: the same handoff, as a note.
  const note = await reviewed('li-note.example', 'note', 'not_connected');
  assert.deepEqual([note.shown.posted, note.shown.silent, note.card.text, ids(note.card), buttons(note.card)[0].text.text], [true, true, 'Review: LinkedIn note to Ada Lovelace', NOTE_CARD, 'Send invite']);
  assert.equal(note.card.blocks[0].text.text, `*LinkedIn note to Ada Lovelace  ·  VP Engineering*  ·  <${profileOf(note.domain)}|profile>\nFrom Rep Example, who is not connected with them yet`);
  offer = await readOffer(note.id);
  assert.deepEqual([offer.kind, offer.relation, offer.draft, offer.text, note.account.calls.length], ['note', 'not_connected', 'ada-lovelace-v1', NOTE, 0]);

  // A message asked for to someone the rep is not connected with. It cannot go, and it is still what was
  // asked for: the review is shown as a message, says why it offers no way to send, and can be edited and
  // discarded. It is not turned into an invitation.
  const early = await reviewed('li-message-early.example', 'message', 'not_connected');
  assert.deepEqual([early.shown.posted, early.shown.silent, early.card.text, ids(early.card)], [true, true, 'Review: LinkedIn message to Ada Lovelace', NO_SEND]);
  assert.equal(early.card.blocks[0].text.text, `*LinkedIn message to Ada Lovelace  ·  VP Engineering*  ·  <${profileOf(early.domain)}|profile>\nFrom Rep Example\nYou are not connected with them yet, so a message cannot go.`);
  assert.deepEqual(early.card.blocks[1].text, { type: 'plain_text', text: NOTE, emoji: false });
  assert.equal((await readOffer(early.id)).kind, 'message');
  assert.equal((await actOnOffer(early.id, { act: 'invite', userId: REP.userId, teamId: REP.teamId, channelId: early.place.channelId, click: 'early-invite' }, early.deps)).kind, 'closed');
  // A note asked for to a connection, and one asked for while an invitation is still waiting: the same.
  const late = await reviewed('li-note-late.example', 'note', 'connected');
  assert.deepEqual([late.shown.silent, late.card.text, ids(late.card)], [true, 'Review: LinkedIn note to Ada Lovelace', NO_SEND]);
  assert.match(late.card.blocks[0].text.text, /\nFrom Rep Example\nYou are already connected with them, so an invitation cannot go\.$/);
  assert.equal((await actOnOffer(late.id, { act: 'message', userId: REP.userId, teamId: REP.teamId, channelId: late.place.channelId, click: 'late-message' }, late.deps)).kind, 'closed');
  const waiting = await reviewed('li-note-waiting.example', 'note', 'pending');
  assert.deepEqual([waiting.shown.silent, waiting.card.text, ids(waiting.card)], [true, 'Review: LinkedIn note to Ada Lovelace', NO_SEND]);
  assert.match(waiting.card.blocks[0].text.text, /\nYour invitation to them is waiting for their answer, so another cannot go\.$/);
  for (const review of [early, late, waiting]) assert.deepEqual([(await readOffer(review.id)).state, review.account.calls.length], ['offered', 0]);

  // Where the agent still owes the rep something the review does not show, the review is shown all the
  // same and the turn goes on. The agent is handed none of the text to repeat.
  const handed = (over = {}) => ({ domain: note.domain, channel: 'linkedin', kind: 'note', person: 'ada-lovelace', draft: note.saved.id, ...over });
  const owing = slackRecorder();
  const more = await reviewFromTurn(owing.call, turn(note.place), handed({ more: true }), note.deps);
  assert.deepEqual([more.posted, more.silent, owing.calls.length, ids(owing.calls[0])], [true, false, 1, NOTE_CARD]);
  assert.match(more.note, /the LinkedIn text, with the controls to edit it or discard it\. Nothing has been sent\. Go on now with only what the rep is still owed\./);
  assert.match(more.note, /call review_outreach again for it, with the same draft id\..* never say that anything was sent or saved\.$/);
  assert.doesNotMatch(JSON.stringify(more), /Java 8|Itaú|Would value/);

  // An id can pick a version and can never stand in for one, and the kind is never read from it.
  const none = slackRecorder();
  for (const draft of ['grace-hopper-v1', 'the latest one', 'ada-lovelace-v9']) {
    const refused = await reviewFromTurn(none.call, turn(note.place), handed({ draft }), note.deps);
    assert.deepEqual([refused.posted, refused.silent, /is not the id of a version saved for that person/.test(refused.note)], [false, false, true], draft);
  }
  // A rep with no LinkedIn account here, and a server where sending on LinkedIn is off, is not left with
  // nothing: the agent is told to give the text it was handed. Asked only to review a saved one, it is not.
  for (const over of [{ seat: async () => ({ ok: false, reason: 'not_connected' }) }, { settings: settings({ sendLinkedin: false }) }]) {
    const without = await reviewFromTurn(none.call, turn(note.place), handed(), { ...note.deps, ...over });
    assert.deepEqual([without.posted, without.silent], [false, false]);
    assert.match(without.note, /Nothing was sent\. Tell the rep in one sentence\. Give the rep the LinkedIn text in your reply instead, exactly as outreach returned it\.$/);
    assert.doesNotMatch((await reviewFromTurn(none.call, turn(note.place), handed({ draft: undefined }), { ...note.deps, ...over })).note, /Give the rep/);
  }
  assert.equal(none.calls.length, 0);
  // With no kind named it is the note, as it was.
  const plain = slackRecorder();
  assert.equal((await reviewFromTurn(plain.call, turn(note.place), { domain: note.domain, channel: 'linkedin', person: 'ada-lovelace' }, note.deps)).silent, true);
  assert.deepEqual([(await readOffer(buttons(plain.calls[0])[0].value)).kind, plain.calls[0].text], ['note', 'Review: LinkedIn note to Ada Lovelace']);
  assert.equal(note.account.calls.length, 0);
});

test('the editor opens on the saved LinkedIn text for the review’s own rep, in one field named for what was asked for, and asks nothing of LinkedIn', async () => {
  const review = await reviewed('li-open.example', 'message', 'connected');
  const { id, place, account, hooks, deps } = review;
  const [reads, proseAsks] = [account.reads.length, WRITER.sent.length];

  const slack = slackRecorder();
  const { view, viewId } = await open(slack, review);
  // One call to Slack, with the press's own trigger: the editor, and nothing before it.
  assert.deepEqual(slack.calls.map((call) => [call.operation, call.trigger_id]), [['views.open', 'li-trigger-' + triggers]]);
  assert.deepEqual([view.type, view.callback_id, view.title.text, view.submit.text, view.close.text], ['modal', EDIT_VIEW.edit, 'Edit message', 'Review changes', 'Cancel']);
  // Who it goes to and from stays fixed and in view. The text is the one field, on the saved copy.
  assert.deepEqual(view.blocks.map((block) => block.block_id ?? block.type), ['section', 'body']);
  assert.equal(view.blocks[0].text.text, routeOf(review.domain));
  assert.deepEqual([view.blocks[1].label.text, view.blocks[1].element.type, view.blocks[1].element.initial_value, view.blocks[1].element.multiline], ['Message', 'plain_text_input', NOTE, true]);
  // What it carries back names the review and this opening, and no word of the copy.
  const meta = JSON.parse(view.private_metadata);
  assert.deepEqual([Object.keys(meta).sort(), meta.o, meta.c], [['c', 'e', 'o', 't'], id, place.channelId]);
  assert.doesNotMatch(view.private_metadata, /Lovelace|Java|linkedin\.com|U0REP/);
  // LinkedIn was not read again, nothing was written to it, no model was asked, and no version was saved.
  assert.deepEqual([account.reads.length, account.calls.length, WRITER.sent.length, hooks.length, await versions(review.domain)], [reads, 0, proseAsks, 0, ['ada-lovelace-v1']]);
  const offer = await readOffer(id);
  assert.deepEqual([offer.state, offer.text, offer.draft, offer.kind, offer.edit.id, offer.edit.state, offer.edit.view, offer.edit.hook], ['offered', NOTE, 'ada-lovelace-v1', 'message', meta.e, 'open', viewId, HOOK]);

  // Someone else's press opens nothing: they are told, privately.
  const other = slackRecorder();
  assert.equal(await outreachClick(other.call, press(id, place, { userId: 'U0OTHER001' }), deps), 'not_yours');
  assert.deepEqual(other.calls.map((call) => [call.operation, call.user]), [['chat.postEphemeral', 'U0OTHER001']]);
  assert.equal(await outreachClick(other.call, press(id, { ...place, channelId: 'C0ELSEWHERE' }), deps), 'closed');
  assert.equal(other.of('views.open').length, 0);

  // A note's editor is named for the note. It opens also where the note cannot go.
  const note = await reviewed('li-open-note.example', 'note', 'connected');
  const noted = await open(slackRecorder(), note);
  assert.deepEqual([noted.view.title.text, noted.view.blocks.map((block) => block.block_id ?? block.type), noted.view.blocks[1].label.text, noted.view.blocks[1].element.initial_value], ['Edit note', ['section', 'body'], 'Note', NOTE]);
  assert.equal(note.account.calls.length, 0);
});

test('what is wrong with a LinkedIn text is said to the rep, their text is kept, and the saved text can still go', async () => {
  const review = await reviewed('li-refused.example', 'message', 'connected');
  const { id, domain, account, hooks, deps } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // On its face, under the field, with the editor left open: no text, over the length of a note, an em
  // dash, a placeholder, and an address, which no draft is saved with.
  const withAddress = EDITED + ' Reach me at rep@cognition.example.';
  for (const [text, said] of [
    ['   ', 'There is no text.'],
    ['a'.repeat(301), 'The text is 301 characters. The limit here is 300.'],
    [EDITED.replace('stood out. Itaú', 'stood out — Itaú'), 'The text uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.'],
    [EDITED + ' {first name}', 'A placeholder is still in the text. Fill it in or take it out.'],
    [withAddress, 'The text holds an email address, and no draft is saved with that in it. Take it out.'],
  ]) {
    const refused = await editSubmitted(slack.call, submission(editor, typed(text)), deps);
    assert.deepEqual([refused.response, refused.after], [{ response_action: 'errors', errors: { body: said } }, undefined], said);
  }
  // Nothing was saved, redrawn or written, no model was asked, and the review's own text can still go.
  let offer = await readOffer(id);
  assert.deepEqual([await versions(domain), WRITER.sent.length, hooks.length, account.calls.length, offer.text, offer.draft, offer.edit.state, offer.edit.body], [['ada-lovelace-v1'], asked, 0, 0, NOTE, 'ada-lovelace-v1', 'problem', withAddress]);

  // A figure nothing cited states: 75 services, where the copy says 59. It looks like a note, so it is
  // taken for checking, and the save refuses it: the figure is in nothing the version cites and was not
  // in the copy the rep was shown.
  const inflated = EDITED.replace('59 .NET services', '75 .NET services');
  const taken = await editSubmitted(slack.call, submission(editor, typed(inflated)), deps);
  assert.deepEqual([taken.response.response_action, taken.response.view.title.text, 'submit' in taken.response.view], ['update', 'Edit message', false]);
  await taken.after();
  const why = 'This figure is not in anything this draft cites, so it cannot be checked: 75. Take it out, or ask for a new draft that cites the source.';
  offer = await readOffer(id);
  assert.deepEqual([await versions(domain), WRITER.sent.length, offer.text, offer.draft, offer.edit.state, offer.edit.body, offer.edit.why, offer.edit.stuck], [['ada-lovelace-v1'], asked, NOTE, 'ada-lovelace-v1', 'problem', inflated, why, undefined]);
  // The editor is back on what the rep typed, with the reason, and the review says it too, on the saved text.
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([update.view_id, update.view.callback_id, update.view.title.text, update.view.submit.text, update.view.blocks.map((block) => block.block_id ?? block.type)], [editor.viewId, EDIT_VIEW.edit, 'Edit message', 'Review changes', ['section', 'section', 'body']]);
  assert.deepEqual([update.view.blocks[1].text.text, update.view.blocks[2].element.initial_value], [':warning: ' + why, inflated]);
  assert.deepEqual([hooks.map((hook) => hook.text), ids(hooks.at(-1)), words(hooks.at(-1)).includes(why), hooks.at(-1).blocks.at(-2).text.text], [['Checking your changes to the LinkedIn message to Ada Lovelace…', 'Review: LinkedIn message to Ada Lovelace'], MESSAGE_CARD, true, NOTE]);
  assert.equal(account.calls.length, 0);
});

test('an edit of a LinkedIn message is saved as the next version exactly as the rep wrote it, with Prose asked nothing and no turn started, the review shows that text, and Discard under it in the editor ends it with nothing sent', async () => {
  const review = await reviewed('li-kept.example', 'message', 'connected');
  const { id, domain, place, account, hooks, deps } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // Slack is answered from the record alone: the editor says the changes are being checked, and has
  // nothing to submit. Nothing has been saved yet.
  const taken = await editSubmitted(slack.call, submission(editor, typed()), deps);
  assert.deepEqual([taken.response.response_action, taken.response.view.callback_id, taken.response.view.title.text, 'submit' in taken.response.view, WRITER.sent.length, await versions(domain)], ['update', EDIT_VIEW.edit, 'Edit message', false, asked, ['ada-lovelace-v1']]);
  assert.match(taken.response.view.blocks[1].text.text, /Checking your changes\./);
  let offer = await readOffer(id);
  assert.deepEqual([offer.edit.state, offer.edit.body, offer.text, offer.draft], ['checking', EDITED, NOTE, 'ada-lovelace-v1']);
  // While it is checked, the text the review showed is not what would go, and no press writes it.
  assert.equal((await actOnOffer(id, { act: 'message', userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, click: 'early-press' }, deps)).kind, 'editing');
  assert.equal(account.calls.length, 0);

  // The check, after the answer. The text is the rep's own, so Prose is asked nothing about it: the
  // stand-in that wrote the draft was sent no request since, and the editor was handed no other way to it.
  await taken.after();
  assert.equal(WRITER.sent.length, asked);
  assert.deepEqual(Object.keys(deps).sort(), ['http', 'seat', 'settings']);
  // The edit is the next version, word for word. Only the LinkedIn text is the rep's: the email, who it
  // is to and what it cites are the version they edited from. It is recorded as the rep's own edit of
  // that part, and nothing on it says Prose wrote or reworded it. The version it was made from is still
  // Prose's, with the receipt of the finding and the passage its brief held.
  const [latest, before] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([latest.id, latest.version, latest.linkedin, latest.email, latest.findings, latest.proof, latest.to, latest.processing.state, latest.copy.linkedin, latest.copy.body], ['ada-lovelace-v2', 2, EDITED, { subject: SUBJECT, body: BODY }, [JAVA], undefined, before.to, 'edited', EDITED, BODY]);
  assert.deepEqual([latest.edited.from, latest.edited.part, latest.written, latest.polish, before.written.by, before.processing.state], ['ada-lovelace-v1', 'linkedin', undefined, undefined, 'Prose', 'written']);
  assert.deepEqual([before.findings, before.written.given.findings, before.written.given.capabilities.map((entry) => entry.quote), before.written.review, before.copy], [[JAVA], [JAVA], [PASSAGE], undefined, { subject: SUBJECT, body: BODY, linkedin: NOTE }]);
  // No request was opened and no turn was started for it, and the review is of that version now. It is
  // still a message.
  offer = await readOffer(id);
  assert.deepEqual([(await outreach.outreachReadback(domain)).requests, offer.state, offer.kind, offer.draft, offer.text, offer.subject, offer.edit.state, offer.edit.reworded, offer.edit.request, offer.edit.body], [[], 'offered', 'message', 'ada-lovelace-v2', EDITED, undefined, 'reviewed', undefined, undefined, undefined]);
  // Drawn in both places a rep may be looking. The review in the thread said the changes were being
  // checked only once they were, and then shows the final text with its controls, Discard among them.
  assert.deepEqual(hooks.map((hook) => [hook.url, hook.replace_original, hook.text, ids(hook)]), [[HOOK, true, 'Checking your changes to the LinkedIn message to Ada Lovelace…', []], [HOOK, true, 'Review: LinkedIn message to Ada Lovelace', MESSAGE_CARD]]);
  assert.deepEqual(hooks.at(-1).blocks[1].text, { type: 'plain_text', text: EDITED, emoji: false });
  assert.deepEqual(buttons(hooks.at(-1)).map((element) => element.text.text), ['Send message', 'Edit draft', 'Discard']);
  // The editor shows the same final text, and its one button is Discard: LinkedIn has no drafts to save
  // to, and sending stays on the review in the thread. What the view carries says that its button
  // discards, and names the review, this opening and the text it shows, and no word of the copy.
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([slack.of('views.update').length, update.view_id, update.view.callback_id, update.view.title.text, update.view.submit.text, update.view.close.text], [1, editor.viewId, EDIT_VIEW.save, 'Review message', 'Discard', 'Close']);
  assert.deepEqual(update.view.blocks.map((block) => block.text.text), [routeOf(domain), 'Checked. It stands as you wrote it. Send it from your review in the thread.', EDITED]);
  assert.deepEqual(update.view.blocks.at(-1).text, { type: 'plain_text', text: EDITED, emoji: false });
  assert.doesNotMatch(JSON.stringify(update.view), /"type":"input"|outreach_message|outreach_invite|Gmail|Send message|Send invite/);
  const carried = JSON.parse(update.view.private_metadata);
  assert.deepEqual([Object.keys(carried).sort(), carried.a, carried.o, carried.e, carried.c], [['a', 'c', 'e', 'o', 't'], 'discard', id, JSON.parse(editor.view.private_metadata).e, place.channelId]);
  assert.doesNotMatch(update.view.private_metadata, /compare notes|Java|Lovelace|linkedin\.com/);

  // The rep presses it. The editor closes at once, and the review in the thread says, in its own place,
  // that it was discarded and nothing was sent. They did not have to close the editor and find the review.
  const discarding = submission({ view: update.view, viewId: editor.viewId });
  const discarded = await editSubmitted(slack.call, discarding, deps);
  assert.deepEqual([discarded.response, (await readOffer(id)).state], [{ response_action: 'clear' }, 'offered']);
  assert.equal(await discarded.after(), 'closed');
  assert.deepEqual([hooks.at(-1).url, hooks.at(-1).replace_original, hooks.at(-1).text, ids(hooks.at(-1))], [HOOK, true, 'Discarded. Nothing was sent.', []]);
  offer = await readOffer(id);
  assert.deepEqual([offer.state, offer.result.detail, offer.act], ['closed', 'discarded', undefined]);
  // The same submission delivered again finds it discarded, and says so.
  assert.equal(await (await editSubmitted(slack.call, discarding, deps)).after(), 'state');
  // It stays discarded: a later press sends nothing, and the editor does not open on it.
  assert.equal(await outreachClick(slack.call, press(id, place, { actionId: OUTREACH_ACTION.message }), deps), 'state');
  assert.equal(await outreachClick(slack.call, press(id, place), deps), 'state');
  assert.deepEqual([hooks.at(-1).text, slack.of('views.open').length], ['This review was discarded. Nothing was sent.', 1]);
  // From the request to the discard, LinkedIn was read once, when the review was made, and written to never.
  assert.deepEqual([account.reads, account.calls], [[['member', 'acc_rep00001', 'ada-li-kept']], []]);
  // The version the rep wrote is still the saved one, for the next time they ask.
  assert.deepEqual(await versions(domain), ['ada-lovelace-v2', 'ada-lovelace-v1']);
});

test('an edited connection note is never reworded: nothing rewrites it on its way to the review, and a change the rep then asks the agent for is Prose’s to write, from the rep’s text', async () => {
  const review = await reviewed('li-note-kept.example', 'note', 'not_connected');
  const { id, domain, account, hooks, deps } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  assert.equal(editor.view.title.text, 'Edit note');
  const asked = WRITER.sent.length;
  const taken = await editSubmitted(slack.call, submission(editor, typed()), deps);

  // Slack has its answer and the check has not run yet. Until it has, nothing of the earlier text goes.
  let offer = await readOffer(id);
  assert.deepEqual([offer.edit.state, offer.edit.draft, offer.text, offer.draft, await versions(domain)], ['checking', undefined, NOTE, 'ada-lovelace-v1', ['ada-lovelace-v1']]);
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.invite }), deps), 'editing');
  assert.deepEqual([account.calls.length, hooks.at(-1).text, ids(hooks.at(-1))], [0, 'Checking your changes to the LinkedIn note to Ada Lovelace…', []]);

  // The check. One version is saved, and its LinkedIn text is the rep's to the letter. The email is the
  // one they were shown. No model was asked, and no request for a turn was recorded.
  await taken.after();
  const [saved] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([await versions(domain), saved.linkedin, saved.copy.linkedin, saved.email.body, saved.processing.state, saved.edited.part, WRITER.sent.length, (await outreach.outreachReadback(domain)).requests], [['ada-lovelace-v2', 'ada-lovelace-v1'], EDITED, EDITED, BODY, 'edited', 'linkedin', asked, []]);
  // The review is now of that version, still a note, with the rep's own words, and says they stand as
  // written. Neither the review nor the editor says anything was reworded.
  offer = await readOffer(id);
  assert.deepEqual([offer.state, offer.kind, offer.draft, offer.text, offer.edit.state, offer.edit.reworded, offer.edit.request], ['offered', 'note', 'ada-lovelace-v2', EDITED, 'reviewed', undefined, undefined]);
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1)), hooks.at(-1).blocks[1].text.text], ['Review: LinkedIn note to Ada Lovelace', NOTE_CARD, EDITED]);
  assert.doesNotMatch(words(hooks.at(-1)), /reworded/);
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([update.view_id, update.view.title.text, update.view.submit.text, update.view.blocks.map((block) => block.text.text).slice(1)], [editor.viewId, 'Review note', 'Discard', ['Checked. It stands as you wrote it. Send it from your review in the thread.', EDITED]]);

  // The rep then asks the agent for a shorter note. That is a new version, and Prose writes it: its
  // brief holds the rep's own text as the copy they have, and what it writes is the copy as written.
  const asProse = prose(SHORTER);
  const next = await written(domain, { revise: true, direction: 'Make the note shorter.' }, asProse);
  assert.deepEqual([next.id, next.processing, next.copy.linkedin, asProse.sent.map((entry) => entry.kind).sort()], ['ada-lovelace-v3', 'written', SHORTER, ['email', 'linkedin']]);
  assert.match(asProse.sent[0].brief, /THE TEXT THE REP HAS NOW\n[\s\S]*\nLinkedIn: Ada, your post on retiring every Java 8 service by June 30 stood out\.[^\n]* Would be glad to compare notes\./);
  const [revised, edited] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([revised.written.given.previous, revised.edited, revised.copy.linkedin, edited.linkedin], ['ada-lovelace-v2', undefined, SHORTER, EDITED]);
  // LinkedIn was read once, when the review was made, and written to never.
  assert.deepEqual([account.reads.length, account.calls.length], [1, 0]);

  // Discard on the review in the thread is as it was: one press, and nothing sent.
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.discard }), deps), 'closed');
  assert.deepEqual([hooks.at(-1).text, (await readOffer(id)).state, account.calls.length], ['Discarded. Nothing was sent.', 'closed', 0]);
  // The editor's own Discard, pressed after that, finds the review discarded and changes nothing.
  assert.equal(await (await editSubmitted(slack.call, submission({ view: update.view, viewId: editor.viewId }), deps)).after(), 'state');
  assert.deepEqual([hooks.at(-1).text, (await readOffer(id)).state, account.calls.length], ['This review was discarded. Nothing was sent.', 'closed', 0]);
});

test('a note that cannot go is edited, reviewed and discarded all the same, and stays a note', async () => {
  // The rep asked for a connection note to someone they are already connected with.
  const review = await reviewed('li-stopped.example', 'note', 'connected');
  const { id, domain, place, account, hooks, deps } = review;
  assert.deepEqual(ids(review.card), NO_SEND);
  const slack = slackRecorder();
  const editor = await open(slack, review);
  await (await editSubmitted(slack.call, submission(editor, typed()), deps)).after();

  // The final text is in the review, which still offers no way to send and still says why.
  const offer = await readOffer(id);
  assert.deepEqual([offer.kind, offer.relation, offer.draft, offer.text, offer.edit.state], ['note', 'connected', 'ada-lovelace-v2', EDITED, 'reviewed']);
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1)), hooks.at(-1).blocks[1].text.text], ['Review: LinkedIn note to Ada Lovelace', NO_SEND, EDITED]);
  assert.match(hooks.at(-1).blocks[0].text.text, /\nYou are already connected with them, so an invitation cannot go\.$/);
  // The editor says the same under the final text, and its button is Discard, as for any note.
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([update.view.title.text, update.view.submit.text, JSON.parse(update.view.private_metadata).a, update.view.blocks.map((block) => block.text.text).slice(1)], ['Review note', 'Discard', 'discard', ['Checked. It stands as you wrote it. You are already connected with them, so an invitation cannot go.', EDITED]]);
  // It does not go as a message instead. A press that asks for that is refused and changes nothing, so
  // the review still stands for its Discard.
  assert.equal(await outreachClick(slack.call, press(id, place, { actionId: OUTREACH_ACTION.message }), deps), 'closed');
  assert.equal((await readOffer(id)).state, 'offered');
  // Discarded from the editor, under the text it shows.
  const discarded = await editSubmitted(slack.call, submission({ view: update.view, viewId: editor.viewId }), deps);
  assert.deepEqual(discarded.response, { response_action: 'clear' });
  assert.equal(await discarded.after(), 'closed');
  assert.deepEqual([hooks.at(-1).text, (await readOffer(id)).state, (await readOffer(id)).result.detail, account.calls.length, await versions(domain)], ['Discarded. Nothing was sent.', 'closed', 'discarded', 0, ['ada-lovelace-v2', 'ada-lovelace-v1']]);
});

test('the editor’s Discard is held to the review’s own rep, to the text and version its view showed, and to a LinkedIn note or message: it is never a send or a save', async () => {
  const review = await reviewed('li-discard.example', 'message', 'connected');
  const { id, domain, place, account, hooks, deps } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // Nothing changed in the editor: the text as it was reviewed, with the same one button.
  const same = await editSubmitted(slack.call, submission(editor, typed(NOTE + '  \n')), deps);
  const final = same.response.view;
  assert.deepEqual([same.response.response_action, same.after, final.callback_id, final.title.text, final.submit.text, JSON.parse(final.private_metadata).a, WRITER.sent.length, await versions(domain)], ['update', undefined, EDIT_VIEW.save, 'Review message', 'Discard', 'discard', asked, ['ada-lovelace-v1']]);
  assert.deepEqual(final.blocks.map((block) => block.text.text), [routeOf(domain), 'Nothing was changed. This is the text as it was reviewed. Send it from your review in the thread.', NOTE]);
  const untouched = async () => assert.deepEqual([(await readOffer(id)).state, (await readOffer(id)).text, (await readOffer(id)).draft, account.calls.length], ['offered', NOTE, 'ada-lovelace-v1', 0]);

  // Someone else, with the view's own contents: they are told it is not theirs, privately, and it stands.
  const theirs = await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }, {}, { userId: 'U0OTHER001' }), deps);
  assert.equal(await theirs.after(), 'not_yours');
  assert.deepEqual([slack.last().operation, slack.last().user], ['chat.postEphemeral', 'U0OTHER001']);
  // No workspace, or what the view carried changed into nothing readable: the editor closes, and nothing is done.
  for (const over of [{ teamId: undefined }, { metadata: '' }, { metadata: 'not json' }]) assert.deepEqual(await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }, {}, over), deps), { response: null });
  // In a conversation this server does not answer in, read from the review's own record.
  process.env.SLACK_ALLOWED_CHANNELS = 'C0SOMEWHERE';
  try {
    assert.deepEqual(await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }), deps), { response: null });
  } finally {
    delete process.env.SLACK_ALLOWED_CHANNELS;
  }
  await untouched();

  // What the button does is what its own view carried, and nothing a submission can be turned into. With
  // the discard taken out, or anything else put in its place, it is read as the save of an email, which a
  // LinkedIn review never takes: nothing is done, and nothing is sent or saved.
  const carried = JSON.parse(final.private_metadata);
  for (const a of [undefined, 'send', 'invite', 'message', 'save', true]) assert.deepEqual(await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }, {}, { metadata: JSON.stringify({ ...carried, a }) }), deps), { response: null }, String(a));
  // And a discard is taken only for a LinkedIn note or message. One that names an email's review, or an
  // invitation with no note, does nothing: each has its own Discard, on its review.
  const mailbox = async () => ({ ok: true, address: 'rep@cognition.example', client: { latestThread: async () => null, signature: async () => '' } });
  const email = await prepareOffer({ domain, channel: 'email', person: 'ada-lovelace' }, REP, place, { settings: settings(), mailbox });
  const connect = await prepareOffer({ domain, channel: 'linkedin', kind: 'connect', person: 'ada-lovelace' }, REP, place, { settings: settings(), seat: linkedin('not_connected').seatOf });
  for (const other of [email, connect]) {
    assert.equal(other.ok, true, other.note);
    assert.deepEqual(await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }, {}, { metadata: JSON.stringify({ ...carried, o: other.offer.id }) }), deps), { response: null });
    assert.equal((await readOffer(other.offer.id)).state, 'offered');
  }
  await untouched();
  assert.equal(hooks.length, 0);

  // The rep opens the editor again from the review and changes the text. The first view's Discard is of a
  // text the review no longer shows, so it discards nothing, and the review is drawn as it stands.
  const second = await open(slack, review);
  const stale = await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }), deps);
  assert.deepEqual(stale.response, { response_action: 'clear' });
  await stale.after();
  assert.deepEqual([(await readOffer(id)).state, /The draft changed after that editor was opened, so nothing was discarded from it\./.test(words(hooks.at(-1))), ids(hooks.at(-1))], ['offered', true, MESSAGE_CARD]);
  await (await editSubmitted(slack.call, submission(second, typed()), deps)).after();
  const moved = await readOffer(id);
  assert.deepEqual([moved.state, moved.draft, moved.text], ['offered', 'ada-lovelace-v2', EDITED]);
  const late = await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }), deps);
  await late.after();
  assert.deepEqual([(await readOffer(id)).state, hooks.at(-1).blocks.at(-2).text.text], ['offered', EDITED]);
  // The view of the text the review does show discards it.
  const current = slack.of('views.update').at(-1).view;
  assert.deepEqual([current.submit.text, current.blocks.at(-1).text.text], ['Discard', EDITED]);
  assert.equal(await (await editSubmitted(slack.call, submission({ view: current, viewId: second.viewId }), deps)).after(), 'closed');
  assert.deepEqual([(await readOffer(id)).state, (await readOffer(id)).result.detail, hooks.at(-1).text, account.calls.length], ['closed', 'discarded', 'Discarded. Nothing was sent.', 0]);

  // In code, the one press the editor's Discard can become is a discard, read from its own function.
  const source = readFileSync(join(agentDir, '..', 'lib', 'slack-outreach.ts'), 'utf8');
  const discarder = source.slice(source.indexOf('async function discardSubmitted('), source.indexOf("// The checked text's one button: save it to the rep's own Gmail drafts."));
  assert.ok(discarder.length > 200 && discarder.startsWith('async function discardSubmitted('), 'the discard is read from its own function');
  assert.match(discarder, /\n    actionId: OUTREACH_ACTION\.discard,\n/);
  assert.doesNotMatch(discarder, /OUTREACH_ACTION\.(send|save|invite|message|comment|fresh|edit)|mailbox|seat\b|prepareOffer/);
  assert.match(source, /if \(submission\.callbackId === EDIT_VIEW\.save\) return meta\.a === 'discard' \? discardSubmitted\(slack, submission, meta, \{ \.\.\.deps, allowed \}\) : saveSubmitted\(slack, submission, meta, \{ \.\.\.deps, allowed \}\);/);
});

test('what the agents are told: a note or a message is the one the rep asked for, and is handed over as its review', () => {
  const read = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  const tool = read('tools', 'review_outreach.ts');
  assert.match(tool, /\n    kind: z\.enum\(\['note', 'message', 'connect', 'comment'\]\)\.optional\(\)\.describe\(/);
  assert.match(tool, /With kind “note” \(the default\): the latest saved LinkedIn copy as a connection note, which goes as an invitation with that note and as nothing else\. With kind “message”: the latest saved LinkedIn copy as a message, which goes to someone the rep is connected with and as nothing else\./);
  assert.match(tool, /Never choose it from whether they are connected, and never change it for them: the review is shown either way/);
  assert.match(tool, /to hand the rep a LinkedIn note or message they asked for that `outreach` has just returned/);
  const channel = read('channels', 'slack.ts');
  assert.match(channel, /call review_outreach for \$\{domain\} with channel linkedin, kind note for a connection note or kind message for a message, the key of the person it is to, and the same version id as draft/);
  assert.match(channel, /Never choose it from whether they are connected and never change it for them/);
  assert.doesNotMatch(channel, /A LinkedIn note, message or comment asked for by itself has no such handoff/);
  const guide = read('instructions.md');
  assert.match(guide, /\*\*A note or a message\.\*\* On LinkedIn the saved copy goes one of two ways, and the rep says which\./);
  assert.match(guide, /\*\*Handing over a LinkedIn note or message\.\*\* It is the same handoff\./);
  assert.match(guide, /Showing it sends nothing and writes nothing to LinkedIn, and neither does editing or discarding it\./);
  // A rep's own edit of either part is not the agents' to touch: each is told it is saved as the rep wrote it.
  assert.match(read('subagents', 'outreach', 'instructions.md'), /A rep can change the email themselves, in the review Slack shows them, and the LinkedIn text of a note or a message in the same way\. One edit changes one of the two, and the other part of the version is the copy they were shown\. That text is the rep’s own words\. The server holds it to its checks and saves it as the next version exactly as the rep wrote it, with no call to you and none to Prose\./);
  assert.match(guide, /The review of a LinkedIn note or message has the same control/);
  // Nothing on the way from the editor to the saved version names Prose, a model or a turn.
  const editing = readFileSync(join(agentDir, '..', 'lib', 'outreach-edit.ts'), 'utf8');
  assert.doesNotMatch(editing, /from '\.\/(?:prose|prose-brief|outreach-tools)\.ts'|openRequest|closeRequests|proseWrite|writeDraft\(/);
  assert.match(editing, /revised = await saveRevision\(offer\.domain, \{ draft: offer\.draft, \.\.\.\(edit\.own \? \{ own: edit\.own \} : \{\}\), part \}, /);
  // In code a press does what its review is of: a note is an invitation, a message is a message.
  const delivery = readFileSync(join(agentDir, '..', 'lib', 'outreach-delivery.ts'), 'utf8');
  assert.match(delivery, /const allowed: Act\[\] = offer\.channel === 'email' \? \['send', 'save'\] : kind === 'comment' \? \['comment'\] : kind === 'message' \? \['message'\] : \['invite'\];/);
  // And a save from the editor is only ever of an email, to Gmail drafts. A LinkedIn review takes none.
  const source = readFileSync(join(agentDir, '..', 'lib', 'slack-outreach.ts'), 'utf8');
  const saver = source.slice(source.indexOf('async function saveSubmitted('), source.indexOf("// ---------------------------------------------------------------- From the agent's turn"));
  assert.match(saver, /if \(!offer \|\| offer\.channel !== 'email' \|\| !deps\.allowed\(offer\.place\.channelId\)\) return \{ response: null \};/);
});
