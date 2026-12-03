// Checks that an account researched from a domain goes through the same pages as the sample account, with
// its own data and nothing of the sample's. Run with `npm test`. No server is involved: the record below has
// the shape the agent saves (apps/agent/lib/store.ts), and the routes are read as files.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';

delete process.env.GTM_HOSTED_SNAPSHOT;
delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
const { fromLive } = await import('./live-model.ts');
const { createModel, found, sample, tabs } = await import('./model.ts');

const field = (status: string, value?: string, extra: object = {}) => ({ status, value, ...extra });
const person = (key: string, name: string, title: string, over: object = {}) => ({
  key,
  name,
  firstName: name.split(' ')[0],
  lastName: name.split(' ').slice(1).join(' '),
  title,
  linkedinUrl: 'https://www.linkedin.com/in/' + key,
  source: 'Deepline company-to-contact',
  foundBy: ['Who evaluates developer tooling?'],
  evidence: { role: ['title=' + title, 'Listed as the owner of the platform group.'], company: ['company_domain=northwind.example'], identity: [] },
  observedAt: '2026-12-07T10:00:00.000Z',
  publishedAt: '2026-12-07T10:02:00.000Z',
  buyingRole: { label: 'Possible evaluator', basis: 'title', rationale: 'Read from the title.' },
  relevance: 'Runs the group that would trial a tool.',
  email: field('found', key + '@northwind.example', { validated: true, source: 'person_to_email' }),
  phone: field('pending'),
  ...over,
});
const row = (id: string, name: string, title: string, department: string, tier: number, subTier: number, personKey?: string, photo?: object) => ({ id, name, firstName: name.split(' ')[0], lastName: name.split(' ')[1], title, department, tier, subTier, personKey, photo });
const record: any = {
  schema: 1,
  domain: 'northwind.example',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:05:00.000Z',
  identity: { status: 'resolved', source: 'Deepline company-to-info', name: 'Northwind Robotics', industry: 'Robotics', hq: 'Leeds, UK', headcount: 1250, linkedinUrl: 'https://www.linkedin.com/company/northwind-robotics/' },
  run: {
    id: 'run-2',
    kind: 'refresh',
    status: 'completed',
    mode: 'agent',
    model: 'anthropic/claude-opus-5.5',
    startedAt: '2026-12-07T10:00:00.000Z',
    updatedAt: '2026-12-07T10:05:00.000Z',
    finishedAt: '2026-12-07T10:05:00.000Z',
    steps: [
      { at: '2026-12-07T10:00:05.000Z', label: 'Resolve the company', status: 'done', detail: 'Northwind Robotics', source: 'Deepline company-to-info' },
      { at: '2026-12-07T10:01:00.000Z', label: 'Phone for Mae Jemison', status: 'failed', detail: 'no_provider_candidates', source: 'Deepline person-to-phone' },
    ],
  },
  history: [
    { id: 'run-2', kind: 'refresh', status: 'completed', mode: 'agent', model: 'anthropic/claude-opus-5.5', startedAt: '2026-12-07T10:00:00.000Z', finishedAt: '2026-12-07T10:05:00.000Z' },
    { id: 'run-1', kind: 'first', status: 'failed', mode: 'scripted', model: 'Scripted pass (no model)', startedAt: '2026-12-01T09:00:00.000Z', finishedAt: '2026-12-01T09:01:00.000Z', error: 'Deepline is not signed in.' },
  ],
  people: {
    mae: person('mae', 'Mae Jemison', 'VP of Engineering', {
      buyingRole: { label: 'Champion', basis: 'evidence', rationale: 'Named as the sponsor in a cited source.' },
      photo: { status: 'found', file: 'mae.jpg', type: 'image/jpeg', source: 'LinkedIn profile', checkedAt: '2026-12-07T10:03:00.000Z' },
      // A phone a provider returned in a national format, and did not validate.
      phone: field('found', '(0113) 496 0000', { validated: false, lineType: 'mobile', source: 'person_to_phone' }),
    }),
    annie: person('annie', 'Annie Easley', 'Head of Developer Productivity', { linkedinUrl: undefined, buyingRole: undefined, relevance: undefined, email: field('missing', undefined, { detail: 'no_provider_candidates' }) }),
    // Found and never published, so it is no part of the account's pages.
    dorothy: person('dorothy', 'Dorothy Vaughan', 'VP of Sales', { publishedAt: undefined }),
  },
  searches: [{ at: '2026-12-07T10:00:30.000Z', question: 'Who evaluates developer tooling?', roles: ['Developer Productivity'], found: 2, newPeople: 2 }],
  orgChart: {
    status: 'available',
    source: 'ZoomInfo org chart',
    checkedAt: '2026-12-07T10:00:20.000Z',
    rows: [
      row('1', 'Katherine Johnson', 'Chief Technology Officer', 'C-Suite', 1, 1),
      row('2', 'Mae Jemison', 'VP of Engineering', 'Engineering & Technical', 1, 1, 'mae'),
      row('3', 'Mary Jackson', 'Staff Engineer', 'Engineering & Technical', 2, 1, undefined, { status: 'found', file: 'org-3.jpg', checkedAt: '2026-12-07T10:04:00.000Z' }),
    ],
    reportingLines: [],
  },
  recommendation: { person: 'annie', rationale: 'Runs tool evaluations.', basis: 'agent', at: '2026-12-07T10:04:30.000Z' },
  coverage: [{ role: 'Evaluator', status: 'covered', people: ['annie', 'dorothy'], note: 'One current evaluator found.' }],
  gaps: [{ at: '2026-12-07T10:04:40.000Z', question: 'Who holds the tooling budget?', reason: 'No provider returned a budget owner.' }],
};
const base = '/accounts/northwind.example';
const data = fromLive(record);
const m = createModel(data);

test('a researched account is drawn from its own record, at its own addresses', () => {
  assert.equal(m.base, base);
  assert.equal(m.to('people', 'mae', { filter: 'gaps' }), base + '/people/mae?filter=gaps');
  assert.deepEqual([m.account.name, m.account.description, m.account.snapshot], ['Northwind Robotics', 'Robotics · Leeds, UK', '7 Dec 2026']);
  // The header lists what the company lookup returned and nothing else. A real company's site and page are links.
  assert.deepEqual(m.facts(), [
    ['Website', 'northwind.example', 'https://northwind.example'],
    ['Headquarters', 'Leeds, UK'],
    ['Employees', '1,250'],
    ['Industry', 'Robotics'],
    ['LinkedIn', 'linkedin.com/company/northwind-robotics', 'https://www.linkedin.com/company/northwind-robotics/'],
  ]);
  assert.deepEqual(m.account.mark, { letter: 'N' });
  // The people are the ones the research published, the suggested first contact leading. They are the buying group.
  assert.deepEqual(Object.keys(m.people), ['annie', 'mae']);
  assert.deepEqual(m.buyingGroup, ['annie', 'mae']);
  assert.deepEqual(m.matchPeople('', 'buying'), ['annie', 'mae']);
  assert.deepEqual(m.matchPeople('engineering', ''), ['mae']);
  // Contact fields read as the value found or the state of the lookup. A lookup left pending by a run that
  // has ended was never made. A value counts as found whatever format the provider returned it in.
  assert.deepEqual([m.people.mae.email, m.people.mae.phone], ['mae@northwind.example', '(0113) 496 0000']);
  assert.deepEqual([m.people.annie.email, m.people.annie.phone], ['Not found', 'Not looked up']);
  assert.ok(found(m.people.mae.phone) && !found(m.people.annie.phone));
  assert.equal(m.contactFields().filter(found).length + ' of ' + m.contactFields().length, '2 of 4');
  assert.deepEqual(m.contactGaps(), ['annie']);
  assert.equal(m.contactCount('mae'), '2 of 2 work fields');
  // Only a value the provider validated is called verified. The rest says how it was found.
  assert.deepEqual(m.contactNote('mae', 'email'), { verified: true, note: 'person to email' });
  assert.deepEqual(m.contactNote('mae', 'phone'), { verified: false, note: 'Not validated · person to phone · mobile' });
  assert.equal(m.contactNote('annie', 'email').verified, false);
  // Portraits are the ones saved for this account, served from its own address. No portrait shows initials.
  assert.equal(m.portrait('mae'), base + '/photo/mae?v=20261207100300');
  assert.equal(m.portrait('annie'), null);
  // A role with a cited source gets the dark pill, and a person with no role on record gets none.
  assert.deepEqual([m.people.mae.role, m.people.mae.roleTone, m.people.annie.role], ['Champion', 'dark', '']);
  // A profile is the live page it names. No source is saved as a snapshot, so none opens in the inspector.
  assert.deepEqual(m.people.mae.links, [{ kind: 'linkedin', label: 'LinkedIn', url: 'https://www.linkedin.com/in/mae' }]);
  assert.deepEqual([m.people.mae.profiles, m.people.annie.links], [[], []]);
  // Refresh starts real research for this domain, and the status is this run's.
  assert.deepEqual([m.live?.domain, m.live?.active, m.live?.run.label, m.live?.stateHref], ['northwind.example', false, 'Snapshot 7 Dec 2026', base + '/state']);
});

test('the same tabs, records and search work over a researched account', () => {
  // Activity lists this account's runs, each with the people it published, and keeps the latest run's log.
  assert.deepEqual(m.runKeys(), ['run-2', 'run-1']);
  assert.deepEqual([m.runFor('run-2').name, m.runFor('run-2').date, m.runFor('run-2').time, m.runFor('run-2').status.label], ['Refresh', '7 Dec 2026', '10:00', 'Completed']);
  assert.deepEqual([m.runFor('run-1').name, m.runFor('run-1').status.label, m.runFor('run-1').summary], ['First pass', 'Failed', 'Deepline is not signed in.']);
  assert.deepEqual(m.runFor('run-2').outputs, [['people', 'annie'], ['people', 'mae']]);
  for (const [name, key] of m.runFor('run-2').outputs) assert.ok(m.hasRecord(name, key));
  assert.ok(m.hasRecord('activity', 'run-1') && m.hasRecord('people', 'mae') && m.hasRecord('org', 'annie'));
  assert.equal(m.nameFor('activity', 'run-2'), 'Refresh');
  const log = m.account.runLog;
  assert.deepEqual(log.lookups.map((step: any) => [step.label, step.result]), [['Resolve the company', 'Northwind Robotics'], ['Phone for Mae Jemison', 'No provider candidates']]);
  assert.equal(log.notes.first.key, 'annie');
  // A person the research never published is named in the notes and has no profile to open.
  assert.deepEqual(log.notes.coverage[0].people, [{ key: 'annie', name: 'Annie Easley' }, { name: 'Dorothy Vaughan' }]);
  // The org chart has no reporting lines, so it is rows by department and tier, and nobody has a manager.
  const chart = m.account.org;
  assert.deepEqual([chart.kind, chart.available, chart.grouped], ['tiers', true, true]);
  assert.deepEqual(chart.groups.map((group: any) => [group.name, group.count]), [['C-Suite', 1], ['Engineering & Technical', 2]]);
  const cards = chart.groups.flatMap((group: any) => group.bands.flatMap((band: any) => band.cards));
  assert.deepEqual(cards.filter((card: any) => card.person).map((card: any) => card.person), ['mae']);
  assert.deepEqual(chart.unplaced.cards.map((card: any) => card.person), ['annie']);
  assert.equal(cards.find((card: any) => card.name === 'Mary Jackson').photo, base + '/photo/org-3?v=20261207100400');
  assert.ok(m.account.reportingNote && Object.values(m.people).every((p: any) => !p.manager && !p.reports));
  assert.deepEqual([m.orgPlaced(), m.reportsOf('mae')], [[], []]);
  // Search covers the people, everyone else on the chart and the facts, and every result stays in the account.
  const index = m.searchIndex();
  assert.deepEqual(m.searchScopes.map(([scope]) => scope), ['people', 'org', 'facts']);
  assert.deepEqual(index.filter((entry) => entry.scope === 'people').map((entry) => [entry.key, entry.href]), [['annie', base + '?person=annie'], ['mae', base + '?person=mae']]);
  assert.deepEqual(index.filter((entry) => entry.scope === 'org').map((entry) => entry.title).sort(), ['Katherine Johnson', 'Mary Jackson']);
  for (const entry of index) {
    assert.ok(entry.title && entry.details.every(Boolean), entry.scope + ' ' + entry.key);
    if (entry.href) assert.ok(entry.href === base || entry.href.startsWith(base + '?') || entry.href.startsWith(base + '/'), entry.href);
    assert.equal(entry.source, undefined, entry.key);
  }
});

test('while research runs, lookups read as pending and the page knows to keep reading', () => {
  const running = structuredClone(record);
  running.run = { ...running.run, status: 'running', finishedAt: undefined, updatedAt: new Date().toISOString() };
  const live = createModel(fromLive(running));
  assert.deepEqual(live.pendingLookups(), [['annie', ['Phone']]]);
  assert.deepEqual([live.live?.active, live.live?.reading, live.live?.run.busy, live.contactLabel], [true, true, true, 'Finding contacts']);
  assert.equal(live.runFor('run-2').status.label, 'Running');
  // Settled, nothing is pending and the progress is named for what it is.
  assert.deepEqual([m.pendingLookups(), m.contactLabel], [[], 'Contact details']);
  // An account with nobody published yet says so in its own words.
  const empty = createModel(fromLive({ ...structuredClone(running), people: {}, recommendation: undefined, coverage: [] }));
  assert.deepEqual([Object.keys(empty.people), empty.contactFields(), empty.account.emptyPeople], [[], [], 'Finding people.']);
});

test('a section nothing collects is empty and says so, and nothing is borrowed from the sample', () => {
  // Intent, agentic tools and posts are not collected for a researched account. Each holds nothing.
  for (const set of [m.signals, m.toolsUsed, m.workflows, m.vendors, m.evidence]) assert.deepEqual(set, {});
  assert.deepEqual([m.posts, m.categories, m.intentKeys(), m.overviewPosts(), m.confirmedTools(), m.unverifiedTools(), m.postAuthors()], [[], [], [], [], [], [], []]);
  assert.deepEqual(m.toolResults(''), { cards: [], loose: [], vendorMatches: [] });
  assert.equal(m.topKey(), undefined);
  // The tab says why in the account's own words, and a section that is collected has no such note.
  for (const name of ['intent', 'tools', 'posts']) assert.match(m.unsupported(name)!, /not collected for accounts researched from a domain yet/);
  for (const name of ['people', 'org', 'activity', '']) assert.equal(m.unsupported(name), undefined);
  // The filter that reads posts is not offered where there are none to read.
  assert.deepEqual(Object.keys(m.filters.people), ['buying', 'gaps', 'missing']);
  // No record of the sample's opens under this account: not its tools, its people, its signals or its replay.
  for (const [name, set] of [['tools', sample.toolsUsed], ['tools', sample.workflows], ['tools', sample.vendors], ['intent', sample.signals], ['people', sample.people], ['activity', sample.runs]] as const)
    for (const key of Object.keys(set)) assert.equal(m.hasRecord(name, key), false, name + '/' + key);
  for (const key of sample.posts) assert.equal(m.hasRecord('posts', key), false, key);
  assert.deepEqual([m.hasRecord('tools', 'comparisons'), m.hasRecord('activity', 'replay'), m.replayRun], [false, false, undefined]);
  // Nothing is drafted for a person the account holds no outreach for, and there is no rep to sign it.
  assert.deepEqual([m.account.rep, m.account.openSeat, Object.keys(m.people).some((k) => m.hasDraft(k))], [undefined, null, false]);
  // Everything a page can show for this account, searched for anything of the sample's.
  const shown = JSON.stringify([data, m.searchIndex(), m.facts(), m.searchScopes, m.live]);
  const borrowed = [
    sample.account.name,
    sample.account.short,
    sample.account.slug,
    sample.account.domain,
    sample.account.rep.name,
    '/profile-',
    ...Object.values(sample.people).flatMap((p: any) => [p.name, p.photo, p.handle]),
    ...Object.values(sample.toolsUsed).map((t: any) => t.name),
    ...Object.values(sample.signals).map((s: any) => s.title),
  ].filter(Boolean);
  for (const value of borrowed) assert.ok(!shown.includes(value), 'shows the sample’s ' + value);
  // And the sample is still whole beside it.
  assert.deepEqual([sample.base, Object.keys(sample.people).length, sample.intentKeys().length, sample.unsupported('intent'), sample.live], ['/halden-freight', 8, 6, undefined, undefined]);
});

// ---------------------------------------------------------------- A people list, and the overview
// The same company as a server with no org chart provider saves it: the people index's matches for the
// domain. Mae was also returned by a role search. Annie was published and is listed by the index only.
// Rex is listed as current by the index alone, wrongly. Ida invests, and Joe matched with no position.
const position = (status: string, extra: object = {}) => ({ status, detail: 'What the index returned.', ...extra });
const listedRow = (id: string, name: string, title: string, employment?: object, extra: object = {}) => ({ id, name, firstName: name.split(' ')[0], lastName: name.split(' ')[1], title, department: '', linkedinUrl: 'https://www.linkedin.com/in/' + id, employment, ...extra });
const list: any = structuredClone(record);
list.identity = { ...list.identity, headcount: 3, description: 'Northwind builds warehouse robots that pick and pack orders for online grocers.', summary: 'Warehouse robots for online grocers.', descriptionSource: 'PredictLeads company record', describedAt: '2026-12-07T10:00:10.000Z' };
for (const person of Object.values(list.people) as any[]) delete person.org;
list.people.annie.foundBy = [];
list.people.annie.phone = { status: 'skipped', detail: 'Not looked up in this run.' };
list.orgChart = {
  status: 'available',
  provider: 'deepline',
  source: 'Deepline people index',
  checkedAt: '2026-12-07T10:00:20.000Z',
  totalReported: 5,
  rows: [
    listedRow('mae', 'Mae Jemison', 'VP of Engineering', position('current', { function: 'Engineering', seniority: 'Vice President' }), { personKey: 'mae' }),
    listedRow('annie-e', 'Annie Easley', 'Head of Developer Productivity', position('current', { function: 'Engineering', seniority: 'Director' }), { personKey: 'annie' }),
    listedRow('rex', 'Rex Walls', 'Maintenance Contractor', position('current', { function: 'Operations', seniority: 'Senior' })),
    listedRow('ida', 'Ida Rhodes', 'General Partner', position('affiliated', { positionTitle: 'Investor' })),
    listedRow('joe', 'Joe Bloggs', 'Operations Lead', position('unconfirmed')),
  ],
  reportingLines: [],
};
const listed = createModel(fromLive(list));
const groupsOf = (model: typeof listed) => Object.fromEntries(model.account.org.groups.map((entry: any) => [entry.name, entry.bands.flatMap((band: any) => band.cards.map((card: any) => card.name))]));

test('a people list leads with the people a second lookup corroborates, and keeps the rest as what they are', () => {
  const chart = listed.account.org;
  // Staff are the people a role search also returned. The index's word alone lists someone and no more,
  // so a wrong record cannot put a stranger on the chart's first rows.
  assert.deepEqual(groupsOf(listed), { Staff: ['Mae Jemison'], 'Listed by the index': ['Annie Easley', 'Rex Walls'], 'Other affiliations': ['Ida Rhodes'], 'Unconfirmed matches': ['Joe Bloggs'] });
  assert.deepEqual(chart.groups.map((entry: any) => [entry.name, entry.count]), [['Staff', 1], ['Listed by the index', 2], ['Other affiliations', 1], ['Unconfirmed matches', 1]]);
  assert.match(chart.groups[1].meta, /No second lookup confirms it/);
  // The index's own function and seniority band and tag each position. An investor shows the position held here.
  const cards = chart.groups.flatMap((entry: any) => entry.bands.flatMap((band: any) => band.cards.map((card: any) => [band.label, card.name, card.tag, card.title])));
  assert.deepEqual(cards, [
    ['Engineering', 'Mae Jemison', 'Vice President', 'VP of Engineering'],
    ['Engineering', 'Annie Easley', 'Director', 'Head of Developer Productivity'],
    ['Operations', 'Rex Walls', 'Senior', 'Maintenance Contractor'],
    ['Main position elsewhere', 'Ida Rhodes', 'Affiliated', 'Investor here · General Partner'],
    ['Index match only', 'Joe Bloggs', 'Unconfirmed', 'Operations Lead'],
  ]);
  // The overview's preview is the corroborated staff only, and says so. Nobody listed by the index alone is in it.
  assert.deepEqual(chart.preview.map((band: any) => [band.label, band.cards.map((card: any) => card.name)]), [['Engineering', ['Mae Jemison']]]);
  assert.equal(chart.previewMeta, '1 corroborated staff by function. No reporting lines.');
  // The line beside the filters gives the counts, and notes that the index matched more than the company employs.
  assert.match(chart.note, /Deepline people index, 5 index matches · 1 corroborated staff, 2 listed by the index only, 1 other affiliation, 1 unconfirmed · 7 Dec 2026/);
  assert.match(chart.note, /The company lookup reports 3 employees, fewer than the index matched/);
  assert.match(chart.note, /No departments, tiers or reporting lines\.$/);
  // Each published person says where they stand, with both sources when both speak. No department or tier is given.
  const rows = (key: string) => Object.fromEntries(listed.people[key].rows.map((row: any) => [row.label, row.value]));
  assert.deepEqual([rows('mae').Employment, rows('mae').Function, rows('annie').Employment], ['On the staff, corroborated', 'Engineering · Vice President', 'Listed by the people index, not corroborated']);
  assert.ok(!('Tier' in rows('mae')) && !('Department' in rows('mae')));
  assert.ok(Object.values(listed.people).every((p: any) => !p.manager && !p.reports) && listed.account.reportingNote);
});

test('an affiliation wins over a second source, an unsure identity is not corroboration, and an older list assumes nothing', () => {
  const standing = (change: (account: any) => void) => {
    const account = structuredClone(list);
    change(account);
    return groupsOf(createModel(fromLive(account)));
  };
  // A role search also returned the investor. She is still an investor.
  assert.deepEqual(standing((a) => Object.assign(a.orgChart.rows[0], { employment: position('affiliated') })).Staff, undefined);
  // A match flagged for review, or a row whose profile is not the person's, corroborates nobody.
  assert.deepEqual(standing((a) => (a.people.mae.needsReview = true)).Staff, undefined);
  assert.deepEqual(standing((a) => (a.orgChart.rows[0].linkedinUrl = 'https://www.linkedin.com/in/mae-jemison-2')).Staff, undefined);
  // Two rows joined to one person on a shared name, with no profile to tell them apart: neither is theirs.
  assert.deepEqual(
    standing((a) => {
      a.people.mae.linkedinUrl = undefined;
      a.orgChart.rows.push(listedRow('mae-2', 'Mae Jemison', 'Account Executive', position('current'), { personKey: 'mae' }));
    }).Staff,
    undefined,
  );
  // A list saved before the index was asked for positions: the corroborated person is staff, and everyone
  // else is a match the page cannot confirm. Nobody is assumed to work there.
  const older = standing((a) => a.orgChart.rows.forEach((row: any) => delete row.employment));
  assert.deepEqual(older, { Staff: ['Mae Jemison'], 'Unconfirmed matches': ['Annie Easley', 'Rex Walls', 'Ida Rhodes', 'Joe Bloggs'] });
  // With nobody corroborated, the overview shows the buying group by title and says why.
  const none = structuredClone(list);
  none.people.mae.foundBy = [];
  const preview = createModel(fromLive(none)).account.org;
  assert.deepEqual(preview.preview.flatMap((band: any) => band.cards.map((card: any) => card.name)).sort(), ['Annie Easley', 'Mae Jemison']);
  assert.match(preview.previewMeta, /No one on the people list is corroborated yet/);
  // The ZoomInfo chart is drawn as before: departments, tiers and its own preview.
  assert.deepEqual(m.account.org.groups.map((entry: any) => entry.name), ['C-Suite', 'Engineering & Technical']);
  assert.deepEqual(m.account.org.preview.map((band: any) => band.label), ['C-Suite · Tier 1', 'Engineering & Technical · Tier 1']);
});

test('a contract or freelance position is shown as an engagement, not staff, on records already saved', () => {
  // As production saved it: a role search returned the person, the index marks the position as their main
  // one, and the position's employment type is Contract. Both sources place a role there. Neither says employee.
  const saved = structuredClone(list);
  Object.assign(saved.orgChart.rows[0], { title: 'Maintenance Contractor', employment: position('current', { function: 'Operations', seniority: 'Senior', employmentType: 'Contract', positionTitle: 'Maintenance Contractor' }) });
  saved.orgChart.rows[1].employment = position('current', { function: 'Engineering', seniority: 'Director', employmentType: 'Freelance' });
  const shown = createModel(fromLive(saved));
  const chart = shown.account.org;
  // Neither is staff or listed as staff, and neither heads the overview's preview.
  assert.deepEqual(Object.keys(groupsOf(shown)), ['Listed by the index', 'Other affiliations', 'Unconfirmed matches']);
  assert.deepEqual(groupsOf(shown)['Listed by the index'], ['Rex Walls']);
  assert.ok(!chart.preview.some((band: any) => band.label === 'Operations' || band.cards.some((card: any) => card.tag === 'Senior')));
  // They stay discoverable under Other affiliations, apart from investors, with the type the index gives as the tag.
  const affiliations = chart.groups.find((entry: any) => entry.name === 'Other affiliations');
  assert.deepEqual(affiliations.bands.map((band: any) => [band.label, band.cards.map((card: any) => [card.name, card.title, card.tag])]), [
    ['Main position elsewhere', [['Ida Rhodes', 'Investor here · General Partner', 'Affiliated']]],
    ['Contract or freelance', [['Mae Jemison', 'Maintenance Contractor', 'Contract'], ['Annie Easley', 'Head of Developer Productivity', 'Freelance']]],
  ]);
  assert.match(affiliations.meta, /not a staff role, per the people index/);
  assert.match(chart.note, /3 other affiliations/);
  // A published person on a contract says so in their own record, with the type and where it came from.
  const employment = shown.people.mae.rows.find((row: any) => row.label === 'Employment');
  assert.equal(employment.value, 'Contract or freelance, not on the staff');
  assert.match(employment.note, /^The people index gives this position the employment type “Contract”\./);
  // Only the stated type decides. The same title on a full-time position stays staff, and a title is never read.
  const fullTime = structuredClone(saved);
  fullTime.orgChart.rows[0].employment.employmentType = 'Full-time';
  assert.deepEqual(groupsOf(createModel(fromLive(fullTime))).Staff, ['Mae Jemison']);
  const titled = structuredClone(list);
  titled.orgChart.rows[0].title = 'Contract Manager';
  assert.deepEqual(groupsOf(createModel(fromLive(titled))).Staff, ['Mae Jemison']);
});

test('the overview opens on a short summary and leaves out what is not collected', () => {
  // What the company does is the provider's text. The header carries the short form, so nothing is said twice.
  const brief = listed.account.brief;
  assert.equal(brief.headline, 'Northwind builds warehouse robots that pick and pack orders for online grocers.');
  assert.equal(listed.account.description, 'Warehouse robots for online grocers.');
  // A few lines a rep acts on: who first, who is in the group, how the contact lookups ended, what is open.
  assert.deepEqual(brief.rows.map((row: any) => row.label), ['First contact', 'Buying group', 'Contacts', 'Open questions']);
  // The first contact is a person with their title, and who suggested them. The reasoning is not printed here.
  assert.deepEqual(brief.rows[0], { label: 'First contact', person: 'annie', parts: [{ text: 'Head of Developer Productivity' }], note: 'Suggested by the agent' });
  // Roles are the labels the research recorded, counted. One with a cited source carries the dark pill the people list gives it.
  assert.deepEqual(brief.rows[1].parts, [{ text: 'No role recorded', quiet: '1' }, { text: 'Champion', pill: 'dark', quiet: '1' }]);
  assert.deepEqual([brief.rows[1].note, brief.rows[1].href, brief.rows[1].more], ['Roles with a cited source', base + '/people', 'All people']);
  // Work emails and phones are counted apart, each with what is outstanding for it.
  assert.deepEqual(brief.rows[2].parts, [{ text: 'Work email 1 of 2', quiet: '1 not found' }, { text: 'Phone 1 of 2', quiet: '1 not looked up' }]);
  assert.deepEqual([brief.rows[2].href, brief.rows[2].more], [base + '/people?filter=gaps', 'Who is missing one']);
  assert.equal(listed.people.annie.phone, 'Not looked up');
  // Open questions are counted, and Activity lists them.
  assert.deepEqual(brief.rows[3], { label: 'Open questions', parts: [{ text: '1' }], note: 'Recorded by the latest run', href: base + '/activity', more: 'Run notes' });
  // Where the description came from, and the lookups that did not find a value, sit on Activity, field by field.
  assert.deepEqual(listed.account.enrichment, [['Work emails not found by the provider', '1'], ['Phones not looked up', '1'], ['Company description', 'PredictLeads company record · 7 Dec 2026']]);
  // Without a description the summary has no headline, and the header's facts are not repeated in its place.
  assert.equal(m.account.brief.headline, undefined);
  assert.equal(m.account.description, 'Robotics · Leeds, UK');
  assert.ok(!JSON.stringify(m.account.brief).includes('Leeds'));
  // An account with nothing to summarise has no summary at all.
  assert.equal(createModel(fromLive({ ...structuredClone(record), people: {}, recommendation: undefined, coverage: [], gaps: [] })).account.brief, undefined);
  // Every section keeps its tab. The overview says once what is not collected, and the sample says nothing of the kind.
  assert.deepEqual(listed.tabs, tabs);
  assert.match(listed.account.notCollected, /Intent signals, agentic tools and posts are not collected/);
  assert.deepEqual([sample.account.brief, sample.account.notCollected, sample.tabs.length], [undefined, undefined, 7]);
});

test('the summary of a saved account is short facts, and what the research wrote at length stays with its record', () => {
  // A saved record as an agent run leaves it: a paragraph on why someone was suggested, several open
  // questions with reasons, five people in four roles, and phones no run looked up.
  const rationale =
    'Mae’s team owns the migration, and two sources disagree on whether she or the CEO sets the tooling budget. Start with her because she posted about staffing it. Reporting lines are not known, so the CEO may need to be brought in.';
  const saved: any = structuredClone(record);
  const add = (key: string, name: string, label: string | undefined, basis: string, phone: object) =>
    (saved.people[key] = person(key, name, 'Staff Engineer', { buyingRole: label ? { label, basis, rationale: 'Why the research gave this role, at length.' } : undefined, phone }));
  add('p1', 'Ada Yonath', 'Possible evaluator', 'title', field('skipped', undefined, { detail: 'Not looked up in this run.' }));
  add('p2', 'Bea Tinsley', 'Possible evaluator', 'title', field('skipped', undefined, { detail: 'Not looked up in this run.' }));
  add('p3', 'Cy Twombly', 'Contact', 'title', field('pending'));
  saved.recommendation = { person: 'mae', rationale, basis: 'agent', at: '2026-12-07T10:04:30.000Z' };
  saved.gaps = ['Who sets the tooling budget?', 'Who does Mae report to?', 'Is the CEO involved in tooling purchases?'].map((question) => ({ at: '2026-12-07T10:04:40.000Z', question, reason: 'Two sources disagree, and no lookup settles it.' }));
  const shown = createModel(fromLive(saved));
  const brief = shown.account.brief;
  // The first contact is a person: name and role come from their record, the line adds the title and who suggested them.
  assert.deepEqual(brief.rows[0], { label: 'First contact', person: 'mae', parts: [{ text: 'VP of Engineering' }], note: 'Suggested by the agent' });
  assert.deepEqual([shown.people.mae.name, shown.people.mae.role, shown.people.mae.roleTone], ['Mae Jemison', 'Champion', 'dark']);
  // Roles are published labels with counts, and the line says how many rest on a source and how many on a title.
  assert.deepEqual(brief.rows[1].parts, [{ text: 'Champion', pill: 'dark', quiet: '1' }, { text: 'Possible evaluator', pill: '', quiet: '2' }, { text: 'Contact', pill: '', quiet: '1' }, { text: 'No role recorded', quiet: '1' }]);
  assert.equal(brief.rows[1].note, '1 with a cited source, 3 read from job titles');
  // Emails and phones are separate counts. A lookup a finished run left pending was never made, and is said to be that.
  assert.deepEqual(brief.rows[2].parts, [{ text: 'Work email 4 of 5', quiet: '1 not found' }, { text: 'Phone 1 of 5', quiet: '4 not looked up' }]);
  assert.deepEqual(brief.rows[3].parts, [{ text: '3' }]);
  // Nothing the research wrote as prose is printed in the summary: not the rationale, not a role's reasoning,
  // not a question or its reason. Every fact on it is a few words with no sentence inside.
  const printed = JSON.stringify(brief);
  for (const prose of [rationale, 'disagree', 'Reporting lines', 'CEO', 'Why the research gave this role', ...saved.gaps.map((gap: any) => gap.question)]) assert.ok(!printed.includes(prose), prose);
  for (const row of brief.rows) for (const text of [...row.parts.flatMap((part: any) => [part.text, part.quiet]), row.note].filter(Boolean)) assert.ok(text.length <= 48 && !/[.!?] /.test(text), text);
  // It is all still there, whole, where it belongs: with the person, and in the run's notes on Activity.
  const why = shown.people.mae.rows.find((row: any) => row.label === 'First contact');
  assert.deepEqual([why.value, why.note], ['Suggested by the agent', rationale]);
  assert.ok(!shown.people.p1.rows.some((row: any) => row.label === 'First contact'));
  assert.deepEqual([shown.account.runLog.notes.first.rationale, shown.account.runLog.notes.by], [rationale, 'Written by the agent']);
  assert.deepEqual(shown.account.runLog.notes.gaps.map((gap: any) => gap.question), saved.gaps.map((gap: any) => gap.question));
  // The scripted pass is named as what suggested the person when it did.
  saved.recommendation.basis = 'scripted';
  assert.equal(createModel(fromLive(saved)).account.brief.rows[0].note, 'Suggested by the scripted pass');
  // With every field found there is nothing outstanding to say, and no gap list to lead to.
  for (const entry of Object.values(saved.people) as any[]) Object.assign(entry, { email: field('found', 'a@northwind.example'), phone: field('found', '+44 20 7946 0000') });
  const full = createModel(fromLive(saved)).account.brief.rows[2];
  assert.deepEqual([full.parts, full.href], [[{ text: 'Work email 5 of 5', quiet: undefined }, { text: 'Phone 5 of 5', quiet: undefined }], undefined]);
});

// ---------------------------------------------------------------- Routes
const app = resolve(import.meta.dirname, '..', 'app');
const routeFile = /^(page|layout|not-found)\.tsx$/;
const routesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? routesUnder(join(dir, entry.name)) : routeFile.test(entry.name) ? [join(dir, entry.name)] : []));
const code = (file: string) =>
  readFileSync(file, 'utf8')
    .replace(/^\s*\/\/.*$/gm, '')
    .trim();

test('a researched account is served by the sample account’s own route files', () => {
  const sampleRoot = join(app, '[account]'),
    liveRoot = join(app, 'accounts', '[domain]');
  const sampleRoutes = routesUnder(sampleRoot).map((file) => relative(sampleRoot, file));
  const liveRoutes = routesUnder(liveRoot).map((file) => relative(liveRoot, file));
  // Every tab, the profile page, both layouts and the not-found pages exist for both, and for neither alone.
  assert.deepEqual(liveRoutes.sort(), sampleRoutes.sort());
  assert.deepEqual(tabs.map(([key]) => key).filter(Boolean).filter((key) => !sampleRoutes.some((route) => route.startsWith(join('(account)', key) + '/'))), []);
  for (const route of sampleRoutes) {
    const source = code(join(sampleRoot, route));
    // The live file holds no markup and no logic: it re-exports the sample's file, so the two cannot drift.
    const live = code(join(liveRoot, route)).replace("export const dynamic = 'force-dynamic';", '').trim();
    const match = live.match(/^export \{ ([\w, ]+) \} from '([^']+)';$/);
    assert.ok(match, route + ' is a re-export and nothing else');
    assert.equal(resolve(dirname(join(liveRoot, route)), match[2]), join(sampleRoot, route), route);
    // Whatever the sample's route gives Next (the page and its title), the live route gives too.
    const wanted = ['default', ...['metadata', 'generateMetadata'].filter((name) => new RegExp(`export (async function|const) ${name}\\b`).test(source))];
    assert.deepEqual(match[1].split(', ').sort(), wanted.sort(), route);
    // Each page names its account from the address, which is what gives it that account's data.
    if (!route.endsWith('not-found.tsx')) assert.match(source, /accountFor\(params\)/, route);
  }
  // A researched account's pages are read fresh on every request.
  assert.match(readFileSync(join(liveRoot, 'layout.tsx'), 'utf8'), /^export const dynamic = 'force-dynamic';$/m);
  // An unknown address under either kind of account is answered inside that account.
  for (const root of [sampleRoot, liveRoot]) assert.ok(existsSync(join(root, '[...missing]', 'page.tsx')) && existsSync(join(root, 'not-found.tsx')));
});

test('no page or component reaches for the sample’s data on its own', () => {
  const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []));
  const web = resolve(app, '..');
  const files = [...sources(app), ...sources(join(web, 'components'))];
  // The fixture is read in one place, lib/model.ts, which builds the sample's model from it.
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /from '[^']*\/data\.ts'/, relative(web, file));
  // Only the entry page (to link the sample) and Intent (the sample's old bookmarks) name the sample at all.
  const naming = files.filter((file) => /import \{[^}]*\bsample\b[^}]*\} from '[^']*\/model\.ts'/.test(readFileSync(file, 'utf8'))).map((file) => relative(web, file));
  assert.deepEqual(naming.sort(), [join('app', '[account]', '(account)', 'intent', '[[...id]]', 'page.tsx'), join('app', 'page.tsx')].sort());
  // Text a page renders comes from the account. None of the sample's is written into a view. Comments may
  // still use the sample for their examples, and icons.tsx draws its glyph.
  const written = (file: string) =>
    readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
  for (const file of files.filter((file) => !file.endsWith('icons.tsx'))) assert.doesNotMatch(written(file), /Halden|Kai Brennan|priya|marcus/, relative(web, file));
});
