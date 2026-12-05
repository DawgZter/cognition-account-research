// Which evidence becomes a signal, and in what order. An offline exercise over four kinds of case: work
// that is present and corroborated, sources that disagree, something that has gone stale, and things that
// are not signals at all. Everything here is made up: an invented company, invented pages, no provider and
// no network. Nothing in it is a real account's research.
//
// Two different things are held. The first tests run the cases through the library, which decides what it
// can: one finding per fact however many sources, each source's own date and author, and the order they
// are read in. The last test holds the judgement that only the specialist can make, by what its
// instructions tell it: what counts as a signal, what does not, and which finding is the strongest. No
// test can show that a model follows those instructions. That takes a research run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'signals-evidence-')), 'accounts');

const { newRun, readAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');

// ---------------------------------------------------------------- An invented company's public pages
const domain = 'evidence.example.com';
const PLAN = 'https://evidence.example.com/engineering/leaving-the-billing-monolith';
const TRACKER = 'https://evidence.example.com/engineering/roadmap';
const TALK = 'https://conf.example.org/2026/talks/extracting-billing';
const ANNOUNCED = 'https://evidence.example.com/changelog/search-rollout';
const STATUS = 'https://evidence.example.com/status/search';
const OLD_JOB = 'https://evidence.example.com/jobs/archive/data-engineer';
const REVIEWS = 'https://evidence.example.com/engineering/how-we-review';
const LAUNCH = 'https://evidence.example.com/blog/introducing-ledger-agents';
const said = {
  plan: 'Twelve of forty services have moved, and the rest have to be out before the March price change.',
  tracker: 'Billing extraction: 12 of 40 services moved. Owner: Dana Whitfield.',
  talk: 'Each extraction is the same forty steps, and we are doing them by hand twenty-eight more times.',
  announced: 'The new search index rolls out to every region this week.',
  status: 'The other regions are still on the old index.',
  oldJob: 'You will help us retire the nightly batch jobs that still run on the old scheduler.',
  reviews: 'Every pull request on the platform team gets a first pass from an AI reviewer before a person reads it.',
  launch: 'Ledger Agents is now in public beta.',
};
const web = new Map([
  [PLAN, `# Leaving the billing monolith\n\nBy Dana Whitfield\n\nWe are moving billing out of the monolith service by service. ${said.plan}`],
  [TRACKER, `${said.tracker} Target: before the March price change.`],
  [TALK, `Extracting billing, one service at a time. ${said.talk}`],
  [ANNOUNCED, `# Search rollout\n\n${said.announced}`],
  [STATUS, `The new search index is serving one region. ${said.status}`],
  [OLD_JOB, `Data engineer. ${said.oldJob}`],
  [REVIEWS, `# How we review\n\n${said.reviews}`],
  [LAUNCH, `${said.launch} It reconciles accounts while you sleep.`],
]);
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http: async () => assert.fail('nothing in this exercise asks GitHub or X'),
};
const source = (url, passage, over = {}) => ({ url, passage, relation: 'company_engineering', supports: 'The platform group is moving billing out of the monolith.', ...over });
const migration = (sources, over = {}) => ({
  title: 'Billing is leaving the monolith before the March price change',
  summary: 'Twelve of forty billing services have moved out of the monolith, and the rest are due out before the March price change.',
  unknown: 'How the remaining twenty-eight extractions are staffed.',
  kind: 'Migration',
  strength: 'strong',
  people: [{ name: 'Dana Whitfield' }],
  team: 'Platform',
  sources,
  ...over,
});

test('work that is present and corroborated is one finding, however many sources and however it is worded', async () => {
  assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
  // The plan, in the engineering blog: the work, the date it presses against, and who wrote it up.
  const first = await signals.publishFinding(domain, migration([source(PLAN, said.plan, { date: '2026-11-20', author: { name: 'Dana Whitfield', role: 'Head of Platform' } })]), deps);
  const recordedAt = (await readAccount(domain)).signals.findings[0].recordedAt;
  // The same fact from the roadmap, added by id under other words, and from a talk by another engineer.
  const second = await signals.publishFinding(domain, migration([source(TRACKER, said.tracker, { supports: 'The roadmap names Dana Whitfield as the owner of the billing extraction.' })], { id: first.id, title: 'Billing extraction has an owner and a date' }), deps);
  const third = await signals.publishFinding(domain, migration([source(TALK, said.talk, { relation: 'employee_statement', date: '2026-09', author: { name: 'Priya Raman', role: 'Staff Engineer' }, supports: 'Priya Raman says each extraction is done by hand.' })]), deps);
  assert.deepEqual([second.id, third.id, typeof second.updated, typeof third.updated, third.sources], [first.id, first.id, 'string', 'string', 3]);

  const { findings } = (await readAccount(domain)).signals;
  assert.equal(findings.length, 1);
  const [finding] = findings;
  // Each source keeps its own address, date and author, and says what it supports. A source that states
  // no date has none: it is not given the day it was read.
  assert.deepEqual(
    finding.sources.map((entry) => [entry.url, entry.date, entry.author?.name, entry.relation]),
    [
      [PLAN, '2026-11-20', 'Dana Whitfield', 'company_engineering'],
      [TRACKER, undefined, undefined, 'company_engineering'],
      [TALK, '2026-09', 'Priya Raman', 'employee_statement'],
    ],
  );
  assert.equal(new Set(finding.sources.map((entry) => entry.supports)).size, 3);
  // The finding is about the person who carries the work. A source's author can be somebody else.
  assert.deepEqual([finding.people, finding.team, finding.title], [[{ name: 'Dana Whitfield' }], 'Platform', 'Billing is leaving the monolith before the March price change']);
  // It was found once: the first date stands, and the later publishes only confirm it.
  assert.ok(finding.recordedAt === recordedAt && finding.confirmedAt >= recordedAt);
});

test('sources that disagree stay in one finding, and what has gone stale keeps its own old date', async () => {
  // An announcement gave a week. The status page, which states no date, says it has not happened.
  const behind = await signals.publishFinding(
    domain,
    {
      title: 'The search index rollout is behind its announced week',
      summary: 'The changelog said the new search index would reach every region that week. The status page still shows one region on it.',
      unknown: 'Whether the other regions have moved since.',
      kind: 'Engineering work',
      strength: 'weak',
      sources: [source(ANNOUNCED, said.announced, { date: '2026-12-07', supports: 'The rollout was announced for that week.' }), source(STATUS, said.status, { supports: 'The status page shows the other regions have not moved.' })],
    },
    deps,
  );
  // A job post from an earlier year, since archived. Background, with the date it carries.
  const old = await signals.publishFinding(domain, { title: 'A data engineer role named the old batch scheduler', summary: 'An archived job post asked for help retiring nightly batch jobs on the old scheduler.', kind: 'Hiring', strength: 'weak', sources: [source(OLD_JOB, said.oldJob, { relation: 'job_posting', date: '2025-08', supports: 'The role was to retire batch jobs on the old scheduler.' })] }, deps);

  let account = await readAccount(domain);
  const disputed = account.signals.findings.find((entry) => entry.id === behind.id);
  assert.deepEqual([disputed.sources.length, disputed.sources.map((entry) => entry.date), disputed.date, disputed.unknown], [2, ['2026-12-07', undefined], undefined, 'Whether the other regions have moved since.']);
  const lead = account.signals.findings.find((entry) => entry.kind === 'Migration').id;

  // The best supported present work leads, though the disputed rollout is the newer thing. The rest are
  // read by date, so what went stale is last. Which finding leads is read on a day, and these pages are
  // dated up to 7 December 2026, so the day is named: two days after the announcement.
  const on = Date.UTC(2026, 11, 9);
  assert.deepEqual(signals.orderedFindings(account.signals, on).map((entry) => entry.id), [lead, behind.id, old.id]);
  const done = await signals.finishSignals(domain, { top: lead, stopReason: 'Read the engineering pages, the roadmap, the status page and the job archive.' }, on);
  assert.deepEqual(
    done.findings.map((entry) => [entry.id, entry.strength, entry.date, entry.sources.length, entry.strongest]),
    [
      [lead, 'strong', '2026-11-20', 3, true],
      [behind.id, 'weak', '2026-12-07', 2, undefined],
      [old.id, 'weak', '2025-08', 1, undefined],
    ],
  );
  // No finding is dated by the day it was read.
  account = await readAccount(domain);
  const today = new Date().toISOString().slice(0, 10);
  assert.ok(done.findings.every((entry) => entry.date !== today));
  assert.ok(account.signals.findings.flatMap((entry) => entry.sources).every((entry) => entry.date !== entry.readAt.slice(0, 10)));
});

test('a tool in ordinary use is a tool and not a finding, and what the company sells is neither', async () => {
  const before = (await readAccount(domain)).signals.findings.length;
  // A team's everyday use of an AI reviewer is a record under Agentic tools. It adds nothing to Signals.
  const tool = await signals.publishTool(domain, { name: 'AI reviewer', category: 'Code review', team: 'Platform', adoption: 'in_use', use: 'Every pull request on the platform team gets a first pass from it.', sources: [source(REVIEWS, said.reviews, { date: '2026-10-02', supports: 'The platform team uses an AI reviewer on every pull request.' })] }, deps);
  assert.deepEqual([tool.published, tool.team, tool.adoption], [true, 'Platform', 'in_use']);
  // A launch post is the product. It is refused as a finding and as a tool.
  const launch = source(LAUNCH, said.launch, { relation: 'marketing', supports: 'The company launched an agent product.' });
  await assert.rejects(signals.publishFinding(domain, { title: 'Ledger Agents entered public beta', summary: 'The company announced that its agent product is in public beta.', kind: 'Tooling', strength: 'strong', sources: [launch] }, deps), /shows what the company sells/);
  await assert.rejects(signals.publishTool(domain, { name: 'Ledger Agents', category: 'Cloud agent', team: 'Company-wide', adoption: 'in_use', use: 'The company ships an agent product.', sources: [launch] }, deps), /shows what the company sells/);
  const account = await readAccount(domain);
  assert.deepEqual([account.signals.findings.length, account.signals.tools.map((entry) => entry.id)], [before, ['ai-reviewer--platform']]);
  await research.settleRun(domain, 'completed');
});

test('the specialist is told what makes a signal, what does not, and which one leads', async () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const guide = read('../agent/subagents/signals/instructions.md');
  // The test of a finding comes before the rules for publishing one.
  assert.ok(guide.indexOf('## What makes a signal') > 0 && guide.indexOf('## What makes a signal') < guide.indexOf('## Publishing'));
  // Present work that can be handed off, pressure a source states, and a person a source names.
  for (const question of [/\*\*Is it work someone there still has to carry\?\*\*/, /\*\*Does a source say it presses\?\*\*/, /\*\*Does a source name who carries it\?\*\*/]) assert.match(guide, question);
  assert.match(guide, /This one has to be true, and a source has to say it/);
  assert.match(guide, /the author of the pull request or the issue, the byline of the post/);
  assert.match(guide, /Do not put a senior title there in their place/);
  // What is not a signal by itself: routine work, the product, a tool in everyday use, and what has aged.
  assert.match(guide, /\*\*Ordinary engineering\.\*\* A commit, a merged feature, a new benchmark, a refactor, a release/);
  assert.match(guide, /\*\*The product\.\*\* A launch, a feature announcement, or an engineer explaining how the product works/);
  assert.match(guide, /\*\*A tool in ordinary use\.\*\* That a team uses a coding agent belongs under Agentic tools and is not a finding/);
  assert.match(guide, /\*\*What is no longer current\.\*\* A job post that has been taken down, a post from an earlier year/);
  assert.match(guide, /It can corroborate something current\. It cannot make something current/);
  // Currency is checked, a disagreement is kept whole, and a reason not to reach out is said first.
  assert.match(guide, /Before you rely on a job post, see that it is still listed/);
  assert.match(guide, /When two sources disagree, keep both in the one finding/);
  assert.match(guide, /\*\*Say what cuts against a conversation too\.\*\*/);
  assert.match(guide, /Do not publish more findings to balance it/);
  assert.match(guide, /anything that cuts against reaching out, first/);
  // Strength is not sourcing alone, and the strongest is not simply the newest.
  assert.match(guide, /Good sourcing alone does not make a finding strong/);
  assert.match(guide, /It is not the newest thing you read, and not the best sourced if that one is about the product/);
  assert.match(guide, /A post is not a finding because it is recent or because of who wrote it/);
  assert.match(guide, /Two findings a rep can act on are a better result than six that have to be sorted/);
  // The tool's own wording says the same, so the two cannot pull apart.
  const tools = read('../lib/signal-tools.ts');
  assert.match(tools, /Good sourcing alone does not make a finding strong/);
  assert.match(tools, /the one a rep should raise first/);
  // Whether the work is still open, and how long it is worth raising, are judged for each finding and
  // never read off its kind. The shorter length is the one to choose in doubt, and reading a page again
  // does not make it newer. A finding a later source closes is published as resolved, not just dropped.
  const timing = guide.indexOf('## Still open, and for how long');
  assert.ok(timing > guide.indexOf('## What makes a signal') && timing < guide.indexOf('## Publishing'));
  assert.match(guide, /Neither follows from its `kind`\. Judge the finding in front of you/);
  assert.match(guide, /These describe pace, and are not a table to look a kind up in/);
  assert.match(guide, /when you are unsure the shorter one is right/);
  assert.match(guide, /Three months is the most a source’s date carries/);
  assert.match(guide, /Reading an old page again today does not make it newer/);
  assert.match(guide, /Publish it again as `resolved`, with that source/);
  assert.match(tools, /Judge it for this finding, from how fast this particular thing moves, and never from its kind/);
  // The account agent judges the reason itself, within the finding's days, and is told the length that
  // stands when nobody judged: the one the code holds.
  const root = read('../agent/instructions.md');
  assert.match(root, /How long a reason stays a reason is case by case, and no length fits everything/);
  assert.match(root, /a reason can stand for fewer days than its finding and never for more/);
  assert.match(root, /When you are unsure, choose the shorter/);
  assert.match(root, new RegExp(`and ${signals.USEFUL_DAYS.unjudged} days where \`timing\` says \`unjudged\``));
  // And whoever writes later is told to open on what is current on that day. Prose writes the message, so
  // it is told where it is told everything else: in the brief the server makes, beside how each finding
  // stands. A finding that has aged is given as something that was said or done, and never as work going
  // on now. Only a recommendation the rep chose leads with its own finding, also where that has aged.
  const { proseBrief } = await import('../lib/prose-brief.ts');
  const found = (title, stands) => ({ title, people: [], stands, summary: title + '.', sources: [] });
  const briefed = (over = {}) => proseBrief({ today: '2026-12-09', recipient: { name: 'A Reader', title: 'Engineer' }, company: {}, group: [], findings: [found('Still open', 'current'), found('Long past', 'aged')], tools: [], capabilities: [], asked: [], preferences: [], ...over }, 24_000).text;
  const PAST = 'A finding that is aged, resolved or undated is not work going on now: it can support what was said or done, and a question about where that stands today.';
  assert.ok(briefed().includes('Open the message on a finding that is current or still falls due, where there is one. ' + PAST));
  assert.match(briefed(), /1\. Still open\n\s+How it stands today: current\. It can be raised as it stands\./);
  assert.match(briefed(), /2\. Long past\n\s+How it stands today: aged\. .* It is not work going on now: at most ask whether it still stands\./);
  assert.doesNotMatch(briefed(), /No finding here is current today/);
  // With nothing current left, the writer is told that too, and to give no reason why this is the moment.
  assert.match(briefed({ findings: [found('Long past', 'aged'), found('Closed', 'resolved'), found('No date', 'undated')] }), /No finding here is current today\. Write of nothing as work going on now, and give no reason why this is the moment/);
  const chosen = briefed({ recommended: { message: 'Raise the long past one.', selected: true } });
  assert.ok(chosen.includes('These are the findings the recommendation above was recorded on, so the message opens on one of them, also where it has aged. ' + PAST));
  assert.doesNotMatch(chosen, /Open the message on a finding that is current/);
  // A recommendation the rep did not choose is context, and the rule for what leads is as it was.
  assert.ok(briefed({ recommended: { message: 'Raise the long past one.' } }).includes('Open the message on a finding that is current or still falls due, where there is one.'));
  // The specialist that checks the text is told what the writer was told, and holds the text to how a finding stands.
  const drafting = read('../agent/subagents/outreach/instructions.md');
  assert.match(drafting, /Prose is told to open on a finding that is `current` or `due` where the brief holds one\. For a recommendation the rep chose, one of the findings it cites leads, also where it has aged/);
  assert.match(drafting, /A finding whose `stands` is `aged`, `resolved` or `undated` is not written of as work going on now: at most the text asks whether it still stands/);
  // These are tests of judgement, not a list of things to find. No company, product or person is named.
  for (const text of [guide, read('../agent/subagents/signals/subagents/scout/instructions.md')]) assert.doesNotMatch(text, /\bZed\b|GPUI|DeltaDB|\bDelta\b|Scandurra/);
});
