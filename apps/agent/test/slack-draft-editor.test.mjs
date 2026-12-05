// A rep's own edit of an email, in the editor Slack opens from their review, against stand-ins: the store
// is a temporary folder, Gmail is an object that notes what it was asked to write, Prose is a function
// that writes the draft a review starts from and notes every request it is sent, and Slack is a recorder.
// Nothing here reaches Slack, a provider or a model, and nothing is sent to anyone.
//
// What is held: the editor opens on the saved email for the review's own rep, with one read and no
// provider; what they type is the rep's own words, held to the server's checks and saved as the next
// version exactly as typed, with Prose asked nothing and no turn started, before the review shows it; a
// text that is not taken is kept with the reason; the editor's one button saves to the rep's Gmail drafts
// and sends nothing; a submission is held to the review's own record, whoever sends it and however
// often; and the route reads a signed submission of the editor's own views and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
const appsDir = fileURLToPath(new URL('../../', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS', 'SLACK_SIGNING_SECRET', 'GMAIL_CONNECTOR', 'GMAIL_SEND_ENABLED', 'LINKEDIN_SEND_ENABLED', 'LINKEDIN_ACCOUNTS', 'UNIPILE_API_KEY', 'OUTREACH_SENDER_DOMAINS', 'OUTREACH_SANDBOX_EMAIL', 'OUTREACH_SANDBOX_LINKEDIN', 'PROSE_API_KEY']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'slack-draft-editor-test-')), 'accounts') });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const { knowledgeFrom } = await import('../lib/outreach-tools.ts');
const { EDIT_CHECK_MS, actOnOffer, changeOffer, editAsRead, prepareOffer, readOffer } = await import('../lib/outreach-delivery.ts');
const { checkEdit, finishEdit } = await import('../lib/outreach-edit.ts');
const { EDIT_VIEW, EDIT_VIEWS, FIELD, OUTREACH_ACTION, editSubmitted, outreachClick, reviewCard, reviewFromTurn } = await import('../lib/slack-outreach.ts');
const { ownViewSubmission, signedBySlack, viewSubmissionIn } = await import('../lib/slack-view.ts');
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
async function researched(domain) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@' + domain }, linkedinUrl: 'https://www.linkedin.com/in/ada-' + domain.split('.')[0] }),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform', { email: { status: 'found', value: 'grace@' + domain } }),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [structuredClone(finding)], tools: [], orgs: [] };
  });
  await research.settleRun(domain, 'completed');
}
const OPENING = 'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.';
const PROOF = 'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.';
const BODY = [OPENING, PROOF, 'Worth 20 minutes to see whether the last libraries fit the same pattern?'].join('\n\n');
// What the rep types in its place: their own ask, with every figure still one the draft's sources state.
const EDITED = [OPENING, PROOF, 'Open to 20 minutes next week to see whether the last libraries fit the same pattern?'].join('\n\n');
const NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster. Would value connecting.';
const SUBJECT = 'Java 8 retirement by June 30';
// The passage of Cognition's knowledge the draft's one claim about Cognition rests on, as the skill states it.
const PASSAGE = 'Itaú: 6x faster .NET→Java (59 services)';
// Prose, replaced: it writes the email and the LinkedIn text it is asked for, and notes every request it
// was sent. `body` is the email it writes. What a rep types in the editor is never one of those requests.
function prose(body = BODY) {
  const sent = [];
  const http = async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const kind = /LinkedIn/.test(told) ? 'linkedin' : 'email';
    sent.push({ kind, brief });
    return Response.json({ choices: [{ message: { content: kind === 'email' ? SUBJECT + '\n\n' + body : NOTE } }] });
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

// ---------------------------------------------------------------- Stand-in providers
const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
const MAILBOX = 'rep@cognition.example';
const settings = (over = {}) => ({ gmailConnector: 'accounts.google.com/test', senderDomains: [], sendEmail: true, sendLinkedin: true, linkedin: new Map(), sandbox: {}, ...over });
function gmail({ thread = null } = {}) {
  const calls = [];
  const asked = [];
  const box = { connected: true };
  const client = {
    latestThread: async (to) => (calls.push(['latestThread', to]), thread),
    signature: async () => '',
    send: async (mime, threadId) => (calls.push(['send', mime, threadId]), { ok: true, id: 'gmail-sent' }),
    saveDraft: async (mime, threadId) => (calls.push(['saveDraft', mime, threadId]), { ok: true, id: 'gmail-draft' }),
  };
  return { box, calls, asked, saved: () => calls.filter(([name]) => name === 'saveDraft'), sent: () => calls.filter(([name]) => name === 'send'), mailbox: async (actor, options) => (asked.push([actor, options]), box.connected ? { ok: true, address: MAILBOX, client } : { ok: false, reason: 'not_connected' }) };
}
// The text a message carries, as a mailbox would show it.
const textOf = (mime) => Buffer.from(mime.split('Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8');

// ---------------------------------------------------------------- Slack
// Slack, as a recorder. `views.open` answers with the id of the view it opened, as Slack does.
let views = 0;
function slackRecorder(refuse) {
  const calls = [];
  const viewIds = [];
  let posts = 0;
  const call = async (operation, body) => {
    calls.push({ operation, ...structuredClone(body) });
    if (operation === 'views.open') {
      if (refuse) return { ok: false, error: refuse };
      viewIds.push('V0EDITOR' + String(++views).padStart(3, '0'));
      return { ok: true, view: { id: viewIds.at(-1) } };
    }
    return { ok: true, ts: `1765251900.${String(++posts).padStart(6, '0')}` };
  };
  return { call, calls, viewIds, last: () => calls.at(-1), of: (operation) => calls.filter((entry) => entry.operation === operation) };
}
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const ids = (message) => buttons(message).map((element) => element.action_id);
const words = (message) => JSON.stringify(message.blocks);
const turn = (place, userId = REP.userId) => ({ authenticator: 'slack-webhook', attributes: { channel_id: place.channelId, thread_ts: place.threadTs, team_id: REP.teamId, user_id: userId } });
let threads = 0;
async function accountThread(domain, channelId = 'C0PILOT001') {
  const place = { channelId, threadTs: `1765251000.${String(++threads).padStart(6, '0')}` };
  const opened = await openAccount(slackRecorder().call, { ...place, teamId: REP.teamId, mentionTs: place.threadTs, userId: REP.userId }, domain);
  assert.equal(opened.posted, true);
  return place;
}
const HOOK = 'https://hooks.slack.com/actions/T0EXAMPLE/1/abc';
// One rep's review of an account's draft, with everything a test asks of it. `deps` is what the channel
// would hand the editor: the settings, the rep's mailbox, and where a review's message is redrawn
// (`hooks`). It holds no way to Prose and no way to start a turn: the editor is handed neither.
async function reviewed(domain, { mail = gmail() } = {}) {
  await drafted(domain);
  const place = await accountThread(domain);
  const hooks = [];
  const deps = {
    settings: settings(),
    mailbox: mail.mailbox,
    http: async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok')),
  };
  const posted = slackRecorder();
  assert.equal((await reviewFromTurn(posted.call, turn(place), { domain, channel: 'email' }, deps)).posted, true);
  return { domain, place, mail, hooks, deps, id: buttons(posted.calls[0])[0].value };
}
let triggers = 0;
const press = (id, place, over = {}) => ({ actionId: OUTREACH_ACTION.edit, value: id, userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, threadTs: place.threadTs, triggerId: 'trigger-' + ++triggers, responseUrl: HOOK, ...over });
// Presses Edit draft and returns the editor Slack was asked to open.
async function open(slack, review, over = {}) {
  assert.equal(await outreachClick(slack.call, press(review.id, review.place, over), review.deps), 'opened');
  return { view: slack.of('views.open').at(-1).view, viewId: slack.viewIds.at(-1) };
}
// A submission of a view, as the route reads one from Slack's signed request (lib/slack-view.ts).
const submission = (editor, values = {}, over = {}) => ({ callbackId: editor.view.callback_id, viewId: editor.viewId, userId: REP.userId, teamId: REP.teamId, triggerId: 'submit-' + ++triggers, metadata: editor.view.private_metadata, values, ...over });
const typed = (body = EDITED, subject = SUBJECT) => ({ [FIELD.subject]: subject, [FIELD.body]: body });

test('the editor opens on the saved email for the review’s own rep, with one read and nothing asked of a provider', async () => {
  const review = await reviewed('editor-open.example');
  const { id, place, mail, hooks, deps } = review;
  const [asked, mailCalls, proseAsks] = [mail.asked.length, mail.calls.length, WRITER.sent.length];

  const slack = slackRecorder();
  const { view, viewId } = await open(slack, review);
  // One call to Slack, with the press's own trigger: the editor, and nothing before it.
  assert.deepEqual(slack.calls.map((call) => [call.operation, call.trigger_id]), [['views.open', 'trigger-' + triggers]]);
  assert.deepEqual([view.type, view.callback_id, view.title.text, view.submit.text, view.close.text], ['modal', EDIT_VIEW.edit, 'Edit email', 'Review changes', 'Cancel']);
  // Who it goes to and from stays fixed and in view. The subject and the text are the two fields, on the saved copy.
  assert.deepEqual(view.blocks.map((block) => block.type), ['section', 'input', 'input']);
  assert.equal(view.blocks[0].text.text, `*To*  Ada Lovelace  ·  ada@editor-open.example\n*From*  ${MAILBOX}`);
  assert.deepEqual(view.blocks.slice(1).map((block) => [block.block_id, block.label.text, block.element.type, block.element.initial_value]), [['subject', 'Subject', 'plain_text_input', SUBJECT], ['body', 'Email', 'plain_text_input', BODY]]);
  assert.equal(view.blocks[2].element.multiline, true);
  // What it carries back names the review and this opening, the conversation for the ingress, and a mark
  // of the text shown. No person, address or word of the copy.
  const meta = JSON.parse(view.private_metadata);
  assert.deepEqual([Object.keys(meta).sort(), meta.o, meta.c, /^[a-f0-9]{16}$/.test(meta.e), /^[a-f0-9]{16}$/.test(meta.t)], [['c', 'e', 'o', 't'], id, place.channelId, true, true]);
  assert.doesNotMatch(view.private_metadata, /Lovelace|Java|@|U0REP|example/);
  // No provider and no model was asked, nothing was redrawn, and no version was saved.
  assert.deepEqual([mail.asked.length, mail.calls.length, WRITER.sent.length, hooks.length, await versions(review.domain)], [asked, mailCalls, proseAsks, 0, ['ada-lovelace-v1']]);
  // The review's record now knows which editor is the current one and where its own message is.
  const offer = await readOffer(id);
  assert.deepEqual([offer.state, offer.text, offer.draft, offer.edit.id, offer.edit.state, offer.edit.view, offer.edit.hook], ['offered', BODY, 'ada-lovelace-v1', meta.e, 'open', viewId, HOOK]);

  // Someone else's press opens nothing: they are told, privately.
  const other = slackRecorder();
  assert.equal(await outreachClick(other.call, press(id, place, { userId: 'U0OTHER001' }), deps), 'not_yours');
  assert.deepEqual(other.calls.map((call) => [call.operation, call.user]), [['chat.postEphemeral', 'U0OTHER001']]);
  assert.equal(await outreachClick(other.call, press(id, place, { teamId: 'T0ELSEWHERE' }), deps), 'not_yours');
  // A press from another conversation, one Slack sent without its trigger, and one that names no review.
  assert.equal(await outreachClick(other.call, press(id, { ...place, channelId: 'C0ELSEWHERE' }), deps), 'closed');
  assert.equal(await outreachClick(other.call, press(id, place, { triggerId: undefined }), deps), 'ignored');
  assert.equal(await outreachClick(other.call, press('f'.repeat(24), place), deps), 'closed');
  assert.equal(other.of('views.open').length, 0);
  // Slack's three seconds ran out before the editor opened: the rep is told to press again, and nothing changed.
  const late = slackRecorder('expired_trigger_id');
  assert.equal(await outreachClick(late.call, press(id, place), deps), 'ignored');
  assert.deepEqual([late.last().operation, late.last().user, /Slack closed that press before the editor could open\. Press Edit draft again\./.test(words(late.last()))], ['chat.postEphemeral', REP.userId, true]);
  assert.equal((await readOffer(id)).edit.id, meta.e);

  // A reply keeps its conversation's subject, so its text is the one field, and the conversation is in view.
  const replying = await reviewed('editor-reply.example', { mail: gmail({ thread: { id: 't1', subject: 'Platform plans', messageId: '<m1@x.example>', at: '2026-12-03T10:00:00.000Z' } }) });
  const reply = await open(slackRecorder(), replying);
  assert.deepEqual([reply.view.title.text, reply.view.blocks.map((block) => block.block_id ?? block.type), reply.view.blocks.at(-1).label.text], ['Edit reply', ['section', 'body'], 'Reply']);
  assert.match(reply.view.blocks[0].text.text, /\n\*In\*  “Platform plans”$/);

  // An invitation with no note has no words, so its review cannot be edited from, whoever presses. A
  // LinkedIn note and a LinkedIn message have the editor too (test/slack-linkedin-editor.test.mjs).
  const linkedin = await prepareOffer({ domain: review.domain, channel: 'linkedin', kind: 'connect', person: 'ada-lovelace' }, REP, place, { settings: settings(), seat: async () => ({ ok: true, accountId: 'acc_rep00001', name: 'Rep Example', client: { member: async () => ({ relation: 'not_connected' }) } }) });
  assert.equal(linkedin.ok, true, linkedin.note);
  assert.equal(await outreachClick(other.call, press(linkedin.offer.id, place), deps), 'closed');
  assert.equal(other.of('views.open').length, 0);
});

test('a text with something wrong on its face stays in the editor with the reason under its field, and is kept', async () => {
  const review = await reviewed('editor-refused.example');
  const { id, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const first = await open(slack, review);

  // A subject over the length the messaging guide sets, and an address in the text, which no draft is
  // saved with. Each is said under its own field, and Slack keeps the editor open.
  const long = 'Java 8 retirement by June 30 for the platform team';
  const withAddress = EDITED + '\n\nReach me at rep@cognition.example.';
  const refused = await editSubmitted(slack.call, submission(first, typed(withAddress, long)), deps);
  assert.deepEqual(refused.response, { response_action: 'errors', errors: { subject: 'The subject is 10 words. The limit here is 6.', body: 'The email holds an email address, and no draft is saved with that in it. Take it out.' } });
  assert.equal(refused.after, undefined);
  // Nothing was saved, redrawn or written, and the review's own text can still go.
  assert.deepEqual([await versions(review.domain), hooks.length, mail.saved().length], [['ada-lovelace-v1'], 0, 0]);
  let offer = await readOffer(id);
  assert.deepEqual([offer.text, offer.draft, offer.edit.state, offer.edit.subject, offer.edit.body, offer.edit.why], [BODY, 'ada-lovelace-v1', 'problem', long, withAddress, 'The subject is 10 words. The limit here is 6.']);
  // No message goes out with an em dash, the subject included. In the editor that is said under the
  // field that holds one, for the rep to write what the sentence needs. Nothing is replaced for them:
  // what they typed is kept exactly as typed, and nothing is saved or passed on.
  const dashedBody = EDITED.replace(', with 214', ' — with 214');
  const dashedSubject = 'Java 8 — by June 30';
  const noDash = 'uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';
  const dashed = await editSubmitted(slack.call, submission(first, typed(dashedBody, dashedSubject)), deps);
  assert.deepEqual([dashed.response, dashed.after], [{ response_action: 'errors', errors: { subject: 'The subject ' + noDash, body: 'The email ' + noDash } }, undefined]);
  offer = await readOffer(id);
  assert.deepEqual([offer.edit.state, offer.edit.subject, offer.edit.body, offer.text, offer.subject, await versions(review.domain), hooks.length], ['problem', dashedSubject, dashedBody, BODY, SUBJECT, ['ada-lovelace-v1'], 0]);
  // In one field only, the other is not blamed.
  assert.deepEqual((await editSubmitted(slack.call, submission(first, typed(dashedBody)), deps)).response.errors, { body: 'The email ' + noDash });
  assert.deepEqual((await editSubmitted(slack.call, submission(first, typed(EDITED, dashedSubject)), deps)).response.errors, { subject: 'The subject ' + noDash });
  // The other things said at once: no text, too many words, and a placeholder left in.
  for (const [values, field, said] of [
    [typed('   '), 'body', 'The email has no text.'],
    [typed(Array.from({ length: 121 }, () => 'word').join(' ')), 'body', 'The email is 121 words. The limit here is 120.'],
    [typed(EDITED + ' {first name}'), 'body', 'A placeholder is still in the text. Fill it in or take it out.'],
    [typed(EDITED, ''), 'subject', 'Give the email a subject.'],
  ]) assert.deepEqual((await editSubmitted(slack.call, submission(first, values), deps)).response, { response_action: 'errors', errors: { [field]: said } });

  // The rep closes the editor and opens it again: it opens on what they typed, with why it was not taken.
  const again = await open(slack, review);
  assert.deepEqual(again.view.blocks.map((block) => block.block_id ?? block.type), ['section', 'section', 'subject', 'body']);
  assert.equal(again.view.blocks[1].text.text, ':warning: Give the email a subject.');
  // A field they left empty opens on the review's own, since an email needs one.
  assert.deepEqual([again.view.blocks[2].element.initial_value, again.view.blocks[3].element.initial_value], [SUBJECT, EDITED]);
  // The editor opened first is no longer the one in use. Its text stays in front of the rep.
  const stale = await editSubmitted(slack.call, submission(first, typed()), deps);
  assert.deepEqual([stale.response.response_action, /A newer editor was opened for this draft/.test(stale.response.errors.body), stale.after], ['errors', true, undefined]);
  offer = await readOffer(id);
  assert.deepEqual([offer.text, offer.edit.state, await versions(review.domain)], [BODY, 'problem', ['ada-lovelace-v1']]);
});

test('a text that changes nothing is not checked again, and the editor’s one button saves to Gmail drafts and sends nothing', async () => {
  const review = await reviewed('editor-unchanged.example');
  const { id, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // Spacing a version would not hold is no change.
  const same = await editSubmitted(slack.call, submission(editor, typed(BODY + '  \n', ' ' + SUBJECT)), deps);
  assert.deepEqual([same.response.response_action, same.after, WRITER.sent.length, await versions(review.domain)], ['update', undefined, asked, ['ada-lovelace-v1']]);
  const final = same.response.view;
  // The text as it was reviewed, and the one thing this view does.
  assert.deepEqual([final.callback_id, final.title.text, final.submit.text, final.close.text], [EDIT_VIEW.save, 'Review email', 'Save to Gmail drafts', 'Close']);
  assert.deepEqual(final.blocks.map((block) => block.text.text), [`*To*  Ada Lovelace  ·  ada@editor-unchanged.example\n*From*  ${MAILBOX}`, 'Nothing was changed. This is the text as it was reviewed.', '*Subject*  ' + SUBJECT, BODY]);
  assert.deepEqual(final.blocks.at(-1).text, { type: 'plain_text', text: BODY, emoji: false });
  assert.doesNotMatch(JSON.stringify(final), /"type":"input"|outreach_send|Send/);

  // The rep presses it. The editor closes at once, and the save runs after Slack has its answer.
  const saving = submission({ view: final, viewId: editor.viewId });
  const saved = await editSubmitted(slack.call, saving, deps);
  assert.deepEqual([saved.response, mail.saved().length], [{ response_action: 'clear' }, 0]);
  assert.equal(await saved.after(), 'done');
  // One draft in the rep's own mailbox, with the reviewed text, to the record's address. Nothing was sent.
  assert.deepEqual([mail.saved().length, mail.sent().length, textOf(mail.saved()[0][1])], [1, 0, BODY]);
  assert.match(mail.saved()[0][1], new RegExp(`^From: ${MAILBOX}\\r\\nTo: ada@editor-unchanged\\.example\\r\\nSubject: ${SUBJECT}\\r\\n`));
  assert.deepEqual(mail.asked.at(-1), [REP, { fresh: true }]);
  // The review in the thread is where the outcome is said: saving, with nothing left to press, then saved.
  assert.deepEqual(hooks.map((hook) => [hook.url, hook.replace_original, hook.text, ids(hook)]), [[HOOK, true, 'Saving the draft…', []], [HOOK, true, 'Saved to your Gmail drafts, to Ada Lovelace. Nothing was sent.', ['outreach_link']]]);
  assert.equal((await readOffer(id)).state, 'saved');
  // The same submission delivered again saves nothing more and says nothing. A later one finds it saved.
  assert.equal(await (await editSubmitted(slack.call, saving, deps)).after(), 'repeat');
  assert.equal(await (await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }), deps)).after(), 'state');
  assert.deepEqual([mail.saved().length, mail.sent().length, hooks.at(-1).text], [1, 0, 'Saved to your Gmail drafts, to Ada Lovelace. Nothing was sent.']);
  // The only thing the editor can ask of a review is a save: its press is never a send.
  const source = readFileSync(join(agentDir, '..', 'lib', 'slack-outreach.ts'), 'utf8');
  const saver = source.slice(source.indexOf('async function saveSubmitted('), source.indexOf("// ---------------------------------------------------------------- From the agent's turn"));
  assert.ok(saver.length > 200, 'the save is read from its own function');
  assert.match(saver, /\n    actionId: OUTREACH_ACTION\.save,\n/);
  assert.doesNotMatch(saver, /OUTREACH_ACTION\.(send|invite|message|comment)|'send'/);
});

test('an edit is saved as the next version exactly as the rep wrote it, with Prose asked nothing and no turn started, and the review then shows it', async () => {
  const review = await reviewed('editor-kept.example');
  const { id, domain, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // Slack is answered from the record alone: the editor says the changes are being checked, and has
  // nothing to submit. Nothing has been saved yet.
  const taken = await editSubmitted(slack.call, submission(editor, typed()), deps);
  assert.deepEqual([taken.response.response_action, taken.response.view.callback_id, 'submit' in taken.response.view, WRITER.sent.length, await versions(domain)], ['update', EDIT_VIEW.edit, false, asked, ['ada-lovelace-v1']]);
  assert.match(taken.response.view.blocks[1].text.text, /^Checking your changes\./);
  let offer = await readOffer(id);
  assert.deepEqual([offer.edit.state, offer.edit.body, offer.text, offer.draft], ['checking', EDITED, BODY, 'ada-lovelace-v1']);
  // While it is checked, the text the review showed is not what would go, and no press writes it.
  assert.equal((await actOnOffer(id, { act: 'save', userId: REP.userId, teamId: REP.teamId, channelId: review.place.channelId, click: 'early-press' }, deps)).kind, 'editing');
  assert.equal(mail.saved().length, 0);

  // The check, after the answer. The text is the rep's own, so Prose is asked nothing about it: the
  // stand-in that wrote the draft was sent no request since, and the editor was handed no other way to it.
  await taken.after();
  assert.equal(WRITER.sent.length, asked);
  assert.deepEqual(Object.keys(deps).sort(), ['http', 'mailbox', 'settings']);
  // The edit is the next version, word for word. Only the email's words are the rep's: who it is to,
  // what it cites and the LinkedIn copy are the version they edited from. It is recorded as the rep's
  // own edit of that version, and nothing on it says Prose wrote or reworded it. The version it was made
  // from is still Prose's, with the receipt of the finding and the passage its brief held.
  const [latest, before] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([latest.id, latest.version, latest.email, latest.linkedin, latest.findings, latest.proof, latest.to, latest.processing.state, latest.copy], ['ada-lovelace-v2', 2, { subject: SUBJECT, body: EDITED }, NOTE, [JAVA], undefined, before.to, 'edited', { subject: SUBJECT, body: EDITED, linkedin: NOTE }]);
  assert.deepEqual([latest.edited.from, latest.written, latest.polish, before.written.by, before.processing.state], ['ada-lovelace-v1', undefined, undefined, 'Prose', 'written']);
  assert.deepEqual([before.findings, before.written.given.findings, before.written.given.capabilities.map((entry) => entry.quote), before.written.review, before.copy], [[JAVA], [JAVA], [PASSAGE], undefined, { subject: SUBJECT, body: BODY, linkedin: NOTE }]);
  // No request was opened and no turn was started for it, and the review is of that version now.
  offer = await readOffer(id);
  assert.deepEqual([(await outreach.outreachReadback(domain)).requests, offer.state, offer.draft, offer.text, offer.subject, offer.edit.state, offer.edit.reworded, offer.edit.request, offer.edit.body], [[], 'offered', 'ada-lovelace-v2', EDITED, SUBJECT, 'reviewed', undefined, undefined, undefined]);
  // Drawn in both places a rep may be looking. The review in the thread said the changes were being
  // checked only once they were, and then shows the checked text with its controls.
  assert.deepEqual(hooks.map((hook) => [hook.text, ids(hook)]), [['Checking your changes to the email to Ada Lovelace…', []], ['Review: email to Ada Lovelace', ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']]]);
  assert.deepEqual(hooks.at(-1).blocks[2].text, { type: 'plain_text', text: EDITED, emoji: false });
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([slack.of('views.update').length, update.view_id, update.view.callback_id, update.view.submit.text, update.view.blocks.map((block) => block.text.text).slice(1)], [1, editor.viewId, EDIT_VIEW.save, 'Save to Gmail drafts', ['Checked. It stands as you wrote it.', '*Subject*  ' + SUBJECT, EDITED]]);

  // Saved from the editor: the rep's own words, as checked, in their Gmail drafts. Nothing was sent.
  const saved = await editSubmitted(slack.call, submission({ view: update.view, viewId: editor.viewId }), deps);
  assert.equal(await saved.after(), 'done');
  assert.deepEqual([mail.saved().length, mail.sent().length, textOf(mail.saved()[0][1])], [1, 0, EDITED]);
  assert.equal(hooks.at(-1).text, 'Saved to your Gmail drafts, to Ada Lovelace. Nothing was sent.');

  // A reply: the version keeps the draft's own subject, and the review keeps its conversation's.
  const replying = await reviewed('editor-kept-reply.example', { mail: gmail({ thread: { id: 't1', subject: 'Platform plans', messageId: '<m1@x.example>', at: '2026-12-03T10:00:00.000Z' } }) });
  const replySlack = slackRecorder();
  const reply = await open(replySlack, replying);
  await (await editSubmitted(replySlack.call, submission(reply, { [FIELD.body]: EDITED }), replying.deps)).after();
  const replied = await readOffer(replying.id);
  assert.deepEqual([replied.draft, replied.text, replied.subject, (await outreach.outreachReadback(replying.domain)).drafts[0].email.subject], ['ada-lovelace-v2', EDITED, 'Re: Platform plans', SUBJECT]);
  const savedReply = await editSubmitted(replySlack.call, submission({ view: replySlack.of('views.update').at(-1).view, viewId: reply.viewId }), replying.deps);
  assert.equal(await savedReply.after(), 'done');
  assert.deepEqual([replying.mail.saved().length, replying.mail.saved()[0][2], textOf(replying.mail.saved()[0][1]), /\r\nIn-Reply-To: <m1@x\.example>\r\n/.test(replying.mail.saved()[0][1])], [1, 't1', EDITED, true]);
});

test('a rep’s edit is never reworded: nothing rewrites it on its way to the review, and a change the rep then asks the agent for is Prose’s to write, from the rep’s text', async () => {
  // The account's domain is in the review's own words, as the address it goes to, so it is named for
  // nothing the checks below look for: “reworded” has to be absent from everything the rep is shown.
  const review = await reviewed('editor-as-typed.example');
  const { id, domain, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;
  const taken = await editSubmitted(slack.call, submission(editor, typed()), deps);

  // Slack has its answer and the check has not run yet. Until it has, nothing of the earlier text goes,
  // by any way in.
  let offer = await readOffer(id);
  assert.deepEqual([offer.edit.state, offer.edit.draft, offer.text, offer.draft, await versions(domain)], ['checking', undefined, BODY, 'ada-lovelace-v1', ['ada-lovelace-v1']]);
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.save }), deps), 'editing');
  assert.deepEqual([mail.saved().length, hooks.at(-1).text, ids(hooks.at(-1))], [0, 'Checking your changes to the email to Ada Lovelace…', []]);
  // The same submission delivered twice is one edit. Another text has to wait for this one.
  const twice = await editSubmitted(slack.call, submission(editor, typed()), deps);
  assert.deepEqual([twice.response.response_action, twice.response.view.callback_id, 'submit' in twice.response.view, twice.after], ['update', EDIT_VIEW.edit, false, undefined]);
  const other = await editSubmitted(slack.call, submission(editor, typed(EDITED.replace('next week', 'this week'))), deps);
  assert.deepEqual([other.response.response_action, /Your earlier changes are still being checked/.test(other.response.errors.body), other.after], ['errors', true, undefined]);
  // An editor opened meanwhile says the same, and is the one the outcome is then drawn in.
  const meanwhile = await open(slack, review);
  assert.deepEqual(['submit' in meanwhile.view, /^Checking your changes\./.test(meanwhile.view.blocks[1].text.text)], [false, true]);
  assert.deepEqual(await versions(domain), ['ada-lovelace-v1']);

  // The check. One version is saved, and it is the rep's text to the letter: every word, in the order
  // and with the paragraphs they typed. No model was asked, and no request for a turn was recorded.
  await taken.after();
  const [saved] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([await versions(domain), saved.email.body, saved.copy.body, saved.processing.state, WRITER.sent.length, (await outreach.outreachReadback(domain)).requests], [['ada-lovelace-v2', 'ada-lovelace-v1'], EDITED, EDITED, 'edited', asked, []]);
  offer = await readOffer(id);
  assert.deepEqual([offer.state, offer.draft, offer.text, offer.edit.state, offer.edit.reworded], ['offered', 'ada-lovelace-v2', EDITED, 'reviewed', undefined]);
  // The review and the editor both say it stands as the rep wrote it, and neither says it was reworded.
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1)), hooks.at(-1).blocks[2].text.text], ['Review: email to Ada Lovelace', ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard'], EDITED]);
  assert.doesNotMatch(words(hooks.at(-1)), /reworded/);
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([update.view_id, update.view.callback_id, update.view.blocks.map((block) => block.text.text).slice(1)], [meanwhile.viewId, EDIT_VIEW.save, ['Checked. It stands as you wrote it.', '*Subject*  ' + SUBJECT, EDITED]]);
  // Nothing on the way from the editor to the saved version can reach Prose or a model: the editor's
  // own module and the save it calls name neither, and no request or turn is part of either.
  const lib = (name) => readFileSync(join(agentDir, '..', 'lib', name), 'utf8');
  assert.doesNotMatch(lib('outreach-edit.ts'), /from '\.\/(?:prose|prose-brief|outreach-tools)\.ts'|openRequest|closeRequests|proseWrite|writeDraft\(/);
  assert.doesNotMatch(lib('slack-outreach.ts'), /from '\.\/(?:prose|prose-brief|outreach-tools)\.ts'|deps\.review|deps\.prose|ReviewTurn/);
  // A review whose edit an earlier release checked could carry a reworded text, and still says so.
  assert.match(reviewCard({ ...offer, edit: { ...offer.edit, reworded: true } }, { sendEmail: true }).blocks[0].text.text, /\nYour edit was reworded when it was checked\. Read it once more\.$/);

  // The rep then asks the agent to change it. That is a new version, and Prose writes it: its brief
  // holds the rep's own text as the copy they have, and what it writes is the copy as written.
  const asProse = prose(EDITED.replace('Open to 20 minutes next week', 'Open to 20 minutes'));
  const next = await written(domain, { revise: true, direction: 'Drop “next week”.' }, asProse);
  assert.deepEqual([next.id, next.processing, next.copy.body, asProse.sent.map((entry) => entry.kind).sort()], ['ada-lovelace-v3', 'written', EDITED.replace('Open to 20 minutes next week', 'Open to 20 minutes'), ['email', 'linkedin']]);
  assert.match(asProse.sent[0].brief, /THE TEXT THE REP HAS NOW\n[^\n]*\nSubject: Java 8 retirement by June 30\n[\s\S]*Open to 20 minutes next week to see whether the last libraries fit the same pattern\?/);
  assert.match(asProse.sent[0].brief, /WHAT THE REP ASKED FOR\n[^\n]*\n- “Drop “next week”\.”/);
  const [revised, edited] = (await outreach.outreachReadback(domain)).drafts;
  assert.deepEqual([revised.written.given.previous, revised.edited, revised.copy.body, edited.email.body], ['ada-lovelace-v2', undefined, EDITED.replace('Open to 20 minutes next week', 'Open to 20 minutes'), EDITED]);
  // The review of the rep's edit stays held to that version: a press on it now writes nothing.
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.save }), deps), 'closed');
  assert.equal(mail.saved().length, 0);
});

test('an edit that states what nothing cited states is not saved, and the rep gets their text back with the reason', async () => {
  const review = await reviewed('editor-ungrounded.example');
  const { id, domain, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const asked = WRITER.sent.length;

  // 300 libraries, where the cited source says 214. It looks like an email, so it is taken for checking,
  // and the save refuses it: the figure is in nothing the version cites and was not in the email shown.
  const inflated = EDITED.replace('214 libraries', '300 libraries');
  const taken = await editSubmitted(slack.call, submission(editor, typed(inflated)), deps);
  assert.equal(taken.response.response_action, 'update');
  await taken.after();
  const why = 'This figure is not in anything this email cites, so it cannot be checked: 300. Take it out, or ask for a new draft that cites the source.';
  // No version, nothing asked of Prose, and the review's own text is as it was and can still go.
  let offer = await readOffer(id);
  assert.deepEqual([await versions(domain), WRITER.sent.length, offer.text, offer.draft, offer.edit.state, offer.edit.body, offer.edit.why, offer.edit.stuck], [['ada-lovelace-v1'], asked, BODY, 'ada-lovelace-v1', 'problem', inflated, why, undefined]);
  // The editor is back on what the rep typed, with the reason, and the review says it too.
  const update = slack.of('views.update').at(-1);
  assert.deepEqual([update.view_id, update.view.callback_id, update.view.submit.text, update.view.blocks.map((block) => block.block_id ?? block.type)], [editor.viewId, EDIT_VIEW.edit, 'Review changes', ['section', 'section', 'subject', 'body']]);
  assert.deepEqual([update.view.blocks[1].text.text, update.view.blocks[3].element.initial_value], [':warning: ' + why, inflated]);
  assert.deepEqual([hooks.map((hook) => hook.text), ids(hooks.at(-1)), words(hooks.at(-1)).includes(why), hooks.at(-1).blocks.at(-2).text.text], [['Checking your changes to the email to Ada Lovelace…', 'Review: email to Ada Lovelace'], ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard'], true, BODY]);

  // The day a cited source was published is refused the same way, in the rep's terms.
  const dated = await editSubmitted(slack.call, submission({ view: update.view, viewId: editor.viewId }, typed(EDITED.replace('your engineering blog says', 'your engineering blog said on March 2 that'))), deps);
  await dated.after();
  offer = await readOffer(id);
  assert.match(offer.edit.why, /^The email gives the day a source was published \(“March 2”\)\. Say what the source says and leave the day out/);
  assert.deepEqual([await versions(domain), offer.text], [['ada-lovelace-v1'], BODY]);

  // They take it out, and the edit goes through from the same editor.
  const fixed = await editSubmitted(slack.call, submission({ view: slack.of('views.update').at(-1).view, viewId: editor.viewId }, typed()), deps);
  await fixed.after();
  offer = await readOffer(id);
  assert.deepEqual([await versions(domain), offer.draft, offer.text, offer.edit.state, offer.edit.why, mail.saved().length], [['ada-lovelace-v2', 'ada-lovelace-v1'], 'ada-lovelace-v2', EDITED, 'reviewed', undefined, 0]);

  // A draft saved by someone else in the meantime is not saved over: the edit is refused, and says so.
  const racing = await reviewed('editor-raced.example');
  const racingSlack = slackRecorder();
  const racingEditor = await open(racingSlack, racing);
  await written(racing.domain, {}, prose(BODY.replace('Worth 20 minutes', 'Would 20 minutes work')));
  await (await editSubmitted(racingSlack.call, submission(racingEditor, typed()), racing.deps)).after();
  const raced = await readOffer(racing.id);
  assert.deepEqual([await versions(racing.domain), raced.edit.state, /^A newer draft was saved after this review was made/.test(raced.edit.why)], [['ada-lovelace-v2', 'ada-lovelace-v1'], 'problem', true]);
  // The same holds for a revision Prose wrote of the copy the rep has, from the moment it is saved: it
  // is the latest version with its own copy, and the rep's text is not saved over it.
  const pending = await reviewed('editor-raced-revised.example');
  const pendingSlack = slackRecorder();
  const pendingEditor = await open(pendingSlack, pending);
  const revision = await outreach.writeDraft(pending.domain, { person: 'ada-lovelace', capabilities: [PASSAGE], revise: true }, { knowledge, prose: prose() });
  assert.deepEqual([revision.written, revision.processing, revision.copy.body], [true, 'written', BODY]);
  await (await editSubmitted(pendingSlack.call, submission(pendingEditor, typed()), pending.deps)).after();
  const held = await readOffer(pending.id);
  assert.deepEqual([(await outreach.outreachReadback(pending.domain)).drafts.map((draft) => [draft.id, draft.processing.state]), held.edit.state, /^A newer draft was saved after this review was made/.test(held.edit.why), held.text], [[['ada-lovelace-v2', 'written'], ['ada-lovelace-v1', 'written']], 'problem', true, BODY]);
});

test('an edit that was saved while its review was not moved on to it is said as that: its text is kept, the earlier text does not go, and the rep can submit again', async () => {
  // The text is taken, and the check saves it as the next version. Then the check stops before the
  // review is moved on to it: the server went away between the two writes, and nothing reports back.
  const review = await reviewed('editor-stuck.example');
  const { id, domain, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const taken = await editSubmitted(slack.call, submission(editor, typed()), deps);
  assert.equal(taken.response.response_action, 'update');
  const saved = await outreach.saveRevision(domain, { draft: 'ada-lovelace-v1' }, { subject: SUBJECT, body: EDITED });
  assert.deepEqual([saved.ok, saved.draft], [true, 'ada-lovelace-v2']);
  await changeOffer(id, (held) => void (held.edit = { ...held.edit, draft: saved.draft, at: new Date(Date.now() - EDIT_CHECK_MS - 1000).toISOString() }));

  // The version is saved and is now the latest, so the review's own text cannot go. Once no check could
  // still be at work, the review is read as one whose edit did not finish.
  let offer = await readOffer(id);
  const unfinished = 'The check of your edit did not finish, so it has no text to save or send yet. Press Edit draft and submit it again.';
  assert.deepEqual([await versions(domain), offer.state, offer.draft, offer.text, offer.edit.draft, offer.edit.body, editAsRead(offer.edit).state, editAsRead(offer.edit).stuck, editAsRead(offer.edit).why], [['ada-lovelace-v2', 'ada-lovelace-v1'], 'offered', 'ada-lovelace-v1', BODY, 'ada-lovelace-v2', EDITED, 'problem', true, unfinished]);
  // No press writes the earlier text. The review does not show it as if it could still go: it says how
  // the edit stands, and offers the editor and Discard.
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.save }), deps), 'editing');
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1)), words(hooks.at(-1)).includes(unfinished), /Worth 20 minutes|Open to 20 minutes/.test(words(hooks.at(-1)))], ['Email to Ada Lovelace: your edit has not been checked', ['outreach_edit', 'outreach_discard'], true, false]);
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.send }), deps), 'editing');
  assert.deepEqual([mail.saved().length, mail.sent().length], [0, 0]);

  // The editor opens on the rep's own text. Submitted again, it is saved over their own earlier edit and
  // nobody else's, word for word, and this time the review is moved on to it.
  const again = await open(slack, review);
  assert.deepEqual([again.view.blocks[1].text.text, again.view.blocks.at(-1).element.initial_value], [':warning: ' + unfinished, EDITED]);
  await (await editSubmitted(slack.call, submission(again, typed()), deps)).after();
  offer = await readOffer(id);
  assert.deepEqual([await versions(domain), offer.draft, offer.text, offer.edit.state, offer.edit.stuck], [['ada-lovelace-v3', 'ada-lovelace-v2', 'ada-lovelace-v1'], 'ada-lovelace-v3', EDITED, 'reviewed', undefined]);
  assert.deepEqual(ids(hooks.at(-1)), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']);
  assert.deepEqual((await outreach.outreachReadback(domain)).drafts.slice(0, 2).map((draft) => [draft.id, draft.edited.from, draft.email.body]), [['ada-lovelace-v3', 'ada-lovelace-v1', EDITED], ['ada-lovelace-v2', 'ada-lovelace-v1', EDITED]]);

  // Another request saves a newer version between the save of an edit and the moment the review would be
  // moved on to it. Read from the record, the edit is no longer the latest version, so the review is not
  // moved: it is not shown as checked, neither text goes, and the rep is told a newer draft exists.
  const passed = await reviewed('editor-passed.example');
  const passedSlack = slackRecorder();
  const passedEditor = await open(passedSlack, passed);
  await editSubmitted(passedSlack.call, submission(passedEditor, typed()), passed.deps);
  const theirs = await outreach.saveRevision(passed.domain, { draft: 'ada-lovelace-v1' }, { subject: SUBJECT, body: EDITED });
  await changeOffer(passed.id, (held) => void (held.edit = { ...held.edit, draft: theirs.draft }));
  const newer = await written(passed.domain, { revise: true }, prose(EDITED.replace('Open to 20 minutes next week', 'Open to 20 minutes')));
  assert.deepEqual([theirs.draft, newer.id], ['ada-lovelace-v2', 'ada-lovelace-v3']);
  const settled = await finishEdit(passed.id);
  const left = await readOffer(passed.id);
  assert.deepEqual([settled.kind, left.text, left.draft, left.edit.state, left.edit.stuck, left.edit.draft, left.edit.why, ids(reviewCard(left, { sendEmail: true }))], ['problem', BODY, 'ada-lovelace-v1', 'problem', true, 'ada-lovelace-v2', 'A newer draft was saved while your edit was being checked, so this review no longer shows the latest one. Nothing was sent. Ask for the review again.', ['outreach_edit', 'outreach_discard']]);
  // A check that never reports back at all is read as unfinished once no check could still be at work.
  const lost = { id: 'x', state: 'checking', draft: 'ada-lovelace-v2', body: EDITED, at: new Date(Date.now() - EDIT_CHECK_MS - 1000).toISOString() };
  assert.deepEqual([editAsRead(lost).state, editAsRead(lost).stuck, editAsRead({ ...lost, at: new Date().toISOString() }).state, editAsRead(undefined)], ['problem', true, 'checking', undefined]);
  assert.deepEqual(ids(reviewCard({ ...left, edit: lost }, { sendEmail: true })), ['outreach_edit', 'outreach_discard']);

  // A review discarded before its edit is checked stays discarded: the check finds it closed, saves no
  // version for it and writes nothing.
  const dropped = await reviewed('editor-discarded.example');
  const droppedSlack = slackRecorder();
  const droppedEditor = await open(droppedSlack, dropped);
  await editSubmitted(droppedSlack.call, submission(droppedEditor, typed()), dropped.deps);
  assert.equal(await outreachClick(droppedSlack.call, press(dropped.id, dropped.place, { actionId: OUTREACH_ACTION.discard }), dropped.deps), 'closed');
  assert.deepEqual([(await checkEdit(dropped.id)).kind, (await readOffer(dropped.id)).state, await versions(dropped.domain), dropped.mail.saved().length], ['gone', 'closed', ['ada-lovelace-v1'], 0]);
  // One discarded after its edit was saved, and before the review was moved on, stays discarded too.
  const late = await reviewed('editor-discarded-late.example');
  const lateSlack = slackRecorder();
  await editSubmitted(lateSlack.call, submission(await open(lateSlack, late), typed()), late.deps);
  const kept = await outreach.saveRevision(late.domain, { draft: 'ada-lovelace-v1' }, { subject: SUBJECT, body: EDITED });
  await changeOffer(late.id, (held) => void (held.edit = { ...held.edit, draft: kept.draft }));
  assert.equal(await outreachClick(lateSlack.call, press(late.id, late.place, { actionId: OUTREACH_ACTION.discard }), late.deps), 'closed');
  const closed = await finishEdit(late.id);
  assert.deepEqual([closed.kind, closed.offer.state, (await readOffer(late.id)).text, late.mail.saved().length], ['closed', 'closed', BODY, 0]);
});

test('a submission is held to the review’s own record: its rep, its workspace, its conversation and the text its editor showed', async () => {
  const review = await reviewed('editor-held.example');
  const { id, domain, deps, hooks, mail } = review;
  const slack = slackRecorder();
  const editor = await open(slack, review);
  const untouched = async () => assert.deepEqual([await versions(domain), (await readOffer(id)).edit.state, (await readOffer(id)).text, hooks.length, mail.saved().length], [['ada-lovelace-v1'], 'open', BODY, 0, 0]);

  // Someone else, with the editor's own contents: the editor tells them, and nothing is taken.
  const theirs = await editSubmitted(slack.call, submission(editor, typed(), { userId: 'U0OTHER001' }), deps);
  assert.deepEqual([theirs.response.response_action, theirs.response.view.blocks[0].text.text, 'submit' in theirs.response.view, theirs.after], ['update', 'That review is someone else’s, and only they can use it. Nothing was changed.', false, undefined]);
  assert.equal((await editSubmitted(slack.call, submission(editor, typed(), { teamId: 'T0ELSEWHERE' }), deps)).response.view.blocks[0].text.text, 'That review is someone else’s, and only they can use it. Nothing was changed.');
  // A submission that names no workspace, no review, or a review that does not exist closes the editor.
  for (const over of [{ teamId: undefined }, { metadata: '' }, { metadata: 'not json' }, { metadata: JSON.stringify({ o: id }) }, { callbackId: 'eve_input_freeform_submit' }]) assert.deepEqual(await editSubmitted(slack.call, submission(editor, typed(), over), deps), { response: null });
  const nowhere = await editSubmitted(slack.call, submission(editor, typed(), { metadata: JSON.stringify({ o: 'f'.repeat(24), e: 'b'.repeat(16), c: review.place.channelId }) }), deps);
  assert.match(nowhere.response.view.blocks[0].text.text, /^This review can no longer be used\. Nothing was changed\./);
  await untouched();
  // The conversation is the review's own, read from its record, and has to be one this server answers in.
  // What the editor carried about it changes nothing.
  process.env.SLACK_ALLOWED_CHANNELS = 'C0SOMEWHERE';
  try {
    const elsewhere = JSON.stringify({ ...JSON.parse(editor.view.private_metadata), c: 'C0SOMEWHERE' });
    for (const metadata of [editor.view.private_metadata, elsewhere]) assert.match((await editSubmitted(slack.call, submission(editor, typed(), { metadata }), deps)).response.view.blocks[0].text.text, /^This review can no longer be used/);
    assert.deepEqual(await editSubmitted(slack.call, submission({ view: { callback_id: EDIT_VIEW.save, private_metadata: editor.view.private_metadata }, viewId: editor.viewId }), deps), { response: null });
  } finally {
    delete process.env.SLACK_ALLOWED_CHANNELS;
  }
  await untouched();

  // The save view of someone else, and of a text the review no longer shows: nothing is saved.
  const final = (await editSubmitted(slack.call, submission(editor, typed(BODY)), deps)).response.view;
  const notMine = await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }, {}, { userId: 'U0OTHER001' }), deps);
  assert.equal(await notMine.after(), 'not_yours');
  assert.deepEqual([slack.last().operation, slack.last().user, mail.saved().length], ['chat.postEphemeral', 'U0OTHER001', 0]);
  // The rep edits from another editor, and the review moves on to that text. The first editor's save
  // would save a text the review no longer shows, so it saves nothing and the review is drawn as it stands.
  const second = await open(slack, review);
  await (await editSubmitted(slack.call, submission(second, typed()), deps)).after();
  assert.equal((await readOffer(id)).text, EDITED);
  const outdated = await editSubmitted(slack.call, submission({ view: final, viewId: editor.viewId }), deps);
  assert.deepEqual(outdated.response, { response_action: 'clear' });
  await outdated.after();
  assert.deepEqual([mail.saved().length, /The draft changed after that editor was opened, so nothing was saved from it\./.test(words(hooks.at(-1))), hooks.at(-1).blocks.at(-2).text.text], [0, true, EDITED]);

  // A review that has been used is not edited from: the editor says how it stands.
  assert.equal(await outreachClick(slack.call, press(id, review.place, { actionId: OUTREACH_ACTION.save }), deps), 'done');
  assert.equal(textOf(mail.saved()[0][1]), EDITED);
  const after = await editSubmitted(slack.call, submission(second, typed(BODY)), deps);
  assert.deepEqual([after.response.view.blocks[0].text.text, after.after], ['Saved to your Gmail drafts, to Ada Lovelace. Nothing was sent.', undefined]);
  assert.equal(await outreachClick(slack.call, press(id, review.place), deps), 'state');
  assert.deepEqual([mail.saved().length, await versions(domain)], [1, ['ada-lovelace-v2', 'ada-lovelace-v1']]);
});

test('the route reads a signed submission of the editor’s own views, and leaves everything else to Eve untouched', async () => {
  const SECRET = 'signing-secret-for-tests';
  const env = { SLACK_SIGNING_SECRET: SECRET };
  const FORM = 'application/x-www-form-urlencoded';
  const seconds = (ms = Date.now()) => String(Math.floor(ms / 1000));
  const sign = (secret, stamp, body) => 'v0=' + createHmac('sha256', secret).update(`v0:${stamp}:${body}`).digest('hex');
  const form = (payload) => 'payload=' + encodeURIComponent(JSON.stringify(payload)).replace(/%20/g, '+');
  const fromSlack = (body, { secret = SECRET, stamp = seconds(), type = FORM, signature } = {}) => new Request('https://agent.example/eve/v1/slack', { method: 'POST', headers: { 'content-type': type, 'x-slack-request-timestamp': stamp, 'x-slack-signature': signature ?? sign(secret, stamp, body) }, body });
  const metadata = JSON.stringify({ o: 'a'.repeat(24), e: 'b'.repeat(16), c: 'C0PILOT001', t: 'c'.repeat(16) });
  const payload = (view = {}, over = {}) => ({
    type: 'view_submission',
    team: { id: 'T0EXAMPLE' },
    user: { id: 'U0REP00001', team_id: 'T0EXAMPLE' },
    trigger_id: '123.456.abc',
    view: { id: 'V0EDITOR', hash: '1765.abc', callback_id: EDIT_VIEW.edit, private_metadata: metadata, state: { values: { subject: { value: { type: 'plain_text_input', value: 'A subject — with é' } }, body: { value: { type: 'plain_text_input', value: 'What the rep typed.\n\nIn two paragraphs + a sign.' } } } }, ...view },
    ...over,
  });

  // What Slack signed, and nothing worked out from it. A modal's payload names no conversation, so none is read.
  const request = fromSlack(form(payload()));
  assert.deepEqual(await ownViewSubmission(request, EDIT_VIEWS, env), { callbackId: EDIT_VIEW.edit, viewId: 'V0EDITOR', userId: 'U0REP00001', metadata, values: { subject: 'A subject — with é', body: 'What the rep typed.\n\nIn two paragraphs + a sign.' }, teamId: 'T0EXAMPLE', hash: '1765.abc', triggerId: '123.456.abc' });
  // The request Eve would then read is untouched.
  assert.equal(await request.text(), form(payload()));
  assert.equal((await ownViewSubmission(fromSlack(form(payload({ callback_id: EDIT_VIEW.save, state: undefined }))), EDIT_VIEWS, env)).callbackId, EDIT_VIEW.save);
  assert.deepEqual(EDIT_VIEWS, ['outreach_editor', 'outreach_editor_save']);

  // Not Slack's: no signature, another secret, a body or a timestamp changed after signing, or too old.
  // Each is left for Eve's handler, which refuses it.
  const body = form(payload());
  const stamp = seconds();
  for (const [what, unsigned] of Object.entries({
    'no signature': new Request('https://agent.example/eve/v1/slack', { method: 'POST', headers: { 'content-type': FORM }, body }),
    'another secret': fromSlack(body, { secret: 'some-other-secret' }),
    'a body changed after signing': fromSlack(form(payload({}, { user: { id: 'U0OTHER001' } })), { stamp, signature: sign(SECRET, stamp, body) }),
    'a timestamp changed after signing': fromSlack(body, { stamp, signature: sign(SECRET, seconds(Date.now() - 60_000), body) }),
    'more than five minutes old': fromSlack(body, { stamp: seconds(Date.now() - 301_000) }),
  })) assert.equal(await ownViewSubmission(unsigned, EDIT_VIEWS, env), null, what);
  assert.equal(await ownViewSubmission(fromSlack(body), EDIT_VIEWS, {}), null, 'no secret set');
  assert.deepEqual([signedBySlack(SECRET, fromSlack(body).headers, new TextEncoder().encode(body)), signedBySlack(undefined, fromSlack(body).headers, new TextEncoder().encode(body))], [true, false]);
  // Slack's, and Eve's to handle: its own question modal, a click, a command and an event.
  for (const [what, other] of Object.entries({
    'Eve’s own modal': fromSlack(form(payload({ callback_id: 'eve_input_freeform_submit' }))),
    'a click': fromSlack(form({ type: 'block_actions', user: { id: 'U0REP00001' }, actions: [{ action_id: 'outreach_edit', value: 'a'.repeat(24) }] })),
    'a click that names a submission': fromSlack(form({ type: 'block_actions', user: { id: 'U0REP00001' }, actions: [{ action_id: 'view_submission' }] })),
    'a command': fromSlack('command=%2Fresearch&text=view_submission'),
    'an event': fromSlack(JSON.stringify(payload()), { type: 'application/json' }),
    'a view with no id': fromSlack(form(payload({ id: undefined }))),
    'a submission with no user': fromSlack(form(payload({}, { user: {} }))),
  })) assert.equal(await ownViewSubmission(other, EDIT_VIEWS, env), null, what);
  assert.equal(viewSubmissionIn('payload=not-json', EDIT_VIEWS), null);

  // The channel takes such a submission before Eve's handler sees the request, answers Slack itself, and
  // runs the check after the answer. No turn is started for it and no message is handed to another
  // channel: the editor is given the app's own Slack client and nothing else, so the rep's text can
  // reach no model on its way to being saved.
  const channel = readFileSync(join(agentDir, 'channels', 'slack.ts'), 'utf8');
  assert.match(channel, /handoffs\.run\(\{ to: args\.to \}, async \(\) => \(await editorSubmission\(incoming, args\)\) \?\? route\.handler\(incoming, args\)\)/);
  const taking = channel.slice(channel.indexOf('async function editorSubmission('), channel.indexOf('// Every Slack request runs inside the store above'));
  assert.match(taking, /const submission = await ownViewSubmission\(incoming, EDIT_VIEWS\)\.catch\(\(\) => null\);\n  if \(!submission\) return null;\n/);
  assert.match(taking, /answer = await editSubmitted\(botCall\(\), submission\);/);
  assert.doesNotMatch(taking, /args\.to\(|\.send\(|drafting|research\b/);
  assert.match(taking, /if \(answer\.after\) args\.waitUntil\(/);
  assert.ok(taking.indexOf('await editSubmitted(') < taking.indexOf('args.waitUntil('), 'Slack’s answer is decided before the check runs');
  assert.equal(channel.match(/\beditSubmitted\(/g).length, 1);
  // The drafting session has no way in but its own route: nothing in it takes a message from another
  // channel, and nothing in it settles an edit when a turn ends.
  const drafting = readFileSync(join(agentDir, 'channels', 'outreach.ts'), 'utf8');
  assert.doesNotMatch(drafting, /\breceive\(|settleRevisions|'revision'|slack-outreach/);
  // The separately deployed ingress forwards the same two views and no other.
  const ingress = readFileSync(join(appsDir, 'slack-ingress', 'lib', 'ingress.js'), 'utf8');
  assert.match(ingress, /export const EDITOR_VIEWS = new Set\(\['outreach_editor', 'outreach_editor_save'\]\);/);

  // Opening the editor: the review's record is read, then the editor is opened, then that is noted. No
  // provider, model or draft is read in between, so the press's three seconds go to Slack.
  const source = readFileSync(join(agentDir, '..', 'lib', 'slack-outreach.ts'), 'utf8');
  const opening = source.slice(source.indexOf('async function openEditor('), source.indexOf('// What Slack is answered for a submission'));
  const order = ['await openEdit(', "'views.open'", 'await noteOpened('].map((step) => opening.indexOf(step));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], String(order));
  assert.doesNotMatch(opening, /prepareOffer|latestDraft|saveRevision|signInFor|mailbox|settingsOf|\bfetch\(/);
  const reading = readFileSync(join(agentDir, '..', 'lib', 'outreach-edit.ts'), 'utf8');
  assert.doesNotMatch(reading.slice(reading.indexOf('export async function openEdit('), reading.indexOf('// Records that the editor did open')), /latestDraft|saveRevision|changeOffer|openRequest/);
});

test('an email the agent was asked to draft is handed to the rep as the review of that very version, in the same turn', async () => {
  const domain = 'handoff.example';
  // What outreach returned in this turn: a version Prose wrote that has come through its review, and the
  // id the review's answer gives, which is the one the specialist's reply opens with.
  const saved = await drafted(domain);
  const place = await accountThread(domain);
  const mail = gmail();
  const hooks = [];
  const deps = { settings: settings(), mailbox: mail.mailbox, http: async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok')), signIn: async () => ({ ok: true, url: 'https://vercel.example/connect/authorize?request=abc' }) };
  // What the agent's tool is called with for it: the person, and that id. No text.
  const handed = (over = {}) => ({ domain, channel: 'email', person: 'ada-lovelace', draft: saved.id, ...over });
  const CARD = ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard'];

  // One message, to the rep who asked and nobody else: the email itself, with the controls to edit it,
  // save it or send it. It is the whole answer, so the rep never has to ask again for something to act on.
  const slack = slackRecorder();
  const shown = await reviewFromTurn(slack.call, turn(place), handed(), deps);
  assert.deepEqual([shown.posted, shown.silent, slack.calls.length], [true, true, 1]);
  const card = slack.calls[0];
  assert.deepEqual([card.operation, card.user, card.channel, card.thread_ts, card.text, ids(card)], ['chat.postEphemeral', REP.userId, place.channelId, place.threadTs, 'Review: email to Ada Lovelace', CARD]);
  assert.deepEqual([card.blocks[1].text.text, card.blocks[2].text], ['*Subject*  ' + SUBJECT, { type: 'plain_text', text: BODY, emoji: false }]);
  assert.doesNotMatch(shown.note, /\b(Say|Tell|Reply|Give)\b/);
  // The review is of that version from the moment it is made, for that rep, in that thread. Nothing was written.
  const offer = await readOffer(buttons(card)[0].value);
  assert.deepEqual([saved.id, offer.draft, offer.person, offer.subject, offer.text, offer.actor, offer.place, offer.state], ['ada-lovelace-v1', 'ada-lovelace-v1', 'ada-lovelace', SUBJECT, BODY, REP, place, 'offered']);
  assert.equal(mail.saved().length + mail.sent().length, 0);
  // The id alone says whose version it is.
  const byId = slackRecorder();
  assert.equal((await reviewFromTurn(byId.call, turn(place), { domain, channel: 'email', draft: saved.id }, deps)).silent, true);
  assert.deepEqual([(await readOffer(buttons(byId.calls[0])[0].value)).person, (await readOffer(buttons(byId.calls[0])[0].value)).draft], ['ada-lovelace', saved.id]);

  // Where the agent still owes the rep something the review does not show, the review is shown all the
  // same and the turn goes on for that alone. The agent is handed none of the email to repeat.
  const owing = slackRecorder();
  const more = await reviewFromTurn(owing.call, turn(place), handed({ more: true }), deps);
  assert.deepEqual([more.posted, more.silent, owing.calls.length, ids(owing.calls[0])], [true, false, 1, CARD]);
  assert.match(more.note, /the email’s subject and text, with the controls to edit it, save it to their Gmail drafts or send it\. Nothing has been sent\. Go on now with only what the rep is still owed\. Another draft they asked for in this message, an email or a LinkedIn note or message, is handed over the same way: call review_outreach again for it, with the same draft id\. What outreach said they must be told is one sentence in your reply\. Give none of the text a review shows, say nothing about a review, and never say that anything was sent or saved\.$/);
  assert.doesNotMatch(JSON.stringify(more), /Java 8|Itaú|ada@|rep@/);

  // Another thread of the same account drafts for somebody else at the same moment, so the account's
  // most recent draft is theirs. The review this turn asks for is still of the email this turn wrote.
  const theirs = await written(domain, { person: 'grace-hopper' });
  assert.deepEqual([theirs.id, (await outreach.latestDraft(domain)).draft.person], ['grace-hopper-v1', 'grace-hopper']);
  const beside = slackRecorder();
  assert.equal((await reviewFromTurn(beside.call, turn(place), handed(), deps)).silent, true);
  const mine = await readOffer(buttons(beside.calls[0])[0].value);
  assert.deepEqual([mine.draft, mine.person, mine.to, mine.text], [saved.id, 'ada-lovelace', { name: 'Ada Lovelace', address: 'ada@' + domain }, BODY]);
  // An id can pick a version and can never stand in for one: somebody else's, or words that are no id.
  const none = slackRecorder();
  for (const draft of ['grace-hopper-v1', 'the latest one', 'ada-lovelace', 'ada-lovelace-v9']) {
    const refused = await reviewFromTurn(none.call, turn(place), handed({ draft }), deps);
    assert.deepEqual([refused.posted, refused.silent, /is not the id of a version saved for that person/.test(refused.note)], [false, false, true], draft);
  }

  // Another request saves a newer version for the same person before this turn's review is made. Only
  // the latest version is ever offered, and that one is not this turn's, so no review is made and the
  // agent is not told to pass either text on. It is told to say so and ask.
  const newer = await written(domain, {}, prose(EDITED));
  const late = await reviewFromTurn(none.call, turn(place), handed(), deps);
  assert.deepEqual([newer.id, late.posted, late.silent, none.calls.length], ['ada-lovelace-v2', false, false, 0]);
  assert.match(late.note, /A newer version has been saved for Ada Lovelace since the one this turn returned, by another request, so no review was made of either\. Tell the rep in one sentence that a newer draft for Ada Lovelace exists, and ask whether they want that one reviewed\./);
  assert.doesNotMatch(late.note, /Give the rep the email in your reply instead|Java 8|Open to 20 minutes/);
  // And the review made of the earlier version stays held to it: a press on it now writes nothing.
  assert.equal(await outreachClick(slack.call, { actionId: OUTREACH_ACTION.save, value: offer.id, userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, threadTs: place.threadTs, triggerId: 'trigger-' + ++triggers, responseUrl: HOOK }, deps), 'closed');
  assert.deepEqual([mail.saved().length, /has changed since this review, so nothing was sent/.test(hooks.at(-1).text)], [0, true]);

  // A later message asks to see the email again. Nothing was drafted in that turn, so no id is given,
  // and the review is of the latest version saved for the person.
  const again = slackRecorder();
  assert.equal((await reviewFromTurn(again.call, turn(place), { domain, channel: 'email', person: 'ada-lovelace' }, deps)).silent, true);
  const reshown = await readOffer(buttons(again.calls[0])[0].value);
  assert.deepEqual([reshown.draft, reshown.text, ids(again.calls[0])], ['ada-lovelace-v2', EDITED, CARD]);

  // A rep whose Gmail is not connected yet is not left with a sign-in link and no email: the agent is
  // told to give the email it was handed as text. Asked only to send a saved one, it is not.
  mail.box.connected = false;
  const signedOut = slackRecorder();
  const unsigned = await reviewFromTurn(signedOut.call, turn(place), handed({ draft: newer.id }), deps);
  assert.deepEqual([unsigned.posted, unsigned.silent, signedOut.calls.length, buttons(signedOut.calls[0])[0].url], [true, false, 1, 'https://vercel.example/connect/authorize?request=abc']);
  assert.match(unsigned.note, /signing in lets them review, edit and save the email from here\. Nothing was sent\. Give the rep the email in your reply instead, exactly as outreach returned it\.$/);
  assert.match((await reviewFromTurn(slackRecorder().call, turn(place), { domain, channel: 'email', person: 'ada-lovelace' }, deps)).note, /sign in and then ask again\. Nothing was sent\.$/);
  mail.box.connected = true;
  // The same where Slack does not take the review.
  const deaf = await reviewFromTurn(async () => ({ ok: false, error: 'not_in_channel' }), turn(place), handed({ draft: newer.id }), deps);
  assert.deepEqual([deaf.posted, /the rep was shown nothing\. Nothing was sent\..* Give the rep the email in your reply instead, exactly as outreach returned it\.$/.test(deaf.note)], [false, true]);

  // What the agents are told. The specialist opens its answer with the version it returned, the account
  // agent passes that id to the one tool and shows it to nobody, and an email is never left as a text
  // the rep has to ask about again.
  const read = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  const tool = read('tools', 'review_outreach.ts');
  assert.match(tool, /to hand the rep an email that `outreach` has just returned in this turn: give `person` and, as `draft`, the version id its answer opens with/);
  assert.match(tool, /\n    draft: z\.string\(\)\.min\(4\)\.max\(100\)\.optional\(\)\.describe\(/);
  assert.match(tool, /\n    more: z\.boolean\(\)\.optional\(\)\.describe\(/);
  const channel = read('channels', 'slack.ts');
  assert.match(channel, /An email outreach returns in this turn is handed to the rep as its review and not as text: call review_outreach for \$\{domain\} with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with/);
  assert.match(channel, /Never give the version id to anyone but that tool\./);
  // Nothing of its own is posted when a turn ends: the review comes from the tool, in the turn.
  assert.doesNotMatch(channel, /controlFromTurn|outreach_review|'turn\.settled'/);
  const guide = read('instructions.md');
  assert.match(guide, /\*\*Handing over an email\.\*\* A request to draft is not a request to send\. Showing the review sends nothing, and it is how a rep is given an email in a Slack thread\./);
  assert.match(guide, /call `review_outreach` in that same turn with `email`, the key of the person it is to, and as `draft` the version id its answer opens with/);
  assert.match(guide, /That id is for `review_outreach` and for nobody else: never show it to the rep\./);
  const writer = read('subagents', 'outreach', 'instructions.md');
  assert.match(writer, /Open with one line of its own that gives the version and who it is to, both exactly as the answer from `write_draft` gives them/);
  assert.match(writer, /`Version: ada-lovelace-v3 for ada-lovelace`/);
  assert.match(writer, /Give it only for a version whose answer has `copy`\./);
  // A rep's own edit is not the agents' to touch: each is told it is saved as the rep wrote it.
  assert.match(writer, /The server holds it to its checks and saves it as the next version exactly as the rep wrote it, with no call to you and none to Prose\./);
  assert.match(writer, /Never correct, reword or review the rep’s own words, and never call `record_feedback` for an edit\./);
  assert.match(guide, /what they type there is saved as a new version exactly as they wrote it, once it passes the server’s checks\. Their words are not rewritten: not by Prose, not by `outreach` and not by you, and no turn of yours is started for an edit\./);
  assert.match(channel, /their text is saved as a new version exactly as they wrote it, once it passes the server’s checks, and nobody rewords it\./);
  // In code, an id is only ever compared with the latest saved version's own.
  const delivery = readFileSync(join(agentDir, '..', 'lib', 'outreach-delivery.ts'), 'utf8');
  assert.match(delivery, /if \(found && version && found\.draft\.id !== version\[0\]\) return no\('no_draft', /);
});
