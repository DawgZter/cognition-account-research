// Outreach drafts and feedback, against saved records. Nothing here reaches a provider: accounts are
// written straight to a temporary store, Cognition's knowledge is the real skill files, and Prose is a
// replaced request. These tests hold what drafting promises a rep: Prose writes every draft, from a brief
// the server makes out of the records, and no model writes one for it to reword; a draft is to a published
// person about a published finding; what Prose wrote is saved and read back as Prose wrote it, with
// nothing checking it against the sources and nobody approving, correcting or rejecting it; a passage of
// Cognition's knowledge its pages have since changed or retired is not offered; feedback is kept and
// reused; a version saved the earlier way is read as it was; and none of it is part of research or sends
// anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
const libDir = fileURLToPath(new URL('../lib/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'outreach-test-')), 'accounts');
Object.assign(process.env, { ACCOUNT_STORE_DIR: storeDir });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const outreach = await import('../lib/outreach.ts');
const prose = await import('../lib/prose.ts');
const { briefBlock, briefLine, proseBrief } = await import('../lib/prose-brief.ts');
const { BASELINE } = await import('../lib/knowledge.ts');
const { requestedDomain } = await import('../lib/model.ts');
const { splitSkill } = await import('../lib/persona-guide.ts');
const { DRAFTS_AFTER_RESEARCH, draftsDirection, OUTREACH_GUIDES, knowledgeFrom, outreachGuide, outreachRequest, outreachTools, repName } = await import('../lib/outreach-tools.ts');

// ---------------------------------------------------------------- Stand-in records
const skill = (name) => readFileSync(join(agentDir, 'skills', name, 'SKILL.md'), 'utf8');
const knowledge = knowledgeFrom({ 'cognition-messaging': skill('cognition-messaging'), 'cognition-proof': skill('cognition-proof'), 'cognition-products': skill('cognition-products') });
const at = '2026-12-01T00:00:00.000Z';
const person = (key, name, title, over = {}) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  source: 'test',
  foundBy: [],
  evidence: { role: [], company: [], identity: [] },
  observedAt: at,
  publishedAt: at,
  email: { status: 'skipped' },
  phone: { status: 'skipped' },
  ...over,
});
const JAVA = 'platform-is-retiring-its-java-8-services-by-june-30';
const SOURCE = 'https://example.com/engineering/retiring-java-8';
const finding = {
  id: JAVA,
  title: 'Platform is retiring its Java 8 services by June 30',
  summary: 'The engineering blog gives every Java 8 service a retirement date, with 214 libraries left to move.',
  kind: 'Deadline',
  strength: 'strong',
  date: '2026-06-30',
  people: [{ name: 'Grace Hopper', key: 'grace-hopper' }],
  team: 'Platform',
  sources: [{ url: SOURCE, canonical: 'example.com/engineering/retiring-java-8', publisher: 'example.com', date: '2026-03-02', passage: 'We are retiring every Java 8 service by June 30. There are 214 libraries left to move.', relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
// A researched account whose run has closed: two published people, one who is not, and its findings.
async function researched(domain, { findings = [finding], name = 'Example Systems' } = {}) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name, industry: 'Software', headcount: 1200 };
    account.people = {
      'ada-lovelace': person('ada-lovelace', 'Ada Lovelace', 'VP Engineering', { email: { status: 'found', value: 'ada@example.com' }, linkedinUrl: 'https://www.linkedin.com/in/ada-lovelace' }),
      'grace-hopper': person('grace-hopper', 'Grace Hopper', 'Head of Platform'),
      'alan-turing': person('alan-turing', 'Alan Turing', 'Staff Engineer', { publishedAt: undefined }),
    };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, findings: structuredClone(findings), tools: [], orgs: [] };
    account.recommendation = { person: 'ada-lovelace', rationale: 'Leads engineering.', basis: 'agent', at };
    if (findings.length) account.outreach = { person: 'ada-lovelace', message: 'Ada leads engineering. Ask her how the last Java 8 services are staffed.', findings: [findings[0].id], at, runId: account.run.id };
  });
  await research.settleRun(domain, 'completed');
}

// ---------------------------------------------------------------- Stand-in Prose
// Two passages of Cognition's knowledge, as the skills state them: a customer proof, and what Devin is.
const PROOF = 'Itaú: 6x faster .NET→Java (59 services)';
const WHAT = 'Devin is deployed at some of the largest and most complex institutions in the world.';
// What the stand-in writes unless a test says otherwise. No model wrote it and no tool is handed it: it
// is what comes back from Prose's address.
const SUBJECT = 'Java 8 retirement by June 30';
const BODY = [
  'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
  'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
  'Worth 20 minutes to see whether the last libraries fit the same pattern?',
].join('\n\n');
const NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster. Would value connecting.';
const TEXT = { email: SUBJECT + '\n\n' + BODY, linkedin: NOTE };
const COPY = { subject: SUBJECT, body: BODY, linkedin: NOTE };
// The same with no claim about Cognition in it, for an account whose knowledge an earlier test has changed.
const PLAIN_BODY = ['Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.', 'Worth 20 minutes to see how Devin would take those on?'].join('\n\n');
const PLAIN_NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Would value connecting.';
const PLAIN = { email: SUBJECT + '\n\n' + PLAIN_BODY, linkedin: PLAIN_NOTE };
const KEY = { PROSE_API_KEY: 'test-key' };
// Prose, replaced. `texts` is what it answers for each part, or a function of the part and of how often
// that part has been asked. A number is answered as that status. `sent` is every request it was sent.
function standIn(texts = TEXT, env = KEY) {
  const sent = [];
  const http = async (url, init) => {
    const body = JSON.parse(init.body);
    const kind = /LinkedIn/.test(body.messages[0].content) ? 'linkedin' : 'email';
    sent.push({ url: String(url), method: init.method, redirect: init.redirect, headers: init.headers, kind, body, told: body.messages[0].content, brief: body.messages[1].content });
    const reply = typeof texts === 'function' ? texts(kind, sent.filter((entry) => entry.kind === kind).length) : texts[kind];
    return typeof reply === 'number' ? new Response('no', { status: reply }) : Response.json({ choices: [{ message: { content: reply } }] });
  };
  return { sent, prose: { env, http } };
}
const write = (domain, over = {}, texts = TEXT, deps = {}) => outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], ...over }, { knowledge, prose: standIn(texts).prose, ...deps });
// A version Prose wrote: it is the copy from the write that saves it, and nothing else is asked of it.
const through = async (domain, over = {}, texts = TEXT) => {
  const written = await write(domain, over, texts);
  assert.equal(written.written, true, written.detail);
  return written;
};
const saved = (domain) => JSON.parse(readFileSync(join(storeDir, 'outreach', domain + '.json'), 'utf8'));

test('a brief is read from the saved records, with no run open, and says when there is nothing to write from', async () => {
  const none = await outreach.outreachBrief('nowhere.example');
  assert.deepEqual([none.ready, /No research is saved for nowhere\.example/.test(none.note)], [false, true]);

  await researched('example.com');
  assert.equal((await store.readAccount('example.com')).run.status, 'completed');
  // The finding is a record in the shape saved before any end was kept with one, so it is read by what it
  // holds: its source's own passage says the work falls due on June 30. Read on 10 June 2026 it is the one
  // to raise. Read a month on, with nothing saved in between, the day has passed and it no longer leads,
  // though it is still in the brief to read.
  const brief = await outreach.outreachBrief('example.com', undefined, Date.UTC(2026, 5, 10));
  const monthOn = await outreach.outreachBrief('example.com', undefined, Date.UTC(2026, 6, 10));
  assert.deepEqual([monthOn.findings.map((entry) => [entry.id, entry.strongest, entry.timing.stands]), typeof monthOn.nothingCurrent], [[[JAVA, undefined, 'aged']], 'string']);
  assert.equal(brief.ready, true);
  // The contact is the person the account recommends, addressed from the record.
  assert.deepEqual([brief.contact.key, brief.contact.firstName, brief.contact.title, brief.contact.email, brief.contact.linkedinUrl], ['ada-lovelace', 'Ada', 'VP Engineering', 'ada@example.com', 'https://www.linkedin.com/in/ada-lovelace']);
  assert.deepEqual([brief.company.name, brief.recommended.person, brief.findings.length, brief.findings[0].id, brief.findings[0].strongest], ['Example Systems', 'ada-lovelace', 1, JAVA, true]);
  assert.deepEqual(brief.findings[0].sources, [{ url: SOURCE, date: '2026-03-02', publisher: 'example.com', author: undefined, passage: finding.sources[0].passage }]);
  assert.deepEqual([brief.feedback, brief.lastDraft, brief.noEvidence], [[], undefined, undefined]);
  assert.deepEqual(brief.limits, outreach.LIMITS);
  // With no key the brief says so before anything is asked, so nobody writes a draft in Prose's place.
  assert.match(brief.noProse, /^Prose is not set up on this server \(PROSE_API_KEY is not set\)\. Prose writes every draft, .* Do not call it, and write no draft yourself\./);
  // The Cognition knowledge comes with it: the skills' date, and that nothing has been checked since.
  assert.deepEqual([brief.knowledge.snapshot, brief.knowledge.freshness, brief.knowledge.checkedAt, brief.knowledge.updates], [BASELINE.snapshot, 'never_checked', undefined, []]);
  // Another published person can be named. Someone who is not published cannot be written to.
  const grace = await outreach.outreachBrief('example.com', 'grace-hopper');
  assert.equal(grace.contact.key, 'grace-hopper');
  assert.equal(grace.recommended, undefined);
  await store.updateAccount('example.com', (account) => {
    account.additionalOutreach = [{ person: 'grace-hopper', message: 'Ask Grace about the remaining libraries.', findings: [JAVA], at, runId: account.run.id }];
  });
  const alternate = await outreach.outreachBrief('example.com', 'grace-hopper');
  assert.equal(alternate.recommended.message, 'Ask Grace about the remaining libraries.');
  assert.equal((await outreach.outreachBrief('example.com')).recommended.person, 'ada-lovelace');
  const unpublished = await outreach.outreachBrief('example.com', 'alan-turing');
  assert.deepEqual([unpublished.ready, unpublished.contacts.map((entry) => entry.key)], [false, ['ada-lovelace', 'grace-hopper']]);

  // An account with people and no finding: the brief says not to draft, and Prose is not asked to.
  await researched('quiet.example', { findings: [] });
  const quiet = await outreach.outreachBrief('quiet.example');
  assert.deepEqual([quiet.ready, quiet.findings.length, /Do not draft/.test(quiet.noEvidence)], [true, 0, true]);
  await assert.rejects(write('quiet.example'), /rests on at least one published finding/);
});

test('Prose writes only to a published person, from published findings and Cognition’s own words, and what it writes is saved as it wrote it, read for nothing it claims and for nothing of how it is written', async () => {
  const domain = 'example.com';
  // A lookup returned an address for Grace that is not at the account's domain.
  await store.updateAccount(domain, (account) => void (account.people['grace-hopper'].email = { status: 'found', value: 'grace.hopper@gmail.com' }));
  const before = (await store.readAccount(domain)).updatedAt;
  // What the specialist hands over is checked before Prose is asked anything.
  const unasked = standIn();
  const refuse = (over, why) => assert.rejects(outreach.writeDraft(over.domain ?? domain, { person: 'ada-lovelace', capabilities: [PROOF], ...over }, { knowledge, prose: unasked.prose }), why);
  await refuse({ domain: 'nowhere.example' }, /No research is saved/);
  await refuse({ person: 'alan-turing' }, /is not a published person/);
  await refuse({ findings: ['invented'] }, /Not published findings: invented/);
  // A passage is Cognition's own words or it is not offered, and with none Prose has nothing true to say of Devin.
  await refuse({ capabilities: ['Itaú moved 59 services nine times faster with Devin last year.'] }, /not in Cognition’s knowledge as quoted/);
  await refuse({ capabilities: [] }, /Offer at least one passage of Cognition’s knowledge, copied exactly/);
  assert.deepEqual([unasked.sent.length, existsSync(join(storeDir, 'outreach', domain + '.json'))], [0, false]);

  // With Prose not set up nothing is written, and no version is saved: there is no draft of a model's to save.
  const off = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF] }, { knowledge });
  assert.deepEqual([off.written, off.saved, off.processing, off.parts, off.detail, off.copy, off.email], [false, false, 'skipped', { email: 'skipped', linkedin: 'skipped' }, 'Prose is not set up: PROSE_API_KEY is not set.', undefined, undefined]);
  assert.match(off.note, /^No version was saved and nothing was sent\. Prose was not asked, and `detail` says why\. .* Write no draft yourself\./);

  // What Prose returns is kept unless it is no message a review could show, or holds what is never saved.
  // Such a text goes back to Prose once with what was wrong, and when it comes back the same nothing is
  // saved: an email with no body under its subject, a text many times the length of a message, and an
  // address, a number to call or a key in either part. The key is put together here so that none is
  // written in this file.
  const unkept = async (texts, over = {}) => {
    const { sent, prose: asked } = standIn(texts);
    return { answer: await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], ...over }, { knowledge, prose: asked }), sent };
  };
  const swapNote = (from, to) => ({ ...TEXT, linkedin: NOTE.replace(from, to) });
  const key = 'dl_' + 'a1b2c3'.repeat(3);
  for (const [texts, part, why] of [
    [{ ...TEXT, email: SUBJECT }, 'email', /^The email could not be kept\. It is not an email as asked for: the subject on the first line, an empty line, then the body\.$/],
    [{ ...TEXT, linkedin: 'really '.repeat(400) }, 'linkedin', /^The LinkedIn text could not be kept\. It is not a message to a prospect: the copy is longer than a message\.$/],
    [swapNote('Would value connecting.', 'Write to me at rep.name@cognition.ai.'), 'linkedin', /^The LinkedIn text could not be kept\. It is not a message to a prospect: the copy holds an email address\.$/],
    [swapNote('Would value connecting.', 'Call me on +1 415 555 0134.'), 'linkedin', /^The LinkedIn text could not be kept\. It is not a message to a prospect: the copy holds a phone number\.$/],
    [{ ...TEXT, email: TEXT.email + '\n\nThe key is ' + key + '.' }, 'email', /^The email could not be kept\. It is not a message to a prospect: the copy holds what looks like a key\.$/],
  ]) {
    const { answer, sent } = await unkept(texts);
    assert.deepEqual([answer.written, answer.saved, answer.processing, answer.parts, answer.copy], [false, false, 'refused', { email: 'written', linkedin: 'written', [part]: 'refused' }, undefined], String(why));
    assert.match(answer.detail, why);
    // The part that could not be kept was asked for twice, and the second time Prose was told why.
    const asks = sent.filter((entry) => entry.kind === part);
    assert.deepEqual([sent.length, asks.length, asks[0].brief.includes('YOUR LAST TEXT COULD NOT BE USED')], [3, 2, false], String(why));
    assert.ok(asks[1].brief.startsWith(asks[0].brief + '\n\nYOUR LAST TEXT COULD NOT BE USED\n'), String(why));
    assert.match(asks[1].brief, /\n\nWhy: .+ Write it again from the brief, without that\.$/);
  }
  // A text that is no message to a prospect is not kept, and what goes back to Prose has the address taken out.
  const addressed = await unkept({ ...TEXT, email: TEXT.email + '\n\nWrite to me at rep.name@cognition.ai.' });
  assert.match(addressed.answer.detail, /It is not a message to a prospect: the copy holds an email address\.$/);
  assert.ok(!JSON.stringify(addressed.sent.map((entry) => entry.body)).includes('rep.name@cognition.ai'));
  assert.match(addressed.answer.note, /^No version was saved and nothing was sent\. Prose wrote a text that could not be kept, also after it was told what was wrong\. `detail` says what was wrong, which is its form and never what it claims/);
  assert.equal(existsSync(join(storeDir, 'outreach', domain + '.json')), false);

  // What the text claims is not read. A figure nothing in the brief states, a name it does not hold, a
  // link nobody gave, the day a source was published and a figure about Cognition from a passage that
  // was not offered are each saved as Prose wrote them, on one ask of each part: nothing compares the
  // text with the brief or with any source, so nothing is handed back to Prose and nothing is withheld.
  await researched('unchecked.example', { name: 'Unchecked Example' });
  let kept = 0;
  for (const texts of [
    swapNote('Would value connecting.', 'Wayfair merged 40,000+ Devin PRs.'),
    swapNote('stood out', 'across 900 repositories stood out'),
    swapNote('Would value connecting.', 'I hear Wayfair did the same.'),
    swapNote('Would value connecting.', 'More at https://devin.ai/customers if useful.'),
    { ...TEXT, linkedin: 'Ada, your March 2 post on retiring every Java 8 service by June 30 stood out. Would value connecting.' },
  ]) {
    const { sent, prose: asked } = standIn(texts);
    // Only what Devin is was offered, and the email states the Itaú figures all the same.
    const answer = await outreach.writeDraft('unchecked.example', { person: 'ada-lovelace', capabilities: [WHAT] }, { knowledge, prose: asked });
    assert.deepEqual([answer.written, answer.saved, answer.id, answer.processing, answer.copy, sent.length], [true, true, 'ada-lovelace-v' + ++kept, 'written', { subject: SUBJECT, body: BODY, linkedin: texts.linkedin }, 2], texts.linkedin);
    assert.ok(!sent.some((entry) => entry.brief.includes('YOUR LAST TEXT COULD NOT BE USED')), texts.linkedin);
    // And it is what a rep is read back and could send, at once.
    const latest = await outreach.latestDraft('unchecked.example', 'ada-lovelace');
    assert.deepEqual([latest.ready, latest.draft.id, latest.copy.linkedin], [true, answer.id, texts.linkedin], texts.linkedin);
  }
  // Nor is how the text is written. Prose is told the lengths, to leave nothing to fill in and to use no
  // em dash, and a text that misses one is a draft all the same: a subject of seven words, an email and
  // a note past their lengths, a placeholder in brackets or in braces, and an em dash are each saved
  // word for word on one ask of each part, with nothing handed back to Prose, and are what a rep is
  // read back at once.
  for (const [what, texts, copy] of [
    ['a subject of seven words', { ...TEXT, email: 'Your ' + TEXT.email }, { ...COPY, subject: 'Your ' + SUBJECT }],
    ['an email past its length', { ...TEXT, email: TEXT.email + '\n\n' + 'really '.repeat(120) }, { ...COPY, body: BODY + '\n\n' + 'really '.repeat(120).trim() }],
    ['a note past its length', { ...TEXT, linkedin: NOTE + ' really'.repeat(40) }, { ...COPY, linkedin: NOTE + ' really'.repeat(40) }],
    ['a placeholder in brackets', swapNote('Ada', '[Name]'), { ...COPY, linkedin: NOTE.replace('Ada', '[Name]') }],
    ['a placeholder in braces', swapNote('Ada', '{Name}'), { ...COPY, linkedin: NOTE.replace('Ada', '{Name}') }],
    ['an em dash', swapNote('stood out. Itaú', 'stood out — Itaú'), { ...COPY, linkedin: NOTE.replace('stood out. Itaú', 'stood out — Itaú') }],
  ]) {
    assert.notDeepEqual(copy, COPY, what);
    const { sent, prose: asked } = standIn(texts);
    const answer = await outreach.writeDraft('unchecked.example', { person: 'ada-lovelace', capabilities: [WHAT] }, { knowledge, prose: asked });
    assert.deepEqual([answer.written, answer.saved, answer.id, answer.processing, answer.copy, sent.length], [true, true, 'ada-lovelace-v' + ++kept, 'written', copy, 2], what);
    assert.ok(!sent.some((entry) => entry.brief.includes('YOUR LAST TEXT COULD NOT BE USED')), what);
    const latest = await outreach.latestDraft('unchecked.example', 'ada-lovelace');
    assert.deepEqual([latest.ready, latest.draft?.id, latest.copy], [true, answer.id, copy], what);
  }
  // Each of the first three is past the length Prose is told for it: six words, 120 words, 300 characters.
  assert.deepEqual([('Your ' + SUBJECT).split(' ').length, (BODY + '\n\n' + 'really '.repeat(120).trim()).split(/\s+/).length > 120, (NOTE + ' really'.repeat(40)).length > 300], [7, true, true]);

  // A second ask that comes back right is kept: the first answer for the note held an address, and the
  // one after it is a message. The version is saved as Prose wrote it, addressed from the record, and
  // that text is its copy from this write: nothing else has to happen before a rep is shown it.
  const retried = standIn((kind, asks) => (kind === 'linkedin' && asks === 1 ? NOTE + ' Write to me at rep.name@cognition.ai.' : TEXT[kind]));
  const first = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF, WHAT] }, { knowledge, prose: retried.prose });
  assert.deepEqual([first.written, first.saved, first.id, first.version, first.processing, first.copy], [true, true, 'ada-lovelace-v1', 1, 'written', COPY]);
  assert.match(first.note, /^Saved as version 1\. Nothing was sent\. `copy` is what Prose wrote, and it is what to show the rep, exactly as it reads\. Nothing checked it against the sources/);
  assert.deepEqual(retried.sent.map((entry) => entry.kind), ['email', 'linkedin', 'linkedin']);
  assert.deepEqual(first.to, { name: 'Ada Lovelace', title: 'VP Engineering', email: 'ada@example.com', linkedinUrl: 'https://www.linkedin.com/in/ada-lovelace' });
  assert.deepEqual([first.email, first.linkedin, first.findings, first.feedback], [{ subject: SUBJECT, body: BODY }, NOTE, [JAVA], []]);
  // It comes with the source a rep opens for each finding it was written from, and with nothing to check
  // it against: the answer hands the specialist no evidence, since there is no check for it to make.
  assert.deepEqual(first.references, [{ finding: JAVA, title: finding.title, url: SOURCE, date: '2026-06-30' }]);
  assert.deepEqual([first.evidence, first.proof], [undefined, undefined]);
  // It records the knowledge it was written from, and says when Cognition's pages were not compared.
  assert.deepEqual([first.knowledge, /have not been checked on this server.* Tell the rep\.$/.test(first.knowledgeNote)], [{ snapshot: BASELINE.snapshot, freshness: 'never_checked' }, true]);
  // The record says who wrote it and what its brief held. There is no record of a rewrite or of a review,
  // because there was neither.
  const record = saved(domain).drafts.at(-1);
  assert.deepEqual([record.written.by, record.written.asks, record.written.forms, record.written.given.findings, record.written.given.capabilities.map((entry) => entry.quote), record.written.given.notes, record.written.given.recommended, record.written.review, record.written.grounds, record.polish], ['Prose', 3, { email: 'first', linkedin: 'note' }, [JAVA], [PROOF, WHAT], [], true, undefined, undefined, undefined]);
  assert.deepEqual(record.written.given.capabilities.map((entry) => [entry.source, /^\d{4}-\d\d-\d\d$/.test(entry.snapshot)]), [['cognition-proof', true], ['cognition-messaging', true]]);

  // It is read back as the copy, and is what the rep's own press could send, with no step in between.
  const readback = (await outreach.outreachReadback(domain)).drafts[0];
  assert.deepEqual([readback.id, readback.processing.state, readback.copy], ['ada-lovelace-v1', 'written', COPY]);
  const sendable = await outreach.latestDraft(domain, 'ada-lovelace');
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.copy], [true, 'ada-lovelace-v1', COPY]);
  // An address that is not at the account's own domain may be a personal one, and a draft does not carry it.
  const toGrace = { email: TEXT.email.replace('Ada, your', 'Grace, your'), linkedin: NOTE.replace('Ada, your', 'Grace, your') };
  const personal = await write(domain, { person: 'grace-hopper' }, toGrace);
  assert.deepEqual([personal.id, personal.to], ['grace-hopper-v1', { name: 'Grace Hopper', title: 'Head of Platform' }]);
  assert.equal((await outreach.outreachBrief(domain, 'grace-hopper')).contact.email, undefined);
  assert.ok(!JSON.stringify(await outreach.outreachReadback(domain)).includes('gmail.com'));
  // A second write is a second version, and the first is kept.
  assert.equal((await through(domain)).id, 'ada-lovelace-v2');
  assert.deepEqual(saved(domain).drafts.map((entry) => entry.id), ['ada-lovelace-v1', 'grace-hopper-v1', 'ada-lovelace-v2']);
  assert.equal((await outreach.outreachBrief(domain)).lastDraft.id, 'ada-lovelace-v2');

  // Drafts are their own document. The account record is not written, and no new account appears.
  assert.equal((await store.readAccount(domain)).updatedAt, before);
  assert.deepEqual((await store.listDomains()).sort(), ['example.com', 'quiet.example', 'unchecked.example']);
});

test('feedback is kept, and is in the brief of later drafts on the accounts it applies to, as the rep’s preference and no fact', async () => {
  await researched('other.example', { name: 'Other Corp' });
  const general = await outreach.recordFeedback('example.com', { text: 'Shorter, and  lead with the deadline.', scope: 'everywhere', person: 'ada-lovelace' });
  assert.deepEqual(general, { recorded: true, id: 'note-1', appliesTo: 'every account', about: 'ada-lovelace-v2' });
  // The same words again are the same note.
  assert.equal((await outreach.recordFeedback('example.com', { text: 'Shorter, and lead with the deadline.', scope: 'everywhere' })).id, 'note-1');
  const local = await outreach.recordFeedback('example.com', { text: 'Do not name Grace in the note to Ada.', scope: 'account' });
  assert.deepEqual([local.id, local.appliesTo, local.about], ['note-2', 'this account', undefined]);
  await assert.rejects(outreach.recordFeedback('example.com', { text: 'ok', scope: 'account' }), /in the rep’s own words/);

  // A general note is in the brief of another account. A note about one account stays there.
  const ids = async (domain) => (await outreach.outreachBrief(domain)).feedback.map((note) => note.id);
  assert.deepEqual([await ids('example.com'), await ids('other.example')], [['note-2', 'note-1'], ['note-1']]);
  assert.equal((await outreach.outreachBrief('other.example')).feedback[0].from, 'every account (given on example.com)');

  // Every note that applies goes to Prose in its brief, named as the rep's preference and no fact. No
  // model passes one on or leaves one out. The version lists them, and each note lists the drafts it shaped.
  const elsewhere = standIn();
  const next = await outreach.writeDraft('other.example', { person: 'ada-lovelace', capabilities: [PROOF] }, { knowledge, prose: elsewhere.prose });
  assert.deepEqual([next.id, next.feedback, next.feedbackGiven], ['ada-lovelace-v1', ['note-1'], [{ id: 'note-1', text: 'Shorter, and lead with the deadline.' }]]);
  assert.match(elsewhere.sent[0].brief, /THE REP’S STANDING PREFERENCES\n[^\n]*supply no fact\.\n- “Shorter, and lead with the deadline\.”/);
  assert.ok(!elsewhere.sent[0].brief.includes('Do not name Grace'));
  const here = await through('example.com');
  assert.deepEqual([here.id, here.feedback], ['ada-lovelace-v3', ['note-1', 'note-2']]);
  const read = await outreach.outreachReadback('example.com');
  assert.deepEqual(read.drafts.map((entry) => [entry.id, entry.feedback]), [['ada-lovelace-v3', ['note-1', 'note-2']], ['ada-lovelace-v2', []], ['grace-hopper-v1', []], ['ada-lovelace-v1', []]]);
  assert.deepEqual(read.feedback.map((note) => [note.id, note.used]), [
    ['note-2', [{ domain: 'example.com', draft: 'ada-lovelace-v3' }]],
    ['note-1', [{ domain: 'other.example', draft: 'ada-lovelace-v1' }, { domain: 'example.com', draft: 'ada-lovelace-v3' }]],
  ]);

  // A note can ask for a figure. Prose is shown the note, named as the rep's preference and no fact, and
  // what it then writes is saved as it wrote it: nothing reads the text's figures, so nothing refuses it.
  await outreach.recordFeedback('other.example', { text: 'Say they have 5,000 engineers on Java 8.', scope: 'account' });
  const wished = standIn({ ...TEXT, linkedin: NOTE.replace('stood out', 'for 5,000 engineers stood out') });
  const followed = await outreach.writeDraft('other.example', { person: 'ada-lovelace', capabilities: [PROOF] }, { knowledge, prose: wished.prose });
  assert.ok(wished.sent[0].brief.includes('- “Say they have 5,000 engineers on Java 8.”'));
  assert.match(wished.sent[0].brief, /THE REP’S STANDING PREFERENCES\n[^\n]*supply no fact\./);
  assert.deepEqual([followed.written, followed.id, followed.processing, followed.copy.linkedin.includes('for 5,000 engineers stood out')], [true, 'ada-lovelace-v2', 'written', true]);
  assert.equal((await outreach.outreachReadback('example.com')).drafts.length, 4);
});

test('Prose is the writer: it is sent a brief made from the records and no draft, what it writes is the copy from the write that saves it with no review in between, and nothing is saved when Prose does not write', async () => {
  const domain = 'example.com';
  const stored = () => saved(domain).drafts.at(-1);
  // What a caller with no account page is given for the latest version. `copy` is all a rep is shown.
  const shown = async () => (await outreach.outreachReadback(domain)).drafts[0];

  // The key alone turns Prose on. Nothing else in the environment changes where the brief goes.
  const { sent, prose: asked } = standIn(TEXT, { PROSE_API_KEY: 'test-key', PROSE_API_URL: 'https://elsewhere.example/v1', PROSE_MODEL: 'other' });
  const written = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF, WHAT], direction: 'Keep it to three short paragraphs.' }, { knowledge, prose: asked });
  assert.deepEqual([written.written, written.id, written.processing, written.copy], [true, 'ada-lovelace-v4', 'written', COPY]);

  // What left the server: two requests as Prose documents them, to its one address, with a redirect
  // refused. Each is a fixed instruction for its channel, and the one brief.
  const request = { url: 'https://api.slashy.com/v1/chat/completions', method: 'POST', redirect: 'manual', headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' } };
  assert.deepEqual(sent.map(({ url, method, redirect, headers }) => ({ url, method, redirect, headers })), [request, request]);
  assert.deepEqual(sent.map(({ body }) => [Object.keys(body), body.model, body.messages.map((message) => message.role)]), [
    [['model', 'messages'], 'prose', ['system', 'user']],
    [['model', 'messages'], 'prose', ['system', 'user']],
  ]);
  // Prose is told it is the writer: the angle, the ask and the wording are its own, and the facts are the brief's.
  assert.match(sent[0].told, /^You are the writer\. .* The angle, the ask and the wording are yours\. .* The facts are not yours\. .* Write a first email to this person\. .* Return nothing else\.$/);
  assert.match(sent[1].told, /^You are the writer\. .* Write a LinkedIn connection note to this person: .* At most 300 characters, spaces included\. Return only the note\.$/);
  assert.doesNotMatch(sent[0].told + sent[1].told, /[Rr]ewrite|reword/);
  assert.equal(sent[0].brief, sent[1].brief);
  const brief = sent[0].brief;
  for (const held of [
    // Who is writing, to whom, at which company, and who else is in the buying group.
    'WHO IS WRITING\nA sales rep at Cognition, the company that makes Devin.',
    'WHO IT IS TO\nAda Lovelace, VP Engineering at Example Systems. Address them as Ada.',
    'THEIR COMPANY\nExample Systems. Industry: Software. About 1200 people.',
    'OTHERS IN THE BUYING GROUP\nFor context only. Name none of them unless a source below does.\n- Grace Hopper, Head of Platform.',
    // The account agent's note, named as no source.
    'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING\nThis is the research’s own note to the rep and not a source.',
    'Ada leads engineering. Ask her how the last Java 8 services are staffed.',
    // The finding, how it stands today, and its source: what kind it is, when, and its own words.
    '1. Platform is retiring its Java 8 services by June 30\n   Kind: Deadline. Strength of the evidence: strong. Team: Platform. People named: Grace Hopper.',
    '   How it stands today: aged.',
    '   The research’s summary: The engineering blog gives every Java 8 service a retirement date, with 214 libraries left to move.',
    '   Source: example.com, the company’s own engineering writing. Published 2026-03-02.',
    '   Passage: “We are retiring every Java 8 service by June 30. There are 214 libraries left to move.”',
    // Cognition's knowledge as it was offered, word for word, with where it is from.
    'WHAT DEVIN DOES, IN COGNITION’S OWN WORDS\nThese passages are the only source of any claim about Cognition or Devin. Use at most one, and say no more than it says.',
    `1. “${PROOF}” (Cognition’s proof guide, as of `,
    `2. “${WHAT}” (Cognition’s messaging guide, as of `,
    // The rep's words for this draft, and their standing feedback.
    'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “Keep it to three short paragraphs.”',
    '- “Shorter, and lead with the deadline.”',
    '- “Do not name Grace in the note to Ada.”',
  ])
    assert.ok(brief.includes(held), held);
  // No address to reach anybody at, no link, no id, nobody who is not published, no key, and no copy:
  // there is no draft to send, and the version the rep already has is handed over only for a revision.
  for (const kept of ['ada@example.com', 'gmail.com', 'linkedin.com/in', 'https://', SOURCE, JAVA, 'Alan Turing', 'test-key', 'stood out', 'THE TEXT THE REP HAS NOW']) assert.ok(!JSON.stringify(sent.map((entry) => entry.body)).includes(kept), kept);

  // It is read back at once, word for word as Prose wrote it: by the readback, by the brief of the next
  // draft, and by the send path. Nothing waits, and no turn has anything left to settle.
  const read = await shown();
  assert.deepEqual([read.id, read.processing.state, read.copy, read.email, read.linkedin], ['ada-lovelace-v4', 'written', COPY, { subject: SUBJECT, body: BODY }, NOTE]);
  assert.equal(read.processing.note, 'Prose wrote it, and what Prose wrote is the copy. Nothing checked it against the sources.');
  const last = (await outreach.outreachBrief(domain)).lastDraft;
  assert.deepEqual([last.id, last.writtenBy, last.processing, last.shown, last.notShown, last.awaitingReview, last.findings], ['ada-lovelace-v4', 'Prose', 'written', COPY, undefined, undefined, [JAVA]]);
  const sendable = await outreach.latestDraft(domain, 'ada-lovelace');
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.copy], [true, 'ada-lovelace-v4', COPY]);
  // The record holds what Prose wrote and what its brief held, and no review: none was made. The version
  // cites the finding its brief held, which is what ties it to the signal it was written from.
  assert.deepEqual([stored().email.body, stored().linkedin, stored().written.review, stored().written.email, stored().findings, stored().proof], [BODY, NOTE, undefined, undefined, [JAVA], undefined]);
  // And there is no review to make: the library has no way to approve, correct or reject a text, and none
  // of what once compared a text with its sources.
  for (const gone of ['reviewDraft', 'notACorrection', 'unknownNames', 'knownWords']) assert.equal(outreach[gone], undefined, gone);

  // When Prose fails, redirects, answers without a text or cannot be reached, nothing was written, so
  // nothing is saved. The version the rep had before stands as it was, and can still be sent.
  const count = saved(domain).drafts.length;
  for (const [http, reason] of [
    [standIn(() => 500).prose.http, 'Prose answered 500.'],
    [async () => new Response(null, { status: 307, headers: { location: 'https://elsewhere.example/v1/chat/completions' } }), 'Prose answered with a redirect, and a redirect is not followed.'],
    [async () => Response.json({ output: 'text' }), 'Prose answered without a text.'],
    [async () => { throw new Error('socket hang up'); }, 'Prose could not be reached.'],
  ]) {
    const down = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF] }, { knowledge, prose: { env: KEY, http } });
    assert.deepEqual([down.written, down.saved, down.processing, down.parts, down.detail, down.copy, down.email], [false, false, 'failed', { email: 'failed', linkedin: 'failed' }, reason, undefined, undefined]);
    assert.match(down.note, /^No version was saved and nothing was sent\. Prose did not answer\. Call write_draft once more\./);
  }
  // One part came back and the other did not: a version is written whole or not at all.
  const half = await write(domain, {}, (kind) => (kind === 'email' ? TEXT.email : 503));
  assert.deepEqual([half.written, half.processing, half.parts, half.detail], [false, 'failed', { email: 'written', linkedin: 'failed' }, 'Prose answered 503.']);
  const still = await outreach.latestDraft(domain, 'ada-lovelace');
  assert.deepEqual([saved(domain).drafts.length, still.ready, still.draft.id, still.copy], [count, true, 'ada-lovelace-v4', COPY]);
});

test('who is writing and what was already said reach Prose from the place the rep asked: a name only where it was verified, the rep’s words and earlier messages whole and as given, the same from a Slack thread and from the route, and nothing that was not given', async () => {
  const domain = 'surface.example';
  await researched(domain, { name: 'Surface Example' });

  // Who is writing. A turn a signed Slack message started carries the full name Slack gives for its
  // author, and that is the one name read. Nothing else of the identity is, and no other turn has one.
  const slack = (attributes) => ({ authenticator: 'slack-webhook', attributes: { user_id: 'U0REP', team_id: 'T0TEAM', channel_id: 'C0CHAN', ...attributes } });
  const rep = slack({ full_name: ' Karin   Larsson ', user_name: 'klarsson', email: 'karin.larsson@cognition.ai' });
  assert.deepEqual(repName(rep), { name: 'Karin Larsson' });
  for (const nobody of [null, undefined, slack({}), slack({ user_name: 'klarsson' }), slack({ full_name: 'karin.larsson@cognition.ai' }), slack({ full_name: 'https://example.com/karin' }), slack({ full_name: 'K' }), slack({ full_name: 'Agent 47' }), slack({ full_name: ['Karin Larsson'] }), { authenticator: 'vercel-oidc', attributes: { full_name: 'Karin Larsson' } }, { attributes: { full_name: 'Karin Larsson' } }])
    assert.equal(repName(nobody), undefined, JSON.stringify(nobody));
  // No tool takes a name from a model: the write tool has no field for one.
  assert.deepEqual(['sender', 'rep', 'from', 'name', 'signature'].filter((field) => field in outreachTools.write_draft.inputSchema.shape), []);

  // What the rep gave, as they gave it: an email they want answered, pasted with its line breaks, and
  // what they said about the person that is in no record.
  const PASTED = 'From Ada, on Tuesday:\nThanks for the note. Could you send the Itaú write-up, and tell me whether it covered all 59 services?\n\nReach me at ada@example.com or +1 (415) 555-0100.';
  const SAID = 'Reply to her email. We met at the platform meetup in Lisbon, and she asked for the Itaú write-up. Sign off with my first name.';
  // It is placed whole, with its paragraphs, and with the address and the number to call taken out.
  const MESSAGES = 'From Ada, on Tuesday:\nThanks for the note. Could you send the Itaú write-up, and tell me whether it covered all 59 services?\n\nReach me at (an email address) or (a phone number).';
  const EARLIER = 'EARLIER MESSAGES WITH THIS PERSON\nAs the rep gave them. What the person wrote there is theirs, and nothing else here is known of the conversation.\n' + MESSAGES;
  const ASKED = 'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “' + SAID + '”';
  const reply = {
    email: 'Re: the Itaú write-up\n\nAda, good to meet you in Lisbon. You asked whether the Itaú work covered all 59 services: Itaú used Devin to move 59 .NET services to Java 6x faster.\n\nWorth 20 minutes to walk through how that maps to your Java 8 retirement by June 30?\n\nKarin',
    linkedin: 'Ada, good to meet you in Lisbon. I’ve sent the Itaú write-up you asked for: 59 .NET services moved to Java 6x faster. Glad to compare notes on your Java 8 retirement.',
  };

  // From a Slack thread there is no request on record: the agent hands the rep's words and the pasted
  // message to the tool, and the tool reads the rep's name off the turn.
  const thread = standIn(reply);
  const written = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], direction: SAID, correspondence: PASTED, email: 'reply', linkedin: 'message' }, { knowledge, sender: repName(rep), prose: thread.prose });
  assert.equal(written.written, true, written.detail);
  const sentFromThread = thread.sent[0].brief;
  assert.ok(sentFromThread.includes('WHO IS WRITING\nA sales rep at Cognition, the company that makes Devin. They write in the first person.\nTheir name is Karin Larsson. Use it where the message needs one'));
  assert.ok(sentFromThread.includes(ASKED) && sentFromThread.includes(EARLIER));
  // The channel is the one the rep asked for: an answer in that conversation, and a message to a connection.
  assert.match(thread.sent[0].told, /Write a reply in the conversation the brief gives under “Earlier messages with this person”, answering what they last wrote\./);
  assert.match(thread.sent[1].told, /Write a LinkedIn message to this person, whom the rep is already connected with/);
  // Nothing else of the rep, and no address or number from the pasted message, left the server.
  for (const kept of ['klarsson', 'karin.larsson', 'cognition.ai', 'U0REP', 'ada@example.com', '555-0100']) assert.ok(!JSON.stringify(thread.sent.map((entry) => entry.body)).includes(kept), kept);
  // The answer says whose name the brief gave, and holds what Prose wrote as the copy, sign-off and all.
  assert.deepEqual([written.sender, written.processing, written.copy.subject, written.copy.body.endsWith('\n\nKarin'), written.copy.linkedin], ['Karin Larsson', 'written', 'Re: the Itaú write-up', true, reply.linkedin]);
  // It hands back none of the earlier messages: there is no check to make against them.
  assert.ok(!JSON.stringify(written).includes('Thanks for the note'));
  // The version keeps that these were in its brief, and not the messages or the name.
  const record = saved(domain).drafts.at(-1);
  assert.deepEqual([record.written.forms, record.written.given.sender, record.written.given.asked, record.written.given.correspondence, record.written.grounds], [{ email: 'reply', linkedin: 'message' }, true, true, true, undefined]);
  assert.ok(!JSON.stringify(saved(domain)).includes('Thanks for the note') && !JSON.stringify(record.written).includes('Karin'));

  // What Prose would be sent, read off a request it does not answer, so that nothing more is saved.
  const briefFor = async (over = {}, deps = {}) => {
    const unanswered = standIn(() => 503);
    const answer = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], ...over }, { knowledge, prose: unanswered.prose, ...deps });
    assert.deepEqual([answer.written, answer.processing], [false, 'failed']);
    return unanswered.sent[0].brief;
  };
  const count = (text, part) => text.split(part).length - 1;

  // From the route the same words and the same messages are posted with the request and recorded with
  // it. The server places them in the brief itself: the model passes neither, and the brief is the same.
  const posted = await outreach.openRequest(domain, { kind: 'draft', person: 'ada-lovelace', words: SAID, correspondence: PASTED });
  assert.deepEqual([posted.words, posted.correspondence], [SAID, MESSAGES]);
  const handed = (await outreach.outreachBrief(domain)).asked;
  assert.deepEqual(handed.map((entry) => [entry.kind, entry.words, entry.correspondence]), [['draft', SAID, MESSAGES]]);
  assert.match(handed[0].correspondenceRead, /The server puts them in Prose’s brief itself, whole: do not pass them again as `correspondence`, and do not summarise them\./);
  const sentFromRoute = await briefFor({ email: 'reply' });
  assert.ok(sentFromRoute.includes(ASKED) && sentFromRoute.includes(EARLIER));
  // The route has no rep to name, so the brief names none and leaves no place for a name.
  assert.ok(sentFromRoute.includes('Their name is not given here. Write none for them and leave no place for one, unless the rep’s own words below give it.') && !sentFromRoute.includes('Karin'));
  // Handed in again by a model beside the record, each is still placed once.
  const twice = await briefFor({ email: 'reply', direction: SAID, correspondence: PASTED });
  assert.deepEqual([count(twice, 'Could you send the Itaú write-up'), count(twice, 'We met at the platform meetup in Lisbon')], [1, 1]);
  // A caller reads back that a request carries earlier messages, and not what they say.
  const readback = await outreach.outreachReadback(domain);
  assert.deepEqual([readback.requests[0].id, readback.requests[0].correspondence, JSON.stringify(readback).includes('Thanks for the note')], [posted.id, true, false]);
  // They are held for the turn that answers the request and no longer: its end takes them off the record,
  // and a brief made afterwards holds none.
  await outreach.closeRequests(domain, [posted.id], { outcome: 'completed', reply: 'No draft was saved.' });
  assert.deepEqual([saved(domain).requests[0].correspondence, JSON.stringify(saved(domain)).includes('Thanks for the note')], [undefined, false]);
  const afterwards = await briefFor();
  assert.ok(!afterwards.includes('EARLIER MESSAGES WITH THIS PERSON') && !afterwards.includes('WHAT THE REP ASKED FOR'));

  // What a rep says about the person can be long, and it reaches Prose whole. Feedback is a note and stays short.
  const long = 'We met at the Lisbon meetup, and she asked how the rollout was staffed. '.repeat(18).trim();
  assert.ok(long.length > 1200 && long.length <= outreach.WORDS_KEPT.draft);
  assert.ok((await briefFor({ direction: long })).includes('- “' + long + '”'));
  const field = (over) => outreachTools.write_draft.inputSchema.safeParse({ domain, person: 'ada-lovelace', capabilities: [PROOF], ...over }).success;
  assert.deepEqual([field({ direction: 'x'.repeat(1500), correspondence: 'y'.repeat(4000) }), field({ direction: 'x'.repeat(1501) }), field({ correspondence: 'y'.repeat(4001) })], [true, false, false]);
  const [note, noted] = [await outreach.openRequest(domain, { kind: 'draft', words: 'w '.repeat(1000) }), await outreach.openRequest(domain, { kind: 'feedback', words: 'w '.repeat(1000) })];
  assert.deepEqual([note.words.length, noted.words.length], [1500, 400]);
  await outreach.closeRequests(domain, [note.id, noted.id], { outcome: 'cancelled' });

  // Both ways in are told the same, and neither is told who the rep is or sent to a mailbox.
  const text = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  assert.match(text('instructions.md'), /what the rep said earlier in the thread that bears on the message reaches the writer only if you pass it\. You never read a rep’s mailbox or their LinkedIn messages for a draft, and you do not tell `outreach` who the rep is/);
  assert.match(text('channels', 'slack.ts'), /Pass along as well, in the rep’s words, what they said in this thread that bears on the message and is in no record/);
  const guide = text('subagents', 'outreach', 'instructions.md');
  assert.match(guide, /Who is writing is not yours to say, and no field takes it/);
  assert.match(guide, /`direction` is everything the rep said that bears on the draft, in their words, unchanged and whole/);
  assert.match(guide, /Nothing reads the rep’s mailbox or their LinkedIn messages for a brief, so an earlier message the rep did not give is not in it/);
  assert.match(guide, /When the brief’s `asked` carries `correspondence`, the rep posted those messages with the request and the server has already placed them in Prose’s brief: do not pass them again/);
  assert.match(outreachRequest('example.com', { person: 'ada-lovelace', note: 'Reply to her.', correspondence: true }), /The rep gave earlier messages with this person along with this\. The record holds them and outreach is handed them: pass none on yourself\. The rep’s direction for this draft: “Reply to her\.”/);
  assert.ok(!outreachRequest('example.com', { person: 'ada-lovelace', note: 'Reply to her.', correspondence: true }).includes('Thanks for the note'));
});

test('a text that says what its source does not is saved and shown as Prose wrote it all the same: nothing reviews what Prose writes, and a change is the rep’s to ask for', async () => {
  // Seen live, when Prose reworded a draft: it kept “Atlas”, “12” and “Monday” and moved Monday from the
  // meeting where progress is reviewed onto the migration. Writing from the source, it can do the same.
  // Such a text was once held back by a review. It is not any more: the rep is shown what Prose wrote.
  const DRIFT = 'Are the 12 services part of the Atlas migration on Monday?';
  const domain = 'atlas.example';
  const atlas = {
    ...finding,
    id: 'atlas-migration-covers-12-services',
    title: 'Atlas migration covers 12 services',
    summary: 'The engineering blog says the Atlas migration covers 12 services, and the team reviews progress at Monday planning.',
    date: '2026-11-20',
    sources: [{ ...finding.sources[0], url: 'https://example.com/engineering/atlas', canonical: 'example.com/engineering/atlas', date: '2026-11-20', passage: 'The Atlas migration covers 12 services. We review progress at Monday planning.' }],
  };
  await researched(domain, { findings: [atlas], name: 'Atlas Example' });
  const subject = 'Atlas migration and Monday planning';
  const opening = 'Ada, your engineering blog says the Atlas migration covers 12 services.';
  const note = 'Ada, your post on the Atlas migration covering 12 services stood out. Would value connecting.';
  const drifted = { email: subject + '\n\n' + opening + '\n\n' + DRIFT, linkedin: note };
  const stored = () => saved(domain).drafts.at(-1);
  const wrote = { subject, body: opening + '\n\n' + DRIFT, linkedin: note };

  // It is saved, and it is the copy: the answer hands it over to be shown, with the source to read it beside.
  const first = await write(domain, { capabilities: [WHAT] }, drifted);
  assert.deepEqual([first.written, first.id, first.processing, first.copy], [true, 'ada-lovelace-v1', 'written', wrote]);
  assert.deepEqual(first.references, [{ finding: atlas.id, title: atlas.title, url: 'https://example.com/engineering/atlas', date: '2026-11-20' }]);
  // Read back, it is that text, and nothing says it failed a check: there is none.
  const read = (await outreach.outreachReadback(domain)).drafts[0];
  assert.deepEqual([read.id, read.processing.state, read.copy, read.email.body], ['ada-lovelace-v1', 'written', wrote, opening + '\n\n' + DRIFT]);
  assert.doesNotMatch(JSON.stringify(read.processing), /reject|review found|sources do not/);
  const last = (await outreach.outreachBrief(domain)).lastDraft;
  assert.deepEqual([last.processing, last.shown, last.notShown], ['written', wrote, undefined]);
  // It is what the rep's own press could send. Whether it goes is theirs to decide, having read it.
  const sendable = await outreach.latestDraft(domain, 'ada-lovelace');
  assert.deepEqual([sendable.ready, sendable.draft.id, sendable.copy], [true, 'ada-lovelace-v1', wrote]);

  // The rep reads it, sees what is wrong and says so. That is a direction for a new version: Prose is
  // handed the copy they have with their words, and what it writes is the copy in turn. No text is set
  // aside for Prose with a reason, since nothing sets one aside.
  const ASK = 'With regard to the Atlas migration, are the 12 services on the agenda for Monday?';
  const again = standIn({ email: subject + '\n\n' + opening + '\n\n' + ASK, linkedin: note });
  const second = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [WHAT], revise: true, direction: 'Monday is the planning meeting, not the migration.' }, { knowledge, prose: again.prose });
  assert.deepEqual([second.id, second.processing, second.copy.body, stored().written.given.previous, stored().written.given.unused], ['ada-lovelace-v2', 'written', opening + '\n\n' + ASK, 'ada-lovelace-v1', undefined]);
  assert.match(again.sent[0].brief, /THE TEXT THE REP HAS NOW\n[^\n]+\nSubject: Atlas migration and Monday planning\n[\s\S]*Are the 12 services part of the Atlas migration on Monday\?/);
  assert.ok(again.sent[0].brief.includes('- “Monday is the planning meeting, not the migration.”') && !again.sent[0].brief.includes('A TEXT THAT WAS NOT USED'));
  assert.deepEqual((await outreach.outreachReadback(domain)).drafts.map((entry) => [entry.id, entry.processing.state, entry.copy.body]), [['ada-lovelace-v2', 'written', opening + '\n\n' + ASK], ['ada-lovelace-v1', 'written', opening + '\n\n' + DRIFT]]);
});

test('Prose is on with its key alone, at one fixed address and model, is told it is the writer, and a brief that holds an address or a key is never sent', async () => {
  assert.deepEqual(prose.proseStatus({}), { ready: false, via: 'PROSE_API_KEY is not set' });
  assert.deepEqual(prose.proseStatus({ PROSE_API_KEY: 'k' }), { ready: true, via: 'PROSE_API_KEY' });
  assert.deepEqual([prose.PROSE_URL, prose.PROSE_MODEL], ['https://api.slashy.com/v1/chat/completions', 'prose']);
  // No setting moves the address or the model, and neither the adapter nor the brief's composer reads
  // anything of the account: each imports nothing.
  const source = readFileSync(join(libDir, 'prose.ts'), 'utf8');
  assert.doesNotMatch(source, /env\.PROSE_(?!API_KEY\b)/);
  assert.doesNotMatch(source, /^import /m);
  assert.match(source, /redirect: 'manual'/);
  assert.doesNotMatch(readFileSync(join(libDir, 'prose-brief.ts'), 'utf8'), /^import |\bfetch\(|process\.env/m);

  // The request is the model, a fixed instruction for the channel, and the brief.
  const forms = { email: 'first', linkedin: 'note' };
  const ask = (kind, over = {}) => ({ kind, forms: { ...forms, ...over }, lengths: outreach.LIMITS });
  const told = (kind, over) => prose.proseRequest('Brief.', ask(kind, over)).messages[0].content;
  assert.deepEqual(prose.proseRequest('Brief.', ask('linkedin')), { model: 'prose', messages: [{ role: 'system', content: prose.proseRequest('Other.', ask('linkedin')).messages[0].content }, { role: 'user', content: 'Brief.' }] });
  // Every channel has its own instruction, with the length it is held to, and each opens on the same charge.
  const each = [told('email'), told('email', { email: 'reply' }), told('linkedin'), told('linkedin', { linkedin: 'message' }), told('linkedin', { linkedin: 'comment' })];
  assert.equal(new Set(each).size, 5);
  for (const line of each) assert.match(line, /^You are the writer\. .* The angle, the ask and the wording are yours\. .* State nothing about the person, their company, Cognition or Devin that the brief does not state\. .* Keep every fact as sure as its source\./);
  assert.match(each[0], /Write a first email to this person\. Return the subject on the first line, at most 6 words, with no label\. Then an empty line\. Then the body as plain text, at most 120 words/);
  assert.match(each[1], /Write a reply in the conversation the brief gives under “Earlier messages with this person”, answering what they last wrote\./);
  assert.match(each[3], /whom the rep is already connected with: a follow-up, with no request to connect and nothing that reads as a first approach\. At most 300 characters/);
  assert.match(each[4], /Write a public comment under a LinkedIn post of this person’s: a short reply to what the post says, with no pitch and no ask for a meeting/);
  // Asked again, it is handed its own text and why that could not be used, after the brief.
  assert.equal(prose.proseRequest('Brief.', { ...ask('linkedin'), again: { text: 'Old text.', problem: 'The LinkedIn note is 320 characters and the limit is 300.' } }).messages[1].content, 'Brief.\n\nYOUR LAST TEXT COULD NOT BE USED\nOld text.\n\nWhy: The LinkedIn note is 320 characters and the limit is 300. Write it again from the brief, without that.');

  // What comes back: a text, and for an email its subject on the first line and its body after it.
  assert.equal(prose.proseText({ choices: [{ message: { content: ' “Hello there.” ' } }] }), 'Hello there.');
  for (const body of [null, {}, { choices: [] }, { choices: [{ message: { content: '  ' } }] }, { choices: [{ message: { content: 42 } }] }]) assert.equal(prose.proseText(body), undefined);
  assert.deepEqual(prose.proseEmail('Subject: Java 8 retirement\n\nBody one.\n\nBody two.'), { subject: 'Java 8 retirement', body: 'Body one.\n\nBody two.' });
  assert.deepEqual(prose.proseEmail('**Java 8 retirement**\nBody: Body one.'), { subject: 'Java 8 retirement', body: 'Body one.' });
  assert.deepEqual([prose.proseEmail('Only one line'), prose.proseEmail('  ')], [undefined, undefined]);

  // A message to a prospect holds no address, number to call, key or working notes. A text that does is not one.
  assert.equal(prose.unsendable(BODY) ?? prose.unsendable(NOTE), null);
  for (const [copy, reason] of [
    ['Write to me at rep.name@cognition.ai if useful.', 'the copy holds an email address'],
    ['Call me on +1 (415) 555-0100 any time.', 'the copy holds a phone number'],
    ['Use sk-abcdefghijklmnop1234 to try it.', 'the copy holds what looks like a key'],
    ['Note: lead with the deadline.\nAda, your post stood out.', 'the copy holds working notes'],
    ['Ada, {first line here}', 'the copy holds working notes'],
    ['word '.repeat(500), 'the copy is longer than a message'],
    ['   ', 'there is no copy'],
  ])
    assert.equal(prose.unsendable(copy), reason, copy.slice(0, 40));
  // A date and a count are not a phone number.
  assert.equal(prose.unsendable('We retire every Java 8 service by 2026-06-30, with 214 libraries left.'), null);

  // The composer takes every address, number to call and key out of a text before it is placed, and
  // leaves a date and a count as they are.
  assert.equal(briefLine('Write to rep.name@cognition.ai  or call +1 (415) 555-0100, key sk-abcdefghijklmnop1234.'), 'Write to (an email address) or call (a phone number), key (left out).');
  assert.equal(briefLine('We retire every Java 8 service by 2026-06-30, with 214 libraries left.'), 'We retire every Java 8 service by 2026-06-30, with 214 libraries left.');
  assert.equal(briefBlock('From Ada:\r\nThanks.  \r\n\r\n\r\nReach me at ada@example.com.'), 'From Ada:\nThanks.\n\nReach me at (an email address).');
  // And the adapter checks again: a brief that still holds one is not sent at all.
  let calls = 0;
  const http = async () => (calls++, Response.json({ choices: [{ message: { content: 'Anything.' } }] }));
  for (const [text, reason] of [
    ['Reach her at ada@example.com.', 'the brief holds an email address'],
    ['Use sk-abcdefghijklmnop1234 to try it.', 'the brief holds what looks like a key'],
    ['word '.repeat(5000), 'the brief is longer than what is sent'],
    ['   ', 'there is no brief'],
  ]) {
    assert.equal(prose.unsendableBrief(text), reason, text.slice(0, 40));
    assert.deepEqual(await prose.proseWrite(text, ask('email'), { env: { PROSE_API_KEY: 'k' }, http }), { ok: false, cause: 'not_sent', reason: `Not sent to Prose: ${reason}.` });
  }
  assert.equal(prose.unsendableBrief('Published 2026-03-02.\nIt falls due on 2026-06-30, with 214 libraries left.'), null);
  assert.equal(calls, 0);

  // Every way Prose writes nothing says which way it was, so the caller never takes a text Prose did not
  // write for one it did: not set up, not sent, or asked and unanswered.
  assert.deepEqual(await prose.proseWrite('Brief.', ask('email'), { env: {}, http }), { ok: false, cause: 'not_set_up', reason: 'Prose is not set up: PROSE_API_KEY is not set.' });
  assert.deepEqual(await prose.proseWrite('Brief.', ask('email'), { env: { PROSE_API_KEY: 'k' }, http: async () => new Response('no', { status: 502 }) }), { ok: false, cause: 'no_answer', reason: 'Prose answered 502.' });
  assert.deepEqual(await prose.proseWrite('Brief.', ask('email'), { env: { PROSE_API_KEY: 'k' }, http: async () => Response.json({ choices: [] }) }), { ok: false, cause: 'no_answer', reason: 'Prose answered without a text.' });
  assert.equal(calls, 0);
  assert.deepEqual([await prose.proseWrite('Brief.', ask('email'), { env: { PROSE_API_KEY: 'k' }, http }), calls], [{ ok: true, text: 'Anything.' }, 1]);
});

test('the brief keeps whose words a source is, how far it goes and how it stands, and gives up findings before it runs long', () => {
  const said = (where, relation, over = {}) => ({ where, relation, passage: 'Tried Orbit on our benchmark this week.', ...over });
  const input = {
    today: '2026-12-09',
    recipient: { name: 'Grace Hopper', firstName: 'Grace', title: 'Head of Platform', team: 'Platform', role: 'Champion', roleBasis: 'title', relevance: 'She runs the team the benchmark belongs to.' },
    company: { name: 'Example Systems' },
    group: [{ name: 'Ada Lovelace', title: 'VP Engineering', role: 'Economic buyer' }],
    findings: [
      {
        title: 'Grace tried Orbit on a benchmark',
        kind: 'Tool use',
        strength: 'weak',
        people: ['Grace Hopper'],
        stands: 'aged',
        summary: 'A post says she tried Orbit.',
        unknown: 'Whether her team uses it.',
        sources: [said('X', 'employee_statement', { author: 'Grace Hopper', authorIs: 'recipient', date: '2026-09-01' }), said('TechPress', 'press', { author: 'Sam Reporter', authorIs: 'other', passage: 'Example Systems is said to be piloting agents.' }), said('orbit.example', 'vendor_claim', { passage: 'Example Systems runs Orbit.' })],
      },
      { title: 'The queue move falls due', kind: 'Deadline', people: [], stands: 'due', until: '2027-01-16T00:00:00.000Z', summary: 'The old queue is switched off.', sources: [] },
    ],
    tools: [{ name: 'Orbit', category: 'Workflow automation', personal: true, adoption: 'evaluating', use: 'Benchmark tuning.', people: ['Grace Hopper'], sources: [] }, { name: 'Relay', team: 'Platform', adoption: 'reported', use: 'Code review.', people: [], sources: [] }],
    capabilities: [{ quote: WHAT, source: 'Cognition’s messaging guide', date: '2026-12-08' }],
    knowledgeNote: 'Cognition’s own pages were not checked recently.',
    asked: ['Ask about the benchmark, not the tool.'],
    preferences: [],
    correspondence: 'Grace: happy to compare notes in January.\n\nRep: will do, reach me at rep@cognition.ai.',
    previous: { subject: 'Benchmark changes', body: 'Grace, a first version.', linkedin: 'Grace, a first note.' },
  };
  const made = proseBrief(input, 24_000);
  assert.equal(made.placed, 2);
  for (const held of [
    'TODAY\n2026-12-09',
    // A role in a purchase and why somebody matters are the research's reading, and are named as that.
    'Part in a purchase, as the research reads it: Champion (inferred from the job title alone).',
    'Why they matter here, as the research reads it: She runs the team the benchmark belongs to.',
    '- Ada Lovelace, VP Engineering. Part in a purchase, as the research reads it: Economic buyer.',
    // How a finding stands, and what the sources leave open.
    '   How it stands today: aged. The time it was worth raising has run out, or the date it fell due on has passed, and no later source says where it stands. It is not work going on now: at most ask whether it still stands.',
    '   How it stands today: it falls due on 2027-01-16, and is current until then.',
    '   Not known: Whether her team uses it.',
    // Whose words a source is, and how far that kind of source goes.
    '   Source: X, one employee’s own words, which are theirs and not the company’s. Written by Grace Hopper, who is the person you are writing to. Published 2026-09-01.',
    '   Source: TechPress, a third party reporting on the company. Written by Sam Reporter, who is not the person you are writing to. It carries no date.',
    '   Source: orbit.example, a vendor’s claim about the company, which is not the company’s word. It carries no date.',
    // One person's own use of a tool is theirs alone, and a tool says how far its sources go.
    '- Orbit (Workflow automation). One person’s own use, Grace Hopper: theirs alone. How far the sources go: being assessed, not adopted. Benchmark tuning.',
    '- Relay. Team: Platform. How far the sources go: reported only by a vendor or the press. Code review.',
    'Cognition’s own pages were not checked recently.',
    // The rep's words, the earlier messages as the rep gave them, and the copy they have, each named for what it is.
    'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “Ask about the benchmark, not the tool.”',
    'EARLIER MESSAGES WITH THIS PERSON\nAs the rep gave them. What the person wrote there is theirs, and nothing else here is known of the conversation.\nGrace: happy to compare notes in January.\n\nRep: will do, reach me at (an email address).',
    'THE TEXT THE REP HAS NOW\nThe rep has read this version and asked for it to be changed. Change what they asked for and keep what they did not.\nSubject: Benchmark changes\nGrace, a first version.\nLinkedIn: Grace, a first note.',
  ])
    assert.ok(made.text.includes(held), held);
  assert.ok(!made.text.includes('rep@cognition.ai') && !made.text.includes('A TEXT THAT WAS NOT USED'));
  // It proposes no angle, no ask and no sentence: those are Prose's. What it does say of the choice is
  // which findings a message may open on, by how each stands today.
  assert.doesNotMatch(made.text, /Lead with|Suggested|opening line|subject line/i);
  assert.ok(made.text.includes('Open the message on a finding that is current or still falls due, where there is one.'));
  // Who is writing: with no name verified, none is given and no place is left for one.
  assert.ok(made.text.includes('WHO IS WRITING\nA sales rep at Cognition, the company that makes Devin. They write in the first person.\nTheir name is not given here. Write none for them and leave no place for one, unless the rep’s own words below give it.\nAdd no signature block: where the rep’s mailbox has a signature it is put under an email when it is sent.'));
  const named = proseBrief({ ...input, sender: { name: 'Karin  Larsson' } }, 24_000).text;
  assert.ok(named.includes('They write in the first person.\nTheir name is Karin Larsson. Use it where the message needs one, such as saying who is writing or a sign-off the rep asked for, and write no other name for them.'));
  assert.ok(!named.includes('Their name is not given here'));

  // A brief that would run long gives up its last findings first, and never its only one.
  const many = { ...input, findings: Array.from({ length: 12 }, (_, index) => ({ ...input.findings[1], title: 'Finding ' + (index + 1), sources: [said('example.com', 'company_engineering', { passage: 'queue '.repeat(100) })] })) };
  const cut = proseBrief(many, 6_000);
  assert.ok(cut.placed >= 1 && cut.placed < 12 && cut.text.length <= 6_000, String(cut.placed));
  assert.ok(cut.text.includes(`${cut.placed}. Finding ${cut.placed}`) && !cut.text.includes(`${cut.placed + 1}. Finding ${cut.placed + 1}`));
  assert.equal(proseBrief(many, 10).placed, 1);
});

test('where a version stands is read from its record: one Prose wrote is its copy as Prose wrote it, whatever a review once left there, and a version saved the earlier way is read as it was and replaced by one Prose writes', async () => {
  // A version Prose wrote is ready on that record alone. One saved while the outreach agent still
  // reviewed the text holds that review too, and nothing of it is read: never reviewed, half reviewed,
  // approved, corrected and rejected all stand the same.
  const authored = (over = {}) => ({ written: { by: 'Prose', at, asks: 2, forms: { email: 'first', linkedin: 'note' }, given: { findings: [JAVA], capabilities: [], notes: [] }, ...over } });
  const decided = (email, linkedin) => ({ review: { at, ...(email ? { email: { decision: email, reason: 'Checked against the passage.' } } : {}), ...(linkedin ? { linkedin: { decision: linkedin, reason: 'Checked against the passage.' } } : {}) } });
  const reads = (draft) => {
    const read = outreach.processingOf(draft);
    return [read.state, read.ready];
  };
  for (const over of [{}, decided('approve'), decided(undefined, 'correct'), decided('approve', 'fine'), decided('approve', 'approve'), decided('correct', 'approve'), decided('approve', 'reject'), decided('reject'), decided('reject', 'reject')])
    assert.deepEqual(reads(authored(over)), ['written', true], JSON.stringify(over));
  assert.equal(outreach.processingOf(authored(decided('approve', 'reject'))).note, 'Prose wrote it, and what Prose wrote is the copy. Nothing checked it against the sources.');
  // Its copy is what Prose wrote, word for word. A text that review put in place of a part is on the
  // record and is not read.
  const version = (over = {}) => ({ id: 'ada-lovelace-v1', person: 'ada-lovelace', version: 1, at, to: { name: 'Ada Lovelace', title: 'VP Engineering' }, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, findings: [JAVA], feedback: [], ...authored(over) });
  assert.deepEqual(outreach.copyOfDraft(version()), COPY);
  assert.deepEqual(outreach.copyOfDraft(version({ ...decided('correct', 'correct'), subject: 'A corrected subject', email: 'A corrected body.', linkedin: 'A corrected note.' })), COPY);

  // A version saved the earlier way, when a model wrote the draft and Prose reworded it. It has a `polish`
  // record, and is read by what that shows: copy only where Prose answered for both parts and every
  // rewrite it returned was reviewed.
  const stands = (polish) => reads({ polish });
  const base = { provider: 'Prose', at };
  const parts = (email, linkedin) => ({ ...(email ? { email: { result: email } } : {}), ...(linkedin ? { linkedin: { result: linkedin } } : {}) });
  const reviewed = { at, email: { decision: 'accept', reason: 'Same statements, same ask.' } };
  for (const [polish, expected] of [
    [{ ...base, status: 'kept', parts: parts('unchanged', 'refused') }, ['kept', true]],
    [{ ...base, status: 'accepted', parts: parts('candidate', 'unchanged'), candidate: { email: 'x' }, email: 'x', review: reviewed }, ['reviewed', true]],
    [{ ...base, status: 'declined', parts: parts('candidate', 'unchanged'), candidate: { email: 'x' }, review: { at, email: { decision: 'decline', reason: 'Monday moved.' } } }, ['reviewed', true]],
    [{ ...base, status: 'candidate', parts: parts('candidate', 'unchanged'), candidate: { email: 'x' } }, ['waiting', false]],
    [{ ...base, status: 'candidate', parts: parts('candidate', 'candidate'), candidate: { email: 'x', linkedin: 'y' }, email: 'x', review: reviewed }, ['waiting', false]],
    [{ ...base, status: 'unavailable', parts: parts('failed', 'failed') }, ['failed', false]],
    [{ ...base, status: 'unavailable', parts: parts('skipped', 'skipped') }, ['skipped', false]],
    [{ ...base, status: 'unavailable', parts: parts('unchanged', 'skipped') }, ['skipped', false]],
    [{ ...base, status: 'unavailable', parts: parts('failed', 'skipped') }, ['failed', false]],
    // A review of one part does not stand in for the part Prose never processed.
    [{ ...base, status: 'unavailable', parts: parts('candidate', 'failed'), candidate: { email: 'x' }, email: 'x', review: reviewed }, ['failed', false]],
    // A status that says more than the parts do is not believed, and a part with no answer is not processed.
    [{ ...base, status: 'accepted', parts: parts('candidate', 'skipped'), email: 'x', review: reviewed }, ['skipped', false]],
    [{ ...base, status: 'kept', parts: parts('unchanged', undefined) }, ['failed', false]],
    [{ ...base, status: 'kept', parts: {} }, ['failed', false]],
  ])
    assert.deepEqual(stands(polish), expected, JSON.stringify(polish));
  // The oldest records have no `parts`. One with no record of Prose at all, or with a status alone, never
  // came through, and a rewrite nobody reviewed never did either.
  assert.deepEqual(stands(undefined), ['earlier', false]);
  assert.deepEqual(stands({ ...base, status: 'unavailable', detail: 'Prose is not set up: PROSE_API_KEY is not set.' }), ['earlier', false]);
  assert.deepEqual(stands({ ...base, status: 'kept' }), ['earlier', false]);
  assert.deepEqual(stands({ ...base, status: 'accepted', email: 'x' }), ['earlier', false]);
  assert.deepEqual(stands({ ...base, status: 'candidate', candidate: { email: 'x' } }), ['waiting', false]);
  // Only what the record itself shows for each part is honoured: the agent's decision on a rewrite, and
  // beside it a part Prose returned no rewrite for, with nothing noted against it.
  assert.deepEqual(stands({ ...base, status: 'accepted', candidate: { email: 'x' }, email: 'x', review: reviewed }), ['reviewed', true]);
  assert.deepEqual(stands({ ...base, status: 'accepted', detail: 'Prose answered 500.', candidate: { email: 'x' }, email: 'x', review: reviewed }), ['earlier', false]);
  assert.deepEqual(stands({ ...base, status: 'accepted', candidate: { email: 'x', linkedin: 'y' }, email: 'x', review: reviewed }), ['earlier', false]);
  // A version Prose wrote is read by its own record, whatever a record of the earlier kind beside it says.
  assert.deepEqual(reads({ ...authored(), polish: { ...base, status: 'unavailable', parts: parts('failed', 'failed') } }), ['written', true]);

  // An account whose drafts were saved the earlier way, as the document holds them.
  const domain = 'earlier.example';
  await researched(domain, { name: 'Earlier Example' });
  const settledBody = BODY.replace('Worth 20 minutes', 'Is it worth 20 minutes');
  const old = (key, name, over = {}) => ({ id: key + '-v1', person: key, version: 1, at, to: { name, title: 'Engineering' }, email: { subject: SUBJECT, body: BODY }, linkedin: NOTE, findings: [JAVA], feedback: [], ...over });
  const document = JSON.stringify({
    domain,
    drafts: [
      old('grace-hopper', 'Grace Hopper', { polish: { ...base, status: 'candidate', candidate: { linkedin: 'A rewrite nobody reviewed.' } } }),
      old('ada-lovelace', 'Ada Lovelace', { polish: { ...base, status: 'accepted', candidate: { email: settledBody }, email: settledBody, review: reviewed } }),
      // A later version to Grace with no record of Prose at all, as one written before any of this holds none.
      old('grace-hopper', 'Grace Hopper', { id: 'grace-hopper-v2', version: 2 }),
    ],
  });
  const file = join(storeDir, 'outreach', domain + '.json');
  mkdirSync(join(storeDir, 'outreach'), { recursive: true });
  writeFileSync(file, document);

  // Nothing is migrated, and each is read by what its own record shows. The version reviewed then has its
  // copy. The one with no record of Prose has none, and neither has the one whose rewrite nobody reviewed.
  const read = await outreach.outreachReadback(domain);
  assert.deepEqual(read.drafts.map((entry) => [entry.id, entry.processing.state, entry.copy?.body, entry.copy?.linkedin]), [['grace-hopper-v2', 'earlier', undefined, undefined], ['ada-lovelace-v1', 'reviewed', settledBody, NOTE], ['grace-hopper-v1', 'waiting', undefined, undefined]]);
  assert.ok(!JSON.stringify(read).includes('nobody reviewed'));
  // Nothing brings such a version through now: asking Prose to reword a draft is gone. A turn is told to
  // have a new one written, and is handed none of the old text to work from.
  const brief = (await outreach.outreachBrief(domain, 'grace-hopper')).lastDraft;
  assert.deepEqual([brief.id, brief.writtenBy, brief.processing, brief.shown], ['grace-hopper-v2', 'a model, before Prose wrote the copy', 'earlier', undefined]);
  assert.match(brief.notShown, /^It was saved before Prose processed every draft, .* so this version is not shown to a rep\. Nothing brings it through now\. Have a new version written with write_draft\.$/);
  assert.ok(!JSON.stringify(brief).includes('stood out'));
  // What a rep may send is what a rep may be shown: the version that came through then, and not the other.
  const [toGrace, toAda] = [await outreach.latestDraft(domain, 'grace-hopper'), await outreach.latestDraft(domain, 'ada-lovelace')];
  assert.deepEqual([toGrace.ready, toGrace.copy, toGrace.draft, toAda.ready, toAda.copy.body], [false, undefined, undefined, true, settledBody]);
  assert.match(toGrace.note, /^The latest draft to Grace Hopper has not come through its review, so it has no copy to send\. It was saved before Prose processed every draft/);
  assert.equal(readFileSync(file, 'utf8'), document);

  // A revision of the copy a rep was shown then hands Prose that copy, as with any version, and what Prose
  // writes is a new version, which is the copy as written.
  const revising = standIn({ email: SUBJECT + '\n\n' + settledBody.replace('Is it worth', 'Would it be worth'), linkedin: NOTE });
  const next = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [PROOF], revise: true, direction: 'Soften the ask.' }, { knowledge, prose: revising.prose });
  assert.deepEqual([next.id, next.processing, next.copy.body, saved(domain).drafts.at(-1).written.given.previous], ['ada-lovelace-v2', 'written', settledBody.replace('Is it worth', 'Would it be worth'), 'ada-lovelace-v1']);
  assert.match(revising.sent[0].brief, /THE TEXT THE REP HAS NOW\n[^\n]+\nSubject: Java 8 retirement by June 30\nAda, your engineering blog says[\s\S]*Is it worth 20 minutes to see whether the last libraries fit the same pattern\?\nLinkedIn: Ada, your post on retiring/);
  assert.ok(revising.sent[0].brief.includes('- “Soften the ask.”'));
  // And the version that never came through is replaced by one Prose writes, which is the copy.
  const graceText = { email: TEXT.email.replace('Ada, your', 'Grace, your'), linkedin: NOTE.replace('Ada, your', 'Grace, your') };
  const replaced = await through(domain, { person: 'grace-hopper' }, graceText);
  const sendable = await outreach.latestDraft(domain, 'grace-hopper');
  assert.deepEqual([replaced.id, sendable.ready, sendable.draft.id, sendable.copy.body], ['grace-hopper-v3', true, 'grace-hopper-v3', BODY.replace('Ada, your', 'Grace, your')]);
  // The earlier records are as they were saved.
  assert.deepEqual(saved(domain).drafts.slice(0, 3), JSON.parse(document).drafts);
});

test('a passage Cognition’s own pages have changed or retired is not offered to Prose, and the update’s own passage is', async () => {
  const domain = 'example.com';
  const JULES = 'Google Jules shutdown | 2026-12-31; displacement angle, use gently';
  // Both are in the skills as written, so until an update says otherwise either can be offered.
  assert.equal(outreach.states(knowledge[1].text, PROOF) && outreach.states(knowledge[0].text, JULES), true);
  assert.equal(outreach.supersededBy(PROOF, []), undefined);

  // The daily check publishes two updates: a customer metric that changed, and an angle that was withdrawn.
  const today = new Date().toISOString();
  const page = (url, passage) => ({ url, canonical: url.replace('https://', ''), publisher: 'devin.ai', date: today.slice(0, 10), passage, readAt: today });
  const update = (id, topic, change, fields) => ({ id, topic, change, publishedAt: today, confirmedAt: today, checkId: 'check-1', ...fields });
  const NEWER = 'Itaú: 7x faster .NET→Java (64 services)';
  await store.updateDocument('knowledge/cognition', () => ({
    schema: 1,
    updates: [
      update('itau-7x', 'use_case', 'changed', {
        title: 'Itaú now reports 7x faster .NET to Java migration',
        statement: 'Itaú reports a 7x faster .NET to Java migration across 64 services.',
        supersedes: 'Itaú reported 6x faster .NET to Java across 59 services.',
        date: today.slice(0, 10),
        sources: [page('https://devin.ai/customers/itau', NEWER)],
      }),
      update('jules-angle', 'positioning', 'retired', {
        title: 'Google Jules displacement angle withdrawn',
        statement: 'Cognition no longer positions Devin against the Google Jules shutdown.',
        sources: [page('https://devin.ai/blog/jules', 'We are no longer offering a migration path from Jules.')],
      }),
    ],
    checks: [{ id: 'check-1', at: today, finishedAt: today, status: 'published', changed: ['customers'], failed: [], published: ['itau-7x', 'jules-angle'] }],
  }));

  // The brief carries them, so the specialist offers Prose the current knowledge.
  const brief = await outreach.outreachBrief(domain);
  assert.deepEqual([brief.knowledge.freshness, brief.knowledge.checkedAt, brief.knowledge.updates.map((entry) => [entry.id, entry.change, entry.amends])], ['current', today, [['itau-7x', 'changed', 'cognition-proof'], ['jules-angle', 'retired', 'cognition-messaging']]]);
  assert.deepEqual(brief.knowledge.updates[0].sources, [{ url: 'https://devin.ai/customers/itau', date: today.slice(0, 10), passage: NEWER }]);

  // The passage that was fine yesterday is refused today, and told what replaced it. Prose is not asked.
  await assert.rejects(write(domain), /Cognition’s own pages have changed this since the skill was written: “Itaú now reports 7x faster \.NET to Java migration”.* across 64 services\. Use the update instead/);
  await assert.rejects(write(domain, { capabilities: [WHAT, JULES] }), /“Google Jules displacement angle withdrawn”.* It is retired, so leave the claim out\.$/);
  // A retired update offers nothing to quote in its place.
  await assert.rejects(write(domain, { capabilities: ['We are no longer offering a migration path from Jules.'] }), /not in Cognition’s knowledge as quoted/);
  // Another customer's proof with the same multiple is a different fact and still stands.
  assert.equal(outreach.supersededBy('DeNA: 6x Perl→Go', brief.knowledge.updates.map((entry) => ({ ...entry, topic: 'use_case' }))), undefined);

  // The update's own passage is the current fact: Prose is offered it with the page and the date it came
  // from, and the version keeps both.
  const swap = (text) => text.replace('59 .NET services to Java 6x faster', '64 .NET services to Java 7x faster');
  const current = standIn({ email: swap(TEXT.email), linkedin: swap(NOTE) });
  const fresh = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [NEWER] }, { knowledge, prose: current.prose });
  assert.equal(fresh.written, true, fresh.detail);
  assert.ok(current.sent[0].brief.includes(`1. “${NEWER}” (Cognition’s own page, as of ${today.slice(0, 10)})`));
  assert.deepEqual(saved(domain).drafts.at(-1).written.given.capabilities, [{ quote: NEWER, source: 'https://devin.ai/customers/itau', snapshot: today.slice(0, 10) }]);
  assert.deepEqual([fresh.knowledge, fresh.knowledgeNote], [{ snapshot: BASELINE.snapshot, freshness: 'current', checkedAt: today }, undefined]);
  assert.deepEqual([fresh.processing, fresh.copy.body.includes('64 .NET services to Java 7x faster')], ['written', true]);
  // That is the whole of the rule: which passages Prose is offered. What Prose then writes is not held
  // to them, so a text that still states the earlier figures is saved as Prose wrote it, like any other.
  const stale = await write(domain, { capabilities: [NEWER] });
  assert.deepEqual([stale.written, stale.processing, stale.copy.body], [true, 'written', BODY]);
});

test('drafting is its own specialist, asked for by name, and no part of research', () => {
  const entries = (...path) => readdirSync(join(agentDir, ...path)).filter((name) => !name.startsWith('.')).sort();
  const text = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  // Three tools of its own: the brief, the write and the rep's feedback. No sandbox, no page reads, no
  // search, nothing that sends, and nothing that settles a text. The tools of the earlier ways are gone:
  // those of a model writing a draft for Prose to reword, and the review that checked what Prose wrote
  // against its sources. A file left under one of those names offers nothing.
  const RETIRED = ['polish_draft.ts', 'review_draft.ts', 'review_polish.ts', 'save_draft.ts'];
  assert.deepEqual(entries('subagents', 'outreach', 'tools').filter((name) => !RETIRED.includes(name)), ['bash.ts', 'edit_file.ts', 'read_brief.ts', 'read_file.ts', 'record_feedback.ts', 'web_fetch.ts', 'web_search.ts', 'write_draft.ts', 'write_file.ts']);
  assert.deepEqual(Object.keys(outreachTools), ['read_brief', 'write_draft', 'record_feedback']);
  for (const off of [...RETIRED.filter((name) => existsSync(join(agentDir, 'subagents', 'outreach', 'tools', name))), 'bash.ts', 'edit_file.ts', 'read_file.ts', 'web_fetch.ts', 'web_search.ts', 'write_file.ts']) assert.match(text('subagents', 'outreach', 'tools', off), /export default disableTool\(\);/, off);
  assert.deepEqual(entries('subagents', 'outreach', 'skills'), ['cognition-messaging.ts', 'cognition-products.ts', 'cognition-proof.ts']);
  assert.equal(existsSync(join(agentDir, 'subagents', 'outreach', 'subagents')), false);
  // The account agent and the research specialists have no drafting tool.
  for (const dir of [['tools'], ['subagents', 'buying_group', 'tools'], ['subagents', 'signals', 'tools']]) for (const name of entries(...dir)) assert.doesNotMatch(name, /draft|feedback|polish|prose/i, dir.join('/') + '/' + name);

  // Only drafting reaches Prose, and it is asked in one place: the library's own write, which makes the
  // brief itself. Nothing is left of asking Prose to reword a draft.
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const files = [...sources(agentDir), ...sources(libDir)];
  const naming = (pattern) => files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => file.slice(file.lastIndexOf('/apps/agent/') + 12)).sort();
  assert.deepEqual(naming(/from '[./]+(lib\/)?prose\.ts'/), ['agent/channels/outreach.ts', 'lib/outreach.ts']);
  assert.deepEqual(naming(/from '[./]+(lib\/)?prose-brief\.ts'/), ['lib/outreach.ts']);
  assert.deepEqual(naming(/\bproseWrite\(/), ['lib/outreach.ts', 'lib/prose.ts']);
  assert.deepEqual(naming(/\bwriteDraft\(/), ['agent/subagents/outreach/tools/write_draft.ts', 'lib/outreach.ts']);
  assert.deepEqual(naming(/\b(?:proseRewrite|polishDraft|reviewPolish|keepsFacts)\b/), []);
  // Nothing is left of checking what Prose wrote against its sources either: no review of a text, and
  // none of what compared its figures, names and links with the brief.
  assert.deepEqual(naming(/\b(?:reviewDraft|notACorrection|unknownNames|knownWords|evidenceOf)\b/), []);
  // The order is held in the write itself, whatever a model does: the brief is made, then Prose is asked
  // for both parts, then the one write that keeps the version with the record of its brief. No tool saves
  // a version any other way, and the tool hands the write nothing but its input and the turn's stop signal.
  const library = readFileSync(join(libDir, 'outreach.ts'), 'utf8');
  const writing = library.slice(library.indexOf('export async function writeDraft('), library.indexOf('// ---------------------------------------------------------------- Feedback'));
  const [briefed, asks, writes] = [writing.indexOf('proseBrief(briefed, MAX_BRIEF)'), writing.indexOf("writePart('email', brief.text"), writing.indexOf('await update<DraftsDoc>(')];
  assert.ok(briefed > 0 && briefed < asks && asks < writes, 'the brief, then Prose, then the write');
  assert.equal([...library.matchAll(/await proseWrite\(/g)].length, 1);
  assert.match(writing, /doc\.drafts = \[\.\.\.doc\.drafts, made\]/);
  // One place saves a version Prose wrote. The only other save in the file is a rep's own edit of an
  // email, which is the rep's words and is held further down, with the count of both.
  assert.equal([...library.matchAll(/, written \};\n/g)].length, 1, 'one place makes a version with the record of what Prose was given');
  // Who is writing is one thing it adds, and it reads that off the turn's own identity, not off its input.
  // The other is which session the write is made in, from the turn itself: the top session, since the
  // specialist has Prose write as a subagent. It marks a version a research run wrote and decides nothing else.
  assert.match(text('subagents', 'outreach', 'tools', 'write_draft.ts'), /execute: \(\{ domain, \.\.\.draft \}, ctx\) => writeDraft\(domain, draft, \{ knowledge, sender: repName\(ctx\.session\.auth\.current\), prose: \{ signal: ctx\.abortSignal \}, session: ctx\.session\.parent\?\.rootSessionId \?\? ctx\.session\.id \}\),/);
  // Earlier messages are in a brief only as a rep gave them. Nothing on the way to a brief can read a
  // mailbox or a LinkedIn conversation: neither the write, nor the composer, nor the tool reaches either.
  for (const file of ['lib/outreach.ts', 'lib/prose-brief.ts', 'lib/prose.ts', 'lib/outreach-tools.ts', 'agent/subagents/outreach/tools/write_draft.ts', 'agent/subagents/outreach/tools/read_brief.ts', 'agent/channels/outreach.ts'])
    assert.doesNotMatch(readFileSync(join(agentDir, '..', file), 'utf8'), /from '[./]+(?:lib\/)?(?:gmail|unipile|outreach-accounts|outreach-delivery|linkedin-mcp|slack-outreach)\.ts'|latestThread|conversation\(/, file);
  // The write tool has no field for copy: what Prose is sent cannot be a model's draft, and what is saved
  // cannot be a model's text. No other tool takes a text either, so no model can put one in place of
  // what Prose wrote.
  assert.deepEqual(Object.keys(outreachTools.write_draft.inputSchema.shape), ['domain', 'person', 'recommendationVersion', 'finding', 'findingVersion', 'capabilities', 'findings', 'direction', 'correspondence', 'email', 'linkedin', 'revise']);
  const input = { domain: 'example.com', person: 'ada-lovelace', capabilities: [PROOF] };
  for (const copy of [{ email: { subject: SUBJECT, body: BODY } }, { email: BODY }, { linkedin: NOTE }]) assert.equal(outreachTools.write_draft.inputSchema.safeParse({ ...input, ...copy }).success, false, JSON.stringify(Object.keys(copy)));
  // What Prose's text is read for is that it is a message, with nothing in it that is never saved: an
  // address, a number to call, a key (unsendable in lib/prose.ts). The one check takes the text and no
  // record to compare it with, so it reads nothing the text claims, and it reads nothing of how the
  // text is written: no length, no placeholder and no em dash. The write asks through that check alone,
  // and the lengths it holds are only what it tells Prose.
  assert.match(library, /function notKept\(text: string, subject\?: string\): string \| null \{/);
  const formed = library.slice(library.indexOf('function notKept('), library.indexOf('// What a brief says of a source'));
  assert.ok(formed.length > 0 && formed.length < 400, 'the check is found, and is the one function');
  assert.match(formed, /const held = unsendable\(subject === undefined \? text : subject \+ '\\n' \+ text\);/);
  assert.doesNotMatch(formed, /numbersIn|sourceDaysIn|grounds|findings|account|linksIn/);
  assert.doesNotMatch(formed, /emDashIn|PLACEHOLDER|LIMITS|words\(/);
  const asking = library.slice(library.indexOf('async function writePart('), library.indexOf('// What a write that saved nothing tells the specialist to do.'));
  assert.match(asking, /: notKept\(text, subject\);/);
  assert.match(asking, /lengths: LIMITS, /);
  assert.doesNotMatch(asking, /emDashIn|PLACEHOLDER|LIMITS\.|words\(|problemsIn|sendHold/);
  // Sending reads a draft through one function, which hands out copy only for a version that has come through.
  // The ranking readback asks the same function, once, whether the recommended person's draft is ready,
  // and takes the answer's id or note. It reads no copy and no recipient, so it is no second way to a draft's text.
  // A rep's own edit of an email is settled by the same reading: the review shows the edit only once
  // that function hands out its copy (lib/outreach-edit.ts). Nothing in Slack reads a draft any other way.
  assert.deepEqual(naming(/\blatestDraft\(/), ['lib/outreach-delivery.ts', 'lib/outreach-edit.ts', 'lib/outreach.ts', 'lib/reevaluate.ts']);
  const readback = readFileSync(join(libDir, 'reevaluate.ts'), 'utf8');
  assert.equal([...readback.matchAll(/\blatestDraft\(/g)].length, 1);
  assert.doesNotMatch(readback, /\.copy\b|\.to\b|copyOfDraft|outreach-delivery/);
  assert.match(readback, /draft\.ready \? \{ ready: true as const, id: draft\.draft\.id \} : \{ ready: false as const, note: draft\.note \}/);
  const sendable = library.slice(library.indexOf('export async function latestDraft('), library.indexOf('// Why the words a press would send do not go as they are'));
  assert.match(sendable, /const stands = processingOf\(draft\);\n  if \(!stands\.ready\) return \{ ready: false as const, note: /);
  // The order inside it: the version has come through, and only then is its copy read and handed out, as
  // it is saved. There is one way out that carries copy, and it is last. The copy is not read there for
  // how it is written, so a version is not kept from a rep for its length, a placeholder or an em dash.
  const [gate, hands] = ['if (!stands.ready) return', 'return { ready: true as const, draft, copy: copyOfDraft(draft), '].map((step) => sendable.indexOf(step));
  assert.ok(gate > 0 && gate < hands, `the check comes before any copy is handed out: ${[gate, hands]}`);
  assert.deepEqual([[...sendable.matchAll(/ready: true as const/g)].length, [...sendable.matchAll(/copyOfDraft\(/g)].length, sendable.slice(hands).includes('ready: false')], [1, 1, false]);
  assert.doesNotMatch(sendable, /emDashIn|PLACEHOLDER|LIMITS|words\(|unsendable\(/);
  // The em dash is read where words go out and nowhere before: by the one function a press asks, on the
  // words that would go, which the save to the rep's own Gmail drafts does not ask.
  assert.match(library, /export const sendHold = \(\.\.\.going: string\[\]\): string \| null =>\n  emDashIn\(going\.join\('\\n'\)\) \? /);
  assert.deepEqual(naming(/\bsendHold\(/), ['lib/outreach-delivery.ts']);
  assert.match(readFileSync(join(libDir, 'outreach-delivery.ts'), 'utf8'), /const hold = act === 'save' \? null : sendHold\(offer\.channel === 'email' && !offer\.thread \? \(offer\.subject \?\? ''\) : '', offer\.text\);\n  if \(hold\) return \{ kind: 'again', offer, why: hold \};/);
  assert.equal([...library.matchAll(/copyOfDraft\(/g)].length, 6, 'the brief, the copy Prose is handed to revise, a rep’s own edit of a version they were shown, a tool’s answer, the send path and the readback, each behind the same check');
  // A rep's own edit is the one text Prose does not write. It is made from a version that has come
  // through, it is the rep's words as given, and nothing on its way asks Prose or a model: the save holds
  // no call to either, and no tool reaches it. Only the editor's check calls it (lib/outreach-edit.ts).
  const revising = library.slice(library.indexOf('export async function saveRevision('), library.indexOf('// ---------------------------------------------------------------- Feedback'));
  assert.ok(revising.indexOf('!processingOf(base).ready') > 0 && revising.indexOf('!processingOf(base).ready') < revising.indexOf('copyOfDraft(base)'), 'the check comes before the copy is read');
  assert.doesNotMatch(revising, /proseWrite\(|writePart\(|proseBrief\(|writeDraft\(|deps\.prose/);
  // One part is the rep's text and the other is the copy they were shown, whichever part they edited.
  assert.match(revising, /const typed = copyOf\(edit\.body\);\n  const asEmail = part === 'email';/);
  assert.match(revising, /const subject = asEmail && edit\.subject !== undefined \? line\(edit\.subject\) : shown\.subject;\n  const body = asEmail \? typed : shown\.body;\n  const linkedin = asEmail \? shown\.linkedin : typed;/);
  assert.match(revising, /email: \{ subject, body \},\n      linkedin,/);
  assert.match(revising, /edited: \{ at: now\(\), from: base\.id, part \},/);
  assert.deepEqual(naming(/\bsaveRevision\(/), ['lib/outreach-edit.ts', 'lib/outreach.ts']);
  // Two places save a version and no third: Prose's write, and the rep's own edit. Each is one write.
  assert.deepEqual([[...writing.slice(0, writing.indexOf('export async function saveRevision(')).matchAll(/doc\.drafts = /g)].length, [...revising.matchAll(/doc\.drafts = /g)].length, [...library.matchAll(/doc\.drafts = /g)].length], [1, 1, 2]);
  // An edit is ready on its own record alone, and that record is written nowhere else.
  assert.match(library, /if \(draft\.edited && !draft\.written && !draft\.polish\) return \{ state: 'edited', ready: true, note: EDITED \};/);
  assert.equal([...library.matchAll(/edited: \{/g)].length, 1);
  // Nothing of the turn that once reviewed a reworded edit is left: no request for one and no way in for it.
  assert.deepEqual(naming(/\b(?:revisionRequest|settleRevisions|reviewNotStarted)\b|kind: 'revision'/), []);
  assert.doesNotMatch(text('channels', 'outreach.ts'), /\breceive\(|slack-outreach|slack-api/);
  assert.doesNotMatch(text('channels', 'slack.ts'), /from '\.\/outreach\.ts'|to\(drafting/);
  // A version Prose wrote in a research run's own turn is marked with that run, and no other version is:
  // the mark is set in the write from the session it is told, and a rep's own edit carries none.
  assert.match(writing.slice(0, writing.indexOf('export async function saveRevision(')), /const ownRun = deps\.session && account\.run\.sessionId === deps\.session && \(account\.run\.status === 'running' \|\| account\.run\.status === 'queued'\) \? account\.run\.id : undefined;/);
  assert.match(library, /\.\.\.\(ownRun \? \{ run: ownRun \} : \{\}\), written \};\n/);
  assert.doesNotMatch(revising, /ownRun|\brun: /);
  // The library calls nothing but the store, and the adapter makes one request.
  assert.doesNotMatch(library, /\bfetch\(/);
  assert.equal([...readFileSync(join(libDir, 'prose.ts'), 'utf8').matchAll(/\(deps\.http \?\? fetch\)\(/g)].length, 1);

  const root = text('instructions.md');
  assert.match(text('channels', 'slack.ts'), /delegate to outreach.*person and version of a selected recommendation/);
  assert.match(text('channels', 'outreach.ts'), /outreachRequest\(domain, \{ recommendationVersion: version, person/);
  assert.match(root, /Delegate the person’s key and recommendationVersion to `outreach`/);
  assert.match(root, /Research never ends in a draft by itself/);
  assert.match(root, /Call `outreach` only when the message says the rep asked/);
  assert.match(root, /It never changes a fact about the account or about Cognition/);
  assert.match(root, /Nothing is sent\. The rep reviews and sends/);
  const guide = text('subagents', 'outreach', 'instructions.md');
  assert.match(guide, /You send nothing and research nothing/);
  // Prose is the writer, for the specialist as for the rep, and what a rep is shown is `copy` and nothing else.
  assert.match(guide, /You are not the writer\. Prose writes every draft, from a brief the server makes out of the saved records\. The angle, the ask and the wording are Prose’s/);
  assert.match(guide, /Never write a draft, a sentence of one or a rewording of one yourself, and never ask Prose to reword something you wrote/);
  assert.match(guide, /do not pick the one you would lead with: that choice is Prose’s/);
  assert.match(guide, /Prose is not the rep’s to ask for or to waive: Prose writes every version/);
  assert.match(guide, /Never put outreach text in your reply that did not come back as `copy`/);
  assert.match(guide, /Write no draft text yourself/);
  assert.doesNotMatch(guide, /save_draft|polish_draft|review_polish|as you wrote it/);
  assert.match(outreachTools.write_draft.description, /You pass no copy and there is nowhere to pass any: Prose is the writer, and the angle, the ask and the wording are its own/);
  assert.match(outreachTools.write_draft.description, /What Prose writes is saved as it wrote it, and it is what the rep is shown: nothing compares its figures, its names, its links or its dates with the brief or with any source, and you do not check, correct or reject it/);
  assert.match(outreachTools.write_draft.description, /`copy` is the text to show the rep, exactly as it reads/);
  assert.match(outreachTools.read_brief.description, /`noProse` means Prose is not set up on this server, so there is nobody to write a draft: do not call write_draft, write none yourself/);
  for (const told of [...Object.values(outreachTools).map((tool) => tool.description), text('subagents', 'outreach', 'agent.ts'), root, text('channels', 'slack.ts')]) assert.doesNotMatch(told, /save_draft|polish_draft|review_polish|rewritten by Prose|Prose rewrites/);
  // Every kind of text a rep could send is a version written there, and the account agent writes none,
  // in a Slack thread as anywhere else.
  assert.match(guide, /a first email, a reply, a follow-up, a LinkedIn message, a connection note, and every revision of one, however small the change/);
  assert.match(root, /\*\*You write no outreach text\.\*\* Every text a rep could send comes from `outreach`, whatever the rep calls it: an email, a reply, a follow-up, a LinkedIn message, a connection note, and every revision of one/);
  assert.match(root, /Prose writes the draft from a brief of the saved record, and what Prose wrote is what `outreach` returns, as Prose wrote it\. Nothing checks it against the sources, and nobody corrects or withholds it for what it says: the rep reads it beside its sources\. No draft is written first for Prose to reword, by you or by `outreach`/);
  assert.match(root, /Never write, shorten, translate or reword a draft yourself/);
  assert.match(root, /A draft that Prose did not write is not one to hand the rep\. There is no check of a draft against its sources, so never tell the rep that one passed or failed such a check/);
  assert.match(text('channels', 'slack.ts'), /Write and reword no outreach text yourself, however small the change: every version comes from outreach, which has Prose write it and returns what Prose wrote, as Prose wrote it\. Nothing checks a draft against its sources, so never say that one passed or failed such a check/);
  assert.match(text('subagents', 'outreach', 'agent.ts'), /It is the only source of outreach text, whatever the rep calls it/);
  // Earlier messages reach Prose only as the rep gave them, on either surface.
  assert.match(root, /pass it to `outreach` whole and unchanged, say who wrote it and that it is their correspondence, and add nothing the rep did not give/);
  assert.match(guide, /`correspondence` is only what the rep pasted or quoted/);
  // Nothing checks what Prose wrote against its sources. The specialist is told so in so many words, is
  // told to add no verdict of its own, and is told of no tool, field or step that such a check had.
  assert.match(guide, /What Prose then writes is the copy, and the rep is shown it as Prose wrote it\. You do not check it against the sources, approve it, correct it or reject it, and nothing else does: the rep reads it beside its sources/);
  assert.match(guide, /There is no step in which a draft passes or fails\. A draft is never withheld, corrected or thrown away for what it says, and you never tell the rep that one was checked, passed or did not pass/);
  assert.match(guide, /You do not check it, correct it, improve its style, shorten it, or swap its angle for one you prefer/);
  assert.match(guide, /Add no verdict of your own on what the copy says, and no caveat about it/);
  // Nor is a draft held to how it is written. The one thing that still keeps a text back is said for
  // what it is, and the specialist is told a text with an em dash is still the copy to show.
  assert.match(guide, /`refused`: Prose returned a text that could not be kept at all, also after it was told what was wrong\. `detail` says what: it was not an email with a subject and a body, or it held something no message is saved with, such as an email address, a number to call or a key\. It is never what the text claims, its length or its wording/);
  assert.match(guide, /a draft that runs past a length, leaves something to fill in or uses an em dash is saved and shown as Prose wrote it/);
  assert.match(guide, /A text of Prose’s that misses one of those is still the copy: show it as it reads\. The rep can edit it in their review, and a press that would send words with an em dash sends nothing and tells them so/);
  assert.doesNotMatch(guide, /does not keep a text of Prose’s that holds one/);
  assert.match(outreachTools.write_draft.description, /Nor is it held to how it is written: Prose is told the lengths \(subject 6 words, email body 120 words, LinkedIn text 300 characters\), to leave no placeholder and to use no em dash \(—\), and a text that misses one of those is saved and shown as written all the same/);
  assert.match(outreachTools.write_draft.description, /It is read only for being a message that can be kept at all: an email with a subject and a body, with no email address, number to call or key in it/);
  assert.doesNotMatch(guide, /review_draft|awaitingReview|That text is not the copy|sourceDates|`evidence|Your review|approve only|`reject`/);
  for (const told of [guide, root, text('channels', 'slack.ts'), text('subagents', 'outreach', 'agent.ts'), ...Object.values(outreachTools).map((tool) => tool.description)]) assert.doesNotMatch(told, /review_draft|awaitingReview|source check|checks every statement|settle it with/);
  assert.match(guide, /It never supplies a fact/);
  assert.match(text('subagents', 'outreach', 'agent.ts'), /Never call it as part of ordinary research/);

  // A research request says nothing of drafts unless the caller asked for both, and a request for drafts
  // is never read as a request to research.
  // The web route hands the request's own word on, and only the literal `true` is an ask for drafts.
  const researching = text('channels', 'research.ts');
  assert.match(researching, /startResearch\(domain, .+, \{ outreach: body\?\.outreach === true \}\);/);
  // Where every run is started, the drafts sentence joins the request only for that ask and only with a
  // model to draft with. With no options there is no ask.
  const start = readFileSync(join(libDir, 'research-start.ts'), 'utf8');
  assert.match(start, /startResearch\(domain: string, deliver: ResearchDelivery, options: \{ outreach\?: boolean; direction\?: string \} = \{\}\)/);
  assert.match(start, /const drafts = options\.outreach === true && choice\.mode === 'agent';/);
  // The rep's own words go with that sentence where they are on record, and with nothing else: without an
  // ask for drafts they are not sent at all.
  assert.match(start, /requestFor\(domain, run\.kind\) \+ \(drafts \? DRAFTS_AFTER_RESEARCH \+ draftsDirection\(options\.direction\) : ''\)/);
  assert.equal(draftsDirection(), '');
  assert.equal(draftsDirection('  '), '');
  assert.match(draftsDirection('research Acme and draft an “email” to their CTO'), /^ The rep asked in these words: “research Acme and draft an ’email’ to their CTO” Where they name a person the research published, have the drafts written to that person, and where they name only one of an email and a LinkedIn note, say so to `outreach`\. Pass their words to `outreach` unchanged, as the rep’s direction for this draft\. They are not feedback/);
  assert.equal(requestedDomain('Research the account at domain example.com. This is the first pass for this account.' + DRAFTS_AFTER_RESEARCH + draftsDirection('draft it for the people at domain elsewhere.example')), 'example.com');
  // Nothing else adds that sentence. The Slack card asks for drafts through the same option and only the
  // literal `true`, and the one thing that makes it true is which of the card's two buttons was pressed:
  // Slack's own id for the click, never anything a message said (test/outreach-intent.test.mjs holds the flow).
  assert.deepEqual(naming(/\bDRAFTS_AFTER_RESEARCH\b/), ['lib/outreach-tools.ts', 'lib/research-start.ts']);
  assert.deepEqual(naming(/\bstartResearch\(/), ['agent/channels/research.ts', 'lib/research-start.ts', 'lib/slack-account.ts']);
  assert.match(readFileSync(join(libDir, 'slack-account.ts'), 'utf8'), /await startResearch\(domain, deliver, options\.outreach === true \? \{ outreach: true, direction: held\?\.asked \} : \{\}\);/);
  assert.match(text('channels', 'slack.ts'), /const withDrafts = action\.actionId === ACTION\.draft;\n    const confirmed = await confirmResearch\(.*, \{ outreach: withDrafts \}\);/);
  assert.equal(text('channels', 'slack.ts').match(/\boutreach: /g).length, 1);
  assert.doesNotMatch(readFileSync(join(libDir, 'slack-account.ts'), 'utf8') + text('channels', 'slack.ts'), /DRAFTS_AFTER_RESEARCH/);
  assert.equal(requestedDomain('Research the account at domain example.com. This is the first pass for this account.' + DRAFTS_AFTER_RESEARCH), 'example.com');
  for (const ask of [{}, { person: 'ada-lovelace', note: 'Keep it short.' }, { feedback: 'Shorter.' }]) assert.equal(requestedDomain(outreachRequest('example.com', ask)), undefined);
  assert.match(outreachRequest('example.com', { person: 'ada-lovelace' }), /^The rep asks for outreach drafts for the account example\.com, to the person with key ada-lovelace: .* Do not research\./);
  assert.match(outreachRequest('example.com', { feedback: 'Shorter.' }), /“Shorter\.” Have it kept and the drafts revised\. Do not research\.$/);
});

test('the specialist offers passages from the account agent’s own guides, and the lengths a text is held to are the guide’s', () => {
  const messaging = skill('cognition-messaging');
  assert.match(messaging, new RegExp(`Email: ≤${outreach.LIMITS.emailWords} words, a subject ≤${outreach.LIMITS.subjectWords} words`));
  assert.match(messaging, new RegExp(`LinkedIn connection note: ≤${outreach.LIMITS.linkedinChars} characters`));
  for (const which of Object.keys(OUTREACH_GUIDES)) {
    const source = skill(which);
    const { body, snapshot } = splitSkill(source);
    const mounted = outreachGuide(which, source);
    // The guide follows whole, after a note that it is the only source of a claim about Cognition, and
    // that the specialist writes no message from it.
    assert.ok(mounted.content.endsWith('\n\n---\n\n' + body + '\n'), which);
    assert.match(mounted.content, /the only source of a claim about Cognition or Devin/);
    assert.match(mounted.content, /You write no message from this\. Prose writes it/);
    assert.deepEqual(mounted.metadata, { snapshot, source: OUTREACH_GUIDES[which].source });
    // The skill module imports that very file as text, and so does the tool that checks a passage against it.
    assert.match(readFileSync(join(agentDir, 'subagents', 'outreach', 'skills', which + '.ts'), 'utf8'), new RegExp(`import guide from '\\.\\./\\.\\./\\.\\./skills/${which}/SKILL\\.md\\?raw';`));
    assert.match(readFileSync(join(agentDir, 'subagents', 'outreach', 'tools', 'write_draft.ts'), 'utf8'), new RegExp(`from '\\.\\./\\.\\./\\.\\./skills/${which}/SKILL\\.md\\?raw';`));
  }
  assert.throws(() => outreachGuide('cognition-proof', '---\ndescription: "x"\n---\n'), /guide is empty/);
  // A passage is checked against those same files, as written.
  assert.deepEqual(knowledge.map((entry) => entry.source), ['cognition-messaging', 'cognition-proof', 'cognition-products']);
  assert.equal(outreach.states(knowledge[1].text, PROOF) && outreach.states(knowledge[0].text, WHAT), true);
  assert.equal(outreach.states(knowledge[1].text, 'Itaú 6x'), false);

  // What the tools take: a person by key, passages of the knowledge, and what each part is for.
  const input = { domain: 'https://www.Example.com/about', person: 'ada-lovelace', capabilities: [PROOF, WHAT] };
  assert.equal(outreachTools.write_draft.inputSchema.safeParse(input).data.domain, 'example.com');
  assert.equal(outreachTools.write_draft.inputSchema.safeParse({ ...input, email: 'reply', linkedin: 'comment', revise: true, correspondence: 'Ada wrote: could you send the Itaú write-up?', direction: 'Answer her question.' }).success, true);
  for (const bad of [{ ...input, capabilities: [] }, { ...input, capabilities: undefined }, { ...input, person: undefined }, { ...input, linkedin: 'post' }, { ...input, findings: [] }]) assert.equal(outreachTools.write_draft.inputSchema.safeParse(bad).success, false);
  assert.equal(outreachTools.record_feedback.inputSchema.safeParse({ domain: 'example.com', text: 'Shorter, please.', scope: 'team' }).success, false);
  assert.equal(outreachTools.read_brief.inputSchema.safeParse({ domain: 'example.com' }).success, true);
});

test('on a deployed server the drafts sit beside the accounts and are never listed as one', async () => {
  const blobs = new Map();
  let version = 0;
  store.setBlobClient({
    async read(path) {
      const found = blobs.get(path);
      return found ? { text: found.text, version: found.version } : null;
    },
    async write(path, text, expected) {
      if ((blobs.get(path)?.version ?? null) !== expected) return false;
      blobs.set(path, { text, version: 'v' + ++version });
      return true;
    },
    async put() {},
    async list(prefix) {
      return [...blobs.keys()].filter((path) => path.startsWith(prefix));
    },
  });
  process.env.ACCOUNT_STORE = 'blob';
  try {
    await researched('hosted.example');
    assert.equal((await through('hosted.example', { capabilities: [WHAT] }, PLAIN)).id, 'ada-lovelace-v1');
    const note = await outreach.recordFeedback('hosted.example', { text: 'Open with the deadline.', scope: 'account', person: 'ada-lovelace' });
    assert.deepEqual([note.id, note.about], ['note-1', 'ada-lovelace-v1']);
    const second = await through('hosted.example', { capabilities: [WHAT] }, PLAIN);
    assert.deepEqual([second.version, second.feedback], [2, ['note-1']]);
    assert.deepEqual([...blobs.keys()].sort(), ['accounts/hosted.example.json', 'accounts/outreach/feedback.json', 'accounts/outreach/hosted.example.json']);
    assert.deepEqual(await store.listDomains(), ['hosted.example']);
    const read = await outreach.outreachReadback('hosted.example');
    assert.deepEqual([read.drafts.map((entry) => entry.id), read.feedback[0].used], [['ada-lovelace-v2', 'ada-lovelace-v1'], [{ domain: 'hosted.example', draft: 'ada-lovelace-v2' }]]);
  } finally {
    delete process.env.ACCOUNT_STORE;
    store.setBlobClient(null);
  }
});

test('a saved draft that cites a withheld finding is read by nobody, is kept as it was saved, and is read again once the handle is confirmed', async () => {
  const domain = 'provider.example';
  // A finding as an earlier run saved it: Grace's post on X, read as her own statement.
  const posted = {
    ...finding,
    id: 'grace-says-the-last-12-services-are-the-hard-ones',
    title: 'Grace says the last 12 services are the hard ones',
    summary: 'A post says 40 services are off Java 8 and the last 12 are the hard ones.',
    kind: 'Engineering work',
    date: '2026-11-20',
    sources: [
      {
        url: 'https://x.com/gracehopper/status/1900000000000000001',
        canonical: 'x.com/gracehopper/status/1900000000000000001',
        publisher: 'X',
        date: '2026-11-20',
        passage: 'We moved 40 services off Java 8 this quarter and the last 12 are the hard ones.',
        author: { name: 'Grace Hopper', key: 'grace-hopper' },
        relation: 'employee_statement',
        supports: 'Grace Hopper says the last twelve services are the hard ones.',
        readAt: at,
        checked: 'page',
      },
    ],
  };
  await researched(domain, { findings: [finding, posted], name: 'Provider Example' });
  // The handle the post is on, as the account holds it: on an independent public page, or on a provider's
  // profile alone.
  const held = (evidence) => store.updateAccount(domain, (account) => void (account.x = { handles: [{ handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence, verifiedAt: at, runId: account.run.id }], searches: [] }));
  const confirmed = { kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/gracehopper as their X account.', person: 'grace-hopper' };
  const candidate = { kind: 'profile', provider: 'Crustdata, through Deepline', person: 'grace-hopper', profileUrl: 'https://www.linkedin.com/in/grace-hopper' };
  const ids = async (nowMs) => (await outreach.outreachReadback(domain, nowMs)).drafts.map((entry) => entry.id);

  // While the handle stood, two versions were written for Ada. A version cites the findings its brief
  // held. The rep's words narrowed the first to the company's own page, so it cites that alone. The brief
  // of the second held both findings, the post among them as Grace's own words, so it cites the post too.
  await held(confirmed);
  const body = ['Ada, your engineering blog says every Java 8 service retires by June 30, and Grace posted that the last 12 are the hard ones.', 'Worth 20 minutes to see how Devin would take those on?'].join('\n\n');
  const note = 'Ada, Grace’s post on the last 12 Java 8 services stood out. Would value connecting.';
  // Neither makes a claim about Cognition beyond what Devin is, so both are written whatever Cognition’s
  // knowledge holds when this runs: an earlier test publishes an update that replaces the Itaú proof.
  const asked = standIn(PLAIN);
  // `narrowed` is the findings the rep's own words named, when they named some: the brief then holds those.
  const keep = (narrowed, prose) =>
    outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [WHAT], ...(narrowed ? { findings: narrowed } : {}) }, { knowledge, prose }).then((written) => {
      assert.equal(written.written, true, written.detail);
      return written;
    });
  assert.equal((await keep([JAVA], standIn(PLAIN, KEY).prose)).id, 'ada-lovelace-v1');
  const withPost = standIn({ email: 'Last 12 Java 8 services\n\n' + body, linkedin: note });
  assert.equal((await keep(undefined, withPost.prose)).id, 'ada-lovelace-v2');
  // The brief says whose words the post is, and that they are hers and not the company's.
  assert.ok(withPost.sent[0].brief.includes('   Source: X, one employee’s own words, which are theirs and not the company’s. Written by Grace Hopper, who is not the person you are writing to. Published 2026-11-20.'));
  assert.deepEqual([await ids(), (await outreach.outreachBrief(domain)).lastDraft.id, saved(domain).drafts.map((entry) => [...entry.findings].sort())], [['ada-lovelace-v2', 'ada-lovelace-v1'], 'ada-lovelace-v2', [[JAVA], [JAVA, posted.id].sort()]]);
  const before = saved(domain).drafts.find((entry) => entry.id === 'ada-lovelace-v2');

  // The handle is held on a provider's word alone, so the finding is withheld, and the version that cites
  // it with it, although it cites the company's own page too. A rep is read the other version, whole.
  await held(candidate);
  const read = await outreach.outreachReadback(domain);
  assert.deepEqual(read.drafts.map((entry) => [entry.id, entry.copy]), [['ada-lovelace-v1', { subject: SUBJECT, body: PLAIN_BODY, linkedin: PLAIN_NOTE }]]);
  assert.ok(!JSON.stringify(read).includes('hard ones'));
  // Age is not what withholds a draft. A year on, the finding the other version cites has long aged, and
  // that version is still read back and still the one a revision would start from.
  const yearOn = Date.UTC(2027, 10, 20);
  const brief = await outreach.outreachBrief(domain, undefined, yearOn);
  assert.deepEqual([await ids(yearOn), brief.findings.map((entry) => [entry.id, entry.timing.stands]), brief.lastDraft.id, brief.lastDraft.shown.body], [['ada-lovelace-v1'], [[JAVA, 'aged']], 'ada-lovelace-v1', PLAIN_BODY]);
  assert.ok(!JSON.stringify(brief).includes('hard ones'));
  // Feedback is about the version the rep could see.
  assert.equal((await outreach.recordFeedback(domain, { text: 'Open with the deadline, not the post.', scope: 'account', person: 'ada-lovelace' })).about, 'ada-lovelace-v1');
  // Nothing was deleted or rewritten, and the next version does not take the withheld one's number. Prose
  // is sent nothing of the withheld finding or of the version that cites it, also when it is asked to revise.
  assert.deepEqual(saved(domain).drafts.find((entry) => entry.id === 'ada-lovelace-v2'), before);
  const third = await outreach.writeDraft(domain, { person: 'ada-lovelace', capabilities: [WHAT], revise: true }, { knowledge, prose: asked.prose });
  assert.deepEqual([third.id, third.findings], ['ada-lovelace-v3', [JAVA]]);
  assert.ok(asked.sent[0].brief.includes('THE TEXT THE REP HAS NOW') && asked.sent[0].brief.includes(PLAIN_NOTE));
  for (const withheld of ['hard ones', 'Grace says', 'Grace’s post', 'Last 12']) assert.ok(!JSON.stringify(asked.sent.map((entry) => entry.body)).includes(withheld), withheld);
  assert.deepEqual([saved(domain).drafts.map((entry) => entry.id), await ids()], [['ada-lovelace-v1', 'ada-lovelace-v2', 'ada-lovelace-v3'], ['ada-lovelace-v3', 'ada-lovelace-v1']]);

  // The public check confirms the handle. The version is read again as it was saved: what Prose wrote, as its copy.
  await held(confirmed);
  const restored = await outreach.outreachReadback(domain);
  assert.deepEqual(restored.drafts.map((entry) => [entry.id, entry.processing.state]), [['ada-lovelace-v3', 'written'], ['ada-lovelace-v2', 'written'], ['ada-lovelace-v1', 'written']]);
  assert.deepEqual(restored.drafts[1].copy, { subject: 'Last 12 Java 8 services', body, linkedin: note });
});

test('a selected practitioner comparison keeps its dated signal, product angle and request across both drafting entries', async () => {
  const domain = 'comparison.example';
  const who = 'grace-hopper';
  const { recommendationKey } = await import('../lib/signals.ts');
  const today = Date.now();
  const dateAgo = (days) => new Date(today - days * 86_400_000).toISOString().slice(0, 10);
  const earlier = dateAgo(62);
  const history = {
    ...finding, id: 'benchmark', title: 'Grace described tuning a benchmark with Orbit', date: earlier, usefulDays: 7,
    sources: [{ ...finding.sources[0], date: earlier, passage: 'I used Orbit to tune the benchmark for our platform team.' }],
  };
  const recent = { ...finding, date: dateAgo(1), sources: [{ ...finding.sources[0], date: dateAgo(1) }] };
  await researched(domain, { findings: [recent, history] });
  const rec = { person: who, at, runId: 'run', findings: [history.id], message: 'Ask Grace to compare Devin Bots with Orbit on a benchmark change and measure time to merge.' };
  const key = recommendationKey(rec);
  assert.equal(key, JSON.stringify([who, rec.message, ['benchmark'], '', '']));
  assert.equal(recommendationKey({ ...rec, at: earlier, runId: 'later' }), key);
  await store.updateAccount(domain, (account) => {
    account.additionalOutreach = [rec];
    account.signals.tools = [{
      id: 'orbit--platform', name: 'Orbit', category: 'Workflow automation', team: 'Platform', adoption: 'reported',
      use: 'Benchmark tuning', sources: [{ ...history.sources[0], relation: 'vendor_claim' }], people: history.people, questions: [],
    }];
  });

  // Slack resolves a named option from the parent's account read, then delegates to the same brief as HTTP.
  const { version } = (await research.reviewAccount(domain)).additionalOutreach[0];
  assert.ok(version);
  const [legacy, selected, joined] = await Promise.all([
    outreach.claimDraftRequest(domain, who), outreach.claimDraftRequest(domain, who, today, key), outreach.claimDraftRequest(domain, who, today, key),
  ]);
  assert.notEqual(legacy.request.id, selected.request.id);
  assert.equal(joined.request.id, selected.request.id);
  assert.equal(selected.request.recommendationKey, key);
  assert.equal(selected.request.proseRequired, true);
  assert.ok(outreachRequest(domain, { person: who, recommendationVersion: version }).includes(version));
  const brief = await outreach.outreachBrief(domain, who, today, version);
  assert.deepEqual([brief.contact.key, brief.recommended.message, brief.findings[0].id, brief.findings[0].timing.stands], [who, rec.message, 'benchmark', 'aged']);
  assert.equal(brief.tools[0].sources[0].relation, 'vendor_claim');
  assert.equal(brief.asked.length, 1);
  assert.equal((await outreach.outreachBrief(domain, 'ada-lovelace', today, version)).ready, false);

  // The same write serves both entries. What Prose is sent is the selected recommendation and the finding
  // it cites, and no other finding of the account, however recent.
  const copy = {
    email: 'Benchmark changes\n\nGrace, you previously described tuning the benchmark with Orbit. Would you compare Devin Bots with Orbit on a change and measure time to merge?',
    linkedin: 'Grace, would you compare Devin Bots with Orbit on a benchmark change and measure time to merge?',
  };
  const writeCopy = (over = {}, texts = copy, asked = standIn(texts)) => outreach.writeDraft(domain, { person: who, recommendationVersion: version, capabilities: [WHAT], ...over }, { knowledge, nowMs: today, prose: asked.prose });
  await assert.rejects(writeCopy({ findings: [JAVA] }), /The selected recommendation cites benchmark, and its draft is written from those/);
  // Prose is handed the recommendation and the tool it asks to compare with. What it then writes is not
  // held to either: the text is saved as written, whatever it leaves out.
  const asked = standIn(copy);
  const written = await writeCopy({}, copy, asked);
  assert.deepEqual([written.written, written.findings], [true, ['benchmark']]);
  for (const held of [
    'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING',
    rec.message,
    '1. Grace described tuning a benchmark with Orbit',
    '   How it stands today: aged.',
    '   Passage: “I used Orbit to tune the benchmark for our platform team.”',
    // The tool is on record only by a vendor's word, and the brief says so.
    '- Orbit (Workflow automation). Team: Platform. How far the sources go: reported only by a vendor or the press. Benchmark tuning',
    '  Source: example.com, a vendor’s claim about the company, which is not the company’s word.',
  ])
    assert.ok(asked.sent[0].brief.includes(held), held);
  assert.ok(!/\n2\. /.test(asked.sent[0].brief) && !asked.sent[0].brief.includes('Platform is retiring its Java 8 services'));
  assert.equal(saved(domain).drafts.at(-1).recommendationKey, key);
  assert.deepEqual(saved(domain).requests.find((entry) => entry.id === legacy.request.id).drafts, []);
  assert.deepEqual(saved(domain).requests.find((entry) => entry.id === selected.request.id).drafts, [written.id]);
  assert.equal((await outreach.outreachBrief(domain, who, today, version)).lastDraft.id, written.id);
  // The version cites the finding the recommendation was recorded on, and no other: that is what ties it
  // to the recommendation. The finding has aged, and the answer says so for the rep.
  assert.deepEqual([written.processing, typeof written.timingNote, saved(domain).drafts.at(-1).findings, written.references.map((entry) => entry.finding)], ['written', 'string', ['benchmark'], ['benchmark']]);
  // Read back, the version has the copy a rep uses, which is what Prose wrote, and nothing says it was replaced.
  const readback = async () => (await outreach.outreachReadback(domain)).drafts.find((entry) => entry.id === written.id);
  const approved = { subject: written.email.subject, body: written.email.body, linkedin: written.linkedin };
  assert.deepEqual(written.copy, approved);
  const shown = await readback();
  assert.deepEqual([shown.processing.state, shown.copy, shown.replaced], ['written', approved, undefined]);

  await store.updateAccount(domain, (account) => { account.additionalOutreach[0].message = 'Ask about an entirely different workflow.'; });
  assert.equal((await outreach.outreachBrief(domain, who, today, version)).ready, false);
  await assert.rejects(writeCopy(), /changed or was withdrawn/);
  // The recommendation it was written for is no longer the account's. The version stays on record, and is
  // read back with no copy: a caller that shows `copy` shows nothing of it, and is told why. That Prose
  // wrote it does not make it something a rep uses for another recommendation.
  const stale = await readback();
  assert.deepEqual(['copy' in stale, stale.replaced, stale.processing.state, stale.findings], [false, 'It was written for a recommendation that has since changed or been withdrawn.', 'written', ['benchmark']]);
  const unsent = await outreach.latestDraft(domain, who);
  assert.deepEqual([unsent.ready, /^The latest draft to Grace Hopper is not sent\. It was written for a recommendation that has since changed or been withdrawn\./.test(unsent.note)], [false, true]);
  // Nothing was deleted or rewritten for that. Where the account holds that very recommendation again,
  // the same version reads as copy again, and once it has changed it does not.
  assert.equal(saved(domain).drafts.at(-1).email.body, approved.body);
  await store.updateAccount(domain, (account) => { account.additionalOutreach[0].message = rec.message; });
  const again = await readback();
  assert.deepEqual([again.copy, again.replaced], [approved, undefined]);
  await store.updateAccount(domain, (account) => { account.additionalOutreach[0].message = 'Ask about an entirely different workflow.'; });
  assert.deepEqual(['copy' in (await readback()), typeof (await readback()).replaced], [false, 'string']);
  const changed = (await research.reviewAccount(domain)).additionalOutreach[0];
  const nextKey = recommendationKey({ ...rec, message: changed.message });
  const next = await outreach.claimDraftRequest(domain, who, today, nextKey);
  assert.equal(next.joined, false);
  assert.equal((await outreach.outreachBrief(domain, who, today, changed.version)).lastDraft, undefined);
  await outreach.closeRequests(domain, [next.request.id], { outcome: 'failed', error: 'Test startup failure' });
  assert.deepEqual(saved(domain).requests.filter((entry) => entry.recommendationKey === nextKey).map((entry) => entry.status), ['failed']);
});

test('copy refers to what a person said and not to the day they said it: Prose is told so, what it writes is saved as written all the same, and a rep’s own edit is read only for a day the rep added', async () => {
  // Seen live: “on November 2 you posted … and in a separate post on November 2 …”. Two posts from one
  // day, each read back to its author with its date.
  const post = (id, date, passage) => ({ url: `https://x.com/gracehopper/status/${id}`, canonical: `x.com/gracehopper/status/${id}`, publisher: 'X', date, passage, author: { name: 'Grace Hopper', key: 'grace-hopper' }, relation: 'employee_statement', supports: 'Grace Hopper says so in her own words.', readAt: at, checked: 'page' });
  const harness = {
    ...finding,
    id: 'grace-built-a-harness-for-the-pilot',
    title: 'Grace built an internal harness for the agent pilot',
    summary: 'Two posts describe an internal harness for the agent pilot and what reviewing its output costs.',
    kind: 'Engineering work',
    date: '2026-11-02',
    sources: [post('1900000000000000002', '2026-11-02', 'We built an internal harness for the agent pilot.'), post('1900000000000000003', '2026-11-02', 'Reviewing what the agent writes still takes us longer than writing it.')],
  };
  const DEC = Date.UTC(2026, 11, 9);
  const days = (copy, findings = [harness], nowMs = DEC) => outreach.sourceDaysIn(copy, findings, nowMs);
  const one = (date, passage, over = {}) => [{ ...harness, ...over, sources: [post('1900000000000000009', date, passage)] }];

  // The day both posts were published, however often and however it is written.
  assert.deepEqual(days('Grace, on November 2 you posted about the harness, and in a separate post on November 2 you said review is slow.'), ['November 2']);
  assert.deepEqual(days('Your Nov. 2nd post, your 2 November post, the 2nd of Nov and 2026-11-02.'), ['Nov. 2nd', '2 November', '2nd of Nov', '2026-11-02']);
  // What a person would write holds no such day. Neither does the month alone, or some other number
  // beside the month’s name.
  assert.deepEqual(days('Grace, you wrote that you built an internal harness for the pilot, and that reviewing what the agent writes still takes longer than writing it.'), []);
  assert.deepEqual(days('Your post in November, 20 services in, the November 20 review, the November 2026 plan and the 12 November note.'), []);
  assert.deepEqual([days('The other 2 may follow.', one('2026-05-02', 'We built it.')), days('Your May 2 post.', one('2026-05-02', 'We built it.'))], [[], ['May 2']]);
  // A source dated only to a month or a year has no day to give.
  assert.deepEqual([days('Your November 2 post.', one('2026-11', 'We built it.')), days('Your November 2 post.', one('2026', 'We built it.'))], [[], []]);

  // A day the reader acts on is not the day a source was published, and stays: a deadline the page sets,
  // the deadline’s own day, a day the source’s passage itself names, and a day still ahead.
  assert.deepEqual(days('Ada, your March 2 post says every Java 8 service retires by June 30.', [finding]), ['March 2']);
  assert.deepEqual(days(BODY + '\n' + NOTE, [finding]), []);
  assert.deepEqual(days('The pilot closed to applications on November 2.', one('2026-11-02', 'Applications for the pilot close today.', { kind: 'Deadline', date: '2026-11-02' })), []);
  assert.deepEqual(days('The pilot closed to applications on November 2.', one('2026-11-02', 'Applications for the pilot close today.')), ['November 2']);
  assert.deepEqual(days('Grace, your cutover on November 2 went quietly.', one('2026-11-02', 'We cut the old queue over on November 2.')), []);
  const ahead = one('2026-12-20', 'The harness goes to every team.');
  assert.deepEqual([days('The harness goes to every team on December 20.', ahead), days('The harness went to every team on December 20.', ahead, Date.UTC(2027, 0, 5))], [[], ['December 20']]);

  // Prose is told to leave the day out, where every version is written, for the account page and for
  // Slack alike. What it then writes is not read for one.
  const domain = 'dated.example';
  await researched(domain, { findings: [harness], name: 'Dated Example' });
  const ask = 'Would it help to compare notes on how other platform teams hand that review to an agent?';
  const dated = {
    email: 'Your pilot harness\n\nGrace, on November 2 you posted that you built an internal harness for the agent pilot, and in a separate post on November 2 that reviewing what the agent writes still takes longer than writing it.\n\n' + ask,
    linkedin: 'Grace, your November 2 post on the pilot harness stood out. Would value connecting.',
  };
  const natural = {
    email: 'Your pilot harness\n\nGrace, you wrote that you built an internal harness for the agent pilot, and that reviewing what the agent writes still takes longer than writing it.\n\n' + ask,
    linkedin: 'Grace, your post on the pilot harness stood out. Would value connecting.',
  };
  const writeDated = async (texts, over = {}) => {
    const asked = standIn(texts);
    return { answer: await outreach.writeDraft(domain, { person: 'grace-hopper', capabilities: [WHAT], ...over }, { knowledge, nowMs: DEC, prose: asked.prose }), sent: asked.sent };
  };
  // Prose is told to leave the day out, in its instruction and in the brief, where a source's date is named for what it is.
  const kept = await writeDated(dated);
  assert.match(kept.sent[0].told, /Refer to what someone wrote by what it says, never by the day it was published\. Give a date only when the reader acts on it: a deadline, or a day still ahead\./);
  assert.ok(kept.sent[0].brief.includes('The day a source was published is for judging how fresh it is, and is never given in the message.'));
  // A text that gives the day all the same is saved as Prose wrote it, on one ask of each part. It is not
  // handed back, nothing is refused, and the version needs no reason on record for the day it gives.
  assert.deepEqual([kept.answer.written, kept.answer.id, kept.answer.processing, kept.answer.copy.linkedin, kept.sent.length], [true, 'grace-hopper-v1', 'written', dated.linkedin, 2]);
  assert.ok(kept.answer.copy.body.includes('on November 2 you posted') && !kept.sent.some((entry) => entry.brief.includes('YOUR LAST TEXT COULD NOT BE USED')));
  assert.deepEqual([kept.answer.sourceDates, saved(domain).drafts.at(-1).sourceDates], [undefined, undefined]);
  // The dates are still where a rep checks them: on the references the write answers with, and on every
  // source in the brief.
  assert.deepEqual(kept.answer.references, [{ finding: harness.id, title: harness.title, url: harness.sources[0].url, date: '2026-11-02' }]);
  const brief = await outreach.outreachBrief(domain, 'grace-hopper', DEC);
  assert.deepEqual([brief.findings[0].date, brief.findings[0].sources.map((source) => source.date)], ['2026-11-02', ['2026-11-02', '2026-11-02']]);
  assert.match(brief.dateGuide, /That date is a receipt, not copy/);
  assert.doesNotMatch(brief.dateGuide, /is not kept|sourceDates/);

  // A rep's own edit is still read for the day a cited source was published, and only for one the rep
  // added. A day in another wording than the copy they were shown gave is theirs, and is refused with
  // nothing saved. Changing another word of an email that already gave the day is not.
  const shownBody = dated.email.split('\n\n').slice(1).join('\n\n');
  const added = await outreach.saveRevision(domain, { draft: 'grace-hopper-v1' }, { subject: 'Your pilot harness', body: shownBody.replace('in a separate post on November 2', 'in a separate post from 2026-11-02') }, { nowMs: DEC });
  assert.deepEqual([added.ok, added.reason], [false, 'refused']);
  assert.match(added.why, /^The email gives the day a source was published \(“2026-11-02”\)\./);
  const reworded = await outreach.saveRevision(domain, { draft: 'grace-hopper-v1' }, { subject: 'Your pilot harness', body: shownBody.replace('compare notes', 'trade notes') }, { nowMs: DEC });
  assert.deepEqual([reworded.ok, reworded.draft], [true, 'grace-hopper-v2']);
  assert.ok(saved(domain).drafts.at(-1).email.body.includes('on November 2 you posted') && saved(domain).drafts.at(-1).email.body.includes('trade notes'));

  // Written as a person would, it is saved the same way.
  const plain = (await writeDated(natural)).answer;
  assert.deepEqual([plain.written, plain.id, plain.processing], [true, 'grace-hopper-v3', 'written']);
  // The write takes no reason for a date: there is nothing a reason would let through.
  assert.equal('sourceDates' in outreachTools.write_draft.inputSchema.shape, false);

  // The specialist, its guide and its tools are told the same, and the rep is still given the sources’ dates.
  const guide = readFileSync(join(agentDir, 'subagents', 'outreach', 'instructions.md'), 'utf8');
  assert.match(guide, /They are receipts, not copy/);
  assert.match(guide, /When the rep asks for a date, that is part of their `direction`, and it goes to Prose in their words/);
  assert.match(guide, /Sources: one line per finding with its address and date, as `references` gives them/);
  assert.doesNotMatch(guide, /with its date when it has one|sourceDates/);
  const messaging = skill('cognition-messaging');
  assert.match(messaging, /A date goes in the message itself only when the recipient acts on it/);
  assert.doesNotMatch(messaging, /with a source and date|evidence \+ date|on X, date\}/);
  assert.doesNotMatch(outreachTools.write_draft.description, /sourceDates|day a source was published/);
  assert.match(outreachTools.read_brief.description, /`dateGuide` says what the dates in it are for/);
});
