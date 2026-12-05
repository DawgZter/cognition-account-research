// A saved draft on its way out, against stand-ins: the store is a temporary folder, Gmail and LinkedIn are
// objects that note what they were asked to write, and Slack is a recorder. Nothing here reaches Slack, a
// provider or a model, and nothing is sent to anyone.
//
// What is held: a review is made from the saved records and shown to one rep; only that rep's own press
// acts on it; one press writes at most once, however often it is delivered and whichever review it came
// from; a review that no longer shows what would go is closed instead of sent; and what the rep is told
// is what is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
const libDir = fileURLToPath(new URL('../lib/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'LAB_MOCK_PORT', 'SLACK_BOT_TOKEN', 'SLACK_ALLOWED_CHANNELS', 'GMAIL_CONNECTOR', 'GMAIL_SEND_ENABLED', 'LINKEDIN_SEND_ENABLED', 'LINKEDIN_ACCOUNTS', 'UNIPILE_API_KEY', 'OUTREACH_SENDER_DOMAINS', 'OUTREACH_SANDBOX_EMAIL', 'OUTREACH_SANDBOX_LINKEDIN', 'PROSE_API_KEY']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'outreach-delivery-test-')), 'accounts') });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const { knowledgeFrom } = await import('../lib/outreach-tools.ts');
const { OFFER_TTL_MS, WORKING_MS, actOnOffer, asRead, prepareOffer, readOffer } = await import('../lib/outreach-delivery.ts');
const { OUTREACH_ACTION, connectAsk, connectFromTurn, isOutreachAction, offerCard, outreachClick, privately, relationshipFromTurn, reviewFromTurn, showConnection, stateCard, turnActor } = await import('../lib/slack-outreach.ts');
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
// A researched account: Ada with a work address at the account's own domain and a LinkedIn profile, and
// Grace with neither. Each account's Ada is her own person, with an address and a profile of her own: the
// ledger keeps the same words from reaching one address or one profile twice, whichever account asks.
const profileOf = (domain) => 'https://www.linkedin.com/in/ada-' + domain.split('.')[0];
async function researched(domain) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@' + domain }, linkedinUrl: profileOf(domain) }),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform'),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: [structuredClone(finding)], tools: [], orgs: [] };
  });
  await research.settleRun(domain, 'completed');
}
const BODY = [
  'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
  'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
  'Worth 20 minutes to see whether the last libraries fit the same pattern?',
].join('\n\n');
const NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster. Would value connecting.';
const SUBJECT = 'Java 8 retirement by June 30';
const PROOF = 'Itaú: 6x faster .NET→Java (59 services)';
// Prose writes every version, and what Prose wrote is the copy to send from the write that saved it
// (latestDraft in lib/outreach.ts). No model checks it in between. This stand-in for Prose answers with
// the copy above, the email with its subject on the first line, whatever the brief it is sent.
const PROSE = { env: { PROSE_API_KEY: 'test-key' }, http: async (_url, init) => Response.json({ choices: [{ message: { content: /LinkedIn/.test(JSON.parse(init.body).messages[0].content) ? NOTE : SUBJECT + '\n\n' + BODY } }] }) };
// What a write hands Prose, and what it answers.
const write = (domain, over = {}, prose = PROSE) => outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], ...over }, { knowledge, prose });
// A saved version: Prose wrote both parts, and that text is its copy as written, citing the finding its
// brief held.
const save = async (domain, over = {}) => {
  const written = await write(domain, over);
  assert.equal(written.written, true, written.detail);
  assert.deepEqual([written.processing, written.copy, written.findings], ['written', { subject: SUBJECT, body: BODY, linkedin: NOTE }, [JAVA]]);
  return written;
};
// An account with one saved draft to Ada.
async function drafted(domain) {
  await researched(domain);
  return save(domain);
}

// ---------------------------------------------------------------- Stand-in providers
const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
const PLACE = { channelId: 'C0PILOT001', threadTs: '1765250000.000100' };
const MAILBOX = 'rep@cognition.example';
const settings = (over = {}) => ({ gmailConnector: 'accounts.google.com/test', senderDomains: [], sendEmail: true, sendLinkedin: true, linkedin: new Map(), sandbox: {}, ...over });
// The rep's own mailbox. `write` answers each write, and `thread` is the conversation it holds with the person.
function gmail({ address = MAILBOX, thread = null, signature = '', write = () => ({ ok: true, id: 'gmail-1' }) } = {}) {
  const calls = [];
  const box = { thread, address, connected: true };
  const client = {
    latestThread: async (to) => (calls.push(['latestThread', to]), box.thread),
    signature: async () => signature,
    send: async (mime, threadId) => (calls.push(['send', mime, threadId]), write('send')),
    saveDraft: async (mime, threadId) => (calls.push(['saveDraft', mime, threadId]), write('save')),
  };
  const asked = [];
  return { box, calls, asked, writes: () => calls.filter(([name]) => name === 'send' || name === 'saveDraft'), mailbox: async (actor, options) => (asked.push([actor, options]), box.connected ? { ok: true, address: box.address, client } : { ok: false, reason: 'not_connected' }) };
}
// The rep's own LinkedIn account. `calls` are the writes it was asked to make and `reads` what it was
// asked to read. `seat` is what LinkedIn holds, for a test to change: how the account stands to the
// person (`fails` is a read LinkedIn does not answer), what the two have written, and the post a link names.
function linkedin({ name = 'Rep Example', accountId = 'acc_rep00001', relation = 'not_connected', post = null, write = () => ({ ok: true, id: 'li-1' }) } = {}) {
  const calls = [];
  const reads = [];
  const seat = { name, accountId, relation, conversation: { state: 'none', messages: [] }, post };
  const member = (slug) => {
    if (seat.relation === 'fails') throw new Error('UniPile 503: unavailable');
    return { providerId: 'provider-' + slug, name: 'Ada Lovelace', relation: seat.relation };
  };
  const client = {
    member: async (account, slug) => (reads.push(['member', account, slug]), member(slug)),
    conversation: async (account, slug) => (reads.push(['conversation', account, slug]), { member: member(slug), ...seat.conversation }),
    post: async (account, target) => {
      reads.push(['post', account, target]);
      if (!seat.post) throw new Error('UniPile 404: Not found');
      return seat.post;
    },
    invite: async (...args) => (calls.push(['invite', ...args]), write('invite')),
    message: async (...args) => (calls.push(['message', ...args]), write('message')),
    comment: async (...args) => (calls.push(['comment', ...args]), write('comment')),
  };
  return { calls, reads, seat, seatOf: async () => ({ ok: true, accountId: seat.accountId, name: seat.name, client }) };
}
let clicks = 0;
const press = (over = {}) => ({ act: 'send', userId: REP.userId, teamId: REP.teamId, channelId: PLACE.channelId, click: 'click-' + ++clicks, ...over });
const offered = async (ask, deps) => {
  const prepared = await prepareOffer(ask, REP, PLACE, deps);
  assert.equal(prepared.ok, true, prepared.note);
  return prepared.offer;
};
const headers = (mime) => mime.slice(0, mime.indexOf('\r\n\r\n'));

test('a review is made from the saved records, and one press sends it once', async () => {
  const domain = 'send-once.example';
  await drafted(domain);
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox };

  const offer = await offered({ domain, channel: 'email' }, deps);
  // The recipient is the record's work address, the sender is the mailbox Gmail says it is, and the words
  // are the saved copy. Making it wrote nothing anywhere.
  assert.deepEqual([offer.to, offer.from, offer.subject, offer.text, offer.draft, offer.state], [{ name: 'Ada Lovelace', address: 'ada@' + domain }, { name: MAILBOX }, SUBJECT, BODY, 'ada-lovelace-v1', 'offered']);
  assert.deepEqual([offer.actor, offer.place, offer.thread, offer.signed, offer.sandbox], [REP, PLACE, undefined, undefined, undefined]);
  assert.match(offer.id, /^[a-f0-9]{24}$/);
  assert.equal(mail.writes().length, 0);
  assert.deepEqual(await readOffer(offer.id), offer);

  // Someone else, another conversation, and a press Slack sent without its id: nothing is written.
  assert.equal((await actOnOffer(offer.id, press({ userId: 'U0OTHER001' }), deps)).kind, 'not_yours');
  assert.equal((await actOnOffer(offer.id, press({ teamId: 'T0ELSEWHERE' }), deps)).kind, 'not_yours');
  assert.equal((await actOnOffer(offer.id, press({ channelId: 'C0ELSEWHERE' }), deps)).kind, 'closed');
  assert.equal((await actOnOffer('f'.repeat(24), press(), deps)).kind, 'closed');
  assert.equal((await actOnOffer('../accounts/x', press(), deps)).kind, 'closed');
  const unnamed = await actOnOffer(offer.id, press({ click: undefined }), deps);
  assert.deepEqual([unnamed.kind, /could not be told from a repeat/.test(unnamed.why)], ['again', true]);
  assert.deepEqual([mail.writes().length, (await readOffer(offer.id)).state], [0, 'offered']);

  // The rep's own press. The mailbox is asked for again before the write, and the review is told it is
  // taken before anything leaves.
  const seen = [];
  const sent = press();
  const done = await actOnOffer(offer.id, sent, { ...deps, claimed: async (held) => seen.push([held.state, held.act, mail.writes().length]) });
  assert.deepEqual([done.kind, done.offer.state, done.offer.result.id], ['done', 'sent', 'gmail-1']);
  assert.deepEqual(seen, [['working', 'send', 0]]);
  assert.deepEqual(mail.asked.at(-1), [REP, { fresh: true }]);
  assert.equal(mail.writes().length, 1);
  const [, mime, threadId] = mail.writes()[0];
  assert.equal(threadId, undefined);
  assert.match(headers(mime), new RegExp(`^From: ${MAILBOX}\\r\\nTo: ada@${domain}\\r\\nSubject: ${SUBJECT}\\r\\nMIME-Version: 1\\.0\\r\\nContent-Type: multipart/alternative`));
  assert.doesNotMatch(headers(mime), /In-Reply-To|References|Cc:|Bcc:/);
  assert.equal((await readOffer(offer.id)).state, 'sent');

  // The same click delivered again does nothing and says nothing. A new press finds it sent.
  assert.equal((await actOnOffer(offer.id, sent, deps)).kind, 'repeat');
  const later = await actOnOffer(offer.id, press(), deps);
  assert.deepEqual([later.kind, later.offer.state], ['state', 'sent']);
  assert.equal((await actOnOffer(offer.id, press({ act: 'discard' }), deps)).kind, 'state');
  assert.equal(mail.writes().length, 1);

  // A second review of the same draft, for the same rep or another one: the same words do not reach the
  // same address twice.
  const second = await offered({ domain, channel: 'email' }, deps);
  assert.notEqual(second.id, offer.id);
  const blocked = await actOnOffer(second.id, press(), deps);
  assert.deepEqual([blocked.kind, /This exact email was already sent to Ada Lovelace\. Nothing was sent again\./.test(blocked.why)], ['closed', true]);
  const other = { teamId: REP.teamId, userId: 'U0OTHER001' };
  const theirs = (await prepareOffer({ domain, channel: 'email' }, other, PLACE, deps)).offer;
  const blockedToo = await actOnOffer(theirs.id, press({ userId: other.userId }), deps);
  assert.match(blockedToo.why, /already sent to Ada Lovelace by <@U0REP00001>/);
  assert.equal(mail.writes().length, 1);
  assert.deepEqual([(await readOffer(second.id)).state, (await readOffer(second.id)).result.detail], ['closed', 'already sent']);

  // Two deliveries of one press that land together write once between them.
  const racing = 'race.example';
  await drafted(racing);
  const both = gmail();
  const raced = await offered({ domain: racing, channel: 'email' }, { settings: settings(), mailbox: both.mailbox });
  const one = press();
  const outcomes = await Promise.all([actOnOffer(raced.id, one, { settings: settings(), mailbox: both.mailbox }), actOnOffer(raced.id, one, { settings: settings(), mailbox: both.mailbox })]);
  assert.deepEqual(outcomes.map((outcome) => outcome.kind).sort(), ['done', 'repeat']);
  assert.equal(both.writes().length, 1);
});

test('a refusal writes nothing and can be pressed again, and an answer that confirms nothing is never tried again', async () => {
  const domain = 'refused.example';
  await drafted(domain);
  let answer = { ok: false, outcome: 'refused', detail: 'Daily sending limit reached.' };
  const mail = gmail({ write: () => answer });
  const deps = { settings: settings(), mailbox: mail.mailbox };
  const offer = await offered({ domain, channel: 'email' }, deps);

  const first = press();
  const refused = await actOnOffer(offer.id, first, deps);
  assert.deepEqual([refused.kind, refused.offer.state, refused.offer.act, refused.offer.claim], ['again', 'offered', undefined, undefined]);
  assert.match(refused.why, /^Gmail did not take it, so nothing was sent: Daily sending limit reached\.$/);
  assert.equal(mail.writes().length, 1);
  // The refused click is not tried again by its own repeat. The rep's next press is.
  assert.equal((await actOnOffer(offer.id, first, deps)).kind, 'repeat');
  assert.equal(mail.writes().length, 1);
  answer = { ok: true, id: 'gmail-2' };
  const again = await actOnOffer(offer.id, press(), deps);
  assert.deepEqual([again.kind, again.offer.state, mail.writes().length], ['done', 'sent', 2]);

  // Gmail no longer accepts the sign-in at the write itself: nothing was written, and the rep signs in.
  const expired = 'expired-grant.example';
  await drafted(expired);
  const lapsed = gmail({ write: () => ({ ok: false, outcome: 'signin', detail: 'Gmail did not accept the sign-in.' }) });
  const lapsedDeps = { settings: settings(), mailbox: lapsed.mailbox };
  const waiting = await offered({ domain: expired, channel: 'email' }, lapsedDeps);
  const asked = await actOnOffer(waiting.id, press(), lapsedDeps);
  assert.deepEqual([asked.kind, asked.offer.state], ['signin', 'offered']);

  // No answer, a server error, an answer with no id, or a write that throws: it may have gone.
  for (const [index, write] of [() => ({ ok: false, outcome: 'unknown', detail: 'Gmail did not answer.' }), () => Promise.reject(new Error('socket hang up'))].entries()) {
    const unsure = `unsure-${index}.example`;
    await drafted(unsure);
    const silent = gmail({ write });
    const silentDeps = { settings: settings(), mailbox: silent.mailbox };
    const doubtful = await offered({ domain: unsure, channel: 'email' }, silentDeps);
    const unknown = await actOnOffer(doubtful.id, press(), silentDeps);
    assert.deepEqual([unknown.kind, unknown.offer.state], ['unconfirmed', 'unconfirmed']);
    // Not from this review, and not from a new one of the same draft.
    const pressedAgain = await actOnOffer(doubtful.id, press(), silentDeps);
    assert.deepEqual([pressedAgain.kind, pressedAgain.offer.state], ['state', 'unconfirmed']);
    const anew = await offered({ domain: unsure, channel: 'email' }, silentDeps);
    const held = await actOnOffer(anew.id, press(), silentDeps);
    assert.deepEqual([held.kind, /was never confirmed, so it is not sent again from here\. Check Gmail first\./.test(held.why)], ['closed', true]);
    assert.equal(silent.writes().length, 1);
  }

  // A press that died after taking the review reads as not confirmed once no request could still be at work.
  const working = { ...offer, state: 'working', claim: { by: 'x', at: new Date(Date.now() - WORKING_MS - 1000).toISOString() } };
  assert.equal(asRead(working).state, 'unconfirmed');
  assert.equal(asRead({ ...working, claim: { by: 'x', at: new Date().toISOString() } }).state, 'working');
});

test('a review that no longer shows what would go is closed, and nothing is sent', async () => {
  const domain = 'moved-on.example';
  await drafted(domain);
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox };

  // A newer version of the draft.
  const old = await offered({ domain, channel: 'email' }, deps);
  await save(domain);
  const superseded = await actOnOffer(old.id, press(), deps);
  assert.deepEqual([superseded.kind, /has changed since this review, so nothing was sent/.test(superseded.why)], ['closed', true]);
  // The review of the new version is the one that sends.
  const current = await offered({ domain, channel: 'email' }, deps);
  assert.equal(current.draft, 'ada-lovelace-v2');

  // Another address on file for the person.
  await store.updateAccount(domain, (account) => void (account.people['ada-lovelace'].email.value = 'a.lovelace@' + domain));
  assert.equal((await actOnOffer(current.id, press(), deps)).kind, 'closed');
  await store.updateAccount(domain, (account) => void (account.people['ada-lovelace'].email.value = 'ada@' + domain));

  // Another mailbox than the one the review showed.
  mail.box.address = 'someone.else@cognition.example';
  const switched = await actOnOffer(current.id, press(), deps);
  assert.deepEqual([switched.kind, /Gmail is now connected as someone\.else@cognition\.example, not as rep@cognition\.example/.test(switched.why)], ['closed', true]);
  mail.box.address = MAILBOX;

  // The rep's sign-in is gone by the time they press: nothing is written, and the review stands.
  mail.box.connected = false;
  const signedOut = await actOnOffer(current.id, press(), deps);
  assert.deepEqual([signedOut.kind, signedOut.offer.state], ['signin', 'offered']);
  mail.box.connected = true;

  // More than a day old.
  const stale = await actOnOffer(current.id, press(), { ...deps, now: () => Date.now() + OFFER_TTL_MS + 60_000 });
  assert.deepEqual([stale.kind, /more than a day old/.test(stale.why)], ['closed', true]);

  // Sending switched off on this server: the email can still be saved to the rep's own drafts.
  const off = { ...deps, settings: settings({ sendEmail: false }) };
  const refused = await actOnOffer(current.id, press(), off);
  assert.deepEqual([refused.kind, /not switched on for this server/.test(refused.why)], ['again', true]);
  assert.equal(mail.writes().length, 0);
  const saved = await actOnOffer(current.id, press({ act: 'save' }), off);
  assert.deepEqual([saved.kind, saved.offer.state, mail.writes().map(([name]) => name)], ['done', 'saved', ['saveDraft']]);
  // And the same draft is not saved to the same mailbox twice.
  const twice = await offered({ domain, channel: 'email' }, off);
  assert.match((await actOnOffer(twice.id, press({ act: 'save' }), off)).why, /already in your Gmail drafts/);
  assert.equal(mail.writes().length, 1);

  // Discarded by the rep.
  const unwanted = await offered({ domain, channel: 'email' }, deps);
  const discarded = await actOnOffer(unwanted.id, press({ act: 'discard' }), deps);
  assert.deepEqual([discarded.kind, discarded.why], ['closed', 'Discarded. Nothing was sent.']);
  assert.deepEqual([(await actOnOffer(unwanted.id, press(), deps)).kind, mail.writes().length], ['state', 1]);

  // Nothing to make a review from: no draft, nobody to address, no mailbox.
  await researched('undrafted.example');
  const none = await prepareOffer({ domain: 'undrafted.example', channel: 'email' }, REP, PLACE, deps);
  assert.deepEqual([none.ok, none.reason, /No draft is saved for undrafted\.example/.test(none.note)], [false, 'no_draft', true]);
  assert.equal((await prepareOffer({ domain: 'never-researched.example', channel: 'email' }, REP, PLACE, deps)).reason, 'no_draft');
  await save(domain, { person: 'grace-hopper' });
  const unaddressed = await prepareOffer({ domain, channel: 'email', person: 'grace-hopper' }, REP, PLACE, deps);
  assert.deepEqual([unaddressed.reason, /No work email at moved-on\.example is on file for Grace Hopper/.test(unaddressed.note)], ['no_address', true]);
  assert.equal((await prepareOffer({ domain, channel: 'linkedin', person: 'grace-hopper' }, REP, PLACE, { ...deps, seat: linkedin().seatOf })).reason, 'no_address');
  mail.box.connected = false;
  assert.equal((await prepareOffer({ domain, channel: 'email', person: 'ada-lovelace' }, REP, PLACE, deps)).reason, 'not_connected');
  // With nobody named, the review is of the account's most recent draft, which is now the one to Grace.
  assert.equal((await prepareOffer({ domain, channel: 'email' }, REP, PLACE, deps)).reason, 'no_address');
  // A mailbox this server does not send from is named to nobody but the rep.
  const elsewhere = await prepareOffer({ domain, channel: 'email', person: 'ada-lovelace' }, REP, PLACE, { ...deps, mailbox: async () => ({ ok: false, reason: 'not_allowed', address: 'rep@gmail.example' }) });
  assert.deepEqual([elsewhere.reason, elsewhere.address, elsewhere.note.includes('gmail.example')], ['not_allowed', 'rep@gmail.example', false]);
});

test('a draft Prose wrote is put in a review to send as it wrote it, with no check between, and only the rep’s press on the latest version sends it', async () => {
  const domain = 'unprocessed.example';
  await researched(domain);
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox, seat: linkedin().seatOf };
  // No review is made on either channel, and what the agent is handed holds none of the draft's words.
  const none = async (why) => {
    for (const channel of ['email', 'linkedin']) {
      const refused = await prepareOffer({ domain, channel }, REP, PLACE, deps);
      assert.deepEqual([refused.ok, refused.reason, why.test(refused.note)], [false, 'no_draft', true], channel + ': ' + refused.note);
      assert.doesNotMatch(JSON.stringify(refused), /Java 8|Itaú|libraries/);
    }
  };
  const key = { PROSE_API_KEY: 'test-key' };
  const down = async () => new Response('no', { status: 503 });

  // With Prose not set up, or not answering, nothing is written: no version is saved, so there is no
  // draft at all, and no model's words stand in for one.
  const unasked = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF] }, { knowledge });
  assert.deepEqual([unasked.written, unasked.saved, unasked.processing], [false, false, 'skipped']);
  const unanswered = await write(domain, {}, { env: key, http: down });
  assert.deepEqual([unanswered.written, unanswered.processing, unanswered.detail], [false, 'failed', 'Prose answered 503.']);
  await none(/^No draft is saved for unprocessed\.example/);
  assert.equal(mail.calls.length, 0);

  // Prose wrote it, and that is the copy from the write that saved it: the answer holds it, citing the
  // finding its brief held and the source to read it beside. Nothing stands between the write and a
  // review, on either channel, and making a review sent nothing.
  const made = await write(domain);
  assert.deepEqual([made.written, made.saved, made.id, made.processing, made.copy], [true, true, 'ada-lovelace-v1', 'written', { subject: SUBJECT, body: BODY, linkedin: NOTE }]);
  assert.deepEqual([made.findings, made.references.map((entry) => [entry.finding, entry.url])], [[JAVA], [[JAVA, finding.sources[0].url]]]);
  const offer = await offered({ domain, channel: 'email' }, deps);
  assert.deepEqual([offer.draft, offer.subject, offer.text, offer.state], ['ada-lovelace-v1', SUBJECT, BODY, 'offered']);
  assert.equal((await offered({ domain, channel: 'linkedin' }, deps)).text, NOTE);
  assert.equal(mail.writes().length, 0);

  // A newer version closes that review, and nothing is sent from it: not the newer text, and not the
  // earlier copy the rep was shown. The review of the newer version shows that version's words, and the
  // rep's own press on it is what sends, once.
  const NEXT = BODY.replace('Worth 20 minutes', 'Open to 20 minutes');
  const reworded = { env: key, http: async (_url, init) => Response.json({ choices: [{ message: { content: /LinkedIn/.test(JSON.parse(init.body).messages[0].content) ? NOTE : SUBJECT + '\n\n' + NEXT } }] }) };
  const next = await write(domain, {}, reworded);
  assert.deepEqual([next.id, next.processing, next.copy.body], ['ada-lovelace-v2', 'written', NEXT]);
  const closed = await actOnOffer(offer.id, press(), deps);
  assert.deepEqual([closed.kind, /has changed since this review, so nothing was sent/.test(closed.why), mail.writes().length], ['closed', true, 0]);
  const current = await offered({ domain, channel: 'email' }, deps);
  assert.deepEqual([current.draft, current.text, mail.writes().length], ['ada-lovelace-v2', NEXT, 0]);
  assert.equal((await actOnOffer(current.id, press({ userId: 'U0OTHER001' }), deps)).kind, 'not_yours');
  assert.equal(mail.writes().length, 0);
  const sent = await actOnOffer(current.id, press(), deps);
  assert.deepEqual([sent.kind, sent.offer.state, sent.offer.text, mail.writes().length], ['done', 'sent', NEXT, 1]);

  // A version saved while the outreach agent still reviewed Prose’s text is read like any other Prose
  // wrote, whatever that review recorded then: a part it rejected is the text Prose wrote, and so is a
  // part it corrected. The text it put in that part's place stays on the record and is not read, for the
  // readback or for a review to send. Nothing is rewritten on the record to read it so.
  const then = 'reviewed-then.example';
  await drafted(then);
  const file = join(process.env.ACCOUNT_STORE_DIR, 'outreach', then + '.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  const fixedNote = NOTE.replace('your post on', 'your engineering blog on');
  Object.assign(record.drafts[0].written, { review: { at, email: { decision: 'reject', reason: 'It says the move is finished, and the source says it is still under way.' }, linkedin: { decision: 'correct', reason: 'The source is the company’s engineering blog, and not a post of hers.' } }, linkedin: fixedNote });
  writeFileSync(file, JSON.stringify(record));
  const original = readFileSync(file, 'utf8');
  const [stood] = (await outreach.outreachReadback(then)).drafts;
  assert.notEqual(fixedNote, NOTE);
  assert.deepEqual([stood.processing.state, stood.copy], ['written', { subject: SUBJECT, body: BODY, linkedin: NOTE }]);
  const earlier = await offered({ domain: then, channel: 'email' }, deps);
  assert.deepEqual([earlier.draft, earlier.subject, earlier.text], ['ada-lovelace-v1', SUBJECT, BODY]);
  assert.equal((await offered({ domain: then, channel: 'linkedin' }, deps)).text, NOTE);
  assert.equal(readFileSync(file, 'utf8'), original);
});

test('a recommendation without a findings list keeps its draft key and loses sendable copy when withdrawn', async () => {
  const domain = 'legacy-advice.example';
  await researched(domain);
  const advice = { person: 'ada-lovelace', message: 'Ask Ada about the Java services.', at, runId: 'run' };
  await store.updateAccount(domain, (account) => { account.additionalOutreach = [null, { person: advice.person }, advice]; });
  const own = await save(domain);
  const selected = (await outreach.outreachBrief(domain, advice.person)).recommended;
  assert.deepEqual(selected.findings, []);
  const written = await save(domain, { recommendationVersion: selected.version });
  const history = async () => (await outreach.outreachReadback(domain)).drafts;
  const [current] = await history();
  assert.equal(current.recommendationKey, JSON.stringify([advice.person, advice.message, null, '', '']));
  assert.equal(current.copy.body, BODY);

  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox };
  const offer = await offered({ domain, channel: 'email', person: advice.person, draft: written.id }, deps);
  await store.updateAccount(domain, (account) => { delete account.additionalOutreach; });
  const [replaced, unscoped] = await history();
  assert.deepEqual([replaced.id, replaced.copy, unscoped.id, unscoped.copy.body], [written.id, undefined, own.id, BODY]);
  assert.match(replaced.replaced, /recommendation/);
  assert.equal((await actOnOffer(offer.id, press(), deps)).kind, 'closed');
  assert.deepEqual(mail.writes(), []);
});

test('a version saved the earlier way is sent only where its own record shows it came through then, and one that did not is replaced by a version Prose writes', async () => {
  const domain = 'before-prose.example';
  await drafted(domain);
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox, seat: linkedin().seatOf };
  // The same version as a record from before Prose wrote the copy holds one: a model's draft, with what
  // Prose did when it was asked to reword it. Here Prose returned both parts as written, so the version
  // came through the check required then. It is still the copy, and a review can be made of it.
  const file = join(process.env.ACCOUNT_STORE_DIR, 'outreach', domain + '.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  delete record.drafts[0].written;
  record.drafts[0].polish = { provider: 'Prose', status: 'kept', at, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } } };
  writeFileSync(file, JSON.stringify(record));
  const offer = await offered({ domain, channel: 'email' }, deps);
  assert.deepEqual([offer.draft, offer.text], ['ada-lovelace-v1', BODY]);

  // And as a record from before any of it: the draft as a model wrote it, and no record of Prose at all.
  // A rep could read and copy such a version then, and a review of it could be waiting.
  delete record.drafts[0].polish;
  writeFileSync(file, JSON.stringify(record));
  const original = readFileSync(file, 'utf8');

  // Nothing the review shows has moved: it is the latest version, to the same address, with the same
  // text. It never came through, so the press writes nothing, to send or to save.
  const held = await actOnOffer(offer.id, press(), deps);
  assert.deepEqual([held.kind, /nothing was sent/.test(held.why)], ['closed', true]);
  assert.equal((await actOnOffer(offer.id, press({ act: 'save' }), deps)).kind, 'closed');
  // No new review is made of it on either channel, and the answer holds none of its words.
  for (const channel of ['email', 'linkedin']) {
    const refused = await prepareOffer({ domain, channel }, REP, PLACE, deps);
    assert.deepEqual([refused.ok, /^The latest draft to Ada Lovelace has not come through its review, so it has no copy to send\. It was saved before Prose processed every draft/.test(refused.note)], [false, true], channel + ': ' + refused.note);
    assert.doesNotMatch(JSON.stringify(refused), /Java 8|Itaú|libraries/);
  }
  // The original is as it was saved: refusing it rewrote nothing.
  assert.deepEqual([mail.writes().length, (await readOffer(offer.id)).state, readFileSync(file, 'utf8') === original], [0, 'offered', true]);

  // Nothing brings it through now: Prose is no longer asked to reword a draft. A new version takes its
  // place, which Prose writes. The review made of the earlier one stays closed, and the earlier record
  // is as it was.
  const replacement = await write(domain);
  assert.deepEqual([replacement.id, replacement.processing], ['ada-lovelace-v2', 'written']);
  assert.equal((await actOnOffer(offer.id, press(), deps)).kind, 'closed');
  const kept = JSON.parse(readFileSync(file, 'utf8')).drafts[0];
  assert.deepEqual([mail.writes().length, kept.email.body, kept.linkedin, kept.written, kept.polish], [0, BODY, NOTE, undefined, undefined]);

  // The new version is the copy as Prose wrote it. A review of it shows exactly what would go, and one
  // press sends it once.
  const fresh = await offered({ domain, channel: 'email' }, deps);
  assert.deepEqual([fresh.draft, fresh.text], ['ada-lovelace-v2', BODY]);
  const sent = await actOnOffer(fresh.id, press(), deps);
  assert.deepEqual([sent.kind, sent.offer.state, mail.writes().length], ['done', 'sent', 1]);
});

test('an email goes as a reply in the conversation the mailbox already has, unless the rep asks for a new one', async () => {
  const domain = 'thread.example';
  await drafted(domain);
  const thread = { id: 'thread-1', subject: 'Platform plans', messageId: '<m1@mail.example>', references: '<m0@mail.example>', at: '2026-12-03T10:00:00.000Z' };
  const mail = gmail({ thread, signature: '<div>Rep Example</div>' });
  const deps = { settings: settings(), mailbox: mail.mailbox };

  const reply = await offered({ domain, channel: 'email' }, deps);
  assert.deepEqual([reply.thread, reply.subject, reply.signed, reply.text], [thread, 'Re: Platform plans', true, BODY]);
  assert.deepEqual(mail.calls[0], ['latestThread', 'ada@' + domain]);

  // The conversation has a newer message by the time the rep presses: the reply would go under the wrong one.
  mail.box.thread = { ...thread, messageId: '<m2@mail.example>' };
  const moved = await actOnOffer(reply.id, press(), deps);
  assert.deepEqual([moved.kind, /has a newer message than the one this review replies to, so nothing was sent/.test(moved.why), mail.writes().length], ['closed', true, 0]);
  mail.box.thread = thread;

  // Unchanged, it is sent into that conversation, under that message.
  const sent = await actOnOffer(reply.id, press(), deps);
  assert.deepEqual([sent.kind, sent.offer.state], ['done', 'sent']);
  const [, mime, threadId] = mail.writes()[0];
  assert.equal(threadId, 'thread-1');
  assert.match(headers(mime), /\r\nSubject: Re: Platform plans\r\n/);
  assert.match(headers(mime), /\r\nIn-Reply-To: <m1@mail\.example>\r\nReferences: <m0@mail\.example>\r\n <m1@mail\.example>\r\n/);

  // "New email instead" turns a reply into a new email with the draft's own subject, before anything is sent.
  const fresh = 'fresh.example';
  await drafted(fresh);
  const box = gmail({ thread });
  const freshDeps = { settings: settings(), mailbox: box.mailbox };
  const offer = await offered({ domain: fresh, channel: 'email' }, freshDeps);
  const changed = await actOnOffer(offer.id, press({ act: 'fresh', click: undefined }), freshDeps);
  assert.deepEqual([changed.kind, changed.offer.thread, changed.offer.subject, changed.offer.state], ['changed', undefined, SUBJECT, 'offered']);
  assert.equal((await actOnOffer(offer.id, press({ act: 'fresh' }), freshDeps)).kind, 'state');
  assert.equal((await actOnOffer(offer.id, press(), freshDeps)).kind, 'done');
  assert.equal(box.writes()[0][2], undefined);
  assert.doesNotMatch(headers(box.writes()[0][1]), /In-Reply-To/);
  // Asked for as a new email from the start, the mailbox is not searched at all.
  const direct = 'direct.example';
  await drafted(direct);
  const unsearched = gmail({ thread });
  const plain = await offered({ domain: direct, channel: 'email', fresh: true }, { settings: settings(), mailbox: unsearched.mailbox });
  assert.deepEqual([plain.thread, plain.subject, unsearched.calls.length], [undefined, SUBJECT, 0]);

  // With a sandbox address set, every email goes there and the review says so.
  const sandboxed = await offered({ domain: direct, channel: 'email', fresh: true }, { settings: settings({ sandbox: { email: 'tester@cognition.example' } }), mailbox: unsearched.mailbox });
  assert.deepEqual([sandboxed.to, sandboxed.sandbox], [{ name: 'Ada Lovelace', address: 'tester@cognition.example' }, true]);
  // A review made with the sandbox on is not sent once it is off, and the other way round.
  assert.equal((await actOnOffer(sandboxed.id, press(), { settings: settings(), mailbox: unsearched.mailbox })).kind, 'closed');
  assert.equal(unsearched.writes().length, 0);
});

test('a LinkedIn note goes from the rep’s own account, as an invite once to a profile or as a message', async () => {
  const domain = 'linkedin.example';
  await drafted(domain);
  const account = linkedin();
  const deps = { settings: settings(), seat: account.seatOf, mailbox: gmail().mailbox };
  const PROFILE = 'https://www.linkedin.com/in/ada-linkedin';
  assert.equal(profileOf(domain), PROFILE);

  // Switched off, there is no review at all.
  const off = await prepareOffer({ domain, channel: 'linkedin' }, REP, PLACE, { ...deps, settings: settings({ sendLinkedin: false }) });
  assert.deepEqual([off.ok, off.reason], [false, 'off']);
  for (const reason of ['not_configured', 'not_connected', 'error']) assert.equal((await prepareOffer({ domain, channel: 'linkedin' }, REP, PLACE, { ...deps, seat: async () => ({ ok: false, reason }) })).reason, reason);

  // The person is the record's, with the title the record holds for them, at the profile on file. The
  // words are the saved note. Nothing of it comes from the ask, which named an account and a channel.
  const offer = await offered({ domain, channel: 'linkedin' }, deps);
  assert.deepEqual([offer.to, offer.from, offer.text, offer.subject], [{ name: 'Ada Lovelace', title: 'VP Engineering', address: PROFILE }, { name: 'Rep Example', account: 'acc_rep00001' }, NOTE, undefined]);
  // With no kind named it is the saved note, of the latest version. How the rep's account stands to her
  // was read as that account, and making the review wrote nothing.
  assert.deepEqual([offer.kind, offer.draft, offer.relation, account.reads], ['note', 'ada-lovelace-v1', 'not_connected', [['member', 'acc_rep00001', 'ada-linkedin']]]);
  assert.equal(account.calls.length, 0);
  // An email press on a LinkedIn review is not a press on it. Neither is a message: a note is a note.
  assert.equal((await actOnOffer(offer.id, press({ act: 'send' }), deps)).kind, 'closed');
  assert.equal((await actOnOffer(offer.id, press({ act: 'message' }), deps)).kind, 'closed');
  assert.equal(account.calls.length, 0);

  // The invite goes from the rep's account to the profile's public name, with the saved note.
  const invited = await actOnOffer(offer.id, press({ act: 'invite' }), deps);
  assert.deepEqual([invited.kind, invited.offer.state, invited.offer.act], ['done', 'sent', 'invite']);
  assert.deepEqual(account.calls, [['invite', 'acc_rep00001', 'ada-linkedin', NOTE]]);
  // One invite from one account to one profile, whatever a later review says.
  await save(domain);
  const next = await offered({ domain, channel: 'linkedin' }, deps);
  const blocked = await actOnOffer(next.id, press({ act: 'invite' }), deps);
  assert.deepEqual([blocked.kind, /An invite to Ada Lovelace was already sent from this LinkedIn account/.test(blocked.why), account.calls.length], ['closed', true, 1]);

  // As a message, when that is what was asked for, to someone the rep's account is connected with.
  account.seat.relation = 'connected';
  const third = await offered({ domain, channel: 'linkedin', kind: 'message' }, deps);
  assert.deepEqual([third.kind, third.relation], ['message', 'connected']);
  // A message is a message: it does not go as an invitation.
  assert.equal((await actOnOffer(third.id, press({ act: 'invite' }), deps)).kind, 'closed');
  const messaged = await actOnOffer(third.id, press({ act: 'message' }), deps);
  assert.deepEqual([messaged.kind, messaged.offer.act, account.calls.at(-1)], ['done', 'message', ['message', 'acc_rep00001', 'ada-linkedin', NOTE]]);

  // The same person on another account's record is the same profile. The words that reached her once do
  // not reach her again, and neither does a second invite from the same LinkedIn account.
  const twin = 'linkedin-twin.example';
  await drafted(twin);
  await store.updateAccount(twin, (record) => void (record.people['ada-lovelace'].linkedinUrl = PROFILE));
  const sameWords = await actOnOffer((await offered({ domain: twin, channel: 'linkedin', kind: 'message' }, deps)).id, press({ act: 'message' }), deps);
  assert.deepEqual([sameWords.kind, /This exact message was already sent to Ada Lovelace\. Nothing was sent again\./.test(sameWords.why)], ['closed', true]);
  const sameInvite = await actOnOffer((await offered({ domain: twin, channel: 'linkedin' }, deps)).id, press({ act: 'invite' }), deps);
  assert.deepEqual([sameInvite.kind, /An invite to Ada Lovelace was already sent from this LinkedIn account/.test(sameInvite.why), account.calls.length], ['closed', true, 2]);

  // LinkedIn says no: nothing went, the review stands, and it does not go the other way in its place.
  const refusing = linkedin({ relation: 'unknown', write: (kind) => (kind === 'message' ? { ok: false, outcome: 'refused', detail: 'You are not connected with them on LinkedIn, so a message cannot be sent.' } : { ok: true, id: 'li-2' }) });
  const other = 'linkedin-refused.example';
  await drafted(other);
  const otherDeps = { settings: settings(), seat: refusing.seatOf };
  const choice = await offered({ domain: other, channel: 'linkedin', kind: 'message' }, otherDeps);
  const no = await actOnOffer(choice.id, press({ act: 'message' }), otherDeps);
  assert.deepEqual([no.kind, no.offer.state, /^LinkedIn did not take it, so nothing was sent: You are not connected/.test(no.why)], ['again', 'offered', true]);
  assert.equal((await actOnOffer(choice.id, press({ act: 'invite' }), otherDeps)).kind, 'closed');
  assert.deepEqual(refusing.calls.map(([name]) => name), ['message']);

  // Another LinkedIn account than the one the review showed, or sending switched off since.
  const last = 'linkedin-changed.example';
  await drafted(last);
  const mine = linkedin();
  const mineDeps = { settings: settings(), seat: mine.seatOf };
  const shown = await offered({ domain: last, channel: 'linkedin' }, mineDeps);
  assert.equal((await actOnOffer(shown.id, press({ act: 'invite' }), { ...mineDeps, settings: settings({ sendLinkedin: false }) })).kind, 'again');
  assert.equal((await actOnOffer(shown.id, press({ act: 'invite' }), { ...mineDeps, seat: async () => ({ ok: false, reason: 'not_connected' }) })).kind, 'again');
  mine.seat.name = 'Somebody Else';
  const swapped = await actOnOffer(shown.id, press({ act: 'invite' }), mineDeps);
  assert.deepEqual([swapped.kind, /is not the one this review showed, so nothing was sent/.test(swapped.why), mine.calls.length], ['closed', true, 0]);
});

test('on LinkedIn an ask names a kind, a person on the record and at most one post: the words are the saved copy or none, and nobody else is written to', async () => {
  const domain = 'linkedin-kinds.example';
  await drafted(domain);
  const PROFILE = profileOf(domain);
  const SLUG = 'ada-linkedin-kinds';
  const ACTIVITY = '7300000000000000001';
  const LINK = `https://www.linkedin.com/feed/update/urn:li:activity:${ACTIVITY}/`;
  // The post that link names, as the rep's account sees it: Ada's own.
  const hers = { id: 'post-1', url: LINK, excerpt: 'We are retiring every Java 8 service.', author: { name: 'Ada Lovelace', slug: SLUG }, canComment: true };
  const account = linkedin({ post: hers });
  const deps = { settings: settings(), seat: account.seatOf };
  const ADA = { name: 'Ada Lovelace', title: 'VP Engineering', address: PROFILE };
  const refusal = async (ask) => {
    const prepared = await prepareOffer({ domain, channel: 'linkedin', ...ask }, REP, PLACE, deps);
    assert.equal(prepared.ok, false, JSON.stringify(ask));
    return prepared;
  };

  // Words, a recipient or an address put into an ask are not read, and a link is not read for a note.
  const stuffed = await offered({ domain, channel: 'linkedin', text: 'Words a model wrote.', message: 'Words a model wrote.', to: { name: 'Mallory', address: 'https://www.linkedin.com/in/mallory' }, address: 'https://www.linkedin.com/in/mallory', post: LINK }, deps);
  assert.deepEqual([stuffed.kind, stuffed.text, stuffed.to, stuffed.post], ['note', NOTE, ADA, undefined]);
  assert.equal(account.reads.filter(([name]) => name === 'post').length, 0);
  // `person` chooses among the published people on the record and nothing else: a stranger, or an
  // address in its place, is nobody.
  for (const person of ['Mallory Stranger', 'https://www.linkedin.com/in/mallory']) assert.equal((await refusal({ kind: 'connect', person })).reason, 'no_person', person);

  // An invitation with no note: a person on the record, and no words, no draft and no subject.
  const connect = await offered({ domain, channel: 'linkedin', kind: 'connect', person: 'Ada' }, deps);
  assert.deepEqual([connect.kind, connect.person, connect.to, connect.text, connect.draft, connect.subject, connect.relation], ['connect', 'ada-lovelace', ADA, '', undefined, undefined, 'not_connected']);
  // It can go only as an invitation, and the request is handed no note.
  assert.equal((await actOnOffer(connect.id, press({ act: 'message' }), deps)).kind, 'closed');
  assert.equal(account.calls.length, 0);
  const invited = await actOnOffer(connect.id, press({ act: 'invite' }), deps);
  assert.deepEqual([invited.kind, invited.offer.act, account.calls], ['done', 'invite', [['invite', 'acc_rep00001', SLUG, undefined]]]);
  // Nobody already connected, or already holding an invitation, is offered one with no note.
  account.seat.relation = 'connected';
  assert.equal((await refusal({ kind: 'connect', person: 'ada-lovelace' })).reason, 'already');
  account.seat.relation = 'pending';
  assert.equal((await refusal({ kind: 'connect', person: 'ada-lovelace' })).reason, 'pending');
  // A note or a message has words the rep asked to see, so its review is made however the two stand,
  // as the kind that was asked for. Whether it can go is the review's to say.
  for (const kind of ['note', 'message']) {
    const waiting = await offered({ domain, channel: 'linkedin', kind, person: 'ada-lovelace' }, deps);
    assert.deepEqual([waiting.kind, waiting.relation, waiting.text], [kind, 'pending', NOTE], kind);
  }
  account.seat.relation = 'not_connected';

  // A comment needs the address of one LinkedIn post. Anything else is no post, and LinkedIn is not
  // asked about it.
  for (const post of [undefined, `https://evil.example/feed/update/urn:li:activity:${ACTIVITY}/`, `https://linkedin.com.evil.example/feed/update/urn:li:activity:${ACTIVITY}/`, PROFILE, 'https://www.linkedin.com/feed/', 'javascript:alert(document.cookie)']) assert.equal((await refusal({ kind: 'comment', post })).reason, 'no_post', String(post));
  assert.equal(account.reads.filter(([name]) => name === 'post').length, 0);
  // The post is read as the rep's account, and has to be by the person the copy was written for, open
  // to their comments, and there.
  for (const [post, said] of [[{ ...hers, author: { name: 'Mallory', slug: 'mallory' } }, /That post is not by Ada Lovelace/], [{ ...hers, canComment: false }, /does not let the rep’s account comment/], [null, /could not be read/]]) {
    account.seat.post = post;
    const refused = await refusal({ kind: 'comment', post: LINK });
    assert.deepEqual([refused.reason, said.test(refused.note)], ['no_post', true], refused.note);
  }
  account.seat.post = hers;
  // The link as Slack hands it on. The review is of the saved copy under that one post, to nobody new.
  const comment = await offered({ domain, channel: 'linkedin', kind: 'comment', post: `<${LINK}|her post>` }, deps);
  assert.deepEqual([comment.kind, comment.text, comment.to, comment.post], ['comment', NOTE, ADA, { activity: ACTIVITY, url: LINK, author: 'Ada Lovelace', excerpt: hers.excerpt }]);
  assert.deepEqual(account.reads.at(-1), ['post', 'acc_rep00001', { activity: ACTIVITY }]);
  // It can go only as that comment: the saved words, under that post, held to her as its author.
  for (const act of ['invite', 'message', 'send']) assert.equal((await actOnOffer(comment.id, press({ act }), deps)).kind, 'closed', act);
  assert.equal(account.calls.length, 1);
  const posted = await actOnOffer(comment.id, press({ act: 'comment' }), deps);
  assert.deepEqual([posted.kind, posted.offer.act, account.calls.at(-1)], ['done', 'comment', ['comment', 'acc_rep00001', { activity: ACTIVITY }, NOTE, SLUG]]);
  // And once: the same words do not go under the same post again.
  const again = await actOnOffer((await offered({ domain, channel: 'linkedin', kind: 'comment', post: LINK }, deps)).id, press({ act: 'comment' }), deps);
  assert.deepEqual([again.kind, /This exact comment was already posted there/.test(again.why), account.calls.length], ['closed', true, 2]);

  // A version saved the earlier way that never came through has no copy, so while it is the latest
  // nothing that carries words is put in a review, whatever its kind. An invitation with no note carries
  // none, so it needs no copy.
  const file = join(process.env.ACCOUNT_STORE_DIR, 'outreach', domain + '.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  delete record.drafts.at(-1).written;
  writeFileSync(file, JSON.stringify(record));
  for (const ask of [{}, { kind: 'note' }, { kind: 'message' }, { kind: 'comment', post: LINK }]) {
    const refused = await refusal(ask);
    assert.deepEqual([refused.reason, /has not come through its review/.test(refused.note)], ['no_draft', true], JSON.stringify(ask));
    assert.doesNotMatch(JSON.stringify(refused), /Java 8|Itaú|stood out/);
  }
  const wordless = await offered({ domain, channel: 'linkedin', kind: 'connect', person: 'ada-lovelace' }, deps);
  assert.deepEqual([wordless.text, wordless.draft, account.calls.length], ['', undefined, 2]);

  // A version Prose writes takes its place, and its text is what each kind carries again.
  assert.equal((await write(domain)).id, 'ada-lovelace-v2');
  for (const ask of [{ kind: 'note' }, { kind: 'message' }, { kind: 'comment', post: LINK }]) {
    const shown = await offered({ domain, channel: 'linkedin', person: 'ada-lovelace', ...ask }, deps);
    assert.deepEqual([shown.kind, shown.draft, shown.text], [ask.kind, 'ada-lovelace-v2', NOTE], ask.kind);
  }
});

// ---------------------------------------------------------------- In Slack
function slackRecorder(answer = () => undefined) {
  const calls = [];
  let posts = 0;
  const call = async (operation, body) => {
    const sent = { operation, ...structuredClone(body) };
    calls.push(sent);
    return answer(sent) ?? { ok: true, ts: `1765250900.${String(++posts).padStart(6, '0')}` };
  };
  return { call, calls, last: () => calls.at(-1) };
}
const buttons = (message) => message.blocks.filter((block) => block.type === 'actions').flatMap((block) => block.elements);
const ids = (message) => buttons(message).map((element) => element.action_id);
const words = (message) => JSON.stringify(message.blocks);
const turn = (place, userId = REP.userId) => ({ authenticator: 'slack-webhook', attributes: { channel_id: place.channelId, thread_ts: place.threadTs, team_id: REP.teamId, user_id: userId } });
let threads = 0;
// A thread that holds an account's card, in a channel or in a direct conversation.
async function accountThread(domain, channelId = 'C0PILOT001') {
  const place = { channelId, threadTs: `1765251000.${String(++threads).padStart(6, '0')}` };
  const opened = await openAccount(slackRecorder().call, { ...place, teamId: REP.teamId, mentionTs: place.threadTs, userId: REP.userId }, domain);
  assert.equal(opened.posted, true);
  return place;
}

test('the review shows exactly what would go, with the controls that send it, to one rep', async () => {
  const offer = { v: 1, id: 'a'.repeat(24), channel: 'email', domain: 'card.example', person: 'ada-lovelace', draft: 'ada-lovelace-v1', actor: REP, place: PLACE, to: { name: 'Ada <!channel> Lovelace', address: 'ada@card.example' }, from: { name: MAILBOX }, subject: SUBJECT, text: BODY, state: 'offered', createdAt: at, updatedAt: at };
  const card = offerCard(offer, { sendEmail: true });
  assert.deepEqual(card.blocks.map((block) => block.type), ['section', 'section', 'section', 'actions']);
  assert.deepEqual(ids(card), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']);
  for (const element of buttons(card)) assert.equal(element.value, offer.id);
  // Who to, who from, the subject and the copy, word for word. The copy is plain text, so nothing in it
  // is read as markup, and a name from the record cannot open a mention.
  assert.equal(card.blocks[0].text.text, `*Email to Ada &lt;!channel&gt; Lovelace*  ·  ada@card.example\nFrom ${MAILBOX}`);
  assert.equal(card.blocks[1].text.text, '*Subject*  ' + SUBJECT);
  assert.deepEqual(card.blocks[2].text, { type: 'plain_text', text: BODY, emoji: false });
  // Slack asks once more before a send, and says from whom and to whom.
  const send = buttons(card)[0];
  assert.deepEqual([send.style, send.confirm.title.text, send.confirm.text.text, send.confirm.confirm.text], ['primary', 'Send this email?', `From ${MAILBOX} to ada@card.example.`, 'Send']);
  for (const element of buttons(card).slice(1)) assert.equal(element.confirm, undefined);

  // A reply says which conversation, offers a new email instead, and its signature and sandbox are said.
  const reply = offerCard({ ...offer, thread: { id: 't', subject: 'Platform plans', messageId: '<m1@x.example>', at: '2026-12-03T10:00:00.000Z' }, subject: 'Re: Platform plans', signed: true, sandbox: true }, { sendEmail: true }, 'Gmail did not take it, so nothing was sent: <quota>');
  assert.deepEqual(ids(reply), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_fresh', 'outreach_discard']);
  assert.equal(buttons(reply)[0].text.text, 'Send reply');
  assert.match(reply.blocks[0].text.text, /^\*Reply to .*\nFrom rep@cognition\.example, with your Gmail signature\nIn “Platform plans”, last message 3 Dec 2026\nSandbox: this goes to ada@card\.example, not to Ada/);
  assert.equal(reply.blocks[1].text.text, ':warning: Gmail did not take it, so nothing was sent: &lt;quota&gt;');
  // With sending off, the review can only save a draft.
  const off = offerCard(offer, { sendEmail: false });
  assert.deepEqual(ids(off), ['outreach_save', 'outreach_edit', 'outreach_discard']);
  assert.match(off.blocks[0].text.text, /Sending from Slack is off here/);

  // LinkedIn: the profile, the account it leaves from, the note, the one way a note goes, and its editor.
  const note = offerCard({ ...offer, channel: 'linkedin', to: { name: 'Ada Lovelace', address: 'https://www.linkedin.com/in/ada-lovelace' }, from: { name: 'Rep Example', account: 'acc_rep00001' }, subject: undefined, text: NOTE }, { sendEmail: true });
  assert.deepEqual(ids(note), ['outreach_invite', 'outreach_edit', 'outreach_discard']);
  assert.equal(note.blocks[0].text.text, '*LinkedIn note to Ada Lovelace*  ·  <https://www.linkedin.com/in/ada-lovelace|profile>\nFrom Rep Example');
  assert.deepEqual(note.blocks[1].text, { type: 'plain_text', text: NOTE, emoji: false });
  assert.match(buttons(note)[0].confirm.text.text, /^An invitation to connect, with this note, from Rep Example’s LinkedIn to Ada Lovelace\.$/);
  for (const element of buttons(note).slice(1)) assert.equal(element.confirm, undefined);

  // How it ended, and nothing of the copy once it has gone.
  const sent = stateCard({ ...offer, state: 'sent', act: 'send' });
  assert.match(sent.blocks[0].text.text, /^\*Email sent to Ada .*\nFrom rep@cognition\.example$/);
  assert.deepEqual(buttons(sent).map((element) => [element.action_id, element.url]), [['outreach_link', 'https://mail.google.com/mail/?authuser=rep%40cognition.example#sent']]);
  assert.match(stateCard({ ...offer, state: 'saved', act: 'save' }).blocks[0].text.text, /^\*Saved to your Gmail drafts\*.*Nothing was sent\.$/s);
  assert.match(stateCard({ ...offer, state: 'unconfirmed', act: 'send' }).blocks[0].text.text, /^:warning: \*Not confirmed\*\nGmail did not confirm the email to .* Check Sent in Gmail before you write to them again\. It is not sent again from here\.$/);
  assert.match(stateCard({ ...offer, channel: 'linkedin', state: 'sent', act: 'invite', from: { name: 'Rep Example' } }).blocks[0].text.text, /^\*Invite sent to .*\nFrom Rep Example on LinkedIn\.$/);
  for (const state of ['sent', 'saved', 'unconfirmed', 'working', 'closed']) assert.ok(!words(stateCard({ ...offer, state, act: 'send' })).includes('214 libraries'), state);
  for (const message of [card, reply, note, sent]) assert.doesNotMatch(words(message), /"type":"context"/);

  // In a channel only the rep sees it. In their own direct conversation it is an ordinary message.
  const slack = slackRecorder();
  assert.equal(await privately(slack.call, { channelId: 'C0PILOT001', threadTs: '1.2', userId: REP.userId }, card), true);
  assert.deepEqual([slack.last().operation, slack.last().user, slack.last().thread_ts, slack.last().channel], ['chat.postEphemeral', REP.userId, '1.2', 'C0PILOT001']);
  assert.equal(await privately(slack.call, { channelId: 'D0REPDM001', userId: REP.userId }, card), true);
  assert.deepEqual([slack.last().operation, slack.last().user, slack.last().thread_ts, slack.last().channel], ['chat.postMessage', undefined, undefined, 'D0REPDM001']);
  assert.equal(await privately(slackRecorder(() => ({ ok: false, error: 'channel_not_found' })).call, { channelId: 'C0GONE0001', userId: REP.userId }, card), false);
});

test('the agent can only have the rep who asked shown a review, in the thread’s own account', async () => {
  const domain = 'turn.example';
  await drafted(domain);
  const place = await accountThread(domain);
  const mail = gmail();
  const deps = { settings: settings(), mailbox: mail.mailbox, signIn: async () => ({ ok: true, url: 'https://vercel.example/connect/authorize?request=abc' }) };

  const slack = slackRecorder();
  const shown = await reviewFromTurn(slack.call, turn(place), { domain, channel: 'email' }, deps);
  // The review is the whole answer, in a channel too: the turn ends on it, and the agent is handed
  // nothing to say in the thread, where a line about a waiting review would outlast the review.
  assert.deepEqual([shown.posted, shown.silent], [true, true]);
  assert.match(shown.note, /where only they see it, and it is the whole answer\. Nothing has been sent: only the rep’s own press on the review sends, and you are not told whether they pressed, so never say that anything was sent\./);
  assert.doesNotMatch(shown.note, /\b(Say|Tell)\b/);
  // One message, to that rep alone, in the thread. Nothing was written to Gmail.
  assert.equal(slack.calls.length, 1);
  assert.deepEqual([slack.calls[0].operation, slack.calls[0].user, slack.calls[0].channel, slack.calls[0].thread_ts], ['chat.postEphemeral', REP.userId, place.channelId, place.threadTs]);
  assert.deepEqual(ids(slack.calls[0]), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']);
  const offer = await readOffer(buttons(slack.calls[0])[0].value);
  assert.deepEqual([offer.actor, offer.place, offer.text, offer.state], [REP, place, BODY, 'offered']);
  assert.equal(mail.writes().length, 0);
  // The address is in the review and never in what the agent is told.
  assert.ok(words(slack.calls[0]).includes('ada@' + domain) && !JSON.stringify(shown).includes('ada@'));

  // The rep is whoever's signed message started the turn.
  assert.deepEqual(turnActor(turn(place, 'U0OTHER001')), { teamId: REP.teamId, userId: 'U0OTHER001' });
  // Anything that is not a person's Slack message in the thread of this account shows nothing.
  const none = slackRecorder();
  for (const [auth, ask, said] of [
    [null, { domain, channel: 'email' }, /did not come from a person’s message in Slack/],
    [{ authenticator: 'vercel-oidc', attributes: turn(place).attributes }, { domain, channel: 'email' }, /did not come from a person’s message in Slack/],
    [turn({ channelId: place.channelId }), { domain, channel: 'email' }, /did not come from a person’s message in Slack/],
    [turn({ channelId: place.channelId, threadTs: '1765259999.000001' }), { domain, channel: 'email' }, /This thread has no account/],
    [turn(place), { domain: 'another.example', channel: 'email' }, /This thread belongs to turn\.example/],
  ]) {
    const refused = await reviewFromTurn(none.call, auth, ask, deps);
    assert.deepEqual([refused.posted, refused.silent, said.test(refused.note), /[Nn]othing was sent/.test(refused.note)], [false, false, true, true]);
  }
  assert.equal(none.calls.length, 0);
  // And nowhere the server does not answer.
  process.env.SLACK_ALLOWED_CHANNELS = 'C0SOMEWHERE';
  try {
    assert.match((await reviewFromTurn(none.call, turn(place), { domain, channel: 'email' }, deps)).note, /does not answer in that conversation/);
    assert.match((await connectFromTurn(none.call, turn(place), 'gmail', false, deps)).note, /does not answer in that conversation/);
  } finally {
    delete process.env.SLACK_ALLOWED_CHANNELS;
  }
  assert.equal(none.calls.length, 0);

  // A rep whose Gmail is not connected gets their own sign-in link instead, and the agent gets no link.
  mail.box.connected = false;
  const asked = slackRecorder();
  const signIn = await reviewFromTurn(asked.call, turn(place), { domain, channel: 'email' }, deps);
  assert.deepEqual([signIn.posted, signIn.silent, /sign in and then ask again\. Nothing was sent\./.test(signIn.note), JSON.stringify(signIn).includes('vercel.example')], [true, false, true, false]);
  assert.deepEqual([asked.calls.length, asked.calls[0].operation, asked.calls[0].user], [1, 'chat.postEphemeral', REP.userId]);
  assert.deepEqual(buttons(asked.calls[0]).map((element) => [element.action_id, element.url]), [['outreach_link', 'https://vercel.example/connect/authorize?request=abc']]);
  mail.box.connected = true;
  // A mailbox this server does not send from: the rep alone is told which.
  const elsewhere = slackRecorder();
  const refusedBox = await reviewFromTurn(elsewhere.call, turn(place), { domain, channel: 'email' }, { ...deps, mailbox: async () => ({ ok: false, reason: 'not_allowed', address: 'rep@gmail.example' }) });
  assert.deepEqual([refusedBox.posted, JSON.stringify(refusedBox).includes('gmail.example'), elsewhere.calls.length, words(elsewhere.calls[0]).includes('rep@gmail.example')], [false, false, 1, true]);
  // Slack refuses the message: the agent is told the rep saw nothing.
  const deaf = await reviewFromTurn(slackRecorder(() => ({ ok: false, error: 'not_in_channel' })).call, turn(place), { domain, channel: 'email' }, deps);
  assert.deepEqual([deaf.posted, /the rep was shown nothing\. Nothing was sent/.test(deaf.note)], [false, true]);

  // In the rep's own direct conversation the review is an ordinary message and the whole answer.
  const dm = await accountThread(domain, 'D0REPDM001');
  const direct = slackRecorder();
  const inDm = await reviewFromTurn(direct.call, turn(dm), { domain, channel: 'email' }, deps);
  assert.deepEqual([inDm.posted, inDm.silent, direct.calls[0].operation, direct.calls[0].thread_ts], [true, true, 'chat.postMessage', dm.threadTs]);
});

test('a press on the review is the rep’s own signed click, and the review shows how it ended', async () => {
  const domain = 'click.example';
  await drafted(domain);
  const place = await accountThread(domain);
  const mail = gmail();
  const hooks = [];
  const http = async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok'));
  const deps = { settings: settings(), mailbox: mail.mailbox, http, signIn: async () => ({ ok: true, url: 'https://vercel.example/connect/authorize?request=abc' }) };
  // A review of an account's draft, as the agent's tool has it shown. Returns the id its buttons carry.
  const review = async (at = place, of = domain, with_ = deps) => {
    const posted = slackRecorder();
    assert.equal((await reviewFromTurn(posted.call, turn(at), { domain: of, channel: 'email' }, with_)).posted, true);
    return buttons(posted.calls[0])[0].value;
  };
  const HOOK = 'https://hooks.slack.com/actions/T0EXAMPLE/1/abc';
  let triggers = 0;
  const click = (id, over = {}) => ({ actionId: OUTREACH_ACTION.send, value: id, userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, triggerId: 'trigger-' + ++triggers, responseUrl: HOOK, ...over });

  // A link reports its click and there is nothing to do. So does anything that is not one of the controls.
  const slack = slackRecorder();
  const id = await review();
  for (const stray of [{ actionId: OUTREACH_ACTION.link }, { actionId: 'outreach_unheard_of' }, { value: undefined }]) assert.equal(await outreachClick(slack.call, click(id, stray), deps), 'ignored');
  assert.ok(isOutreachAction('outreach_send') && isOutreachAction('outreach_link') && !isOutreachAction('account_research'));
  // Someone else's press: they are told, privately, and nothing happens to the review.
  assert.equal(await outreachClick(slack.call, click(id, { userId: 'U0OTHER001' }), deps), 'not_yours');
  assert.deepEqual([slack.calls.length, slack.last().operation, slack.last().user, mail.writes().length, hooks.length], [1, 'chat.postEphemeral', 'U0OTHER001', 0, 0]);

  // The rep's press. The review is redrawn in place through Slack's own answer address: first as
  // sending, with no buttons left, then as sent. Nothing is posted anew.
  const pressed = click(id);
  assert.equal(await outreachClick(slack.call, pressed, deps), 'done');
  assert.equal(mail.writes().length, 1);
  assert.deepEqual(hooks.map((hook) => [hook.url, hook.replace_original, hook.text]), [[HOOK, true, 'Sending the email to Ada Lovelace…'], [HOOK, true, 'Email sent to Ada Lovelace']]);
  assert.deepEqual(hooks.map((hook) => ids(hook)), [[], ['outreach_link']]);
  assert.equal(slack.calls.length, 1);
  // Delivered again: silence. Pressed again: the review shows it is sent, and nothing more goes.
  assert.equal(await outreachClick(slack.call, pressed, deps), 'repeat');
  assert.deepEqual([hooks.length, slack.calls.length], [2, 1]);
  assert.equal(await outreachClick(slack.call, click(id), deps), 'state');
  assert.deepEqual([hooks.length, hooks.at(-1).text, mail.writes().length], [3, 'Email sent to Ada Lovelace', 1]);

  // A refusal stays on the review with its reason, and the buttons stay. Each case below is an account
  // of its own: the same words do not go to the same address twice, whichever review asks.
  const refusedDomain = 'click-refused.example';
  await drafted(refusedDomain);
  const refusedPlace = await accountThread(refusedDomain);
  const refusing = gmail({ write: () => ({ ok: false, outcome: 'refused', detail: 'Daily sending limit reached.' }) });
  const second = await review(refusedPlace, refusedDomain, { ...deps, mailbox: refusing.mailbox });
  hooks.length = 0;
  assert.equal(await outreachClick(slack.call, click(second), { ...deps, mailbox: refusing.mailbox }), 'again');
  assert.deepEqual(ids(hooks.at(-1)), ['outreach_send', 'outreach_save', 'outreach_edit', 'outreach_discard']);
  assert.match(words(hooks.at(-1)), /:warning: Gmail did not take it, so nothing was sent: Daily sending limit reached\./);

  // Signed out by the time of the press: the review stands, and the sign-in link comes beside it for the rep alone.
  refusing.box.connected = false;
  const before = slack.calls.length;
  assert.equal(await outreachClick(slack.call, click(second), { ...deps, mailbox: refusing.mailbox }), 'signin');
  assert.match(words(hooks.at(-1)), /Your Gmail has to be connected first\. Nothing was written\./);
  assert.deepEqual([slack.calls.length - before, slack.last().operation, slack.last().user, buttons(slack.last())[0].url], [1, 'chat.postEphemeral', REP.userId, 'https://vercel.example/connect/authorize?request=abc']);
  refusing.box.connected = true;

  // Discard closes it.
  assert.equal(await outreachClick(slack.call, click(second, { actionId: OUTREACH_ACTION.discard }), deps), 'closed');
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1))], ['Discarded. Nothing was sent.', []]);

  // Where the review cannot be redrawn in place, what it would show is said to the rep anew: an answer
  // address that is not Slack's is never posted to.
  const elsewhereDomain = 'click-elsewhere.example';
  await drafted(elsewhereDomain);
  const elsewherePlace = await accountThread(elsewhereDomain);
  const third = await review(elsewherePlace, elsewhereDomain);
  hooks.length = 0;
  const elsewhere = slackRecorder();
  assert.equal(await outreachClick(elsewhere.call, click(third, { responseUrl: 'https://hooks.example.com/actions/x' }), deps), 'done');
  assert.equal(hooks.length, 0);
  assert.deepEqual(elsewhere.calls.map((sent) => [sent.operation, sent.user, sent.thread_ts, sent.text]), [['chat.postEphemeral', REP.userId, elsewherePlace.threadTs, 'Sending the email to Ada Lovelace…'], ['chat.postEphemeral', REP.userId, elsewherePlace.threadTs, 'Email sent to Ada Lovelace']]);
  // In a direct conversation the message itself is rewritten.
  const dmDomain = 'click-direct.example';
  await drafted(dmDomain);
  const dm = await accountThread(dmDomain, 'D0REPDM002');
  const inDm = slackRecorder();
  assert.equal(await outreachClick(inDm.call, click(await review(dm, dmDomain), { channelId: dm.channelId, responseUrl: undefined, messageTs: '1765250900.000001' }), deps), 'done');
  assert.deepEqual(inDm.calls.map((sent) => [sent.operation, sent.ts]), [['chat.update', '1765250900.000001'], ['chat.update', '1765250900.000001']]);
});

test('a rep is shown how their own Gmail and LinkedIn stand, and nobody else is', async () => {
  // Only a message that asks for a connection and nothing else is read as one.
  assert.deepEqual(connectAsk('<@U0LABBOT> connect gmail'), { service: 'gmail', again: false });
  assert.deepEqual(connectAsk('Please reconnect my Google account.'), { service: 'gmail', again: true });
  assert.deepEqual(connectAsk('<@U0LABBOT> Connect LinkedIn!'), { service: 'linkedin', again: false });
  assert.deepEqual(connectAsk('re-connect my email'), { service: 'gmail', again: true });
  for (const other of ['connect', 'connect gmail and send the email to Ada', 'can you connect my gmail?', 'who should I connect with on linkedin', 'disconnect gmail', '<@U0LABBOT> ramp.com']) assert.equal(connectAsk(other), null, other);

  const where = { channelId: 'C0PILOT001', userId: REP.userId };
  const signIn = async () => ({ ok: true, url: 'https://vercel.example/connect/authorize?request=xyz' });
  const text = (sent) => sent.blocks[0].text.text;
  const shown = async (service, again, deps) => {
    const slack = slackRecorder();
    assert.equal(await showConnection(slack.call, where, REP, service, again, { settings: settings(), signIn, ...deps }), true);
    assert.deepEqual([slack.calls.length, slack.calls[0].operation, slack.calls[0].user, slack.calls[0].thread_ts], [1, 'chat.postEphemeral', REP.userId, undefined]);
    return slack.calls[0];
  };
  // Gmail: connected, not connected, asked to switch, a mailbox the server does not send from, not set up.
  assert.equal(text(await shown('gmail', false, { mailbox: gmail().mailbox })), `Gmail is connected as ${MAILBOX}. To use another mailbox, ask me to reconnect Gmail.`);
  const link = await shown('gmail', false, { mailbox: async () => ({ ok: false, reason: 'not_connected' }) });
  assert.deepEqual([text(link), buttons(link).map((element) => element.url)], ['*Connect Gmail*\nOnly you see this. Sign in with the mailbox you send from.', ['https://vercel.example/connect/authorize?request=xyz']]);
  const again = await shown('gmail', true, { mailbox: async () => assert.fail('a reconnect does not read the mailbox') });
  assert.equal(buttons(again)[0].url, 'https://vercel.example/connect/authorize?request=xyz');
  const wrong = await shown('gmail', false, { mailbox: async () => ({ ok: false, reason: 'not_allowed', address: 'rep@gmail.example' }) });
  assert.deepEqual([text(wrong), buttons(wrong).length], ['You are signed in as rep@gmail.example that this server does not send from.', 1]);
  assert.equal(text(await shown('gmail', false, { mailbox: async () => ({ ok: false, reason: 'not_configured' }) })), 'Gmail is not set up on this server.');
  assert.equal(text(await shown('gmail', true, { signIn: async () => ({ ok: false, reason: 'error' }) })), 'A sign-in link could not be made just now. Ask again in a moment.');
  // LinkedIn: only how it stands. It is set up for each person by the operator.
  assert.equal(text(await shown('linkedin', false, { seat: linkedin().seatOf })), 'LinkedIn is connected as Rep Example.');
  assert.equal(text(await shown('linkedin', false, { seat: linkedin().seatOf, settings: settings({ sendLinkedin: false }) })), 'LinkedIn is connected as Rep Example. Sending on LinkedIn is not switched on here yet.');
  assert.match(text(await shown('linkedin', false, { seat: async () => ({ ok: false, reason: 'not_connected' }) })), /^No LinkedIn account is connected for you here\./);
  assert.equal(text(await shown('linkedin', false, { seat: async () => ({ ok: false, reason: 'error', detail: 'UniPile 500: secret detail' }) })), 'Your LinkedIn account could not be confirmed just now.');

  // Asked of the agent in a thread, the agent learns only that it was shown.
  const slack = slackRecorder();
  const told = await connectFromTurn(slack.call, turn(PLACE), 'gmail', false, { settings: settings(), mailbox: gmail().mailbox, signIn });
  assert.deepEqual([told.posted, told.silent, JSON.stringify(told).includes(MAILBOX), slack.calls[0].user, slack.calls[0].thread_ts], [true, false, false, REP.userId, PLACE.threadTs]);
  assert.equal((await connectFromTurn(slack.call, null, 'gmail')).posted, false);
  const direct = await connectFromTurn(slackRecorder().call, turn({ channelId: 'D0REPDM001', threadTs: '1.5' }), 'linkedin', false, { settings: settings(), seat: linkedin().seatOf });
  assert.deepEqual([direct.posted, direct.silent], [true, true]);
});

test('only a rep’s own press reaches the code that sends, a signed click or their linked browser’s, and the agent’s tools carry no text and no recipient, and one link: the post a comment goes under', () => {
  const read = (...path) => readFileSync(join(agentDir, '..', ...path), 'utf8');
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const files = [...sources(agentDir), ...sources(libDir)];
  const naming = (pattern) => files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => file.slice(file.lastIndexOf('/apps/agent/') + 12)).sort();
  const imports = (...path) => [...read(...path).matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1]).sort();

  // One function acts on a review, and two callers reach it, each with a press a rep made themselves: a
  // signed Slack click (lib/slack-outreach.ts), and a press on the web review by the browser session that
  // rep opened from Slack (lib/web-review.ts, held in test/outreach-intent.test.mjs). One caller turns a
  // click into a press, and one place hears the click.
  assert.deepEqual(naming(/\bactOnOffer\(/), ['lib/outreach-delivery.ts', 'lib/slack-outreach.ts', 'lib/web-review.ts']);
  assert.deepEqual(naming(/\boutreachClick\(/), ['agent/channels/slack.ts', 'lib/slack-outreach.ts']);
  // The web press names its rep from a session and from nothing a request carries: the one caller of
  // actOnWebReview reads the rep with sessionRep and refuses a request that has none.
  assert.deepEqual(naming(/\bactOnWebReview\(/), ['agent/channels/outreach.ts', 'lib/web-review.ts']);
  const webRoute = read('agent', 'channels', 'outreach.ts');
  assert.match(webRoute, /const rep = await sessionRep\(body\?\.session\);\n      if \(!rep\) return json\(\{ ok: false, error: NOT_LINKED \}, 401\);\n      if \(body\?\.step === 'act'\) return json\(\{ ok: true, \.\.\.\(await actOnWebReview\(rep, \{ offer: body\.offer, act: body\.act, click: body\.click \}\)\) \}\);/);
  assert.doesNotMatch(read('lib', 'web-review.ts'), /userId: (?!rep\.userId)|teamId: (?!rep\.teamId)/);
  // The clients that write to Gmail and LinkedIn are made in one place, for one Slack user at a time.
  assert.deepEqual(naming(/\b(gmailClient|unipileClient)\(/), ['lib/gmail.ts', 'lib/outreach-accounts.ts', 'lib/unipile.ts']);
  assert.deepEqual(naming(/\.(send|saveDraft|invite|message|comment)\((mime|seat\.accountId)/), ['lib/outreach-delivery.ts']);
  // lib/outreach-edit.ts reads and rewrites a review's record for a rep's own edit. It imports no client
  // and calls nothing that writes to a provider: a save still goes through the press above. Nor does
  // lib/web-review.ts, whose press is the same one by another door.
  assert.deepEqual(naming(/from '[./]+(lib\/)?(gmail|unipile|outreach-accounts|outreach-delivery)\.ts'/), ['lib/linkedin-mcp.ts', 'lib/outreach-accounts.ts', 'lib/outreach-delivery.ts', 'lib/outreach-edit.ts', 'lib/slack-outreach.ts', 'lib/unipile.ts', 'lib/web-review.ts']);
  // What it imports is the drafts' record, the review's record and the clock, and nothing else. Prose
  // writes a draft and a rep's edit is saved as they typed it, so lib/outreach-tools.ts is no longer among
  // them: nothing on an edit's way reaches Prose or starts a turn (test/slack-draft-editor.test.mjs).
  assert.deepEqual(read('lib', 'outreach-edit.ts').split('\n').filter((line) => /^import /.test(line)).map((line) => line.match(/from '([^']+)'/)?.[1]).sort(), ['./outreach-delivery.ts', './outreach.ts', './store.ts', 'node:crypto']);
  // The network reader shares account setup helpers. Keep the sending clients outside its imports.
  const networkImports = read('lib', 'linkedin-mcp.ts').split('\n').filter((line) => /from '[./]+(lib\/)?(gmail|unipile|outreach-accounts|outreach-delivery)\.ts'/.test(line));
  assert.deepEqual(networkImports, ["import { connectSdk, needsSignIn, outreachSettings, subjectOf, type AccountDeps, type Actor } from './outreach-accounts.ts';"]);
  assert.deepEqual(naming(/@vercel\/connect/), ['lib/outreach-accounts.ts']);

  // The Slack channel holds a press to the conversations it answers in before anything is read of it,
  // and hands it on as Slack signed it: the clicker, the review's id, and Slack's id for the click.
  const channel = read('agent', 'channels', 'slack.ts');
  assert.match(channel, /\n  async onInteraction\(action, ctx\) \{\n(?:    \/\/[^\n]*\n)+    if \(isOutreachAction\(action\.actionId\)\) \{\n      if \(!answersIn\(ctx\.slack\.channelId, 'click'\)\) return;\n/);
  assert.match(channel, /userId: action\.user\.id, teamId: ctx\.slack\.teamId, channelId: ctx\.slack\.channelId, .*triggerId: action\.triggerId, responseUrl: action\.responseUrl \};/);
  assert.equal(channel.match(/\boutreachClick\(/g).length, 1);
  // No message sends: the hooks for a mention, a direct message and an unmentioned message reach the
  // review and the connection status at most.
  const hooks = channel.slice(channel.indexOf('async function inbound('), channel.indexOf('const slack = slackChannel('));
  assert.doesNotMatch(hooks, /outreachClick|actOnOffer|prepareOffer|reviewFromTurn/);
  assert.match(hooks, /const wanted = ctx\.edit \? null : connectAsk\(message\.text\);\n  const actor = wanted \? turnActor\(auth\) : null;/);

  // The agent's three tools. Each takes what names the thing and nothing that could be sent or shown,
  // reads the rep from the turn, and is the account agent's alone.
  const review = read('agent', 'tools', 'review_outreach.ts');
  const connect = read('agent', 'tools', 'connect_account.ts');
  const relationship = read('agent', 'tools', 'check_relationship.ts');
  const inputs = (tool) => [...tool.matchAll(/^    (\w+): /gm)].map((match) => match[1]);
  assert.deepEqual(imports('agent', 'tools', 'review_outreach.ts'), ['../../lib/slack-api.ts', '../../lib/slack-outreach.ts', '../../lib/tool-input.ts', 'eve/tools', 'zod']);
  assert.deepEqual(imports('agent', 'tools', 'connect_account.ts'), ['../../lib/slack-api.ts', '../../lib/slack-outreach.ts', 'eve/tools', 'zod']);
  assert.deepEqual(imports('agent', 'tools', 'check_relationship.ts'), ['../../lib/slack-api.ts', '../../lib/slack-outreach.ts', '../../lib/tool-input.ts', 'eve/tools', 'zod']);
  // The review takes the account, the channel, which of four things it is, who, and for a comment the
  // link to the post. `kind` is one of four words. `person` picks among the people on the record
  // (outreachContact in lib/outreach.ts). `post` is the only address the agent can pass.
  // `draft` names one saved version, by the id the save gave it, and `more` is yes or no: neither is text.
  assert.deepEqual(inputs(review), ['domain', 'channel', 'kind', 'person', 'post', 'fresh', 'draft', 'more']);
  assert.match(review, /\n    kind: z\.enum\(\['note', 'message', 'connect', 'comment'\]\)\.optional\(\)\.describe\(/);
  assert.match(review, /\n    post: z\.string\(\)\.min\(20\)\.max\(600\)\.optional\(\)\.describe\('With kind “comment” only: the link to the LinkedIn post, or to one comment on it, exactly as the rep gave it\.'\),/);
  assert.deepEqual(inputs(connect), ['service', 'again']);
  assert.deepEqual(inputs(relationship), ['domain', 'person']);
  // None of the three has an input for words that would go out, for who they go to or where, or for who sends.
  for (const name of [...inputs(review), ...inputs(connect), ...inputs(relationship)]) assert.doesNotMatch(name, /text|body|words|message|note|copy|subject|recipient|address|email|profile|url|link|sender|from|account|^to$/i, name);
  assert.match(read('lib', 'slack-outreach.ts').slice(read('lib', 'slack-outreach.ts').indexOf('export async function relationshipFromTurn')).split('\n// ------')[0], /seat\.client\.conversation\(/);
  assert.doesNotMatch(read('lib', 'slack-outreach.ts'), /\.(invite|message|comment|send|saveDraft)\(/);
  assert.match(review, /execute: \(ask, ctx\) => reviewFromTurn\(botCall\(\), ctx\.session\.auth\.current, ask\),/);
  assert.match(connect, /connectFromTurn\(botCall\(\), ctx\.session\.auth\.current, service, Boolean\(again\)\),/);
  assert.match(relationship, /execute: \(ask, ctx\) => relationshipFromTurn\(botCall\(\), ctx\.session\.auth\.current, ask\),/);
  for (const tool of [review, connect, relationship]) {
    assert.match(tool, /\n  availableInSubagents: false,\n  label: false,\n/);
    assert.match(tool, /\n  endsTurn: \(output\) => output\.silent,\n/);
  }
  for (const dir of [['subagents', 'outreach', 'tools'], ['subagents', 'buying_group', 'tools'], ['subagents', 'signals', 'tools'], ['subagents', 'knowledge', 'tools']]) for (const name of readdirSync(join(agentDir, ...dir))) assert.doesNotMatch(name, /review_outreach|connect_account|check_relationship/, dir.join('/'));
  // The link is read in one place and for a comment only: it has to parse as the address of one LinkedIn
  // post before anything is asked of LinkedIn, and it is never a recipient. What the checks on it hold is
  // in the test of the kinds above.
  const delivery = read('lib', 'outreach-delivery.ts');
  assert.equal(delivery.match(/\bask\.post\b/g).length, 1);
  assert.match(delivery, /\n    if \(kind === 'comment'\) \{\n      const target = linkedinPost\(linkOf\(ask\.post\)\);\n      if \(!target\) return no\('no_post', /);
  // The words of an offer are the saved copy or none. Nothing else is ever put in `text`.
  assert.match(delivery, /const words = kind === 'connect' \? '' : \(found\?\.copy\.linkedin \?\? ''\);/);
  assert.deepEqual([...delivery.matchAll(/\btext: ([^,};\n]+)[,}]/g)].map((match) => match[1].trim()).filter((value) => !/^(string|offer\.text)$/.test(value)), ['copy.body', 'words']);

  // What the agent is told: a review, never a send, and only when the rep asks for one.
  const guide = read('agent', 'instructions.md');
  assert.match(guide, /## Sending, only by the rep’s own press\n\nYou never send anything, and no tool of yours does\./);
  assert.match(guide, /A request to draft is not a request to send\./);
  assert.match(guide, /Never say that anything was sent, saved or delivered/);
  assert.match(guide, /Never write an email address or a sign-in link yourself/);
  assert.match(channel, /call review_outreach for \$\{domain\}\. It sends nothing: it shows that rep alone the exact saved copy, or for a connection with no note the person and no text/);
  assert.match(channel, /Never say that anything was sent, and never write an address or a sign-in link yourself\./);
  assert.match(channel, /The words of a message are not yours to write either: they come from outreach\./);
  // Connecting with no note is a review like any other: it needs no saved copy, and is never answered
  // with steps for the rep to do by hand.
  assert.match(channel, /connecting with someone on LinkedIn with no note, which is kind “connect”: it carries no words, so it needs no saved copy and nothing of it goes to outreach\. Call it at once, and never answer with steps for the rep to do by hand or say it cannot be done/);
  assert.match(guide, /Never answer such a request with steps to do by hand, and never say it cannot be done from here\./);
  assert.match(guide, /\*\*Connecting with no note\.\*\* .* call `review_outreach` with `linkedin` and kind `connect`\. It needs no saved copy, so call it at once: do not go to `outreach`/);
  assert.match(guide, /“Him”, “her” or “them” is the person this thread has just been discussing/);
  assert.match(guide, /You are told whether they are connected and nothing of their messages/);
  assert.match(review, /It needs no saved copy and no draft, so never ask `outreach` for one first and never tell the rep to do it by hand\./);
  assert.match(review, /You pass no text, ever\./);
});

test('connecting with no note needs no saved copy, names one person on the record, and carries no words anywhere', async () => {
  const domain = 'connect.example';
  // Researched, and nothing drafted for anyone.
  await researched(domain);
  const PROFILE = profileOf(domain);
  const account = linkedin();
  const deps = { settings: settings(), seat: account.seatOf };
  const connect = (over = {}, with_ = deps) => prepareOffer({ domain, channel: 'linkedin', kind: 'connect', ...over }, REP, PLACE, with_);

  // Who the rep means: a key, a name, or a part of a name that only one published person has.
  for (const named of ['ada-lovelace', 'Ada Lovelace', 'ada', 'LOVELACE', ' Ada  lovelace ']) {
    const found = await connect({ person: named });
    assert.deepEqual([found.ok, found.offer?.person, found.offer?.to.name], [true, 'ada-lovelace', 'Ada Lovelace'], named);
  }
  // A name nobody on the record has, and a name two people have: no review, and who it could be.
  const stranger = await connect({ person: 'Charles Babbage' });
  assert.deepEqual([stranger.ok, stranger.reason, /“Charles Babbage” is not a published person at connect\.example\. The published people are: Ada Lovelace \(ada-lovelace\), Grace Hopper \(grace-hopper\)\./.test(stranger.note)], [false, 'no_person', true]);
  // Nobody named, and nothing on the record points at anyone: it does not choose.
  const unnamed = await connect();
  assert.deepEqual([unnamed.reason, /Nothing on record says which person at connect\.example is meant\./.test(unnamed.note)], ['no_person', true]);
  await store.updateAccount(domain, (record) => void (record.people['ada-king'] = person('ada-king', 'Ada King', 'Director of Engineering', { linkedinUrl: 'https://www.linkedin.com/in/ada-king' })));
  const either = await connect({ person: 'Ada' });
  assert.deepEqual([either.reason, /“Ada” could be more than one person at connect\.example: Ada Lovelace \(ada-lovelace\), Ada King \(ada-king\)\./.test(either.note)], ['no_person', true]);
  assert.equal((await connect({ person: 'Ada King' })).offer.person, 'ada-king');
  assert.deepEqual(await outreach.outreachContact(domain, 'king'), { ready: true, person: 'ada-king', to: { name: 'Ada King', title: 'Director of Engineering', linkedinUrl: 'https://www.linkedin.com/in/ada-king' } });
  assert.equal(account.calls.length, 0);

  // With nobody named it is the first contact the record gives.
  await store.updateAccount(domain, (record) => void (record.recommendation = { person: 'ada-lovelace', rationale: 'Leads engineering.', basis: 'agent', at }));
  account.reads.length = 0;
  const offer = await offered({ domain, channel: 'linkedin', kind: 'connect' }, deps);
  assert.deepEqual([offer.kind, offer.person, offer.draft, offer.text, offer.subject, offer.relation], ['connect', 'ada-lovelace', undefined, '', undefined, 'not_connected']);
  assert.deepEqual([offer.to, offer.from], [{ name: 'Ada Lovelace', title: 'VP Engineering', address: PROFILE }, { name: 'Rep Example', account: 'acc_rep00001' }]);
  assert.deepEqual([account.reads, account.calls], [[['member', 'acc_rep00001', 'ada-connect']], []]);

  // The review: who, from which account, and no words. One way it can go.
  const card = offerCard(offer, { sendEmail: true });
  assert.deepEqual([card.blocks.map((block) => block.type), ids(card)], [['section', 'actions'], ['outreach_invite', 'outreach_discard']]);
  assert.equal(card.blocks[0].text.text, `*Connection request to Ada Lovelace  ·  VP Engineering*  ·  <${PROFILE}|profile>\nFrom Rep Example, with no note`);
  // The review is the question, so Slack asks no second one: one press on it sends.
  assert.deepEqual([buttons(card)[0].text.text, buttons(card)[0].style, buttons(card)[0].confirm], ['Send invite', 'primary', undefined]);
  // It cannot become a message, a comment or an email.
  for (const act of ['message', 'comment', 'send']) assert.equal((await actOnOffer(offer.id, press({ act }), deps)).kind, 'closed', act);
  assert.equal(account.calls.length, 0);

  // The rep's press: one invitation, to that profile, given no note at all.
  const sent = await actOnOffer(offer.id, press({ act: 'invite' }), deps);
  assert.deepEqual([sent.kind, sent.offer.state, sent.offer.act, sent.offer.text], ['done', 'sent', 'invite', '']);
  assert.deepEqual(account.calls, [['invite', 'acc_rep00001', 'ada-connect', undefined]]);
  assert.match(stateCard(sent.offer).blocks[0].text.text, /^\*Invite sent to Ada Lovelace\*\nFrom Rep Example on LinkedIn, with no note\.$/);
  // One invitation from one account to one profile.
  const again = await offered({ domain, channel: 'linkedin', kind: 'connect', person: 'ada-lovelace' }, deps);
  const blocked = await actOnOffer(again.id, press({ act: 'invite' }), deps);
  assert.deepEqual([blocked.kind, /An invite to Ada Lovelace was already sent from this LinkedIn account/.test(blocked.why), account.calls.length], ['closed', true, 1]);

  // Already connected, an invitation still waiting, or the rep's own profile: there is nothing to send.
  for (const [relation, reason] of [['connected', 'already'], ['pending', 'pending'], ['self', 'no_address']]) {
    account.seat.relation = relation;
    assert.equal((await connect({ person: 'ada-lovelace' })).reason, reason, relation);
  }
  // Where LinkedIn cannot be asked just now, the review is still made, and the press asks again.
  account.seat.relation = 'fails';
  assert.equal((await connect({ person: 'ada-king' })).offer.relation, 'unknown');
  account.seat.relation = 'not_connected';
  // Nobody to address, sending switched off, and a rep with no LinkedIn account here.
  assert.equal((await connect({ person: 'grace-hopper' })).reason, 'no_address');
  assert.equal((await connect({ person: 'ada-lovelace' }, { ...deps, settings: settings({ sendLinkedin: false }) })).reason, 'off');
  assert.equal((await connect({ person: 'ada-lovelace' }, { ...deps, seat: async () => ({ ok: false, reason: 'not_connected' }) })).reason, 'not_connected');
  // Another profile on file for the person by the time of the press: the rep has not seen who it would go to.
  const moved = await offered({ domain, channel: 'linkedin', kind: 'connect', person: 'ada-king' }, deps);
  await store.updateAccount(domain, (record) => void (record.people['ada-king'].linkedinUrl = 'https://www.linkedin.com/in/another-ada'));
  assert.equal((await actOnOffer(moved.id, press({ act: 'invite' }), deps)).kind, 'closed');
  assert.equal(account.calls.length, 1);

  // An account that has a saved note: an invitation with no note shows none of it, keeps none of it and
  // sends none of it, and a newer draft does not close a review that shows no draft.
  const noted = 'connect-noted.example';
  await drafted(noted);
  const plain = linkedin();
  const plainDeps = { settings: settings(), seat: plain.seatOf };
  const bare = await offered({ domain: noted, channel: 'linkedin', kind: 'connect' }, plainDeps);
  assert.deepEqual([bare.person, bare.text, bare.draft], ['ada-lovelace', '', undefined]);
  for (const seen of [JSON.stringify(bare), JSON.stringify(await readOffer(bare.id)), words(offerCard(bare, { sendEmail: true })), JSON.stringify(offerCard(bare, { sendEmail: true })), JSON.stringify(stateCard({ ...bare, state: 'sent', act: 'invite' }))]) assert.ok(!seen.includes('Java 8') && !seen.includes('Itaú') && !seen.includes('Would value'), seen);
  await save(noted);
  assert.equal((await actOnOffer(bare.id, press({ act: 'invite' }), plainDeps)).kind, 'done');
  assert.deepEqual(plain.calls, [['invite', 'acc_rep00001', 'ada-connect-noted', undefined]]);
  // The invitation with the note is the other kind, and it is still one invitation to one profile.
  const withNote = await offered({ domain: noted, channel: 'linkedin' }, plainDeps);
  assert.deepEqual([withNote.kind, withNote.text, withNote.draft], ['note', NOTE, 'ada-lovelace-v2']);
  assert.match((await actOnOffer(withNote.id, press({ act: 'invite' }), plainDeps)).why, /already sent from this LinkedIn account/);
  assert.equal(plain.calls.length, 1);
});

// The whole of it as a rep meets it in an account's thread in a channel, from the message that asks to
// what the thread shows afterwards. A rep who wrote “ok do it with no note” about a named person was shown
// a review, was asked again by Slack when they pressed, and was left with the agent's line that a review
// was ready, in public, under an invite that had gone. What is held here: one review, one press with no
// second question, one outcome in the review's own place, and nothing said in the thread.
test('asked to connect with a named person with no note, the rep meets one review, one press and one outcome, and nothing is said in the thread', async () => {
  const domain = 'invite-flow.example';
  await researched(domain);
  // A second Ada on the record, so that a first name alone does not say who.
  await store.updateAccount(domain, (record) => void (record.people['ada-king'] = person('ada-king', 'Ada King', 'Director of Engineering', { linkedinUrl: 'https://www.linkedin.com/in/ada-king' })));
  const place = await accountThread(domain);
  const account = linkedin();
  const hooks = [];
  const http = async (url, init) => (hooks.push({ url: String(url), ...JSON.parse(init.body) }), new Response('ok'));
  const deps = { settings: settings(), seat: account.seatOf, http };
  const ask = (person) => ({ domain, channel: 'linkedin', kind: 'connect', person });
  const HOOK = 'https://hooks.slack.com/actions/T0EXAMPLE/2/def';
  let triggers = 0;
  const click = (id, over = {}) => ({ actionId: OUTREACH_ACTION.invite, value: id, userId: REP.userId, teamId: REP.teamId, channelId: place.channelId, threadTs: place.threadTs, triggerId: 'invite-trigger-' + ++triggers, responseUrl: HOOK, ...over });
  const slack = slackRecorder();

  // A name that fits two people shows no review and ends no turn: the agent is told who it could be and
  // asks. Nothing was shown, and LinkedIn was not asked anything.
  const either = await reviewFromTurn(slack.call, turn(place), ask('Ada'), deps);
  assert.deepEqual([either.posted, either.silent, /could be more than one person/.test(either.note), either.note.includes('ada-lovelace') && either.note.includes('ada-king')], [false, false, true, true]);
  assert.deepEqual([slack.calls.length, account.reads.length, account.calls.length], [0, 0, 0]);

  // The named person. One message, to the rep who asked and nobody else, in the thread, and the turn
  // ends on it: the agent has nothing to say there, so nothing in the thread can outlast the review.
  const shown = await reviewFromTurn(slack.call, turn(place), ask('Ada Lovelace'), deps);
  assert.deepEqual([shown.posted, shown.silent], [true, true]);
  assert.doesNotMatch(shown.note, /\b(Say|Tell)\b/);
  assert.deepEqual(slack.calls.map((sent) => [sent.operation, sent.user, sent.channel, sent.thread_ts, sent.text]), [['chat.postEphemeral', REP.userId, place.channelId, place.threadTs, 'Review: connection request to Ada Lovelace, with no note']]);
  const review = slack.calls[0];
  // Who, from which account, with no note, and one control that sends. Slack asks nothing more of it.
  assert.deepEqual(review.blocks.map((block) => block.type), ['section', 'actions']);
  assert.equal(review.blocks[0].text.text, `*Connection request to Ada Lovelace  ·  VP Engineering*  ·  <${profileOf(domain)}|profile>\nFrom Rep Example, with no note`);
  assert.deepEqual(buttons(review).map((element) => [element.action_id, element.text.text, element.style, element.confirm]), [['outreach_invite', 'Send invite', 'primary', undefined], ['outreach_discard', 'Discard', undefined, undefined]]);
  const id = buttons(review)[0].value;
  // Showing it sent nothing.
  assert.deepEqual([account.calls.length, hooks.length, (await readOffer(id)).state], [0, 0, 'offered']);

  // It is still that rep's alone: a colleague's press is told so, privately, and nothing goes.
  const aside = slackRecorder();
  assert.equal(await outreachClick(aside.call, click(id, { userId: 'U0OTHER001' }), deps), 'not_yours');
  assert.deepEqual([aside.calls.map((sent) => [sent.operation, sent.user]), account.calls.length, hooks.length], [[['chat.postEphemeral', 'U0OTHER001']], 0, 0]);

  // The rep's one press. The review becomes how it stands, in its own place: sending, then sent. One
  // invitation left, from the rep's account to that profile, with no note.
  const pressed = click(id);
  assert.equal(await outreachClick(slack.call, pressed, deps), 'done');
  assert.deepEqual(hooks.map((hook) => [hook.url, hook.replace_original, hook.text, ids(hook)]), [[HOOK, true, 'Sending the invite to Ada Lovelace…', []], [HOOK, true, 'Invite sent to Ada Lovelace', []]]);
  assert.deepEqual(hooks.at(-1).blocks, [{ type: 'section', text: { type: 'mrkdwn', text: '*Invite sent to Ada Lovelace*\nFrom Rep Example on LinkedIn, with no note.' } }]);
  assert.deepEqual(account.calls, [['invite', 'acc_rep00001', 'ada-invite-flow', undefined]]);
  const sent = await readOffer(id);
  assert.deepEqual([sent.state, sent.act, sent.actor, sent.to.name, sent.from], ['sent', 'invite', REP, 'Ada Lovelace', { name: 'Rep Example', account: 'acc_rep00001' }]);
  // From the message that asked to the invite that went, Slack was given one message, and only the rep
  // could see it. Nothing was posted in the thread, so nothing there says a review is waiting.
  assert.deepEqual(slack.calls.map((call) => call.operation), ['chat.postEphemeral']);

  // The press delivered again does nothing and says nothing. Pressed again, the review still says sent.
  assert.equal(await outreachClick(slack.call, pressed, deps), 'repeat');
  assert.deepEqual([hooks.length, account.calls.length], [2, 1]);
  assert.equal(await outreachClick(slack.call, click(id), deps), 'state');
  assert.deepEqual([hooks.at(-1).text, account.calls.length, slack.calls.length], ['Invite sent to Ada Lovelace', 1, 1]);

  // Asked again before LinkedIn shows the invitation: a new review is made, and its press sends no second one.
  const anew = slackRecorder();
  assert.equal((await reviewFromTurn(anew.call, turn(place), ask('ada-lovelace'), deps)).silent, true);
  assert.equal(await outreachClick(anew.call, click(buttons(anew.calls[0])[0].value), deps), 'closed');
  assert.deepEqual([hooks.at(-1).text, ids(hooks.at(-1)), account.calls.length], ['An invite to Ada Lovelace was already sent from this LinkedIn account. Nothing was sent again.', [], 1]);
  // Asked again once LinkedIn shows it: no review, and the agent says why.
  account.seat.relation = 'pending';
  const waiting = await reviewFromTurn(anew.call, turn(place), ask('ada-lovelace'), deps);
  assert.deepEqual([waiting.posted, waiting.silent, /is already pending on LinkedIn/.test(waiting.note), anew.calls.length, account.calls.length], [false, false, true, 1, 1]);

  // What the agent is told of all this: the review ends its turn, and it writes nothing about one.
  const read = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  assert.match(read('tools', 'review_outreach.ts'), /When the review is shown your turn ends, and the review is the whole answer: write nothing before the call and nothing about the review\./);
  assert.match(read('channels', 'slack.ts'), /When the review is shown it is the whole answer and your turn ends: write nothing before the call and nothing in the thread about a review/);
  const guide = read('instructions.md');
  assert.match(guide, /\*\*The review is the whole answer\.\*\* When `review_outreach` shows the review, your turn ends there\. Write nothing before the call, and nothing in the thread about a review being ready or waiting/);
  assert.match(guide, /When the rep has said who and that no note is wanted, ask nothing more/);
});

test('on LinkedIn a message stays a message and a note stays a note, however the rep stands to the person', async () => {
  const domain = 'followup.example';
  await drafted(domain);
  const account = linkedin({ relation: 'connected' });
  const deps = { settings: settings(), seat: account.seatOf };
  const PROFILE = profileOf(domain);

  // Asked for as a message, to a connection: the review is of a message, and only a message can go.
  const offer = await offered({ domain, channel: 'linkedin', kind: 'message', person: 'Ada' }, deps);
  assert.deepEqual([offer.kind, offer.relation, offer.text, offer.draft], ['message', 'connected', NOTE, 'ada-lovelace-v1']);
  const card = offerCard(offer, { sendEmail: true });
  assert.deepEqual([card.text, ids(card), buttons(card)[0].text.text, buttons(card)[0].style], ['Review: LinkedIn message to Ada Lovelace', ['outreach_message', 'outreach_edit', 'outreach_discard'], 'Send message', 'primary']);
  assert.equal(card.blocks[0].text.text, `*LinkedIn message to Ada Lovelace  ·  VP Engineering*  ·  <${PROFILE}|profile>\nFrom Rep Example, who is connected with them`);
  assert.equal(buttons(card)[0].confirm.text.text, 'A message from Rep Example’s LinkedIn to Ada Lovelace.');
  assert.deepEqual(card.blocks[1].text, { type: 'plain_text', text: NOTE, emoji: false });

  // Asked for as a note, to that same connection: it is still a note. An invitation cannot go to a
  // connection, so the review says so and offers no way to send. It does not become a message, and it
  // can still be read, edited and discarded.
  const note = await offered({ domain, channel: 'linkedin', person: 'Ada' }, deps);
  assert.deepEqual([note.kind, note.relation, note.text, note.draft], ['note', 'connected', NOTE, 'ada-lovelace-v1']);
  const asNote = offerCard(note, { sendEmail: true });
  assert.deepEqual([asNote.text, ids(asNote)], ['Review: LinkedIn note to Ada Lovelace', ['outreach_edit', 'outreach_discard']]);
  assert.equal(asNote.blocks[0].text.text, `*LinkedIn note to Ada Lovelace  ·  VP Engineering*  ·  <${PROFILE}|profile>\nFrom Rep Example\nYou are already connected with them, so an invitation cannot go.`);
  assert.deepEqual(asNote.blocks[1].text, { type: 'plain_text', text: NOTE, emoji: false });
  assert.equal((await actOnOffer(note.id, press({ act: 'message' }), deps)).kind, 'closed');
  const dropped = await actOnOffer(note.id, press({ act: 'discard' }), deps);
  assert.deepEqual([dropped.kind, dropped.why, (await readOffer(note.id)).state, account.calls.length], ['closed', 'Discarded. Nothing was sent.', 'closed', 0]);

  // The message goes as a message, and not as an invitation.
  assert.equal((await actOnOffer(offer.id, press({ act: 'invite' }), deps)).kind, 'closed');
  const sent = await actOnOffer(offer.id, press({ act: 'message' }), deps);
  assert.deepEqual([sent.kind, sent.offer.act, account.calls], ['done', 'message', [['message', 'acc_rep00001', 'ada-followup', NOTE]]]);

  // Not connected: a note can go, as an invitation with those words. A message cannot, and its review is
  // still a message's.
  account.seat.relation = 'not_connected';
  const apart = offerCard(await offered({ domain, channel: 'linkedin' }, deps), { sendEmail: true });
  assert.deepEqual(ids(apart), ['outreach_invite', 'outreach_edit', 'outreach_discard']);
  assert.match(apart.blocks[0].text.text, /^\*LinkedIn note to Ada Lovelace .*\nFrom Rep Example, who is not connected with them yet$/);
  const early = await offered({ domain, channel: 'linkedin', kind: 'message' }, deps);
  const asMessage = offerCard(early, { sendEmail: true });
  assert.deepEqual([early.kind, early.relation, asMessage.text, ids(asMessage)], ['message', 'not_connected', 'Review: LinkedIn message to Ada Lovelace', ['outreach_edit', 'outreach_discard']]);
  assert.match(asMessage.blocks[0].text.text, /\nFrom Rep Example\nYou are not connected with them yet, so a message cannot go\.$/);
  assert.equal((await actOnOffer(early.id, press({ act: 'invite' }), deps)).kind, 'closed');
  // LinkedIn did not say: the one asked for is offered, and LinkedIn decides at the press.
  account.seat.relation = 'fails';
  for (const [kind, action] of [['note', 'outreach_invite'], ['message', 'outreach_message']]) {
    const unsure = offerCard(await offered({ domain, channel: 'linkedin', kind }, deps), { sendEmail: true });
    assert.deepEqual(ids(unsure), [action, 'outreach_edit', 'outreach_discard'], kind);
    assert.match(unsure.blocks[0].text.text, /\nFrom Rep Example$/);
  }
  // An invitation still waiting: neither can go, and each review is still of what was asked for.
  account.seat.relation = 'pending';
  for (const [kind, said] of [['note', /\nYour invitation to them is waiting for their answer, so another cannot go\.$/], ['message', /\nYour invitation to them is waiting for their answer, so a message cannot go yet\.$/]]) {
    const waiting = offerCard(await offered({ domain, channel: 'linkedin', kind }, deps), { sendEmail: true });
    assert.deepEqual([waiting.text, ids(waiting)], [`Review: LinkedIn ${kind} to Ada Lovelace`, ['outreach_edit', 'outreach_discard']], kind);
    assert.match(waiting.blocks[0].text.text, said);
  }
  assert.equal(account.calls.length, 1);
});

test('the saved LinkedIn copy goes as a comment under a post by that person, or a reply under one comment there, once', async () => {
  const domain = 'comment.example';
  await drafted(domain);
  const ACTIVITY = '7527812301882806272';
  const COMMENT = '7529293995156561920';
  const LINK = `https://www.linkedin.com/posts/ada-comment_retiring-java-8-activity-${ACTIVITY}-Yy7O`;
  const POST = { id: 'post-provider-id', url: 'https://www.linkedin.com/posts/ada-comment_share', excerpt: 'We are retiring every Java 8 service by June 30.', author: { name: 'Ada Lovelace', slug: 'Ada-Comment' }, canComment: true };
  const account = linkedin();
  account.seat.post = POST;
  const deps = { settings: settings(), seat: account.seatOf };
  const comment = (post, with_ = deps) => prepareOffer({ domain, channel: 'linkedin', kind: 'comment', post }, REP, PLACE, with_);

  // The link as Slack writes it in a message. The post is read as the rep's account, and nothing is written.
  const prepared = await comment(`<${LINK}?utm_source=share&amp;rcm=x|a post>`);
  assert.equal(prepared.ok, true, prepared.note);
  const offer = prepared.offer;
  assert.deepEqual([offer.kind, offer.text, offer.draft, offer.relation, offer.post], ['comment', NOTE, 'ada-lovelace-v1', undefined, { activity: ACTIVITY, url: POST.url, author: 'Ada Lovelace', excerpt: POST.excerpt }]);
  assert.deepEqual([account.reads, account.calls], [[['post', 'acc_rep00001', { activity: ACTIVITY }]], []]);

  // The review: whose post, how it opens, the words, and that it is public.
  const card = offerCard(offer, { sendEmail: true });
  assert.deepEqual([card.blocks.map((block) => block.type), ids(card)], [['section', 'section', 'section', 'actions'], ['outreach_comment', 'outreach_discard']]);
  assert.equal(card.blocks[0].text.text, `*Comment on Ada Lovelace’s post*  ·  <${POST.url}|post>\nFrom Rep Example`);
  assert.equal(card.blocks[1].text.text, 'The post opens: “We are retiring every Java 8 service by June 30.”');
  assert.deepEqual(card.blocks[2].text, { type: 'plain_text', text: NOTE, emoji: false });
  assert.deepEqual([buttons(card)[0].text.text, buttons(card)[0].confirm.text.text], ['Post comment', 'In public, from Rep Example’s LinkedIn, on Ada Lovelace’s post.']);
  // It cannot become an invitation or a message.
  for (const act of ['invite', 'message']) assert.equal((await actOnOffer(offer.id, press({ act }), deps)).kind, 'closed', act);

  // The rep's press: the saved copy, under that post, held to its being hers.
  const posted = await actOnOffer(offer.id, press({ act: 'comment' }), deps);
  assert.deepEqual([posted.kind, posted.offer.state, posted.offer.act], ['done', 'sent', 'comment']);
  assert.deepEqual(account.calls, [['comment', 'acc_rep00001', { activity: ACTIVITY }, NOTE, 'ada-comment']]);
  assert.deepEqual([stateCard(posted.offer).text, buttons(stateCard(posted.offer)).map((element) => element.url)], ['Comment posted on Ada Lovelace’s post', [POST.url]]);
  // The same words do not go under the same post twice.
  const twice = await actOnOffer((await comment(LINK)).offer.id, press({ act: 'comment' }), deps);
  assert.deepEqual([twice.kind, /This exact comment was already posted there\. Nothing was posted again\./.test(twice.why), account.calls.length], ['closed', true, 1]);

  // A link to one comment on the post: the copy goes as a reply under that comment.
  const reply = (await comment(LINK + '?commentUrn=' + encodeURIComponent(`urn:li:comment:(activity:${ACTIVITY},${COMMENT})`))).offer;
  const replyCard = offerCard(reply, { sendEmail: true });
  assert.deepEqual([reply.post.comment, replyCard.blocks[0].text.text.split('\n')[0], buttons(replyCard)[0].text.text], [COMMENT, `*Reply under a comment on Ada Lovelace’s post*  ·  <${POST.url}|post>`, 'Post reply']);
  assert.equal((await actOnOffer(reply.id, press({ act: 'comment' }), deps)).kind, 'done');
  assert.deepEqual(account.calls.at(-1), ['comment', 'acc_rep00001', { activity: ACTIVITY, comment: COMMENT }, NOTE, 'ada-comment']);

  // No review for a post that is someone else's, closed to comments or unreadable, for a link that is not
  // of one post, or for an account with no saved copy.
  account.seat.post = { ...POST, author: { name: 'Grace Hopper', slug: 'grace-hopper' } };
  const others = await comment(LINK);
  assert.deepEqual([others.ok, others.reason, /That post is not by Ada Lovelace\./.test(others.note)], [false, 'no_post', true]);
  account.seat.post = { ...POST, canComment: false };
  assert.equal((await comment(LINK)).reason, 'no_post');
  account.seat.post = null;
  assert.equal((await comment(LINK)).reason, 'no_post');
  account.seat.post = POST;
  for (const link of [undefined, 'https://www.linkedin.com/in/ada-comment', 'https://example.com/posts/x-activity-' + ACTIVITY, LINK + '?dashCommentUrn=x']) assert.equal((await comment(link)).reason, 'no_post', String(link));
  await researched('comment-undrafted.example');
  assert.equal((await prepareOffer({ domain: 'comment-undrafted.example', channel: 'linkedin', kind: 'comment', post: LINK }, REP, PLACE, deps)).reason, 'no_draft');
  // A newer draft by the time of the press closes the review.
  const stale = (await comment(LINK + '?utm=2')).offer;
  await save(domain);
  assert.match((await actOnOffer(stale.id, press({ act: 'comment' }), deps)).why, /has changed since this review/);
  assert.equal(account.calls.length, 2);
});

test('a rep is shown how their own LinkedIn account stands to a person, and the agent is not shown their messages', async () => {
  const domain = 'relationship.example';
  await researched(domain);
  const place = await accountThread(domain);
  const account = linkedin({ relation: 'connected' });
  account.seat.conversation = { state: 'found', messages: [{ mine: true, at: '2026-12-02T09:00:00.000Z', text: 'Thanks for connecting, Ada.' }, { mine: false, at: '2026-12-04T09:00:00.000Z', text: 'Happy to talk next week <!channel>.' }] };
  // Reading does not depend on sending being switched on.
  const deps = { settings: settings({ sendLinkedin: false }), seat: account.seatOf };

  const slack = slackRecorder();
  const told = await relationshipFromTurn(slack.call, turn(place), { domain, person: 'ada' }, deps);
  assert.deepEqual([told.posted, told.silent], [true, false]);
  // The agent learns whether they are connected, and nothing that was written.
  assert.match(told.note, /^The rep is connected with Ada Lovelace on LinkedIn\. .* You were not shown their messages: never describe, quote or guess at them\.$/);
  assert.ok(!JSON.stringify(told).includes('Happy to talk') && !JSON.stringify(told).includes('Thanks for connecting'));
  // The rep alone sees it: how they stand, and the last messages, as text.
  assert.deepEqual([slack.calls.length, slack.calls[0].operation, slack.calls[0].user, slack.calls[0].thread_ts], [1, 'chat.postEphemeral', REP.userId, place.threadTs]);
  assert.equal(slack.calls[0].blocks[0].text.text, `*LinkedIn  ·  Ada Lovelace*  ·  VP Engineering  ·  <${profileOf(domain)}|profile>\nAs Rep Example: connected.\n*Last messages*`);
  assert.deepEqual(slack.calls[0].blocks[1].text, { type: 'plain_text', text: 'You, 2 Dec 2026: Thanks for connecting, Ada.\n\nAda Lovelace, 4 Dec 2026: Happy to talk next week <!channel>.', emoji: false });
  assert.equal(ids(slack.calls[0]).length, 0);
  // One read, as the rep's account, and no write.
  assert.deepEqual([account.reads, account.calls], [[['conversation', 'acc_rep00001', 'ada-relationship']], []]);

  // Not connected and nothing written, and an invitation still waiting.
  account.seat.conversation = { state: 'none', messages: [] };
  account.seat.relation = 'not_connected';
  const apart = slackRecorder();
  assert.match((await relationshipFromTurn(apart.call, turn(place), { domain, person: 'ada-lovelace' }, deps)).note, /^The rep is not connected with Ada Lovelace on LinkedIn\./);
  assert.deepEqual([apart.calls[0].blocks.length, apart.calls[0].blocks[0].text.text.split('\n').slice(1)], [1, ['As Rep Example: not connected.', 'No messages between you on LinkedIn.']]);
  account.seat.relation = 'pending';
  assert.match((await relationshipFromTurn(slackRecorder().call, turn(place), { domain, person: 'ada-lovelace' }, deps)).note, /an invitation from the rep is waiting for an answer/);
  account.seat.relation = 'connected';
  // With nobody named it is the account's first contact, once the record gives one.
  assert.match((await relationshipFromTurn(slackRecorder().call, turn(place), { domain }, deps)).note, /Nothing on record says which person/);
  await store.updateAccount(domain, (record) => void (record.recommendation = { person: 'ada-lovelace', rationale: 'Leads engineering.', basis: 'agent', at }));
  assert.equal((await relationshipFromTurn(slackRecorder().call, turn(place), { domain }, deps)).posted, true);

  // Nothing is read or shown outside the thread's own account, for nobody in particular, for a person
  // with no profile on file, for a rep with no LinkedIn account here, or when LinkedIn does not answer.
  const none = slackRecorder();
  const reads = account.reads.length;
  for (const [auth, ask, with_, said] of [
    [null, { domain }, deps, /did not come from a person’s message in Slack/],
    [turn({ channelId: place.channelId, threadTs: '1765259999.000002' }), { domain }, deps, /This thread has no account/],
    [turn(place), { domain: 'another.example' }, deps, /This thread belongs to relationship\.example/],
    [turn(place), { domain, person: 'Charles Babbage' }, deps, /is not a published person/],
    [turn(place), { domain, person: 'grace-hopper' }, deps, /No LinkedIn profile is on file for Grace Hopper/],
    [turn(place), { domain }, { ...deps, seat: async () => ({ ok: false, reason: 'not_connected' }) }, /No LinkedIn account is connected for this rep/],
    [turn(place), { domain }, { ...deps, seat: async () => ({ ok: false, reason: 'not_configured' }) }, /LinkedIn is not set up on this server/],
  ]) {
    const refused = await relationshipFromTurn(none.call, auth, ask, with_);
    assert.deepEqual([refused.posted, refused.silent, said.test(refused.note)], [false, false, true], String(said));
  }
  assert.deepEqual([none.calls.length, account.reads.length], [0, reads]);
  account.seat.relation = 'fails';
  const silent = await relationshipFromTurn(none.call, turn(place), { domain }, deps);
  assert.deepEqual([silent.posted, /LinkedIn could not be read as the rep’s account just now/.test(silent.note), none.calls.length], [false, true, 0]);
  account.seat.relation = 'connected';

  // In the rep's own direct conversation it is an ordinary message and the whole answer.
  const dm = await accountThread(domain, 'D0REPDM003');
  const direct = slackRecorder();
  const inDm = await relationshipFromTurn(direct.call, turn(dm), { domain }, deps);
  assert.deepEqual([inDm.posted, inDm.silent, direct.calls[0].operation], [true, true, 'chat.postMessage']);
});
