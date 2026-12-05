// What reaches Signals, and what a refresh does with what is already there. A finding is published
// because it changes who a rep should contact, what they should bring up, or when. Whether it does is the
// specialist's judgement. These tests hold the part of that which code can hold, offline, through each
// tool's own input schema and then the library, as the tool files do. A temporary store, stand-in pages,
// no provider and no network.
//
//   held in code   a finding is published with what it changes for a rep and whose pain or decision it is,
//                  one said to change who a rep contacts names somebody, and a finding the account does
//                  not hold cannot arrive resolved. A finding taken off the page is staged and retired
//                  only when the run records its outcome, so a run that stops leaves the account as it
//                  was. A retired finding is kept whole with its reason, and is not published again from
//                  the same sources unless its id is given. A recommendation's link follows a merge. One
//                  that cites a retired finding is left as it was saved and withheld whole from every
//                  reader, with its reason to write now and any draft written for it, for the recommended
//                  contact and for one kept beside it, until one is recorded again or the finding is
//                  published again. One that cites nothing is untouched. Publishing a finding names what
//                  else the account holds that shares a source or a person with it, and any tool record
//                  that rests on the same source
//   the caller's   whether a finding changes anything for a rep, whose it is, whether two findings are the
//                  same event, whether a team has set something aside, and which findings to retire. The
//                  code takes each as given and looks for no word in a title or a passage
//
// The third test replays a refresh of an account that held twenty findings, most of them routine
// engineering work, with public excerpts as its stand-in pages. Which of the twenty a pass keeps is written
// into the test as a careful reading would decide it. No test can show that a model reads that way. That
// takes a research run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'signals-publication-')), 'accounts');

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const { signalTools } = await import('../lib/signal-tools.ts');
const outreach = await import('../lib/outreach.ts');
const { outreachBrief } = outreach;
const { report } = await import('../lib/slack-report.ts');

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
const call = (name, run) => async (domain, input) => {
  const { domain: site, ...rest } = signalTools[name].inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
const publish = call('publish_finding', (site, input) => signals.publishFinding(site, input, deps));
const tool = call('publish_tool', (site, input) => signals.publishTool(site, input, deps));
const retire = call('retire_findings', (site, input) => signals.retireFindings(site, input.findings));
const finish = call('finish_signals', (site, input) => signals.finishSignals(site, input));
const recommend = call('recommend_outreach', (site, input) => signals.recommendOutreach(site, input));

// The buying group is seeded as saved records. Who is found and published is another specialist's work.
const AT = new Date(Date.now() - 2 * 864e5).toISOString();
const keyOf = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const person = (name, title) => ({ key: keyOf(name), name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const admit = async (domain) => assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
const open = async (domain, name, ...people) => {
  await admit(domain);
  await updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name };
    account.people = Object.fromEntries(people.map((entry) => [entry.key, entry]));
  });
};
const close = (domain) => research.settleRun(domain, 'completed');
const idsOf = (list) => list.map((entry) => entry.id);

// ---------------------------------------------------------------- What a finding changes for a rep
const P = 'bar.example.com';
const QUEUE = `https://${P}/engineering/review-queue`;
const QUEUE_CLEARED = `https://${P}/engineering/review-queue-cleared`;
const RUNNER = `https://${P}/changelog/runner-2`;
const bar = {
  queue: 'Our review queue is at nine days, and the platform team has not found a way to bring it down.',
  cleared: 'The review queue is back under a day now that the second reviewer rota is in place.',
  runner: 'Runner 2 is out today, and every pipeline has already moved to it.',
};
for (const [url, text] of [[QUEUE, bar.queue], [QUEUE_CLEARED, bar.cleared], [RUNNER, bar.runner]]) web.set(url, text);

test('a finding is published with what it changes for a rep, a finding that changes who to contact names somebody, and what was already over is refused', async () => {
  await open(P, 'Barlow Systems', person('Mira Costa', 'Director of Platform'));
  const queue = { title: 'The review queue is at nine days', summary: 'The engineering pages say the review queue is at nine days and the platform team has not found a way to bring it down.', kind: 'Workload', strength: 'moderate', state: 'open', usefulDays: 30, sources: [cite(QUEUE, bar.queue, 'The engineering pages say the review queue is at nine days.', { date: day(-5) })] };
  const forRep = { changes: ['what', 'who'], whose: 'Mira Costa’s platform team', action: 'Write to Mira Costa and ask what the nine-day review queue is holding up.' };

  // Held in code: the tool takes no finding without the judgement, and each part of it has to be there.
  const parses = (over) => signalTools.publish_finding.inputSchema.safeParse({ domain: P, ...queue, ...over }).success;
  assert.deepEqual(
    [parses({}), parses({ forRep }), parses({ forRep: { ...forRep, changes: [] } }), parses({ forRep: { ...forRep, changes: ['why'] } }), parses({ forRep: { ...forRep, whose: '' } }), parses({ forRep: { changes: ['when'], whose: forRep.whose } })],
    [false, true, false, false, false, false],
  );
  // And in the library behind it: a judgement with nothing in it is none, and a finding said to change who
  // a rep contacts has to name a person or a team. Neither publish reads a page or saves anything.
  await assert.rejects(signals.publishFinding(P, { ...queue, forRep: { changes: [], whose: 'x', action: 'y' } }, deps), /Say what this finding changes for a rep in `forRep`/);
  await assert.rejects(publish(P, { ...queue, forRep }), /names nobody: no person and no team/);
  assert.equal((await readAccount(P)).signals, undefined);

  // With the person its source ties to it, it is published, and the judgement is saved beside it in the
  // order the three are always given. The account agent reads it with the finding. A team alone is
  // somebody too.
  const first = await publish(P, { ...queue, people: [{ name: 'Mira Costa' }], forRep });
  const saved = async () => (await readAccount(P)).signals.findings.find((entry) => entry.id === first.id);
  assert.deepEqual([(await saved()).forRep, (await research.reviewAccount(P)).signals.findings[0].forRep], [{ ...forRep, changes: ['who', 'what'] }, { ...forRep, changes: ['who', 'what'] }]);
  assert.equal((await publish(P, { ...queue, team: 'Platform', forRep })).id, first.id);
  // Held in code: it is judged again with each publish, like the days, and never carried over.
  const later = { changes: ['when'], whose: 'Mira Costa’s platform team', action: 'Write this week, while the queue is still the thing the team is talking about.' };
  await publish(P, { ...queue, people: [{ name: 'Mira Costa' }], forRep: later });
  assert.deepEqual((await saved()).forRep, later);
  await signals.publishFinding(P, { ...queue, people: [{ name: 'Mira Costa' }] }, deps);
  assert.equal((await saved()).forRep, undefined);

  // The caller's: whether it changes anything is taken as given. Ordinary work published with a judgement
  // reaches the page, since no word in a title is looked for. Only the instructions say not to.
  const routine = await publish(P, { title: 'A refactor of the pipeline runner was merged', summary: 'The changelog says the pipeline runner was refactored and every pipeline has moved to the new version.', kind: 'Engineering work', strength: 'weak', forRep: { changes: ['what'], whose: 'The build team', action: 'Ask how the move to the new runner went.' }, sources: [cite(RUNNER, bar.runner, 'The changelog says every pipeline has moved to the new runner.', { date: day(-3) })] });
  assert.equal(routine.published, true);

  // Held in code: what was already over when it was first read is not a finding. Closing one the account
  // holds is, by its id, and nothing was saved for the one refused.
  const shipped = { title: 'Runner 2 has shipped to every pipeline', summary: 'The changelog says Runner 2 is out and every pipeline has already moved to it.', kind: 'Tooling', strength: 'moderate', state: 'resolved', forRep: { changes: ['what'], whose: 'The build team', action: 'Nothing is left to raise about the runner.' }, sources: [cite(RUNNER, bar.runner, 'The changelog says Runner 2 is out and every pipeline has moved.', { date: day(-3) })] };
  await assert.rejects(publish(P, shipped), /already finished, shipped, cancelled or decided when you first read about it is not a signal/);
  assert.deepEqual(idsOf((await readAccount(P)).signals.findings).sort(), [routine.id, first.id].sort());
  const closed = await publish(P, { id: first.id, title: 'The review queue is back under a day', summary: 'A later page says the review queue is back under a day now that a second reviewer rota is in place.', kind: 'Workload', strength: 'weak', state: 'resolved', forRep: { changes: ['what'], whose: 'Mira Costa’s platform team', action: 'Stop raising the review queue: a second reviewer rota brought it back under a day.' }, sources: [cite(QUEUE_CLEARED, bar.cleared, 'A later page says the queue is back under a day.', { date: day(-1) })] });
  assert.deepEqual([closed.id, closed.timing, closed.sources], [first.id, { stands: 'resolved' }, 2]);
  await close(P);
});

// ---------------------------------------------------------------- One event, one finding
const G = 'merge.example.com';
const PLAN = `https://${G}/engineering/leaving-the-billing-monolith`;
const TALK = `https://${G}/engineering/talks/extracting-billing`;
const merge = {
  plan: 'Twelve of forty billing services have moved out of the monolith, and the rest have to be out before the March price change.',
  role: 'We are hiring two engineers to finish the billing extraction.',
  talk: 'Each extraction is the same forty steps, and we are doing them by hand twenty-eight more times.',
};
web.set(PLAN, `# Leaving the billing monolith\n\nBy Dana Whitfield\n\n${merge.plan} ${merge.role}`);
web.set(TALK, `Extracting billing, one service at a time. ${merge.talk}`);

test('the same event is one finding: publishing names what shares a source or a person, a duplicate is merged into the finding that stays, and the recommendation’s links follow', async () => {
  await open(G, 'Garnet Billing', person('Dana Whitfield', 'Head of Platform'));
  const dana = [{ name: 'Dana Whitfield' }];
  const forRep = { changes: ['who', 'what'], whose: 'Dana Whitfield’s platform team', action: 'Write to Dana Whitfield and ask how the twenty-eight extractions that are left are staffed.' };
  const plan = cite(PLAN, merge.plan, 'The engineering pages say twelve of forty billing services have moved.', { date: day(-10) });
  const talk = cite(TALK, merge.talk, 'A talk says each extraction is forty steps done by hand.', { date: day(-6) });
  const moving = { title: 'Billing is leaving the monolith before the March price change', summary: 'Twelve of forty billing services have moved out of the monolith, and the rest are due out before the March price change.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 60, people: dana, forRep };

  // Three findings as a pass that did not consolidate would publish them: the migration, the manual steps
  // of the same migration from a talk, and a role hired for it from the same page. Each answer names what
  // the account already holds that shares a source or a person with it. It refuses nothing: whether two
  // are the same event is the caller's to say.
  const a = await publish(G, { ...moving, sources: [plan] });
  assert.deepEqual([a.sameEvent, a.alsoATool], [undefined, undefined]);
  const b = await publish(G, { title: 'Each billing extraction is forty manual steps', summary: 'A talk says each billing extraction is the same forty steps, done by hand, with twenty-eight still to do.', kind: 'Workload', strength: 'moderate', state: 'open', usefulDays: 30, people: dana, forRep, sources: [talk] });
  assert.deepEqual(b.sameEvent.findings, [{ id: a.id, title: moving.title, shares: 'a person' }]);
  assert.match(b.sameEvent.note, /if one of them is the same event, project or decision as this, it is one finding/);
  const c = await publish(G, { title: 'Platform is hiring two engineers for the billing extraction', summary: 'The engineering pages say the company is hiring two engineers to finish the billing extraction.', kind: 'Hiring', strength: 'moderate', state: 'open', usefulDays: 21, forRep: { changes: ['what'], whose: 'Dana Whitfield’s platform team', action: 'Ask whether the two roles are filled.' }, sources: [cite(PLAN, merge.role, 'The engineering pages say two engineers are being hired for the extraction.', { date: day(-10) })] });
  assert.deepEqual(c.sameEvent.findings, [{ id: a.id, title: moving.title, shares: 'a source' }]);
  await finish(G, { top: a.id, stopReason: 'Read the engineering pages and the talk.' });

  // A recommendation that rests on the finding that will be merged, with a reason to write now on the talk.
  const reason = 'A talk this week says each extraction is forty steps done by hand.';
  const rests = (await recommend(G, { person: 'dana-whitfield', message: 'Dana Whitfield leads the billing extraction. Ask her how the twenty-eight extractions that are left are staffed.', whyNow: { reason, finding: b.id, source: TALK }, findings: [b.id] })).whyNowRestsOn;
  assert.deepEqual([rests.finding, rests.days], [b.id, 30]);

  // Consolidated: the migration is published again with the sources of both that matter, the talk's
  // finding is retired into it, and the role, which is the same work, is retired outright.
  await publish(G, { ...moving, id: a.id, sources: [plan, talk] });
  // Held in code: a finding cannot be merged into itself, into one the account does not hold, or into one
  // that is itself going. What cannot be staged is said back, and the rest of the call still is.
  const staged = await retire(G, { findings: [{ id: b.id, reason: 'The same migration as the finding it is merged into, seen from a talk.', into: a.id }, { id: c.id, reason: 'A role hired for the same migration, which changes nothing a rep would do.' }, { id: a.id, reason: 'Tried, to show that it is refused.', into: a.id }, { id: 'never-published', reason: 'Tried, to show that it is refused.' }, { id: c.id, reason: 'Tried again, as a merge into one that is going.', into: b.id }] });
  assert.deepEqual(staged.staged, [{ id: b.id, mergedInto: a.id }, { id: c.id }]);
  assert.deepEqual(staged.notStaged.map((entry) => [entry.id, entry.reason.split('.')[0]]), [[a.id, 'A finding cannot be merged into itself'], ['never-published', 'Not a finding the account holds'], [c.id, `“${b.id}” is itself staged to be retired, so nothing can be merged into it`]]);
  // Nor can the finding others are being merged into be retired from under them.
  assert.match((await retire(G, { findings: [{ id: a.id, reason: 'Tried, to show that it is refused.' }] })).notStaged[0].reason, new RegExp(`“${b.id}” is staged to be merged into this finding`));
  // Held in code: nothing has come off the page. The research sees what it has staged, and one of the
  // three is not what a rep should raise first.
  const during = await research.reviewAccount(G);
  assert.deepEqual([(await readAccount(G)).signals.findings.length, Object.fromEntries(during.signals.findings.map((entry) => [entry.id, entry.retiring?.mergedInto ?? Boolean(entry.retiring)]))], [3, { [a.id]: false, [b.id]: a.id, [c.id]: true }]);
  await assert.rejects(finish(G, { top: b.id, stopReason: 'Read the engineering pages and the talk.' }), /is staged to be retired in this run, so it is not what a rep should raise first/);

  // Finishing retires them, in the write that records the outcome. One finding is left with both sources.
  const done = await finish(G, { top: a.id, stopReason: 'Read the engineering pages and the talk, and kept one finding for the one migration.' });
  assert.deepEqual([done.retiredNow, idsOf(done.findings), done.findings[0].sources.length, done.findings[0].strongest], [[{ id: b.id, mergedInto: a.id }, { id: c.id }], [a.id], 2, true]);
  assert.deepEqual(done.retired.findings.map((entry) => [entry.id, entry.mergedInto, entry.sources]), [[c.id, undefined, [PLAN]], [b.id, a.id, [TALK]]]);
  // Held in code: a merge is not a retirement of the claim, which the surviving finding carries. The
  // recommendation's link moves to the finding that stays, in that same write, and it goes on standing:
  // its note is handed on, and its reason to write now goes on resting on the same talk, which the
  // surviving finding holds, and runs to the day it ran to before.
  const account = await readAccount(G);
  assert.deepEqual([account.outreach.findings, account.outreach.whyNowBasis, signals.standingOutreach(account).whyNow, typeof signals.standingOutreach(account).message, signals.standingOutreach(account).retiredFindings], [[a.id], { ...rests, finding: a.id }, reason, 'string', undefined]);
  assert.deepEqual([account.signals.staged, account.signals.retired.map((entry) => entry.retired.runId)], [undefined, [account.run.id, account.run.id]]);
  await close(G);
});

// ---------------------------------------------------------------- A refresh of an account that held twenty
// Twenty findings as an account held them: most of them routine engineering work, with a follow-up left by
// a pull request an agent wrote named as the one to raise first. Each row is the finding as it was saved
// and, where a careful pass would take it off the page, the reason that pass would give. Three are kept:
// a person saying in his own words what his team now has to speed up, a workflow the company told a vendor
// it wanted to automate next, and one whose source could not be searched in the run.
const M = 'modal.com';
const EARLIER = 'an-earlier-run';
const [DOCS, FORECAST, AUTOMOGS, EVALUATION, SNOWFLAKE, ONCALL] = ['modal-examples-link-follow-up', 'modal-gtm-customer-usage-forecast', 'modal-gtm-routes-requests-through-automogs', 'modal-gtm-agent-evaluation', 'modal-snowflake-agent-table-context', 'modal-oncall-false-positive-routing'];
const PR = 'https://github.com/modal-labs/modal-examples/pull/1637';
const STORY = 'https://devin.ai/customers/modal';
const KENNY_POST = 'https://www.linkedin.com/posts/kenny-ning_im-starting-to-see-snowflake-usage-at-my-activity-7526281104887283713-fC2i';
const AUTOMOGS_POST = 'https://www.linkedin.com/posts/chris-prinz_dont-get-me-wrong-im-really-excited-that-activity-7513991745748017152-aVg2';
const excerpt = {
  links: 'External, dashboard, and code links are left for a follow-up.',
  alerts: 'The plan is to route the noisiest alerts through Devin first',
  snowflake: 'we have to accelerate all our existing projects (better context, more secure access patterns) to accommodate this new demand.',
  automogs: 'now they just send a Slack to AutoMOGS',
};
web.set(PR, `Link to Devin session. Requested by: @oacharles\n\n${excerpt.links}`);
web.set(STORY, `Humans still checked the early investigations. ${excerpt.alerts}, before anyone is paged.`);
// A record is compared with itself after it has been saved and read, so a source with no date has no
// `date` at all, as a saved one has.
const sourceOf = ([url, passage, date, relation = 'company_engineering']) => ({ url, canonical: signals.canonicalUrl(new URL(url)), publisher: signals.publisherOf(new URL(url)), ...(date ? { date } : {}), passage, relation, supports: 'What the passage shows about the work.', readAt: AT });
const named = (...names) => names.map((name) => ({ name, key: keyOf(name) }));
// id, title, kind, strength, the rest of the record, its sources, and the reason a careful pass retires it.
const HELD = [
  ['modal-is-working-to-cut-cold-starts-for-models-that-span-multipl', 'Modal is working to cut cold starts for models that span multiple GPUs', 'Engineering work', 'strong', { state: 'open', usefulDays: 30, people: named('Ayush Ranjan', 'Luis Capelo') }, [['https://modal.com/blog/modal-gvisor-maintainer', 'We’re extending that to models that span several GPUs.', '2026-11-18']], 'What the company is building next in its own product, which is not work that could be handed off.'],
  [DOCS, 'Modal’s examples PR leaves three groups of links for follow-up', 'Engineering work', 'strong', { state: 'open', usefulDays: 21, people: named('Owen Charles') }, [[PR, excerpt.links, day(-7), 'own_repository']], 'A pull request an agent wrote and what its review left for later: the tool at work, which is recorded under Agentic tools.'],
  ['modal-sdk-redeploy-validation', 'A repeat-deploy issue still lacks a hosted regression check', 'Engineering work', 'strong', { state: 'open', usefulDays: 21, people: named('Thomas J. Fan', 'Michael Waskom') }, [['https://github.com/modal-labs/modal-client/issues/4126', 'The hosted redeploy behavior is still unverified in that fixture.', '2026-12-06', 'own_repository']], 'An open issue waiting for a reply, which every repository has, with nobody held up by it.'],
  ['modal-sdk-17-sandbox-migration', 'Python SDK 1.7 changes when Sandbox ID errors surface', 'SDK release', 'moderate', { state: 'resolved', people: named('Michael Waskom') }, [['https://modal.com/docs/sdk/py/releases.md', 'Errors for unknown IDs surface on the first operation', '2026-12-01']], 'A release of the product, already shipped when it was first read.'],
  ['modal-dojo-devin-delivery', 'Modal Dojo merged a developer-requested Devin session', 'Engineering work', 'moderate', { state: 'resolved', people: named('Andrew Hinh') }, [['https://github.com/modal-labs/modal-dojo/pull/901', 'Requested by: @andrewhinh', '2026-12-08', 'own_repository']], 'One merged session of a tool the team uses, which is recorded under Agentic tools.'],
  ['modal-dojo-weight-sync-image-patch', 'Modal Dojo is carrying a temporary training image patch', 'Engineering work', 'strong', { state: 'open', usefulDays: 21 }, [['https://github.com/modal-labs/modal-dojo/pull/903', 'The patch can be removed once the slime image includes that commit.', '2026-12-08', 'own_repository']], 'A temporary patch in one pull request, with nobody named and nothing a rep would raise.'],
  [AUTOMOGS, 'Modal’s GTM team sends enrichment and campaign requests to AutoMOGS', 'Team workflow', 'moderate', { date: day(-62), usefulDays: 30, people: named('Chris Prinz') }, [[AUTOMOGS_POST, excerpt.automogs, day(-62), 'employee_statement']]],
  [ONCALL, 'Modal identified noisy alerts as the next on-call workflow to automate', 'Engineering work', 'moderate', {}, [[STORY, excerpt.alerts, undefined, 'vendor_claim']]],
  ['modal-agent-sdk-compatibility', 'Modal tests whether coding agents can still use its SDK after changes', 'Engineering work', 'moderate', { date: '2026-10-28', state: 'open', usefulDays: 60, people: named('Erik Bernhardsson') }, [['https://www.youtube.com/watch?v=HJDekXH-h5c', 'using deprecated features', '2026-10-28', 'employee_statement']], 'How the company tests its own product, told in a talk, with nothing said to be left to carry.'],
  ['modal-actions-minute-rounding', 'Per-job minute rounding accounted for 12.2% of Modal’s GitHub Actions bill', 'Engineering work', 'strong', { date: '2026-11-03', state: 'open', people: named('Jonathon Belotti') }, [['https://x.com/jonobelotti_IO/status/2117639116292554757', 'Just found 12.2% of our Actions bill is this rounding up waste.', '2026-11-03', 'employee_statement']], 'An observation made to explain the company’s own product, and a month old with nothing newer.'],
  ['modal-model-apis-zdr-audit', 'Modal completed a zero-data-retention audit for Model APIs', 'Engineering work', 'strong', { date: '2026-11-30', state: 'resolved', people: named('Erik Bernhardsson') }, [['https://modal.com/zdr', 'We recently concluded an independent audit of Modal’s zero data retention (ZDR) compliance for Model APIs', '2026-11-30']], 'A finished audit of the product, already over when it was first read.'],
  ['modal-dojo-incremental-run-metrics', 'A Dojo review left one training-metrics change for triage', 'Engineering work', 'strong', { date: '2026-11-24', state: 'open', usefulDays: 30, people: named('Andrew Hinh') }, [['https://github.com/modal-labs/modal-dojo/pull/876', 'Requested by: @andrewhinh', '2026-11-24', 'own_repository']], 'What an AI reviewer left on one draft pull request: the tool at work, recorded under Agentic tools.'],
  [FORECAST, 'Chris Prinz built a forecast to flag changes in customer usage', 'Customer workflow', 'moderate', { date: '2026-09-23', people: named('Chris Prinz') }, [['https://www.linkedin.com/posts/chris-prinz_for-the-price-of-a-cocktail-in-nyc-37-activity-7508496672147070976-nwcW', 'Deviations from the forecast would trigger an alert to go engage the customer and see what’s going on.', '2026-09-23', 'employee_statement']], 'The same person’s work on his team’s own tooling as the finding it is merged into.'],
  ['modal-sdk-http-server-migration-check', 'An open WebSocket report awaits feedback on a server migration', 'Engineering work', 'moderate', { date: '2026-11-20', state: 'open', usefulDays: 30, people: named('Michael Waskom') }, [['https://github.com/modal-labs/modal-client/issues/4150', 'Can you see if this approach works for you?', '2026-11-20', 'own_repository']], 'A maintainer waiting for a user to reply on one issue, which is ordinary support work.'],
  ['modal-datology-inference-benchmarks', 'Modal benchmarked batch inference for Datology’s completed launch', 'Completed customer work', 'moderate', { state: 'resolved' }, [['https://modal.com/blog/datology-synthetic-data-generation', 'Modal ran internal benchmarks on a similar batch workload, giving the team an optimized starting point for performance.', '2026-12-08']], 'A customer story about the product, finished when it was first read.'],
  [SNOWFLAKE, 'Kenny Ning said agent queries accelerated Snowflake context work', 'Engineering work', 'moderate', { date: '2026-11-11', state: 'open', usefulDays: 45, people: named('Kenny Ning') }, [[KENNY_POST, excerpt.snowflake, '2026-11-11', 'employee_statement']]],
  ['modal-sre-agent-model-evals', 'Modal compared model quality and token cost for its internal SRE agent', 'Engineering work', 'moderate', { date: '2026-11-04', usefulDays: 60, people: named('Akshat Bubna') }, [['https://x.com/akshat_b/status/2118100977681355157', 'our evals for our internal SRE agent', '2026-11-04', 'employee_statement']], 'An agent the company runs for itself and how it chooses a model for it, which is a tool in ordinary use.'],
  ['modal-vm-sandbox-compatibility', 'Modal shipped a VM runtime for agent workloads that need a full Linux environment', 'Engineering work', 'moderate', { date: '2026-10-01', state: 'resolved', people: named('Erik Bernhardsson') }, [['https://modal.com/blog/vm-sandboxes-agent-computers', 'gVisor, which currently remains as our default runtime', '2026-10-01']], 'A product launch, shipped two months before it was read.'],
  [EVALUATION, 'Chris Prinz wants evidence on what improves GTM agent accuracy', 'Customer workflow', 'moderate', { date: '2026-12-03', usefulDays: 30, people: named('Chris Prinz') }, [['https://x.com/ChrisPrinz/status/2128492266444464253', 'Haven’t had to prioritize it yet', '2026-12-03', 'employee_statement']], 'He says in his own words that he has not had to prioritise it, so it is not something to open with.'],
  ['modal-parallel-agent-sessions', 'Paul Butler runs parallel coding sessions in sandboxes', 'Engineering work', 'moderate', { date: '2026-12-07', usefulDays: 30, people: named('Paul Butler') }, [['https://x.com/paulgb/status/2129950516679696674', 'My workflow involves spinning up many agent sessions at once', '2026-12-07', 'employee_statement']], 'One engineer describing how he works with coding agents: a tool in his own hands.'],
];
const heldFindings = () => HELD.map(([id, title, kind, strength, over, sources]) => ({ id, title, summary: title + '.', kind, strength, people: [], ...over, sources: sources.map(sourceOf), recordedAt: AT, confirmedAt: AT, runId: EARLIER }));
const reasons = Object.fromEntries(HELD.filter((row) => row[6]).map((row) => [row[0], row[6]]));
const KEPT = [SNOWFLAKE, ONCALL, AUTOMOGS];
// The agentic tools the account holds from the same pull request, as an earlier pass recorded them.
const heldTools = () => [['devin--not-stated', 'Devin', 'Cloud agent', 'Requested session for a docs change in modal-examples.'], ['devin-review--not-stated', 'Devin Review', 'Code review', 'Reviewed the docs change in modal-examples.']].map(([id, name, category, use]) => ({ id, name, category, team: 'Not stated', adoption: 'in_use', use, people: [], questions: [], sources: [sourceOf([PR, 'Link to Devin session. Requested by: @oacharles', day(-7), 'own_repository'])], recordedAt: AT, confirmedAt: AT, runId: EARLIER }));
// The recommendation the account held: the docs follow-up as the thing to raise, with a reason to write
// now on its pull request, and a second suggestion beside it.
const linksReason = 'The open pull request leaves three groups of links for a follow-up.';
const [LINKS_DATED, LINKS_UNTIL] = [day(-7), new Date(Date.now() + 14 * 864e5).toISOString()];
const heldOutreach = () => ({ person: 'owen-charles', message: 'Owen Charles requested the documentation link fix. Ask him which set of links to validate next.', whyNow: linksReason, whyNowBasis: { finding: DOCS, url: PR, passage: excerpt.links, date: LINKS_DATED, days: 21, until: LINKS_UNTIL }, findings: [DOCS, FORECAST], at: AT, runId: EARLIER });
const heldSuggestion = () => ({ person: 'chris-prinz', message: 'Chris Prinz builds the GTM team’s own tooling. Ask him what would show that a change to his agent improves its answers.', findings: [EVALUATION, FORECAST], at: AT, runId: EARLIER });
const retirements = () => HELD.filter((row) => row[6]).map((row) => ({ id: row[0], reason: row[6], ...(row[0] === FORECAST ? { into: AUTOMOGS } : {}) }));

test('a refresh puts every held finding to the test: a run that stops loses nothing, and one that finishes keeps what qualifies, retires the rest whole and settles the recommendation', async (t) => {
  await open(M, 'Modal', person('Owen Charles', 'Engineer'), person('Chris Prinz', 'GTM Engineer'), person('Kenny Ning', 'Data Engineer'));
  await updateAccount(M, (account) => {
    account.signals = { status: 'available', runId: account.run.id, startedAt: account.run.startedAt, finishedAt: AT, top: DOCS, findings: heldFindings(), tools: heldTools(), orgs: [] };
    account.outreach = heldOutreach();
    account.additionalOutreach = [heldSuggestion()];
  });
  await close(M);
  const all = idsOf(heldFindings());
  assert.deepEqual([all.length, Object.keys(reasons).length, KEPT.length], [20, 17, 3]);

  // ---- A refresh that stops before it records its outcome
  // The pass decides what goes and stages all of it. Nothing on the account has changed: the page lists
  // twenty, the recommendation is as it was, and its reason still stands.
  await admit(M);
  const staged = await retire(M, { findings: retirements() });
  assert.deepEqual([staged.staged.length, staged.notStaged, staged.staged.find((entry) => entry.id === FORECAST)], [17, undefined, { id: FORECAST, mergedInto: AUTOMOGS }]);
  assert.match(staged.note, /Nothing has changed on the account page yet\. These are retired when finish_signals records the outcome, and not at all if the run ends before that/);
  const during = await research.reviewAccount(M);
  assert.deepEqual([during.signals.findings.length, during.signals.findings.filter((entry) => entry.retiring).length, during.signals.retired, during.outreach.findings, during.outreach.whyNow], [20, 17, undefined, [DOCS, FORECAST], linksReason]);
  // Then the run fails. Held in code: every finding, every source, the finding named to lead, the
  // recommendation and its links are exactly what they were, and nothing is left staged for a later run.
  await research.settleRun(M, 'failed', { error: 'The model call failed.' });
  let account = await readAccount(M);
  assert.deepEqual([account.signals.findings, account.signals.tools, account.signals.top, account.signals.retired, account.signals.staged, account.outreach, account.additionalOutreach], [heldFindings(), heldTools(), DOCS, undefined, undefined, heldOutreach(), [heldSuggestion()]]);
  assert.equal(signals.signalsReadback(account).findings.some((entry) => entry.retiring), false);

  // ---- The refresh again, to the end
  await admit(M);
  assert.equal((await research.reviewAccount(M)).signals.findings.some((entry) => entry.retiring || entry.confirmedInThisRun), false);
  // One finding is kept on a source in the person's own words. LinkedIn is read through a search, so the
  // post has to be found again in this run, and it is.
  await signals.saveReceipts(M, [{ url: KENNY_POST, provider: 'Crustdata, through Deepline', kind: 'post', text: `I’m starting to see Snowflake usage at my company go up, and ${excerpt.snowflake}`, author: { name: 'Kenny Ning' }, date: day(-20) }]);
  const snowflake = await publish(M, {
    id: SNOWFLAKE,
    title: 'Kenny Ning’s team is speeding up its Snowflake context and access work',
    summary: 'Kenny Ning says agents querying Snowflake have made his team accelerate its existing work on table context and access patterns.',
    kind: 'Workload',
    strength: 'moderate',
    state: 'open',
    usefulDays: 45,
    people: [{ name: 'Kenny Ning' }],
    forRep: { changes: ['who', 'what'], whose: 'Kenny Ning and the team that owns the Snowflake tables', action: 'Write to Kenny Ning and ask which of the projects he had to speed up is furthest behind.' },
    sources: [cite(KENNY_POST, excerpt.snowflake, 'Kenny Ning says his team has to accelerate its existing projects.', { relation: 'employee_statement' })],
  });
  assert.deepEqual([snowflake.id, typeof snowflake.updated, snowflake.timing.stands, snowflake.sources], [SNOWFLAKE, 'string', 'current', 1]);
  // One is kept on what the company told a vendor it meant to automate next. The page states no date, so
  // the finding stands at no time and cannot lead, and is there for a rep to ask about.
  const oncall = await publish(M, {
    id: ONCALL,
    title: 'Modal named noisy alerts as the next on-call work to hand to an agent',
    summary: 'A customer story says humans still checked the early investigations and that the plan was to route the noisiest alerts through an agent before paging anyone.',
    unknown: 'Whether that has started, and who on the on-call rotation decides which alerts qualify.',
    kind: 'Workload',
    strength: 'weak',
    forRep: { changes: ['what'], whose: 'The engineers on the on-call rotation', action: 'Ask whether the noisiest alerts are screened yet, and who decides which ones qualify.' },
    sources: [cite(STORY, excerpt.alerts, 'A vendor’s customer story says the company planned to route its noisiest alerts through an agent.', { relation: 'vendor_claim' })],
  });
  assert.deepEqual([oncall.id, oncall.timing], [ONCALL, { stands: 'undated' }]);
  // One could not be checked: its post is on LinkedIn and this run's search did not return it. Held in
  // code: the publish is refused and the finding is left exactly as the earlier run saved it. A read that
  // failed retires nothing.
  await assert.rejects(publish(M, { id: AUTOMOGS, title: 'Modal’s GTM team sends enrichment and campaign requests to AutoMOGS', summary: 'Chris Prinz built an internal agent that teammates send enrichment, campaign and analysis requests to in Slack.', kind: 'Tooling', strength: 'moderate', people: [{ name: 'Chris Prinz' }], forRep: { changes: ['who'], whose: 'Chris Prinz', action: 'Ask Chris Prinz which of those requests still need an engineer.' }, sources: [cite(AUTOMOGS_POST, excerpt.automogs, 'Chris Prinz says teammates send requests to the agent in Slack.', { relation: 'employee_statement' })] }), /LinkedIn shows this page only to someone signed in/);
  assert.deepEqual((await readAccount(M)).signals.findings.find((entry) => entry.id === AUTOMOGS), heldFindings().find((entry) => entry.id === AUTOMOGS));

  // Ordinary adoption stays on the account as a tool. The pull request the old lead finding rested on is
  // recorded as the tool at work, and the answer names the finding that rests on the same page, for the
  // pass to look at again.
  const recorded = await tool(M, { name: 'Devin', category: 'Cloud agent', team: 'Not stated', adoption: 'in_use', use: 'Requested session for a docs change in modal-examples.', sources: [cite(PR, 'Link to Devin session. Requested by: @oacharles', 'The pull request links the session an engineer requested.', { date: day(-7) })] });
  assert.deepEqual([recorded.id, recorded.adoption, recorded.alsoAFinding.findings], ['devin--not-stated', 'in_use', [{ id: DOCS, title: 'Modal’s examples PR leaves three groups of links for follow-up' }]]);
  assert.match(recorded.alsoAFinding.note, /if all it says is that the tool is in use, or what the tool did in one pull request, retire it/);

  // The other seventeen are retired, each with its reason: the product, ordinary work, a tool at work,
  // what was already over, what its owner said is not a priority, and one that is the same person's
  // work as a finding that stays. The finding an earlier pass named to lead is among them.
  await retire(M, { findings: retirements() });
  await assert.rejects(finish(M, { top: DOCS, stopReason: 'Ran every lane and put each held finding to the test.' }), /is staged to be retired in this run/);
  const done = await finish(M, { top: SNOWFLAKE, stopReason: 'Ran every lane and the survey, and put each of the twenty held findings to the test.' });
  t.diagnostic(`${M} ${JSON.stringify({ published: idsOf(done.findings), retired: done.retiredNow.length, notJudged: done.notJudgedInThisRun?.findings })}`);
  // The strongest current finding leads, and the rest follow by date: the one that has aged, then the
  // one no source dates.
  assert.deepEqual(done.findings.map((entry) => [entry.id, entry.timing.stands, entry.strongest]), [[SNOWFLAKE, 'current', true], [AUTOMOGS, 'aged', undefined], [ONCALL, 'undated', undefined]]);
  assert.deepEqual([done.retiredNow.length, done.retiredNow.find((entry) => entry.id === FORECAST), done.retired.findings.length], [17, { id: FORECAST, mergedInto: AUTOMOGS }, 17]);
  // Held in code: the one finding this run passed no judgement on is named, so it is not on the page
  // only because nobody looked again.
  assert.deepEqual(done.notJudgedInThisRun.findings, [AUTOMOGS]);
  assert.match(done.notJudgedInThisRun.note, /Leave one only because its source could not be read or searched in this run/);

  // Held in code: nothing was deleted. Every one of the twenty is on the record, published or retired, and
  // a retired finding is whole, with its sources, the reason and the run that retired it.
  account = await readAccount(M);
  const retired = account.signals.retired;
  assert.deepEqual([idsOf(account.signals.findings).sort(), [...idsOf(account.signals.findings), ...idsOf(retired)].sort(), account.signals.top, account.signals.staged], [[...KEPT].sort(), [...all].sort(), SNOWFLAKE, undefined]);
  for (const entry of retired) {
    const { retired: why, ...finding } = entry;
    assert.deepEqual(finding, heldFindings().find((saved) => saved.id === entry.id), entry.id);
    assert.deepEqual(why, { at: why.at, runId: account.run.id, reason: reasons[entry.id], ...(entry.id === FORECAST ? { into: AUTOMOGS } : {}) }, entry.id);
  }
  // The research and the account agent are shown what was retired and why, apart from what is published.
  const review = await research.reviewAccount(M);
  assert.deepEqual([review.signals.findings.length, review.signals.retired.findings.find((entry) => entry.id === EVALUATION).reason, review.signals.retired.findings.find((entry) => entry.id === DOCS).sources], [3, reasons[EVALUATION], [PR]]);
  assert.match(review.signals.retired.note, /These are not published\..*never when the reason says the team set the matter aside/);

  // Held in code: what rested on a retired finding does not go on standing, and nothing of it is
  // rewritten. Both recommendations keep their words, their reason and their links to the retired
  // findings exactly as saved. Only the link to the merged finding has moved to the one that stays.
  assert.deepEqual([account.outreach, account.additionalOutreach], [{ ...heldOutreach(), findings: [DOCS, AUTOMOGS] }, [{ ...heldSuggestion(), findings: [EVALUATION, AUTOMOGS] }]]);
  // Read back, each is withheld whole, though each also cites a finding that still stands: no note, no
  // reason to write now and no version to draft from, only who it named and which findings went.
  assert.deepEqual([review.outreach.message, review.outreach.whyNow, review.outreach.version, review.outreach.retiredFindings, review.outreach.findings, /is withheld/.test(review.outreach.messageWithheld), review.outreach.recordedInThisRun], [undefined, undefined, undefined, [DOCS], [AUTOMOGS], true, false]);
  assert.deepEqual(review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.version, entry.retiredFindings, entry.findings]), [['chris-prinz', undefined, undefined, [EVALUATION], [AUTOMOGS]]]);
  // The account agent then records it again from what is published. A retired finding cannot be cited.
  const note = 'Kenny Ning says his team had to speed up its Snowflake context and access work. Ask him which of those projects is furthest behind.';
  await assert.rejects(recommend(M, { person: 'kenny-ning', message: note, findings: [DOCS] }), new RegExp(`Not published findings: ${DOCS}`));
  assert.deepEqual((await recommend(M, { person: 'kenny-ning', message: note, findings: [SNOWFLAKE] })).findings, [SNOWFLAKE]);

  // ---- What was judged once is not published again by finding the page again
  // The same pull request, under another title and with no id. Held in code: it is the retired finding,
  // nothing cited is new, and it is refused before a page is read, with the reason it was retired for.
  const again = { title: 'An examples pull request leaves links for a follow-up', summary: 'An open pull request that fixes documentation links leaves external, dashboard and code links for later.', kind: 'Engineering work', strength: 'moderate', people: [{ name: 'Owen Charles' }], forRep: { changes: ['what'], whose: 'Owen Charles', action: 'Ask which set of links to validate next.' }, sources: [cite(PR, excerpt.links, 'The pull request leaves three groups of links for a follow-up.', { date: day(-7) })] };
  await assert.rejects(publish(M, again), new RegExp(`The account held this finding as “${DOCS}” and the research retired it on \\d{4}-\\d\\d-\\d\\d: ${reasons[DOCS].slice(0, 40)}.*Every source cited now is one it already rested on`));
  assert.equal((await readAccount(M)).signals.findings.length, 3);
  // Given its id, it comes back on purpose, under the id and the first date it had. The answer says it
  // was retired and why, and that its source is the evidence for two tool records.
  const back = await publish(M, { ...again, id: DOCS });
  assert.deepEqual([back.id, /The research retired this finding on .* It is published again/.test(back.restored), idsOf(back.alsoATool.tools).sort()], [DOCS, true, ['devin--not-stated', 'devin-review--not-stated']]);
  assert.match(back.alsoATool.note, /is recorded there and is not a signal/);
  account = await readAccount(M);
  assert.deepEqual([account.signals.findings.find((entry) => entry.id === DOCS).recordedAt, account.signals.retired.length, account.signals.retired.some((entry) => entry.id === DOCS)], [AT, 16, false]);
  // And retired again, it is back among the seventeen, once.
  await retire(M, { findings: [{ id: DOCS, reason: reasons[DOCS] }] });
  const settled = await finish(M, { top: SNOWFLAKE, stopReason: 'Ran every lane and the survey, and put each of the twenty held findings to the test.' });
  assert.deepEqual([idsOf(settled.findings), settled.retiredNow, (await readAccount(M)).signals.retired.filter((entry) => entry.id === DOCS).length, (await readAccount(M)).signals.retired.length], [[SNOWFLAKE, AUTOMOGS, ONCALL], [{ id: DOCS }], 1, 17]);
  await close(M);
});

// ---------------------------------------------------------------- Two recipients, and what each was written from
// An account with a recommended contact and two suggestions kept beside it, as the record holds them: the
// first rests on one finding, the second on that finding and on another, and the third cites nothing. Each
// has a draft that has come through Prose. Then the research retires the finding only the second needs,
// and later the one both rest on.
const R = 'pair.example.com';
const COMPARED = `https://${R}/engineering/notes/three-agents-on-billing`;
const LINKS = `https://${R}/engineering/notes/docs-links`;
const pair = {
  compared: 'I ran three coding agents on our billing service for two weeks. Two of them could not get through our monorepo build, and I am still fixing their pull requests by hand.',
  links: 'The broken documentation links are fixed, and the external and dashboard links are left for a follow-up.',
};
web.set(COMPARED, `# Three coding agents on billing\n\nBy Priya Shah\n\n${pair.compared}`);
web.set(LINKS, `# Documentation links\n\n${pair.links}`);
const [PRIYA, OWEN, SAM] = ['priya-shah', 'owen-hale', 'sam-ito'];
// The moment the second suggestion's reason runs to, fixed so the saved record can be compared with itself.
const [LINKS_SEEN, LINKS_RUNS_TO] = [day(-3), new Date(Date.now() + 18 * 864e5).toISOString()];
const THROUGH = { provider: 'Prose', status: 'kept', at: AT, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } } };
const draftTo = (who, name, findings, key) => ({ id: `${who}-v1`, person: who, version: 1, ...(key ? { recommendationKey: key } : {}), at: AT, to: { name, title: 'Engineer' }, email: { subject: 'A question about the work', body: `${name.split(' ')[0]}, a question about what your notes describe.` }, linkedin: `${name.split(' ')[0]}, a short note about what you wrote.`, findings, feedback: [], polish: THROUGH });

test('a recommendation written from a retired finding is withheld for whoever it names, with its reason and its draft, while one beside it that still stands, or cites nothing, is as it was', async () => {
  await open(R, 'Pairwise Billing', person('Priya Shah', 'CTO'), person('Owen Hale', 'Engineer'), person('Sam Ito', 'Head of Developer Experience'));
  const compared = await publish(R, { title: 'The CTO compared three coding agents and is still fixing their pull requests', summary: 'Priya Shah ran three coding agents on the billing service for two weeks and says two could not get through the monorepo build, and that she is still fixing their pull requests by hand.', kind: 'Tooling', strength: 'strong', state: 'open', usefulDays: 30, people: [{ name: 'Priya Shah' }], forRep: { changes: ['who', 'what'], whose: 'Priya Shah, who ran the comparison herself', action: 'Write to Priya Shah and ask what the two agents that failed could not get through.' }, sources: [cite(COMPARED, pair.compared, 'Priya Shah says two of three agents could not get through the build.', { relation: 'employee_statement', date: day(-4), author: { name: 'Priya Shah', role: 'CTO' } })] });
  const links = await publish(R, { title: 'A documentation pull request leaves links for a follow-up', summary: 'The engineering notes say the broken documentation links are fixed and that external and dashboard links are left for later.', kind: 'Engineering work', strength: 'moderate', state: 'open', usefulDays: 21, people: [{ name: 'Owen Hale' }], forRep: { changes: ['what'], whose: 'Owen Hale', action: 'Ask which set of links to validate next.' }, sources: [cite(LINKS, pair.links, 'The engineering notes say some links are left for a follow-up.', { date: LINKS_SEEN })] });
  await finish(R, { top: compared.id, stopReason: 'Read the engineering notes.' });

  // The recommended contact, recorded by the account agent, with a reason to write now on her own note.
  const priyaNote = 'Priya Shah compared three coding agents on the billing service herself. Ask her what the two that failed could not get through.';
  const priyaReason = 'She wrote this week that she is still fixing their pull requests by hand.';
  await recommend(R, { person: PRIYA, message: priyaNote, whyNow: { reason: priyaReason, finding: compared.id, source: COMPARED }, findings: [compared.id] });
  // Beside it: one for Owen that rests on the links and on the comparison, with its own reason, and one
  // for Sam that was written from his role alone and cites nothing.
  const owenAdvice = { person: OWEN, message: 'Owen Hale fixed the documentation links on the service the CTO tested agents on. Ask him which set of links to validate next.', whyNow: 'The notes leave two groups of links for a follow-up.', whyNowBasis: { finding: links.id, url: LINKS, passage: pair.links, date: LINKS_SEEN, days: 21, until: LINKS_RUNS_TO }, findings: [links.id, compared.id], at: AT, runId: 'an-earlier-run' };
  const samAdvice = { person: SAM, message: 'Sam Ito runs developer experience. Ask him which engineering work the team would hand off first.', findings: [], at: AT, runId: 'an-earlier-run' };
  await updateAccount(R, (account) => void (account.additionalOutreach = [structuredClone(owenAdvice), structuredClone(samAdvice)]));
  await close(R);
  const before = await readAccount(R);
  const keyOfAdvice = (who) => signals.recommendationKey(signals.savedOutreach(before, who));
  // A draft for each, as saved once Prose has answered. Priya's and Owen's were written for their
  // recommendation, and Owen's cites only the comparison. Sam's was asked for in a thread, for no
  // recommendation in particular, and cites the links.
  const draftsFile = join(process.env.ACCOUNT_STORE_DIR, 'outreach', R + '.json');
  mkdirSync(dirname(draftsFile), { recursive: true });
  writeFileSync(draftsFile, JSON.stringify({ domain: R, drafts: [draftTo(PRIYA, 'Priya Shah', [compared.id], keyOfAdvice(PRIYA)), draftTo(OWEN, 'Owen Hale', [compared.id], keyOfAdvice(OWEN)), draftTo(SAM, 'Sam Ito', [links.id])], requests: [] }, null, 2));
  const savedDrafts = readFileSync(draftsFile, 'utf8');

  // What each reader is handed, for each of the three: the account agent's readback, which a Slack thread
  // resolves a recommendation from, and the draft a rep may send from Slack.
  const standing = async () => {
    const account = await readAccount(R);
    return Object.fromEntries([PRIYA, OWEN, SAM].map((who) => [who, signals.standingOutreach(account, Date.now(), who)]));
  };
  const sendable = async () => Object.fromEntries(await Promise.all([PRIYA, OWEN, SAM].map(async (who) => [who, (await outreach.latestDraft(R, who)).ready])));
  const versions = Object.fromEntries(Object.entries(await standing()).map(([who, read]) => [who, read.version]));
  // Today all three stand, each with its note, the two reasons are handed on, and each draft may be sent.
  let read = await standing();
  assert.deepEqual([read[PRIYA].message, read[PRIYA].whyNow, read[OWEN].message, read[OWEN].whyNow, read[SAM].message, read[SAM].whyNow], [priyaNote, priyaReason, owenAdvice.message, owenAdvice.whyNow, samAdvice.message, undefined]);
  assert.deepEqual([Object.values(versions).every((version) => /^[a-f0-9]{64}$/.test(version)), await sendable()], [true, { [PRIYA]: true, [OWEN]: true, [SAM]: true }]);

  // ---- The research retires the finding only Owen's rests on
  await admit(R);
  await retire(R, { findings: [{ id: links.id, reason: 'Links a pull request left for later: ordinary work that changes nothing a rep would do.' }] });
  await finish(R, { top: compared.id, stopReason: 'Ran every lane again and put both held findings to the test.' });
  // Held in code: nothing on either record was rewritten. The two beside the recommended one are as they
  // were saved, links and reason included, and so is the recommended one.
  let account = await readAccount(R);
  assert.deepEqual([account.outreach, account.additionalOutreach, readFileSync(draftsFile, 'utf8')], [before.outreach, [owenAdvice, samAdvice], savedDrafts]);
  // Held in code: Owen's is withheld whole, though it also cites the comparison, which is still published.
  // No note, no reason to write now and no version to draft from: who it named, the finding that went and
  // the one that stays. Priya's is exactly what it was, under the same version, and so is Sam's, which
  // cited nothing to begin with.
  read = await standing();
  assert.deepEqual([read[OWEN].message, read[OWEN].whyNow, read[OWEN].whyNowBasis, read[OWEN].version, read[OWEN].retiredFindings, read[OWEN].findings], [undefined, undefined, undefined, undefined, [links.id], [compared.id]]);
  assert.match(read[OWEN].messageWithheld, /^A recommendation was saved for this person and is withheld\. It was written from a finding the research has since taken off the page/);
  assert.deepEqual([read[PRIYA].message, read[PRIYA].whyNow, read[PRIYA].version, read[PRIYA].retiredFindings, read[SAM].message, read[SAM].version, read[SAM].findings], [priyaNote, priyaReason, versions[PRIYA], undefined, samAdvice.message, versions[SAM], []]);
  // The account agent is shown all three, so it knows which to record again, and the Slack card still
  // opens on the recommended contact with her reason.
  let review = await research.reviewAccount(R);
  assert.deepEqual([review.outreach.message, review.additionalOutreach.map((entry) => [entry.person, entry.message, entry.retiredFindings])], [priyaNote, [[OWEN, undefined, [links.id]], [SAM, samAdvice.message, undefined]]]);
  let card = JSON.stringify(report(account));
  assert.deepEqual([card.includes('Ask her what the two that failed could not get through'), card.includes('Why now'), card.includes('Owen Hale')], [true, true, false]);
  // Held in code: the drafts agree with that, in Slack as on the page. Priya's may still be sent. Owen's
  // cites only a published finding, and is not sent, because the recommendation it was written for is
  // withheld. Sam's cites the retired finding and is read as no draft at all. Neither is deleted.
  assert.deepEqual(await sendable(), { [PRIYA]: true, [OWEN]: false, [SAM]: false });
  assert.match((await outreach.latestDraft(R, OWEN)).note, /^The latest draft to Owen Hale is not sent\. It was written for a recommendation that has since changed or been withdrawn\./);
  assert.match((await outreach.latestDraft(R, SAM)).note, /^No draft is saved for “sam-ito”/);
  // And a draft cannot be written for the withheld recommendation, by the version a page or a thread held.
  const [owenBrief, priyaBrief] = [await outreachBrief(R, OWEN, Date.now(), versions[OWEN]), await outreachBrief(R, PRIYA, Date.now(), versions[PRIYA])];
  assert.deepEqual([owenBrief.ready, /changed or was withdrawn/.test(owenBrief.note), priyaBrief.ready, priyaBrief.recommended.message], [false, true, true, priyaNote]);

  // ---- Then the finding both rest on goes too, and no finding is left
  await retire(R, { findings: [{ id: compared.id, reason: 'Retired here to show what a recommendation is read as once nothing it cites is published.' }] });
  const none = await finish(R, { stopReason: 'Nothing the sources show is left that changes who a rep would contact, what they would bring up or when.' });
  assert.deepEqual(none.findings, []);
  account = await readAccount(R);
  assert.deepEqual([account.outreach, account.additionalOutreach], [before.outreach, [owenAdvice, samAdvice]]);
  // Held in code: the rep is shown no note and no reason to write now for either, anywhere. The reason
  // saved for each is still on the record with the day it ran to, which is ahead, and is not handed on.
  read = await standing();
  assert.deepEqual([read[PRIYA].message, read[PRIYA].whyNow, read[PRIYA].retiredFindings, read[OWEN].whyNow, read[OWEN].retiredFindings, read[OWEN].findings], [undefined, undefined, [compared.id], undefined, [links.id, compared.id], []]);
  assert.ok(Date.parse(account.outreach.whyNowBasis.until) > Date.now() && Date.parse(account.additionalOutreach[0].whyNowBasis.until) > Date.now());
  card = JSON.stringify(report(account));
  assert.deepEqual([card.includes('could not get through'), card.includes('Why now'), card.includes('Start with')], [false, false, false]);
  assert.deepEqual(await sendable(), { [PRIYA]: false, [OWEN]: false, [SAM]: false });
  // The one that cited nothing is still a recommendation, as it was written.
  assert.deepEqual([read[SAM].message, read[SAM].version, read[SAM].messageWithheld], [samAdvice.message, versions[SAM], undefined]);
  review = await research.reviewAccount(R);
  assert.deepEqual([review.outreach.message, review.outreach.retiredFindings, review.additionalOutreach.map((entry) => [entry.person, typeof entry.message])], [undefined, [compared.id], [[OWEN, 'undefined'], [SAM, 'string']]]);

  // ---- A finding published again, and a recommendation recorded again
  // The comparison comes back on purpose, from the same note. Held in code: Priya's recommendation stands
  // again exactly as it was saved, under the same version, with its reason and its draft. Owen's still
  // rests on the links, which stay retired, so it stays withheld.
  await publish(R, { id: compared.id, title: 'The CTO compared three coding agents and is still fixing their pull requests', summary: 'Priya Shah ran three coding agents on the billing service for two weeks and says two could not get through the monorepo build, and that she is still fixing their pull requests by hand.', kind: 'Tooling', strength: 'strong', state: 'open', usefulDays: 30, people: [{ name: 'Priya Shah' }], forRep: { changes: ['who', 'what'], whose: 'Priya Shah, who ran the comparison herself', action: 'Write to Priya Shah and ask what the two agents that failed could not get through.' }, sources: [cite(COMPARED, pair.compared, 'Priya Shah says two of three agents could not get through the build.', { relation: 'employee_statement', date: day(-4), author: { name: 'Priya Shah', role: 'CTO' } })] });
  await finish(R, { top: compared.id, stopReason: 'Published the comparison again from the note it rests on.' });
  read = await standing();
  assert.deepEqual([read[PRIYA].message, read[PRIYA].whyNow, read[PRIYA].version, read[OWEN].message, read[OWEN].retiredFindings, await sendable()], [priyaNote, priyaReason, versions[PRIYA], undefined, [links.id], { [PRIYA]: true, [OWEN]: false, [SAM]: false }]);
  // The account agent records a recommendation for Owen again, from what is published now. It replaces
  // the recommended one, and it stands: a rep is shown what the parent wrote today.
  const owenNow = 'Owen Hale works on the billing service the CTO tested three coding agents on. Ask him which of their pull requests he is still fixing.';
  // Held in code: the comparison is in Priya Shah's own words, so she is who a rep starts with. Naming
  // somebody else is the account agent's to choose, and it says why. Left unsaid, it is refused.
  await assert.rejects(recommend(R, { person: OWEN, message: owenNow, findings: [compared.id] }), /is in Priya Shah’s own words, and you recommended Owen Hale\..*say in `lead\.contactWhy`/);
  await recommend(R, { person: OWEN, message: owenNow, findings: [compared.id], lead: { finding: compared.id, contactWhy: 'Owen Hale works on the billing service day to day and is the one fixing the pull requests she describes.' } });
  account = await readAccount(R);
  assert.deepEqual([signals.standingOutreach(account).message, signals.standingOutreach(account).retiredFindings, JSON.stringify(report(account)).includes('which of their pull requests he is still fixing')], [owenNow, undefined, true]);
  // The draft written for the recommendation Owen had before is not this one's, so it is still not sent.
  assert.equal((await outreach.latestDraft(R, OWEN)).ready, false);
  assert.equal(readFileSync(draftsFile, 'utf8'), savedDrafts);
  await close(R);
});

// ---------------------------------------------------------------- None is a complete answer
const Z = 'zero.example.com';
const BENCH = `https://${Z}/blog/a-faster-scheduler`;
const HOWTO = `https://${Z}/engineering/how-we-deploy`;
const zero = { bench: 'The new scheduler places jobs forty percent faster in our benchmark.', deploy: 'Every service deploys from the main branch through the same pipeline.' };
for (const [url, text] of [[BENCH, zero.bench], [HOWTO, zero.deploy]]) web.set(url, text);

test('none is a complete answer: a pass can finish with no finding, and a refresh can retire every one the account held', async () => {
  // A first pass that found nothing worth publishing records its outcome like any other.
  await admit('empty.example.com');
  const nothing = await finish('empty.example.com', { stopReason: 'Read the blog, the repositories and the job posts. All of it is the product or ordinary work.' });
  assert.deepEqual([nothing.recorded, nothing.status, nothing.findings, nothing.retired, nothing.notJudgedInThisRun], [true, 'available', [], undefined, undefined]);
  await close('empty.example.com');

  // An account that holds two findings, one of them named to lead, and a recommendation that cites both.
  await open(Z, 'Zephyr Compute', person('Lena Ortiz', 'VP of Engineering'));
  const forRep = { changes: ['what'], whose: 'The scheduling team', action: 'Ask how the new scheduler is doing in production.' };
  const bench = await publish(Z, { title: 'The new scheduler is forty percent faster', summary: 'The blog says the new scheduler places jobs forty percent faster in the company’s benchmark.', kind: 'Engineering work', strength: 'strong', state: 'open', usefulDays: 30, forRep, sources: [cite(BENCH, zero.bench, 'The blog says the new scheduler is faster in a benchmark.', { date: day(-4) })] });
  const deploy = await publish(Z, { title: 'Every service deploys through one pipeline', summary: 'The engineering pages say every service deploys from the main branch through the same pipeline.', kind: 'Tooling', strength: 'moderate', state: 'open', usefulDays: 30, forRep, sources: [cite(HOWTO, zero.deploy, 'The engineering pages describe one deployment pipeline.', { date: day(-9) })] });
  await finish(Z, { top: bench.id, stopReason: 'Read the blog and the engineering pages.' });
  const message = 'Lena Ortiz leads engineering. Ask her how the new scheduler is doing in production.';
  await recommend(Z, { person: 'lena-ortiz', message, whyNow: { reason: 'The blog reported the benchmark this week.', finding: bench.id, source: BENCH }, findings: [bench.id, deploy.id] });
  await close(Z);

  // A refresh judges both as what they are: a benchmark of the product, and a description of how the
  // company works. Both are retired, and the pass finishes naming nothing.
  await admit(Z);
  await retire(Z, { findings: [{ id: bench.id, reason: 'A benchmark of the company’s own product, with no work left for anyone to carry.' }, { id: deploy.id, reason: 'A description of how the company deploys, which changes nothing a rep would do.' }] });
  const done = await finish(Z, { stopReason: 'Ran every lane again. Nothing the sources show changes who a rep would contact, what they would bring up or when.' });
  assert.deepEqual([done.status, done.findings, done.retiredNow, idsOf(done.retired.findings), done.notJudgedInThisRun, done.topNote], ['available', [], [{ id: bench.id }, { id: deploy.id }], [deploy.id, bench.id], undefined, undefined]);
  // Held in code: nothing leads and nothing is named to, and the two are kept. The recommendation is on
  // the record as it was saved, and is withheld whole: with every finding it was written from retired,
  // a rep is shown no note and no reason to write now.
  const account = await readAccount(Z);
  assert.deepEqual([account.signals.status, account.signals.findings, account.signals.top, signals.leadFinding(account.signals), account.signals.retired.length], ['available', [], undefined, undefined, 2]);
  const stale = signals.standingOutreach(account);
  assert.deepEqual([account.outreach.message, account.outreach.findings, stale.message, stale.whyNow, stale.retiredFindings, stale.findings, /is withheld/.test(stale.messageWithheld)], [message, [bench.id, deploy.id], undefined, undefined, [bench.id, deploy.id], [], true]);
  // The account agent still names a person and a question, with nothing to cite.
  assert.deepEqual(await recommend(Z, { person: 'lena-ortiz', message: 'Lena Ortiz leads engineering. Ask her which engineering work the team would hand off first.' }), { recorded: true, person: 'lena-ortiz', findings: [] });
  await close(Z);
  // And whoever drafts later is told there is nothing to open a message with.
  const brief = await outreachBrief(Z);
  assert.deepEqual([brief.ready, brief.findings.length, /Do not draft/.test(brief.noEvidence)], [true, 0, true]);
  // A refresh after that starts from the two retired findings as what is already known, and holds none.
  await admit(Z);
  const review = await research.reviewAccount(Z);
  assert.deepEqual([review.signals.findings, idsOf(review.signals.retired.findings).sort()], [[], [bench.id, deploy.id].sort()]);
  await research.settleRun(Z, 'cancelled');
});

// ---------------------------------------------------------------- What the agents are told
test('the specialist is told to research widely and publish what changes who, what or when, and both agents are told what a refresh does with what is held', () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const guide = read('../agent/subagents/signals/instructions.md');
  // Research is not shortened to publish less, and what is not published still reaches the rep.
  assert.match(guide, /Research widely and publish narrowly\. Run every lane below on every pass, people’s posts on X included/);
  assert.match(guide, /searching less is never the way to publish less/);
  assert.match(guide, /What you left out or retired is still account context/);
  // The test comes first under “What makes a signal”, before the three questions it is followed by.
  const test1 = guide.indexOf('A finding is published for one reason: it changes what a rep does');
  assert.ok(test1 > guide.indexOf('## What makes a signal') && test1 < guide.indexOf('**Is it work someone there still has to carry?**'));
  for (const part of [/contact \*\*someone else\*\*/, /bring up \*\*something specific\*\*/, /write \*\*at another time\*\*/]) assert.match(guide, part);
  assert.match(guide, /A line that begins “Ask them about” can be written for anything at all, so being able to write one shows nothing/);
  assert.match(guide, /\*\*Whose pain or decision is it\?\*\* A signal belongs to somebody/);
  // What is not a signal: a tool at work, whoever makes it, what the team set aside, and what was over.
  assert.match(guide, /Neither is what the tool did there: a session somebody requested, a pull request an agent wrote or reviewed, what its review left for a follow-up/);
  assert.match(guide, /it is the same when the tool is Devin\. Record the tool with `publish_tool`/);
  assert.match(guide, /\*\*What they have said is not a priority\.\*\* .*take them at their word/);
  assert.match(guide, /\*\*What was already over\.\*\*/);
  assert.match(guide, /\*\*One event, one finding\.\*\* Several sources about the same event, project or decision are one finding/);
  assert.match(guide, /\*\*None is a complete answer\.\*\*/);
  assert.match(guide, /Do not publish the best of what you found so that there is something to show/);
  // A refresh is a full pass, then every held finding gets the same test, and a failed read retires nothing.
  assert.match(guide, /A refresh is a full pass first\. Run the lanes, the X lookups and the survey as on a first pass/);
  assert.match(guide, /Give every one of them the same test as something you found today: none stays on the page because it is already there, and none comes off because it is old news to you/);
  assert.match(guide, /A read that failed says nothing about the finding, and is never a reason to retire one/);
  assert.match(guide, /Nothing comes off the page while you work/);
  assert.match(guide, /If the run stops before that, the account keeps every finding it had\. A retired finding is not deleted either/);
  assert.match(guide, /With no finding published, leave `top` out/);

  // The tools say the same, so the two cannot pull apart, and the new tool takes its wording from the
  // one place the others do.
  assert.match(signalTools.publish_finding.description, /A finding is published for one reason: it changes who a rep should contact, what specifically they should bring up, or when/);
  assert.match(signalTools.publish_finding.description, /Publishing nothing is a complete result/);
  assert.match(signalTools.retire_findings.description, /Never retire a finding only because its source could not be read or searched in this run/);
  assert.match(signalTools.retire_findings.description, /not at all if the run ends before that\. A retired finding is not deleted/);
  assert.match(signalTools.finish_signals.description, /an account with no finding is a complete result/);
  assert.deepEqual(Object.keys(signalTools.retire_findings.inputSchema.shape), ['domain', 'findings']);
  assert.deepEqual(Object.keys(signalTools.publish_finding.inputSchema.shape.forRep.shape), ['changes', 'whose', 'action']);
  const tool = read('../agent/subagents/signals/tools/retire_findings.ts');
  assert.ok(tool.includes('description: signalTools.retire_findings.description') && tool.includes('inputSchema: signalTools.retire_findings.inputSchema') && tool.includes('retireFindings(domain, findings)'));
  // A scout brings back what the judgement needs and makes none of it. It still has no tool that writes.
  const scout = read('../agent/subagents/signals/subagents/scout/instructions.md');
  assert.match(scout, /that the team has set it aside or does not treat it as a priority, bring back the passage that says so/);
  assert.match(scout, /Do not rank the sources, recommend anyone or draw a conclusion across them/);

  // The account agent expects few findings, reads the judgement, and treats what was retired as context.
  const root = read('../agent/instructions.md');
  assert.match(root, /so one or two findings, or none, is a normal result and not a pass that fell short/);
  assert.match(root, /A finding comes with `forRep`/);
  assert.match(root, /`review_account` lists under `signals\.retired` what the research took off the page/);
  assert.match(root, /when its reason says the team set the matter aside, do not have the rep raise it/);
  assert.match(root, /Do not ask `signals` for more findings, and do not treat a short list as a gap/);
  assert.match(root, /If `signals` failed or stopped before it finished, nothing was retired and the account holds what it held/);
  // What was written from a retired finding is withheld until the account agent records it again, for
  // either recipient, and neither agent rebuilds it. One that cited nothing is left alone.
  assert.match(guide, /A saved recommendation that cites a finding you retire is withheld from the rep from that moment, whole and as it was saved/);
  assert.match(root, /is withheld from that moment, for the first contact and for one kept beside it alike/);
  assert.match(root, /Do not repeat it, and do not rebuild it from the findings that are left/);
  assert.match(root, /one that cites no finding is untouched/);
  assert.match(root, /A recommendation that `review_account` lists with `messageWithheld` has no version and is not drafted from or sent from/);

  // Which of two current findings leads is a comparison of the two, for Signals and for the recommended
  // outreach alike: five things weighed together, with no kind of source and no word ranked above another.
  const five = (who) => new RegExp(`set them side by side on five things: how specific each is, whether the person says it in their own words about their own work, how recent it is, whether it names friction that is still unresolved, and whether its owner is someone ${who} can reach`);
  assert.match(guide, /When two current findings could each lead, /);
  assert.match(guide, five('a rep'));
  assert.match(root, /When two current findings could each carry the recommendation, /);
  assert.match(root, five('the rep'));
  for (const text of [guide, root]) {
    assert.match(text, /A leader who compared tools at first hand and then described what got in the way is usually a better conversation, with that leader, than a general engineering announcement/);
    assert.match(text, /A deadline with a day on it, or a pain a whole team says it has, can still (lead|be the one to raise)/);
    assert.match(text, /no kind of source and no word in a title puts one above the other/);
  }
  const top = signalTools.finish_signals.inputSchema.shape.top.description;
  assert.match(top, /compare how specific each is, whether it is first-person evidence, how recent it is, whether it names friction still unresolved, and whether its owner can be reached/);
  assert.match(top, /No kind of source and no word in a title ranks one above the other/);

  // The rule is the same for every account. None is named in what an agent is told or in the code that
  // holds it: the fixture above is in this file alone.
  for (const [name, text] of [['signals instructions', guide], ['scout instructions', scout], ['account agent instructions', root], ['lib/signal-tools.ts', read('../lib/signal-tools.ts')], ['lib/signals.ts', read('../lib/signals.ts')]]) assert.doesNotMatch(text, /\bModal\b|modal\.com|modal-labs|AutoMOGS|\bDojo\b|Datology|Snowflake/, name);
});
