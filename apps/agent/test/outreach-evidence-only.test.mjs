// The version that follows a rejected one is written from the evidence alone. Seen live, on six accounts:
// a draft for a selected recommendation was rejected because it stated what only the research's own
// reading held. One said the person had measured the builds, where the passage they wrote said only that
// the builds were measured. Others took a status, a remaining step or an owner from the recommendation's
// note. The next brief showed Prose the same note, title and summary again, and the review's reason
// beside them, which names the claim. The claim came back. One review also rejected a text for saying
// that its sender works at Cognition, which no source states and the server gives.
//
// These tests hold what the write does instead, whatever Prose writes:
//   after a rejection the brief holds passages and none of the research's readings, and nothing of the
//     rejected version: not its text and not the review's reasons
//   who is writing, who it is to, Cognition's passages, the rep's words, their feedback, the earlier
//     messages with every address taken out, and the copy a revision starts from are in it as before
//   both parts are written from that one brief, and the version stays the selected recommendation's
//   a name that only a reading held is then one no text may use, so no check is looser and one is tighter
//   a comparison the rep's choice asks for is still in the brief where a passage names the tool, since
//     each part is still held to it
//   the review is told that who is writing is given, and is still the only thing that makes a text copy
// Nothing here reaches a provider or a model: the account is written straight to a temporary store, and
// Prose is a replaced request that answers with the text a test gives it and keeps what it was sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'PROSE_API_KEY', 'PROSE_API_URL', 'PROSE_MODEL']) delete process.env[name];
const storeDir = join(mkdtempSync(join(tmpdir(), 'outreach-evidence-only-')), 'accounts');
Object.assign(process.env, { ACCOUNT_STORE_DIR: storeDir });

const store = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const outreach = await import('../lib/outreach.ts');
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
// A finding whose title and summary say more than its one passage does. The passage is a pull request's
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
// The account agent's note, as such notes read: a product name, an issue number, a status and an ask of
// its own, none of which the passage states.
const NOTE = 'Mira Okafor is benchmarking store updates for the Tessera renderer in issue #490 and still measures by hand. Ask which of the remaining measurements should become regression tests.';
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
// A message that rests on the one passage and asks one open question.
const SUBJECT = 'Measuring builds back to back';
const OPENING = 'Mira, your pull request says all four builds were measured back to back in one session.';
const GROUNDED = {
  email: SUBJECT + '\n\n' + OPENING + '\n\nHow do you compare measurements from one build to the next today?',
  linkedin: OPENING + ' How do you compare them from one build to the next?',
};
// Prose, replaced. `texts` is what it answers for each part. `sent` is every request it was sent.
function standIn(texts = GROUNDED) {
  const sent = [];
  const http = async (_url, init) => {
    const [told, brief] = JSON.parse(init.body).messages.map((message) => message.content);
    const kind = /LinkedIn/.test(told) ? 'linkedin' : 'email';
    sent.push({ kind, told, brief });
    return Response.json({ choices: [{ message: { content: texts[kind] } }] });
  };
  return { sent, prose: { env: { PROSE_API_KEY: 'test-key' }, http } };
}
const write = (domain, over = {}, asked = standIn()) => outreach.writeDraft(domain, { person: MIRA, capabilities: [WHAT], ...over }, { knowledge, nowMs: today, prose: asked.prose });
const CHECKED = 'Each statement is one the pull request’s passage states, as her words.';
const settle = (domain, id, over = {}) => outreach.reviewDraft(domain, MIRA, { findings: [BUILDS], email: { decision: 'approve', reason: CHECKED }, linkedin: { decision: 'approve', reason: CHECKED }, ...over }, today, id);
// The first request for each part, which is the brief as it was made.
const briefOf = (asked, kind = 'email') => asked.sent.find((entry) => entry.kind === kind).brief;

// ---------------------------------------------------------------- What the evidence alone reads as
const HEADING = 'AN EARLIER VERSION DID NOT PASS ITS CHECK';
const EARLIER =
  HEADING +
  '\nIt was checked against the sources and not used: it stated, or a question in it took for granted, what no passage says. None of its text is given here, and none of what the check said of it, since a claim that is named again is written again. That is why this brief holds passages and no reading of them. Write a new message from the passages alone, and do not try to mend that one.';
const SOURCES = 'WHAT THE SOURCES SAY, IN THEIR OWN WORDS';
const ALONE = 'Each numbered item is one finding, given by its sources alone: what each source is, who wrote it and its passage.';
const CHOSEN =
  'The rep chose a recommendation recorded on these findings. Its note is the research’s reading and is not given here. The choice settles who the message is to and which work it is about, so the message opens on one of these findings, also where it has aged, and what it asks is yours to choose from what the passages say.';
const PAST = 'A finding that is aged, resolved or undated is not work going on now: it can support what was said or done, and a question about where that stands today.';
const TIE = '   How it ties to the person you are writing to: ';
const WROTE = 'a source below is their own words. That says what they wrote, and not that they did the work, measured it, decided it, own it or lead it: say that of them only where a passage does.';
const UNSOURCED = 'no source below is their own words. Write that they did the work, own it or lead it only where a passage says so of them, and otherwise ask nothing that assumes they do.';
const COMPARISON = 'A COMPARISON THE REP’S CHOICE ASKS FOR';
// What no brief after a rejection holds, by the label each reading is placed under in the brief before it.
const READINGS = ['WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING', 'THEIR COMPANY', 'OTHERS IN THE BUYING GROUP', 'AGENTIC TOOLS THE ACCOUNT IS RECORDED WITH', 'The research’s summary', 'Not known:', 'People named', 'Strength of the evidence', 'as the research reads it', 'A reason to write now'];

test('after a rejection the brief is the evidence alone: passages and whose words they are, with every reading of the research left out, and what the rep gave as it was', () => {
  const said = (over = {}) => ({ where: 'github.com', relation: 'own_repository', author: 'Mira Okafor', authorIs: 'recipient', date: '2026-12-06', passage: PASSAGE, ...over });
  const unsigned = (over) => said({ author: undefined, authorIs: undefined, ...over });
  const hiring = { title: 'The editor team is hiring for performance', kind: 'Hiring', strength: 'weak', team: 'Editor', people: ['Mira Okafor'], named: true, stands: 'aged', summary: 'A posting suggests Mira Okafor is building a performance team.', sources: [unsigned({ where: 'example.com, Careers', relation: 'job_posting', passage: 'We are hiring a performance engineer for the editor.' })] };
  const input = (over = {}) => ({
    today: '2026-12-09',
    sender: { name: 'Sam Reyes' },
    recipient: { name: 'Mira Okafor', firstName: 'Mira', title: 'Staff Engineer', team: 'Editor', role: 'Champion', roleBasis: 'title', roleWhy: 'She owns the benchmark suite.', relevance: 'She leads the store rewrite.' },
    company: { name: 'Example Systems', industry: 'Software', headcount: 1200, does: 'It makes a collaborative editor.' },
    group: [{ name: 'Jon Bell', title: 'Head of Operations', team: 'Operations', role: 'Economic buyer' }],
    recommended: { message: NOTE, whyNow: 'The benchmark freeze lands next week.', selected: true, posts: [{ author: 'Mira Okafor', authorIs: 'recipient', date: '2026-12-05', passage: 'Benchmarks are only as good as the board you run them on.' }] },
    findings: [{ title: builds.title, kind: 'Engineering work', strength: 'moderate', team: 'Editor', people: ['Mira Okafor'], named: true, stands: 'current', summary: builds.summary, unknown: 'Whether the measurements are automated.', sources: [said()] }, hiring],
    tools: [
      { name: 'Orbit', category: 'Workflow automation', team: 'Editor', adoption: 'mentioned', use: 'Review automation', people: [], sources: [unsigned({ where: 'example.com', relation: 'company_engineering', passage: 'We run Orbit on every pull request.' })] },
      { name: 'Lumen', category: 'Code search', personal: true, adoption: 'in_use', use: 'Her own code search', people: ['Mira Okafor'], sources: [said({ passage: 'I use Lumen daily.' })] },
    ],
    capabilities: [{ quote: WHAT, source: 'Cognition’s messaging guide' }],
    asked: ['Keep it to one question.'],
    preferences: ['No exclamation marks.'],
    correspondence: 'Mira wrote: reach me at mira@example.com about the builds.',
    previous: { subject: SUBJECT, body: 'An earlier body.', linkedin: 'An earlier note.' },
    ...over,
  });

  // The brief a first draft gets holds the note, the readings and every tool on record. A comparison
  // named for the evidence alone changes nothing in it.
  const full = proseBrief(input({ compare: ['Orbit'] }), 24_000);
  assert.equal(full.text, full.basis);
  for (const held of [NOTE, builds.title, builds.summary, ...READINGS, 'Lumen']) assert.ok(full.text.includes(held), held);
  for (const absent of [HEADING, SOURCES, COMPARISON]) assert.ok(!full.text.includes(absent), absent);

  const bare = proseBrief(input({ afterRejection: true, compare: ['Orbit'] }), 24_000);
  assert.equal(bare.placed, 2);
  // Who is writing, as in any brief, and who it is to: their name, their title and their company, and
  // nothing the research made of them.
  assert.ok(bare.text.startsWith('TODAY\n2026-12-09\n\nWHO IS WRITING\nA sales rep at Cognition, the company that makes Devin. They write in the first person.\nTheir name is Sam Reyes. Use it where the message needs one'));
  assert.ok(bare.text.includes('\n\nWHO IT IS TO\nMira Okafor, Staff Engineer at Example Systems. Address them as Mira.\n\n' + SOURCES + '\n' + ALONE + ' A passage is the source’s own words, and the passages are all that is known of the account here.'));
  // Each finding by its sources alone: how it stands, whose words its sources are, and the passages. The
  // research naming a person in a finding is its reading, so it does not make the work theirs here. The
  // posts the recommendation links are sources, and come after them.
  const passages = [
    '1. How it stands today: current. It can be raised as it stands.',
    TIE + WROTE,
    '   Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to. Published 2026-12-06.',
    `   Passage: “${PASSAGE}”`,
    '2. How it stands today: aged. The time it was worth raising has run out, or the date it fell due on has passed, and no later source says where it stands. It is not work going on now: at most ask whether it still stands.',
    TIE + UNSOURCED,
    '   Source: example.com, Careers, the company’s own job posting. Published 2026-12-06.',
    '   Passage: “We are hiring a performance engineer for the editor.”',
    'These posts are sources too. Each is its author’s own words, which are theirs and not their team’s or their company’s.',
    '  Source: a post of their own, one employee’s own words, which are theirs and not the company’s. Written by Mira Okafor, who is the person you are writing to. Published 2026-12-05.',
    '  Passage: “Benchmarks are only as good as the board you run them on.”',
  ].join('\n');
  // The tool the rep's choice asks to compare with, with its own passage and how far its sources go, and
  // no other tool. Then Cognition's passages, as in any brief.
  const comparison = [
    COMPARISON,
    'The recommendation the rep chose asks to compare with Orbit, which a passage names. Keep that comparison in the message, as a question to test and never as a result, and say of a tool only what a passage says of it.',
    '- Orbit. How far the sources go: named, with no statement of use.',
    '  Source: example.com, the company’s own engineering writing. Published 2026-12-06.',
    '  Passage: “We run Orbit on every pull request.”',
  ].join('\n');
  assert.ok(bare.text.includes(CHOSEN + ' ' + PAST + '\n' + passages + '\n\n' + comparison + '\n\nWHAT DEVIN DOES, IN COGNITION’S OWN WORDS\n'));
  assert.ok(bare.text.includes(`\n1. “${WHAT}” (Cognition’s messaging guide)\n`));

  // What the rep gave is placed as in any brief: their words, their standing feedback, the earlier
  // messages with the address taken out, and the copy a revision starts from. The one sentence about the
  // earlier version comes last, and is left out of what a name is looked up in.
  const rep = [
    'WHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “Keep it to one question.”',
    'THE REP’S STANDING PREFERENCES\nFrom their feedback on earlier drafts. They shape wording, length, angle and what to leave out, and supply no fact.\n- “No exclamation marks.”',
    'EARLIER MESSAGES WITH THIS PERSON\nAs the rep gave them. What the person wrote there is theirs, and nothing else here is known of the conversation.\nMira wrote: reach me at (an email address) about the builds.',
    'THE TEXT THE REP HAS NOW\nThe rep has read this version and asked for it to be changed. Change what they asked for and keep what they did not.\nSubject: ' + SUBJECT + '\nAn earlier body.\nLinkedIn: An earlier note.',
  ].join('\n\n');
  assert.ok(full.text.endsWith('\n\n' + rep));
  assert.ok(bare.text.endsWith('\n\n' + rep + '\n\n' + EARLIER));
  assert.equal(bare.basis, bare.text.slice(0, -('\n\n' + EARLIER).length));

  // None of the research's readings is in it, under any label, and no address.
  for (const gone of [
    NOTE, 'Tessera', '490', 'by hand', 'The benchmark freeze lands next week.', builds.title, builds.summary, 'Whether the measurements are automated.', hiring.title, hiring.summary,
    'Team: Editor', 'Champion', 'She owns the benchmark suite.', 'She leads the store rewrite.', 'Jon Bell', 'Economic buyer', 'Industry', 'About 1200 people', 'It makes a collaborative editor.',
    'Lumen', 'Review automation', 'Workflow automation', 'Her own code search', 'mira@example.com', ...READINGS,
  ])
    assert.ok(!bare.text.includes(gone), gone);
  // So a name only a reading held is not one a text written from this brief may use, and a name a passage holds is.
  const known = (words) => ['tessera', 'orbit', 'lumen', 'okafor'].map((word) => outreach.knownWords(words).has(word));
  assert.deepEqual([known(full.basis), known(bare.basis)], [[true, true, true, true], [false, true, false, true]]);
  // No field takes a rejected text or what the review said of one.
  assert.equal(proseBrief(input({ afterRejection: true, compare: ['Orbit'], rejected: ['No source names Wayfair.'], unused: { subject: 'An old subject', body: 'An old body.', linkedin: 'An old note.', why: 'An old reason.' } }), 24_000).text, bare.text);

  // With no comparison to keep there is no tool in it at all. A person's own tool is said to be theirs alone.
  const none = proseBrief(input({ afterRejection: true }), 24_000).text;
  assert.ok(!none.includes(COMPARISON) && !none.includes('Orbit') && none.includes(passages + '\n\nWHAT DEVIN DOES, IN COGNITION’S OWN WORDS\n'));
  assert.ok(proseBrief(input({ afterRejection: true, compare: ['Lumen'] }), 24_000).text.includes('asks to compare with Lumen, which a passage names.') );
  assert.ok(proseBrief(input({ afterRejection: true, compare: ['Lumen'] }), 24_000).text.includes('\n- Lumen. One person’s own use, Mira Okafor: theirs alone. How far the sources go: in use, by a first-party source.\n  Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to. Published 2026-12-06.\n  Passage: “I use Lumen daily.”'));

  // One signal the rep chose the person for: the record's lack of a tie is said once, as before, and
  // nothing of the finding but its passage is given. Nothing in it is current, and that is said too.
  const signal = proseBrief(input({ afterRejection: true, recommended: undefined, signal: { repChose: true }, findings: [hiring] }), 24_000).text;
  for (const held of [
    'The rep asked for a message from this one finding, so the message opens on it, also where it has aged: on what its own sources say, in the company’s terms, to this person. Write no general pitch in its place.',
    'The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it.',
    'No finding here is current today. Write of nothing as work going on now',
    '\n1. How it stands today: aged.',
    '   Passage: “We are hiring a performance engineer for the editor.”',
  ])
    assert.ok(signal.includes(held), held);
  for (const gone of [TIE, hiring.title, hiring.summary, 'These posts are sources too', CHOSEN]) assert.ok(!signal.includes(gone), gone);
  // With nothing selected, the opening is chosen as in any brief, from the passages.
  assert.ok(proseBrief(input({ afterRejection: true, recommended: undefined }), 24_000).text.includes('Open the message on a finding that is current or still falls due, where there is one. ' + PAST + '\n1. How it stands today: current.'));
});

test('a rejected draft for a selected recommendation is followed by one written from the passages alone, for both parts, and a revision still starts from the copy the rep has', async () => {
  const domain = 'evidence.example';
  const { version, key } = await researched(domain);
  const selected = { recommendationVersion: version };

  // The first version is written from the whole brief, the note included. It takes a product name from
  // the note and says she measured the builds herself. The note holds the name, so the server's checks
  // pass it, and the review rejects it, naming both claims.
  const DRIFT = SUBJECT + '\n\n' + OPENING + ' I gather the Tessera renderer is where it matters.\n\nYou measured them yourself, I take it?';
  const drifted = standIn({ ...GROUNDED, email: DRIFT });
  const first = await write(domain, selected, drifted);
  assert.deepEqual([first.written, first.id, first.processing], [true, 'mira-okafor-v1', 'waiting']);
  assert.ok(briefOf(drifted).includes(NOTE) && briefOf(drifted).includes('1. ' + builds.title) && !briefOf(drifted).includes(HEADING));
  // Who is writing is given to the review as what it is: the server's, and nothing to find a source for.
  assert.match(first.evidence.from, /^A sales rep at Cognition, the company that makes Devin\. The server gives Prose this in every brief, and no source states it or needs to: a text that says the rep is at Cognition, or that Cognition makes Devin, is not corrected or rejected for that\./);
  const WHY = 'No passage names the Tessera renderer, and the passage does not say that Mira measured the builds herself.';
  const rejected = await settle(domain, first.id, { email: { decision: 'reject', reason: WHY } });
  assert.deepEqual([rejected.processing, rejected.copy], ['rejected', undefined]);
  assert.match(rejected.note, /Call write_draft once more: Prose is handed neither this text nor your reasons, and writes a new message from the passages alone, with the recommendation’s note and each finding’s title and summary left out of its brief\./);
  // The reason is kept where the specialist and the rep read it.
  assert.ok((await outreach.outreachReadback(domain)).drafts[0].processing.note.endsWith(WHY));

  // The same text again. Its brief is now the evidence alone, so the name is one nothing it rests on
  // names, and the server does not keep it: the retry cannot say again what only the note said.
  const repeated = standIn({ ...GROUNDED, email: DRIFT });
  const again = await write(domain, selected, repeated);
  assert.deepEqual([again.written, again.processing, again.parts, repeated.sent.length], [false, 'refused', { email: 'refused', linkedin: 'written' }, 3]);
  assert.match(again.detail, /^The email could not be kept\. It names what nothing it rests on names: Tessera\.$/);
  assert.equal(saved(domain).drafts.length, 1);
  // The brief both parts were written from is one and the same, and ends on the one sentence about the
  // earlier version. It holds her passage as her words, and what the choice settles.
  const brief = briefOf(repeated);
  assert.equal(briefOf(repeated, 'linkedin'), brief);
  assert.ok(brief.endsWith('\n\n' + EARLIER));
  assert.equal(brief.split(HEADING).length, 2);
  for (const held of [
    '\n\nWHO IT IS TO\nMira Okafor, Staff Engineer at Example Systems. Address them as Mira.\n\n' + SOURCES + '\n' + ALONE,
    CHOSEN + ' ' + PAST + '\n1. How it stands today: ',
    TIE + WROTE + '\n   Source: github.com, the company’s own repository. Written by Mira Okafor, who is the person you are writing to.',
    `   Passage: “${PASSAGE}”\n\nWHAT DEVIN DOES, IN COGNITION’S OWN WORDS\n`,
    `\n1. “${WHAT}” (Cognition’s messaging guide)`,
  ])
    assert.ok(brief.includes(held), held);
  // Nothing of the rejected version is in it: not its text, and not the reason, which names its claims.
  // And none of the research's readings, which is where those claims came from.
  for (const gone of [WHY, 'Tessera', 'measured the builds herself', 'You measured them yourself', 'I gather', 'Subject: ', NOTE, '490', 'by hand', builds.title, builds.summary, 'Jon Bell', 'Industry', 'About 1200 people', ...READINGS])
    assert.ok(!brief.includes(gone), gone);

  // A message that rests on the passage is kept, as the selected recommendation's version to her, from
  // the finding it cites, and the review that follows is the one that makes it copy.
  const grounded = standIn();
  const second = await write(domain, selected, grounded);
  assert.equal(second.written, true, second.detail);
  assert.equal(briefOf(grounded), brief);
  const record = saved(domain).drafts.at(-1);
  assert.deepEqual([second.id, second.processing, second.copy, record.person, record.recommendationKey, record.findings, record.written.given.unused], ['mira-okafor-v2', 'waiting', undefined, MIRA, key, [BUILDS], first.id]);
  const settled = await settle(domain, second.id);
  assert.deepEqual([settled.processing, settled.copy], ['reviewed', { subject: SUBJECT, body: GROUNDED.email.slice(SUBJECT.length + 2), linkedin: GROUNDED.linkedin }]);

  // The rep asks for that copy to be changed. Nothing was rejected since, so the brief is the whole one,
  // with the copy they have. What Prose writes drifts again, and the review rejects it.
  const SHORTER = 'Make it shorter, and ask about one build only.';
  const revise = { ...selected, revise: true, direction: SHORTER };
  const loose = standIn({ ...GROUNDED, email: SUBJECT + '\n\n' + OPENING + '\n\nYou measured them yourself, I take it?' });
  const third = await write(domain, revise, loose);
  assert.deepEqual([third.written, third.id], [true, 'mira-okafor-v3']);
  assert.ok(briefOf(loose).includes(NOTE) && briefOf(loose).includes('THE TEXT THE REP HAS NOW') && !briefOf(loose).includes(HEADING));
  await settle(domain, third.id, { email: { decision: 'reject', reason: 'The passage does not say that Mira measured the builds herself.' } });

  // The revision that follows is written from the evidence alone, and is still a revision: the copy the
  // rep has, which is the approved one and never the rejected one, and what they asked of it, are in it.
  const mended = standIn();
  const fourth = await write(domain, revise, mended);
  assert.equal(fourth.written, true, fourth.detail);
  const revision = briefOf(mended);
  assert.ok(
    revision.endsWith(
      '\n\nWHAT THE REP ASKED FOR\nIn the rep’s own words. It shapes this message and is not a fact about the account.\n- “' + SHORTER + '”' +
        '\n\nTHE TEXT THE REP HAS NOW\nThe rep has read this version and asked for it to be changed. Change what they asked for and keep what they did not.\nSubject: ' + SUBJECT + '\n' + GROUNDED.email.slice(SUBJECT.length + 2) + '\nLinkedIn: ' + GROUNDED.linkedin +
        '\n\n' + EARLIER,
    ),
  );
  assert.ok(revision.includes(SOURCES + '\n' + ALONE) && revision.includes(`   Passage: “${PASSAGE}”`));
  for (const gone of ['You measured them yourself', 'measured the builds herself', NOTE, builds.title, builds.summary, ...READINGS]) assert.ok(!revision.includes(gone), gone);
  const given = saved(domain).drafts.at(-1).written.given;
  assert.deepEqual([fourth.id, given.previous, given.unused, given.asked], ['mira-okafor-v4', second.id, third.id, true]);
  assert.equal((await settle(domain, fourth.id)).processing, 'reviewed');

  // Once a version has come through, the next brief is the whole one again.
  const later = standIn();
  assert.equal((await write(domain, selected, later)).written, true);
  assert.ok(briefOf(later).includes(NOTE) && !briefOf(later).includes(HEADING) && !briefOf(later).includes(SOURCES));
});

test('a comparison the selected recommendation asks for is still held to a text written from the evidence alone, and the brief still names the tool', async () => {
  const domain = 'compared.example';
  const tool = (name, use, passage) => ({
    id: name.toLowerCase() + '--editor', name, category: 'Workflow automation', team: 'Editor', adoption: 'mentioned', use, people: [], questions: [],
    sources: [{ url: 'https://example.com/engineering/' + name.toLowerCase(), canonical: 'example.com/engineering/' + name.toLowerCase(), publisher: 'example.com', date: dateAgo(5), passage, relation: 'company_engineering', supports: 'The engineering pages describe the step.', readAt: at }],
  });
  const ASK = 'Ask Mira to compare Devin with Orbit on how builds are measured.';
  const { version } = await researched(domain, (account) => {
    account.outreach.message = ASK;
    account.signals.tools = [tool('Orbit', 'Review automation', 'We run Orbit on every pull request.'), tool('Lumen', 'Code search', 'We tried Lumen for a week.')];
  });
  const selected = { recommendationVersion: version };
  const COMPARED = {
    email: SUBJECT + '\n\n' + OPENING + ' Your engineering pages say you run Orbit on every pull request.\n\nWould it be worth comparing Devin with Orbit on how those builds are measured?',
    linkedin: OPENING + ' Would it be worth comparing Devin with Orbit on how they are measured?',
  };

  // The first version keeps the comparison, and the review rejects it for something else.
  const first = await write(domain, selected, standIn(COMPARED));
  assert.equal(first.written, true, first.detail);
  await settle(domain, first.id, { email: { decision: 'reject', reason: 'No passage says the builds are measured with Orbit.' } });

  // From the evidence alone, a text that leaves the tool out is still not kept, for either part.
  const without = standIn();
  const lost = await write(domain, selected, without);
  assert.deepEqual([lost.written, lost.processing, lost.parts], [false, 'refused', { email: 'refused', linkedin: 'refused' }]);
  assert.match(lost.detail, /^The email could not be kept\. It leaves out Orbit, which the selected recommendation asks to compare with\. The LinkedIn text could not be kept\. It leaves out Orbit, which the selected recommendation asks to compare with\.$/);
  // So the brief names the tool and gives its own passage, and nothing else the account is recorded
  // with: not the other tool, and not the research's account of what either is used for.
  const brief = briefOf(without);
  assert.ok(
    brief.includes(
      '\n\n' + COMPARISON + '\nThe recommendation the rep chose asks to compare with Orbit, which a passage names. Keep that comparison in the message, as a question to test and never as a result, and say of a tool only what a passage says of it.\n- Orbit. How far the sources go: named, with no statement of use.\n  Source: example.com, the company’s own engineering writing. Published ',
    ),
  );
  assert.ok(brief.includes('  Passage: “We run Orbit on every pull request.”\n\nWHAT DEVIN DOES, IN COGNITION’S OWN WORDS\n') && brief.endsWith('\n\n' + EARLIER));
  for (const gone of [ASK, 'Lumen', 'Review automation', 'Code search', 'Workflow automation', 'No passage says the builds are measured with Orbit.', ...READINGS]) assert.ok(!brief.includes(gone), gone);

  // A text that keeps the comparison is kept, and waits for the review like any other.
  const kept = await write(domain, selected, standIn(COMPARED));
  assert.deepEqual([kept.written, kept.id, kept.processing, saved(domain).drafts.at(-1).written.given.unused], [true, 'mira-okafor-v2', 'waiting', first.id]);
});

test('the review is told what Prose is handed after a rejection, and that who is writing is given', () => {
  const guide = text('../agent/subagents/outreach/instructions.md');
  const review = outreachTools.review_draft.description;
  assert.match(guide, /After a rejection it is the evidence alone: the passages of the same findings and linked posts with whose words each is, the passages you offered, and what the rep gave/);
  assert.match(guide, /It then holds none of the rejected text, none of your reasons, and none of the research’s readings: no recommendation note, no title or summary of a finding, no team, no part in a purchase and no buying group\./);
  assert.match(guide, /Then call `write_draft` once more: Prose is handed neither the rejected text nor your reasons, and writes a new message from the passages alone\./);
  assert.match(guide, /When you reject, that sentence is kept on the version and is what the rep is told of it, so name each statement no source supports/);
  assert.match(guide, /Prose is not shown it: a reason names the claim, and a claim Prose is shown comes back\./);
  assert.match(review, /the next write_draft hands Prose neither this text nor your reasons, and has it write from the passages alone\. Your reason is kept on the version and is what the rep is told, so name in it the statement no source supports\./);
  assert.doesNotMatch(guide + review, /Prose is handed your reasons|hands Prose your reasons|it holds your reasons|all Prose is told of the version/);

  // Who is writing is the server's to give, and no reason to set a text aside. The rep's name is held as before.
  assert.match(guide, /\*\*Who is writing\.\*\* That the rep is a sales rep at Cognition, the company that makes Devin, is given: the server tells Prose so in every brief, `evidence\.from` says it, and no source states it or needs to\. Never correct or reject a text for saying so\. The rep’s name is the one `write_draft` answered with as `sender`, or one the rep’s own words gave, or it is not in the text\./);
  assert.match(review, /That the rep works at Cognition, which makes Devin, is given in `evidence\.from` and is never a reason to correct or reject\./);

  // The review's own rule is where it was, and so is what it holds a claim about Cognition to.
  assert.match(guide, /`reject` when the text says what no source says and no small correction mends it, or when in doubt/);
  assert.match(guide, /\*\*Cognition and Devin\.\*\* Every claim is one a passage in `evidence\.capabilities` states, with its figure and its scope, and no more\./);
  assert.match(review, /`reject` when it says what no source says and no small correction mends it, or when in doubt: the version then has no copy/);
});
