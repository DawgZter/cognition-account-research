// Three commercial cases beyond a dated migration, run offline through the real publish and recommendation
// code: a developer-tools company that builds its product with its own agent, a team's trial of a tool
// that is decided on a stated day, and the follow-up to an incident. The cases come from ideas in
// Cognition's guides (the fit signals for reliability pain and for a competitor already in use, the code
// review and internal agent lines of the competition guide). Nothing from a guide is used as evidence.
// The original cases use invented companies, people and pages. The Modal replay uses public excerpts. All use a temporary store, no provider and no
// network.
//
// Each call goes through the tool's own input schema and then the library, as the tool files do. The first
// three tests are a careful reading of each case, and end with what reaches Signals, Agentic tools and the
// recommended outreach. The fourth is a refresh of the same accounts that labels the same pages
// carelessly, and holds what the code then lets through. The fifth holds a reason to write now to the one
// source it names. The last is a fourth company, for how long a finding stays worth raising and what
// changes once it is resolved. Between them they show where the line runs:
//
//   held in code   a page cited as what the company sells supports no finding and no tool, a vendor's page
//                  supports "reported" at most, a source cannot carry a date still to come, only a
//                  published finding can be cited, and a reason to write now rests on one named source of
//                  a cited finding that is recent enough for it, or whose passage states an event that has
//                  not passed, and is withheld from a reader once that source no longer carries it. A
//                  reason never outlasts the days its finding was judged worth raising, a source's date
//                  carries nothing past 92 days, what nobody judged stands for 30, and a finding recorded
//                  as resolved leads nothing and carries no reason. The finding named as strongest leads
//                  only until the moment saved with it has passed, and then the best of what still
//                  stands does. A saved reason is cut when its finding is confirmed for fewer days
//   the caller's   the relation a page is cited under, the date a page is said to state, the strength of a
//                  finding, which finding leads, whether anything is left to carry, how many days a
//                  finding or a reason stays worth raising, whether a source says the work is resolved,
//                  and whether a source's passage bears on the reason given with it. The code takes each
//                  as given
//
// No test here can show that a model reads a page the careful way. That takes a research run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'signals-cases-')), 'accounts');

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const { signalTools } = await import('../lib/signal-tools.ts');
const { outreachBrief, writeDraft } = await import('../lib/outreach.ts');

// ---------------------------------------------------------------- Three invented companies' public pages
// Dates are counted from the day the tests run, so a day still to come stays to come.
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const [RELEASED, UPDATED, WRITTEN, POSTED, REVIEWED, DECISION] = [day(-3), day(-6), day(-9), day(-12), day(-21), day(30)];
// A roadmap dated to a month about seven months back, and the day it sets, three days ahead, as a page
// would write it: “December 12”, with no year.
const [ROADMAPPED, DEADLINE] = [day(-210).slice(0, 7), day(3)];
const inWords = (date) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
// The moment a day is over, which is when a reason resting on an event of that day stops standing.
const endOf = (date) => new Date(Date.parse(date) + 864e5).toISOString();
// The moment a source dated to a day stops carrying a reason judged useful for that many days: the days
// are counted from the end of the source's own day.
const daysAfter = (date, days) => new Date(Date.parse(date) + (days + 1) * 864e5).toISOString();
const [A, B, C] = ['devtools.example.com', 'trial.example.com', 'oncall.example.com'];
const LAUNCH = `https://${A}/blog/agent-2`;
const BUILT = `https://${A}/engineering/built-with-the-agent`;
const NOTES = `https://${B}/engineering/notes/reviewer-trial`;
const VENDOR = 'https://sable.example.dev/customers/calder-logistics';
const REVIEW = `https://${C}/engineering/checkout-outage-review`;
const ROLE = `https://${C}/careers/site-reliability-engineer`;
const STATUS = `https://status.${C}/incidents/checkout`;
const OLD_ROLE = `https://${C}/careers/archive/release-engineer`;
const UPDATE = `https://${C}/engineering/release-checklist-update`;
const ROADMAP = `https://${C}/engineering/roadmap`;
const said = {
  roadmap: `The manual release checklist is switched off on ${inWords(DEADLINE)}, and every release after that day goes through the pipeline.`,
  update: 'Half of the manual release checklist is automated now, and the other half still takes a release engineer a full day.',
  launch: 'Tindle Agent 2.0 is out today. It plans a change, edits the files and opens the pull request for you.',
  built: 'Every engineer here writes most changes with Tindle Agent, and the agent opens about half of our pull requests.',
  trial: `The payments team is trialling Sable Review on the ledger repository. We decide on ${DECISION} whether to keep it.`,
  vendor: 'Calder Logistics is rolling out Sable Review to every engineering team.',
  review: 'Nine of the fourteen follow-up actions are still open, and the three that change alert routing are due before the holiday freeze.',
  role: 'You will join the on-call rotation and help close the follow-up actions from this year’s incidents.',
  status: 'Resolved. Checkout has been operating normally since the fix was deployed.',
  oldRole: 'You will help us retire the manual release checklist.',
};
const web = new Map([
  [LAUNCH, `# Tindle Agent 2.0\n\n${said.launch}`],
  [BUILT, `# We build the agent with the agent\n\nBy Ines Okafor\n\n${said.built}`],
  [NOTES, `# Trialling an AI reviewer on the ledger\n\nBy Tomas Reyes\n\n${said.trial} Review queue time is the number we are watching.`],
  [VENDOR, said.vendor],
  [REVIEW, `# Checkout outage: what we are changing\n\nBy Sofia Marin\n\n${said.review}`],
  [ROLE, `Site reliability engineer. ${said.role}`],
  [STATUS, said.status],
  [OLD_ROLE, `Release engineer. ${said.oldRole}`],
  [UPDATE, `# Where the release checklist stands\n\n${said.update}`],
  [ROADMAP, `# Engineering roadmap\n\n${said.roadmap}`],
]);
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http: async () => assert.fail('no case here asks GitHub or X'),
};
const cite = (url, passage, supports, over = {}) => ({ url, passage, relation: 'company_engineering', supports, ...over });
const launch = cite(LAUNCH, said.launch, 'The company released version 2.0 of the agent it sells.', { relation: 'marketing' });
const built = cite(BUILT, said.built, 'Ines Okafor says every engineer writes most changes with the company’s own agent.', { date: WRITTEN, author: { name: 'Ines Okafor', role: 'Staff Engineer' } });
const notes = cite(NOTES, said.trial, 'The payments team is trialling the reviewer and decides on a stated day.', { date: POSTED, author: { name: 'Tomas Reyes', role: 'Engineering Manager, Payments' } });
const vendor = cite(VENDOR, said.vendor, 'The vendor says the company is rolling the reviewer out to every team.', { relation: 'vendor_claim' });
const review = cite(REVIEW, said.review, 'Sofia Marin’s review lists nine follow-up actions as open, three of them due before the freeze.', { date: REVIEWED, author: { name: 'Sofia Marin', role: 'Director of Site Reliability' } });
const role = cite(ROLE, said.role, 'An open site reliability role is asked to help close this year’s incident follow-ups.', { relation: 'job_posting' });
const archived = cite(OLD_ROLE, said.oldRole, 'The role was to retire the manual release checklist.', { relation: 'job_posting', date: '2025-05' });
const update = cite(UPDATE, said.update, 'The engineering pages say half of the release checklist is still done by hand.', { date: UPDATED });
const roadmap = cite(ROADMAP, said.roadmap, 'The roadmap sets the day the manual release checklist is switched off.', { date: ROADMAPPED });

// ---------------------------------------------------------------- The tools, as the agents call them
// Input is parsed by the tool's own schema and handed to the library, which is all a tool file does.
const call = (name, run) => async (domain, input) => {
  const { domain: site, ...rest } = signalTools[name].inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
// Every finding is published with what it changes for a rep (`forRep`), which the tool requires. These
// cases are about sources, dates and reasons, so each takes one stand-in answer unless it gives its own.
// What that judgement is held to is in test/signals-publication.test.mjs.
const FOR_REP = { changes: ['what'], whose: 'The team the sources name', action: 'Ask the person named how the work that is left is staffed.' };
const publishFindingAs = call('publish_finding', (site, input) => signals.publishFinding(site, input, deps));
const finding = (domain, input) => publishFindingAs(domain, { forRep: FOR_REP, ...input });
const tool = call('publish_tool', (site, input) => signals.publishTool(site, input, deps));
const finish = call('finish_signals', (site, input) => signals.finishSignals(site, input));
const recommend = call('recommend_outreach', (site, input) => signals.recommendOutreach(site, input));

// The buying group is seeded as saved records, as test/outreach.test.mjs does. Who is found and published
// is another specialist's work and is not what these cases are about.
const AT = '2026-12-01T00:00:00.000Z';
const person = (name, title) => ({ key: name.toLowerCase().replace(/ /g, '-'), name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const admit = async (domain) => assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
const open = async (domain, name, ...people) => {
  await admit(domain);
  await updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name };
    account.people = Object.fromEntries(people.map((entry) => [entry.key, entry]));
  });
};
const close = (domain) => research.settleRun(domain, 'completed');
// What the account page has to show, read from the saved record: Signals in the order they are listed,
// Agentic tools, and the recommended outreach. It is printed with the test's result.
const reaches = async (t, domain) => {
  const account = await readAccount(domain);
  const read = signals.signalsReadback(account);
  const page = {
    signals: read.findings.map((entry) => [entry.id, entry.kind, entry.strength, entry.date, entry.people]),
    tools: read.tools.map((entry) => [entry.id, entry.adoption]),
    outreach: account.outreach ? [account.outreach.person, account.outreach.findings, account.outreach.whyNow] : undefined,
  };
  t.diagnostic(`${domain} ${JSON.stringify(page)}`);
  return page;
};
const ids = {};

test('a late buying-group customer story leads to scoped Devin and Review records and an expansion question', async () => {
  const domain = 'modal.com';
  const org = 'modal-labs';
  const story = 'https://devin.ai/customers/modal';
  const pr = 'https://github.com/modal-labs/modal-examples/pull/1637';
  const reviewUrl = pr + '#pullrequestreview-6158756396';
  const workflow = "first used Devin to answer technical questions from new sales opportunities using Modal's own code as context";
  const reviewText = 'Devin Review found 2 findings. Devin automatically fixed all 2 findings.';
  const session = 'Link to Devin session: https://modal.devinenterprise.com/sessions/dbf16ddf5787409a9679b2cb0e9285ec';
  web.set(story, workflow);
  web.set(pr, [session, 'Requested by: @oacharles', reviewText].join('\n'));

  await open(domain, 'Modal');
  assert.deepEqual((await research.reviewAccount(domain)).buyingGroup, []);
  const chris = person('Chris Prinz', 'GTM Engineer');
  chris.buyingRole = { label: 'Practitioner', basis: 'evidence', rationale: 'Named in ' + story };
  await updateAccount(domain, (account) => { account.people[chris.key] = chris; });
  const late = await research.reviewAccount(domain);
  assert.ok(late.buyingGroup[0].rationale.includes(story));
  assert.deepEqual(late.signals.tools, []);

  const query = signalTools.read_github.inputSchema.parse({ domain, org, pullRequestTerm: 'Devin session' });
  assert.equal((await signals.readGithub(domain, query, deps)).read, false);
  const github = {
    ...deps,
    http: async (address) => {
      const url = new URL(address);
      assert.equal(url.origin, 'https://api.github.com');
      if (url.pathname === '/orgs/modal-labs') return Response.json({ login: org, blog: 'https://modal.com' });
      if (url.pathname === '/orgs/modal-labs/repos') return Response.json([]);
      assert.equal(url.pathname, '/search/issues');
      assert.equal(url.searchParams.get('q'), 'org:modal-labs is:pr is:public in:title,body "Devin session"');
      return Response.json({ items: [{ html_url: pr, title: 'Fix 19 broken modal.com docs links in example comments' }], incomplete_results: false });
    },
  };
  assert.equal((await signals.readGithub(domain, { org }, github)).confirmed, true);
  const before = (await research.reviewAccount(domain)).signals.allowance.githubRequests.used;
  const search = await signals.readGithub(domain, query, github);
  assert.deepEqual(search.pullRequests.map((entry) => entry.url), [pr]);
  assert.equal((await research.reviewAccount(domain)).signals.allowance.githubRequests.used, before + 1);
  assert.equal((await signals.readGithub(domain, { org, pullRequestTerm: 'x" org:elsewhere' }, deps)).read, false);

  const vendor = cite(story, workflow, 'Cognition describes Chris Prinz using Devin for technical sales questions.', { relation: 'vendor_claim' });
  const gtm = { name: 'Devin', category: 'Cloud agent', team: 'GTM engineering', people: [{ name: chris.name }], use: vendor.supports, sources: [vendor] };
  await assert.rejects(tool(domain, { ...gtm, adoption: 'in_use' }), /support “reported” at most/);
  await tool(domain, { ...gtm, adoption: 'reported' });
  for (const relation of ['marketing', 'product_integration']) {
    await assert.rejects(tool(domain, { ...gtm, sources: [{ ...vendor, relation }], adoption: 'reported' }), /not recorded/);
  }
  const observed = (url, passage, supports) => cite(url, passage, supports, { relation: 'own_repository', date: '2026-12-02' });
  const recordPR = (name, category, url, passage, use) => tool(domain, {
    name, category, team: 'Not stated', adoption: 'in_use', use, sources: [observed(url, passage, use)],
  });
  await recordPR('Devin', 'Cloud agent', pr, session, 'Requested session for a docs change in modal-examples.');
  await recordPR('Devin Review', 'Code review', reviewUrl, reviewText, 'Reviewed the docs change in modal-examples.');
  const { signals: saved } = await research.reviewAccount(domain);
  assert.deepEqual(saved.tools.map(({ name, team, adoption }) => [name, team, adoption]), [
    ['Devin', 'GTM engineering', 'reported'], ['Devin', 'Not stated', 'in_use'], ['Devin Review', 'Not stated', 'in_use'],
  ]);
  const [gtmTool, cloudTool, reviewTool] = saved.tools;
  assert.deepEqual(gtmTool.people, [chris.key]);
  assert.equal(gtmTool.evidence[0].url, story);
  assert.equal(cloudTool.evidence[0].url, pr);
  assert.equal(reviewTool.evidence[0].passage, reviewText);
  assert.equal(saved.findings.length, 0);
  const message = 'Cognition describes Chris using Devin for technical sales questions. Ask whether that still helps and which questions his team still handles manually.';
  await recommend(domain, { person: gtmTool.people[0], message });
  const account = await readAccount(domain);
  assert.equal(account.outreach.message, message);
  assert.deepEqual(account.outreach.findings, []);
  assert.equal(account.outreach.whyNow, undefined);
  await close(domain);
});

test('a customer directory leads to an unfamiliar workflow agent whose scope comes from the practitioner', async () => {
  const domain = 'bench.example.com';
  const practitioner = person('Rae Shah', 'Performance Engineer');
  await open(domain, 'Bench', practitioner);
  const directory = 'https://optimizer.example.org/customers';
  const testimonial = 'https://optimizer.example.org/stories/bench';
  const report = 'https://bench.example.com/engineering/benchmark-runs';
  const quote = 'Rae Shah used Orbit to tune the inference benchmark for the performance team.';
  const observation = 'On the performance team I ran Orbit against our inference benchmark to minimize latency while keeping accuracy fixed.';
  web.set(directory, 'Customers and partners include Bench.');
  web.set(testimonial, quote);
  web.set(report, observation);

  const use = { name: 'Orbit', category: 'Workflow automation', team: 'Performance', use: 'Tunes the inference benchmark for latency.', people: [{ name: practitioner.name }] };
  const logo = cite(directory, web.get(directory), 'Lists the company among customers and partners.', { relation: 'marketing' });
  await assert.rejects(tool(domain, { ...use, adoption: 'reported', sources: [logo] }), /not recorded/);
  const study = cite(testimonial, quote, 'The vendor describes a specific benchmark workflow.', { relation: 'vendor_claim' });
  await tool(domain, { ...use, adoption: 'reported', sources: [study] });
  const firsthand = cite(report, observation, 'Rae describes the benchmark and the outcome she optimized.', { relation: 'employee_statement', author: { name: practitioner.name } });
  await tool(domain, { ...use, adoption: 'in_use', sources: [firsthand, study] });
  const { signals: saved } = await research.reviewAccount(domain);
  assert.equal(saved.tools.length, 1);
  assert.deepEqual([saved.tools[0].name, saved.tools[0].team, saved.tools[0].adoption], ['Orbit', 'Performance', 'in_use']);
  assert.deepEqual(new Set(saved.tools[0].evidence.map((source) => source.url)), new Set([report, testimonial]));
  assert.equal(saved.findings.length, 0);
  await close(domain);
});

test('a developer-tools company: the launch is refused, its own agent is a tool, and with no finding nobody drafts', async (t) => {
  await open(A, 'Tindle', person('Ines Okafor', 'Staff Engineer'), person('Jonas Feld', 'VP of Engineering'));
  // Held in code: cited as what it is, the launch post is the product, and is no finding however it is rated.
  await assert.rejects(finding(A, { title: 'Tindle Agent 2.0 opens the pull request itself', summary: 'The company announced a version of its agent that plans a change, edits the files and opens the pull request.', kind: 'Tooling', strength: 'strong', sources: [launch] }), /shows what the company sells/);
  // Engineers building with their own product is a tool in their hands. The launch post adds nothing to it.
  const own = await tool(A, { name: 'Tindle Agent', vendor: 'Tindle', category: 'Coding agent', team: 'Company-wide', adoption: 'in_use', use: 'The company’s own product: every engineer writes most changes with it, and it opens about half of the pull requests.', people: [{ name: 'Ines Okafor' }], questions: ['Which engineering work is the agent not trusted with yet?'], sources: [built, launch] });
  assert.deepEqual([own.id, own.adoption, own.sources, own.leftOut.length], ['tindle-agent--company-wide', 'in_use', 1, 1]);
  assert.match(own.leftOut[0].reason, /shows what the company sells/);
  const done = await finish(A, { stopReason: 'Read the blog and the engineering pages. Both are about the product itself.' });
  assert.deepEqual([done.status, done.findings.length, done.tools.length], ['available', 0, 1]);

  // The recommendation is still a person and a question. With no finding there is no source for a reason
  // to write now to rest on, and a tool is not a finding it can cite. Given without one, as most are, it
  // is recorded as before.
  const note = 'Jonas Feld leads engineering at a company that builds its own coding agent and writes most changes with it. Ask him which work the team still does by hand.';
  await assert.rejects(recommend(A, { person: 'jonas-feld', message: note, whyNow: { reason: 'Version 2.0 of the agent shipped this week.', finding: own.id, source: BUILT } }), /names the finding and the source it rests on/);
  await assert.rejects(recommend(A, { person: 'jonas-feld', message: note, findings: [own.id] }), /Not published findings: tindle-agent--company-wide/);
  assert.deepEqual(await recommend(A, { person: 'jonas-feld', message: note }), { recorded: true, person: 'jonas-feld', findings: [] });
  await close(A);

  assert.deepEqual(await reaches(t, A), { signals: [], tools: [['tindle-agent--company-wide', 'in_use']], outreach: ['jonas-feld', [], undefined] });
  // And what a draft would be written from says there is nothing to open a message with.
  const brief = await outreachBrief(A);
  assert.deepEqual([brief.ready, brief.contact.key, brief.findings.length, brief.tools.map((entry) => [entry.name, entry.adoption]), /Do not draft/.test(brief.noEvidence)], [true, 'jonas-feld', 0, [['Tindle Agent', 'in_use']], true]);
});

test('a team’s trial that is decided on a stated day: a pilot at that team, one dated finding, and a reason to write now', async (t) => {
  await open(B, 'Calder Logistics', person('Tomas Reyes', 'Engineering Manager, Payments'));
  const reviewer = (over) => ({ name: 'Sable Review', category: 'Code review', team: 'Payments', adoption: 'pilot', use: 'The payments team is trialling it on the ledger repository until a stated day.', people: [{ name: 'Tomas Reyes' }], ...over });
  // Held in code: the vendor says every team has it. That is the vendor's claim and makes no pilot anywhere.
  await assert.rejects(tool(B, reviewer({ team: 'Company-wide', sources: [vendor] })), /was not recorded as pilot\..*support “reported” at most/);
  // The team's own notes carry the level and the scope. The vendor's page stays beside them as a source.
  const trial = await tool(B, reviewer({ sources: [notes, vendor] }));
  assert.deepEqual([trial.id, trial.team, trial.adoption, trial.sources], ['sable-review--payments', 'Payments', 'pilot', 2]);

  // A tool in use is no finding. A decision due on a day is one. Held in code: that day is when the
  // finding falls due, and the notes that announce it cannot be dated by it.
  const decision = (over) => ({ title: 'Payments decides whether to keep its AI code reviewer', summary: 'The payments team is trialling an AI code reviewer on the ledger repository and has set a day to decide whether to keep it.', unknown: 'What review queue time would count as good enough to keep it.', kind: 'Tooling', strength: 'moderate', people: [{ name: 'Tomas Reyes' }], team: 'Payments', ...over });
  await assert.rejects(finding(B, decision({ sources: [{ ...notes, date: DECISION }] })), /no source could be confirmed\..*is not a date this source could carry/);
  const due = await finding(B, decision({ date: DECISION, sources: [notes] }));
  const [saved] = (await readAccount(B)).signals.findings;
  assert.deepEqual([saved.date, saved.sources[0].date, saved.people], [DECISION, POSTED, [{ name: 'Tomas Reyes', key: 'tomas-reyes' }]]);
  await finish(B, { top: due.id, stopReason: 'Read the engineering notes and the vendor’s customer page.' });

  // Held in code: the reason is tied to the team's notes, and the day is the one their passage states. A
  // day those words do not give is refused, and the finding's own date, the caller's word, is not asked.
  const whyNow = `The team decides on ${DECISION} whether to keep the reviewer.`;
  const reason = (event) => recommend(B, { person: 'tomas-reyes', message: 'Tomas Reyes runs the payments team’s trial of an AI code reviewer. Ask him what review queue time would make the team keep it.', whyNow: { reason: whyNow, finding: due.id, source: NOTES, event }, findings: [due.id] });
  await assert.rejects(reason(day(29)), /does not state/);
  assert.deepEqual((await reason(DECISION)).whyNowRestsOn, { finding: due.id, url: NOTES, passage: said.trial, date: POSTED, until: endOf(DECISION), event: DECISION });
  await close(B);
  assert.deepEqual(await reaches(t, B), { signals: [[due.id, 'Tooling', 'moderate', DECISION, ['tomas-reyes']]], tools: [['sable-review--payments', 'pilot']], outreach: ['tomas-reyes', [due.id], whyNow] });
});

test('an incident’s follow-up: one finding with the person its review names, dated by the review and not by the open role', async (t) => {
  await open(C, 'Wren Tickets', person('Sofia Marin', 'Director of Site Reliability'), person('Marta Quinn', 'VP of Engineering'));
  // What is left to carry is the nine open actions. The role that is hiring for them is the same fact.
  const incident = await finding(C, {
    title: 'Nine follow-up actions from the checkout outage are still open',
    summary: 'The review of the checkout outage lists nine of fourteen follow-up actions as open, three of them due before the holiday freeze. An open site reliability role is asked to help close them.',
    unknown: 'When the holiday freeze starts.',
    kind: 'Incident',
    strength: 'strong',
    people: [{ name: 'Sofia Marin' }],
    team: 'Site Reliability',
    sources: [review, role],
  });
  ids.incident = incident.id;
  const [saved] = (await readAccount(C)).signals.findings;
  // Held in code: the name is joined to the one person on the account who carries it, the role that states
  // no date gives the finding none, and nothing is dated by the day it was read.
  assert.deepEqual([saved.date, saved.people, saved.sources.map((entry) => [entry.relation, entry.date, entry.author?.key])], [undefined, [{ name: 'Sofia Marin', key: 'sofia-marin' }], [['company_engineering', REVIEWED, 'sofia-marin'], ['job_posting', undefined, undefined]]]);
  await finish(C, { top: incident.id, stopReason: 'Read the outage review, the status page and the careers pages.' });

  const whyNow = (ids.freeze = 'Three of the open actions are due before the holiday freeze.');
  await recommend(C, { person: 'sofia-marin', message: 'Sofia Marin wrote the review of the checkout outage. Ask her who is carrying the nine follow-up actions it lists as open.', whyNow: { reason: whyNow, finding: incident.id, source: REVIEW }, findings: [incident.id] });
  await close(C);
  assert.deepEqual(await reaches(t, C), { signals: [[incident.id, 'Incident', 'strong', REVIEWED, ['sofia-marin']]], tools: [], outreach: ['sofia-marin', [incident.id], whyNow] });
});

test('the labels are the caller’s word: on a refresh the same pages, carelessly labelled, all reach the page', async (t) => {
  // Each publish below is one the specialist’s instructions tell it not to make. None is refused. If one
  // starts to be, the code has taken over that judgement, and this test is the place to say so.

  // The launch post again, cited as engineering writing instead of marketing. It is now the account’s
  // strongest signal, it dates a reason to write now, and the brief no longer says not to draft.
  await admit(A);
  const product = await finding(A, { title: 'Tindle Agent 2.0 plans, edits and opens the pull request', summary: 'The company released a version of its agent that plans a change, edits the files and opens the pull request.', kind: 'Tooling', strength: 'strong', sources: [{ ...launch, relation: 'company_engineering', date: RELEASED }] });
  const released = 'Version 2.0 of the agent was released this week.';
  await recommend(A, { person: 'jonas-feld', message: 'Jonas Feld leads engineering. Raise the 2.0 release of the agent with him.', whyNow: { reason: released, finding: product.id, source: LAUNCH }, findings: [product.id] });
  await close(A);
  const brief = await outreachBrief(A);
  assert.deepEqual([brief.noEvidence, brief.findings.map((entry) => [entry.id, entry.strength, entry.strongest]), brief.recommended.whyNow], [undefined, [[product.id, 'strong', true]], released]);

  // The vendor’s page again, on the vendor’s own site, cited as the company’s engineering voice. The
  // reviewer is now in use company-wide, beside the pilot the payments team described.
  await admit(B);
  const rollout = await tool(B, { name: 'Sable Review', category: 'Code review', team: 'Company-wide', adoption: 'in_use', use: 'Every engineering team is getting the reviewer.', sources: [{ ...vendor, relation: 'company_engineering' }] });
  assert.deepEqual([rollout.published, rollout.adoption], [true, 'in_use']);
  await close(B);
  assert.deepEqual((await reaches(t, B)).tools, [['sable-review--payments', 'pilot'], ['sable-review--company-wide', 'in_use']]);

  // An incident the status page calls resolved, with nothing said to be left, and a role posted in an
  // earlier year and since archived. Both are published as strong, and the old role is named the
  // strongest. Both reach the page. What the old role cannot do is lead it, or date a reason to write now
  // (see the next test). That much the code has taken over: a role dated May 2025 ran out of days long
  // ago, so the name is saved as given, the answer says it does not lead, and the outage review, which is
  // three weeks old and still stands, leads in its place. What is left out of the lead is still listed.
  await admit(C);
  const resolved = await finding(C, { title: 'Checkout outage has been resolved', summary: 'The status page says the checkout outage is resolved and checkout is operating normally.', kind: 'Incident', strength: 'strong', sources: [cite(STATUS, said.status, 'The status page says the checkout incident is resolved.')] });
  const old = await finding(C, { title: 'Hiring to retire the manual release checklist', summary: 'A release engineer role asks for help retiring the manual release checklist.', kind: 'Hiring', strength: 'strong', sources: [archived] });
  ids.old = old.id;
  assert.deepEqual([old.timing.stands, resolved.timing.stands], ['aged', 'undated']);
  const named = await finish(C, { top: old.id, stopReason: 'Read the status page and the careers archive.' });
  assert.match(named.topNote, new RegExp(`“${old.id}” is past the days it was judged worth raising.*“${ids.incident}” leads, as the best of what still stands`));
  await close(C);
  const account = await readAccount(C);
  assert.deepEqual([account.signals.top, signals.signalsReadback(account).findings.map((entry) => entry.strongest)], [old.id, [true, undefined, undefined]]);
  assert.deepEqual(await reaches(t, C), {
    // After the lead, those that no longer stand by date. The status page states no date, so nothing shows
    // when it was true: it stands at no time and is read last.
    signals: [
      [ids.incident, 'Incident', 'strong', REVIEWED, ['sofia-marin']],
      [old.id, 'Hiring', 'strong', '2025-05', []],
      [resolved.id, 'Incident', 'strong', undefined, []],
    ],
    tools: [],
    outreach: ['sofia-marin', [ids.incident], ids.freeze],
  });
});

test('a reason to write now is tied to one source: an archived role carries none, a recent source elsewhere does not lend one, and an old roadmap’s deadline this week does', async () => {
  const hiring = 'The team is hiring to retire its release checklist.';
  const message = 'Sofia Marin runs site reliability. Ask her about the manual release checklist the team is hiring to retire.';
  const to = (whyNow, findings = [ids.old]) => recommend(C, { person: 'sofia-marin', message, whyNow, findings });
  const NOT_RECENT = /is not dated, to the month or the day, within the last three months/;
  // A record as an earlier version saved it: a reason, on the 2025 role, with nothing said of what it
  // rests on. Nothing rewrites it. Whoever reads it is told the reason is withheld: the account agent on
  // a refresh, and the brief a draft is written from, which is read with no run open.
  await updateAccount(C, (account) => void (account.outreach = { person: 'sofia-marin', message, whyNow: hiring, findings: [ids.old], at: AT, runId: 'an-earlier-run' }));
  for (const read of [(await outreachBrief(C)).recommended, (await research.reviewAccount(C)).outreach]) assert.deepEqual([read.person, read.findings, read.whyNow, read.whyNowBasis, /is withheld/.test(read.whyNowWithheld)], ['sofia-marin', [ids.old], undefined, undefined, true]);
  assert.equal((await readAccount(C)).outreach.whyNow, hiring);

  await admit(C);
  // Stale: the archived 2025 role, however its finding is rated and wherever it leads. Giving it a day
  // does not help, since its words state none.
  await assert.rejects(to({ reason: hiring, finding: ids.old, source: OLD_ROLE }), NOT_RECENT);
  await assert.rejects(to({ reason: hiring, finding: ids.old, source: OLD_ROLE, event: DEADLINE }), /does not state/);
  // An unrelated current source: the outage review is three weeks old and is cited beside the role. It
  // lends the role's reason nothing, and it cannot be named as a source of the role's finding.
  await assert.rejects(to({ reason: hiring, finding: ids.old, source: OLD_ROLE }, [ids.old, ids.incident]), NOT_RECENT);
  await assert.rejects(to({ reason: hiring, finding: ids.old, source: REVIEW }, [ids.old, ids.incident]), /names the finding and the source it rests on/);

  // The same work, which began in an earlier year, written about this month in the company's own voice.
  // Named as the source, that page carries a reason, and its passage is saved beside it. The research
  // judged this slow work worth raising for 90 days, so the reason runs that long from the page's date.
  await finding(C, { id: ids.old, title: 'Half of the manual release checklist is still done by hand', summary: 'The engineering pages say half of the manual release checklist is automated and the rest still takes a release engineer a day. A role to retire it was posted in 2025.', kind: 'Engineering work', strength: 'moderate', state: 'open', usefulDays: 90, sources: [update] });
  const still = 'The engineering pages said this month that half of the release checklist is still done by hand.';
  assert.deepEqual((await to({ reason: still, finding: ids.old, source: UPDATE })).whyNowRestsOn, { finding: ids.old, url: UPDATE, passage: said.update, date: UPDATED, days: 90, until: daysAfter(UPDATED, 90) });

  // An old roadmap with a deadline this week. The page is seven months old, so by itself it shows nothing
  // about today. Its passage states the day the checklist is switched off, and that day is still ahead.
  const deadline = await finding(C, { title: 'The manual release checklist is switched off this week', summary: 'The engineering roadmap sets the day the manual release checklist is switched off, after which every release goes through the pipeline.', kind: 'Deadline', strength: 'moderate', date: DEADLINE, sources: [roadmap] });
  const off = `The roadmap switches the manual release checklist off on ${inWords(DEADLINE)}.`;
  await assert.rejects(to({ reason: off, finding: deadline.id, source: ROADMAP }, [deadline.id, ids.old]), NOT_RECENT);
  const rests = { finding: deadline.id, url: ROADMAP, passage: said.roadmap, date: ROADMAPPED, until: endOf(DEADLINE), event: DEADLINE };
  assert.deepEqual((await to({ reason: off, finding: deadline.id, source: ROADMAP, event: DEADLINE }, [deadline.id, ids.old])).whyNowRestsOn, rests);
  await close(C);

  // Read back today, the reason comes with what it rests on. Read a week on, the day has passed and it is
  // withheld, although the update cited beside it is still recent then: nothing is put in the place of
  // the source a reason was recorded on.
  const account = await readAccount(C);
  const today = signals.standingOutreach(account);
  assert.deepEqual([account.outreach.whyNowBasis, today.whyNow, today.whyNowBasis, (await outreachBrief(C)).recommended.whyNow], [rests, off, rests, off]);
  const later = signals.standingOutreach(account, Date.now() + 7 * 864e5);
  assert.deepEqual([later.whyNow, later.whyNowBasis, later.findings, typeof later.whyNowWithheld], [undefined, undefined, [deadline.id, ids.old], 'string']);

  // The policy by itself, read on 9 December 2026. How long a source's date carries a reason is given
  // with the reason, in days counted from the end of the day or the month the source states. The same
  // sources are read under four lengths. Three months is the most any of them gets: a source reaches it
  // when its day falls on or after 8 September, or when any day of its month could. A year alone shows
  // nothing, at any length.
  const on = Date.UTC(2026, 11, 9);
  const carries = (source, event, days) => !signals.presentBasis(source, event, on, days ? { days, whose: 'reason' } : undefined).error;
  const dated = ['2026-12-02', '2026-11-09', '2026-11-08', '2026-11', '2026-10', '2026-09-08', '2026-09-07', '2026-09', '2026-08', '2026', '2025-05', undefined];
  const within = (days) => dated.map((date) => carries({ date, passage: '' }, undefined, days));
  assert.deepEqual(within(7), [true, false, false, false, false, false, false, false, false, false, false, false]);
  assert.deepEqual(within(14), [true, false, false, true, false, false, false, false, false, false, false, false]);
  assert.deepEqual(within(30), [true, true, false, true, false, false, false, false, false, false, false, false]);
  assert.deepEqual(within(92), [true, true, true, true, true, true, false, true, false, false, false, false]);
  // A reason nobody gave a length to stands for the short one, not for the longest.
  assert.deepEqual([signals.USEFUL_DAYS, within(undefined)], [{ most: 92, unjudged: 30 }, within(30)]);
  // A refusal says whose number ran out and on which day, since what can be done about it differs: say
  // how long when nobody had, and nothing when the research judged the finding itself that short.
  const refused = (date, useful) => signals.presentBasis({ date, passage: '' }, undefined, on, useful).error;
  assert.match(refused('2026-11-08'), /dated 2026-11-08, and the 30 days a reason stands for when nobody says how long ended on 2026-12-08\. If this is slower work that a rep could still raise today, say how long it stays useful in `usefulDays`, up to 92/);
  assert.match(refused('2026-11-09', { days: 14, whose: 'finding' }), /the 14 days the research judged this finding worth raising for ended on 2026-11-23\. A reason cannot outlast the finding it rests on/);
  assert.match(refused('2026-11-09', { days: 1, whose: 'reason' }), /the 1 day you gave this reason ended on 2026-11-10\. Otherwise leave whyNow out/);
  assert.match(refused('2026-09-07', { days: 92, whose: 'reason' }), NOT_RECENT);
  // An event on an older source counts at the precision its passage states, until it is over: a day
  // through that day, a month through the month, a year through the year. A day the words do not give is
  // not made up for it. Words that name no year mean the next such date after the source was written.
  const spring = (passage, date = '2026-03') => ({ date, passage });
  assert.deepEqual(
    [
      carries(spring('The old API is switched off on December 11.'), '2026-12-11'),
      carries(spring('The old API is switched off on December 9.'), '2026-12-09'),
      carries(spring('The old API is switched off on December 8.'), '2026-12-08'),
      carries(spring('The old API is switched off in December.'), '2026-12'),
      carries(spring('The old API is switched off in December.'), '2026-12-20'),
      carries(spring('The old API is switched off in November.'), '2026-11'),
      carries(spring('The old API goes in 2027.'), '2027'),
      // The job post from 2025: its December was that year's.
      carries(spring('Apply by December 11.', '2025-05'), '2026-12-11'),
      // No date on the source and no year in its words, and then the year written out.
      carries({ passage: 'The old API is switched off on December 11.' }, '2026-12-11'),
      carries({ passage: 'The old API is switched off on December 11, 2026.' }, '2026-12-11'),
    ],
    [true, true, false, true, false, false, true, false, false, true],
  );
  // An event is one date in the passage's own words. A number, a month and a year that only share a
  // passage state none. A year written with the date is the year meant, so a page of January 2026 that
  // says “December 11, 2025” sets nothing for the December after. And with no year written, words that
  // tell of the date as over set nothing either. Each is refused as a date the passage does not state.
  const page = (passage, date) => ({ date, passage });
  const [scattered, yearBefore, over] = [page('We evaluated 11 vendors in December. The pilot ended on November 30, 2026.', '2026-12-01'), page('We completed the migration on December 11, 2025.', '2026-01-10'), page('We completed the migration on December 11.', '2026-01-10')];
  assert.deepEqual([carries(page('Regression testing is due December 11.', '2026-11-20'), '2026-12-11'), carries(scattered, '2026-12-11'), carries(yearBefore, '2026-12-11'), carries(over, '2026-12-11')], [true, false, false, false]);
  for (const source of [scattered, yearBefore, over]) assert.match(signals.presentBasis(source, '2026-12-11', on).error, /does not state 2026-12-11\. An event counts only when the passage writes it as one date/);
  // A reason saved on such a passage before that was held is withheld on the next read, by the account
  // agent as by the page, though the moment saved with it is still ahead. Nothing is researched for that
  // and the record is left as it was. One whose passage does set the day is handed on as before.
  const savedOn = (source) => ({ outreach: { person: 'sofia-marin', message, whyNow: off, whyNowBasis: { finding: 'cutover', url: ROADMAP, passage: source.passage, date: source.date, event: '2026-12-11', until: '2026-12-12T00:00:00.000Z' }, findings: ['cutover'] }, signals: { findings: [] } });
  const reads = (source) => signals.standingOutreach(savedOn(source), on);
  assert.deepEqual([reads(page('Regression testing is due December 11.', '2026-11-20')).whyNow, reads(scattered).whyNow, reads(yearBefore).whyNow, /does not state that event as a date still to come/.test(reads(yearBefore).whyNowWithheld)], [off, undefined, undefined, true]);

  // How a finding stands on a later day, read from the record. Its days count from its latest source
  // that states a month or a day, so a later source makes it current again and a page read again does
  // not. A day it falls due that is still ahead keeps it current however old the source, and once that
  // day has passed it has aged until a later source says what happened. That day counts only when a
  // source's own passage states it: a date nobody's words state is the research's alone, and the finding
  // is then read by its source like any other. A date at or before its source is when something happened,
  // and adds nothing. A resolved finding is resolved whatever its dates.
  const stands = (entry) => signals.findingTiming({ sources: [], ...entry }, on);
  const sources = (...dates) => dates.map((date) => ({ date }));
  const switchedOff = 'The old API is switched off on December 12.';
  assert.deepEqual(
    [
      stands({ sources: sources('2026-11-20'), usefulDays: 14 }),
      stands({ sources: sources('2026-11-20'), usefulDays: 90 }),
      stands({ sources: sources('2026-11-20') }),
      stands({ sources: sources('2026-08-01', '2026-12-01'), usefulDays: 14 }),
      stands({ sources: [{ date: '2026-05', passage: switchedOff }], date: '2026-12-12', usefulDays: 14 }),
      stands({ sources: sources('2026-05'), date: '2026-12-12', usefulDays: 14 }),
      stands({ sources: [{ date: '2026-04-02', passage: 'We are retiring every Java 8 service by June 30.' }, { date: '2026-06-05' }], date: '2026-06-30', usefulDays: 90 }),
      stands({ sources: sources('2026-12-03'), date: '2026-12-01', usefulDays: 7 }),
      stands({ sources: sources('2026'), usefulDays: 90 }),
      stands({ sources: [{ passage: 'The old API goes in March 2027.' }], date: '2027-03' }),
      stands({ sources: sources(undefined), date: '2027-03' }),
      stands({ sources: sources(undefined), date: '2026-11-01' }),
      stands({ sources: sources('2026-12-01'), usefulDays: 90, state: 'resolved' }),
    ],
    [
      { stands: 'aged', until: '2026-12-05T00:00:00.000Z', usefulDays: 14 },
      { stands: 'current', until: '2027-02-19T00:00:00.000Z', usefulDays: 90 },
      { stands: 'current', until: '2026-12-21T00:00:00.000Z', usefulDays: 30, unjudged: true },
      { stands: 'current', until: '2026-12-16T00:00:00.000Z', usefulDays: 14 },
      { stands: 'due', until: '2026-12-13T00:00:00.000Z' },
      { stands: 'aged', until: '2026-06-15T00:00:00.000Z', usefulDays: 14 },
      { stands: 'aged', until: '2026-07-01T00:00:00.000Z' },
      { stands: 'current', until: '2026-12-11T00:00:00.000Z', usefulDays: 7 },
      { stands: 'undated' },
      { stands: 'due', until: '2027-04-01T00:00:00.000Z' },
      { stands: 'undated' },
      { stands: 'undated' },
      { stands: 'resolved' },
    ],
  );
});

// ---------------------------------------------------------------- A fourth invented company: how long, and whether still open
// Two things the research judges for each finding and the code then holds everyone to: how many days after
// its source the finding is worth raising, and whether a source says the work is resolved. Neither comes
// from the kind of finding. The dates are counted from the day the tests run, as above.
const D = 'pace.example.com';
const [SAME, QUEUED, CLOSED_ON, LATER] = [day(-15), day(-40), day(-2), day(-4)];
const MOVE = `https://${D}/engineering/leaving-the-old-queue`;
const OUTAGE = `https://${D}/engineering/ingest-outage-review`;
const BACKLOG = `https://${D}/engineering/review-queue`;
const CLOSED = `https://${D}/engineering/ingest-outage-closed`;
const PROGRESS = `https://${D}/engineering/old-queue-progress`;
const pace = {
  move: 'Fourteen of sixty consumers have moved off the old queue, and the rest will take us most of next year.',
  outage: 'Six follow-up actions from the ingest outage are still open, and two of them change how we page.',
  backlog: 'Our review queue is at nine days and we have not found a way to bring it down.',
  closed: 'All six follow-up actions from the ingest outage are closed, and paging has moved to the new rota.',
  progress: 'Twenty-two of sixty consumers have moved off the old queue.',
};
for (const [url, text] of [[MOVE, pace.move], [OUTAGE, pace.outage], [BACKLOG, pace.backlog], [CLOSED, pace.closed], [PROGRESS, pace.progress]]) web.set(url, text);

test('how long a finding is worth raising is judged for that finding: sources of one day end on different days, and a resolved finding carries no reason', async () => {
  await open(D, 'Marlow Freight', person('Nadia Brandt', 'Director of Platform'), person('Owen Castell', 'VP of Engineering'));
  const from = (url, passage, date, supports) => cite(url, passage, supports, { date });
  const held = async () => Object.fromEntries((await readAccount(D)).signals.findings.map((entry) => [entry.id, [entry.state, entry.usefulDays]]));

  // Two findings whose sources are dated the same day, fifteen days back. The research judged the
  // migration, which its source says runs most of next year, worth raising for 90 days, and the follow-up
  // to an outage for 21. Both are current today, and they run to different days.
  const move = await finding(D, { title: 'Forty-six consumers are still on the old queue', summary: 'Fourteen of sixty consumers have moved off the old queue, and the engineering pages say the rest will take most of next year.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 90, people: [{ name: 'Nadia Brandt' }], sources: [from(MOVE, pace.move, SAME, 'The engineering pages say most consumers are still on the old queue.')] });
  const outage = await finding(D, { title: 'Six follow-up actions from the ingest outage are open', summary: 'The review of the ingest outage lists six follow-up actions as open, two of which change how the team pages.', kind: 'Incident', strength: 'moderate', state: 'open', usefulDays: 21, sources: [from(OUTAGE, pace.outage, SAME, 'The outage review lists six follow-up actions as open.')] });
  assert.deepEqual([move.timing, outage.timing], [{ stands: 'current', until: daysAfter(SAME, 90), usefulDays: 90 }, { stands: 'current', until: daysAfter(SAME, 21), usefulDays: 21 }]);
  // A third, from a page forty days back, published with no judgement. It is read under the short window,
  // which has run out, and the answer says nobody judged it.
  const queue = { title: 'The review queue is at nine days', summary: 'The engineering pages say the review queue is at nine days and the team has not found a way to bring it down.', kind: 'Workload', strength: 'moderate', sources: [from(BACKLOG, pace.backlog, QUEUED, 'The engineering pages say the review queue is at nine days.')] };
  const backlog = await finding(D, queue);
  assert.deepEqual(backlog.timing, { stands: 'aged', until: daysAfter(QUEUED, 30), usefulDays: 30, unjudged: true });
  assert.deepEqual(await held(), { [move.id]: ['open', 90], [outage.id]: ['open', 21], [backlog.id]: [undefined, undefined] });
  // Held in code: the number is whole days from 1 to 92, in the tool's schema and in the library behind it.
  assert.deepEqual([1, 92, 0, 93, 7.5, '30'].map((usefulDays) => signalTools.publish_finding.inputSchema.safeParse({ domain: D, forRep: FOR_REP, ...queue, usefulDays }).success), [true, true, false, false, false, false]);
  await assert.rejects(signals.publishFinding(D, { ...queue, usefulDays: 120 }, deps), /whole number of days from 1 to 92/);
  assert.deepEqual((await held())[backlog.id], [undefined, undefined]);

  const message = 'Nadia Brandt runs the platform team that is moving consumers off the old queue. Ask her how the remaining consumers are staffed.';
  const why = (whyNow, findings = [whyNow.finding]) => recommend(D, { person: 'nadia-brandt', message, whyNow, findings });
  // Held in code: a reason takes its finding's days when it is given none, can be given fewer, and never
  // gets more. Seven days from a source fifteen days old have already run out.
  const moving = 'The engineering pages say the rest of the consumers will take most of next year.';
  assert.deepEqual((await why({ reason: moving, finding: move.id, source: MOVE })).whyNowRestsOn, { finding: move.id, url: MOVE, passage: pace.move, date: SAME, days: 90, until: daysAfter(SAME, 90) });
  assert.deepEqual((await why({ reason: moving, finding: move.id, source: MOVE, usefulDays: 30 })).whyNowRestsOn, { finding: move.id, url: MOVE, passage: pace.move, date: SAME, days: 30, until: daysAfter(SAME, 30) });
  assert.equal((await why({ reason: moving, finding: move.id, source: MOVE, usefulDays: 92 })).whyNowRestsOn.days, 90);
  await assert.rejects(why({ reason: moving, finding: move.id, source: MOVE, usefulDays: 7 }), /the 7 days you gave this reason ended on/);
  assert.equal(signalTools.recommend_outreach.inputSchema.safeParse({ domain: D, person: 'nadia-brandt', message, whyNow: { reason: moving, finding: move.id, source: MOVE, usefulDays: 93 } }).success, false);
  // The finding nobody judged: the short window has run out, and the refusal says a longer one can be
  // given when the work is slow. Given 60 days for this reason, the same source carries it.
  const queued = 'The engineering pages say the review queue is at nine days.';
  await assert.rejects(why({ reason: queued, finding: backlog.id, source: BACKLOG }), /the 30 days a reason stands for when nobody says how long ended on .* say how long it stays useful in `usefulDays`/);
  assert.deepEqual((await why({ reason: queued, finding: backlog.id, source: BACKLOG, usefulDays: 60 })).whyNowRestsOn, { finding: backlog.id, url: BACKLOG, passage: pace.backlog, date: QUEUED, days: 60, until: daysAfter(QUEUED, 60) });
  // The outage's follow-up: asked for 60 days, the reason gets the finding's 21.
  const stillOpen = 'The outage review lists six follow-up actions as still open.';
  const rests = { finding: outage.id, url: OUTAGE, passage: pace.outage, date: SAME, days: 21, until: daysAfter(SAME, 21) };
  assert.deepEqual((await why({ reason: stillOpen, finding: outage.id, source: OUTAGE, usefulDays: 60 }, [outage.id, move.id])).whyNowRestsOn, rests);

  // Read today, that reason stands. Read ten days on it has run out, while the migration, whose source is
  // dated the same day, is still current: the two were judged apart. In a hundred days neither is.
  const tenDaysOn = Date.now() + 10 * 864e5;
  let account = await readAccount(D);
  const standsOn = (id, at) => signals.findingTiming(account.signals.findings.find((entry) => entry.id === id), at).stands;
  assert.deepEqual([signals.standingOutreach(account).whyNow, signals.standingOutreach(account, tenDaysOn).whyNow, typeof signals.standingOutreach(account, tenDaysOn).whyNowWithheld], [stillOpen, undefined, 'string']);
  assert.deepEqual([standsOn(move.id, tenDaysOn), standsOn(outage.id, tenDaysOn), standsOn(move.id, Date.now() + 100 * 864e5)], ['current', 'aged', 'aged']);

  // Still open against resolved. A later page says all six actions are closed, and the research publishes
  // the finding again as resolved. It stays as a record with both its sources, and keeps no days.
  const closed = await finding(D, { id: outage.id, title: 'The ingest outage follow-up actions are closed', summary: 'A later page says all six follow-up actions from the ingest outage are closed and paging has moved to the new rota.', kind: 'Incident', strength: 'weak', state: 'resolved', usefulDays: 21, sources: [from(CLOSED, pace.closed, CLOSED_ON, 'A later page says all six follow-up actions are closed.')] });
  assert.deepEqual([closed.id, closed.sources, closed.timing, (await held())[outage.id]], [outage.id, 2, { stands: 'resolved' }, ['resolved', undefined]]);
  // Held in code: resolved is not undone by being left unsaid. Published again with days and no state, it
  // is still resolved and keeps no days.
  const again = await finding(D, { id: outage.id, title: 'The ingest outage follow-up actions are closed', summary: 'A later page says all six follow-up actions from the ingest outage are closed and paging has moved to the new rota.', kind: 'Incident', strength: 'weak', usefulDays: 21, sources: [from(CLOSED, pace.closed, CLOSED_ON, 'A later page says all six follow-up actions are closed.')] });
  assert.deepEqual([again.timing, (await held())[outage.id]], [{ stands: 'resolved' }, ['resolved', undefined]]);
  // Held in code: the reason saved on it is withheld from that moment, though its days had a week left to
  // run. The saved record is not rewritten. The account agent on a refresh is told as the page is.
  account = await readAccount(D);
  const today = signals.standingOutreach(account);
  assert.ok(Date.parse(rests.until) > Date.now());
  assert.deepEqual([today.whyNow, today.whyNowBasis, /has since been recorded as resolved/.test(today.whyNowWithheld), account.outreach.whyNow, account.outreach.whyNowBasis], [undefined, undefined, true, stillOpen, rests]);
  assert.equal(typeof (await research.reviewAccount(D)).outreach.whyNowWithheld, 'string');
  // Held in code: nothing about a resolved finding is a reason to write now, not even the page dated two
  // days ago that closes it, and it is not what a rep raises first.
  await assert.rejects(why({ reason: 'A page this week says all six follow-up actions are closed.', finding: outage.id, source: CLOSED }), /is recorded as resolved, so nothing about it is a reason to write now/);
  await assert.rejects(finish(D, { top: outage.id, stopReason: 'Read the engineering pages and the outage review.' }), /is recorded as resolved, so it is not what a rep should raise first/);

  // The migration is still open, and a page from this week says how far it has got. The days count from
  // that page now, and the research, knowing more, gives it 60.
  const further = await finding(D, { id: move.id, title: 'Thirty-eight consumers are still on the old queue', summary: 'Twenty-two of sixty consumers have moved off the old queue, up from fourteen two weeks earlier.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 60, people: [{ name: 'Nadia Brandt' }], sources: [from(PROGRESS, pace.progress, LATER, 'A later page says twenty-two consumers have moved.')] });
  assert.deepEqual([further.id, further.sources, further.timing], [move.id, 2, { stands: 'current', until: daysAfter(LATER, 60), usefulDays: 60 }]);
  const done = await finish(D, { top: move.id, stopReason: 'Read the engineering pages, the outage review and the page that closes it.' });
  // Read back, the open findings come first and the resolved one last, also when an earlier pass named it.
  const order = [[move.id, 'current', true], [backlog.id, 'aged', undefined], [outage.id, 'resolved', undefined]];
  assert.deepEqual(done.findings.map((entry) => [entry.id, entry.timing.stands, entry.strongest]), order);
  await updateAccount(D, (entry) => void (entry.signals.top = outage.id));
  assert.deepEqual(signals.orderedFindings((await readAccount(D)).signals).map((entry) => entry.id), order.map(([id]) => id));
  const moved = 'A page this week says twenty-two of sixty consumers have moved off the old queue.';
  assert.deepEqual((await why({ reason: moved, finding: move.id, source: PROGRESS })).whyNowRestsOn, { finding: move.id, url: PROGRESS, passage: pace.progress, date: LATER, days: 60, until: daysAfter(LATER, 60) });
  await close(D);

  // The brief a draft is written from is read on any later day. Each finding comes with how it stands on
  // that day. When none is current any more, the brief says the research needs a refresh, and the reason
  // to write now is withheld with the rest.
  const brief = await outreachBrief(D);
  assert.deepEqual([brief.findings.map((entry) => [entry.id, entry.timing.stands, entry.strongest]), brief.recommended.whyNow, brief.nothingCurrent], [order, moved, undefined]);
  // Prose writes the message, so Prose is the one told which finding it opens on and how each stands.
  // What it writes is the copy, so the specialist is told to say so to the rep where the draft is
  // written from a finding that no longer stands, and is handed no text to correct or reject for it.
  assert.match(brief.timingGuide, /Prose is told the same of each finding in its brief, and is told to open the message on a finding that is `current` or `due` where the brief holds one/);
  assert.match(brief.timingGuide, /Prose is told that an `aged`, `resolved` or `undated` finding is not work going on now, and that at most it asks whether the work still stands\. Where the draft is written from one, say so to the rep\./);
  assert.doesNotMatch(brief.timingGuide, /correct or reject/);
  const muchLater = await outreachBrief(D, undefined, Date.now() + 200 * 864e5);
  assert.deepEqual([muchLater.findings.map((entry) => entry.timing.stands), muchLater.recommended.whyNow, typeof muchLater.recommended.whyNowWithheld], [['aged', 'aged', 'resolved'], undefined, 'string']);
  assert.match(muchLater.nothingCurrent, /needs a refresh before outreach/);

  // What Prose is sent on each of those days, read off the request itself. Prose is a stand-in that does
  // not answer, so nothing is written or saved: the brief is all that is held here. It gives each finding
  // as it stands on the day, in the order the page lists them, tells the writer to open on one that is
  // current, and carries the reason to write now only while that stands.
  const DEVIN = 'Devin is the autonomous software engineer that Cognition operates for engineering teams.';
  const sent = [];
  const prose = { env: { PROSE_API_KEY: 'test-key' }, http: async (_url, init) => (sent.push(JSON.parse(init.body).messages[1].content), new Response('no', { status: 503 })) };
  const ask = (nowMs) => writeDraft(D, { person: 'nadia-brandt', capabilities: [DEVIN] }, { knowledge: [{ source: 'cognition-messaging', text: DEVIN }], prose, nowMs });
  const stands = (text) => [...text.matchAll(/How it stands today: (current|aged|resolved|undated|it falls due)/g)].map((found) => found[1]);
  assert.deepEqual([(await ask()).written, sent.length], [false, 2]);
  assert.deepEqual(stands(sent[0]), order.map(([, standing]) => standing));
  assert.match(sent[0], /Open the message on a finding that is current or still falls due, where there is one\. A finding that is aged, resolved or undated is not work going on now: it can support what was said or done, and a question about where that stands today\./);
  assert.doesNotMatch(sent[0], /No finding here is current today/);
  assert.ok(sent[0].includes('A reason to write now, which still stands today: ' + moved));
  // Two hundred days on, with nothing researched in between, the same brief says that nothing is current
  // and hands on no reason to write now.
  sent.length = 0;
  assert.equal((await ask(Date.now() + 200 * 864e5)).written, false);
  assert.deepEqual(stands(sent[0]), ['aged', 'aged', 'resolved']);
  assert.match(sent[0], /No finding here is current today\. Write of nothing as work going on now, and give no reason why this is the moment: say what was said or done, and ask whether it still stands\./);
  assert.ok(!sent[0].includes(moved) && !sent[0].includes('A reason to write now'));
  assert.deepEqual((await outreachBrief(D)).lastDraft, undefined);
});

// ---------------------------------------------------------------- A fifth invented company: what a rep sees on return
// Nothing is researched again here after the first pass. The clock is moved on by reading the saved record
// as of a later day, which is all a rep's return visit does.
const E = 'lead.example.com';
const [RECENT, PLANNED, DUE] = [day(-5), day(-120), day(10)];
const HOT = `https://${E}/engineering/new-head-of-platform`;
const SLOW = `https://${E}/engineering/python-two`;
const PLAN = `https://${E}/engineering/cutover-plan`;
const lead = {
  hot: 'Our new head of platform started on Monday and is reviewing every migration in flight this week.',
  slow: 'Thirty of our ninety services still run on Python 2, and we expect the rest to take us through the summer.',
  due: `The billing cutover is on ${inWords(DUE)}.`,
  left: 'Eight services are left to move before the cutover.',
};
for (const [url, text] of [[HOT, lead.hot], [SLOW, lead.slow], [PLAN, `# Cutover plan\n\n${lead.due} ${lead.left}`]]) web.set(url, text);

test('which finding leads is read on the day: a named one that has run out of days gives way to one that still stands, and a saved reason is held to its finding', async () => {
  await open(E, 'Corvid Systems', person('Priya Nair', 'Head of Platform'), person('Jo Lane', 'Platform Engineer'));
  const from = (url, passage, date, supports) => cite(url, passage, supports, { date });
  const later = (days) => Date.now() + days * 864e5;
  // Two findings from pages dated the same day, five days back. A new leader's first week was judged
  // worth raising for 7 days, and a migration that runs through the summer for 90. The research names the
  // first as the one to raise, which it is today.
  const hot = await finding(E, { title: 'A new head of platform is reviewing every migration', summary: 'A new head of platform started this week and is reviewing every migration in flight.', kind: 'Leadership', strength: 'strong', state: 'open', usefulDays: 7, people: [{ name: 'Priya Nair' }], sources: [from(HOT, lead.hot, RECENT, 'The engineering pages say a new head of platform is reviewing the migrations.')] });
  const slowWork = (usefulDays) => ({ title: 'Thirty services still run on Python 2', summary: 'Thirty of ninety services still run on Python 2, and the engineering pages expect the rest to take through the summer.', kind: 'Migration', strength: 'moderate', state: 'open', usefulDays, sources: [from(SLOW, lead.slow, RECENT, 'The engineering pages say thirty services still run on Python 2.')] });
  const slow = await finding(E, slowWork(90));
  // Held in code: the moment each stops standing is worked out once and saved with it.
  const ends = async () => Object.fromEntries((await readAccount(E)).signals.findings.map((entry) => [entry.id, entry.currentUntil]));
  assert.deepEqual(await ends(), { [hot.id]: daysAfter(RECENT, 7), [slow.id]: daysAfter(RECENT, 90) });
  const named = await finish(E, { top: hot.id, stopReason: 'Read the engineering pages. Nothing else there bears on the work.' });
  assert.deepEqual([named.topNote, named.findings.map((entry) => [entry.id, entry.strongest])], [undefined, [[hot.id, true], [slow.id, undefined]]]);

  // Held in code: the same saved record, read today, on day 40 and on day 105 of those pages. Today the
  // named finding leads. On day 40 its 7 days are long over and the migration, which still stands, leads
  // in its place by itself. On day 105 neither stands and nothing leads. Both are listed on every one of
  // those days, and what the research named is saved as it was.
  const account = await readAccount(E);
  const read = (days) => signals.signalsReadback(account, later(days)).findings.map((entry) => [entry.id, entry.timing.stands, entry.strongest]);
  assert.deepEqual(read(0), [[hot.id, 'current', true], [slow.id, 'current', undefined]]);
  assert.deepEqual(read(35), [[slow.id, 'current', true], [hot.id, 'aged', undefined]]);
  assert.deepEqual(read(100), [[hot.id, 'aged', undefined], [slow.id, 'aged', undefined]]);
  assert.deepEqual([account.signals.top, signals.leadFinding(account.signals, later(0)).id, signals.leadFinding(account.signals, later(35)).id, signals.leadFinding(account.signals, later(100))], [hot.id, hot.id, slow.id, undefined]);

  // A reason to write now, recorded on the migration for its 90 days.
  const message = 'Priya Nair leads the platform team. Ask her how the Python 2 services that are left are staffed.';
  const why = (whyNow) => recommend(E, { person: 'priya-nair', message, whyNow, findings: [whyNow.finding] });
  const left = 'The engineering pages say thirty services still run on Python 2.';
  const first = (await why({ reason: left, finding: slow.id, source: SLOW })).whyNowRestsOn;
  assert.deepEqual([first.days, first.until], [90, daysAfter(RECENT, 90)]);
  // Held in code: the research then confirms the migration for 21 days. The saved reason is cut to the
  // same 21 days from the same source, so the page and the brief stop showing it on the day the finding
  // stops standing, with no new recommendation recorded. What was written is as it was.
  await updateAccount(E, (entry) => {
    entry.additionalOutreach = [{ ...structuredClone(entry.outreach), person: 'jo-lane', message: 'Ask Jo about maintaining the remaining services.' }];
  });
  await finding(E, slowWork(21));
  let record = await readAccount(E);
  assert.deepEqual(record.additionalOutreach[0].whyNowBasis, { ...first, days: 21, until: daysAfter(RECENT, 21) });
  assert.deepEqual([record.outreach.whyNow, record.outreach.whyNowBasis, (await ends())[slow.id]], [left, { ...first, days: 21, until: daysAfter(RECENT, 21) }, daysAfter(RECENT, 21)]);
  assert.deepEqual([signals.standingOutreach(record).whyNow, signals.standingOutreach(record, later(20)).whyNow], [left, undefined]);
  // Confirmed for 90 days again, the finding has them back. The reason is never lengthened by that.
  await finding(E, slowWork(90));
  record = await readAccount(E);
  assert.deepEqual([record.outreach.whyNowBasis.days, record.outreach.whyNowBasis.until, (await ends())[slow.id]], [21, daysAfter(RECENT, 21), daysAfter(RECENT, 90)]);
  // Confirmed for 3 days, which are already over, the reason ends in the past. It is withheld from the
  // account agent as from the page, and stays on the record.
  await finding(E, slowWork(3));
  record = await readAccount(E);
  const held = signals.standingOutreach(record);
  assert.deepEqual([record.outreach.whyNow, record.outreach.whyNowBasis.until, held.whyNow, typeof held.whyNowWithheld, typeof (await research.reviewAccount(E)).outreach.whyNowWithheld], [left, daysAfter(RECENT, 3), undefined, 'string', 'string']);

  // A reason resting on a day its source's passage states. The plan is four months old and sets the
  // cutover ten days ahead, so the finding is current until that day and the reason runs to it.
  const cut = (passage) => ({ id: 'billing-cutover', title: 'The billing cutover has a day', summary: 'The cutover plan sets the day billing moves, with eight services left to move before it.', kind: 'Deadline', strength: 'moderate', date: DUE, sources: [from(PLAN, passage, PLANNED, 'The cutover plan sets the day billing moves.')] });
  const cutover = await finding(E, cut(lead.due));
  assert.deepEqual([cutover.timing, (await ends())[cutover.id]], [{ stands: 'due', until: endOf(DUE) }, endOf(DUE)]);
  const due = `The cutover plan sets billing to move on ${inWords(DUE)}.`;
  assert.deepEqual((await why({ reason: due, finding: cutover.id, source: PLAN, event: DUE })).whyNowRestsOn, { finding: cutover.id, url: PLAN, passage: lead.due, date: PLANNED, until: endOf(DUE), event: DUE });
  // Held in code: the research cites the same page again by other words of it, which state no day. The
  // source no longer says what the reason was recorded on, so the reason ends there and then.
  await finding(E, cut(lead.left));
  record = await readAccount(E);
  assert.deepEqual([record.outreach.whyNow, record.outreach.whyNowBasis.event, Date.parse(record.outreach.whyNowBasis.until) <= Date.now(), signals.standingOutreach(record).whyNow], [due, DUE, true, undefined]);
  await close(E);
});
