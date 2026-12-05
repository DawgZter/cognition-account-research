// What Prose writes is what the rep sees. Prose is told the lengths, to leave no placeholder and to use
// no em dash with every request, and nothing in a request can make it obey. These tests hold what is done
// with a text that misses one, against saved records: it is saved as Prose wrote it, after one ask, it is
// what the review shows, and the rep can edit it. They also hold what is still kept back: a text that is
// no message a review could show, or that holds an address or a key.
//
// Showing is not sending. No message goes out with an em dash, and that is read where words go out: the
// rep's own press on the review, on exactly the words that would go. Nothing here reaches a provider:
// the account is written to a temporary store, Prose is a replaced request, and Gmail and LinkedIn are
// objects that note what they were asked to write.
//
// What they cannot show is that Prose heeds the lines it is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'outreach-em-dash-')), 'accounts');
process.env.ACCOUNT_STORE_DIR = storeDir;

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const prose = await import('../lib/prose.ts');
const { actOnOffer, prepareOffer } = await import('../lib/outreach-delivery.ts');
const libDir = fileURLToPath(new URL('../lib/', import.meta.url));

// ---------------------------------------------------------------- One invented account, and copy with no figure in it
const domain = 'dash.example.com';
const at = '2026-11-21T09:00:00.000Z';
const NOW = Date.UTC(2026, 11, 1, 12);
const PERSON = 'nadia-brandt';
const SUBJECT = 'Moving off the old queue';
const BODY = 'Nadia, your engineering pages say most consumers are still on the old queue.\n\nWould it help to compare notes on how other platform teams hand that kind of move to an agent?';
const NOTE = 'Nadia, your note on moving consumers off the old queue stood out. Would value connecting.';
const COPY = { subject: SUBJECT, body: BODY, linkedin: NOTE };
// The same sentence with the comma after the name set as an em dash: the same words, another mark.
const dashed = (text) => text.replace('Nadia, your', 'Nadia — your');
const DASHED_SUBJECT = 'Old queue — the move';
// Each part past the length Prose is told for it, and well inside what a message runs to.
const LONG_SUBJECT = 'Moving the last consumers off the old queue this year';
const LONG_BODY = 'Nadia, ' + 'the old queue is still in use and '.repeat(25) + 'is it worth a look?';
const LONG_NOTE = 'Nadia, ' + 'the old queue is still in use and '.repeat(10) + 'worth connecting?';
// What a text that cannot be kept is told, for an email that is not one.
const NOT_EMAIL = 'It is not an email as asked for: the subject on the first line, an empty line, then the body.';
// What the rep is told when a press would send words with an em dash, and under a field of their own edit.
const HOLD = 'This text uses an em dash (—), and no message goes out with one, so nothing was sent. Edit it to write a comma, a full stop or the words the sentence needs in its place, or ask for a new draft.';
const NO_DASH = 'uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';

// One passage of Cognition's knowledge to offer, and the knowledge it is found in.
const WHAT = 'Devin is deployed at some of the largest and most complex institutions in the world.';
const knowledge = [{ source: 'cognition-messaging', text: WHAT }];
const env = { PROSE_API_KEY: 'test-key' };
// Prose, as a replaced request. Every request it was sent is kept: which part, the system line and the
// brief. `reply` is what it answers for a part, given how often that part has been asked.
const lines = [];
const answering = (reply) => async (_url, init) => {
  const [system, user] = JSON.parse(init.body).messages.map((message) => message.content);
  const kind = /LinkedIn/.test(system) ? 'linkedin' : 'email';
  lines.push({ kind, system, user });
  return Response.json({ choices: [{ message: { content: reply(kind, lines.filter((line) => line.kind === kind).length) } }] });
};
const email = (subject, body) => subject + '\n\n' + body;
const clean = (kind) => (kind === 'email' ? email(SUBJECT, BODY) : NOTE);
// Prose answering with one copy, each part as given.
const writing = (copy) => (kind) => (kind === 'email' ? email(copy.subject, copy.body) : copy.linkedin);
const write = (reply = clean, over = {}) => outreach.writeDraft(domain, { person: PERSON, capabilities: [WHAT], ...over }, { knowledge, nowMs: NOW, prose: { env, http: answering(reply) } });
const asked = () => lines.map((line) => line.kind).sort();
const askedAgain = () => lines.filter((line) => /YOUR LAST TEXT COULD NOT BE USED/.test(line.user));
const file = () => join(storeDir, 'outreach', domain + '.json');
const saved = () => JSON.parse(readFileSync(file(), 'utf8'));
const stored = () => saved().drafts.at(-1);
// A version as it could have been saved while a model wrote the draft and Prose reworded it, written
// straight to the record.
const earlier = (over) => {
  const doc = saved();
  const last = doc.drafts.at(-1);
  const version = last.version + 1;
  doc.drafts.push({ ...last, id: `${PERSON}-v${version}`, version, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, written: undefined, edited: undefined, proof: undefined, ...over });
  writeFileSync(file(), JSON.stringify(doc, null, 2));
  return `${PERSON}-v${version}`;
};
const record = (over) => ({ status: 'kept', provider: 'Prose', at, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } }, ...over });
// A rep's own edit of one part of a version: the email with its subject, or the LinkedIn text.
const edit = (from, body, subject = SUBJECT) => outreach.saveRevision(domain, { draft: from }, { subject, body }, { nowMs: NOW });
const editNote = (from, body) => outreach.saveRevision(domain, { draft: from, part: 'linkedin' }, { body }, { nowMs: NOW });

// ---------------------------------------------------------------- The rep's own accounts, as stand-ins
// One rep, one place, and a sandbox recipient of this file's own on each channel. `writes` is every write
// Gmail or LinkedIn was asked to make.
const REP = { teamId: 'T0EXAMPLE', userId: 'U0REP00001' };
const PLACE = { channelId: 'C0PILOT001', threadTs: '1765250000.000100' };
const writes = [];
const gmail = {
  latestThread: async () => null,
  signature: async () => '',
  send: async (mime) => (writes.push(['send', mime]), { ok: true, id: 'gmail-' + writes.length }),
  saveDraft: async (mime) => (writes.push(['save', mime]), { ok: true, id: 'gmail-' + writes.length }),
};
const linkedin = {
  member: async (_account, slug) => ({ providerId: 'provider-' + slug, name: 'Nadia Brandt', relation: 'not_connected' }),
  invite: async (...args) => (writes.push(['invite', ...args]), { ok: true, id: 'li-' + writes.length }),
};
const delivery = {
  settings: { gmailConnector: 'accounts.google.com/test', senderDomains: [], sendEmail: true, sendLinkedin: true, linkedin: new Map(), sandbox: { email: 'nadia.brandt@sandbox.example.com', linkedin: 'nadia-brandt-sandbox' } },
  mailbox: async () => ({ ok: true, address: 'rep@cognition.example', client: gmail }),
  seat: async () => ({ ok: true, accountId: 'acc_rep00001', name: 'Rep Example', client: linkedin }),
};
let clicks = 0;
const press = (act) => ({ act, userId: REP.userId, teamId: REP.teamId, channelId: PLACE.channelId, click: 'click-' + ++clicks });
const review = async (channel) => {
  const prepared = await prepareOffer({ domain, channel, person: PERSON }, REP, PLACE, delivery);
  assert.equal(prepared.ok, true, prepared.note);
  return prepared.offer;
};
const written = () => writes.map(([name]) => name);

test('Prose is told the lengths, to leave no placeholder and to use no em dash in the system line of every request, for every text it is asked to write', async () => {
  const lengths = outreach.LIMITS;
  const asks = [
    { kind: 'email', forms: { email: 'first', linkedin: 'note' }, lengths },
    { kind: 'email', forms: { email: 'reply', linkedin: 'note' }, lengths },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'note' }, lengths },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'message' }, lengths },
    { kind: 'linkedin', forms: { email: 'first', linkedin: 'comment' }, lengths },
  ];
  for (const ask of asks) {
    const what = ask.kind + ' ' + ask.forms[ask.kind];
    const request = prose.proseRequest('Brief.', ask);
    // The documented request and nothing beside it: the model and the messages, a system line and the brief.
    assert.deepEqual([Object.keys(request), request.model, request.messages.map((message) => message.role), request.messages[1].content], [['model', 'messages'], 'prose', ['system', 'user'], 'Brief.'], what);
    // The rule stands between what Prose is told of its task and what it is asked to return, whole.
    assert.match(request.messages[0].content, /No placeholder, no signature block, no note to the rep and no markdown\. Never use an em dash \(—\)\. Where a sentence would take one, write a comma, a full stop or the words the sentence needs\. Write a /, what);
    // The lengths are said with what is asked for: this is where they are held now, and nowhere after.
    if (ask.kind === 'email') assert.match(request.messages[0].content, /at most 6 words, with no label[\s\S]*at most 120 words/, what);
    else assert.match(request.messages[0].content, /At most 300 characters, spaces included\./, what);
    // A text handed back to be written again goes with the same line.
    const again = prose.proseRequest('Brief.', { ...ask, again: { text: 'A text.', problem: NOT_EMAIL } });
    assert.equal(again.messages[0].content, request.messages[0].content, what);
    assert.equal(again.messages[1].content, 'Brief.\n\nYOUR LAST TEXT COULD NOT BE USED\nA text.\n\nWhy: ' + NOT_EMAIL + ' Write it again from the brief, without that.', what);
  }
  // One line for every text, so none can be asked for without it: everything up to the end of the rule
  // is the same whatever is asked for, and only what follows says which text to return.
  const TOLD = ' Never use an em dash (—). Where a sentence would take one, write a comma, a full stop or the words the sentence needs.';
  const told = asks.map((ask) => prose.proseRequest('Brief.', ask).messages[0].content);
  assert.ok(told.every((line) => line.indexOf(TOLD) > 0));
  assert.equal(new Set(told.map((line) => line.slice(0, line.indexOf(TOLD) + TOLD.length))).size, 1);
  assert.equal(new Set(told).size, asks.length, 'and each says what it is asked to return');

  // The mark, and the longer dashes set in its place. A hyphen, a double hyphen and the en dash of a range are other marks.
  for (const point of [0x2014, 0x2015, 0x2e3a, 0x2e3b]) assert.equal(prose.emDashIn(`The move is half done${String.fromCodePoint(point)}worth a look?`), true, 'U+' + point.toString(16));
  // The character this file and the rule's own text write is the em dash itself, U+2014, and the en dash is U+2013.
  assert.deepEqual(['—'.codePointAt(0), '–'.codePointAt(0)], [0x2014, 0x2013]);
  assert.equal(prose.emDashIn('The move is half done — worth a look?'), true);
  for (const fine of ['A well-known, low-risk move.', 'Between 2019–2021 the team doubled.', 'Run it with --legacy - it is slower.', '']) assert.equal(prose.emDashIn(fine), false, fine);
  // A link and an address are not prose, and are not read for it. The words around them are.
  assert.equal(prose.emDashIn('It is written up at https://example.com/old—queue.'), false);
  assert.equal(prose.emDashIn('Ask nadia.brandt@example.com, or see (https://example.com/old—queue).'), false);
  assert.equal(prose.emDashIn('See https://example.com/old—queue — it is short.'), true);

  // Nothing replaces a character in anybody's text, in either module.
  for (const name of ['prose.ts', 'outreach.ts']) assert.doesNotMatch(readFileSync(join(libDir, name), 'utf8'), /replace(?:All)?\([^\n)]*(?:—|\\u2014|EM_DASH)/, name);
  assert.doesNotMatch(readFileSync(join(libDir, 'prose.ts'), 'utf8'), /^import /m);
});

test('what Prose writes is saved and shown as it wrote it after one ask, whatever its length, its punctuation or what it leaves to fill in', async () => {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Marlow Freight', industry: 'Logistics', headcount: 400 };
    account.people = { [PERSON]: { key: PERSON, name: 'Nadia Brandt', firstName: 'Nadia', lastName: 'Brandt', title: 'Director of Platform', source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' } } };
    account.signals = {
      status: 'available',
      runId: account.run.id,
      startedAt: account.run.startedAt,
      findings: [{ id: 'move', title: 'Consumers are still on the old queue', summary: 'The engineering pages say most consumers are still on the old queue.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 90, currentUntil: '2027-02-19T00:00:00.000Z', people: [], sources: [{ url: `https://${domain}/engineering/leaving-the-old-queue`, canonical: `${domain}/engineering/leaving-the-old-queue`, publisher: domain, date: '2026-11-20', passage: 'Most consumers are still on the old queue, and the rest will take us most of next year.', relation: 'company_engineering', supports: 'The engineering pages say so in their own words.', readAt: at }], recordedAt: at, confirmedAt: at, runId: 'run' }],
      tools: [],
      orgs: [],
    };
  });
  await research.settleRun(domain, 'completed');

  // What is still kept back is a text no review could show, or one holding what is never saved: an email
  // with no body under its subject, an address, a key. Prose is handed it once more with why, and when it
  // comes back the same nothing is saved. The key is put together here so that none is written in this file.
  const key = 'dl_' + 'a1b2c3'.repeat(3);
  const kept = (part, why) => `${part} could not be kept. ${why}`;
  for (const [reply, parts, why] of [
    [(kind) => (kind === 'email' ? SUBJECT : NOTE), { email: 'refused', linkedin: 'written' }, NOT_EMAIL],
    [(kind) => (kind === 'email' ? email(SUBJECT, BODY) : NOTE + ' Write to nadia.brandt@dash.example.com.'), { email: 'written', linkedin: 'refused' }, 'It is not a message to a prospect: the copy holds an email address.'],
    [(kind) => (kind === 'email' ? email(SUBJECT, BODY + '\n\nThe key is ' + key + '.') : NOTE), { email: 'refused', linkedin: 'written' }, 'It is not a message to a prospect: the copy holds what looks like a key.'],
  ]) {
    lines.length = 0;
    const part = parts.email === 'refused' ? 'email' : 'linkedin';
    const refused = await write(reply);
    assert.deepEqual([refused.written, refused.saved, refused.processing, refused.parts, refused.detail, refused.copy], [false, false, 'refused', parts, kept(part === 'email' ? 'The email' : 'The LinkedIn text', why), undefined]);
    assert.deepEqual(asked(), part === 'email' ? ['email', 'email', 'linkedin'] : ['email', 'linkedin', 'linkedin']);
    const again = askedAgain();
    assert.deepEqual([again.length, again[0].kind, again[0].user.endsWith('\n\nWhy: ' + why + ' Write it again from the brief, without that.')], [1, part, true]);
  }
  // Nothing was written to the record for any of them.
  assert.equal(existsSync(file()), false);
  // Told what was wrong, Prose returns an email. That text is kept, as Prose wrote it the second time.
  lines.length = 0;
  const second = await write((kind, nth) => (kind === 'email' ? (nth === 1 ? SUBJECT : email(SUBJECT, BODY)) : NOTE));
  assert.deepEqual([second.written, second.processing, second.copy, asked(), stored().written.asks], [true, 'written', COPY, ['email', 'email', 'linkedin'], 3]);

  // Everything else Prose writes is the version, as written, from the first answer. Each of these was
  // once handed back to Prose or kept from the rep. None is now: the text is saved word for word, Prose
  // is asked for each part once and is never handed its text back, and the read a review is made from
  // gives the same words.
  assert.deepEqual([LONG_SUBJECT.split(' ').length > 6, LONG_BODY.split(' ').length > 120, LONG_NOTE.length > 300], [true, true, true]);
  for (const [what, over] of [
    ['an em dash in the email', { body: dashed(BODY) }],
    ['an em dash in the subject', { subject: DASHED_SUBJECT }],
    ['an em dash in the LinkedIn text', { linkedin: dashed(NOTE) }],
    ['an email past its length', { body: LONG_BODY }],
    ['a subject past its length', { subject: LONG_SUBJECT }],
    ['a LinkedIn text past its length', { linkedin: LONG_NOTE }],
    ['a placeholder in the email', { body: BODY.replace('Nadia,', '[First Name],') }],
    ['a placeholder in braces in the LinkedIn text', { linkedin: NOTE.replace('Nadia,', '{first_name},') }],
    ['a line that reads as a note', { body: BODY + '\n\nNote: the old queue is theirs to name.' }],
    ['all of it at once', { subject: DASHED_SUBJECT, body: dashed(LONG_BODY.replace('Nadia, the', 'Nadia, your [Team] says the')), linkedin: dashed(NOTE) }],
  ]) {
    const wrote = { ...COPY, ...over };
    assert.notDeepEqual(wrote, COPY, what);
    lines.length = 0;
    const made = await write(writing(wrote));
    assert.deepEqual([made.written, made.saved, made.processing, made.copy], [true, true, 'written', wrote], what);
    assert.deepEqual([asked(), askedAgain().length, stored().written.asks], [['email', 'linkedin'], 0, 2], what);
    // The lines that tell Prose how to write went with the request, as with every one. They are guidance.
    for (const line of lines) assert.match(line.system, line.kind === 'email' ? / Never use an em dash \(—\)\. [\s\S]*at most 120 words/ : / Never use an em dash \(—\)\. [\s\S]*At most 300 characters/, what);
    assert.deepEqual([stored().id, stored().email, stored().linkedin], [made.id, { subject: wrote.subject, body: wrote.body }, wrote.linkedin], what);
    const shown = await outreach.latestDraft(domain, PERSON);
    assert.deepEqual([shown.ready, shown.draft?.id, shown.copy, shown.note], [true, made.id, wrote, undefined], what);
  }

  // A link is copied as it is. One made with that character, which the rep gave, is not the copy's
  // punctuation, so it holds nothing back at the send either.
  const linked = BODY + '\n\nIt is written up at https://dash.example.com/old—queue.';
  const withLink = await write(writing({ ...COPY, body: linked }), { direction: 'Point to https://dash.example.com/old—queue for the write-up.' });
  assert.deepEqual([withLink.written, withLink.copy.body, outreach.sendHold(SUBJECT, linked)], [true, linked, null]);
});

test('showing is not sending: the review shows a text with an em dash as Prose wrote it, the press that would send it sends nothing, and the rep’s own edit goes', async () => {
  // Prose writes the mark in the email. The version is saved with it, and the rep's review is of those words.
  lines.length = 0;
  const first = await write(writing({ ...COPY, body: dashed(BODY) }));
  assert.deepEqual([first.written, first.copy], [true, { ...COPY, body: dashed(BODY) }]);
  const shown = await review('email');
  assert.deepEqual([shown.draft, shown.subject, shown.text, shown.state], [first.id, SUBJECT, dashed(BODY), 'offered']);
  // The press to send is the rep's own, and it is where the words are read. Nothing is sent, the review
  // stands as it was, and the rep is told why. A second press is told the same.
  for (const _ of [1, 2]) {
    const held = await actOnOffer(shown.id, press('send'), delivery);
    assert.deepEqual([held.kind, held.why, held.offer?.state, held.offer?.text, writes.length], ['again', HOLD, 'offered', dashed(BODY), 0]);
  }
  // The rep edits it. Their own text is read before it is saved: with the mark still in it, or set in the
  // subject, it is refused under the field that holds it, and nothing they typed is replaced.
  const inBody = await edit(first.id, dashed(BODY));
  assert.deepEqual([inBody.ok, inBody.reason, inBody.why, inBody.problems], [false, 'refused', 'The email ' + NO_DASH, [{ field: 'body', text: 'The email ' + NO_DASH }]]);
  const inSubject = await edit(first.id, BODY, DASHED_SUBJECT);
  assert.deepEqual([inSubject.ok, inSubject.problems], [false, [{ field: 'subject', text: 'The subject ' + NO_DASH }]]);
  assert.equal(stored().id, first.id);
  // Written with the comma, it is saved exactly as they wrote it, with Prose asked nothing. What Prose
  // wrote stays on the record as it was written.
  const prompts = lines.length;
  const theirs = await edit(first.id, BODY);
  assert.equal(theirs.ok, true, theirs.why);
  assert.deepEqual([stored().id, stored().email, stored().edited.from, saved().drafts.at(-2).email.body, lines.length], [theirs.draft, { subject: SUBJECT, body: BODY }, first.id, dashed(BODY), prompts]);
  // The review made of the earlier words no longer shows what would go, so it closes. One made of the
  // rep's text sends it, once.
  assert.deepEqual([(await actOnOffer(shown.id, press('send'), delivery)).kind, writes.length], ['closed', 0]);
  const sent = await actOnOffer((await review('email')).id, press('send'), delivery);
  assert.deepEqual([sent.kind, sent.offer?.state, written()], ['done', 'sent', ['send']]);

  // The mark in the LinkedIn text alone. It holds back neither the email of that version nor an edit of
  // it: the rep changes the email, and the LinkedIn text goes into the next version as they were shown it.
  const second = await write(writing({ ...COPY, linkedin: dashed(NOTE) }));
  assert.deepEqual([outreach.sendHold(second.copy.subject, second.copy.body), outreach.sendHold(second.copy.linkedin)], [null, HOLD]);
  const mine = BODY.replace('Would it help to compare notes', 'Could we compare notes');
  const edited = await edit(second.id, mine);
  assert.equal(edited.ok, true, edited.why);
  assert.deepEqual([stored().id, stored().email.body, stored().linkedin], [edited.draft, mine, dashed(NOTE)]);
  // Its review as a connection note shows the text as Prose wrote it, and the press sends no invitation.
  const note = await review('linkedin');
  assert.deepEqual([note.draft, note.kind, note.text], [edited.draft, 'note', dashed(NOTE)]);
  const heldNote = await actOnOffer(note.id, press('invite'), delivery);
  assert.deepEqual([heldNote.kind, heldNote.why, written()], ['again', HOLD, ['send']]);
  // The rep writes the comma in the LinkedIn text, from a version whose email is their own, and it goes.
  const theirNote = await editNote(edited.draft, NOTE);
  assert.equal(theirNote.ok, true, theirNote.why);
  assert.deepEqual([stored().email.body, stored().linkedin, stored().edited.part], [mine, NOTE, 'linkedin']);
  const invited = await actOnOffer((await review('linkedin')).id, press('invite'), delivery);
  assert.deepEqual([invited.kind, invited.offer?.state, written(), writes.at(-1).at(-1)], ['done', 'sent', ['send', 'invite'], NOTE]);

  // The reverse: the mark in the email, and the rep edits the LinkedIn text. That is saved too, with the
  // email as they were shown it, which is still not sent as it is.
  const third = await write(writing({ subject: DASHED_SUBJECT, body: dashed(BODY), linkedin: LONG_NOTE }));
  const shorter = await editNote(third.id, NOTE);
  assert.equal(shorter.ok, true, shorter.why);
  const now = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([now.ready, now.draft?.id, now.copy], [true, shorter.draft, { subject: DASHED_SUBJECT, body: dashed(BODY), linkedin: NOTE }]);
  assert.deepEqual([outreach.sendHold(now.copy.subject, now.copy.body), outreach.sendHold('', BODY), outreach.sendHold(now.copy.linkedin)], [HOLD, null, null]);
  // Saving it to the rep's own Gmail drafts sends nothing to anyone, so that press is not held.
  const forDrafts = await review('email');
  assert.deepEqual([forDrafts.subject, forDrafts.text], [DASHED_SUBJECT, dashed(BODY)]);
  const kept = await actOnOffer(forDrafts.id, press('save'), delivery);
  assert.deepEqual([kept.kind, kept.offer?.state, written()], ['done', 'saved', ['send', 'invite', 'save']]);

  // Both places a review is made from, and acted on, read the copy through the one function.
  assert.equal(readFileSync(join(libDir, 'outreach-delivery.ts'), 'utf8').match(/await latestDraft\(/g).length, 2);
});

test('a version saved the earlier way is shown with the em dash it was saved with, and nothing is replaced in it', async () => {
  // Written the earlier way, and through Prose as it stood then: in the email, in the subject, in the note.
  for (const over of [{ email: { subject: SUBJECT, body: dashed(BODY) } }, { email: { subject: DASHED_SUBJECT, body: BODY } }, { linkedin: dashed(NOTE) }]) {
    const id = earlier({ ...over, polish: record() });
    const read = await outreach.latestDraft(domain, PERSON);
    assert.deepEqual([read.ready, read.draft?.id, read.copy, read.note], [true, id, { ...COPY, ...(over.email ?? {}), ...(over.linkedin ? { linkedin: over.linkedin } : {}) }, undefined]);
  }
  // In a rewrite the agent accepted then, which is the copy of that version.
  const accepted = earlier({ polish: record({ status: 'accepted', parts: { email: { result: 'candidate' }, linkedin: { result: 'unchanged' } }, candidate: { email: dashed(BODY) }, email: dashed(BODY), review: { at, email: { decision: 'accept', reason: 'Same two statements and the same ask.' } } }) });
  const reviewed = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([reviewed.ready, reviewed.draft?.id, reviewed.copy], [true, accepted, { ...COPY, body: dashed(BODY) }]);
  assert.deepEqual([stored().email.body, stored().polish.email], [BODY, dashed(BODY)]);
  // What stands between any of them and the person is the press, as for a version Prose wrote today.
  assert.equal(outreach.sendHold(reviewed.copy.subject, reviewed.copy.body), HOLD);
  // One that never came through then has no copy, as before: that is its record, and not its punctuation.
  earlier({ polish: undefined });
  const never = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([never.ready, never.copy], [false, undefined]);
  assert.match(never.note, /has not come through its review, so it has no copy to send\./);
});
