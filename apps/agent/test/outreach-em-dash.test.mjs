// No message goes out with an em dash. Prose is told so with every request, and since nothing in a
// request can make it obey, the text is read wherever words come in or go out. These tests hold both
// halves against saved records: what Prose is sent, and what the save, the rewrite gate, the review and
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

const env = { PROSE_API_KEY: 'test-key' };
// Prose, as a replaced request. Every system line it was sent is kept, with the kind of copy it came with.
const lines = [];
const answering = (rewrite) => async (_url, init) => {
  const body = JSON.parse(init.body);
  const kind = /email body/.test(body.messages[0].content) ? 'email' : 'linkedin';
  lines.push([kind, body.messages[0].content]);
  const reply = rewrite(body.messages[1].content, kind);
  return typeof reply === 'number' ? new Response('no', { status: reply }) : Response.json({ choices: [{ message: { content: reply } }] });
};
const unchanged = (copy) => copy;
const save = (over, rewrite) => outreach.saveDraft(domain, { person: PERSON, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, findings: ['move'], ...over }, { knowledge: [], nowMs: NOW, prose: { env, http: answering(rewrite) } });
const file = () => join(storeDir, 'outreach', domain + '.json');
const saved = () => JSON.parse(readFileSync(file(), 'utf8'));
const stored = () => saved().drafts.at(-1);
// A version as it could have been saved before the rule, written straight to the record.
const earlier = (over) => {
  const doc = saved();
  const last = doc.drafts.at(-1);
  const version = last.version + 1;
  doc.drafts.push({ ...last, id: `${PERSON}-v${version}`, version, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, ...over });
  writeFileSync(file(), JSON.stringify(doc, null, 2));
  return `${PERSON}-v${version}`;
};
const record = (over) => ({ status: 'kept', provider: 'Prose', at, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } }, ...over });

test('Prose is told to use no em dash in the system line of every request, for an email and for a LinkedIn text alike', async () => {
  for (const kind of ['email', 'linkedin']) {
    const request = prose.proseRequest('Copy.', kind);
    // The documented request and nothing beside it: the model and the messages, a system line and the copy.
    assert.deepEqual([Object.keys(request), request.model, request.messages.map((message) => message.role), request.messages[1].content], [['model', 'messages'], 'prose', ['system', 'user'], 'Copy.'], kind);
    assert.match(request.messages[0].content, / Never use an em dash \(—\)\. Where the text has one, or a sentence would take one, write a comma, a full stop or the words the sentence needs\. Do not make it longer\. Return only the rewritten text\.$/, kind);
  }
  // One line for both kinds, so neither can be asked without it.
  const [email, linkedin] = ['email', 'linkedin'].map((kind) => prose.proseRequest('Copy.', kind).messages[0].content);
  assert.equal(email.slice(email.indexOf(' Keep every name')), linkedin.slice(linkedin.indexOf(' Keep every name')));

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

test('a draft that holds an em dash is not saved and is not sent to Prose, whichever part holds it', async () => {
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

  const inSubject = { email: { subject: 'Old queue — the move', body: BODY } };
  const inBody = { email: { subject: SUBJECT, body: dashed(BODY) } };
  const inNote = { linkedin: dashed(NOTE) };
  for (const over of [inSubject, inBody, inNote]) await assert.rejects(save(over, unchanged), /The copy uses an em dash \(—\), and no message goes out with one\. Write a comma, a full stop or the words the sentence needs in its place/);
  // Refused before anything was written or asked.
  assert.deepEqual([lines.length, existsSync(file())], [0, false]);

  // A link is copied as it is. One made with that character is not the copy's punctuation: the version is
  // saved, and the link is in the copy exactly as it was written.
  const linked = BODY + '\n\nIt is written up at https://dash.example.com/old—queue.';
  const first = await save({ email: { subject: SUBJECT, body: linked } }, unchanged);
  assert.deepEqual([first.saved, first.processing, first.parts, first.copy], [true, 'kept', { email: 'unchanged', linkedin: 'unchanged' }, { ...COPY, body: linked }]);
  assert.equal(stored().email.body, linked);
  const sendable = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([sendable.ready, sendable.copy.body], [true, linked]);
});

test('a rewrite from Prose that holds an em dash is refused, on a save and on a later ask, and the draft as written stands', async () => {
  lines.length = 0;
  // Prose returns the same words with the mark in. Nothing else about the rewrite is wrong, so the rule is what refuses it.
  assert.equal(outreach.keepsFacts(BODY, dashed(BODY), ['Nadia', 'Marlow Freight']), null);
  const refused = await save({}, dashed);
  const why = (part) => `${part} is kept as written, because in the rewrite it uses an em dash (—), and no message goes out with one.`;
  assert.deepEqual([refused.status, refused.processing, refused.parts, refused.candidate, refused.copy], ['kept', 'kept', { email: 'refused', linkedin: 'refused' }, undefined, COPY]);
  assert.equal(refused.detail, why('The email body') + ' ' + why('The LinkedIn note'));
  assert.deepEqual([stored().polish.candidate, stored().polish.email, stored().polish.linkedin], [undefined, undefined, undefined]);

  // A version Prose did not answer for is asked about again through polish_draft, which is how a revision
  // reaches it. The same line goes with that request, and the same check reads its answer.
  const down = await save({}, () => 500);
  assert.deepEqual([down.processing, down.copy], ['failed', undefined]);
  const again = await outreach.polishDraft(domain, PERSON, { env, http: answering(dashed) });
  assert.deepEqual([again.processing, again.parts, again.candidate, again.copy], ['kept', { email: 'refused', linkedin: 'refused' }, undefined, COPY]);
  // Six requests in all, three for each kind, and every one carried the rule.
  assert.deepEqual(lines.map(([kind]) => kind).sort(), ['email', 'email', 'email', 'linkedin', 'linkedin', 'linkedin']);
  for (const [kind, line] of lines) assert.match(line, / Never use an em dash \(—\)\. /, kind);
});

test('the review keeps no em dash either: a corrected rewrite that holds one is not kept, and one that waited since before the rule is not accepted', async () => {
  // Prose rewords the ask, and the note comes back as it was.
  const better = BODY.replace('Would it help to compare notes', 'Would it be useful to compare notes');
  const offered = await save({}, (copy, kind) => (kind === 'email' ? better : copy));
  assert.deepEqual([offered.processing, offered.candidate, offered.copy], ['waiting', { email: better }, undefined]);
  const compared = 'Same two statements and the same ask.';
  await assert.rejects(outreach.reviewPolish(domain, PERSON, { email: { decision: 'refine', text: dashed(better), reason: compared } }), /The corrected email body is not kept, because it uses an em dash \(—\), and no message goes out with one\./);
  assert.deepEqual([stored().polish.status, stored().polish.email], ['candidate', undefined]);
  const accepted = await outreach.reviewPolish(domain, PERSON, { email: { decision: 'accept', reason: compared } });
  assert.deepEqual([accepted.status, accepted.processing, accepted.copy], ['accepted', 'reviewed', { ...COPY, body: better }]);

  // A rewrite saved as a candidate before the rule, with the mark in it, and reviewed only now.
  const waiting = earlier({ polish: record({ status: 'candidate', parts: { email: { result: 'candidate' }, linkedin: { result: 'unchanged' } }, candidate: { email: dashed(BODY) } }) });
  await assert.rejects(outreach.reviewPolish(domain, PERSON, { email: { decision: 'accept', reason: compared } }), /The rewrite of the email body is not accepted as it is, because it uses an em dash \(—\), and no message goes out with one\. Refine it with the em dash written out, or decline\./);
  assert.deepEqual([stored().id, stored().polish.status, stored().polish.email], [waiting, 'candidate', undefined]);
  const declined = await outreach.reviewPolish(domain, PERSON, { email: { decision: 'decline', reason: 'The rewrite only set the comma as an em dash.' } });
  assert.deepEqual([declined.processing, declined.copy], ['reviewed', COPY]);
  assert.equal((await outreach.latestDraft(domain, PERSON)).ready, true);
});

test('the copy of a version saved before the rule is not put in a review to send while it holds an em dash, and a new version is', async () => {
  const note = /^The latest draft to Nadia Brandt uses an em dash \(—\), and no message goes out with one\. Have outreach write a new version without it, and give the rep the draft it returns\.$/;
  // As written, and through Prose as it stood then.
  earlier({ email: { subject: SUBJECT, body: dashed(BODY) }, polish: record() });
  const written = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([written.ready, written.copy, note.test(written.note)], [false, undefined, true], written.note);
  // In the note alone, and in the subject alone: the one read covers every part that can go out.
  earlier({ linkedin: dashed(NOTE), polish: record() });
  assert.match((await outreach.latestDraft(domain, PERSON)).note, note);
  earlier({ email: { subject: 'Old queue — the move', body: BODY }, polish: record() });
  assert.match((await outreach.latestDraft(domain, PERSON)).note, note);
  // In a rewrite the agent accepted then, which is the copy of that version.
  earlier({ polish: record({ status: 'accepted', parts: { email: { result: 'candidate' }, linkedin: { result: 'unchanged' } }, candidate: { email: dashed(BODY) }, email: dashed(BODY), review: { at, email: { decision: 'accept', reason: 'Same two statements and the same ask.' } } }) });
  const reviewed = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([reviewed.ready, note.test(reviewed.note)], [false, true], reviewed.note);
  // Nothing was replaced in any of them: each is on record as it was saved.
  assert.equal(stored().polish.email, dashed(BODY));

  // Both places a review is made from, and acted on, read the copy through that one function.
  assert.equal(readFileSync(join(libDir, 'outreach-delivery.ts'), 'utf8').match(/await latestDraft\(/g).length, 2);

  // The way on is a new version, which is saved without one and can be sent.
  const fresh = await save({}, unchanged);
  const now = await outreach.latestDraft(domain, PERSON);
  assert.deepEqual([now.ready, now.draft.id, now.copy], [true, fresh.id, COPY]);
  assert.equal(prose.emDashIn([now.copy.subject, now.copy.body, now.copy.linkedin].join('\n')), false);
});
