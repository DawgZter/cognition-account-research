// No message goes out with an em dash. Prose is told so with every request, and since nothing in a
// request can make it obey, the text is read wherever words come in or go out. These tests hold both
// halves against saved records: what Prose is sent, and what the write, the review, a rep's own edit and
// the read for sending each do with a text that holds one. Nothing here reaches a provider: the account
// is written to a temporary store and Prose is a replaced request.
//
// What they cannot show is that Prose heeds the line it is sent. That is why the checks exist.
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
const RULE = 'It uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';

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
const write = (reply = clean, over = {}) => outreach.writeDraft(domain, { person: PERSON, capabilities: [WHAT], ...over }, { knowledge, nowMs: NOW, prose: { env, http: answering(reply) } });
const CHECKED = 'Each statement is the engineering pages’ own, as the passage has it.';
const approved = { decision: 'approve', reason: CHECKED };
const review = (id, over = {}) => outreach.reviewDraft(domain, PERSON, { findings: ['move'], email: approved, linkedin: approved, ...over }, NOW, id);
const file = () => join(storeDir, 'outreach', domain + '.json');
const saved = () => JSON.parse(readFileSync(file(), 'utf8'));
const stored = () => saved().drafts.at(-1);
// A version as it could have been saved before the rule, written straight to the record. By default it
// is one written the earlier way, when a model wrote the draft and Prose reworded it.
const earlier = (over) => {
  const doc = saved();
  const last = doc.drafts.at(-1);
  const version = last.version + 1;
  doc.drafts.push({ ...last, id: `${PERSON}-v${version}`, version, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, written: undefined, edited: undefined, proof: undefined, ...over });
  writeFileSync(file(), JSON.stringify(doc, null, 2));
  return `${PERSON}-v${version}`;
};
const record = (over) => ({ status: 'kept', provider: 'Prose', at, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } }, ...over });
// The record of a version Prose wrote, as the write keeps it, with the review given.
const authored = (reviewed) => ({ by: 'Prose', at, asks: 2, forms: { email: 'first', linkedin: 'note' }, given: { findings: ['move'], capabilities: [], notes: [] }, ...(reviewed ? { review: { at, email: approved, linkedin: approved } } : {}) });

test('Prose is told to use no em dash in the system line of every request, for every text it is asked to write', async () => {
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
    assert.match(request.messages[0].content, /no markdown\. Never use an em dash \(—\)\. Where a sentence would take one, write a comma, a full stop or the words the sentence needs\. Write a /, what);
    // A text handed back to be written again goes with the same line.
    const again = prose.proseRequest('Brief.', { ...ask, again: { text: 'A text.', problem: RULE } });
    assert.equal(again.messages[0].content, request.messages[0].content, what);
    assert.equal(again.messages[1].content, 'Brief.\n\nYOUR LAST TEXT COULD NOT BE USED\nA text.\n\nWhy: ' + RULE + ' Write it again from the brief, without that.', what);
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

  // The rule is held by reading. Nothing replaces a character in anybody's text, in either module.
  for (const name of ['prose.ts', 'outreach.ts']) assert.doesNotMatch(readFileSync(join(libDir, name), 'utf8'), /replace(?:All)?\([^\n)]*(?:—|\\u2014|EM_DASH)/, name);
  assert.doesNotMatch(readFileSync(join(libDir, 'prose.ts'), 'utf8'), /^import /m);
});

test('a text Prose writes with an em dash is handed back to it once with why, and no version is saved while a part still holds one', async () => {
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

  // Prose writes the mark in one part, also when it is told what was wrong and asked once more. Whichever
  // part holds it, the subject, the email or the LinkedIn text, nothing is saved, and the answer says why.
  const kept = (part) => `${part} could not be kept. ${RULE}`;
  for (const [reply, parts, detail, asked] of [
    [(kind) => (kind === 'email' ? email(SUBJECT, dashed(BODY)) : NOTE), { email: 'refused', linkedin: 'written' }, kept('The email'), ['email', 'email', 'linkedin']],
    [(kind) => (kind === 'email' ? email(DASHED_SUBJECT, BODY) : NOTE), { email: 'refused', linkedin: 'written' }, kept('The email'), ['email', 'email', 'linkedin']],
    [(kind) => (kind === 'email' ? email(SUBJECT, BODY) : dashed(NOTE)), { email: 'written', linkedin: 'refused' }, kept('The LinkedIn text'), ['email', 'linkedin', 'linkedin']],
  ]) {
    lines.length = 0;
    const refused = await write(reply);
    assert.deepEqual([refused.written, refused.saved, refused.processing, refused.parts, refused.detail, refused.copy], [false, false, 'refused', parts, detail, undefined]);
    assert.deepEqual(lines.map((line) => line.kind).sort(), asked);
    // Every request carried the rule, and the second ask of the part handed Prose its own text with why.
    for (const line of lines) assert.match(line.system, / Never use an em dash \(—\)\. /, line.kind);
    const again = lines.filter((line) => /YOUR LAST TEXT COULD NOT BE USED/.test(line.user));
    assert.deepEqual([again.length, again[0].kind, again[0].user.includes(' — '), again[0].user.endsWith('\n\nWhy: ' + RULE + ' Write it again from the brief, without that.')], [1, parts.email === 'refused' ? 'email' : 'linkedin', true, true]);
  }
  // Nothing was written to the record for any of them.
  assert.equal(existsSync(file()), false);

  // Told what was wrong, Prose writes it with a comma. That text is kept, as Prose wrote it the second
  // time: nothing was replaced in the first, which is nowhere on the record.
  lines.length = 0;
  const first = await write((kind, nth) => (kind === 'email' ? email(SUBJECT, nth === 1 ? dashed(BODY) : BODY) : NOTE));
  assert.deepEqual([first.written, first.processing, first.email, first.linkedin, first.copy], [true, 'waiting', { subject: SUBJECT, body: BODY }, NOTE, undefined]);
  assert.deepEqual([lines.map((line) => line.kind).sort(), stored().written.asks, JSON.stringify(saved()).includes('—')], [['email', 'email', 'linkedin'], 3, false]);
  const settled = await review(first.id);
  assert.deepEqual([settled.processing, settled.copy], ['reviewed', COPY]);

  // A link is copied as it is. One made with that character, which the rep gave, is not the copy's
  // punctuation: the version is saved, and the link is in the copy exactly as Prose wrote it.
  const linked = BODY + '\n\nIt is written up at https://dash.example.com/old—queue.';
  const second = await write((kind) => (kind === 'email' ? email(SUBJECT, linked) : NOTE), { direction: 'Point to https://dash.example.com/old—queue for the write-up.', revise: true });
  assert.deepEqual([second.written, second.email.body], [true, linked]);
  await review(second.id);
  const sendable = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.copy.body], [true, second.id, linked]);
});

test('the review keeps no em dash either: a correction that holds one is not kept, and a text that waited since before the rule is not approved with one', async () => {
  lines.length = 0;
  const waiting = await write();
  assert.deepEqual([waiting.written, waiting.processing], [true, 'waiting']);
  // A correction that sets the mark in the email, in its subject or in the LinkedIn text is refused, and
  // the version goes on waiting as Prose wrote it.
  const fixing = (text, more = {}) => ({ decision: 'correct', text, reason: 'Put the hedge back as the passage has it.', ...more });
  await assert.rejects(review(waiting.id, { email: fixing(dashed(BODY)) }), /The corrected email is not kept\. It uses an em dash \(—\), and no message goes out with one\./);
  await assert.rejects(review(waiting.id, { email: fixing(BODY, { subject: DASHED_SUBJECT }) }), /The corrected email is not kept\. It uses an em dash \(—\), and no message goes out with one\./);
  await assert.rejects(review(waiting.id, { linkedin: fixing(dashed(NOTE)) }), /The corrected LinkedIn text is not kept\. It uses an em dash \(—\), and no message goes out with one\./);
  assert.deepEqual([stored().id, stored().written.review, stored().written.email, stored().email.body], [waiting.id, undefined, undefined, BODY]);
  // The same correction with the sentence written out is kept, and is the copy.
  const better = BODY.replace('Would it help to compare notes', 'Would it be useful to compare notes');
  const corrected = await review(waiting.id, { email: fixing(better) });
  assert.deepEqual([corrected.processing, corrected.copy], ['reviewed', { ...COPY, body: better }]);

  // A text Prose wrote before the rule, with the mark in it, and reviewed only now. It is not approved as
  // it is, in whichever part the mark is. A correction that writes the comma is kept, and what Prose
  // wrote stays on the record as it was written: nothing is replaced in it.
  const before = earlier({ email: { subject: SUBJECT, body: dashed(BODY) }, written: authored(false) });
  await assert.rejects(review(before), /The email cannot be approved as it is\. It uses an em dash \(—\), and no message goes out with one\..* Correct it with the em dash written out, or reject the text\./);
  assert.deepEqual([stored().id, stored().written.review], [before, undefined]);
  const mended = await review(before, { email: fixing(BODY) });
  assert.deepEqual([mended.processing, mended.copy, stored().email.body, stored().written.email], ['reviewed', COPY, dashed(BODY), BODY]);
  assert.equal((await outreach.latestDraft(domain, PERSON)).ready, true);
  const inNote = earlier({ linkedin: dashed(NOTE), written: authored(false) });
  await assert.rejects(review(inNote), /The LinkedIn text cannot be approved as it is\. It uses an em dash \(—\)/);
  // Rejecting it needs no correction: the version then has no copy at all.
  const rejected = await review(inNote, { findings: undefined, linkedin: { decision: 'reject', reason: 'It only sets the comma as an em dash.' } });
  assert.deepEqual([rejected.processing, rejected.copy], ['rejected', undefined]);
});

test('the copy of a version saved before the rule is not put in a review to send while it holds an em dash, a rep’s own edit is not saved with one, and a new version is sent', async () => {
  const note = /^The latest draft to Nadia Brandt uses an em dash \(—\), and no message goes out with one\. Have outreach write a new version without it, and give the rep the draft it returns\.$/;
  // Written the earlier way, and through Prose as it stood then.
  earlier({ email: { subject: SUBJECT, body: dashed(BODY) }, polish: record() });
  const written = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([written.ready, written.copy, note.test(written.note)], [false, undefined, true], written.note);
  // In the subject alone, and in the note alone: the one read covers every part that can go out.
  earlier({ email: { subject: DASHED_SUBJECT, body: BODY }, polish: record() });
  assert.match((await outreach.latestDraft(domain, PERSON)).note, note);
  const inNote = earlier({ linkedin: dashed(NOTE), polish: record() });
  assert.match((await outreach.latestDraft(domain, PERSON)).note, note);

  // A rep cannot edit their way round it. The LinkedIn copy is not theirs to change in the editor, so an
  // edit of the email of that version is not saved, and they are told what stands in the way.
  const edit = (from, text, subject = SUBJECT) => outreach.saveRevision(domain, { draft: from }, { subject, body: text }, { nowMs: NOW });
  const mine = BODY.replace('Would it help to compare notes', 'Could we compare notes');
  const held = await edit(inNote, mine);
  assert.deepEqual([held.ok, held.reason, held.why], [false, 'superseded', 'The draft this review was made from uses an em dash (—) in its LinkedIn copy, which is not edited here, and no message goes out with one. Nothing was changed. Ask for a new draft.']);
  assert.equal(stored().id, inNote);

  // In a rewrite the agent accepted then, which is the copy of that version.
  earlier({ polish: record({ status: 'accepted', parts: { email: { result: 'candidate' }, linkedin: { result: 'unchanged' } }, candidate: { email: dashed(BODY) }, email: dashed(BODY), review: { at, email: { decision: 'accept', reason: 'Same two statements and the same ask.' } } }) });
  const reviewed = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([reviewed.ready, note.test(reviewed.note)], [false, true], reviewed.note);
  // And in a text Prose wrote and the review approved before the rule.
  earlier({ email: { subject: SUBJECT, body: dashed(BODY) }, written: authored(true), polish: undefined });
  const approvedThen = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([approvedThen.ready, note.test(approvedThen.note)], [false, true], approvedThen.note);
  // Nothing was replaced in any of them: each is on record as it was saved.
  assert.deepEqual([stored().email.body, saved().drafts.at(-2).polish.email], [dashed(BODY), dashed(BODY)]);

  // Both places a review is made from, and acted on, read the copy through that one function.
  assert.equal(readFileSync(join(libDir, 'outreach-delivery.ts'), 'utf8').match(/await latestDraft\(/g).length, 2);

  // The way on is a new version, which Prose writes without one and which can be sent.
  lines.length = 0;
  const fresh = await write();
  await review(fresh.id);
  const now = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([now.ready, now.draft.id, now.copy], [true, fresh.id, COPY]);
  assert.equal(prose.emDashIn([now.copy.subject, now.copy.body, now.copy.linkedin].join('\n')), false);

  // The rep's own edit of that email is read the same way before it is saved. With the mark in the text
  // or in the subject it is refused under the field that holds it, and nothing they typed is replaced.
  const noDash = 'uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';
  const inBody = await edit(fresh.id, dashed(mine));
  assert.deepEqual([inBody.ok, inBody.reason, inBody.why, inBody.problems], [false, 'refused', 'The email ' + noDash, [{ field: 'body', text: 'The email ' + noDash }]]);
  const inSubject = await edit(fresh.id, mine, DASHED_SUBJECT);
  assert.deepEqual([inSubject.ok, inSubject.problems], [false, [{ field: 'subject', text: 'The subject ' + noDash }]]);
  assert.equal(stored().id, fresh.id);
  // Written with a comma, it is saved exactly as they wrote it, with Prose asked nothing, and can be sent.
  const asked = lines.length;
  const theirs = await edit(fresh.id, mine);
  const last = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([theirs.ok, last.ready, last.draft.id, last.copy, stored().edited.from, lines.length], [true, true, theirs.draft, { ...COPY, body: mine }, fresh.id, asked]);
});
