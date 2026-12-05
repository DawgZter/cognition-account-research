// Outreach drafts and feedback, against saved records. Nothing here reaches a provider: accounts are
// written straight to a temporary store, Cognition's knowledge is the real skill files, and Prose is a
// replaced request. These tests hold what drafting promises a rep: a draft is to a published person about
// a published finding, every figure in it is one a cited source states, a proof Cognition's pages have
// since changed or retired is refused, feedback is kept and reused and supplies no fact, Prose is asked
// about every version as it is saved, sees checked copy only and can change wording only, a version is
// read back as copy only once Prose has answered and the agent has reviewed what it returned, and none of
// it is part of research or sends anything.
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
const { BASELINE } = await import('../lib/knowledge.ts');
const { requestedDomain } = await import('../lib/model.ts');
const { splitSkill } = await import('../lib/persona-guide.ts');
const { DRAFTS_AFTER_RESEARCH, draftsDirection, OUTREACH_GUIDES, knowledgeFrom, outreachGuide, outreachRequest, outreachTools } = await import('../lib/outreach-tools.ts');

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

const PROOF = 'Itaú: 6x faster .NET→Java (59 services)';
const BODY = [
  'Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
  'Itaú used Devin to move 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
  'Worth 20 minutes to see whether the last libraries fit the same pattern?',
].join('\n\n');
const NOTE = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Itaú used Devin to move 59 .NET services to Java 6x faster. Would value connecting.';
const draft = (over = {}) => ({ person: 'ada-lovelace', email: { subject: 'Java 8 retirement by June 30', body: BODY }, linkedin: NOTE, findings: [JAVA], proof: { quote: PROOF }, ...over });
const save = (domain, over) => outreach.saveDraft(domain, draft(over), { knowledge });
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

  // An account with people and no finding: the brief says not to draft, and a draft is refused.
  await researched('quiet.example', { findings: [] });
  const quiet = await outreach.outreachBrief('quiet.example');
  assert.deepEqual([quiet.ready, quiet.findings.length, /Do not draft/.test(quiet.noEvidence)], [true, 0, true]);
  await assert.rejects(save('quiet.example', { findings: [] }), /rests on at least one published finding/);
  await assert.rejects(save('quiet.example'), /Not published findings/);
});

test('a draft is saved only when it is to a published person, cites a finding, and every figure is one a source states', async () => {
  const domain = 'example.com';
  // A lookup returned an address for Grace that is not at the account's domain.
  await store.updateAccount(domain, (account) => void (account.people['grace-hopper'].email = { status: 'found', value: 'grace.hopper@gmail.com' }));
  const before = (await store.readAccount(domain)).updatedAt;
  await assert.rejects(outreach.saveDraft('nowhere.example', draft(), { knowledge }), /No research is saved/);
  await assert.rejects(save(domain, { person: 'alan-turing' }), /is not a published person/);
  await assert.rejects(save(domain, { findings: [] }), /rests on at least one published finding/);
  await assert.rejects(save(domain, { findings: ['invented'] }), /Not published findings: invented/);
  // The format: a short subject, a short body, a note that fits a connection request, nothing left to fill in.
  await assert.rejects(save(domain, { email: { subject: 'Your Java 8 retirement by June 30', body: BODY } }), /The subject is 7 words and the limit is 6/);
  await assert.rejects(save(domain, { email: { subject: 'Java 8 retirement', body: BODY + '\n\n' + 'really '.repeat(120) } }), /The email body is \d+ words and the limit is 120/);
  await assert.rejects(save(domain, { linkedin: NOTE + ' really'.repeat(40) }), /The LinkedIn note is \d+ characters and the limit is 300/);
  await assert.rejects(save(domain, { linkedin: NOTE.replace('Ada', '{Name}') }), /still has a placeholder/);
  // A proof is Cognition's own words or it is not used.
  await assert.rejects(save(domain, { proof: { quote: 'Itaú moved 59 services nine times faster with Devin last year.' } }), /not in Cognition’s knowledge as quoted/);
  // A figure nothing cited states is refused, whether it is about Cognition or about the account.
  await assert.rejects(save(domain, { linkedin: NOTE.replace('Would value connecting.', 'Wayfair merged 40,000+ Devin PRs.') }), /in nothing it cites: 40000/);
  await assert.rejects(save(domain, { proof: undefined }), /in nothing it cites: 59/);
  await assert.rejects(save(domain, { linkedin: NOTE.replace('stood out', 'across 900 repositories stood out') }), /in nothing it cites: 900/);
  await assert.rejects(save(domain, { feedback: ['note-99'] }), /Not feedback that applies to this account: note-99/);
  assert.equal(existsSync(join(storeDir, 'outreach', domain + '.json')), false);

  const first = await save(domain);
  assert.deepEqual([first.saved, first.id, first.version], [true, 'ada-lovelace-v1', 1]);
  // Prose is asked about every version as it is saved. It is not set up here, so the version is saved,
  // says that Prose was not asked, and has no copy to show: a skipped version is not a reviewed one.
  assert.deepEqual([first.status, first.processing, first.parts, first.detail, first.copy, first.candidate, first.polish], ['unavailable', 'skipped', { email: 'skipped', linkedin: 'skipped' }, 'Prose is not set up: PROSE_API_KEY is not set.', undefined, undefined, undefined]);
  assert.match(first.note, /^Saved as version 1\. Nothing was sent\. Prose was not asked, so this version has not been processed and has no copy to show\./);
  // Addressed from the record, with the source a rep opens for each finding and the proof's own source.
  assert.deepEqual(first.to, { name: 'Ada Lovelace', title: 'VP Engineering', email: 'ada@example.com', linkedinUrl: 'https://www.linkedin.com/in/ada-lovelace' });
  assert.deepEqual(first.references, [{ finding: JAVA, title: finding.title, url: SOURCE, date: '2026-06-30' }]);
  assert.deepEqual([first.proof.quote, first.proof.source, /^\d{4}-\d\d-\d\d$/.test(first.proof.snapshot)], [PROOF, 'cognition-proof', true]);
  assert.deepEqual([first.email.body, first.linkedin, first.findings, first.feedback], [BODY, NOTE, [JAVA], []]);
  // It records the knowledge it was checked against, and says when Cognition's pages were not compared.
  assert.deepEqual([first.knowledge, /have not been checked on this server.* Tell the rep\.$/.test(first.knowledgeNote)], [{ snapshot: BASELINE.snapshot, freshness: 'never_checked' }, true]);
  // An address that is not at the account's own domain may be a personal one, and a draft does not carry it.
  const personal = await save(domain, { person: 'grace-hopper', linkedin: NOTE.replace('Ada, your', 'Grace, your'), email: { subject: 'Java 8 retirement by June 30', body: BODY.replace('Ada, your', 'Grace, your') } });
  assert.deepEqual([personal.id, personal.to], ['grace-hopper-v1', { name: 'Grace Hopper', title: 'Head of Platform' }]);
  assert.equal((await outreach.outreachBrief(domain, 'grace-hopper')).contact.email, undefined);
  assert.ok(!JSON.stringify(await outreach.outreachReadback(domain)).includes('gmail.com'));
  // A second save is a second version, and the first is kept.
  assert.equal((await save(domain)).id, 'ada-lovelace-v2');
  assert.deepEqual(saved(domain).drafts.map((entry) => entry.id), ['ada-lovelace-v1', 'grace-hopper-v1', 'ada-lovelace-v2']);
  assert.equal((await outreach.outreachBrief(domain)).lastDraft.id, 'ada-lovelace-v2');

  // Drafts are their own document. The account record is not written, and no new account appears.
  assert.equal((await store.readAccount(domain)).updatedAt, before);
  assert.deepEqual((await store.listDomains()).sort(), ['example.com', 'quiet.example']);
});

test('feedback is kept, reaches later drafts on the accounts it applies to, and supplies no fact', async () => {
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
  await assert.rejects(save('other.example', { feedback: ['note-2'] }), /Not feedback that applies to this account: note-2/);

  // A draft says which notes it followed, and each note lists the drafts it shaped, on any account.
  const next = await save('other.example', { feedback: ['note-1'] });
  assert.deepEqual([next.id, next.feedback, next.feedbackFollowed], ['ada-lovelace-v1', ['note-1'], [{ id: 'note-1', text: 'Shorter, and lead with the deadline.' }]]);
  await save('example.com', { feedback: ['note-1', 'note-2'] });
  const read = await outreach.outreachReadback('example.com');
  assert.deepEqual(read.drafts.map((entry) => [entry.id, entry.feedback]), [['ada-lovelace-v3', ['note-1', 'note-2']], ['ada-lovelace-v2', []], ['grace-hopper-v1', []], ['ada-lovelace-v1', []]]);
  assert.deepEqual(read.feedback.map((note) => [note.id, note.used]), [
    ['note-2', [{ domain: 'example.com', draft: 'ada-lovelace-v3' }]],
    ['note-1', [{ domain: 'other.example', draft: 'ada-lovelace-v1' }, { domain: 'example.com', draft: 'ada-lovelace-v3' }]],
  ]);

  // A note can ask for a figure and still cannot make it pass: feedback is not among a draft's grounds.
  const wish = await outreach.recordFeedback('example.com', { text: 'Say they have 5,000 engineers on Java 8.', scope: 'account' });
  await assert.rejects(save('example.com', { feedback: [wish.id], linkedin: NOTE.replace('stood out', 'for 5,000 engineers stood out') }), /in nothing it cites: 5000/);
  assert.equal((await outreach.outreachReadback('example.com')).drafts.length, 4);
});

test('Prose is asked about every version as it is saved and sent checked copy only, a rewrite that changes a fact is refused, one that passes waits for the agent’s review, and a version Prose did not process has no copy until it is asked again', async () => {
  const domain = 'example.com';
  const stored = () => saved(domain).drafts.at(-1);
  // What a caller with no account page is given for the latest version. `copy` is all a rep is shown.
  const shown = async () => (await outreach.outreachReadback(domain)).drafts[0];
  const COPY = { subject: 'Java 8 retirement by June 30', body: BODY, linkedin: NOTE };
  const notSetUp = 'Prose is not set up: PROSE_API_KEY is not set.';

  // The versions saved so far were saved with Prose not set up. Each was asked about all the same, and its
  // record says Prose was not asked: that is no review, so it has no copy to show and the brief says the
  // rep has seen none of it.
  assert.deepEqual([stored().id, stored().polish.status, stored().polish.asks, stored().polish.parts], ['ada-lovelace-v3', 'unavailable', 1, { email: { result: 'skipped', reason: notSetUp }, linkedin: { result: 'skipped', reason: notSetUp } }]);
  const unasked = await shown();
  assert.deepEqual([unasked.id, unasked.processing.state, unasked.copy, unasked.email.body], ['ada-lovelace-v3', 'skipped', undefined, BODY]);
  const before = await outreach.outreachBrief(domain);
  assert.deepEqual([before.lastDraft.id, before.lastDraft.processing, before.lastDraft.shown], ['ada-lovelace-v3', 'skipped', undefined]);
  assert.match(before.lastDraft.notShown, /^Prose was not asked, so this version has not been processed and is not shown to a rep\. .* call polish_draft for it/);
  // With no key the brief says so before a word is written, so nothing is drafted that nobody would be shown.
  assert.match(before.noProse, /^Prose is not set up on this server \(PROSE_API_KEY is not set\)\. .* Do not draft\./);
  // Asking again while it is not set up changes nothing but the count.
  const off = await outreach.polishDraft(domain, 'ada-lovelace');
  assert.deepEqual([off.status, off.processing, off.email.body, off.linkedin, off.detail, off.copy], ['unavailable', 'skipped', BODY, NOTE, notSetUp, undefined]);
  assert.deepEqual([stored().polish.status, stored().polish.asks, stored().email.body], ['unavailable', 2, BODY]);
  await assert.rejects(outreach.polishDraft(domain, 'alan-turing'), /No draft is saved for “alan-turing”/);

  // The key alone turns it on. Nothing else in the environment changes where the copy goes.
  const env = { PROSE_API_KEY: 'test-key', PROSE_API_URL: 'https://elsewhere.example/v1', PROSE_MODEL: 'other' };
  const sent = [];
  const answering = (rewrite) => async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push({ url: String(url), method: init.method, redirect: init.redirect, headers: init.headers, body });
    const reply = rewrite(body.messages[1].content, /email body/.test(body.messages[0].content) ? 'email' : 'linkedin');
    return typeof reply === 'number' ? new Response('no', { status: reply }) : Response.json({ choices: [{ message: { content: reply } }] });
  };
  const betterBody = [
    'Ada, I read on your engineering blog that every Java 8 service retires by June 30, and 214 libraries still have to move.',
    'Itaú used Devin to move 59 .NET services to Java 6x faster, with Cognition’s forward-deployed engineers owning the rollout.',
    'Is it worth 20 minutes to see whether the last libraries fit the same pattern?',
  ].join('\n\n');
  const betterNote = NOTE.replace('stood out', 'caught my eye').replace('Would value', 'I would value');
  // Once it is set up, asking again brings that same version through. A rewrite that passes the mechanical
  // check is a candidate, and nothing of the version is shown while it waits.
  const offered = await outreach.polishDraft(domain, 'ada-lovelace', { env, http: answering((_copy, kind) => (kind === 'email' ? `“${betterBody}”` : betterNote)) });
  assert.deepEqual([offered.status, offered.processing, offered.parts, offered.detail, offered.copy], ['candidate', 'waiting', { email: 'candidate', linkedin: 'candidate' }, undefined, undefined]);
  // `email` and `linkedin` in a tool's answer are always the draft as written, to compare against.
  assert.deepEqual([offered.email.subject, offered.email.body, offered.linkedin], ['Java 8 retirement by June 30', BODY, NOTE]);
  assert.deepEqual(offered.candidate, { email: betterBody, linkedin: betterNote });
  // It comes with the evidence the draft cites, to compare each statement against.
  assert.deepEqual([offered.evidence.findings.map((entry) => [entry.id, entry.passages]), offered.evidence.proof], [[[JAVA, [finding.sources[0].passage]]], PROOF]);
  assert.deepEqual([stored().polish.status, stored().polish.asks, stored().polish.candidate, stored().polish.email, stored().polish.linkedin], ['candidate', 3, { email: betterBody, linkedin: betterNote }, undefined, undefined]);
  // Read back while it waits, it has no copy, and the rewrite nobody has reviewed is not in the answer.
  const waiting = await shown();
  assert.deepEqual([waiting.processing.state, waiting.copy, waiting.polish.candidate], ['waiting', undefined, undefined]);
  assert.ok(!JSON.stringify(await outreach.outreachReadback(domain)).includes('caught my eye'));
  // A turn that finds a rewrite waiting is handed it again, with no second request to Prose.
  const again = await outreach.polishDraft(domain, 'ada-lovelace', { env, http: answering(() => 500) });
  assert.deepEqual([again.processing, again.candidate, stored().polish.asks, sent.length], ['waiting', { email: betterBody, linkedin: betterNote }, 3, 2]);
  // The agent's own review is what makes it the copy. The draft as written stays beside it.
  const compared = 'Same three statements and the same ask; June 30 still dates the retirement.';
  const polished = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'accept', reason: compared }, linkedin: { decision: 'accept', reason: compared } });
  assert.deepEqual([polished.status, polished.processing, polished.copy, polished.candidate], ['accepted', 'reviewed', { ...COPY, body: betterBody, linkedin: betterNote }, undefined]);
  assert.deepEqual([polished.email.body, polished.linkedin], [BODY, NOTE]);
  assert.deepEqual([stored().email.body, stored().linkedin, stored().polish.email, stored().polish.linkedin, stored().polish.provider, stored().polish.review.email], [BODY, NOTE, betterBody, betterNote, 'Prose', { decision: 'accept', reason: compared }]);
  // Now it is read back as copy, and the next brief is handed what the rep was shown beside what was written.
  const through = await shown();
  assert.deepEqual([through.processing.state, through.copy], ['reviewed', { ...COPY, body: betterBody, linkedin: betterNote }]);
  const after = (await outreach.outreachBrief(domain)).lastDraft;
  assert.deepEqual([after.processing, after.shown, after.notShown, after.email.body], ['reviewed', { ...COPY, body: betterBody, linkedin: betterNote }, undefined, BODY]);
  // A version that has come through is not asked about again: the review stands until a new version is saved.
  await assert.rejects(outreach.polishDraft(domain, 'ada-lovelace', { env, http: answering(() => 500) }), /has been through Prose and your review, and that review stands, so there is nothing to ask again/);
  assert.deepEqual([stored().polish.status, stored().polish.review.email.decision, sent.length], ['accepted', 'accept', 2]);

  // What left the server: two requests as Prose documents them, to its one address, with a redirect
  // refused, each a fixed line and one piece of saved copy.
  const request = { url: 'https://api.slashy.com/v1/chat/completions', method: 'POST', redirect: 'manual', headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' } };
  assert.deepEqual(sent.map(({ body, ...rest }) => rest), [request, request]);
  assert.deepEqual(sent.map(({ body }) => [Object.keys(body), body.model, body.messages.map((message) => message.role)]), [
    [['model', 'messages'], 'prose', ['system', 'user']],
    [['model', 'messages'], 'prose', ['system', 'user']],
  ]);
  assert.deepEqual(sent.map((request) => request.body.messages[1].content), [BODY, NOTE]);
  for (const request of sent) assert.match(request.body.messages[0].content, /^Rewrite this (email body|LinkedIn connection note) .* Return only the rewritten text\.$/);
  const wire = JSON.stringify(sent.map((request) => request.body));
  for (const kept of ['ada@example.com', 'linkedin.com/in', 'example.com', 'Example Systems', 'VP Engineering', 'The engineering blog gives', 'lead with the deadline', 'test-key', JAVA, PROOF]) assert.ok(!wire.includes(kept), kept);

  // Every save asks Prose itself, with the copy the server has just checked, and the version is written
  // with the answer. Nothing has to ask for it, and a draft the server refuses is never sent.
  const saving = (rewrite, over) => outreach.saveDraft(domain, draft(over), { knowledge, prose: { env, http: answering(rewrite) } });
  sent.length = 0;
  const auto = await saving((_copy, kind) => (kind === 'email' ? betterBody : betterNote));
  assert.deepEqual([auto.saved, auto.id, auto.status, auto.processing, auto.candidate, auto.copy, auto.email.body, auto.linkedin], [true, 'ada-lovelace-v4', 'candidate', 'waiting', { email: betterBody, linkedin: betterNote }, undefined, BODY, NOTE]);
  assert.deepEqual(auto.evidence.findings.map((entry) => entry.id), [JAVA]);
  assert.match(auto.note, /^Saved as version 4\. Nothing was sent\. Prose has rewritten it\. Each text in `candidate` is a candidate, not the copy, and nothing of this version is shown to the rep yet\./);
  assert.deepEqual(sent.map((request) => request.body.messages[1].content), [BODY, NOTE]);
  assert.deepEqual([stored().id, stored().polish.status, stored().polish.asks, (await shown()).id, (await shown()).copy], ['ada-lovelace-v4', 'candidate', 1, 'ada-lovelace-v4', undefined]);
  await assert.rejects(saving((_copy, kind) => (kind === 'email' ? betterBody : betterNote), { findings: ['invented'] }), /Not published findings: invented/);
  assert.equal(sent.length, 2);
  // Declined, the draft as written is the copy, and that is a review like any other.
  const kept = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'decline', reason: compared }, linkedin: { decision: 'decline', reason: compared } });
  assert.deepEqual([kept.status, kept.processing, kept.copy, (await shown()).copy], ['declined', 'reviewed', COPY, COPY]);

  // A rewrite that changes a figure, or brings in a name, even one that opens a sentence, is not kept.
  // Prose answered and nothing is left to review, so the draft as written is the copy.
  const changed = await saving((copy, kind) => (kind === 'email' ? copy.replace('6x faster', '9x faster') : copy.replace('Would value connecting.', 'Wayfair did the same. Would value connecting.')));
  assert.deepEqual([changed.status, changed.processing, changed.parts, changed.candidate, changed.copy], ['kept', 'kept', { email: 'refused', linkedin: 'refused' }, undefined, COPY]);
  assert.equal(changed.detail, 'The email body is kept as written, because in the rewrite it changed the numbers (dropped 6, added 9). The LinkedIn note is kept as written, because in the rewrite it added Wayfair.');
  assert.deepEqual([stored().polish.email, stored().polish.candidate, (await shown()).processing.state], [undefined, undefined, 'kept']);
  // There is nothing to ask again about a version Prose answered for.
  await assert.rejects(outreach.polishDraft(domain, 'ada-lovelace', { env, http: answering(() => 500) }), /has been through Prose for every part, so there is nothing to ask again/);
  // So is one that drops the contact, a link, or most of what was said, turns a statement around, or runs over length.
  assert.equal(outreach.keepsFacts(BODY, BODY.replace('Ada, your', 'Your'), ['Ada']), 'it dropped Ada');
  assert.equal(outreach.keepsFacts('We can help with the Java work.', 'We cannot help with the Java work.'), 'it turned a statement around');
  assert.equal(outreach.keepsFacts('See https://devin.ai/customers/itau for the Java story.', 'See https://devin.ai/customers for the Java story.'), 'it changed a link');
  assert.equal(outreach.keepsFacts(BODY, 'Ada, Java and Devin come up a lot in June. We should talk about something completely different sometime, perhaps over coffee: 8, 30, 214, 59, 6, 20.'), 'it says something else');
  assert.equal(outreach.keepsFacts(BODY, '  '), 'it came back empty');
  assert.equal(outreach.keepsFacts(BODY, betterBody, ['Ada', 'Example Systems']), null);
  const long = await saving((copy, kind) => (kind === 'linkedin' ? copy.replace('stood out', 'stood out' + ' and your post stood out'.repeat(7)) : copy));
  assert.deepEqual([long.status, long.parts, /The LinkedIn note is kept as written, because in the rewrite the LinkedIn note is \d+ characters and the limit is 300\./.test(long.detail)], ['kept', { email: 'unchanged', linkedin: 'refused' }, true]);

  // A provider that fails, redirects, answers without a rewrite or cannot be reached leaves a version
  // that is saved as written and says Prose did not answer. That is not a review either: no copy.
  for (const [http, reason] of [
    [answering(() => 500), 'Prose answered 500.'],
    [async () => new Response(null, { status: 307, headers: { location: 'https://elsewhere.example/v1/chat/completions' } }), 'Prose answered with a redirect, and a redirect is not followed.'],
    [async () => Response.json({ output: 'text' }), 'Prose answered without a rewrite.'],
    [async () => { throw new Error('socket hang up'); }, 'Prose could not be reached.'],
  ]) {
    const down = await outreach.saveDraft(domain, draft(), { knowledge, prose: { env, http } });
    assert.deepEqual([down.saved, down.status, down.processing, down.parts, down.email.body, down.linkedin, down.detail, down.copy], [true, 'unavailable', 'failed', { email: 'failed', linkedin: 'failed' }, BODY, NOTE, reason, undefined]);
    assert.match(down.note, /Prose did not answer, so this version has not been processed and has no copy to show\. Call polish_draft once to ask Prose again\./);
  }
  assert.deepEqual([stored().email.body, stored().linkedin, stored().polish.status], [BODY, NOTE, 'unavailable']);
  const down = await shown();
  assert.deepEqual([down.processing, down.copy], [{ state: 'failed', note: 'Prose was asked and did not answer, so this version has not been processed and is not shown to a rep. Prose could not be reached.' }, undefined]);
  const stuck = (await outreach.outreachBrief(domain)).lastDraft;
  assert.deepEqual([stuck.processing, stuck.shown, /call polish_draft for it/.test(stuck.notShown)], ['failed', undefined, true]);

  // One part answered and the other did not. The rewrite is reviewed, and there is still no copy, because
  // the note has not been processed: a version is shown whole or not at all.
  const half = await saving((_copy, kind) => (kind === 'email' ? betterBody : 503));
  assert.deepEqual([half.status, half.processing, half.parts, half.candidate, half.detail, half.copy], ['candidate', 'waiting', { email: 'candidate', linkedin: 'failed' }, { email: betterBody }, 'Prose answered 503.', undefined]);
  assert.match(half.note, /`parts` names a part Prose has not processed\. After the review, call polish_draft for it\.$/);
  const partly = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'accept', reason: compared } });
  assert.deepEqual([partly.status, partly.processing, partly.parts, partly.copy, (await shown()).copy], ['unavailable', 'failed', { email: 'candidate', linkedin: 'failed' }, undefined, undefined]);
  // Asked again, Prose is sent the note alone, and the review of the body stands.
  sent.length = 0;
  const rest = await outreach.polishDraft(domain, 'ada-lovelace', { env, http: answering(() => betterNote) });
  assert.deepEqual(sent.map((request) => request.body.messages[1].content), [NOTE]);
  assert.deepEqual([rest.status, rest.processing, rest.parts, rest.candidate, rest.detail, rest.copy], ['candidate', 'waiting', { email: 'candidate', linkedin: 'candidate' }, { linkedin: betterNote }, undefined, undefined]);
  assert.deepEqual([stored().polish.asks, stored().polish.email, stored().polish.review.email.decision], [2, betterBody, 'accept']);
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'decline', reason: compared }, linkedin: { decision: 'accept', reason: compared } }), /The email body has no rewrite waiting/);
  const whole = await outreach.reviewPolish(domain, 'ada-lovelace', { linkedin: { decision: 'accept', reason: compared } });
  assert.deepEqual([whole.status, whole.processing, whole.copy], ['accepted', 'reviewed', { ...COPY, body: betterBody, linkedin: betterNote }]);
  assert.deepEqual([stored().polish.review.email.decision, stored().polish.review.linkedin.decision, (await shown()).copy], ['accept', 'accept', { ...COPY, body: betterBody, linkedin: betterNote }]);

  // Prose is asked about one version only so many times. After that the way on is a new version.
  const unreachable = async () => {
    throw new Error('socket hang up');
  };
  await outreach.saveDraft(domain, draft(), { knowledge, prose: { env, http: unreachable } });
  for (let ask = 2; ask <= 5; ask++) assert.equal((await outreach.polishDraft(domain, 'ada-lovelace', { env, http: unreachable })).processing, 'failed', 'ask ' + ask);
  await assert.rejects(outreach.polishDraft(domain, 'ada-lovelace', { env, http: unreachable }), /Prose has been asked about this version 5 times and has not processed it\. Do not ask again for it\./);
  assert.deepEqual([stored().polish.asks, (await shown()).copy], [5, undefined]);
});

test('a rewrite that keeps every word and moves the meaning stays a candidate until the agent declines or corrects it', async () => {
  // Seen live: Prose kept “Atlas”, “12” and “Monday” and moved Monday from the agenda onto the migration.
  const ASK = 'With regard to the Atlas migration, are the 12 services on the agenda for Monday?';
  const DRIFT = 'Are the 12 services part of the Atlas migration on Monday?';
  // The mechanical check cannot see it: the same names, the same figure, the same day, mostly the same words.
  assert.equal(outreach.keepsFacts(ASK, DRIFT), null);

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
  const body = 'Ada, your engineering blog says the Atlas migration covers 12 services.\n\n' + ASK;
  const note = 'Ada, your post on the Atlas migration covering 12 services stood out. Would value connecting.';
  await save(domain, { email: { subject: 'Atlas migration and Monday planning', body }, linkedin: note, findings: [atlas.id], proof: undefined });
  const stored = () => saved(domain).drafts.at(-1);
  const shown = async () => (await outreach.outreachReadback(domain)).drafts[0].copy;

  // The rep asked for polish. Prose rewords the ask, and leaves the note as it was.
  let asked = 0;
  const env = { PROSE_API_KEY: 'test-key' };
  const http = async (_url, init) => {
    asked++;
    return Response.json({ choices: [{ message: { content: JSON.parse(init.body).messages[1].content.replace(ASK, DRIFT) } }] });
  };
  const drifted = body.replace(ASK, DRIFT);
  const offered = await outreach.polishDraft(domain, 'ada-lovelace', { env, http });
  // It is offered beside the draft, with the source that says what Monday is. Nothing of the version is
  // shown while it waits: neither the rewrite nor, yet, the draft it was made from.
  assert.deepEqual([offered.status, offered.processing, offered.parts, offered.candidate, offered.email.body, offered.linkedin, offered.copy], ['candidate', 'waiting', { email: 'candidate', linkedin: 'unchanged' }, { email: drifted }, body, note, undefined]);
  assert.deepEqual(offered.evidence.findings[0].passages, ['The Atlas migration covers 12 services. We review progress at Monday planning.']);
  assert.match(offered.note, /a candidate, not the copy/);
  assert.deepEqual([stored().polish.status, stored().polish.email, await shown()], ['candidate', undefined, undefined]);
  assert.ok(!JSON.stringify(await outreach.outreachReadback(domain)).includes('migration on Monday'));

  // Nothing settles it by default: every part with a candidate needs a decision and what was compared.
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', {}), /The email body has a rewrite waiting\. Accept it, refine it or decline it\./);
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'accept', reason: 'fine' } }), /Say what you compared, or what the rewrite changed/);
  const moved = 'Monday moved from the agenda onto the migration, which no source says.';
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'decline', reason: moved }, linkedin: { decision: 'accept', reason: moved } }), /The LinkedIn note has no rewrite waiting/);
  assert.deepEqual([stored().polish.status, await shown()], ['candidate', undefined]);

  // Declined: the draft as written is the copy, and the rewrite is kept only as a record of what was refused.
  const declined = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'decline', reason: moved } });
  assert.deepEqual([declined.status, declined.processing, declined.copy, declined.email.body, declined.linkedin], ['declined', 'reviewed', { subject: 'Atlas migration and Monday planning', body, linkedin: note }, body, note]);
  assert.match(declined.note, /The draft stands as you wrote it, and `copy` is what to show the rep/);
  assert.deepEqual([stored().polish.status, stored().polish.email, stored().polish.candidate, stored().polish.review.email, (await shown()).body], ['declined', undefined, { email: drifted }, { decision: 'decline', reason: moved }, body]);
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'accept', reason: moved } }), /No rewrite is waiting for “ada-lovelace”/);
  // The decline is a review, and asking Prose again does not replace it.
  await assert.rejects(outreach.polishDraft(domain, 'ada-lovelace', { env, http }), /has been through Prose and your review, and that review stands/);
  assert.equal(stored().polish.status, 'declined');

  // Or corrected, on a new version, which Prose is asked about as it is saved: the agent puts Monday back
  // where the draft had it. A correction is held to the draft too.
  const second = await outreach.saveDraft(domain, { person: 'ada-lovelace', email: { subject: 'Atlas migration and Monday planning', body }, linkedin: note, findings: [atlas.id] }, { knowledge, prose: { env, http } });
  assert.deepEqual([second.id, second.processing, second.candidate, second.copy], ['ada-lovelace-v2', 'waiting', { email: drifted }, undefined]);
  assert.deepEqual([stored().polish.status, await shown()], ['candidate', undefined]);
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'refine', reason: moved } }), /To refine, give the corrected text/);
  await assert.rejects(
    outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'refine', text: body.replace('the 12 services on the agenda', 'the 14 services on the agenda'), reason: moved } }),
    /The corrected email body is not kept, because it changed the numbers \(added 14\)/,
  );
  assert.deepEqual([stored().polish.status, await shown()], ['candidate', undefined]);
  const corrected = body.replace(ASK, 'On the Atlas migration: are the 12 services on the agenda for Monday?');
  const refined = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'refine', text: corrected, reason: 'Kept the shorter opening and put Monday back on the agenda.' } });
  assert.deepEqual([refined.status, refined.processing, refined.copy, refined.email.body], ['accepted', 'reviewed', { subject: 'Atlas migration and Monday planning', body: corrected, linkedin: note }, body]);
  assert.deepEqual([stored().email.body, stored().polish.email, stored().polish.candidate, stored().polish.review.email.decision, await shown()], [body, corrected, { email: drifted }, 'refine', { subject: 'Atlas migration and Monday planning', body: corrected, linkedin: note }]);
  // The drifted sentence is in no copy a rep is shown, and Prose was asked once for each part of each version.
  assert.ok(!JSON.stringify((await outreach.outreachReadback(domain)).drafts.map((entry) => entry.copy)).includes('migration on Monday'));
  assert.equal(asked, 4);
});

test('a rewrite may change the greeting, and the recipient, names, figures and deadline are held as before, with the agent’s review still deciding', async () => {
  // Seen live: a draft opened “Hi Andrew,”, Prose returned “Hey Andrew,”, and both parts were refused with
  // “it added Hey”, so the rewording behind the greeting never reached the review.
  const body = [
    'Hi Ada,',
    'Your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.',
    'With Devin, Itaú moved 59 .NET services to Java 6x faster. Cognition pairs Devin with forward-deployed engineers who own the rollout.',
    'Worth 20 minutes to see whether the last libraries fit the same pattern?',
  ].join('\n\n');
  const note = 'Hi Ada, your post on retiring every Java 8 service by June 30 stood out. With Devin, Itaú moved 59 .NET services to Java 6x faster. Would value connecting.';
  const hey = (text) => text.replace('Hi Ada,', 'Hey Ada,');
  const protect = ['Ada', 'Greeting Example'];
  const check = (rewrite) => outreach.keepsFacts(body, rewrite, protect);

  // The greeting alone is a change of wording.
  for (const greeting of ['Hey', 'Hello', 'Dear']) assert.equal(check(body.replace('Hi Ada,', greeting + ' Ada,')), null, greeting);
  assert.equal(outreach.keepsFacts(note, hey(note), protect), null);
  // Behind a changed greeting every fact is held as it was: who it is to, the customer, the tool, the
  // figure, the deadline, and no new name.
  assert.equal(check(hey(body).replace('Hey Ada,', 'Hey Grace,')), 'it dropped Ada');
  assert.equal(check(hey(body).replace('Itaú', 'Wayfair')), 'it dropped Itaú');
  assert.equal(check(hey(body).replaceAll('Devin', 'an agent')), 'it dropped Devin');
  assert.equal(check(hey(body).replace('6x faster', '9x faster')), 'it changed the numbers (dropped 6, added 9)');
  assert.equal(check(hey(body).replace('June 30', 'June 15')), 'it changed the numbers (dropped 30, added 15)');
  assert.equal(check(hey(body).replace('June 30', 'July 30')), 'it dropped June');
  assert.equal(check(hey(body).replace('Worth 20 minutes', 'Wayfair did the same. Worth 20 minutes')), 'it added Wayfair');
  // Only the first word of the copy is read as a greeting. The same word anywhere else, or any other
  // new word in its place, is still read as a name.
  assert.equal(check(body.replace('Worth 20 minutes', 'Hey did the same. Worth 20 minutes')), 'it added Hey');
  assert.equal(check('Wayfair here. ' + body), 'it added Wayfair');

  const domain = 'greeting.example';
  await researched(domain, { name: 'Greeting Example' });
  await save(domain, { email: { subject: 'Java 8 retirement by June 30', body }, linkedin: note });
  const stored = () => saved(domain).drafts.at(-1);
  const shown = async () => (await outreach.outreachReadback(domain)).drafts[0].copy;
  let asked = 0;
  const http = async (_url, init) => {
    asked++;
    const copy = JSON.parse(init.body).messages[1].content;
    return Response.json({ choices: [{ message: { content: hey(copy).replace('Worth 20 minutes', 'Is it worth 20 minutes').replace('Would value', 'I would value') } }] });
  };
  const [heyBody, heyNote] = [hey(body).replace('Worth 20 minutes', 'Is it worth 20 minutes'), hey(note).replace('Would value', 'I would value')];

  // Both rewrites pass the mechanical check, so nothing is “kept as written”, and both wait as candidates
  // beside the evidence. Nothing of the version is shown until they are reviewed.
  const offered = await outreach.polishDraft(domain, 'ada-lovelace', { env: { PROSE_API_KEY: 'test-key' }, http });
  assert.deepEqual([offered.status, offered.detail, offered.email.body, offered.linkedin, offered.copy], ['candidate', undefined, body, note, undefined]);
  assert.deepEqual(offered.candidate, { email: heyBody, linkedin: heyNote });
  assert.deepEqual([offered.evidence.findings.map((entry) => [entry.id, entry.passages]), offered.evidence.proof], [[[JAVA, [finding.sources[0].passage]]], PROOF]);
  assert.deepEqual([stored().polish.status, stored().polish.email, stored().polish.linkedin, await shown()], ['candidate', undefined, undefined, undefined]);
  assert.equal(asked, 2);

  // The review is still what adopts it: no decision, no copy.
  await assert.rejects(outreach.reviewPolish(domain, 'ada-lovelace', {}), /The email body has a rewrite waiting\. Accept it, refine it or decline it\./);
  assert.deepEqual([stored().polish.status, await shown()], ['candidate', undefined]);
  const compared = 'Only the greeting and the ask are reworded; Itaú, Devin, 59, 6x and June 30 stand as cited.';
  const settled = await outreach.reviewPolish(domain, 'ada-lovelace', { email: { decision: 'accept', reason: compared }, linkedin: { decision: 'accept', reason: compared } });
  assert.deepEqual([settled.status, settled.copy.body, settled.copy.linkedin, settled.email.body, settled.linkedin], ['accepted', heyBody, heyNote, body, note]);
  assert.deepEqual([stored().email.body, stored().linkedin, stored().polish.review.email, await shown()], [body, note, { decision: 'accept', reason: compared }, { subject: 'Java 8 retirement by June 30', body: heyBody, linkedin: heyNote }]);
});

test('Prose is on with its key alone, at one fixed address and model, and copy that is not a message is never sent', async () => {
  assert.deepEqual(prose.proseStatus({}), { ready: false, via: 'PROSE_API_KEY is not set' });
  assert.deepEqual(prose.proseStatus({ PROSE_API_KEY: 'k' }), { ready: true, via: 'PROSE_API_KEY' });
  assert.deepEqual([prose.PROSE_URL, prose.PROSE_MODEL], ['https://api.slashy.com/v1/chat/completions', 'prose']);
  // No setting moves the address or the model, and the adapter reads nothing of the account: it imports nothing.
  const source = readFileSync(join(libDir, 'prose.ts'), 'utf8');
  assert.doesNotMatch(source, /env\.PROSE_(?!API_KEY\b)/);
  assert.doesNotMatch(source, /^import /m);
  assert.match(source, /redirect: 'manual'/);
  // The request is the model, a fixed line and the copy.
  assert.deepEqual(prose.proseRequest('Copy.', 'linkedin'), { model: 'prose', messages: [{ role: 'system', content: prose.proseRequest('Other.', 'linkedin').messages[0].content }, { role: 'user', content: 'Copy.' }] });
  assert.equal(prose.proseText({ choices: [{ message: { content: ' “Hello there.” ' } }] }), 'Hello there.');
  for (const body of [null, {}, { choices: [] }, { choices: [{ message: { content: '  ' } }] }, { choices: [{ message: { content: 42 } }] }]) assert.equal(prose.proseText(body), undefined);

  // A message to a prospect holds no address, number to call, key or working notes. Copy that does stays here.
  assert.equal(prose.unsendable(BODY) ?? prose.unsendable(NOTE), null);
  const held = [
    ['Write to me at rep.name@cognition.ai if useful.', 'the copy holds an email address'],
    ['Call me on +1 (415) 555-0100 any time.', 'the copy holds a phone number'],
    ['Use sk-abcdefghijklmnop1234 to try it.', 'the copy holds what looks like a key'],
    ['Note: lead with the deadline.\nAda, your post stood out.', 'the copy holds working notes'],
    ['Ada, {first line here}', 'the copy holds working notes'],
    ['word '.repeat(500), 'the copy is longer than a message'],
    ['   ', 'there is no copy'],
  ];
  let calls = 0;
  const http = async () => (calls++, Response.json({ choices: [{ message: { content: 'Anything.' } }] }));
  for (const [copy, reason] of held) {
    assert.equal(prose.unsendable(copy), reason, copy.slice(0, 40));
    assert.deepEqual(await prose.proseRewrite(copy, 'email', { env: { PROSE_API_KEY: 'k' }, http }), { ok: false, cause: 'not_sent', reason: `Not sent to Prose: ${reason}.` });
  }
  // A date and a count are not a phone number.
  assert.equal(prose.unsendable('We retire every Java 8 service by 2026-06-30, with 214 libraries left.'), null);
  assert.equal(calls, 0);

  // Every way Prose gives no rewrite says which way it was, so the caller never takes a draft Prose did
  // not process for one it did: not set up, not sent, or asked and unanswered.
  assert.deepEqual(await prose.proseRewrite(BODY, 'email', { env: {}, http }), { ok: false, cause: 'not_set_up', reason: 'Prose is not set up: PROSE_API_KEY is not set.' });
  assert.deepEqual(await prose.proseRewrite(BODY, 'email', { env: { PROSE_API_KEY: 'k' }, http: async () => new Response('no', { status: 502 }) }), { ok: false, cause: 'no_answer', reason: 'Prose answered 502.' });
  assert.deepEqual(await prose.proseRewrite(BODY, 'email', { env: { PROSE_API_KEY: 'k' }, http: async () => Response.json({ choices: [] }) }), { ok: false, cause: 'no_answer', reason: 'Prose answered without a rewrite.' });
  assert.equal(calls, 0);
});

test('where a version stands is read from its record: failed, skipped and waiting are never a review, and a version saved before Prose processed every draft is held to the same rule', async () => {
  const stands = (polish) => {
    const read = outreach.processingOf({ polish });
    return [read.state, read.ready];
  };
  const base = { provider: 'Prose', at };
  const parts = (email, linkedin) => ({ ...(email ? { email: { result: email } } : {}), ...(linkedin ? { linkedin: { result: linkedin } } : {}) });
  const reviewed = { at, email: { decision: 'accept', reason: 'Same statements, same ask.' } };
  // Every version saved now has an answer on record for each part. Only when Prose answered for both, and
  // every rewrite it returned was reviewed, is there copy.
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
  // The records from when polishing was optional have no `parts`. They are under the rule like any other,
  // and none is ready for having been readable then: one with no record of Prose at all, or with a status
  // alone, has not been processed, and a rewrite nobody reviewed waits.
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

  // An account whose drafts were saved before the rule, as the document holds them.
  const domain = 'earlier.example';
  await researched(domain, { name: 'Earlier Example' });
  const settledBody = BODY.replace('Worth 20 minutes', 'Is it worth 20 minutes');
  const old = (key, name, over = {}) => ({ id: key + '-v1', person: key, version: 1, at, to: { name, title: 'Engineering' }, email: { subject: 'Java 8 retirement by June 30', body: BODY }, linkedin: NOTE, findings: [JAVA], feedback: [], ...over });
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
  const brief = (await outreach.outreachBrief(domain, 'grace-hopper')).lastDraft;
  assert.deepEqual([brief.id, brief.processing, brief.shown], ['grace-hopper-v2', 'earlier', undefined]);
  assert.match(brief.notShown, /^It was saved before Prose processed every draft, and its record does not show that Prose and the review ran for every part, so this version has not been processed and is not shown to a rep\. .* call polish_draft for it/);
  // What a rep may send is what a rep may be shown: not the version Prose never processed, though a rep
  // could read it before.
  const [toGrace, toAda] = [await outreach.latestDraft(domain, 'grace-hopper'), await outreach.latestDraft(domain, 'ada-lovelace')];
  assert.deepEqual([toGrace.ready, toGrace.copy, toGrace.draft, toAda.ready, toAda.copy.body], [false, undefined, undefined, true, settledBody]);
  assert.match(toGrace.note, /^The latest draft to Grace Hopper has not been through Prose and its review, so it has no copy to send\. It was saved before Prose processed every draft/);
  assert.equal(readFileSync(file, 'utf8'), document);

  // Asked about now, a review made then is not replaced. A version Prose gives nothing for is left exactly
  // as it was saved, and is as unprocessed as it was: it still has no copy.
  const env = { PROSE_API_KEY: 'test-key' };
  await assert.rejects(outreach.polishDraft(domain, 'ada-lovelace', { env, http: async () => new Response('no', { status: 500 }) }), /has been through Prose and your review, and that review stands/);
  const nothing = await outreach.polishDraft(domain, 'grace-hopper', { env, http: async () => new Response('no', { status: 500 }) });
  assert.deepEqual([nothing.id, nothing.processing, nothing.copy, nothing.detail], ['grace-hopper-v2', 'earlier', undefined, 'Prose answered 500.']);
  assert.match(nothing.note, /^Prose did not process it this time, so the version stands as it was: saved before Prose processed every draft, and with no copy to show\./);
  assert.equal(readFileSync(file, 'utf8'), document);
  // Once Prose answers, the version has come through like any other: here it returned the same words, so
  // the draft as written is the copy, and only now can it be shown or sent.
  const echo = async (_url, init) => Response.json({ choices: [{ message: { content: JSON.parse(init.body).messages[1].content } }] });
  const through = await outreach.polishDraft(domain, 'grace-hopper', { env, http: echo });
  assert.deepEqual([through.status, through.processing, through.parts, through.copy.body], ['kept', 'kept', { email: 'unchanged', linkedin: 'unchanged' }, BODY]);
  const kept = JSON.parse(readFileSync(file, 'utf8')).drafts.find((entry) => entry.id === 'grace-hopper-v2');
  assert.deepEqual([kept.polish.asks, kept.polish.candidate, kept.email.body, (await outreach.latestDraft(domain, 'grace-hopper')).ready], [1, undefined, BODY, true]);

  // And a version saved now for which Prose did not answer is not sent either, whatever came before it.
  await outreach.saveDraft(domain, draft({ person: 'grace-hopper', email: { subject: 'Java 8 retirement by June 30', body: BODY.replace('Ada, your', 'Grace, your') }, linkedin: NOTE.replace('Ada, your', 'Grace, your') }), { knowledge, prose: { env, http: async () => new Response('no', { status: 500 }) } });
  const held = await outreach.latestDraft(domain, 'grace-hopper');
  assert.deepEqual([held.ready, held.copy, held.draft], [false, undefined, undefined]);
  assert.match(held.note, /^The latest draft to Grace Hopper has not been through Prose and its review, so it has no copy to send\. Prose was asked and did not answer/);
});

test('a proof Cognition’s own pages have changed or retired is refused, and the update is what a new draft quotes', async () => {
  const domain = 'example.com';
  const JULES = 'Google Jules shutdown | 2026-12-31; displacement angle, use gently';
  // Both are in the skills as written, so until an update says otherwise either can be quoted.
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

  // The brief carries them, so the specialist decides what to say from the current knowledge.
  const brief = await outreach.outreachBrief(domain);
  assert.deepEqual([brief.knowledge.freshness, brief.knowledge.checkedAt, brief.knowledge.updates.map((entry) => [entry.id, entry.change, entry.amends])], ['current', today, [['itau-7x', 'changed', 'cognition-proof'], ['jules-angle', 'retired', 'cognition-messaging']]]);
  assert.deepEqual(brief.knowledge.updates[0].sources, [{ url: 'https://devin.ai/customers/itau', date: today.slice(0, 10), passage: NEWER }]);

  // The draft that was fine yesterday is refused today, and told what replaced its proof.
  await assert.rejects(save(domain), /Cognition’s own pages have changed this since the skill was written: “Itaú now reports 7x faster \.NET to Java migration”.* across 64 services\. Use the update instead/);
  await assert.rejects(save(domain, { proof: { quote: JULES } }), /“Google Jules displacement angle withdrawn”.* It is retired, so leave the claim out\.$/);
  // A retired update offers nothing to quote in its place.
  await assert.rejects(save(domain, { proof: { quote: 'We are no longer offering a migration path from Jules.' } }), /not in Cognition’s knowledge as quoted/);
  // Another customer's proof with the same multiple is a different fact and still stands.
  assert.equal(outreach.supersededBy('DeNA: 6x Perl→Go', brief.knowledge.updates.map((entry) => ({ ...entry, topic: 'use_case' }))), undefined);

  // Quoting the update's own passage is the current fact: saved with the page and the date it came from.
  const swap = (text) => text.replace('59 .NET services to Java 6x faster', '64 .NET services to Java 7x faster');
  const fresh = await save(domain, { email: { subject: 'Java 8 retirement by June 30', body: swap(BODY) }, linkedin: swap(NOTE), proof: { quote: NEWER } });
  assert.deepEqual(fresh.proof, { quote: NEWER, source: 'https://devin.ai/customers/itau', snapshot: today.slice(0, 10) });
  assert.deepEqual([fresh.knowledge, fresh.knowledgeNote], [{ snapshot: BASELINE.snapshot, freshness: 'current', checkedAt: today }, undefined]);
  // The old figures are no longer grounds for anything: the update's passage does not state them.
  await assert.rejects(save(domain, { proof: { quote: NEWER } }), /in nothing it cites: 59/);
});

test('drafting is its own specialist, asked for by name, and no part of research', () => {
  const entries = (...path) => readdirSync(join(agentDir, ...path)).filter((name) => !name.startsWith('.')).sort();
  const text = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  // Five tools of its own. No sandbox, no page reads, no search, and nothing that sends.
  assert.deepEqual(entries('subagents', 'outreach', 'tools'), ['bash.ts', 'edit_file.ts', 'polish_draft.ts', 'read_brief.ts', 'read_file.ts', 'record_feedback.ts', 'review_polish.ts', 'save_draft.ts', 'web_fetch.ts', 'web_search.ts', 'write_file.ts']);
  for (const off of ['bash.ts', 'edit_file.ts', 'read_file.ts', 'web_fetch.ts', 'web_search.ts', 'write_file.ts']) assert.match(text('subagents', 'outreach', 'tools', off), /export default disableTool\(\);/, off);
  assert.deepEqual(entries('subagents', 'outreach', 'skills'), ['cognition-messaging.ts', 'cognition-products.ts', 'cognition-proof.ts']);
  assert.equal(existsSync(join(agentDir, 'subagents', 'outreach', 'subagents')), false);
  // The account agent and the research specialists have no drafting tool.
  for (const dir of [['tools'], ['subagents', 'buying_group', 'tools'], ['subagents', 'signals', 'tools']]) for (const name of entries(...dir)) assert.doesNotMatch(name, /draft|feedback|polish|prose/i, dir.join('/') + '/' + name);

  // Only drafting reaches Prose, and it is asked in one place: the library's own helper, which the save
  // calls for every version and the polish tool calls again for a version Prose did not process.
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const files = [...sources(agentDir), ...sources(libDir)];
  const naming = (pattern) => files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => file.slice(file.lastIndexOf('/apps/agent/') + 12)).sort();
  assert.deepEqual(naming(/from '[./]+(lib\/)?prose\.ts'/), ['agent/channels/outreach.ts', 'lib/outreach.ts']);
  assert.deepEqual(naming(/\bpolishDraft\(/), ['agent/subagents/outreach/tools/polish_draft.ts', 'lib/outreach.ts']);
  assert.deepEqual(naming(/\bproseRewrite\(/), ['lib/outreach.ts', 'lib/prose.ts']);
  assert.deepEqual(naming(/\baskProse\(/), ['lib/outreach.ts']);
  // The order is held in the save itself, whatever a model does: every check first, then Prose, then the
  // one write that keeps the version with Prose's answer. No tool saves a version any other way, and the
  // save tool hands the save nothing but the draft and the turn's own stop signal.
  const library = readFileSync(join(libDir, 'outreach.ts'), 'utf8');
  const saving = library.slice(library.indexOf('export async function saveDraft('), library.indexOf('// ---------------------------------------------------------------- Feedback'));
  const [lastCheck, asks, writes] = [saving.indexOf('Not feedback that applies to this account'), saving.indexOf('await askProse('), saving.indexOf('await update<DraftsDoc>(')];
  assert.ok(lastCheck > 0 && lastCheck < asks && asks < writes, 'the checks, then Prose, then the write');
  assert.equal([...saving.matchAll(/await askProse\(/g)].length, 1);
  assert.match(saving, /doc\.drafts = \[\.\.\.doc\.drafts, \{ \.\.\.made, polish \}\]/);
  assert.deepEqual(naming(/import \{[^}]*\bsaveDraft\b[^}]*\} from '[./]+(lib\/)?outreach\.ts'/), ['agent/subagents/outreach/tools/save_draft.ts']);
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
  const sendable = library.slice(library.indexOf('export async function latestDraft('), library.indexOf('// ---------------------------------------------------------------- Readback'));
  assert.match(sendable, /const stands = processingOf\(draft\);\n  if \(!stands\.ready\) return \{ ready: false as const, note: /);
  // The order inside it: the version has come through, then its copy is read, then that copy is read for
  // an em dash, and only then is it handed out. There is one way out that carries copy, and it is last.
  const [gate, reads, dash, hands] = ['if (!stands.ready) return', 'const copy = copyOfDraft(draft);', 'if (emDashIn([copy.subject, copy.body, copy.linkedin].join(', 'return { ready: true as const, draft, copy, '].map((step) => sendable.indexOf(step));
  assert.ok(gate > 0 && gate < reads && reads < dash && dash < hands, `the checks come before any copy is handed out: ${[gate, reads, dash, hands]}`);
  assert.deepEqual([[...sendable.matchAll(/ready: true as const/g)].length, [...sendable.matchAll(/copyOfDraft\(/g)].length, sendable.slice(hands).includes('ready: false')], [1, 1, false]);
  assert.equal([...library.matchAll(/copyOfDraft\(/g)].length, 5, 'the brief, a tool’s answer, the send path, the readback and a rep’s own edit of a version they were shown, each behind the same check');
  // A rep's own edit is saved by the save every draft goes through, from a version that has come through.
  const revising = library.slice(library.indexOf('export async function saveRevision('), library.indexOf('// ---------------------------------------------------------------- Feedback'));
  assert.ok(revising.indexOf('!processingOf(base).ready') > 0 && revising.indexOf('!processingOf(base).ready') < revising.indexOf('copyOfDraft(base)'), 'the check comes before the copy is read');
  assert.equal([...revising.matchAll(/await saveDraft\(/g)].length, 1);
  assert.doesNotMatch(revising, /update<DraftsDoc>|doc\.drafts|askProse\(|proseRewrite\(/);
  // The save is also told which session it is made in, from the turn itself: the top session, since the
  // specialist saves as a subagent. It marks a version a research run wrote and decides nothing else.
  assert.match(text('subagents', 'outreach', 'tools', 'save_draft.ts'), /execute: \(\{ domain, \.\.\.draft \}, ctx\) => saveDraft\(domain, draft, \{ knowledge, prose: \{ signal: ctx\.abortSignal \}, session: ctx\.session\.parent\?\.rootSessionId \?\? ctx\.session\.id \}\),/);
  // The polish tool takes a person and no text, so what Prose is sent cannot come from a model.
  assert.deepEqual(Object.keys(outreachTools.polish_draft.inputSchema.shape), ['domain', 'draftId', 'person']);
  // The library calls nothing but the store, and the adapter makes one request.
  assert.doesNotMatch(readFileSync(join(libDir, 'outreach.ts'), 'utf8'), /\bfetch\(/);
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
  // Prose is no choice of the specialist's or the rep's, and what a rep is shown is `copy` and nothing else.
  assert.match(guide, /Every save goes through Prose\. `save_draft` sends what it saved to Prose itself, so you do not ask for it and cannot skip it/);
  assert.doesNotMatch(guide, /`polish_draft` is optional/);
  assert.match(guide, /Prose and your review are not the rep’s to ask for or to waive: every version goes through both/);
  assert.match(guide, /Never put outreach text in your reply that did not come back as `copy`/);
  assert.match(guide, /A failed, skipped or waiting version is not a reviewed one\. Never describe it as checked, and never show its text, as you wrote it or as Prose rewrote it/);
  assert.match(guide, /Give none of the draft’s text, and do not say it was checked/);
  assert.match(outreachTools.save_draft.description, /is then sent to Prose by the server, the email body and the note and nothing else, on every save: you do not ask for it and cannot skip it/);
  assert.match(outreachTools.save_draft.description, /with no `copy` there is nothing to show, neither a candidate nor the draft as you wrote it/);
  assert.match(outreachTools.polish_draft.description, /call this only when a version has not come through/);
  // Every kind of text a rep could send is a version saved there, and the account agent writes none,
  // in a Slack thread as anywhere else.
  assert.match(guide, /a first email, a reply, a follow-up, a LinkedIn message, a connection note, and every revision of one, however small the change/);
  assert.match(root, /\*\*You write no outreach text\.\*\* Every text a rep could send comes from `outreach`, whatever the rep calls it: an email, a reply, a follow-up, a LinkedIn message, a connection note, and every revision of one/);
  assert.match(root, /Never write, shorten, translate or reword a draft yourself/);
  assert.match(root, /A draft that has not been through Prose and its check is not one to hand the rep/);
  assert.match(text('channels', 'slack.ts'), /Write and reword no outreach text yourself, however small the change: every version comes from outreach/);
  assert.match(text('subagents', 'outreach', 'agent.ts'), /It is the only writer of outreach text, whatever the rep calls it/);
  // A rewrite is a candidate until this specialist has compared its meaning, and the tool says so too.
  assert.match(guide, /returns a candidate, never the copy/);
  assert.match(guide, /The tool checks the words\. You check the meaning, and nothing else does/);
  assert.match(guide, /\*\*Every qualifier, and what it attaches to\.\*\*/);
  assert.match(guide, /`decline` when in doubt/);
  assert.match(outreachTools.polish_draft.description, /What comes back is a candidate and never the copy/);
  assert.deepEqual(naming(/\breviewPolish\(/), ['agent/subagents/outreach/tools/review_polish.ts', 'lib/outreach.ts']);
  assert.deepEqual(Object.keys(outreachTools.review_polish.inputSchema.shape), ['domain', 'draftId', 'person', 'email', 'linkedin']);
  const settle = (email) => outreachTools.review_polish.inputSchema.safeParse({ domain: 'example.com', person: 'ada-lovelace', email }).success;
  assert.deepEqual([settle({ decision: 'decline', reason: 'Monday moved onto the migration.' }), settle({ decision: 'accept', reason: 'ok' }), settle({ decision: 'maybe', reason: 'Monday moved onto the migration.' }), settle({ decision: 'accept' })], [true, false, false, false]);
  assert.match(guide, /It never supplies a fact/);
  assert.match(text('subagents', 'outreach', 'agent.ts'), /Never call it as part of ordinary research/);

  // A research request says nothing of drafts unless the caller asked for both, and a request for drafts
  // is never read as a request to research.
  // The web route hands the request's own word on, and only the literal `true` is an ask for drafts.
  const research = text('channels', 'research.ts');
  assert.match(research, /startResearch\(domain, .+, \{ outreach: body\?\.outreach === true \}\);/);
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

test('the specialist writes from the account agent’s own guides, and the lengths it is held to are the guide’s', () => {
  const messaging = skill('cognition-messaging');
  assert.match(messaging, new RegExp(`Email: ≤${outreach.LIMITS.emailWords} words, a subject ≤${outreach.LIMITS.subjectWords} words`));
  assert.match(messaging, new RegExp(`LinkedIn connection note: ≤${outreach.LIMITS.linkedinChars} characters`));
  for (const which of Object.keys(OUTREACH_GUIDES)) {
    const source = skill(which);
    const { body, snapshot } = splitSkill(source);
    const mounted = outreachGuide(which, source);
    // The guide follows whole, after a note that it is the only source of a claim about Cognition.
    assert.ok(mounted.content.endsWith('\n\n---\n\n' + body + '\n'), which);
    assert.match(mounted.content, /the only source of a claim about Cognition or Devin/);
    assert.deepEqual(mounted.metadata, { snapshot, source: OUTREACH_GUIDES[which].source });
    // The skill module imports that very file as text.
    assert.match(readFileSync(join(agentDir, 'subagents', 'outreach', 'skills', which + '.ts'), 'utf8'), new RegExp(`import guide from '\\.\\./\\.\\./\\.\\./skills/${which}/SKILL\\.md\\?raw';`));
    assert.match(readFileSync(join(agentDir, 'subagents', 'outreach', 'tools', 'save_draft.ts'), 'utf8'), new RegExp(`from '\\.\\./\\.\\./\\.\\./skills/${which}/SKILL\\.md\\?raw';`));
  }
  assert.throws(() => outreachGuide('cognition-proof', '---\ndescription: "x"\n---\n'), /guide is empty/);
  // A proof is checked against those same files, as written.
  assert.deepEqual(knowledge.map((entry) => entry.source), ['cognition-messaging', 'cognition-proof', 'cognition-products']);
  assert.equal(outreach.states(knowledge[1].text, PROOF), true);
  assert.equal(outreach.states(knowledge[1].text, 'Itaú 6x'), false);

  // What the tools take: a person by key, findings by id, and copy within the lengths.
  const input = { domain: 'https://www.Example.com/about', ...draft() };
  assert.equal(outreachTools.save_draft.inputSchema.safeParse(input).data.domain, 'example.com');
  for (const bad of [{ ...input, findings: [] }, { ...input, linkedin: undefined }, { ...input, email: { subject: 'Java 8' } }, { ...input, person: undefined }]) assert.equal(outreachTools.save_draft.inputSchema.safeParse(bad).success, false);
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
    assert.equal((await save('hosted.example')).id, 'ada-lovelace-v1');
    const note = await outreach.recordFeedback('hosted.example', { text: 'Open with the deadline.', scope: 'account', person: 'ada-lovelace' });
    assert.deepEqual([note.id, note.about], ['note-1', 'ada-lovelace-v1']);
    assert.equal((await save('hosted.example', { feedback: ['note-1'] })).version, 2);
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

  // While the handle stood, two versions were saved for Ada: one from the company's own page, and one
  // that also rests on the post.
  await held(confirmed);
  const body = ['Ada, your engineering blog says every Java 8 service retires by June 30, and Grace posted that the last 12 are the hard ones.', 'Worth 20 minutes to see how Devin would take those on?'].join('\n\n');
  const note = 'Ada, Grace’s post on the last 12 Java 8 services stood out. Would value connecting.';
  // The other version makes no claim about Cognition and quotes no proof, so it is saved whatever
  // Cognition’s knowledge holds when this runs: an earlier test publishes an update that replaces the
  // proof the shared copy quotes.
  const blogBody = ['Ada, your engineering blog says every Java 8 service retires by June 30, with 214 libraries left to move.', 'Worth 20 minutes to see how Devin would take those on?'].join('\n\n');
  const blogNote = 'Ada, your post on retiring every Java 8 service by June 30 stood out. Would value connecting.';
  const keep = (over = {}) => outreach.saveDraft(domain, { person: 'ada-lovelace', email: { subject: 'Java 8 retirement by June 30', body: blogBody }, linkedin: blogNote, findings: [JAVA], ...over }, { knowledge });
  assert.equal((await keep()).id, 'ada-lovelace-v1');
  assert.equal((await keep({ email: { subject: 'Last 12 Java 8 services', body }, linkedin: note, findings: [JAVA, posted.id] })).id, 'ada-lovelace-v2');
  assert.deepEqual([await ids(), (await outreach.outreachBrief(domain)).lastDraft.id], [['ada-lovelace-v2', 'ada-lovelace-v1'], 'ada-lovelace-v2']);
  const before = saved(domain).drafts.find((entry) => entry.id === 'ada-lovelace-v2');

  // The handle is held on a provider's word alone, so the finding is withheld, and the version that cites
  // it with it, although it cites the company's own page too.
  await held(candidate);
  // Prose is asked about the version that may be read and is sent nothing of the other. Both were saved
  // with Prose not set up, so this is also what brings the readable one through.
  const sent = [];
  const echo = async (_url, init) => {
    const copy = JSON.parse(init.body).messages[1].content;
    sent.push(copy);
    return Response.json({ choices: [{ message: { content: copy } }] });
  };
  const polished = await outreach.polishDraft(domain, 'ada-lovelace', { env: { PROSE_API_KEY: 'test-key' }, http: echo });
  assert.deepEqual([polished.id, polished.status, polished.processing, sent], ['ada-lovelace-v1', 'kept', 'kept', [blogBody, blogNote]]);
  // A rep is read the other version, whole.
  const read = await outreach.outreachReadback(domain);
  assert.deepEqual(read.drafts.map((entry) => [entry.id, entry.copy]), [['ada-lovelace-v1', { subject: 'Java 8 retirement by June 30', body: blogBody, linkedin: blogNote }]]);
  assert.ok(!JSON.stringify(read).includes('hard ones'));
  // Age is not what withholds a draft. A year on, the finding the other version cites has long aged, and
  // that version is still read back and still the one handed to the next draft.
  const yearOn = Date.UTC(2027, 10, 20);
  const brief = await outreach.outreachBrief(domain, undefined, yearOn);
  assert.deepEqual([await ids(yearOn), brief.findings.map((entry) => [entry.id, entry.timing.stands]), brief.lastDraft.id, brief.lastDraft.email.body], [['ada-lovelace-v1'], [[JAVA, 'aged']], 'ada-lovelace-v1', blogBody]);
  assert.ok(!JSON.stringify(brief).includes('hard ones'));
  // Feedback is about the version the rep could see.
  assert.equal((await outreach.recordFeedback(domain, { text: 'Open with the deadline, not the post.', scope: 'account', person: 'ada-lovelace' })).about, 'ada-lovelace-v1');
  // Nothing was deleted or rewritten, and the next version does not take the withheld one's number.
  assert.deepEqual(saved(domain).drafts.find((entry) => entry.id === 'ada-lovelace-v2'), before);
  assert.equal((await keep()).id, 'ada-lovelace-v3');
  assert.deepEqual([saved(domain).drafts.map((entry) => entry.id), await ids()], [['ada-lovelace-v1', 'ada-lovelace-v2', 'ada-lovelace-v3'], ['ada-lovelace-v3', 'ada-lovelace-v1']]);

  // The public check confirms the handle. The version is read again as it was saved, which is as a
  // version Prose was never asked about: being read again does not give it copy to show.
  await held(confirmed);
  const restored = await outreach.outreachReadback(domain);
  assert.deepEqual(restored.drafts.map((entry) => [entry.id, entry.processing.state]), [['ada-lovelace-v3', 'skipped'], ['ada-lovelace-v2', 'skipped'], ['ada-lovelace-v1', 'kept']]);
  assert.deepEqual([restored.drafts[1].email, restored.drafts[1].linkedin, restored.drafts[1].copy], [{ subject: 'Last 12 Java 8 services', body }, note, undefined]);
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

  const copy = {
    person: who, findings: ['benchmark'], recommendationVersion: version,
    email: { subject: 'Benchmark changes', body: 'Grace, you previously described tuning the benchmark with Orbit. Would you compare Devin Bots with Orbit on a change and measure time to merge?' },
    linkedin: 'Grace, would you compare Devin Bots with Orbit on a benchmark change and measure time to merge?',
  };
  const saveCopy = (over = {}) => outreach.saveDraft(domain, { ...copy, ...over }, { knowledge: [], nowMs: today });
  await assert.rejects(saveCopy({ findings: [JAVA] }), /opening finding/);
  await assert.rejects(saveCopy({ linkedin: 'Grace, would you like to discuss developer productivity?' }), /selected comparison/);
  const written = await saveCopy();
  assert.equal(saved(domain).drafts.at(-1).recommendationKey, key);
  assert.deepEqual(saved(domain).requests.find((entry) => entry.id === legacy.request.id).drafts, []);
  assert.deepEqual(saved(domain).requests.find((entry) => entry.id === selected.request.id).drafts, [written.id]);
  assert.equal((await outreach.outreachBrief(domain, who, today, version)).lastDraft.id, written.id);

  await store.updateAccount(domain, (account) => { account.additionalOutreach[0].message = 'Ask about an entirely different workflow.'; });
  assert.equal((await outreach.outreachBrief(domain, who, today, version)).ready, false);
  await assert.rejects(saveCopy(), /changed or was withdrawn/);
  await assert.rejects(outreach.polishDraft(domain, who, {}, undefined, written.id), /recommendation changed/);
  const changed = (await research.reviewAccount(domain)).additionalOutreach[0];
  const nextKey = recommendationKey({ ...rec, message: changed.message });
  const next = await outreach.claimDraftRequest(domain, who, today, nextKey);
  assert.equal(next.joined, false);
  assert.equal((await outreach.outreachBrief(domain, who, today, changed.version)).lastDraft, undefined);
  await outreach.closeRequests(domain, [next.request.id], { outcome: 'failed', error: 'Test startup failure' });
  assert.deepEqual(saved(domain).requests.filter((entry) => entry.recommendationKey === nextKey).map((entry) => entry.status), ['failed']);
});

test('copy refers to what a person said and not to the day they said it: a source’s day is refused, a deadline stays, and a date the rep asked for is kept with its reason', async () => {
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

  // A draft is held to it where every draft is saved, for the account page and for Slack alike.
  const domain = 'dated.example';
  await researched(domain, { findings: [harness], name: 'Dated Example' });
  const ask = 'Would it help to compare notes on how other platform teams hand that review to an agent?';
  const dated = {
    person: 'grace-hopper',
    email: { subject: 'Your pilot harness', body: 'Grace, on November 2 you posted that you built an internal harness for the agent pilot, and in a separate post on November 2 that reviewing what the agent writes still takes longer than writing it.\n\n' + ask },
    linkedin: 'Grace, your November 2 post on the pilot harness stood out. Would value connecting.',
    findings: [harness.id],
  };
  const natural = {
    email: { subject: 'Your pilot harness', body: 'Grace, you wrote that you built an internal harness for the agent pilot, and that reviewing what the agent writes still takes longer than writing it.\n\n' + ask },
    linkedin: 'Grace, your post on the pilot harness stood out. Would value connecting.',
  };
  const saveDated = (over = {}) => outreach.saveDraft(domain, { ...dated, ...over }, { knowledge: [], nowMs: DEC });
  await assert.rejects(saveDated(), /The copy gives the day a source was published: “November 2”\. .* save again with `sourceDates` and say which\./);
  // One part is enough, and nothing was saved or sent to Prose for a refused draft.
  await assert.rejects(saveDated({ email: natural.email }), /The copy gives the day a source was published: “November 2”/);
  assert.equal(existsSync(join(storeDir, 'outreach', domain + '.json')), false);

  // Written as a person would, it is saved. The dates are still where a rep checks them: on the
  // references the save answers with, and on every source in the brief.
  const plain = await saveDated(natural);
  assert.deepEqual([plain.saved, plain.id, plain.sourceDates], [true, 'grace-hopper-v1', undefined]);
  assert.deepEqual(plain.references, [{ finding: harness.id, title: harness.title, url: harness.sources[0].url, date: '2026-11-02' }]);
  const brief = await outreach.outreachBrief(domain, 'grace-hopper', DEC);
  assert.deepEqual([brief.findings[0].date, brief.findings[0].sources.map((source) => source.date)], ['2026-11-02', ['2026-11-02', '2026-11-02']]);
  assert.match(brief.dateGuide, /That date is a receipt, not copy/);

  // The rep asked for the date: the specialist says so, the day stays, and the version keeps the reason.
  // A word is not a reason, and a reason given for copy with no such day is not kept.
  const why = 'The rep asked for the day of the post in so many words.';
  await assert.rejects(saveDated({ sourceDates: 'asked' }), /Say in one plain sentence why the copy has to give the day a source was published/);
  const asked = await saveDated({ sourceDates: why });
  assert.deepEqual([asked.id, asked.sourceDates, asked.linkedin, saved(domain).drafts.at(-1).sourceDates], ['grace-hopper-v2', why, dated.linkedin, why]);
  assert.equal((await saveDated({ ...natural, sourceDates: why })).sourceDates, undefined);
  const input = { domain, ...dated };
  assert.deepEqual([outreachTools.save_draft.inputSchema.safeParse({ ...input, sourceDates: 'asked' }).success, outreachTools.save_draft.inputSchema.safeParse({ ...input, sourceDates: why }).success, outreachTools.save_draft.inputSchema.safeParse(input).success], [false, true, true]);

  // Prose and a correction can put no date in afterwards and take no deadline out: a rewrite is held to
  // the figures of the draft it was made from, and Prose is told to say when only where the copy does.
  assert.match(outreach.keepsFacts(natural.linkedin, dated.linkedin), /added 2/);
  assert.match(outreach.keepsFacts('Ada, every Java 8 service retires by June 30.', 'Ada, every Java 8 service retires this summer.'), /dropped 30/);
  assert.match(prose.proseRequest('Copy.', 'email').messages[0].content, /say when something happened only where the text already does/);

  // The specialist, its guide and its tools are told the same, and the rep is still given the sources’ dates.
  const guide = readFileSync(join(agentDir, 'subagents', 'outreach', 'instructions.md'), 'utf8');
  assert.match(guide, /## Dates in the copy/);
  assert.match(guide, /They are receipts, not copy/);
  assert.match(guide, /Two sources from the same day are two things they said/);
  assert.match(guide, /A date belongs in the copy when the reader acts on it: a deadline the source sets, a day still ahead/);
  assert.match(guide, /When the rep asks for a date, in a direction or in feedback, give it, and pass `sourceDates` to `save_draft`/);
  assert.match(guide, /Sources: one line per finding with its address and date, and the proof’s source and date/);
  assert.match(guide, /\*\*When\.\*\* A date, a day or a word for when/);
  assert.doesNotMatch(guide, /with its date when it has one/);
  const messaging = skill('cognition-messaging');
  assert.match(messaging, /A date goes in the message itself only when the recipient acts on it/);
  assert.doesNotMatch(messaging, /with a source and date|evidence \+ date|on X, date\}/);
  assert.match(outreachTools.save_draft.description, /the copy gives the day a cited source was published/);
  assert.match(outreachTools.read_brief.description, /`dateGuide` says what the dates in it are for/);
});
