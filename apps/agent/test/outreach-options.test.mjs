// The recommendations kept beside the first one: who else a rep could write to, strongest first, which the
// overview shows one at a time after the first. The account agent records them with a tool of their own
// (recommend_outreach_options), after recommend_outreach has recorded the first. These tests hold what
// code can hold, offline, through the tool's own input schema and then the library, as the tool file does.
// A temporary store, stand-in pages, no provider and no network.
//
//   held in code   the first recommendation is never written, reordered or replaced here, and the others
//                  are recorded only beside one made in the same run. Each is for a different published
//                  person, cites at least one published finding a rep can raise today, and is a note and
//                  never a message. At most four. A call replaces the whole list in the order given, a
//                  call with none keeps none, and one refusal records nothing
//   the caller's   whether two of them are different conversations, and which is the stronger. The code
//                  looks for no word in a note
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'outreach-options-')), 'accounts');

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const { signalTools, outreachOptionsTool } = await import('../lib/signal-tools.ts');

// ---------------------------------------------------------------- Stand-in pages and the tools as called
// Dates are counted from the day the tests run, so what is recent stays recent.
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const web = new Map();
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http: async () => assert.fail('nothing here asks GitHub or X'),
};
const cite = (url, passage, supports, over = {}) => ({ url, passage, relation: 'company_engineering', supports, ...over });
// Input is parsed by the tool's own schema and handed to the library, which is all a tool file does.
const call = (tool, run) => async (domain, input) => {
  const { domain: site, ...rest } = tool.inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
const publish = call(signalTools.publish_finding, (site, input) => signals.publishFinding(site, input, deps));
const recommend = call(signalTools.recommend_outreach, (site, input) => signals.recommendOutreach(site, input));
const others = call(outreachOptionsTool, (site, input) => signals.recommendOutreachOptions(site, input));

// The buying group is seeded as saved records. Who is found and published is another specialist's work.
const AT = new Date(Date.now() - 2 * 864e5).toISOString();
const keyOf = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const person = (name, title) => ({ key: keyOf(name), name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const admit = async (domain) => assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
const close = (domain) => research.settleRun(domain, 'completed');

// ---------------------------------------------------------------- One account, four findings, six people
const D = 'options.example.com';
const COMPARED = `https://${D}/engineering/notes/three-agents-on-billing`;
const LINKS = `https://${D}/engineering/notes/docs-links`;
const QUEUE = `https://${D}/engineering/review-queue`;
const ONCALL = `https://${D}/engineering/on-call`;
const page = {
  compared: 'I ran three coding agents on our billing service for two weeks. Two of them could not get through our monorepo build, and I am still fixing their pull requests by hand.',
  links: 'The broken documentation links are fixed, and the external and dashboard links are left for a follow-up.',
  queue: 'Our review queue is at nine days, and the platform team has not found a way to bring it down.',
  oncall: 'The on-call rota moved to two-week shifts so that nobody carries the pager through a release.',
};
web.set(COMPARED, `# Three coding agents on billing\n\nBy Priya Shah\n\n${page.compared}`);
web.set(LINKS, `# Documentation links\n\n${page.links}`);
web.set(QUEUE, `# The review queue\n\n${page.queue}`);
web.set(ONCALL, `# On call\n\n${page.oncall}`);
const [PRIYA, OWEN, MIRA, SAM, DANA, LENA] = ['priya-shah', 'owen-hale', 'mira-costa', 'sam-ito', 'dana-whitfield', 'lena-ortiz'];
const note = {
  priya: 'Priya Shah compared three coding agents on the billing service herself. Ask her what the two that failed could not get through.',
  owen: 'Owen Hale fixed the documentation links on the billing service. Ask him which set of links he would validate next.',
  mira: 'Mira Costa runs the platform team whose review queue is at nine days. Ask her what the queue is holding up.',
  sam: 'Sam Ito runs developer experience. Ask him how the two-week on-call shifts changed what the team hands off.',
  dana: 'Dana Whitfield reviews most of the billing changes that sit in the queue. Ask her which reviews take longest.',
  lena: 'Lena Ortiz owns the documentation the links pull request touched. Ask her who validates the dashboard links.',
};
const queueReason = 'The engineering pages say the review queue is at nine days and nothing has brought it down.';
// The ids the findings were published under, filled in by the first test and read by the ones after it.
const id = {};
const kept = async () => (await readAccount(D)).additionalOutreach;

test('the others are recorded beside the first by a tool of their own, in the order given, and never before it or in its place', async () => {
  await admit(D);
  await updateAccount(D, (account) => {
    account.identity = { status: 'resolved', source: 'test', name: 'Pairwise Billing' };
    const people = [person('Priya Shah', 'CTO'), person('Owen Hale', 'Engineer'), person('Mira Costa', 'Director of Platform'), person('Sam Ito', 'Head of Developer Experience'), person('Dana Whitfield', 'Staff Engineer'), person('Lena Ortiz', 'Documentation Lead')];
    // Somebody a lookup returned and nobody published is not on the page.
    account.people = Object.fromEntries([...people, { ...person('Nora Unlisted', 'Engineer'), publishedAt: undefined }].map((entry) => [entry.key, entry]));
  });
  const forRep = (whose, action) => ({ changes: ['what'], whose, action });
  // How each finding stands today, as publishing it answers.
  const stands = {};
  const published = async (name, input) => {
    const answer = await publish(D, input);
    stands[name] = answer.timing.stands;
    return answer;
  };
  id.compared = (await published('compared', { title: 'The CTO compared three coding agents and is still fixing their pull requests', summary: 'Priya Shah ran three coding agents on the billing service for two weeks and says two could not get through the monorepo build, and that she is still fixing their pull requests by hand.', kind: 'Tooling', strength: 'strong', state: 'open', usefulDays: 30, people: [{ name: 'Priya Shah' }], forRep: forRep('Priya Shah, who ran the comparison herself', 'Ask Priya Shah what the two agents that failed could not get through.'), sources: [cite(COMPARED, page.compared, 'Priya Shah says two of three agents could not get through the build.', { relation: 'employee_statement', date: day(-4), author: { name: 'Priya Shah', role: 'CTO' } })] })).id;
  id.links = (await published('links', { title: 'A documentation pull request leaves links for a follow-up', summary: 'The engineering notes say the broken documentation links are fixed and that external and dashboard links are left for later.', kind: 'Engineering work', strength: 'moderate', state: 'open', usefulDays: 21, people: [{ name: 'Owen Hale' }], forRep: forRep('Owen Hale', 'Ask which set of links to validate next.'), sources: [cite(LINKS, page.links, 'The engineering notes say some links are left for a follow-up.', { date: day(-3) })] })).id;
  id.queue = (await published('queue', { title: 'The review queue is at nine days', summary: 'The engineering pages say the review queue is at nine days and the platform team has not found a way to bring it down.', kind: 'Workload', strength: 'moderate', state: 'open', usefulDays: 30, team: 'Platform', forRep: forRep('The platform team', 'Ask what the nine-day review queue is holding up.'), sources: [cite(QUEUE, page.queue, 'The engineering pages say the review queue is at nine days.', { date: day(-5) })] })).id;
  // Two months old and judged worth thirty days: published, and no longer something a rep raises as it is.
  id.oncall = (await published('oncall', { title: 'The on-call rota moved to two-week shifts', summary: 'The engineering pages say the on-call rota moved to two-week shifts so that nobody carries the pager through a release.', kind: 'Engineering work', strength: 'weak', state: 'open', usefulDays: 30, team: 'Platform', forRep: forRep('The platform team', 'Ask how the two-week shifts are working out.'), sources: [cite(ONCALL, page.oncall, 'The engineering pages say the rota moved to two-week shifts.', { date: day(-62) })] })).id;
  assert.deepEqual(stands, { compared: 'current', links: 'current', queue: 'current', oncall: 'aged' });

  // What the tool takes: the account and a list. Each entry is a person, a note, an optional reason, and
  // what it rests on: the findings, or the addresses of posts that person wrote. Which of the two it has
  // is the server's to hold, since only the record says whose a post is (outreach-posts.test.mjs), so an
  // entry with neither parses and is refused below. There is no field for a subject line or a body, and
  // none of the first recommendation's comparison.
  const option = outreachOptionsTool.inputSchema.shape.options.element;
  assert.deepEqual([Object.keys(outreachOptionsTool.inputSchema.shape), Object.keys(option.shape), signals.OUTREACH_OPTIONS_MOST], [['domain', 'options'], ['person', 'message', 'whyNow', 'posts', 'findings'], 4]);
  const parses = (options) => outreachOptionsTool.inputSchema.safeParse({ domain: D, options }).success;
  const owen = { person: OWEN, message: note.owen, findings: [id.links] };
  assert.deepEqual(
    [parses([]), parses([owen]), parses([{ ...owen, findings: [] }]), parses([{ person: OWEN, message: note.owen }]), parses([{ ...owen, message: 'Ask Owen.' }]), parses(Array.from({ length: 5 }, () => owen)), parses(undefined)],
    [true, true, true, true, false, false, false],
  );

  // Held in code: the first comes first. With none recorded in this run there is nothing to keep others
  // beside, and nothing is saved.
  await assert.rejects(others(D, { options: [owen] }), /The first recommendation has not been recorded in this run\. Record it with recommend_outreach/);
  assert.equal(await kept(), undefined);

  // The first, as recommend_outreach records it, and then two beside it: Owen on the links, and Mira on
  // the queue with a reason to write now on the page that states it.
  await recommend(D, { person: PRIYA, message: note.priya, findings: [id.compared] });
  const first = (await readAccount(D)).outreach;
  const mira = { person: MIRA, message: note.mira, whyNow: { reason: queueReason, finding: id.queue, source: QUEUE }, findings: [id.queue, id.queue] };
  const answer = await others(D, { options: [owen, mira] });
  assert.deepEqual([answer.recorded, answer.first, answer.options.map((entry) => [entry.person, entry.findings]), answer.note], [true, PRIYA, [[OWEN, [id.links]], [MIRA, [id.queue]]], 'The page shows 3 recommendations: the first one, then these in this order.']);
  assert.deepEqual([answer.options[0].whyNowRestsOn, answer.options[1].whyNowRestsOn.finding, answer.options[1].whyNowRestsOn.url, answer.options[1].whyNowRestsOn.days], [undefined, id.queue, QUEUE, 30]);

  // Saved in the shape the first is, in the order given, in this run. The first is exactly as it was.
  const account = await readAccount(D);
  assert.deepEqual(account.outreach, first);
  assert.deepEqual(
    account.additionalOutreach.map((entry) => [entry.person, entry.message, entry.whyNow, entry.findings, entry.runId]),
    [[OWEN, note.owen, undefined, [id.links], account.run.id], [MIRA, note.mira, queueReason, [id.queue], account.run.id]],
  );
  assert.deepEqual(account.additionalOutreach[1].whyNowBasis, answer.options[1].whyNowRestsOn);

  // So each is read by the rules the first is read by: its own version to draft from, and its own reason.
  const review = await research.reviewAccount(D);
  assert.deepEqual([review.outreach.person, review.outreach.message, review.outreach.recordedInThisRun], [PRIYA, note.priya, true]);
  assert.deepEqual(review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.whyNow, typeof entry.version]), [[OWEN, note.owen, undefined, 'string'], [MIRA, note.mira, queueReason, 'string']]);
  const versions = [signals.standingOutreach(account), signals.standingOutreach(account, Date.now(), OWEN), signals.standingOutreach(account, Date.now(), MIRA)].map((entry) => entry.version);
  assert.equal(new Set(versions).size, 3);
});

test('only a real choice is kept: somebody else, on a finding a rep can raise today, and one refusal records nothing', async () => {
  const before = await kept();
  const owen = { person: OWEN, message: note.owen, findings: [id.links] };
  const refused = (options, why) => assert.rejects(signals.recommendOutreachOptions(D, { options }), why);

  // Somebody else: never the first one's person, never the same person twice, and only people on the page.
  await refused([{ person: PRIYA, message: note.owen, findings: [id.links] }], /the one for “priya-shah” was refused\. They are who the first recommendation is for/);
  await refused([owen, { ...owen, message: note.lena }], /They are named twice\. One person has one recommendation/);
  await refused([{ ...owen, person: 'nora-unlisted' }], /They are not a published person/);
  await refused([{ ...owen, person: 'nobody' }], /They are not a published person/);

  // On evidence: a finding the account publishes, and at least one a rep can raise today. A title alone,
  // or a finding whose days have run out, is not another recommendation. An aged finding can be cited
  // beside one that stands, as background.
  await refused([{ person: SAM, message: note.sam, findings: [] }], /the one for “sam-ito” was refused\. It cites no published finding a rep can raise today/);
  await refused([{ person: SAM, message: note.sam }], /It cites no published finding a rep can raise today/);
  await refused([{ person: SAM, message: note.sam, findings: [id.oncall] }], /It cites no published finding a rep can raise today/);
  await refused([{ person: SAM, message: note.sam, findings: ['invented'] }], /Not published findings: invented/);
  // A reason to write now is checked as the first one's is: the page from two months ago carries none.
  await refused([{ person: SAM, message: note.sam, whyNow: { reason: 'The rota moved to two-week shifts.', finding: id.oncall, source: ONCALL }, findings: [id.queue, id.oncall] }], /ended on \d{4}-\d{2}-\d{2}/);
  await refused([{ person: SAM, message: note.sam, whyNow: 'The rota moved to two-week shifts.', findings: [id.queue] }], /names the finding and the source it rests on/);

  // A note and never a message, and not the note another one already has.
  await refused([{ ...owen, message: 'Hi Owen, I saw the documentation links were fixed and wanted to reach out about Devin.' }], /not a message to send/);
  await refused([{ ...owen, message: 'Owen fixed the links. He owns the docs. Ask him about validation. Then ask about the dashboard.' }], /Use one or two sentences/);
  await refused([{ ...owen, message: note.priya }], /Its note is another recommendation’s, word for word/);
  await refused([owen, { person: MIRA, message: note.owen, findings: [id.queue] }], /the one for “mira-costa” was refused\. Its note is another recommendation’s, word for word/);

  // No more than four, so the page never shows more than five.
  const five = [owen, { person: MIRA, message: note.mira, findings: [id.queue] }, { person: SAM, message: note.sam, findings: [id.queue] }, { person: DANA, message: note.dana, findings: [id.queue] }, { person: LENA, message: note.lena, findings: [id.links] }];
  await refused(five, /At most 4 are kept beside the first recommendation/);

  // Every refusal above left the list as it was, also the ones that came after an entry that passed.
  await refused([{ person: MIRA, message: note.mira, findings: [id.queue] }, { person: SAM, message: note.sam, findings: [id.oncall] }], /Nothing was recorded, because the one for “sam-ito” was refused\. .* Correct it or leave it out, and call this again with every one you keep\./);
  assert.deepEqual(await kept(), before);

  // Four is the most, each on a finding that stands, and the order kept is the order given: a call
  // replaces the list whole.
  const first = (await readAccount(D)).outreach;
  const four = await others(D, { options: [five[1], { ...five[2], findings: [id.oncall, id.queue] }, five[3], five[4]] });
  assert.equal(four.note, 'The page shows 5 recommendations: the first one, then these in this order.');
  assert.deepEqual((await kept()).map((entry) => [entry.person, entry.findings]), [[MIRA, [id.queue]], [SAM, [id.oncall, id.queue]], [DANA, [id.queue]], [LENA, [id.links]]]);
  await others(D, { options: [owen, five[1]] });
  assert.deepEqual((await kept()).map((entry) => entry.person), [OWEN, MIRA]);
  // The first recommendation was never touched by any of it.
  assert.deepEqual((await readAccount(D)).outreach, first);

  // None is an answer of its own. It keeps none, and the record is as one that never had any.
  const none = await others(D, { options: [] });
  assert.deepEqual([none.recorded, none.options, none.first, none.note], [true, [], undefined, 'No other recommendation is kept. The page shows the first one alone.']);
  const cleared = await readAccount(D);
  assert.deepEqual(['additionalOutreach' in cleared, cleared.outreach], [false, first]);
});

test('they are recorded inside a research run, and a refresh keeps the earlier ones until it records its own', async () => {
  const owen = { person: OWEN, message: note.owen, findings: [id.links] };
  await others(D, { options: [owen] });
  await close(D);
  // With no run open nothing is recorded and nothing is cleared.
  await assert.rejects(others(D, { options: [] }), /No research run is open for options\.example\.com/);
  await assert.rejects(others(D, { options: [owen] }), /No research run is open for options\.example\.com/);
  assert.deepEqual((await kept()).map((entry) => entry.person), [OWEN]);

  // A refresh opens another run. What the earlier run kept is still on the record, and the first
  // recommendation is the earlier run's until this one records it again, so nothing new is kept beside it.
  await admit(D);
  const run = (await readAccount(D)).run.id;
  assert.deepEqual([(await research.reviewAccount(D)).outreach.recordedInThisRun, (await kept()).map((entry) => [entry.person, entry.runId === run])], [false, [[OWEN, false]]]);
  await assert.rejects(others(D, { options: [{ person: MIRA, message: note.mira, findings: [id.queue] }] }), /The first recommendation has not been recorded in this run/);
  assert.deepEqual((await kept()).map((entry) => entry.person), [OWEN]);

  // An unfinished follow-up alone cannot displace Priya's firsthand finding.
  await assert.rejects(recommend(D, owen), /first-hand account/);
  const mira = { person: MIRA, message: note.mira, findings: [id.queue] };
  await recommend(D, {
    ...mira,
    lead: {
      finding: id.queue,
      setAside: [{ finding: id.compared, ground: 'team_blocker', source: QUEUE, because: queueReason }],
    },
  });
  await assert.rejects(others(D, { options: [mira] }), /They are who the first recommendation is for/);
  await others(D, { options: [{ person: PRIYA, message: note.priya, findings: [id.compared] }] });
  const account = await readAccount(D);
  assert.deepEqual([account.outreach.person, account.additionalOutreach.map((entry) => [entry.person, entry.runId])], [MIRA, [[PRIYA, run]]]);
  await close(D);
});

test('the account agent has the tool and is told when to call it', () => {
  const agentDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'agent');
  const read = (...parts) => readFileSync(join(agentDir, ...parts), 'utf8');
  // Its own file beside the first one's, taking its words and its input from where the first one's are.
  assert.ok(existsSync(join(agentDir, 'tools', 'recommend_outreach.ts')));
  const tool = read('tools', 'recommend_outreach_options.ts');
  assert.match(tool, /description: outreachOptionsTool\.description/);
  assert.match(tool, /inputSchema: outreachOptionsTool\.inputSchema/);
  assert.match(tool, /execute: \(\{ domain, options \}\) => recommendOutreachOptions\(domain, \{ options \}\)/);
  // The tool says what each is, that none is a complete answer, and that the first is never changed.
  for (const said of [/never the one `recommend_outreach` named/, /at least one published finding whose `timing` is `current` or `due`/, /call it with an empty list/, /Never add one to fill the list/, /It never changes the first recommendation/]) assert.match(outreachOptionsTool.description, said);

  const root = read('instructions.md');
  const section = root.slice(root.indexOf('## Other recommendations'), root.indexOf('## Outreach drafts, only when the rep asks'));
  assert.ok(root.indexOf('## Recommended outreach') < root.indexOf('## Other recommendations') && section.length > 0);
  assert.match(root, /The account’s overview leads with one recommendation, and `recommend_outreach` is what writes it\. Once it has answered, in the same step of the run, call `recommend_outreach_options`/);
  for (const said of [/Call it once in every research run, after `recommend_outreach` has answered and before you answer the rep/, /\*\*The first stays the first\.\*\*/, /The same question put to a second person is not a choice/, /\*\*None is the usual answer\.\*\*/, /Never add one to reach a number/, /\*\*Strongest first\.\*\*/, /Call it also when the answer is none/]) assert.match(section, said);
  // The first recommendation's own step and tool are as they were.
  assert.match(root, /5\. Call `recommend_outreach`\./);
  assert.deepEqual(Object.keys(signalTools.recommend_outreach.inputSchema.shape).slice(0, 5), ['domain', 'person', 'message', 'whyNow', 'findings']);
});
