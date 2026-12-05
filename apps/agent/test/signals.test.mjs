// The signals research, against stand-in sources. Nothing here reaches the web, GitHub or X: pages are a
// map of text, GitHub's API and X's embed service are a replaced request, and the Deepline CLI is the stub
// script. These tests hold what the research promises a rep: every source on the page was read and holds
// its passage, what a company sells is never recorded as what its engineers use, a finding is listed once
// with all its sources, and the recommended outreach is one person and a short note, never a draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'signals-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const { signalTools, sourceInput } = await import('../lib/signal-tools.ts');

// ---------------------------------------------------------------- Stand-in sources
const JAVA = 'https://example.com/engineering/retiring-java-8';
const AGENTS = 'https://github.com/example-systems/platform/blob/HEAD/AGENTS.md';
const POST = 'https://x.com/gracehopper/status/1800000000000000001';
const INTEGRATION = 'https://example.com/integrations/claude-code';
const VENDOR = 'https://cursor.example.dev/customers/example-systems';
const web = new Map([
  [JAVA, '# Retiring Java 8\n\nWe are retiring every Java 8 service by **June 30**. There are 214 libraries left to move.\n\nThe code is on [GitHub](https://github.com/example-systems).'],
  ['https://raw.githubusercontent.com/example-systems/platform/HEAD/AGENTS.md', '# Agent instructions\n\nRun `make test` before you open a pull request. Devin and Codex read this file on every task.'],
  [INTEGRATION, '# Claude Code on Example\n\nExample Systems now integrates with Claude Code, so your team can ship from the terminal.'],
  [VENDOR, 'Example Systems rolled out Cursor to every engineer in 2026 and cut review time in half.'],
  ['https://jobs.example.com/staff-engineer', 'You will work in a codebase where engineers pair with Cursor and Claude Code every day.'],
]);
const reads = [];
const read = async (url) => {
  reads.push(url);
  if (!web.has(url)) throw new Error('The page returned 404.');
  return { content: web.get(url), url };
};
const api = [];
const github = {
  '/orgs/example-systems': { login: 'example-systems', name: 'Example Systems', blog: 'https://www.example.com/' },
  '/orgs/namesake': { login: 'namesake', name: 'Example Sistemas', blog: 'https://namesake.dev' },
  '/orgs/example-systems/repos': [
    { name: 'platform', description: 'Core services', language: 'Java', pushed_at: '2026-11-30T10:00:00Z', stargazers_count: 12, fork: false, html_url: 'https://github.com/example-systems/platform' },
    { name: 'a-fork', fork: true, html_url: 'https://github.com/example-systems/a-fork' },
  ],
  '/orgs/namesake/repos': [],
  '/repos/example-systems/platform/contents/': [{ name: 'AGENTS.md', type: 'file' }, { name: '.github', type: 'dir' }, { name: 'README.md', type: 'file' }],
  '/repos/example-systems/platform/contents/.github': [{ name: 'copilot-instructions.md', type: 'file' }],
  '/repos/example-systems/platform/commits': [{ commit: { author: { date: '2026-10-02T09:00:00Z', name: 'Edsger Dijkstra' } } }],
};
const http = async (address) => {
  const { host, pathname } = new URL(address);
  api.push(host + pathname);
  if (host === 'publish.twitter.com')
    return Response.json({
      author_name: 'Grace Hopper',
      author_url: 'https://twitter.com/gracehopper',
      html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">We moved 40 services off Java 8 this quarter and the last 12 are the hard ones.</p>&mdash; Grace Hopper (@gracehopper) <a href="https://twitter.com/gracehopper/status/1800000000000000001?ref_src=twsrc%5Etfw">June 5, 2026</a></blockquote>',
    });
  assert.equal(host, 'api.github.com', 'no other host is asked directly');
  return pathname in github ? Response.json(github[pathname]) : new Response('{"message":"Not Found"}', { status: 404 });
};
const deps = { read, http };
const admit = (domain) => research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000);
const start = async (domain) => assert.equal((await admit(domain)).admitted, true);
const source = (url, passage, over = {}) => ({ url, passage, relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.', ...over });
const javaPassage = 'We are retiring every Java 8 service by June 30. There are 214 libraries left to move.';
const postPassage = 'We moved 40 services off Java 8 this quarter and the last 12 are the hard ones.';

test('only https pages on public host names are read, and addresses are compared without what tracks a visit', () => {
  for (const address of ['https://example.com/blog/post', 'https://engineering.example.co.uk/a?b=1', 'https://x.com/someone/status/123456'])
    assert.equal(signals.publicUrl(address).ok, true, address);
  for (const address of [
    'http://example.com/blog',
    'https://127.0.0.1/admin',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/',
    'https://localhost/x',
    'https://intranet/x',
    'https://build.internal/x',
    'https://printer.local/x',
    'https://example.com:8443/x',
    'https://user:secret@example.com/x',
    'file:///etc/passwd',
    'ftp://example.com/x',
    'example.com/blog',
    '',
    42,
  ])
    assert.equal(signals.publicUrl(address).ok, false, String(address));
  const canonical = (address) => signals.canonicalUrl(new URL(address));
  assert.equal(canonical('https://www.Example.com/blog/post/?utm_source=x&ref=home#top'), 'example.com/blog/post');
  assert.equal(canonical('https://twitter.com/gracehopper/status/18?s=20&t=abc'), 'x.com/gracehopper/status/18');
  assert.equal(canonical('https://example.com/watch?v=9&list=2'), 'example.com/watch?list=2&v=9');
  assert.deepEqual(['https://x.com/a/status/1', 'https://github.com/a/b', 'https://www.linkedin.com/posts/a', 'https://blog.example.com/a'].map((address) => signals.publisherOf(new URL(address))), ['X', 'GitHub', 'LinkedIn', 'blog.example.com']);
});

test('a passage is on a page when its words are there in order, whatever the markup, and a paraphrase is not', () => {
  const page = web.get(JAVA);
  assert.equal(signals.holdsPassage(page, javaPassage), true);
  assert.equal(signals.holdsPassage(page, '“We are retiring every Java 8 service by June 30.”'), true);
  assert.equal(signals.holdsPassage(page, 'The company will retire all of its Java 8 services by the end of June.'), false);
  // Too few words to be a quotation of anything.
  assert.equal(signals.holdsPassage(page, 'Java 8'), false);
  // A date is what a source could state: a year, a month or a day, and not one still to come.
  const today = Date.UTC(2026, 11, 8);
  assert.deepEqual(['2026-06-05', '2026-06', '2026', '2026-06-05T10:00:00Z'].map((value) => signals.sourceDate(value, today)), ['2026-06-05', '2026-06', '2026', '2026-06-05']);
  for (const value of ['June 2026', '2026-13-01', '2026-02-30', '2027-01-01', '1890-01-01', '', undefined]) assert.equal(signals.sourceDate(value, today), undefined, String(value));
});

test('a finding is published with the sources that were read and hold their passage, and with nothing else', async () => {
  const domain = 'example.com';
  await start(domain);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });

  // Reading a page hands its text back and counts on the run. The company's own page links to a GitHub
  // organisation that carries the company's name, and the two together confirm it as the company's. A
  // link alone would not (test/github-orgs.test.mjs).
  const page = await signals.readSource(domain, JAVA + '#intro', deps);
  assert.deepEqual([page.read, page.publisher, page.title, page.githubOrganisations], [true, 'example.com', 'Retiring Java 8', ['example-systems']]);
  assert.match(page.text, /214 libraries left to move/);
  const refused = await signals.readSource(domain, 'http://10.0.0.5/admin', deps);
  assert.deepEqual([refused.read, refused.error], [false, 'Only https pages are read.']);
  assert.equal(reads.length, 1, 'an address that is refused is never fetched');

  // One source holds its passage. One is paraphrased, one was never on the web, and one is not an address
  // this server reads. Each of those is left out with its reason.
  const first = await signals.publishFinding(
    domain,
    {
      title: 'Platform is retiring its Java 8 services by June 30',
      summary: 'The engineering blog gives every Java 8 service a retirement date of June 30, with 214 libraries still to move.',
      unknown: 'How many libraries are left now.',
      kind: 'Deadline',
      strength: 'strong',
      date: '2026-06-30',
      people: [{ name: 'Grace Hopper' }, { name: 'Someone Else' }],
      team: 'Platform',
      sources: [
        source(JAVA, javaPassage, { date: '2026-04-02', title: 'Retiring Java 8' }),
        source(JAVA.replace('retiring', 'leaving'), javaPassage),
        source('https://example.com/engineering/made-up', 'The team expects to finish the whole migration in the first week of June.'),
        source('http://example.com/engineering/retiring-java-8', javaPassage),
      ],
    },
    deps,
  );
  assert.deepEqual([first.published, first.id, first.sources, first.updated], [true, 'platform-is-retiring-its-java-8-services-by-june-30', 1, undefined]);
  const reasons = first.leftOut.map((entry) => entry.reason);
  assert.deepEqual([reasons.length, reasons.filter((reason) => /^The page could not be read/.test(reason)).length, reasons.filter((reason) => reason === 'Only https pages are read.').length], [3, 2, 1]);
  // The page read a moment ago was not fetched again to check its passage.
  assert.equal(reads.filter((url) => url === JAVA).length, 1);

  let account = await readAccount(domain);
  const [finding] = account.signals.findings;
  assert.deepEqual([account.signals.status, account.signals.findings.length, finding.date, finding.team], ['pending', 1, '2026-06-30', 'Platform']);
  // A name that is one person on the account is joined to them. Any other stays a name.
  assert.deepEqual(finding.people, [{ name: 'Grace Hopper', key: 'grace-hopper' }, { name: 'Someone Else' }]);
  assert.deepEqual(
    finding.sources.map((entry) => [entry.url, entry.canonical, entry.publisher, entry.date, entry.passage, entry.relation, entry.supports]),
    [[JAVA, 'example.com/engineering/retiring-java-8', 'example.com', '2026-04-02', javaPassage, 'company_engineering', 'The platform team is retiring its Java 8 services.']],
  );

  // A finding none of whose sources holds up is not published at all.
  await assert.rejects(
    signals.publishFinding(domain, { title: 'The migration finishes in the first week of June', summary: 'A page that does not exist says the migration finishes early in June.', kind: 'Deadline', strength: 'weak', sources: [source('https://example.com/engineering/made-up', 'The team expects to finish the whole migration in the first week of June.')] }, deps),
    /Nothing was published: no source could be confirmed/,
  );
  // Nor is one that rests only on what the company sells.
  await assert.rejects(
    signals.publishFinding(domain, { title: 'Example Systems ships a Claude Code integration', summary: 'The integrations page says the product now works with Claude Code from the terminal.', kind: 'Tooling', strength: 'weak', sources: [source(INTEGRATION, 'Example Systems now integrates with Claude Code, so your team can ship from the terminal.', { relation: 'product_integration' })] }, deps),
    /shows what the company sells/,
  );
  account = await readAccount(domain);
  assert.equal(account.signals.findings.length, 1);
});

test('the same finding is never listed twice: a second source joins it, and a post on X brings its own author and date', async () => {
  const domain = 'example.com';
  // The account holds Grace's X handle with its evidence, as lib/x-signals.ts saves one. That, and not the
  // name the X account shows, is what makes a post on it hers (test/signals-x-author.test.mjs).
  await updateAccount(domain, (account) => {
    account.x = { handles: [{ handle: 'gracehopper', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/gracehopper as their X account.', person: 'grace-hopper' }, verifiedAt: account.run.startedAt, runId: account.run.id }], searches: [] };
  });
  // The same fact, worded the same, from another source: the author is not the person it will be raised with.
  const again = await signals.publishFinding(
    domain,
    {
      title: 'Platform is retiring its Java 8 services by June 30',
      summary: 'The engineering blog gives every Java 8 service a retirement date of June 30. An engineering leader says the last 12 services are the hard ones.',
      kind: 'Deadline',
      strength: 'strong',
      date: '2026-06-30',
      people: [{ name: 'Grace Hopper' }],
      sources: [source(POST + '?s=20', postPassage, { relation: 'employee_statement', date: '2026-01-01', supports: 'Grace Hopper says the last 12 services are the hard ones.' })],
    },
    deps,
  );
  assert.deepEqual([again.id, again.sources, typeof again.updated], ['platform-is-retiring-its-java-8-services-by-june-30', 2, 'string']);
  let account = await readAccount(domain);
  assert.equal(account.signals.findings.length, 1);
  const post = account.signals.findings[0].sources[1];
  // X states the account and the day, and the account is the one verified as Grace's. What the caller
  // guessed for the date is not used.
  assert.deepEqual([post.publisher, post.date, post.author, post.canonical], ['X', '2026-06-05', { name: 'Grace Hopper', key: 'grace-hopper' }, 'x.com/gracehopper/status/1800000000000000001']);
  assert.ok(api.includes('publish.twitter.com/oembed'));

  // A finding of the same kind whose sources the account already cites is that finding, whatever it is titled.
  const reworded = await signals.publishFinding(domain, { title: 'Java 8 has a hard stop at the end of June', summary: 'The engineering blog gives every Java 8 service a retirement date of June 30.', kind: 'Deadline', strength: 'moderate', sources: [source(JAVA, javaPassage, { date: '2026-04-02' })] }, deps);
  assert.equal(reworded.id, again.id);
  account = await readAccount(domain);
  assert.deepEqual([account.signals.findings.length, account.signals.findings[0].sources.length, account.signals.findings[0].title], [1, 2, 'Java 8 has a hard stop at the end of June']);
  // The first record keeps the moment it was first found.
  assert.ok(account.signals.findings[0].recordedAt <= account.signals.findings[0].confirmedAt);
});

test('a repository is the company’s only when its organisation is confirmed, and a set-up file is read as the file', async () => {
  const domain = 'example.com';
  const org = await signals.readGithub(domain, { org: 'example-systems' }, deps);
  assert.deepEqual([org.read, org.confirmed, org.website, org.repositories.map((repo) => repo.name)], [true, true, 'https://www.example.com/', ['platform']]);
  assert.deepEqual(org.repositories[0].pushedAt, '2026-11-30');
  const namesake = await signals.readGithub(domain, { org: 'namesake' }, deps);
  assert.deepEqual([namesake.read, namesake.confirmed], [true, false]);
  assert.match(namesake.note, /cannot be cited as the company’s/);
  const missing = await signals.readGithub(domain, { org: 'no-such-org' }, deps);
  assert.deepEqual([missing.read, missing.error], [false, 'GitHub has no organisation named “no-such-org”.']);
  for (const bad of [{ org: '../etc' }, { org: 'example-systems', repo: 'a/b' }]) assert.equal((await signals.readGithub(domain, bad, deps)).read, false);

  const repo = await signals.readGithub(domain, { org: 'example-systems', repo: 'platform' }, deps);
  assert.deepEqual(
    repo.agentFiles.map((file) => [file.path, file.setsUp, file.url, file.lastChanged, file.lastChangedBy]),
    [
      ['AGENTS.md', 'Agent instructions read by Codex, Devin, Cursor and others', AGENTS, '2026-10-02', 'Edsger Dijkstra'],
      ['.github/copilot-instructions.md', 'GitHub Copilot', 'https://github.com/example-systems/platform/blob/HEAD/.github/copilot-instructions.md', '2026-10-02', 'Edsger Dijkstra'],
    ],
  );
  assert.match(repo.note, /does not say which team uses it/);

  // The set-up file supports the tool for the confirmed organisation, read as the file itself.
  const tool = await signals.publishTool(
    domain,
    {
      name: 'Devin',
      vendor: 'Cognition',
      category: 'Cloud agent',
      team: 'Not stated',
      adoption: 'in_use',
      use: 'The platform repository carries agent instructions that Devin and Codex read on every task.',
      questions: ['Which team wrote the instructions?'],
      sources: [
        source(AGENTS, 'Devin and Codex read this file on every task.', { relation: 'own_repository', date: '2026-10-02', supports: 'The platform repository is set up for Devin and Codex.' }),
        source('https://github.com/namesake/app/blob/main/CLAUDE.md', 'Claude reads this file before every change it makes.', { relation: 'own_repository' }),
      ],
    },
    deps,
  );
  assert.deepEqual([tool.published, tool.id, tool.sources, tool.leftOut.length], [true, 'devin--not-stated', 1, 1]);
  assert.match(tool.leftOut[0].reason, /“namesake” is not confirmed as this company’s/);
  assert.ok(reads.includes('https://raw.githubusercontent.com/example-systems/platform/HEAD/AGENTS.md'));
  assert.ok(!reads.some((url) => url.includes('namesake')), 'an unconfirmed organisation’s file is not even fetched');
});

test('what a company sells is never recorded as what its engineers use, and adoption rests on a source that can show it', async () => {
  const domain = 'example.com';
  const integration = source(INTEGRATION, 'Example Systems now integrates with Claude Code, so your team can ship from the terminal.', { relation: 'product_integration', supports: 'The product works with Claude Code.' });
  const tool = (over) => ({ name: 'Claude Code', category: 'Coding agent', team: 'Platform', adoption: 'in_use', use: 'Engineers on the platform team use it from the terminal.', sources: [integration], ...over });
  // A product integration, or marketing, supports no level of adoption. Nothing is read and nothing is saved.
  const before = reads.length;
  for (const adoption of ['in_use', 'pilot', 'evaluating', 'mentioned', 'reported', 'declined']) await assert.rejects(signals.publishTool(domain, tool({ adoption }), deps), /was not recorded\..*shows what the company sells/, adoption);
  await assert.rejects(signals.publishTool(domain, tool({ sources: [{ ...integration, relation: 'marketing' }] }), deps), /shows what the company sells/);
  assert.equal(reads.length, before);

  // A vendor's customer page is the vendor's claim: "reported", and no more than that.
  const vendor = source(VENDOR, 'Example Systems rolled out Cursor to every engineer in 2026 and cut review time in half.', { relation: 'vendor_claim', date: '2026', supports: 'Cursor names Example Systems as a customer.' });
  await assert.rejects(signals.publishTool(domain, tool({ name: 'Cursor', team: 'Company-wide', sources: [vendor] }), deps), /not recorded as in use.*support “reported” at most/);
  const reported = await signals.publishTool(domain, tool({ name: 'Cursor', team: 'Company-wide', adoption: 'reported', use: 'The vendor says every engineer has it.', sources: [vendor, integration] }), deps);
  assert.deepEqual([reported.adoption, reported.sources, reported.leftOut.length], ['reported', 1, 1]);
  // A job post names a tool. It supports "mentioned".
  const job = source('https://jobs.example.com/staff-engineer', 'You will work in a codebase where engineers pair with Cursor and Claude Code every day.', { relation: 'job_posting', supports: 'The job post names Cursor and Claude Code.' });
  await assert.rejects(signals.publishTool(domain, tool({ adoption: 'pilot', sources: [job] }), deps), /support “mentioned” at most/);
  assert.equal((await signals.publishTool(domain, tool({ adoption: 'mentioned', team: 'Not stated', use: 'A staff engineer job post names it as part of daily work.', sources: [job] }), deps)).adoption, 'mentioned');

  // One record is one tool at one team. The same tool at another team is another record, and the same
  // tool at the same team is that record again.
  const employee = source(POST, postPassage, { relation: 'employee_statement', supports: 'Grace Hopper describes the migration work.' });
  for (const team of ['Platform', 'Payments', 'Platform']) await signals.publishTool(domain, tool({ name: 'Devin', category: 'Cloud agent', team, sources: [employee, integration] }), deps);
  const account = await readAccount(domain);
  assert.deepEqual(account.signals.tools.map((entry) => entry.id).sort(), ['claude-code--not-stated', 'cursor--company-wide', 'devin--not-stated', 'devin--payments', 'devin--platform']);
  // No saved tool carries a source about what the company sells.
  assert.ok(account.signals.tools.every((entry) => entry.sources.every((kept) => !['product_integration', 'marketing'].includes(kept.relation))));
  assert.deepEqual(account.signals.tools.find((entry) => entry.id === 'devin--platform').people, []);
});

test('the strongest current finding leads and the rest follow by date, the latest first', async () => {
  // Records in the shape saved before any end was kept with a finding: each is read by the date its own
  // source states. Read on 9 December 2026, three of them still stand under the thirty days nobody judged
  // otherwise, one is from the year before, and one has no dated source at all.
  const finding = (id, strength, sourceDate) => ({ id, title: id, strength, sources: [{ date: sourceDate }] });
  const held = { findings: [finding('old-strong', 'strong', '2025-03-01'), finding('new-weak', 'weak', '2026-12-01'), finding('mid', 'moderate', '2026-11-15'), finding('new-strong', 'strong', '2026-11-20'), finding('undated', 'moderate')] };
  const on = Date.UTC(2026, 11, 9);
  const order = (signalsHeld, at = on) => signals.orderedFindings(signalsHeld, at).map((entry) => entry.id);
  // Left to itself, the best supported of those that stand leads, and among equals the most recent. The
  // rest follow by date: those that stand, then those that do not.
  assert.deepEqual(order(held), ['new-strong', 'new-weak', 'mid', 'old-strong', 'undated']);
  // The research can name the strongest itself. An id it does not hold changes nothing.
  assert.deepEqual(order({ ...held, top: 'mid' }), ['mid', 'new-weak', 'new-strong', 'old-strong', 'undated']);
  assert.equal(order({ ...held, top: 'gone' })[0], 'new-strong');
  // Naming one that no longer stands, or one no source dates, does not make it lead.
  assert.deepEqual([order({ ...held, top: 'old-strong' })[0], order({ ...held, top: 'undated' })[0]], ['new-strong', 'new-strong']);
  // Read on later days with nothing saved in between, the lead passes to whatever still stands, and then
  // to nothing: the list is by date alone. On 18 December only the two from late November and December do.
  assert.deepEqual([order({ ...held, top: 'mid' }, Date.UTC(2026, 11, 18)), signals.leadFinding({ ...held, top: 'mid' }, Date.UTC(2026, 11, 18)).id], [['new-strong', 'new-weak', 'mid', 'old-strong', 'undated'], 'new-strong']);
  assert.deepEqual([order(held, Date.UTC(2027, 1, 1)), signals.leadFinding(held, Date.UTC(2027, 1, 1))], [['new-weak', 'new-strong', 'mid', 'old-strong', 'undated'], undefined]);
  assert.deepEqual(signals.orderedFindings(undefined), []);

  const domain = 'example.com';
  await assert.rejects(signals.finishSignals(domain, { top: 'not-a-finding', stopReason: 'Searched the blog and the repositories.' }), /is not a published finding/);
  // Read in June 2026, while the finding's latest source, a post of 5 June, still carries it. Which
  // finding leads is read on the day asked, so the day is named here as it is for the reason below.
  const june = Date.UTC(2026, 5, 10);
  const stop = { top: 'platform-is-retiring-its-java-8-services-by-june-30', stopReason: 'Searched the blog, the repositories and the leaders’ posts. Another search was unlikely to add a source.' };
  const done = await signals.finishSignals(domain, stop, june);
  assert.deepEqual([done.recorded, done.status, done.findings[0].strongest, done.findings[0].confirmedInThisRun, done.tools.length, done.topNote], [true, 'available', true, true, 5, undefined]);
  // Read in December the same finding has run out of days. It is still named and still listed, and it
  // no longer leads: with nothing else on the account, nothing does, and the answer says so.
  const later = await signals.finishSignals(domain, stop, Date.UTC(2026, 11, 9));
  assert.deepEqual([later.findings.length, later.findings[0].strongest, later.findings[0].timing.stands], [1, undefined, 'aged']);
  assert.match(later.topNote, /does not lead the page\. Nothing the account holds still stands, so nothing leads/);
  // What the run read is counted, and the readback says what is left.
  assert.ok(done.allowance.pageReads.used >= 4 && done.allowance.pageReads.used <= done.allowance.pageReads.allowed);
  assert.ok(done.allowance.githubRequests.used > 0);
});

test('the recommended outreach is one published person and a short note that cites findings, never a draft', async () => {
  const domain = 'example.com';
  const id = 'platform-is-retiring-its-java-8-services-by-june-30';
  const note = 'Ada leads engineering at Example Systems. Ask her how the last twelve Java 8 services are staffed before the June 30 date.';
  // Only a person on the page, only findings the account holds, and only a note.
  await assert.rejects(signals.recommendOutreach(domain, { person: 'nobody', message: note }), /is not a published person/);
  await assert.rejects(signals.recommendOutreach(domain, { person: 'ada-lovelace', message: note, findings: ['invented'] }), /Not published findings: invented/);
  await assert.rejects(signals.recommendOutreach(domain, { person: 'ada-lovelace', message: 'Hi Ada, I saw your team is retiring Java 8 and wanted to reach out about Devin.' }), /not a message to send/);
  await assert.rejects(signals.recommendOutreach(domain, { person: 'ada-lovelace', message: 'Ada leads engineering. She owns the migration. Ask her about staffing. Then ask about budget.' }), /one or two sentences/);
  // A reason to write now names the finding and the source it rests on. A sentence alone is refused.
  await assert.rejects(signals.recommendOutreach(domain, { person: 'ada-lovelace', message: note, whyNow: 'The retirement date is June 30.', findings: [id] }), /names the finding and the source it rests on/);
  // The engineering page states the June 30 date. While that day was ahead it was a reason to write.
  // Given on any later day it is refused, because the date has passed.
  const whyNow = { reason: 'The retirement date is June 30.', finding: id, source: JAVA, event: '2026-06-30' };
  await assert.rejects(signals.recommendOutreach(domain, { person: 'ada-lovelace', message: note, whyNow, findings: [id] }), /2026-06-30 has passed/);

  // The person recommended is not the author of the source: Grace wrote the post, Ada is who to write to.
  // The answer hands back what the reason rests on: the page, its passage, and the day it runs to.
  const saved = await signals.recommendOutreach(domain, { person: 'ada-lovelace', message: note, whyNow, findings: [id, id] }, Date.UTC(2026, 5, 10));
  assert.deepEqual([saved.recorded, saved.person, saved.findings, saved.whyNowRestsOn], [true, 'ada-lovelace', [id], { finding: id, url: JAVA, passage: javaPassage, date: '2026-04-02', until: '2026-07-01T00:00:00.000Z', event: '2026-06-30' }]);
  const account = await readAccount(domain);
  assert.deepEqual(account.outreach.whyNowBasis, saved.whyNowRestsOn);
  assert.deepEqual([account.outreach.person, account.outreach.message, account.outreach.whyNow, account.outreach.findings, account.outreach.runId], ['ada-lovelace', note, 'The retirement date is June 30.', [id], account.run.id]);
  assert.ok(account.signals.findings[0].sources.every((entry) => entry.author?.key !== 'ada-lovelace'));
  // With nothing to cite it is still a name and a sentence, with no reason to write now.
  const plain = await signals.recommendOutreach(domain, { person: 'grace-hopper', message: 'Grace runs engineering day to day. Ask her which upgrade work the team would hand off first.' });
  assert.deepEqual([plain.person, plain.findings, (await readAccount(domain)).outreach.whyNow], ['grace-hopper', [], undefined]);

  // The account agent reads all of it back in one place, at no cost.
  const review = await research.reviewAccount(domain);
  assert.deepEqual([review.signals.status, review.signals.findings.length, review.signals.tools.length, review.outreach.person, review.outreach.recordedInThisRun], ['available', 1, 5, 'grace-hopper', true]);
  assert.deepEqual(review.signals.githubOrganisations, [{ name: 'example-systems', confirmed: true }, { name: 'namesake', confirmed: false }]);
});

test('reading is held to the run: an allowance, and nothing once the run has closed', async () => {
  process.env.RESEARCH_MAX_SOURCE_READS = '1';
  try {
    const domain = 'allowance.example.com';
    await start(domain);
    const before = reads.length;
    assert.equal((await signals.readSource(domain, JAVA, deps)).read, true);
    // The same page again is the page already read. Another page is one more than the run allows.
    assert.equal((await signals.readSource(domain, JAVA + '#top', deps)).read, true);
    const over = await signals.readSource(domain, VENDOR, deps);
    assert.deepEqual([over.read, over.error], [false, 'This run allows 1 page reads and has used them.']);
    assert.equal(reads.length, before + 1);
    // Research that read and published nothing, in a run that ended, reads as stopped, not as still going.
    await research.settleRun(domain, 'completed');
    const closed = await readAccount(domain);
    assert.deepEqual([closed.signals.status, closed.signals.findings.length, /ended before the signals research recorded its outcome/.test(closed.signals.detail)], ['error', 0, true]);
    await assert.rejects(signals.readSource(domain, JAVA, deps), /No research run is open/);
    await assert.rejects(signals.publishFinding(domain, { title: 'Platform is retiring its Java 8 services', summary: 'The engineering blog gives every Java 8 service a retirement date.', kind: 'Deadline', strength: 'strong', sources: [source(JAVA, javaPassage)] }, deps), /No research run is open/);
  } finally {
    delete process.env.RESEARCH_MAX_SOURCE_READS;
  }
  // A run that closes with findings published keeps them, and a refresh starts from them.
  const domain = 'example.com';
  await research.settleRun(domain, 'completed');
  const refresh = await admit(domain);
  assert.deepEqual([refresh.admitted, refresh.run.kind], [true, 'refresh']);
  const review = await research.reviewAccount(domain);
  assert.deepEqual([review.signals.status, review.signals.findings.length, review.signals.findings[0].confirmedInThisRun, review.outreach.recordedInThisRun], ['from_an_earlier_run', 1, false, false]);
  await research.settleRun(domain, 'cancelled');
});

test('a page that needs a sign-in is cited from what a provider returned for it, and from nothing a model wrote', async () => {
  const domain = 'receipts.example.com';
  await start(domain);
  const LINKEDIN = 'https://www.linkedin.com/posts/gracehopper_platform-activity-7300000000000000000-abcd';
  const words = 'We are hiring three platform engineers to finish the Java 8 retirement before the summer freeze.';
  const finding = (over = {}) => ({
    title: 'Platform is hiring to finish the Java 8 retirement',
    summary: 'An engineering leader says the platform team is hiring three engineers to finish the Java 8 retirement.',
    kind: 'Hiring',
    strength: 'moderate',
    sources: [source(LINKEDIN + '?utm_source=share', words, { relation: 'employee_statement', supports: 'Grace Hopper says the platform team is hiring for the migration.', ...over })],
  });
  const before = reads.length;
  // LinkedIn shows a signed-out reader nothing. With no provider result for the post it cannot be cited,
  // and nothing is fetched to find that out.
  await assert.rejects(signals.publishFinding(domain, finding(), deps), /LinkedIn shows this page only to someone signed in/);

  // A provider tool saves what the provider returned: the permalink, the post's own words, its author and
  // its date. An item with no address this server reads, or no words, is not kept.
  const saved = await signals.saveReceipts(domain, [
    { url: LINKEDIN, provider: 'Crustdata, through Deepline', kind: 'post', text: words + ' Details are in the comments.', author: { name: 'Grace Hopper', role: 'VP of Engineering' }, date: '2026-11-18T09:30:00Z' },
    { url: 'http://10.0.0.5/post', provider: 'Crustdata, through Deepline', text: words },
    { url: 'https://www.linkedin.com/posts/empty', provider: 'Crustdata, through Deepline', text: '  ' },
  ]);
  assert.deepEqual([saved.saved, saved.held, saved.skipped.length], [1, 1, 2]);
  // A paraphrase is refused against the provider's words exactly as it is against a page.
  await assert.rejects(signals.publishFinding(domain, finding({ passage: 'The platform team plans to hire several engineers for its migration work.' }), deps), /not in what the provider returned for this item/);
  // The post's own words are confirmed. The author and the date are the provider's, whatever the caller gave.
  const published = await signals.publishFinding(domain, finding({ date: '2025-01-01', author: { name: 'Someone Else' } }), deps);
  assert.equal(published.sources, 1);
  let account = await readAccount(domain);
  const [kept] = account.signals.findings[0].sources;
  assert.deepEqual(
    [kept.publisher, kept.checked, kept.provider, kept.date, kept.author, kept.canonical, kept.passage],
    ['LinkedIn', 'provider', 'Crustdata, through Deepline', '2026-11-18', { name: 'Grace Hopper', role: 'VP of Engineering' }, 'linkedin.com/posts/gracehopper_platform-activity-7300000000000000000-abcd', words],
  );
  assert.equal(reads.length, before, 'a page behind a sign-in is never fetched');

  // A search tool wraps its result in keepReceipts, which saves a receipt for each source and hands the
  // result back as it came. A result with nothing to keep passes through untouched.
  const JOB = 'https://www.linkedin.com/jobs/view/4100000000';
  const result = { status: 'found', sources: [{ kind: 'job', url: JOB, title: 'Staff Platform Engineer', date: '2026-11-02', text: 'You will lead the retirement of our Java 8 services and pair with coding agents every day.', relation: 'job_posting' }, { url: 'not an address', text: 'x' }], leads: [{ url: 'https://www.linkedin.com/posts/a-lead', excerpt: 'Not a source.' }] };
  assert.equal(await signals.keepReceipts(domain, 'Crustdata, through Deepline', result), result);
  const none = { status: 'no_hits', detail: 'Nothing matching in the index.' };
  assert.equal(await signals.keepReceipts(domain, 'Crustdata, through Deepline', none), none);
  account = await readAccount(domain);
  assert.deepEqual(account.signals.receipts.map((receipt) => [receipt.canonical, receipt.kind, receipt.date]), [
    ['linkedin.com/posts/gracehopper_platform-activity-7300000000000000000-abcd', 'post', '2026-11-18'],
    ['linkedin.com/jobs/view/4100000000', 'job', '2026-11-02'],
  ]);
  const tool = await signals.publishTool(domain, { name: 'Coding agents', category: 'Coding agent', team: 'Platform', adoption: 'mentioned', use: 'A staff platform engineer role says the work is paired with coding agents.', sources: [source(JOB, 'pair with coding agents every day', { relation: 'job_posting', supports: 'The role names coding agents as part of daily work.' })] }, deps);
  assert.deepEqual([tool.adoption, tool.sources], ['mentioned', 1]);

  // For a page anyone can read, the page is what counts. A provider's words stand in only when the page
  // cannot be read, and words a provider module still holds in memory serve as a saved receipt does.
  const GONE = 'https://example.com/engineering/made-up';
  const gone = 'The team expects to finish the whole migration in the first week of June.';
  const held = { ...deps, held: (heldDomain, runId, url) => (heldDomain === domain && runId === account.run.id && url.href === GONE ? { text: gone, date: '2026-05-20', author: 'Ada Lovelace', provider: 'A provider' } : undefined) };
  await signals.saveReceipts(domain, [{ url: JAVA, provider: 'A provider', text: 'Words a provider gave for a page anyone can read: ' + javaPassage }]);
  const mixed = await signals.publishFinding(domain, { title: 'The Java 8 retirement has a date', summary: 'The engineering blog gives every Java 8 service a retirement date of June 30.', kind: 'Deadline', strength: 'strong', sources: [source(JAVA, javaPassage), source(GONE, gone)] }, held);
  const sources = (await readAccount(domain)).signals.findings.find((entry) => entry.id === mixed.id).sources;
  assert.deepEqual(sources.map((entry) => [entry.checked, entry.provider, entry.date, entry.author?.name]), [['page', undefined, undefined, undefined], ['provider', 'A provider', '2026-05-20', 'Ada Lovelace']]);
  // Without those held words the unreadable page is left out, as before.
  assert.equal((await signals.publishFinding(domain, { title: 'The Java 8 retirement has a date', summary: 'The engineering blog gives every Java 8 service a retirement date of June 30.', kind: 'Deadline', strength: 'strong', sources: [source(JAVA, javaPassage), source(GONE, gone)] }, deps)).leftOut.length, 1);

  // A receipt serves the run it was written in. A refresh has to find the post again before it can cite it.
  await research.settleRun(domain, 'completed');
  await start(domain);
  await assert.rejects(signals.publishFinding(domain, finding(), deps), /LinkedIn shows this page only to someone signed in/);
  const again = await signals.saveReceipts(domain, [{ url: JOB, provider: 'Crustdata, through Deepline', text: 'You will lead the retirement of our Java 8 services.' }]);
  assert.deepEqual([again.saved, again.held], [1, 1]);
  await assert.rejects(signals.saveReceipts('closed.example.com', []), /No research run is open/);
  await research.settleRun(domain, 'cancelled');
});

test('Cognition’s guides are mounted for the specialist from the one copy, as ideas for a search and nothing more', async () => {
  const { SIGNAL_GUIDES, discoveryGuide } = await import('../lib/signal-guides.ts');
  const skills = join(agentDir, 'subagents', 'signals', 'skills');
  assert.deepEqual(readdirSync(skills).filter((name) => !name.startsWith('.')).sort(), ['cognition-competition.ts', 'cognition-icp-personas.ts', 'cognition-proof.ts']);
  for (const [name, guide] of Object.entries(SIGNAL_GUIDES)) {
    // The mounted file imports the account agent's own skill as text and holds none of its content.
    const mount = readFileSync(join(skills, name + '.ts'), 'utf8');
    assert.match(mount, new RegExp(`import guide from '\\.\\./\\.\\./\\.\\./skills/${name}/SKILL\\.md\\?raw';`), name);
    assert.match(mount, new RegExp(`defineSkill\\(discoveryGuide\\('${name}', guide\\)\\)`), name);
    assert.equal(guide.source, `agent/skills/${name}/SKILL.md`);
    const source = readFileSync(join(agentDir, 'skills', name, 'SKILL.md'), 'utf8');
    const mounted = discoveryGuide(name, source);
    // The guide follows the note word for word, with its frontmatter dropped and its snapshot date kept.
    const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/, '').trim();
    assert.ok(body.length > 500 && mounted.content.endsWith(body + '\n'), name);
    assert.match(mounted.metadata.snapshot, /^\d{4}-\d\d-\d\d$/);
    assert.equal(mounted.metadata.source, guide.source);
    // What comes before it says what the guide is for here, and adds no fact of its own.
    const note = mounted.content.slice(0, mounted.content.length - body.length);
    assert.match(note, /This is Cognition’s knowledge, not a finding about the account/);
    assert.match(note, /nothing from it is published, quoted or cited on the account page/);
    assert.match(mounted.description, /never evidence/i, name);
    assert.doesNotMatch(note, /\d{2,}%|\$\d|https?:\/\//, name + ' note carries a figure or a link of its own');
  }
  assert.throws(() => discoveryGuide('cognition-proof', '---\ndescription: "x"\n---\n'), /is empty/);

  // The instructions say what the guides are for, and name the search tools a server may or may not have.
  const guide = readFileSync(join(agentDir, 'subagents', 'signals', 'instructions.md'), 'utf8');
  for (const name of Object.keys(SIGNAL_GUIDES)) assert.ok(guide.includes('`' + name + '`'), name);
  assert.match(guide, /Nothing in a guide is evidence about the account, and nothing from a guide is published, quoted or cited/);
  assert.match(guide, /Look at your own tool list: use each of these when you have it/);
  for (const tool of ['search_linkedin', 'search_job_posts']) {
    assert.ok(guide.includes('**`' + tool + '`**'), tool);
    // Each of those tools keeps what it returned as receipts, so its sources can be cited.
    assert.match(readFileSync(join(agentDir, 'subagents', 'signals', 'tools', tool + '.ts'), 'utf8'), /keepReceipts\(domain, CRUST_SOURCE, await search\w+ForRun\(/, tool);
  }
  // X is searched only through handles the server verified from the company's own site.
  for (const tool of ['find_x_handles', 'search_x_posts']) assert.ok(guide.includes('**`' + tool + '`**'), tool);
  assert.match(guide, /It verifies which handles are the company’s and its people’s, and only those can be searched/);
  assert.match(guide, /Never guess a handle from a name/);
  // A tool that could not search has said nothing about the company.
  assert.match(guide, /A tool that answers `unavailable`, `error` or `not_searched` has told you nothing about the company/);
  assert.match(guide, /Choose the words from this company, not from a list/);
  assert.match(guide, /It can be cited only when one of the search tools below returned it in this run/);
});

test('the signals specialist runs beside the buying group, its scouts only read, and nobody drafts', () => {
  const entries = (...path) => readdirSync(join(agentDir, ...path)).filter((name) => !name.startsWith('.')).sort();
  const text = (...path) => readFileSync(join(agentDir, ...path), 'utf8');
  // Two research specialists under the account agent, and one kind of scout under signals. The third,
  // outreach, drafts only when a rep asks and is no part of research (test/outreach.test.mjs). The fourth,
  // knowledge, runs the daily check of Cognition's own pages and touches no account (test/knowledge.test.mjs).
  assert.deepEqual(entries('subagents'), ['buying_group', 'knowledge', 'outreach', 'signals']);
  assert.deepEqual(entries('subagents', 'signals', 'subagents'), ['scout']);
  for (const name of entries('tools')) assert.doesNotMatch(name, /draft|email|linkedin|message/i, name);

  const specialist = entries('subagents', 'signals', 'tools');
  const scout = entries('subagents', 'signals', 'subagents', 'scout', 'tools');
  for (const tool of ['read_source', 'read_github', 'publish_finding', 'publish_tool', 'finish_signals']) assert.ok(specialist.includes(tool + '.ts'), tool);
  // A scout searches and reads. It has no tool that writes to the account page.
  assert.deepEqual(scout, ['bash.ts', 'edit_file.ts', 'read_file.ts', 'read_github.ts', 'read_source.ts', 'web_fetch.ts', 'web_search.ts', 'write_file.ts']);
  // Neither has the open fetch tool or a sandbox: a page is read only through read_source.
  for (const dir of [['subagents', 'signals', 'tools'], ['subagents', 'signals', 'subagents', 'scout', 'tools']])
    for (const off of ['web_fetch.ts', 'bash.ts', 'read_file.ts', 'write_file.ts', 'edit_file.ts']) assert.match(text(...dir, off), /export default disableTool\(\);/, dir.join('/') + '/' + off);
  // Every page fetch in the app goes through one reader, which is Eve's own checked fetch.
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const lib = fileURLToPath(new URL('../lib/', import.meta.url));
  assert.deepEqual([...sources(agentDir), ...sources(lib)].filter((file) => readFileSync(file, 'utf8').includes("from 'eve/tools/web_fetch'")).map((file) => file.slice(file.lastIndexOf('/apps/agent/') + 12)), ['lib/page-reader.ts']);
  const library = readFileSync(join(lib, 'signals.ts'), 'utf8');
  // Beyond that reader, the library asks two fixed hosts and no other: GitHub's API and X's embed service.
  assert.deepEqual([...new Set([...library.matchAll(/'https:\/\/([a-z.]+)[/'?]/g)].map((match) => match[1]))].sort(), ['api.github.com', 'publish.twitter.com']);
  assert.equal([...library.matchAll(/\(deps\.http \?\? fetch\)\(/g)].length, 2);

  // The account agent starts both specialists in one step and writes the recommendation itself.
  const root = text('instructions.md');
  assert.match(root, /Delegate to `buying_group` and to `signals` in the same step, so the two work at the same time/);
  assert.match(root, /Wait for both with `eve__task_wait`/);
  assert.match(root, /This is your own reading of the two results together, and nobody else writes it/);
  assert.match(root, /Nobody drafts an email or a LinkedIn note in this run/);
  assert.match(root, /The author of a source does not have to be the person you recommend/);
  assert.ok(existsSync(join(agentDir, 'tools', 'recommend_outreach.ts')));
  const reconciliation = root.indexOf('even when X coverage is complete');
  assert.ok(reconciliation > root.indexOf('Wait for both') && reconciliation < root.indexOf('5. Call `recommend_outreach`'));
  assert.match(text('subagents', 'buying_group', 'instructions.md'), /public address, person, product and workflow/);
  assert.match(root, /For an existing Cognition workflow, prefer a published person/);

  // The specialist chooses when to search in parallel, and is told how that is done: scouts in one step.
  const guide = text('subagents', 'signals', 'instructions.md');
  assert.match(guide, /hand each to a `scout` \*\*in the same step\*\*, so they run at the same time/);
  assert.match(guide, /including unfamiliar alternatives for agents that optimize a measurable outcome/);
  assert.match(guide, /A tool-only follow-up ends after reporting/);
  assert.match(guide, /Whatever the scouts bring back, the reading of it is yours/);
  assert.match(guide, /\*\*A product integration or a marketing page is never adoption\.\*\*/);
  assert.match(guide, /Do not look into anyone’s private life/);
  assert.match(text('subagents', 'signals', 'subagents', 'scout', 'instructions.md'), /It will be checked against the page/);
  for (const dir of [['subagents', 'signals'], ['subagents', 'signals', 'subagents', 'scout']]) assert.match(text(...dir, 'agent.ts'), /description:\s*\n?\s*'.{80,}/, dir.join('/'));
});

test('the tools take what the page shows: a quoted passage, a stated date, a team and a level of adoption', () => {
  const cited = { url: JAVA, passage: javaPassage, relation: 'company_engineering', supports: 'The platform team is retiring its Java 8 services.' };
  assert.equal(sourceInput.safeParse(cited).success, true);
  for (const bad of [{ ...cited, passage: 'Java 8' }, { ...cited, relation: 'integration' }, { ...cited, supports: '' }, { ...cited, url: undefined }]) assert.equal(sourceInput.safeParse(bad).success, false);
  const tool = { domain: 'https://www.Example.com/about', name: 'Cursor', category: 'Coding agent', team: 'Platform', adoption: 'pilot', use: 'A six-week trial on build fixes.', sources: [cited] };
  assert.equal(signalTools.publish_tool.inputSchema.safeParse(tool).data.domain, 'example.com');
  for (const bad of [{ ...tool, team: undefined }, { ...tool, adoption: 'integrated' }, { ...tool, category: 'AI' }, { ...tool, sources: [] }]) assert.equal(signalTools.publish_tool.inputSchema.safeParse(bad).success, false);
  // A recommendation is a person and a note. There is no field for a subject line or a body.
  // Beside them it names the finding that leads, which is an id and a comparison and still no copy, and
  // the posts of that person’s own that explain it, which are addresses.
  assert.deepEqual(Object.keys(signalTools.recommend_outreach.inputSchema.shape), ['domain', 'person', 'message', 'whyNow', 'findings', 'lead', 'posts']);
  assert.equal(signalTools.recommend_outreach.inputSchema.safeParse({ domain: 'example.com', person: 'ada-lovelace', message: 'x'.repeat(361) }).success, false);
});

test('a product homepage enriches the mark independently of adoption and is reusable only for the same product and vendor', async () => {
  const site = { url: 'https://quill-agent.dev/', passage: 'Quill automates maintenance for software teams.' };
  web.set(site.url, '# Quill\n' + site.passage + '\nBuilt by Snowfinch Labs.');
  const use = 'Our platform engineers use Quill to maintain build scripts.';
  const publish = async (domain, options) => {
    await start(domain);
    const url = 'https://' + domain + '/engineering/builds';
    web.set(url, use);
    await signals.publishTool(domain, {
      name: 'Quill', vendor: 'Snowfinch Labs', team: 'Platform', category: 'Coding agent',
      adoption: 'in_use', use, sources: [source(url, use, { supports: use })], ...options,
    }, deps);
    const [saved] = (await readAccount(domain)).signals.tools;
    assert.deepEqual(saved.sources.map((source) => source.url), [url]);
    return saved.productSite;
  };
  const verified = { ...site, domain: 'quill-agent.dev' };
  assert.deepEqual(await publish('quill-first.example', { productSite: site }), verified);
  assert.deepEqual(await publish('quill-next.example', {}), verified);
  assert.equal(reads.filter((url) => url === site.url).length, 1);
  assert.equal(await publish('quill-namesake.example', { vendor: 'Another vendor' }), undefined);
  assert.equal(await publish('quill-wrong-site.example', { vendor: 'Quill Books', productSite: site }), undefined);
  assert.equal(await publish('quill-ambiguous.example', { productSite: null }), undefined);
  assert.equal(await publish('quill-misquote.example', { productSite: { ...site, passage: 'Quill invented the entire platform.' } }), undefined);
  const other = { ...site, url: 'https://other-quill.dev/' };
  web.set(other.url, web.get(site.url));
  assert.equal((await publish('quill-conflict.example', { productSite: other })).domain, 'other-quill.dev');
  assert.equal(await publish('quill-no-guess.example', {}), undefined);
});
