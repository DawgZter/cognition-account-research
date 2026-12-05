// A draft for a recommendation the rep chose is written from what the sources say, and a version that
// follows a rejected one is written from a clean brief. Seen live: six redrafts for selected
// recommendations were rejected by the review again and again. The brief told Prose to keep the work, the
// tool, the comparison and the measure the recommendation names, and the recommendation named a status, a
// count, an issue number and a second ask that no passage stated. The review holds a text to the passages,
// so it rejected what the brief had asked for. The next brief then handed Prose the rejected text, which
// came back with its claims and its layout, and the request that ended that way was recorded as drafted.
// Handing on the review's reasons in its place did no better: a reason names the claim it found no source
// for, and a claim that is named is written again.
//
// These tests hold what the write promises instead, whatever Prose writes:
//   the rep's choice settles who the message is to, which work it is about and what is asked, and the
//     note is otherwise the research's reading, which Prose is told to leave out where no passage states it
//   who wrote a source is not who did the work, and each finding says how the record ties it to the person
//   after a rejection the brief is the evidence alone: the passages and what the rep gave, with none of
//     the rejected text, none of the review's reasons and none of the research's readings, so none of
//     them makes a name one a text may use. The reasons stay on the rejected version, for the rep
//   a comparison is held to a text only where a passage names the tool
//   a request whose every version was rejected ends as one with no draft
//   and every factual check is where it was: a figure, a name and the review
// Nothing here reaches a provider or a model: the account is written straight to a temporary store, and
// Prose is a replaced request that answers with the text a test gives it and keeps what it was sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'outreach-grounding-')), 'accounts');
Object.assign(process.env, { ACCOUNT_STORE_DIR: storeDir });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const outreach = await import('../lib/outreach.ts');
const prose = await import('../lib/prose.ts');
const { proseBrief } = await import('../lib/prose-brief.ts');
const { outreachTools } = await import('../lib/outreach-tools.ts');
const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

// ---------------------------------------------------------------- One invented account, as it is saved
const at = '2026-12-01T00:00:00.000Z';
const today = Date.now();
const dateAgo = (days) => new Date(today - days * 86_400_000).toISOString().slice(0, 10);
const person = (key, name, title) => ({ key, name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: at, publishedAt: at, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const MIRA = 'mira-okafor';
const JON = 'jon-bell';
// A finding whose title and summary say more than its one passage does: the passage is a pull request's
// own words, written by the person the account recommends, and says only how the builds were measured.
const BUILDS = 'builds-measured-back-to-back';
const PASSAGE = 'All four builds were measured back to back in one session.';
const builds = {
  id: BUILDS,
  title: 'Mira Okafor is benchmarking store updates on a 3,000-shape board',
  summary: 'A pull request compares four builds of the store, and its measurements are still taken by hand.',
  kind: 'Engineering work',
  strength: 'moderate',
  date: dateAgo(3),
  usefulDays: 30,
  people: [{ name: 'Mira Okafor', key: MIRA }],
  team: 'Editor',
  sources: [{ url: 'https://github.com/example-systems/editor/pull/41', canonical: 'github.com/example-systems/editor/pull/41', publisher: 'github.com', date: dateAgo(3), passage: PASSAGE, author: { name: 'Mira Okafor', key: MIRA }, relation: 'own_repository', supports: 'The pull request says how the builds were measured.', readAt: at }],
  recordedAt: at,
  confirmedAt: at,
  runId: 'run',
};
// The account agent's note, as such notes read: a status, an issue number and a second ask of its own,
// none of which the passage states.
const NOTE = 'Mira Okafor is benchmarking store updates in issue #490 and still measures by hand. Ask which of the remaining measurements should become regression tests, and whether a small Devin trial could prepare a benchmark PR.';
async function researched(domain, change = () => {}) {
  await research.admitRun(domain, (kind) => store.newRun(kind, 'agent', 'test model'), 900_000);
  await store.updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Example Systems', industry: 'Software', headcount: 1200 };
    account.people = { [MIRA]: person(MIRA, 'Mira Okafor', 'Staff Engineer'), [JON]: person(JON, 'Jon Bell', 'Head of Operations') };
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, top: BUILDS, findings: [structuredClone(builds)], tools: [], orgs: [] };
    account.recommendation = { person: MIRA, rationale: 'Wrote the pull request.', basis: 'agent', at };
    account.outreach = { person: MIRA, message: NOTE, findings: [BUILDS], at, runId: account.run.id };
    change(account);
  });
  await research.settleRun(domain, 'completed');
  const account = await store.readAccount(domain);
  return { version: signals.standingOutreach(account, today, MIRA).version, key: signals.recommendationKey(signals.savedOutreach(account, MIRA)) };
}
const saved = (domain) => JSON.parse(readFileSync(join(storeDir, 'outreach', domain + '.json'), 'utf8'));

// ---------------------------------------------------------------- Stand-in Prose
const WHAT = 'Devin is deployed at some of the largest and most complex institutions in the world.';
const knowledge = [{ source: 'cognition-messaging', text: WHAT }];
// A message that rests on the one passage and asks one open question. It keeps none of what the note adds.
const SUBJECT = 'Measuring builds back to back';
const OPENING = 'Mira, your pull request says all four builds were measured back to back in one session.';
const GROUNDED = {
  email: SUBJECT + '\n\n' + OPENING + '\n\nHow do you compare measurements from one build to the next today?',
  linkedin: OPENING + ' How do you compare them from one build to the next?',
};
// Prose, replaced. `texts` is what it answers for each part, or a function of the part and of how often
// that part has been asked. A number is answered as that status. `sent` is every request it was sent.
function standIn(texts = GROUNDED) {
  const sent = [];
  const http = async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const kind = /LinkedIn/.test(told) ? 'linkedin' : 'email';
    sent.push({ kind, told, brief });
    const reply = typeof texts === 'function' ? texts(kind, sent.filter((entry) => entry.kind === kind).length) : texts[kind];
    return typeof reply === 'number' ? new Response('no', { status: reply }) : Response.json({ choices: [{ message: { content: reply } }] });
  };
  return { sent, prose: { env: { PROSE_API_KEY: 'test-key' }, http } };
}
const write = (domain, over = {}, asked = standIn()) => outreach.writeDraft(domain, { person: MIRA, capabilities: [WHAT], ...over }, { knowledge, nowMs: today, prose: asked.prose });
const CHECKED = 'Each statement is one the pull request’s passage states, as her words.';
const settle = (domain, id, over = {}) => outreach.reviewDraft(domain, MIRA, { findings: [BUILDS], email: { decision: 'approve', reason: CHECKED }, linkedin: { decision: 'approve', reason: CHECKED }, ...over }, today, id);
// All a later brief says of a version the review rejected: one section, the same for every account, that
// names nothing the version said and nothing the review said of it.
const EARLIER = 'AN EARLIER VERSION DID NOT PASS ITS CHECK';
const NOTHING_OF_IT =
  'It was checked against the sources and not used: it stated, or a question in it took for granted, what no passage says. None of its text is given here, and none of what the check said of it, since a claim that is named again is written again. That is why this brief holds passages and no reading of them. Write a new message from the passages alone, and do not try to mend that one.';
const AFTER_REJECTION = '\n\n' + EARLIER + '\n' + NOTHING_OF_IT;
// What a brief says of a source that is the person's own words, and what the evidence alone says of a
// finding none of whose sources is theirs, whoever the research names in it.
const WROTE = 'a source below is their own words. That says what they wrote, and not that they did the work, measured it, decided it, own it or lead it: say that of them only where a passage does.';
const UNSOURCED = 'no source below is their own words. Write that they did the work, own it or lead it only where a passage says so of them, and otherwise ask nothing that assumes they do.';
// What the evidence alone says of a recommendation the rep chose: the choice stands, and its note is not given.
const CHOSEN_EVIDENCE =
  'The rep chose a recommendation recorded on these findings. Its note is the research’s reading and is not given here. The choice settles who the message is to and which work it is about, so the message opens on one of these findings, also where it has aged, and what it asks is yours to choose from what the passages say.';

test('a recommendation the rep chose settles who, which work and what to ask: Prose is told to leave out what the note names and no passage states, and the figure check is where it was', async () => {
  const domain = 'grounding.example';
  const { version, key } = await researched(domain);

  // What Prose is sent for the selected recommendation. The note is there whole, as context, named as the
  // research's reading. It is told what the rep's choice settles and what it does not.
  const asked = standIn();
  const written = await write(domain, { recommendationVersion: version }, asked);
  assert.equal(written.written, true, written.detail);
  const brief = asked.sent[0].brief;
  for (const held of [
    'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING\nThis is the research’s own note to the rep and not a source. The rep chose it, so it settles who the message is to, which work it is about and what to ask: write to that, and to nothing else about the account. It is not a fact to state.',
    'state only what a passage below says, as the passage says it.',
    'Leave out whatever it names that no passage states, such as a status, a count, the number of an issue or a ticket, a tool, a measure or a second question.',
    'Nothing is owed to its wording: a message that rests on one passage and asks one question is what is wanted.',
    'ask the open question in its place: whether it is so, or how they go about it.\n' + NOTE,
    // The finding's title is the research's reading too, and only the passage is the source's words.
    'Its title, its summary and what is “not known” are the research’s reading, and can say more than its sources do. Only a passage is the source’s own words, and only what a passage says is stated in the message.',
    'These are the findings the recommendation above was recorded on, so the message opens on one of them, also where it has aged.',
    '1. Mira Okafor is benchmarking store updates on a 3,000-shape board',
    // Whose words the passage is, and that this does not say whose work it describes.
    '   How it ties to the person you are writing to: a source below is their own words. That says what they wrote, and not that they did the work, measured it, decided it, own it or lead it: say that of them only where a passage does.',
    '   Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to.',
    `   Passage: “${PASSAGE}”`,
    // No passage of Cognition's knowledge is about her work.
    'A message may make no claim about Devin at all. None of these passages is about this person’s work, so do not write that Devin fits it, does it or would help with it.',
  ])
    assert.ok(brief.includes(held), held);
  // The order that set the two checks against each other is gone.
  assert.doesNotMatch(brief, /keep the work, the tool, the product and the comparison or measure it names|so write to it:/);
  assert.ok(!brief.includes(EARLIER));

  // The choice is kept: the version is that recommendation's, to that person, from the finding it cites.
  const record = saved(domain).drafts.at(-1);
  assert.deepEqual([record.person, record.recommendationKey, record.findings, record.written.given.recommended, record.written.given.unused], [MIRA, key, [BUILDS], true, undefined]);
  // A message that leaves the note's status, issue number and second ask out comes through the review.
  const settled = await settle(domain, written.id);
  assert.deepEqual([settled.processing, settled.copy], ['reviewed', { subject: SUBJECT, body: GROUNDED.email.slice(SUBJECT.length + 2), linkedin: GROUNDED.linkedin }]);

  // Nothing was loosened for that. A text that repeats the note's issue number is still not kept: the
  // note is no source for a figure, whoever chose it.
  const echoed = standIn({ ...GROUNDED, email: 'Benchmarks in issue #490\n\nMira, you are benchmarking store updates in issue #490 and still measure by hand.\n\nWhich of the remaining measurements should become regression tests?' });
  const refused = await write(domain, { recommendationVersion: version }, echoed);
  assert.deepEqual([refused.written, refused.processing, refused.parts, echoed.sent.length], [false, 'refused', { email: 'refused', linkedin: 'written' }, 3]);
  assert.match(refused.detail, /^The email could not be kept\. These figures are in it and in nothing it rests on: 490\.$/);
  assert.equal(saved(domain).drafts.length, 1);

  // To somebody the record ties to none of it, the brief says so of the finding, and whose words the source is.
  const unanswered = standIn(() => 503);
  const none = await write(domain, { person: JON }, unanswered);
  assert.deepEqual([none.written, none.processing], [false, 'failed']);
  assert.ok(unanswered.sent[0].brief.includes('   How it ties to the person you are writing to: the record does not name them in it, and no source below is theirs. It is something at their company: do not write that they said it, own it, lead it or work on it, and ask nothing that assumes they do.'));
  assert.ok(unanswered.sent[0].brief.includes('Written by Mira Okafor, who is not the person you are writing to.'));
  assert.ok(!unanswered.sent[0].brief.includes('WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING'));
});

test('a version that follows a rejected one is written from the evidence alone: the passages and what the rep asked, with none of the rejected text, the review’s reasons or the research’s readings, and the reasons stay on the version they were given for', async () => {
  const domain = 'retry.example';
  const { version } = await researched(domain);
  // What the rep asked of the draft, in their own words. It is theirs, so every brief holds it.
  const DIRECTION = 'Keep it to one short question about her own pull request.';
  const ASKED = 'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “' + DIRECTION + '”';
  const selected = { recommendationVersion: version, direction: DIRECTION };
  const briefOf = (asked) => asked.sent[0].brief;
  const kept = (id) => saved(domain).drafts.find((draft) => draft.id === id);
  // The research's readings, which a first brief holds: the note, the finding's title and summary, and
  // what the account is said to be. Every claim the review rejects below comes from one of them.
  const READINGS = [NOTE, 'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING', builds.title, 'The research’s summary: ' + builds.summary, 'THEIR COMPANY', 'Industry: Software.'];

  // The first version brings in a name at the start of a sentence, where its capital says nothing, and
  // says she measured the builds herself. The server's checks cannot see either, so it is saved, and the
  // review rejects it.
  const drifted = standIn({ ...GROUNDED, email: SUBJECT + '\n\n' + OPENING + ' Wayfair did the same.\n\nYou measured them yourself, I take it?' });
  const first = await write(domain, selected, drifted);
  assert.deepEqual([first.written, first.id, first.processing], [true, 'mira-okafor-v1', 'waiting']);
  // That first brief held the readings beside the passage, and what the rep asked.
  for (const held of [...READINGS, ASKED, `   Passage: “${PASSAGE}”`]) assert.ok(briefOf(drifted).includes(held), held);
  assert.ok(!briefOf(drifted).includes(EARLIER));
  const FIRST_WHY = 'No source names Wayfair, and the passage does not say that Mira measured the builds herself.';
  const rejected = await settle(domain, first.id, { email: { decision: 'reject', reason: FIRST_WHY } });
  assert.deepEqual([rejected.processing, rejected.copy], ['rejected', undefined]);
  assert.match(rejected.note, /Call write_draft once more: Prose is handed neither this text nor your reasons, and writes a new message from the passages alone, with the recommendation’s note and each finding’s title and summary left out of its brief\./);
  // The reason is kept on the version it was given for, each part's own, where the rep is told it.
  assert.deepEqual(
    [kept(first.id).written.review.email, kept(first.id).written.review.linkedin, outreach.processingOf(kept(first.id)).state, outreach.processingOf(kept(first.id)).note.endsWith(' ' + FIRST_WHY)],
    [{ decision: 'reject', reason: FIRST_WHY }, { decision: 'approve', reason: CHECKED }, 'rejected', true],
  );

  // The next brief is the evidence alone. It holds the person, the same finding by its source and its
  // passage, as her own words, Cognition's passage and what the rep asked, and it says in one fixed
  // sentence that an earlier version did not pass.
  const repeated = standIn({ ...GROUNDED, email: SUBJECT + '\n\nMira, your pull request says all four builds were measured back to back in one session, and I hear Wayfair did the same.\n\nHow do you compare them today?' });
  const again = await write(domain, selected, repeated);
  const retry = briefOf(repeated);
  assert.ok(retry.endsWith(AFTER_REJECTION));
  assert.equal(retry.split(EARLIER).length, 2);
  for (const held of [
    // Nothing stands between who it is to and the sources: no team, no part in a purchase, no company, no group, no note.
    'WHO IT IS TO\nMira Okafor, Staff Engineer at Example Systems. Address them as Mira.\n\nWHAT THE SOURCES SAY, IN THEIR OWN WORDS\n',
    // The rep's choice still says which findings the message is from. Its note is not given.
    CHOSEN_EVIDENCE,
    // Whose words the passage is, and that this does not say whose work it describes.
    '   How it ties to the person you are writing to: ' + WROTE,
    '   Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to.',
    `   Passage: “${PASSAGE}”`,
    `“${WHAT}”`,
    ASKED,
  ])
    assert.ok(retry.includes(held), held);
  // A finding is given by how it stands and its sources, under no title.
  assert.match(retry, /\n1\. How it stands today: [^\n]+\n   How it ties to the person you are writing to: /);
  // None of the research's readings is in it, none of the rejected text, and nothing the review said.
  for (const gone of [...READINGS, 'issue #490', 'regression tests', 'Jon Bell', 'Wayfair', 'You measured them yourself', FIRST_WHY, 'measured the builds herself', 'Subject: ', 'LinkedIn: ', 'A TEXT THAT WAS NOT USED', 'THE TEXT THE REP HAS NOW'])
    assert.ok(!retry.includes(gone), gone);
  // So the review's reason, which names Wayfair, makes it no name a text may use: one that brings it in
  // again, now inside a sentence, is not kept.
  assert.equal(outreach.knownWords(retry).has('wayfair'), false);
  assert.deepEqual([again.written, again.processing, again.parts], [false, 'refused', { email: 'refused', linkedin: 'written' }]);
  assert.match(again.detail, /^The email could not be kept\. It names what nothing it rests on names: Wayfair\.$/);
  assert.equal(saved(domain).drafts.length, 1);

  // A second version is written from that same brief, and rejected in its turn, for something else.
  const presumed = standIn({ ...GROUNDED, linkedin: OPENING + ' Which builds are still measured by hand?' });
  const second = await write(domain, selected, presumed);
  assert.deepEqual([second.written, second.id, saved(domain).drafts.at(-1).written.given.unused], [true, 'mira-okafor-v2', first.id]);
  assert.equal(briefOf(presumed), retry);
  const SECOND_WHY = 'The note asks which builds are still measured by hand, and no passage says that any are.';
  await settle(domain, second.id, { linkedin: { decision: 'reject', reason: SECOND_WHY } });
  // Each rejected version keeps its own reason.
  assert.deepEqual([kept(first.id).written.review.email.reason, kept(second.id).written.review.linkedin.reason], [FIRST_WHY, SECOND_WHY]);

  // The third is told of neither. Its brief after two rejections is the brief after one, word for word:
  // what the review found is in no brief, so no claim it named is there to be written again.
  const third = standIn();
  const written = await write(domain, selected, third);
  assert.equal(written.written, true, written.detail);
  for (const gone of [SECOND_WHY, FIRST_WHY, 'Which builds are still measured by hand?', 'still measured by hand', 'Wayfair']) assert.ok(!briefOf(third).includes(gone), gone);
  assert.equal(briefOf(third), retry);
  // The version it follows is the one rejected last.
  assert.equal(saved(domain).drafts.at(-1).written.given.unused, second.id);
  assert.equal((await settle(domain, written.id)).processing, 'reviewed');

  // Once a version has come through, the next one follows no rejection: its brief is the first one again,
  // readings and all, and says nothing of an earlier version.
  const later = standIn();
  assert.equal((await write(domain, selected, later)).written, true);
  assert.ok(!briefOf(later).includes(EARLIER));
  assert.equal(briefOf(later), briefOf(drifted));
  assert.equal(saved(domain).drafts.at(-1).written.given.unused, undefined);
});

test('after a rejection the brief is the evidence alone, with what the rep gave and one fixed sentence: it takes no rejected text and no reason, a name only a reading holds is no longer looked up in it, and each finding says how it ties to the person', () => {
  const said = (over = {}) => ({ where: 'github.com', relation: 'own_repository', author: 'Mira Okafor', authorIs: 'recipient', passage: PASSAGE, ...over });
  const input = (over = {}, finding = {}) => ({
    today: '2026-12-09',
    recipient: { name: 'Mira Okafor', firstName: 'Mira', title: 'Staff Engineer' },
    company: { name: 'Example Systems' },
    group: [],
    findings: [{ title: 'A title that says more than its passage', people: ['Mira Okafor'], stands: 'current', summary: 'A summary.', sources: [said()], ...finding }],
    tools: [],
    capabilities: [{ quote: WHAT, source: 'Cognition’s messaging guide' }],
    asked: [],
    preferences: [],
    ...over,
  });
  const plain = proseBrief(input(), 24_000);
  assert.deepEqual([plain.placed, plain.text === plain.basis, plain.text.includes(EARLIER)], [1, true, false]);

  // An account as the research reads it, with what the rep gave: a selected recommendation whose note
  // names an issue and a company no passage does, a finding with its title, summary and what is not
  // known, the person's team and part in a purchase, the company, the buying group and two tools.
  const tool = (name, use, passage) => ({ name, category: 'Workflow automation', team: 'Editor', adoption: 'mentioned', use, people: [], sources: [{ where: 'example.com', relation: 'company_engineering', passage }] });
  const read = input(
    {
      recipient: { name: 'Mira Okafor', firstName: 'Mira', title: 'Staff Engineer', team: 'Editor', role: 'Champion', roleBasis: 'title', roleWhy: 'Leads the store rewrite.', relevance: 'Owns the benchmarks.' },
      company: { name: 'Example Systems', industry: 'Software', headcount: 1200, does: 'Makes a whiteboard.' },
      group: [{ name: 'Jon Bell', title: 'Head of Operations', team: 'Operations', role: 'Economic buyer' }],
      recommended: { message: 'Ask about issue #490 and what Wayfair did.', whyNow: 'The freeze lifts on Friday.', selected: true },
      tools: [tool('Orbit', 'Review automation', 'We run Orbit on every pull request.'), tool('Relay', 'Opens small fixes', 'Small fixes are opened by an agent.')],
      asked: ['Keep it to one question.'],
      preferences: ['No exclamation marks.'],
      correspondence: 'Mira wrote that she is happy to talk after the release.',
      previous: { subject: 'The subject I have', body: 'Mira, the body I have.', linkedin: 'The note I have.' },
    },
    { kind: 'Engineering work', strength: 'moderate', team: 'Editor', unknown: 'Whether it shipped.' },
  );
  const full = proseBrief(read, 24_000);
  const bare = proseBrief({ ...read, afterRejection: true, compare: ['Orbit'] }, 24_000);
  // Every reading of the research is in the brief a first version is written from, and in none that follows a rejection.
  for (const reading of [
    'Team: Editor.',
    'Part in a purchase, as the research reads it: Champion',
    'Why they matter here, as the research reads it: Owns the benchmarks.',
    'THEIR COMPANY',
    'Industry: Software.',
    'About 1200 people.',
    'What it does: Makes a whiteboard.',
    'OTHERS IN THE BUYING GROUP',
    'Jon Bell',
    'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING',
    'issue #490',
    'Wayfair',
    'A reason to write now, which still stands today: The freeze lifts on Friday.',
    'A title that says more than its passage',
    'Kind: Engineering work.',
    'Strength of the evidence: moderate.',
    'People named: Mira Okafor.',
    'The research’s summary: A summary.',
    'Not known: Whether it shipped.',
    'AGENTIC TOOLS THE ACCOUNT IS RECORDED WITH',
    'Review automation',
    'Relay',
  ]) {
    assert.ok(full.text.includes(reading), reading);
    assert.ok(!bare.text.includes(reading), reading);
  }
  // The evidence and what the rep gave are in both: the source with whose words it is, its passage,
  // Cognition's passage, the rep's words, their feedback, the earlier messages and the copy to change.
  for (const given of [
    '   Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to. It carries no date.',
    `   Passage: “${PASSAGE}”`,
    `1. “${WHAT}” (Cognition’s messaging guide)`,
    'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “Keep it to one question.”',
    'THE REP’S STANDING PREFERENCES',
    '- “No exclamation marks.”',
    'EARLIER MESSAGES WITH THIS PERSON',
    'Mira wrote that she is happy to talk after the release.',
    'THE TEXT THE REP HAS NOW',
    'Subject: The subject I have\nMira, the body I have.\nLinkedIn: The note I have.',
  ]) {
    assert.ok(full.text.includes(given), given);
    assert.ok(bare.text.includes(given), given);
  }
  // The evidence alone goes from who it is to straight to the sources. The rep's choice still says which
  // findings the message is from, and a finding is given under no title, by how it stands and its sources.
  assert.ok(bare.text.includes('WHO IT IS TO\nMira Okafor, Staff Engineer at Example Systems. Address them as Mira.\n\nWHAT THE SOURCES SAY, IN THEIR OWN WORDS\n'));
  assert.ok(bare.text.includes(CHOSEN_EVIDENCE));
  assert.match(bare.text, /\n1\. How it stands today: current\. It can be raised as it stands\.\n   How it ties to the person you are writing to: [^\n]+\n   Source: github\.com, /);
  // A tool is in it only where the rep's choice asks to compare with it, by its own passage and with
  // none of the research's account of what it is used for. Asked for no comparison, it holds no tool.
  assert.ok(bare.text.includes('A COMPARISON THE REP’S CHOICE ASKS FOR\nThe recommendation the rep chose asks to compare with Orbit, which a passage names.'));
  assert.ok(bare.text.includes('- Orbit. How far the sources go: named, with no statement of use.\n  Source: example.com, the company’s own engineering writing. It carries no date.\n  Passage: “We run Orbit on every pull request.”'));
  assert.doesNotMatch(proseBrief({ ...read, afterRejection: true }, 24_000).text, /Orbit|A COMPARISON THE REP’S CHOICE ASKS FOR/);

  // That an earlier version did not pass is said last, in the one sentence every account gets, and it is
  // left out of what a name is looked up in. A name that only the note held is then in neither.
  assert.deepEqual([bare.placed, bare.text === bare.basis + AFTER_REJECTION, bare.basis.includes(EARLIER), bare.text.split(EARLIER).length], [1, true, false, 2]);
  assert.ok(proseBrief(input({ afterRejection: true }), 24_000).text.endsWith(AFTER_REJECTION));
  assert.deepEqual([outreach.knownWords(full.basis).has('wayfair'), outreach.knownWords(bare.basis).has('wayfair'), outreach.knownWords(bare.text).has('wayfair')], [true, false, false]);
  // No field takes a rejected version's text or what the review said of it: handed either, the brief is
  // the one it was, before a rejection and after it, and the name a reason gives is still not in it.
  const handed = { rejected: ['No source names Wayfair.'], unused: { subject: 'An old subject', body: 'An old body.', linkedin: 'An old note.', why: 'Wayfair is named by no source.' } };
  assert.equal(proseBrief(input(handed), 24_000).text, plain.text);
  assert.equal(proseBrief({ ...read, ...handed, afterRejection: true, compare: ['Orbit'] }, 24_000).text, bare.text);

  // How a finding ties to the person written to: a source of theirs, the research naming them, or neither.
  const TIE = '   How it ties to the person you are writing to: ';
  const tie = (finding, over = {}) => proseBrief(input(over, finding), 24_000).text.split('\n').filter((line) => line.startsWith(TIE)).map((line) => line.slice(TIE.length));
  const other = [said({ author: 'Sam Reyes', authorIs: 'other' })];
  assert.deepEqual(tie({}), [WROTE]);
  assert.deepEqual(tie({ named: false }), tie({}), 'a source of theirs is theirs, whether or not the research names them');
  assert.deepEqual(tie({ sources: other, named: true }), ['the research names them in it, and no source below is their own words. Say that they did the work, own it or lead it only where a passage says so of them.']);
  assert.deepEqual(tie({ sources: other, named: false }), ['the record does not name them in it, and no source below is theirs. It is something at their company: do not write that they said it, own it, lead it or work on it, and ask nothing that assumes they do.']);
  // Where the caller did not say, nothing is said of it. And a signal the rep chose them for says it once.
  assert.deepEqual([tie({ sources: other }), tie({ sources: other, named: false }, { signal: { repChose: true } })], [[], []]);
  assert.ok(proseBrief(input({ signal: { repChose: true } }, { sources: other, named: false }), 24_000).text.includes('The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it.'));
  // It stands between how the finding stands and what the research made of it.
  assert.match(plain.text, /\n   How it stands today: current\. It can be raised as it stands\.\n   How it ties to the person you are writing to: [^\n]+\n   The research’s summary: A summary\.\n/);

  // A recommendation the rep did not choose is context, and is told as it was.
  const context = proseBrief(input({ recommended: { message: 'Raise the pull request.' } }), 24_000).text;
  assert.ok(context.includes('WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING\nThis is the research’s own note to the rep and not a source. It says who the research would start with and why. State as fact only what the sources below say.\nRaise the pull request.'));
  assert.ok(!context.includes('The rep chose it'));
});

test('Prose is told what is a fact and what is a reading, that a question is held to the sources, that who wrote a passage is not who did the work, and that the ask can be a plain question', () => {
  const ask = (kind, forms = {}) => ({ kind, forms: { email: 'first', linkedin: 'note', ...forms }, lengths: outreach.LIMITS });
  const told = (kind, forms) => prose.proseRequest('Brief.', ask(kind, forms)).messages[0].content;
  for (const line of [told('email'), told('email', { email: 'reply' }), told('linkedin'), told('linkedin', { linkedin: 'message' }), told('linkedin', { linkedin: 'comment' })]) {
    assert.match(line, /Where it says the rep chose a recommendation, write to the person, the work and the question it sets, and leave out what it says that no passage does\./);
    assert.match(line, /What is so about the account is what a passage says\. A recommendation, a finding’s title and its summary are the research’s reading: they say what a message is about, and a count, a status or the number of an issue, a ticket or a pull request that only they give is left out\./);
    assert.match(line, /and none about how Devin fits this person’s own work, which no passage states\./);
    assert.match(line, /A question is held to the sources as a statement is\. It takes for granted nothing a passage does not say, such as that work is unfinished, that something is done by hand, that a thing happens often or that this person owns it: ask whether it is so, or how they go about it\./);
    assert.match(line, /What a passage says might be so, or says of one occasion, is not written as so or as the usual way of things\./);
    assert.match(line, /Whose words a passage is and whose work it describes are two things: that a person wrote about work, or opened or merged a change, does not say they did it, measured it, decided it, own it or lead it\. Say what they wrote, as theirs, and who did a thing only as a passage says it\./);
    assert.match(line, /The ask can be a plain question about their work, one they could answer in a line: it need not be a meeting, a trial or a pitch\. Write the one message asked for and nothing beside it: no second version and no text for another channel\./);
    assert.match(line, /no backticks or braces around a name taken from code, and no markdown\. Never use an em dash/);
    assert.doesNotMatch(line, /write to that recommendation/);
  }
  // What every request shares names no channel: a test's stand-in tells the two parts apart by it.
  assert.doesNotMatch(told('email') + told('email', { email: 'reply' }), /LinkedIn/);

  // The review is told that after a rejection Prose's brief is the evidence alone: what the rep gave and
  // the passages, with none of the rejected text, none of its reasons and none of the research's readings.
  const guide = text('../agent/subagents/outreach/instructions.md');
  assert.match(guide, /After a rejection it is the evidence alone: the passages of the same findings and linked posts with whose words each is, the passages you offered, and what the rep gave, which is their words, their feedback, the earlier messages and the copy a revision starts from\./);
  assert.match(guide, /It then holds none of the rejected text, none of your reasons, and none of the research’s readings: no recommendation note, no title or summary of a finding, no team, no part in a purchase and no buying group\./);
  assert.match(guide, /Then call `write_draft` once more: Prose is handed neither the rejected text nor your reasons, and writes a new message from the passages alone\./);
  // Its reason is for the rep, on the version it rejects, and is never shown to Prose.
  assert.match(guide, /When you reject, that sentence is kept on the version and is what the rep is told of it, so name each statement no source supports/);
  assert.match(guide, /Prose is not shown it: a reason names the claim, and a claim Prose is shown comes back\./);
  assert.match(guide, /Prose is told what the rep’s choice settles, which is who the message is to, which work it is about and what to ask, and that the note is otherwise the research’s reading/);
  assert.match(guide, /Who wrote a passage is not who did what it describes/);
  // The review's own rule is where it was.
  assert.match(guide, /`reject` when the text says what no source says and no small correction mends it, or when in doubt/);
  assert.match(outreachTools.review_draft.description, /the next write_draft hands Prose neither this text nor your reasons, and has it write from the passages alone\. Your reason is kept on the version and is what the rep is told, so name in it the statement no source supports\./);
  // Nothing tells the review that its reasons, or the rejected text, reach the writer.
  assert.doesNotMatch(guide + outreachTools.review_draft.description, /handed the rejected text with your reasons|hands Prose this text|Prose is handed your reasons|hands Prose your reasons|holds your reasons|is all Prose is told of the version/);

  // Nothing about one account is written into what the writer, the brief or the review is told.
  for (const path of ['../lib/prose.ts', '../lib/prose-brief.ts', '../lib/outreach.ts', '../lib/outreach-tools.ts', '../agent/subagents/outreach/instructions.md'])
    assert.doesNotMatch(text(path), /raycast|tldraw|turso|autofixer|html-in-canvas|paper\.design|remote flows|\bGPUI\b|\bZed\b/i, path);
});

test('a comparison the selected recommendation asks for is held to a text only where a passage names the tool', async () => {
  const domain = 'compare.example';
  const tool = (passage) => ({
    id: 'orbit--editor', name: 'Orbit', category: 'Workflow automation', team: 'Editor', adoption: 'mentioned', use: 'Review automation', people: [], questions: [],
    sources: [{ url: 'https://example.com/engineering/review', canonical: 'example.com/engineering/review', publisher: 'example.com', date: dateAgo(5), passage, relation: 'company_engineering', supports: 'The engineering pages describe the review step.', readAt: at }],
  });
  const { version } = await researched(domain, (account) => {
    account.outreach.message = 'Ask Mira to compare Devin with Orbit on how builds are measured.';
    account.signals.tools = [tool('We run an agent on every pull request.')];
  });
  const selected = { recommendationVersion: version };

  // Only the note names the tool: no passage of the finding does, and the tool's own record does not. So
  // it is the research's reading and nothing Prose can state, and a message that leaves it out is kept.
  const asked = standIn();
  const plain = await write(domain, selected, asked);
  assert.equal(plain.written, true, plain.detail);
  // The tool is still in the brief, as what the account is recorded with and how far its source goes.
  assert.ok(asked.sent[0].brief.includes('- Orbit (Workflow automation). Team: Editor. How far the sources go: named, with no statement of use. Review automation'));
  assert.ok(asked.sent[0].brief.includes('Keep what a passage does state of it: the work, and a tool it asks to compare with.'));

  // Once a passage names it, the comparison is something a source says, and each part keeps it as before.
  await store.updateAccount(domain, (account) => void (account.signals.tools = [tool('We run Orbit on every pull request.')]));
  assert.equal(signals.standingOutreach(await store.readAccount(domain), today, MIRA).version, version);
  const lost = await write(domain, selected);
  assert.deepEqual([lost.written, lost.processing, lost.parts], [false, 'refused', { email: 'refused', linkedin: 'refused' }]);
  assert.match(lost.detail, /^The email could not be kept\. It leaves out Orbit, which the selected recommendation asks to compare with\. The LinkedIn text could not be kept\. It leaves out Orbit, which the selected recommendation asks to compare with\.$/);
  const compared = await write(domain, selected, standIn({
    email: SUBJECT + '\n\n' + OPENING + ' Your engineering pages say you run Orbit on every pull request.\n\nWould it be worth comparing Devin with Orbit on how those builds are measured?',
    linkedin: OPENING + ' Would it be worth comparing Devin with Orbit on how they are measured?',
  }));
  assert.equal(compared.written, true, compared.detail);
});

test('a request whose every version the review rejected ends as one with no draft, with the agent’s reason, and one that left a version to show or to review ends as drafted', async () => {
  const domain = 'ended.example';
  const { version, key } = await researched(domain);
  const selected = { recommendationVersion: version };
  const reject = (id, reason) => settle(domain, id, { email: { decision: 'reject', reason } });
  const standing = async () => (await outreach.outreachReadback(domain)).requests.map((request) => [request.id, request.status, request.drafts, request.reply]);

  // One version, rejected. The turn ends, and the record does not say a draft was written: it says none
  // came, lists the version that was tried, and keeps the agent's answer, which says why.
  const first = (await outreach.claimDraftRequest(domain, MIRA, today, key)).request;
  const one = await write(domain, selected);
  await reject(one.id, 'The passage does not say that Mira measured the builds herself.');
  assert.deepEqual((await standing())[0], [first.id, 'open', [one.id], undefined]);
  const WHY = 'No draft came through. The text said Mira measured the builds herself, and the pull request does not say who did.';
  const closed = await outreach.closeRequests(domain, [first.id], { outcome: 'completed', reply: WHY });
  assert.deepEqual(closed.map((request) => [request.id, request.status, request.drafts, request.reply]), [[first.id, 'no_draft', [one.id], WHY]]);
  // An end reported again changes nothing.
  assert.deepEqual(await outreach.closeRequests(domain, [first.id], { outcome: 'completed', reply: 'Reported late.' }), []);

  // A turn that had one rejected and the next approved has drafted, and its answer is the draft.
  const next = await outreach.claimDraftRequest(domain, MIRA, today, key);
  assert.equal(next.joined, false);
  const two = await write(domain, selected);
  await reject(two.id, 'The passage does not say the measurements are still taken by hand.');
  const three = await write(domain, selected);
  assert.equal((await settle(domain, three.id)).processing, 'reviewed');
  assert.deepEqual((await outreach.closeRequests(domain, [next.request.id], { outcome: 'completed', reply: 'To Mira Okafor.' })).map((request) => [request.status, request.drafts, request.reply]), [['drafted', [two.id, three.id], undefined]]);

  // A version nobody reviewed is not a rejection: the next turn settles it, so its request ends as before.
  const last = await outreach.claimDraftRequest(domain, MIRA, today, key);
  const four = await write(domain, selected);
  assert.equal(four.processing, 'waiting');
  assert.deepEqual((await outreach.closeRequests(domain, [last.request.id], { outcome: 'completed' })).map((request) => [request.status, request.drafts]), [['drafted', [four.id]]]);

  assert.deepEqual(await standing(), [
    [last.request.id, 'drafted', [four.id], undefined],
    [next.request.id, 'drafted', [two.id, three.id], undefined],
    [first.id, 'no_draft', [one.id], WHY],
  ]);
  // A turn that failed or was stopped says so, whatever its versions came to.
  const stopped = await outreach.claimDraftRequest(domain, MIRA, today, key);
  assert.deepEqual((await outreach.closeRequests(domain, [stopped.request.id], { outcome: 'cancelled' })).map((request) => request.status), ['cancelled']);
});

test('a backtick in what Prose returns is named when the text is handed back, so the second ask can leave it out', async () => {
  const TICK = 'the copy holds a backtick (`), which marks code';
  assert.equal(prose.unsendable('Both presses indent only lines `a` and `b`.'), TICK);
  // Braces and a line of notes are working notes, as they were, and a plain message is a message.
  assert.deepEqual([prose.unsendable('Mira, {first line here}'), prose.unsendable('Note: lead with the builds.\nMira, your pull request stood out.'), prose.unsendable(OPENING)], ['the copy holds working notes', 'the copy holds working notes', null]);

  const domain = 'ticks.example';
  await researched(domain);
  const asked = standIn((kind, asks) => (kind === 'email' && asks === 1 ? SUBJECT + '\n\nMira, your pull request says all four `builds` were measured back to back in one session.\n\nHow do you compare them today?' : GROUNDED[kind]));
  const written = await write(domain, {}, asked);
  assert.deepEqual([written.written, written.email.body, saved(domain).drafts.at(-1).written.asks], [true, GROUNDED.email.slice(SUBJECT.length + 2), 3]);
  const emails = asked.sent.filter((entry) => entry.kind === 'email');
  assert.equal(emails.length, 2);
  assert.ok(emails[1].brief.endsWith('\n\nWhy: It is not a message to a prospect: ' + TICK + '. Write it again from the brief, without that.'));
  // Written back with the mark both times, it is not kept, and the answer says which mark.
  const kept = standIn((kind) => (kind === 'email' ? SUBJECT + '\n\nMira, your pull request says all four `builds` were measured back to back.\n\nHow do you compare them today?' : GROUNDED[kind]));
  const refused = await write(domain, {}, kept);
  assert.deepEqual([refused.written, refused.processing, refused.detail], [false, 'refused', 'The email could not be kept. It is not a message to a prospect: ' + TICK + '.']);
});
