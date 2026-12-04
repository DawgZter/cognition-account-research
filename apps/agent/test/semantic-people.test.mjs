// The semantic people search the buying-group specialist can use beside the role search. These tests hold
// what it promises: a profile is a lead until a lookup scoped to the account's domain returns the same
// person, a fit to the search sets no buying role, a run sends a bounded number of searches, and a search
// that cannot run is reported as that and never answered by another kind of search. Nothing here reaches
// Deepline or Exa: the Deepline CLI is the stub script, which answers exa_search with invented profiles
// in the shape the live tool returned and refuses what the live tool refuses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_FAIL_STDERR', 'DEEPLINE_STUB_OLD_PEOPLE', 'COMPANY_PEOPLE_PLAY', 'THE_ORG_API_KEY', 'RESEARCH_MAX_SEMANTIC_SEARCHES'])
  delete process.env[name];
Object.assign(process.env, {
  ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'semantic-test-')), 'accounts'),
  DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'),
  // The roster is the people list, whose rows say what the index confirms about each person's position.
  ORG_CHART_SOURCE: 'deepline',
});
// Nothing in these tests makes a request of its own.
globalThis.fetch = async (url) => {
  throw new Error('Unexpected request to ' + url);
};

const { newRun, readAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { exaInput, exaLeads, placeLead, sameCompanyName, semanticQuery, semanticSearchAllowance, SEMANTIC_SOURCE } = await import('../lib/semantic-people.ts');

const admit = (domain) => research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000);
const start = async (domain) => assert.equal((await admit(domain)).admitted, true);
const searchSteps = (account) => account.run.steps.filter((step) => step.source === SEMANTIC_SOURCE);
const semanticSearches = (account) => account.searches.filter((search) => search.semantic);

test('the request is the one the tool accepts: a people search by meaning, with the company in the sentence', () => {
  assert.deepEqual(exaInput('maintains the build system.', { name: 'Zed', domain: 'zed.dev' }, 25), {
    query: 'maintains the build system. Currently works at Zed (zed.dev).',
    category: 'people',
    type: 'neural',
    numResults: 10,
    contents: { highlights: true },
  });
  // Without a resolved name the domain stands for the company, and the size never falls outside 1 to 10.
  assert.deepEqual([exaInput('runs migrations', { domain: 'zed.dev' }, 0).query, exaInput('runs migrations', { domain: 'zed.dev' }, 0).numResults], ['runs migrations. Currently works at zed.dev.', 1]);
  assert.equal(semanticQuery('  maintains   the build\nsystem  '), 'maintains the build system');
  assert.equal(semanticSearchAllowance({}), 4);
  assert.equal(semanticSearchAllowance({ RESEARCH_MAX_SEMANTIC_SEARCHES: '0' }), 0);
  assert.equal(semanticSearchAllowance({ RESEARCH_MAX_SEMANTIC_SEARCHES: 'many' }), 4);
});

test('a profile is read for what it states: a current position at the company, by its page or its name', () => {
  // Two results in the shape the live search returned for a small company, and one who has left.
  const zed = 'https://www.linkedin.com/company/zeddotdev';
  const result = (name, handle, highlight, workHistory) => ({ id: 'https://exa.ai/library/person/x', title: name, url: 'https://linkedin.com/in/' + handle, highlights: [highlight], entities: [{ type: 'person', properties: { name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), location: 'Portland, Oregon', workHistory } }] });
  const job = (title, company, from, to = null) => ({ title, location: null, dates: { from, to }, company: { id: null, name: company } });
  const results = [
    result(
      'Mikayla Maki',
      'mikayla-maki',
      `# Mikayla Maki\n\nSoftware Engineer @ Zed.dev\n\nPortland, Oregon Metropolitan Area (US)\n\n## Experience\n\n### Software Engineer - [Zed Industries](${zed}) (Current)\n\nAug 2022 - Present (4 years and 4 months as of Dec 2026) in Remote\n\nWorking on building the world's fastest, collaborative code editor. In charge of the integrated terminal.\n\nDepartment: Engineering and Technical • Level: Mid\n\nZed Industries. We’re Zed Industries, a small and passionate team.`,
      [job('Software Engineer', 'Zed Industries', '2022-08-01'), job('Teachers Assistant', 'NWAPW', '2021-10-01', '2022-09-01')],
    ),
    result(
      'Lukas Wirth',
      'lukas-tobias-wirth',
      `# Lukas Wirth\n\nRust Compiler Engineer and Specification Writer\n\n## Experience\n\n### Rust Engineer - [Zed Industries](${zed}) (Current)\n\nAug 2025 - Present (1 year and 4 months as of Dec 2026)\n\nDepartment: Engineering and Technical • Level: Mid\n\nZed Industries. We’re Zed Industries.\n\n...\n\n### Team Lead - The Rust Project (Current)\n\nOct 2022 - Present\n\nLeading the efforts of the rust-analyzer team within the Rust project`,
      [job('Rust Engineer', 'Zed Industries', '2025-08-01'), job('Team Lead', 'The Rust Project', '2022-10-01')],
    ),
    result('Former Person', 'former-person', `# Former Person\n\nEngineer\n\n### Engineer - [Zed Industries](${zed})\n\nJan 2020 - Mar 2024\n\nBuilt the editor.`, [job('Engineer', 'Elsewhere', '2024-04-01'), job('Engineer', 'Zed Industries', '2020-01-01', '2024-03-01')]),
    // A result with no name is not a person.
    { url: 'https://linkedin.com/in/nobody', highlights: [], entities: [] },
  ];
  const [mikayla, lukas, former, ...rest] = exaLeads(results, { name: 'Zed', domain: 'zed.dev', linkedinUrl: zed });
  assert.deepEqual(rest, []);
  assert.deepEqual(mikayla, {
    rank: 1,
    name: 'Mikayla Maki',
    firstName: 'Mikayla',
    lastName: 'Maki',
    linkedinUrl: 'https://www.linkedin.com/in/mikayla-maki',
    location: 'Portland, Oregon',
    headline: 'Software Engineer @ Zed.dev',
    stated: { title: 'Software Engineer', company: 'Zed Industries', since: '2022-08-01', by: 'company page' },
    profileSays: "Working on building the world's fastest, collaborative code editor. In charge of the integrated terminal.",
  });
  // A position the profile says nothing about yields no words, and the company's own blurb is not read as any.
  assert.deepEqual([lukas.rank, lukas.stated, lukas.profileSays], [2, { title: 'Rust Engineer', company: 'Zed Industries', since: '2025-08-01', by: 'company page' }, undefined]);
  // Someone who left states no current position here, whatever their history holds.
  assert.deepEqual([former.name, former.stated, former.profileSays], ['Former Person', undefined, undefined]);
  // Without the company's page to compare, the tie is the name, and it is recorded as that.
  assert.equal(exaLeads(results, { name: 'Zed', domain: 'zed.dev' })[0].stated.by, 'company name');
  assert.equal(exaLeads('not a list', { domain: 'zed.dev' }).length, 0);
  // A list of duties is joined, cut at a word and shown as cut. Dates given as years are not read as a duty.
  const duties = ['Manage a pipeline of hundreds of pull requests per week with a small team', 'Maintain the editor codebase as the company pivoted to a new product', 'Implement policies to increase contribution quality', "Leverage the community to implement features the company didn't have the capacity to build", 'Review and merge contributions from outside the company every single working day'];
  const listed = `# Chris Example\n\nEngineer\n\n### Senior Engineer - [Zed Industries](${zed}) (Current)\n\n2026 - Present\n\n${duties.map((duty) => '- ' + duty).join('\n')}\n\nDepartment: Engineering and Technical • Level: Lead`;
  const [long] = exaLeads([result('Chris Example', 'chris-example', listed, [job('Senior Engineer', 'Zed Industries', '2026-01-01')])], { name: 'Zed', domain: 'zed.dev', linkedinUrl: zed });
  assert.ok(long.profileSays.startsWith('Manage a pipeline of hundreds of pull requests per week with a small team; Maintain the editor codebase'), long.profileSays);
  assert.ok(long.profileSays.length <= 321 && long.profileSays.endsWith('…') && !/\s…$/.test(long.profileSays), long.profileSays);

  for (const [a, b, same] of [['Zed', 'Zed Industries', true], ['Zed Industries, Inc.', 'zed', true], ['The Rust Project', 'Rust Project', true], ['Zed', 'Zendesk', false], ['Apollo Labs', 'Example Systems', false], ['', 'Zed', false]])
    assert.equal(sameCompanyName(a, b), same, `${a} | ${b}`);
});

test('a profile stands for someone on the account only through the account’s own lookups', () => {
  const row = { id: 'zi-1', name: 'Joan Clarke', firstName: 'Joan', lastName: 'Clarke', title: 'Director of Platform', department: 'Engineering & Technical' };
  const account = (people = {}, rows = [row], provider = 'zoominfo') => ({ domain: 'acme.example', identity: { name: 'Acme' }, people, orgChart: { status: 'available', provider, rows } });
  const lead = { rank: 1, name: 'Joan Clarke', firstName: 'Joan', lastName: 'Clarke', linkedinUrl: 'https://www.linkedin.com/in/joan-clarke', stated: { title: 'Director of Platform', company: 'Acme', by: 'company name' } };
  const person = (extra = {}) => ({ key: 'joan-clarke', name: 'Joan Clarke', firstName: 'Joan', lastName: 'Clarke', linkedinUrl: 'https://www.linkedin.com/in/joan-clarke', evidence: { role: [], company: ['Current employer domain is acme.example.'], identity: [] }, ...extra });

  // ZoomInfo's row is its record of the person at the company. It carries no profile, so the name joins
  // them, and only when the profile itself states a current position there and one row has the name.
  assert.deepEqual(placeLead(account(), lead), { at: 'roster', rowId: 'zi-1', by: 'name' });
  assert.deepEqual(placeLead(account(), { ...lead, stated: undefined }), { at: 'left_out', reason: 'The profile shows no current position at Acme.' });
  assert.equal(placeLead(account({}, [row, { ...row, id: 'zi-2' }]), lead).at, 'lead');
  assert.equal(placeLead(account({}, []), lead).at, 'lead');
  // A row of a people list is only a match unless the index confirms a place on the staff.
  const listed = (employment) => account({}, [{ ...row, id: 'dl-joan-clarke', linkedinUrl: lead.linkedinUrl, employment }], 'deepline');
  assert.deepEqual(placeLead(listed({ status: 'current', detail: 'Main position.' }), lead), { at: 'roster', rowId: 'dl-joan-clarke', by: 'profile' });
  for (const employment of [{ status: 'affiliated', detail: 'Main position is elsewhere.' }, { status: 'unconfirmed', detail: 'No position returned.' }, { status: 'current', detail: 'Contract.', employmentType: 'Contract' }, undefined])
    assert.equal(placeLead(listed(employment), lead).at, 'lead', JSON.stringify(employment));

  // The same profile is the same person, whatever the profile says of its employer.
  assert.deepEqual(placeLead(account({ 'joan-clarke': person() }, []), { ...lead, stated: undefined }), { at: 'person', key: 'joan-clarke', by: 'profile' });
  // One name and two profiles is two people: nothing is merged.
  const other = placeLead(account({ 'joan-clarke': person({ linkedinUrl: 'https://www.linkedin.com/in/joan-clarke-2' }) }, []), lead);
  assert.deepEqual([other.at, /Shares a name/.test(other.reason)], ['lead', true]);
  // A person whose own record does not establish employment confirms nobody else's.
  assert.equal(placeLead(account({ 'joan-clarke': person({ needsReview: true }) }, []), lead).at, 'lead');
  assert.equal(placeLead(account({ 'joan-clarke': person({ evidence: { role: [], company: [], identity: [] } }) }, []), lead).at, 'lead');
});

test('a search returns leads, and only the ones the account’s lookups confirm can be published', async () => {
  const domain = 'example.com';
  await start(domain);
  await research.resolveAccount(domain);
  const asked = { question: 'Who looks after the build and release tooling?', query: 'maintains the build system and the CI pipeline' };
  await assert.rejects(research.findPeopleSemantic(domain, { question: asked.question, query: 'CTO' }), /Describe the work in a sentence/);

  // Before any lookup scoped to the domain, every profile is a lead: the employer is a name on a profile.
  const first = await research.findPeopleSemantic(domain, asked);
  assert.deepEqual([first.mode, first.query, first.returned, first.found, first.people, first.roster], ['semantic', asked.query, 6, 0, [], []]);
  assert.deepEqual(first.leads.map((lead) => [lead.rank, lead.name, lead.statedTitle]), [[1, 'Katherine Johnson', 'Staff Software Engineer'], [2, 'Edsger Dijkstra', 'Head of Developer Productivity'], [3, 'Vera Rubin', 'Investor'], [4, 'Linus Torvalds', 'Build Engineer'], [6, 'Grace Hopper', 'Release Engineer']]);
  assert.match(first.leads[0].why, /^No lookup scoped to example\.com has returned this person\. The profile names “Example Systems” as a current employer, by company page\. That is a name on a profile, not confirmed employment\.$/);
  assert.match(first.leads[3].why, /by company name/);
  assert.equal(first.leads[0].profileSays, 'Maintains the build system and the CI pipeline for the engineering team.');
  assert.deepEqual(first.leftOut, [{ name: 'Margaret Hamilton', why: 'The profile shows no current position at Example Systems.' }]);
  assert.match(first.note, /a fit supports no buying role/);
  let account = await readAccount(domain);
  // Nobody was added to the account, and the search is recorded as what it was.
  assert.deepEqual(Object.keys(account.people), []);
  let saved = semanticSearches(account).at(-1);
  assert.deepEqual([saved.question, saved.roles, saved.found, saved.newPeople, saved.missReason, saved.semantic.query, saved.semantic.keys, saved.semantic.leads.length], [asked.question, [], 0, 0, 'no profile returned is confirmed at the company', asked.query, [], 6]);
  assert.deepEqual([account.run.lookups.semanticSearches, searchSteps(account).map((step) => [step.label, step.status, step.detail])], [1, [[asked.question, 'done', '6 profiles returned, 0 confirmed at the company, 5 not confirmed']]]);
  await assert.rejects(research.publishPerson(domain, { key: 'linus-torvalds', relevance: 'Keeps the release pipeline running. Ask what slows releases down.' }), /No lookup has returned a person with key “linus-torvalds”.*A lead from find_people_semantic is not one/);

  // The account's own lookups run: the roster, and a role search.
  await research.loadOrgChart(domain);
  await research.findPeople(domain, { question: 'Who evaluates developer tooling?', roles: ['Head of Developer Productivity'] });

  // Asked again, nothing is searched. The saved profiles are read against the account as it stands now.
  const second = await research.findPeopleSemantic(domain, { ...asked, query: '  Maintains the build system   and the CI pipeline ' });
  assert.match(second.note, /^This run already ran this search, and nothing was searched again\./);
  assert.deepEqual([second.returned, second.found], [6, 2]);
  assert.deepEqual(second.people.map((entry) => [entry.key, entry.matchedBy, entry.rank, entry.profileSays, entry.published]), [['edsger-dijkstra', 'profile', 2, 'Runs the developer productivity team.', false]]);
  assert.deepEqual(second.roster.map((entry) => [entry.orgRowId, entry.name, entry.title, entry.matchedBy, entry.rank]), [['dl-katherine-johnson', 'Katherine Johnson', 'Staff Software Engineer', 'profile', 1]]);
  assert.match(second.roster[0].employment, /marks it as this person’s main position/);
  // An investor on the list stays a lead, and so does a third person with a name two rows share.
  assert.deepEqual(second.leads.map((lead) => lead.name), ['Vera Rubin', 'Linus Torvalds', 'Grace Hopper']);
  assert.match(second.leads[0].why, /^On the people list as row dl-vera-rubin, which does not confirm a place on the staff\..*not this person’s main position/);
  assert.match(second.leads[2].why, /^Shares a name with someone on the account/);
  account = await readAccount(domain);
  assert.deepEqual([account.run.lookups.semanticSearches, searchSteps(account).length, semanticSearches(account).length], [1, 1, 1]);
  saved = semanticSearches(account)[0];
  assert.deepEqual([saved.found, saved.newPeople, saved.missReason, saved.semantic.keys], [2, 0, undefined, ['edsger-dijkstra']]);
  // The match changed nothing about who the person is: no role, no publication, and no second role search.
  const edsger = account.people['edsger-dijkstra'];
  assert.deepEqual([edsger.foundBy, edsger.buyingRole, edsger.publishedAt, edsger.source], [['Who evaluates developer tooling?'], undefined, undefined, 'Deepline company-to-contact · stub']);
  assert.equal(edsger.evidence.role.at(-1), 'Their LinkedIn profile says of this position: “Runs the developer productivity team.”');
  assert.deepEqual(Object.keys(account.people), ['edsger-dijkstra']);

  // Publishing goes through the checks it always has: the row's own evidence, and a role from the title.
  const katherine = await research.publishPerson(domain, { orgRowId: 'dl-katherine-johnson', relevance: 'Maintains the build system and CI pipeline. Ask how the team decides which build tooling to trial.' });
  assert.deepEqual([katherine.key, katherine.role], ['katherine-johnson', 'Practitioner']);
  await assert.rejects(research.publishPerson(domain, { orgRowId: 'dl-vera-rubin', relevance: 'Invests in the company. Ask nothing.' }), /cannot be published from the people list alone/);
  await assert.rejects(
    research.publishPerson(domain, { key: 'edsger-dijkstra', role: { label: 'Owner', basis: 'title', rationale: 'The profile search ranked this profile first for the work.' }, relevance: 'Runs developer productivity. Ask how tools are trialled.' }),
    /“Owner” needs a source that shows it/,
  );
  await research.publishPerson(domain, { key: 'edsger-dijkstra', relevance: 'Runs the developer productivity team. Ask how the team decides which outside tools to trial.' });

  const third = await research.findPeopleSemantic(domain, asked);
  assert.deepEqual(third.people.map((entry) => [entry.key, entry.published, entry.matchedBy]), [['katherine-johnson', true, 'profile'], ['edsger-dijkstra', true, 'profile']]);
  assert.deepEqual([third.roster, third.found], [[], 2]);
  account = await readAccount(domain);
  const published = account.people['katherine-johnson'];
  assert.deepEqual([published.buyingRole.basis, published.foundBy, published.evidence.role], ['title', [], ['Their LinkedIn profile says of this position: “Maintains the build system and the CI pipeline for the engineering team.”']]);
  assert.match(published.evidence.company[0], /The index lists “Staff Software Engineer” at example\.com/);
  assert.deepEqual([account.people['edsger-dijkstra'].buyingRole.label, account.people['edsger-dijkstra'].buyingRole.basis], ['Possible evaluator', 'title']);
  assert.equal(account.run.lookups.semanticSearches, 1);

  // The readback says what was searched and how much came back.
  const review = await research.reviewAccount(domain);
  assert.deepEqual(review.searches.find((search) => search.semantic), { question: asked.question, found: 2, newPeople: 0, semantic: asked.query, profilesReturned: 6 });
  await research.settleRun(domain, 'completed');
  await assert.rejects(research.findPeopleSemantic(domain, asked), /No research run is open/);
});

test('a run sends a bounded number of searches, each of a bounded size', async () => {
  process.env.RESEARCH_MAX_SEMANTIC_SEARCHES = '2';
  try {
    const domain = 'bounded.example';
    await start(domain);
    const one = await research.findPeopleSemantic(domain, { question: 'Who runs migrations?', query: 'plans and runs large code migrations', limit: 2 });
    const two = await research.findPeopleSemantic(domain, { question: 'Who runs migrations?', query: 'nobody at all does this particular work' });
    assert.deepEqual([one.returned, two.returned, two.found, two.error], [2, 0, 0, undefined]);
    const three = await research.findPeopleSemantic(domain, { question: 'Who owns incident follow-ups?', query: 'handles incident follow-ups and postmortems' });
    assert.deepEqual([three.error, three.returned, three.people, three.leads], ['This run allows 2 semantic searches and has used them.', 0, [], []]);
    assert.match(three.note, /Do not call it again/);
    const account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.semanticSearches, searchSteps(account).length, semanticSearches(account).map((search) => [search.limit, search.missReason])], [2, 2, [[2, 'no profile returned is confirmed at the company'], [8, 'no profile fit the search']]]);
    await research.settleRun(domain, 'completed');
  } finally {
    delete process.env.RESEARCH_MAX_SEMANTIC_SEARCHES;
  }
});

test('a search that fails or cannot run says so, finds nobody, and is not answered by anything else', async () => {
  // A failure: reported as Deepline gave it, retried at most once more, then left alone for the run.
  Object.assign(process.env, { DEEPLINE_STUB_FAIL: 'exa_search', DEEPLINE_STUB_FAIL_STDERR: 'Error: workspace is over its monthly credit limit.' });
  try {
    const domain = 'failing.example';
    await start(domain);
    const asked = { question: 'Who runs migrations?', query: 'plans and runs large code migrations' };
    const failed = await research.findPeopleSemantic(domain, asked);
    assert.equal(failed.error, 'exa_search did not return a result: Play run failed · Error: workspace is over its monthly credit limit.');
    assert.deepEqual([failed.returned, failed.found, failed.people, failed.roster, failed.leads], [0, 0, [], [], []]);
    assert.match(failed.note, /can be tried once more in this run\. A title search does not answer it/);
    assert.equal((await research.findPeopleSemantic(domain, asked)).error, failed.error);
    delete process.env.DEEPLINE_STUB_FAIL;
    // The provider would answer now. The run does not ask.
    const stopped = await research.findPeopleSemantic(domain, { ...asked, query: 'leads the modernisation of legacy services' });
    assert.equal(stopped.error, 'Two semantic searches have failed in this run. The last: ' + failed.error);
    assert.match(stopped.note, /not available for the rest of this run/);
    const account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.semanticSearches, searchSteps(account).map((step) => step.status), semanticSearches(account).map((search) => [search.error, search.found, search.semantic.unavailable])], [2, ['failed', 'failed'], [[failed.error, 0, undefined], [failed.error, 0, undefined]]]);
    // No role search ran in its place, and nobody was written to the account.
    assert.deepEqual([account.searches.filter((search) => !search.semantic), Object.keys(account.people), account.run.steps.length], [[], [], 2]);
    await research.settleRun(domain, 'failed');
  } finally {
    for (const name of ['DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_FAIL_STDERR']) delete process.env[name];
  }

  // Not available to this server, as when no Exa key is connected: said once, and never asked again in the run.
  Object.assign(process.env, { DEEPLINE_STUB_FAIL: 'exa_search', DEEPLINE_STUB_FAIL_STDERR: 'Error: 401 Unauthorized. No Exa connection is set up for this organisation.' });
  try {
    const domain = 'unconnected.example';
    await start(domain);
    const refused = await research.findPeopleSemantic(domain, { question: 'Who runs migrations?', query: 'plans and runs large code migrations' });
    assert.match(refused.error, /^exa_search did not return a result: .*401 Unauthorized/);
    assert.match(refused.note, /not available for the rest of this run\. Do not call it again/);
    delete process.env.DEEPLINE_STUB_FAIL;
    const again = await research.findPeopleSemantic(domain, { question: 'Who owns incident follow-ups?', query: 'handles incident follow-ups and postmortems' });
    assert.deepEqual([again.error, again.returned], [refused.error, 0]);
    const account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.semanticSearches, searchSteps(account).map((step) => step.status), semanticSearches(account).map((search) => search.semantic.unavailable)], [1, ['skipped'], [true]]);
    await research.settleRun(domain, 'completed');
  } finally {
    for (const name of ['DEEPLINE_STUB_FAIL', 'DEEPLINE_STUB_FAIL_STDERR']) delete process.env[name];
  }
});

test('the specialist has the tool, and is told what a profile match is not', () => {
  const specialist = join(agentDir, 'subagents', 'buying_group');
  const tool = readFileSync(join(specialist, 'tools', 'find_people_semantic.ts'), 'utf8');
  assert.match(tool, /execute: \(\{ domain, \.\.\.query \}, ctx\) => findPeopleSemantic\(domain, query, ctx\.abortSignal\)/);
  assert.match(tool, /Use it beside find_people, never in place of it/);
  assert.match(tool, /a fit is retrieval evidence only: it supports no buying role/);
  assert.match(tool, /`leads` are not confirmed at the company and cannot be published until find_people or the org chart returns them/);
  assert.match(tool, /never answered by a title search/);
  // It is the specialist's search. The account agent finds no one itself.
  assert.equal(existsSync(join(agentDir, 'tools', 'find_people_semantic.ts')), false);

  const instructions = readFileSync(join(specialist, 'instructions.md'), 'utf8');
  for (const rule of [
    /`find_people_semantic` searches professional profiles for one sentence about the work, where `find_people` matches titles/,
    /You decide when a question warrants it, and you may ask the same question both ways/,
    /It is a second search and never a replacement/,
    /Fit is why a profile was retrieved and nothing more\. It supports no buying role/,
    /Never publish a lead\./,
    /call `find_people_semantic` again with the same query, which searches nothing/,
  ])
    assert.match(instructions, rule);
  // The rules a fit could be mistaken for overriding are unchanged.
  assert.match(instructions, /A job title supports “Possible sponsor”, “Possible evaluator” or “Practitioner”/);
  assert.match(readFileSync(join(specialist, 'tools', 'publish_person.ts'), 'utf8'), /find_people_semantic gives one or the other for each profile it could confirm, and neither for a lead/);

  // The search is an atomic tool: no play was added for it, and none is waiting to be deployed.
  const lib = readFileSync(fileURLToPath(new URL('../lib/semantic-people.ts', import.meta.url)), 'utf8');
  assert.match(lib, /runPlay\(SEMANTIC_TOOL, exaInput\(query, company, limit\), \['results'\], \{ signal, timeoutSeconds: 60 \}\)/);
  assert.doesNotMatch(lib, /playRef|crustdata_v3_person_search'/);
});
